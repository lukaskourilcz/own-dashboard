import { createHmac } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));
import { admitJaniceSources, janiceCallbackHeaders, janiceCallbackUrl, janiceDraftState, janiceTopicReader, janiceTopicRef, janiceWork, listJaniceDrafts, notifyJaniceDrafts, JANICE_CALLBACK_ATTEMPTS,
  type JaniceBriefRow, type JaniceJobRow, type JaniceRevisionRow, type JaniceSourceRow, type JaniceStore, type JaniceTopicRow } from '@/lib/marketing/dneskai-janice';
import { MarketingAssetUrlError } from '@/lib/marketing/asset-urls';
import { contentHash } from '@/lib/marketing/hashes';
import type { ContentRevision, SourcePacket } from '@/lib/marketing/contracts';

// Synthetic, test-only packets, topics and identifiers.
const owner = '11111111-1111-4111-8111-111111111111', project = '22222222-2222-4222-8222-222222222222';
const now = new Date('2026-12-10T07:05:00Z');
const hex = (n: number) => n.toString(16).padStart(64, '0');
function packet(sourceId: string, patch: Partial<SourcePacket> = {}): SourcePacket {
  const content = { title: `  Český titulek ${sourceId} `, body: `Ověřený text ${sourceId}.\n\nDruhý odstavec.`, category: 'ai-news', difficulty: null, code: null, options: [], answer: null, explanation: null,
    evidence: [{ url: `https://example.com/${sourceId}`, title: 'Primary source', excerpt: 'Short excerpt', checkedAt: '2026-12-10T06:30:00.000Z' }], image: null };
  return { schemaVersion: 'marketing-source/1', brand: 'dneskai', kind: 'article', sourceId, sourceRevision: '1', contentHash: contentHash(content), canonicalUrl: `https://example.com/${sourceId}`, locale: 'cs',
    observedAt: '2026-12-10T06:30:00.000Z', expiresAt: '2026-12-12T06:30:00.000Z', eligible: true, eligibilityReason: 'Morning AI news research by Janice', content, ...patch } as SourcePacket;
}
const source = (value: SourcePacket, created = '2026-12-10T07:02:00.000Z'): JaniceSourceRow => ({ source_id: value.sourceId, created_at: created, packet: value });
const topicRow = (sourceId: string, patch: Partial<JaniceTopicRow> = {}): JaniceTopicRow => ({ id: '33333333-3333-4333-8333-333333333333', source_ref: janiceTopicRef(sourceId), status: 'approved', brief_id: null, evidence: {}, ...patch });
const briefId = '44444444-4444-4444-8444-444444444444', jobId = '55555555-5555-4555-8555-555555555555', revisionId = '66666666-6666-4666-8666-666666666666';
const slideUrl = (n: number, token = 'stored') => `https://test-only-project.supabase.co/storage/v1/object/sign/marketing-assets/${owner}/marketing/dneskai/slides/${hex(n)}.jpg?token=${token}`;
const revision = (patch: Partial<ContentRevision> = {}): ContentRevision => ({ schemaVersion: 'marketing-content/1', brand: 'dneskai', title: 'Titulek postu', format: 'carousel',
  caption: 'První odstavec.\n\nText připravil jazykový model. Výběr a schválení: redakce DNESKAi.\n\n#ai #umělá_inteligence #ai',
  sources: [{ sourceId: hex(7), sourceRevision: hex(8), contentHash: hex(9) }], knowledgeIds: [],
  assets: [1, 2].map((n) => ({ url: slideUrl(n), sha256: hex(n), mimeType: 'image/jpeg' as const, width: 1080, height: 1350, alt: `Slide ${n}` })),
  account: { id: '17840000000000000', platform: 'instagram', handle: 'dneskai' }, scheduledAt: '2026-12-10T22:00:00.000Z', timeZone: 'Europe/Prague',
  templateVersion: 'test-only/1', promptVersion: 'test-only/1', model: 'test-only', traceId: null, ...patch });

function fakeStore(seed: { sources?: JaniceSourceRow[]; topics?: JaniceTopicRow[]; briefs?: JaniceBriefRow[]; jobs?: JaniceJobRow[]; heads?: Record<string, JaniceRevisionRow> } = {}) {
  const topics = [...(seed.topics ?? [])];
  const inserted: Array<Parameters<JaniceStore['insertTopics']>[2][number]> = [];
  const asked: Array<Parameters<JaniceStore['sources']>[1]> = [];
  const store: JaniceStore = {
    sources: async (_owner, options) => { asked.push(options); return (seed.sources ?? []).filter((row) => row.created_at >= options.since && (!options.sourceId || row.source_id === options.sourceId)).slice(0, options.limit); },
    sourceByUrl: async (_owner, url) => (seed.sources ?? []).find((row) => (row.packet as SourcePacket).canonicalUrl === url) ?? null,
    topics: async (_owner, refs) => topics.filter((topic) => refs.includes(topic.source_ref)),
    insertTopics: async (_owner, _project, rows) => { inserted.push(...rows); for (const row of rows) topics.push(topicRow(row.sourceRef.slice('manual:janice:'.length), { evidence: row.evidence })); },
    expireTopics: vi.fn(async () => 0),
    briefs: async (_owner, ids) => (seed.briefs ?? []).filter((row) => ids.includes(row.id)),
    jobs: async (_owner, ids) => (seed.jobs ?? []).filter((row) => ids.includes(row.id)),
    headRevision: async (_owner, id) => seed.heads?.[id] ?? null,
    sign: vi.fn(async (_owner: string, assets: ContentRevision['assets']) => assets.map((asset) => ({ ...asset, url: asset.url.replace('token=stored', 'token=day') }))),
    unannounced: async () => topics.filter((topic) => topic.status === 'generated' && !topic.evidence?.janiceCallbackAt),
    updateEvidence: vi.fn(async (_owner, id, evidence) => { const topic = topics.find((item) => item.id === id); if (topic) topic.evidence = evidence; }),
  };
  return { store, inserted, asked, topics };
}

describe('Janice / Muse intake: a packet becomes an approved news topic', () => {
  it('admits each usable packet once, as a news topic with her URL, and never a brief, a held or an expired one', async () => {
    const usable = packet('janice-a'), held = packet('janice-held', { eligible: false }), expired = packet('janice-old', { expiresAt: '2026-12-10T07:00:00.000Z' });
    const brief = { ...packet('b'.repeat(64)), kind: 'brief' } as SourcePacket;
    const { store, inserted, asked } = fakeStore({ sources: [usable, held, expired, brief].map((value) => source(value)) });
    expect(await admitJaniceSources(store, { owner, project, now })).toEqual({ admitted: 1 });
    expect(asked[0]).toEqual({ since: '2026-12-07T07:05:00.000Z', eligible: true, limit: 50 });
    expect(inserted).toEqual([{ sourceRef: 'manual:janice:janice-a', title: 'Český titulek janice-a', summary: 'Ověřený text janice-a. Druhý odstavec.', approvedAt: now.toISOString(),
      evidence: { urls: ['https://example.com/janice-a'], janice: { sourceId: 'janice-a', sourceRevision: '1' }, approvedBy: 'janice-bridge' } }]);
    // The second pass finds the topic and writes nothing.
    expect(await admitJaniceSources(store, { owner, project, now })).toEqual({ admitted: 0 });
    expect(inserted).toHaveLength(1);
  });

  it('keeps a long title and body inside the topic limits', async () => {
    const long = packet('janice-long'); long.content.title = 'T'.repeat(300); long.content.body = 'B'.repeat(5000);
    const { store, inserted } = fakeStore({ sources: [source(long)] });
    await admitJaniceSources(store, { owner, project, now });
    expect(inserted[0]!.title).toHaveLength(160);
    expect(inserted[0]!.summary).toHaveLength(600);
  });

  it('reads her own text as the topic page, and nothing for a URL she did not send', async () => {
    const { store } = fakeStore({ sources: [source(packet('janice-a'))] });
    const reader = janiceTopicReader(store, owner);
    expect(await reader('https://example.com/janice-a', new AbortController().signal)).toEqual({ title: '  Český titulek janice-a ', text: 'Ověřený text janice-a.\n\nDruhý odstavec.' });
    expect(await reader('https://example.com/other', new AbortController().signal)).toBeNull();
  });

  it('counts a packet of the last three days as scheduler work', async () => {
    expect(await janiceWork(fakeStore({ sources: [source(packet('janice-a'))] }).store, owner, now)).toBe(true);
    expect(await janiceWork(fakeStore({ sources: [source(packet('janice-a'), '2026-12-01T07:00:00.000Z')] }).store, owner, now)).toBe(false);
  });
});

describe('where a packet stands', () => {
  const base = { usable: true, expired: false, topic: null, brief: null, job: null, head: null };
  const head = (status: string): JaniceRevisionRow => ({ id: revisionId, status, created_at: '2026-12-10T08:00:00.000Z', revision: revision() });
  it.each([
    ['no topic yet', base, { status: 'received', reason: null }],
    ['no topic and the packet expired', { ...base, usable: false, expired: true }, { status: 'failed', reason: 'source-expired' }],
    ['no topic and the packet is held', { ...base, usable: false }, { status: 'failed', reason: 'source-not-eligible' }],
    ['an approved topic', { ...base, topic: topicRow('a') }, { status: 'received', reason: null }],
    ['an approved topic waiting for a collection run', { ...base, topic: topicRow('a', { evidence: { bridgeCode: 'topic-run-unavailable' } }) }, { status: 'received', reason: 'topic-run-unavailable' }],
    ['a topic with no usable source', { ...base, topic: topicRow('a', { evidence: { bridgeCode: 'topic-source-missing' } }) }, { status: 'failed', reason: 'topic-source-missing' }],
    ['a topic collecting pictures', { ...base, topic: topicRow('a', { status: 'enriching', brief_id: briefId }), brief: { id: briefId, status: 'pending', code: null, job_id: null } }, { status: 'generating', reason: null }],
    ['a brief held by the job budget', { ...base, topic: topicRow('a', { status: 'enriching', brief_id: briefId, evidence: { bridgeCode: 'job-budget-exhausted' } }), brief: { id: briefId, status: 'ready', code: 'job-budget-exhausted', job_id: null } }, { status: 'generating', reason: 'job-budget-exhausted' }],
    ['a brief that repeats a recent post', { ...base, topic: topicRow('a', { status: 'enriching', brief_id: briefId }), brief: { id: briefId, status: 'skipped', code: 'collection-already-covered', job_id: null } }, { status: 'failed', reason: 'collection-already-covered' }],
    ['a queued job', { ...base, topic: topicRow('a', { status: 'briefed' }), job: { id: jobId, status: 'queued', error_code: null, revision_id: revisionId } }, { status: 'generating', reason: null }],
    ['a failed job', { ...base, topic: topicRow('a', { status: 'briefed' }), job: { id: jobId, status: 'failed', error_code: 'copy-validation-failed', revision_id: revisionId } }, { status: 'failed', reason: 'copy-validation-failed' }],
    ['a finished job the bridge has not recorded yet', { ...base, topic: topicRow('a', { status: 'briefed' }), job: { id: jobId, status: 'review', error_code: null, revision_id: revisionId }, head: head('review') }, { status: 'ready', reason: null }],
    ['a draft the owner approved', { ...base, topic: topicRow('a', { status: 'generated' }), job: { id: jobId, status: 'review', error_code: null, revision_id: revisionId }, head: head('approved') }, { status: 'ready', reason: null }],
    ['a draft the owner returned', { ...base, topic: topicRow('a', { status: 'generated' }), job: { id: jobId, status: 'review', error_code: null, revision_id: revisionId }, head: head('returned') }, { status: 'failed', reason: 'draft-returned' }],
    ['a finished job without its revision', { ...base, topic: topicRow('a', { status: 'generated' }), job: { id: jobId, status: 'review', error_code: null, revision_id: revisionId } }, { status: 'failed', reason: 'draft-unavailable' }],
    ['a generated topic whose job is gone', { ...base, topic: topicRow('a', { status: 'generated' }) }, { status: 'failed', reason: 'draft-unavailable' }],
    ['a topic closed after three days', { ...base, topic: topicRow('a', { status: 'expired' }) }, { status: 'failed', reason: 'topic-expired' }],
  ] as const)('%s', (_name, input, expected) => {
    expect(janiceDraftState(input as Parameters<typeof janiceDraftState>[0])).toEqual(expected);
  });
});

describe('the drafts Janice reads back', () => {
  const ready = () => fakeStore({
    sources: [source(packet('janice-a')), source(packet('janice-b'), '2026-12-10T07:03:00.000Z'), source({ ...packet('c'.repeat(64)), kind: 'brief' } as SourcePacket)],
    topics: [topicRow('janice-a', { status: 'generated', brief_id: briefId, evidence: { jobId } })],
    briefs: [{ id: briefId, status: 'queued', code: null, job_id: jobId }],
    jobs: [{ id: jobId, status: 'review', error_code: null, revision_id: revisionId }],
    heads: { [revisionId]: { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', status: 'review', created_at: '2026-12-10T08:10:00.000Z', revision: revision() } },
  });

  it('returns the finished post with caption, hashtags and day-long slide URLs, and a waiting packet as received', async () => {
    const { store } = ready();
    const { drafts } = await listJaniceDrafts(store, { owner, now });
    expect(drafts.map((draft) => [draft.sourceId, draft.status])).toEqual([['janice-a', 'ready'], ['janice-b', 'received']]);
    expect(drafts[0]).toEqual({
      sourceId: 'janice-a', sourceRevision: '1', status: 'ready', reason: null, title: '  Český titulek janice-a ', canonicalUrl: 'https://example.com/janice-a', receivedAt: '2026-12-10T07:02:00.000Z',
      draft: {
        revisionId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', title: 'Titulek postu', format: 'carousel', caption: 'První odstavec.\n\n#ai #umělá_inteligence #ai', hashtags: ['#ai', '#umělá_inteligence'],
        slides: [1, 2].map((n) => ({ position: n, url: slideUrl(n, 'day'), width: 1080, height: 1350, mimeType: 'image/jpeg', sha256: hex(n), alt: `Slide ${n}` })),
        slideUrlsExpireAt: '2026-12-11T07:05:00.000Z', updatedAt: '2026-12-10T08:10:00.000Z',
      },
    });
    expect(drafts[1]!.draft).toBeNull();
  });

  it('never returns a brief packet, and looks back seven days unless told otherwise', async () => {
    const { store, asked } = ready();
    const { drafts } = await listJaniceDrafts(store, { owner, now });
    expect(drafts.some((draft) => draft.sourceId === 'c'.repeat(64))).toBe(false);
    expect(asked[0]).toEqual({ since: '2026-12-03T07:05:00.000Z', limit: 50 });
    await listJaniceDrafts(store, { owner, now, since: '2026-12-10T07:02:30.000Z' });
    expect(asked[1]).toEqual({ since: '2026-12-10T07:02:30.000Z', limit: 50 });
    expect((await listJaniceDrafts(store, { owner, now, since: '2026-12-10T07:02:30.000Z' })).drafts.map((draft) => draft.sourceId)).toEqual(['janice-b']);
    expect((await listJaniceDrafts(store, { owner, now, sourceId: 'janice-a', since: '2026-12-10T07:02:30.000Z' })).drafts.map((draft) => draft.sourceId)).toEqual(['janice-a']);
  });

  it('reports a draft whose slides cannot be signed, or that has none, as failed without a link', async () => {
    const unsigned = ready();
    unsigned.store.sign = async () => { throw new MarketingAssetUrlError('asset-signing-failed'); };
    expect((await listJaniceDrafts(unsigned.store, { owner, now })).drafts[0]).toMatchObject({ status: 'failed', reason: 'slides-unavailable', draft: null });
    const bare = fakeStore({ sources: [source(packet('janice-a'))], topics: [topicRow('janice-a', { status: 'generated', evidence: { jobId } })],
      jobs: [{ id: jobId, status: 'review', error_code: null, revision_id: revisionId }], heads: { [revisionId]: { id: revisionId, status: 'review', created_at: '2026-12-10T08:10:00.000Z', revision: revision({ assets: [] }) } } });
    expect((await listJaniceDrafts(bare.store, { owner, now })).drafts[0]).toMatchObject({ status: 'failed', reason: 'draft-not-rendered', draft: null });
    const foreign = fakeStore({ sources: [source(packet('janice-a'))], topics: [topicRow('janice-a', { status: 'generated', evidence: { jobId } })],
      jobs: [{ id: jobId, status: 'review', error_code: null, revision_id: revisionId }], heads: { [revisionId]: { id: revisionId, status: 'review', created_at: '2026-12-10T08:10:00.000Z', revision: revision({ brand: 'devshark' }) } } });
    expect((await listJaniceDrafts(foreign.store, { owner, now })).drafts[0]).toMatchObject({ status: 'failed', draft: null });
    expect(foreign.store.sign).not.toHaveBeenCalled();
  });
});

describe('the optional callback', () => {
  const token = 'j'.repeat(40);
  const generated = () => fakeStore({
    sources: [source(packet('janice-a'))], topics: [topicRow('janice-a', { status: 'generated', evidence: { jobId } })],
    jobs: [{ id: jobId, status: 'review', error_code: null, revision_id: revisionId }],
    heads: { [revisionId]: { id: revisionId, status: 'review', created_at: '2026-12-10T08:10:00.000Z', revision: revision() } },
  });
  const input = { owner, project, now, signal: new AbortController().signal };

  it('sends nothing when the URL is unset', async () => {
    const { store } = generated(); const fetcher = vi.fn();
    expect(await notifyJaniceDrafts(store, { ...input, env: { MARKETING_JANICE_SOURCE_TOKEN: token }, fetcher })).toEqual({ sent: 0, failed: 0 });
    expect(fetcher).not.toHaveBeenCalled();
    expect(store.updateEvidence).not.toHaveBeenCalled();
  });

  it('refuses a URL that is not plain https, or a missing token, without sending', async () => {
    expect(janiceCallbackUrl({ MARKETING_JANICE_CALLBACK_URL: 'http://example.com/hook' })).toBeNull();
    expect(janiceCallbackUrl({ MARKETING_JANICE_CALLBACK_URL: 'https://user:pass@example.com/hook' })).toBeNull();
    expect(janiceCallbackUrl({ MARKETING_JANICE_CALLBACK_URL: ' https://example.com/hook ' })).toBe('https://example.com/hook');
    const { store } = generated(); const fetcher = vi.fn();
    expect(await notifyJaniceDrafts(store, { ...input, env: { MARKETING_JANICE_CALLBACK_URL: 'http://example.com/hook', MARKETING_JANICE_SOURCE_TOKEN: token }, fetcher })).toEqual({ sent: 0, failed: 0, code: 'janice-callback-misconfigured' });
    expect(await notifyJaniceDrafts(store, { ...input, env: { MARKETING_JANICE_CALLBACK_URL: 'https://example.com/hook' }, fetcher })).toEqual({ sent: 0, failed: 0, code: 'janice-callback-misconfigured' });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('posts a ready draft once, signed with the token and never carrying it', async () => {
    const { store, topics } = generated();
    const fetcher = vi.fn(async () => new Response('{}', { status: 200 }));
    const env = { MARKETING_JANICE_CALLBACK_URL: 'https://example.com/hook', MARKETING_JANICE_SOURCE_TOKEN: token };
    expect(await notifyJaniceDrafts(store, { ...input, env, fetcher: fetcher as unknown as typeof fetch })).toEqual({ sent: 1, failed: 0 });
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit & { headers: Record<string, string> }];
    expect(url).toBe('https://example.com/hook');
    const body = JSON.parse(init.body as string);
    expect(body).toMatchObject({ event: 'draft-ready', draft: { sourceId: 'janice-a', status: 'ready', draft: { hashtags: ['#ai', '#umělá_inteligence'] } } });
    expect(init.headers['X-Marketing-Signature']).toBe(createHmac('sha256', token).update(`${init.headers['X-Marketing-Timestamp']}.${init.body}`).digest('hex'));
    expect(JSON.stringify(init)).not.toContain(token);
    expect(init.headers).not.toHaveProperty('Authorization');
    expect(topics[0]!.evidence).toMatchObject({ janiceCallback: 'delivered', janiceCallbackAt: now.toISOString(), janiceCallbackAttempts: 1 });
    // Delivered: the next tick has nothing to send.
    expect(await notifyJaniceDrafts(store, { ...input, env, fetcher: fetcher as unknown as typeof fetch })).toEqual({ sent: 0, failed: 0 });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('tries a refused post again on later ticks and gives up after five', async () => {
    const { store, topics } = generated();
    const fetcher = vi.fn(async () => new Response('no', { status: 500 }));
    const env = { MARKETING_JANICE_CALLBACK_URL: 'https://example.com/hook', MARKETING_JANICE_SOURCE_TOKEN: token };
    for (let attempt = 1; attempt <= JANICE_CALLBACK_ATTEMPTS; attempt++) expect(await notifyJaniceDrafts(store, { ...input, env, fetcher: fetcher as unknown as typeof fetch })).toEqual({ sent: 0, failed: 1 });
    expect(topics[0]!.evidence).toMatchObject({ janiceCallback: 'gave-up', janiceCallbackAttempts: 5 });
    expect(await notifyJaniceDrafts(store, { ...input, env, fetcher: fetcher as unknown as typeof fetch })).toEqual({ sent: 0, failed: 0 });
    expect(fetcher).toHaveBeenCalledTimes(5);
  });

  it('signs the exact body with the timestamp', () => {
    const headers = janiceCallbackHeaders('{"a":1}', token, new Date('2026-12-10T07:05:00Z'));
    expect(headers['X-Marketing-Timestamp']).toBe('1796886300');
    expect(headers['X-Marketing-Signature']).toBe(createHmac('sha256', token).update('1796886300.{"a":1}').digest('hex'));
  });
});
