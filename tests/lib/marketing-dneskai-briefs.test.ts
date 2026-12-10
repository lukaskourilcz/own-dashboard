import { describe, expect, it, vi } from 'vitest';
import { assignDneskaiBriefSlots, buildDneskaiBrief, dneskaiSuggestedFormat, DNESKAI_BRIEF_CAROUSEL_EVIDENCE_MIN, DNESKAI_BRIEF_SINGLE_TEXT_LIMIT, createDneskaiBriefsWithStore, DneskaiBriefError, dneskaiBriefGenerationRequest, dneskaiBriefRepeat, dneskaiBriefSlots, dneskaiReviewOnlyDay, dneskaiReviewOnlySlots, dneskaiSitewidePictures, dneskaiSlotAllocator, DNESKAI_BRIEF_SLOTS, type DneskaiBriefRow, type DneskaiBriefStore } from '@/lib/marketing/dneskai-briefs';
import { dneskaiBriefSourcePacket } from '@/lib/marketing/dneskai-brief-source';
import { parseSourcePacket } from '@/lib/marketing/contracts';
import { dneskaiEventId, dneskaiEventMemberHash, dneskaiHeadlinesMatch } from '@/lib/marketing/dneskai-events';
import { GenerationInputSchema } from '@/lib/marketing/generation';
import type { DneskaiMediaAssetView, DneskaiMediaCandidateView } from '@/lib/marketing/dneskai-media-contracts';
import type { DneskaiCandidate } from '@/lib/marketing/dneskai-contracts';
import { runMarketingTick, type MarketingSchedulerPorts, type MarketingSchedulerStore } from '@/lib/marketing/scheduler';
import { MarketingWorkerRuntimeError } from '@/lib/marketing/worker-runtime';
import { syntheticCandidate } from './marketing-dneskai-briefs-db';
vi.mock('server-only', () => ({}));

// Synthetic, test-only reports, pictures and identifiers.
const owner = '11111111-1111-4111-8111-111111111111', project = '22222222-2222-4222-8222-222222222222', runId = '33333333-3333-4333-8333-333333333333';
const sha = (n: number) => n.toString(16).padStart(64, '0');
let assetIds = 0;
const asset = (n: number, position: number, size: { width: number; height: number } = { width: 1080, height: 1350 }, patch: Partial<DneskaiMediaAssetView> = {}): DneskaiMediaAssetView => ({
  assetId: `00000000-0000-4000-8000-${String(++assetIds).padStart(12, '0')}`, sha256: sha(n), position, originKind: position === 0 ? 'instagram-display' : 'instagram-child',
  originUrl: `https://scontent.cdninstagram.com/v/t51/${n}.jpg`, credit: 'Foto: @synthetic', ...size, mime: 'image/jpeg', bytes: 1000, fetchedAt: '2026-10-20T20:40:00Z',
  fullBleedCapable: Math.min(size.width, size.height) >= 900, insetCapable: size.width >= 600, duplicateOfAssetId: null, duplicateOfSha256: null, purged: false, previewUrl: null, ...patch,
});
const report = (sourceId: string, id: string, minutes: number, text?: string, patch: Partial<DneskaiCandidate> = {}) => syntheticCandidate(sourceId, id, `Synthetic event headline ${id}`,
  { status: 'selected', targetDate: '2026-10-21', category: 'ai-news', relevance: 0.9, publishedAt: new Date(Date.parse('2026-10-20T12:00:00Z') + minutes * 60000).toISOString(), ...patch }, text ?? `Synthetic excerpt ${id} `.repeat(30));

describe('DNESKAi brief slots (#115)', () => {
  it('uses 08:00, 12:30, 19:00 and 21:00 Europe/Prague, correct across the 25 October 2026 change', () => {
    expect(DNESKAI_BRIEF_SLOTS).toEqual(['08:00', '12:30', '19:00', '21:00']);
    expect(dneskaiBriefSlots('2026-10-24')).toEqual(['2026-10-24T06:00:00.000Z', '2026-10-24T10:30:00.000Z', '2026-10-24T17:00:00.000Z', '2026-10-24T19:00:00.000Z']);
    expect(dneskaiBriefSlots('2026-10-25')).toEqual(['2026-10-25T07:00:00.000Z', '2026-10-25T11:30:00.000Z', '2026-10-25T18:00:00.000Z', '2026-10-25T20:00:00.000Z']);
  });

  it('assigns in rank order, keeps an assigned slot and skips slots used by other posts of the day or too close to now', () => {
    const now = new Date('2026-10-24T20:30:00Z');
    const briefs = [{ id: 'third', rank: 3, scheduledAt: null }, { id: 'first', rank: 1, scheduledAt: null }, { id: 'second', rank: 2, scheduledAt: '2026-10-25T20:00:00.000Z' }, { id: 'fourth', rank: 4, scheduledAt: null }];
    const slots = assignDneskaiBriefSlots(briefs, '2026-10-25', ['2026-10-25T11:45:00.000Z'], now);
    expect(Object.fromEntries(slots)).toEqual({ first: '2026-10-25T07:00:00.000Z', second: '2026-10-25T20:00:00.000Z', third: '2026-10-25T18:00:00.000Z', fourth: null });
    const late = assignDneskaiBriefSlots([{ id: 'a', rank: 1, scheduledAt: null }], '2026-10-25', [], new Date('2026-10-25T06:45:00Z'));
    expect(late.get('a')).toBe('2026-10-25T11:30:00.000Z');
  });
});

describe('review-only slots (Janice / Muse drafts)', () => {
  it('gives sixty distinct instants from 23:00 Prague, clear of every publishing slot by more than the hour', () => {
    const slots = dneskaiReviewOnlySlots('2026-12-10');
    expect(slots).toHaveLength(60);
    expect(slots[0]).toBe('2026-12-10T22:00:00.000Z');
    expect(slots[59]).toBe('2026-12-10T22:59:00.000Z');
    expect(Date.parse(slots[0]!) - Date.parse(dneskaiBriefSlots('2026-12-10').at(-1)!)).toBe(2 * 60 * 60000);
  });

  it('hands out the next free minute even right beside a taken one, and never a publishing slot', () => {
    const slots = dneskaiReviewOnlySlots('2026-12-10');
    const allocator = dneskaiSlotAllocator('2026-12-10', [slots[0]!, '2026-12-10T20:00:00.000Z'], new Date('2026-12-10T07:00:00Z'), undefined, slots);
    expect(allocator.peek()).toBe(slots[1]);
    allocator.take(slots[1]!);
    expect(allocator.peek()).toBe(slots[2]);
    // Without the instants the same day still offers only the four publishing slots.
    expect(dneskaiSlotAllocator('2026-12-10', [], new Date('2026-12-10T07:00:00Z')).peek()).toBe('2026-12-10T11:30:00.000Z');
  });

  it('uses today while 23:00 is at least four hours away, then tomorrow', () => {
    expect(dneskaiReviewOnlyDay(new Date('2026-12-10T07:00:00Z'))).toBe('2026-12-10');
    expect(dneskaiReviewOnlyDay(new Date('2026-12-10T18:00:00Z'))).toBe('2026-12-10');
    expect(dneskaiReviewOnlyDay(new Date('2026-12-10T18:01:00Z'))).toBe('2026-12-11');
    expect(dneskaiReviewOnlyDay(new Date('2026-12-31T22:30:00Z'))).toBe('2027-01-01');
  });
});

describe('building a brief from an event', () => {
  const blog = report('openai-blog', 'blog', 0), crunch = report('techcrunch-ai', 'crunch', 30), reel = report('instagram:technology', 'reel', 60, 'Short synthetic caption', { url: 'https://www.instagram.com/reel/SYNTHETIC/', instagram: { mediaType: 'video' } });
  const base = { eventId: dneskaiEventId(blog.id), memberHash: dneskaiEventMemberHash([blog, crunch, reel]), targetDate: '2026-10-21', category: 'ai-news' as const, scheduledAt: '2026-10-21T06:00:00.000Z', observedAt: new Date('2026-10-20T20:45:00Z') };

  it('puts the original publisher first, carries captionOnly, keeps original picture order and caps media at twenty', () => {
    const outcome = buildDneskaiBrief({ ...base, members: [
      { candidate: reel, media: Array.from({ length: 10 }, (_, index) => asset(100 + index, index)) },
      { candidate: crunch, media: [asset(1, 1), asset(2, 0)] },
      { candidate: blog, media: Array.from({ length: 10 }, (_, index) => asset(200 + index, 9 - index)) },
    ] });
    if (!('brief' in outcome)) throw new Error(outcome.code);
    const brief = outcome.brief;
    // Publisher first; between two aggregators the one with more usable pictures leads.
    expect(brief.evidence.map((item) => item.candidateId)).toEqual([blog.id, reel.id, crunch.id]);
    expect(brief.evidence.map((item) => item.captionOnly)).toEqual([false, true, false]);
    expect(brief.media).toHaveLength(20);
    expect(brief.media.slice(0, 10).map((item) => [item.candidateId, item.position])).toEqual(Array.from({ length: 10 }, (_, index) => [blog.id, index]));
    expect(brief.media.slice(10).map((item) => item.assetSha256)).toEqual(Array.from({ length: 10 }, (_, index) => sha(100 + index)));
    expect(brief.media.some((item) => item.candidateId === crunch.id)).toBe(false);
    expect(brief).toMatchObject({ suggestedFormat: 'carousel', observedAt: '2026-10-20T20:45:00.000Z', expiresAt: '2026-10-22T20:45:00.000Z', title: blog.title });
  });

  it('suggests a single image for a short primary text with at most one usable picture, and lives 14 days for a tool', () => {
    const short = report('openai-blog', 'short', 0, 'Synthetic short announcement.');
    const outcome = buildDneskaiBrief({ ...base, category: 'tool', memberHash: dneskaiEventMemberHash([short]), members: [{ candidate: short, media: [asset(5, 0), asset(6, 1, { width: 320, height: 200 })] }] });
    if (!('brief' in outcome)) throw new Error(outcome.code);
    expect(outcome.brief).toMatchObject({ suggestedFormat: 'single-image', expiresAt: '2026-11-03T20:45:00.000Z' });
    expect(buildDneskaiBrief({ ...base, members: [{ candidate: report('openai-blog', 'long', 0), media: [] }] })).toMatchObject({ brief: { suggestedFormat: 'carousel', media: [] } });
  });

  it('decides the format from the evidence pack, not from the picture count (briefs-01)', () => {
    const short = (id: string, sourceId = 'openai-blog') => report(sourceId, id, 0, `Synthetic short announcement ${id}. `.repeat(6).trim());
    const lone = short('lone');
    // A thin pack stays a single even with three usable pictures; pictures no longer upgrade it to a carousel.
    expect(buildDneskaiBrief({ ...base, members: [{ candidate: lone, media: [asset(30, 0), asset(31, 1), asset(32, 2)] }] })).toMatchObject({ brief: { suggestedFormat: 'single-image' } });
    // Several short reports of one event add up to a carousel pack with no picture or with one.
    const crowd = [short('pack-a'), short('pack-b', 'techcrunch-ai'), short('pack-c', 'the-verge'), short('pack-d', 'wired-ai')];
    expect(crowd.reduce((sum, item) => sum + item.text.trim().length, 0)).toBeGreaterThanOrEqual(DNESKAI_BRIEF_CAROUSEL_EVIDENCE_MIN);
    expect(crowd.every((item) => item.text.trim().length < DNESKAI_BRIEF_SINGLE_TEXT_LIMIT)).toBe(true);
    const none = buildDneskaiBrief({ ...base, members: crowd.map((candidate) => ({ candidate, media: [] })) });
    expect(none).toMatchObject({ brief: { suggestedFormat: 'carousel', media: [] } });
    expect(buildDneskaiBrief({ ...base, members: crowd.map((candidate, index) => ({ candidate, media: index ? [] : [asset(33, 0)] })) })).toMatchObject({ brief: { suggestedFormat: 'carousel' } });
    // The same text repeated by two reports counts once.
    const twin = report('techcrunch-ai', 'twin', 10, lone.text);
    expect(buildDneskaiBrief({ ...base, members: [{ candidate: lone, media: [] }, { candidate: twin, media: [] }] })).toMatchObject({ brief: { suggestedFormat: 'single-image' } });
    expect(dneskaiSuggestedFormat([])).toBe('single-image');
  });

  it('counts fetched article text in brief/2 and only the feed text in a strict brief/1', () => {
    const feed = report('openai-blog', 'article-pack', 0, 'Short feed text.');
    const input = { ...base, memberHash: dneskaiEventMemberHash([feed]), members: [{ candidate: feed, articleText: 'Public article prose. '.repeat(40), media: [] }] };
    expect(buildDneskaiBrief(input)).toMatchObject({ brief: { schemaVersion: 'dneskai-brief/2', suggestedFormat: 'carousel', media: [] } });
    expect(buildDneskaiBrief({ ...input, richEvidence: false })).toMatchObject({ brief: { schemaVersion: 'dneskai-brief/1', suggestedFormat: 'single-image' } });
  });

  it('offers no purged picture and never repeats one picture twice', () => {
    const outcome = buildDneskaiBrief({ ...base, members: [{ candidate: blog, media: [asset(7, 0, undefined, { purged: true }), asset(8, 1)] }, { candidate: crunch, media: [asset(8, 0)] }] });
    if (!('brief' in outcome)) throw new Error(outcome.code);
    expect(outcome.brief.media.map((item) => [item.assetSha256, item.candidateId])).toEqual([[sha(8), blog.id]]);
  });

  it('becomes a brief SourcePacket that parses, and refuses one that does not match its brief', () => {
    const outcome = buildDneskaiBrief({ ...base, members: [{ candidate: blog, media: [] }, { candidate: crunch, media: [] }] });
    if (!('brief' in outcome)) throw new Error(outcome.code);
    const packet = dneskaiBriefSourcePacket(outcome.brief);
    expect(packet).toMatchObject({ kind: 'brief', brand: 'dneskai', locale: 'cs', sourceId: base.eventId, sourceRevision: base.memberHash, canonicalUrl: blog.url, expiresAt: outcome.brief.expiresAt, eligible: true, content: { category: 'ai-news', image: null } });
    expect(packet.content.evidence.map((item) => [item.url, item.checkedAt])).toEqual([[blog.url, outcome.brief.observedAt], [crunch.url, outcome.brief.observedAt]]);
    expect(parseSourcePacket(packet)).toEqual(packet);
    for (const mutation of [{ sourceRevision: 'f'.repeat(64) }, { canonicalUrl: crunch.url }, { expiresAt: null }, { sourceId: 'other' }, { kind: 'article' as const }, { brand: 'devshark' as const, locale: 'en' as const }])
      expect(() => parseSourcePacket({ ...packet, ...mutation })).toThrow();
    expect(() => parseSourcePacket({ ...packet, content: { ...packet.content, evidence: [] } })).toThrow();
  });
});

describe('repetition against the last 14 days', () => {
  const brief = { evidence: [{ url: 'https://www.example.test/news/one?utm_source=x' }], media: [{ assetSha256: sha(1) }, { assetSha256: sha(2) }] } as Parameters<typeof dneskaiBriefRepeat>[0];
  it('matches canonical evidence URLs, identical pictures and recompressed copies, but not a template look-alike', () => {
    const phashes = new Map([[sha(2), '00000000000000ff'], [sha(3), '00000000000000f8'], [sha(4), '0000000000000f0f']]);
    expect(dneskaiBriefRepeat(brief, [{ id: 'r1', duplicateOf: 'r1', urls: ['https://example.test/news/one/'], assetSha256s: [] }], phashes)).toMatchObject({ by: 'url', coverage: { id: 'r1' } });
    expect(dneskaiBriefRepeat(brief, [{ id: 'r2', duplicateOf: 'r2', urls: [], assetSha256s: [sha(1)] }], phashes)).toMatchObject({ by: 'media' });
    expect(dneskaiBriefRepeat(brief, [{ id: 'r3', duplicateOf: 'r3', urls: [], assetSha256s: [sha(3)] }], phashes)).toMatchObject({ by: 'media' });
    expect(dneskaiBriefRepeat(brief, [{ id: 'r4', duplicateOf: 'r4', urls: ['https://example.test/news/two'], assetSha256s: [sha(4)] }], phashes)).toBeNull();
    // An ignored picture (a site-wide card) is not compared; the URLs still are.
    expect(dneskaiBriefRepeat(brief, [{ id: 'r2', duplicateOf: 'r2', urls: [], assetSha256s: [sha(1)] }], phashes, new Set([sha(1)]))).toBeNull();
    expect(dneskaiBriefRepeat(brief, [{ id: 'r1', duplicateOf: 'r1', urls: ['https://example.test/news/one/'], assetSha256s: [sha(1)] }], phashes, new Set([sha(1)]))).toMatchObject({ by: 'url' });
  });

  it('catches a follow-up with a new URL and a new picture by its headline (briefs-15)', () => {
    const covered = { id: 'r5', duplicateOf: 'r5', urls: ['https://example.test/news/launch'], assetSha256s: [sha(5)],
      titles: ['OpenAI releases GPT-6', 'GPT-6 is here'] };
    const followUp = { evidence: [{ url: 'https://other.example.test/2026/10/gpt-6-free', title: 'OpenAI releases GPT-6 to free users' }], media: [{ assetSha256: sha(6) }] } as Parameters<typeof dneskaiBriefRepeat>[0];
    expect(dneskaiBriefRepeat(followUp, [covered], new Map())).toMatchObject({ by: 'title', coverage: { id: 'r5' } });
    // Only the first line of a title is compared, as event grouping reads it.
    const captioned = { ...followUp, evidence: [{ url: 'https://www.instagram.com/p/x/', title: 'OpenAI releases GPT-6 to free users\nFull caption with many other words about pricing and plans' }] } as Parameters<typeof dneskaiBriefRepeat>[0];
    expect(dneskaiBriefRepeat(captioned, [covered], new Map())).toMatchObject({ by: 'title' });
    // A URL match still wins and is reported as such.
    expect(dneskaiBriefRepeat({ ...followUp, evidence: [...followUp.evidence, { url: 'https://example.test/news/launch', title: 'Unrelated' }] } as Parameters<typeof dneskaiBriefRepeat>[0], [covered], new Map())).toMatchObject({ by: 'url' });
  });

  it('never blocks a genuinely new story on its headline', () => {
    const covered = { id: 'r6', duplicateOf: 'r6', urls: ['https://example.test/news/ollama-0-12-6'], assetSha256s: [], titles: ['Ollama 0.12.6: faster Gemma 3 support on Apple silicon', 'Anthropic raises $30B in new funding'] };
    const story = (title: string) => ({ evidence: [{ url: 'https://example.test/news/new', title }], media: [{ assetSha256: sha(7) }] }) as Parameters<typeof dneskaiBriefRepeat>[0];
    // A different version or figure is a different event, however similar the rest reads.
    expect(dneskaiBriefRepeat(story('Ollama 0.12.7: faster Gemma 3 support on Apple silicon'), [covered], new Map())).toBeNull();
    expect(dneskaiBriefRepeat(story('Anthropic raises $40B in new funding'), [covered], new Map())).toBeNull();
    // Same company, different story.
    expect(dneskaiBriefRepeat(story('Anthropic opens an office in Prague'), [covered], new Map())).toBeNull();
    // The reworded event tier (Jaccard 0.45 with an entity) groups within 72 hours but does not mark a repeat over 14 days.
    const reworded = { id: 'r7', duplicateOf: 'r7', urls: [], assetSha256s: [], titles: ['Mistral opens Paris lab, hires engineers'] };
    expect(dneskaiHeadlinesMatch('Mistral opens Paris lab for robotics', 'Mistral opens Paris lab, hires engineers')).toBe(true);
    expect(dneskaiBriefRepeat(story('Mistral opens Paris lab for robotics'), [reworded], new Map())).toBeNull();
    // Coverage without titles is compared by URL and picture only.
    expect(dneskaiBriefRepeat(story('Ollama 0.12.6: faster Gemma 3 support on Apple silicon'), [{ ...covered, titles: undefined }], new Map())).toBeNull();
    expect(dneskaiBriefRepeat(story('Ollama 0.12.6: faster Gemma 3 support on Apple silicon'), [covered], new Map())).toMatchObject({ by: 'title' });
  });

  it('treats a picture three articles of one site carry as a site-wide card, not the same reports on three sites', () => {
    const arxiv = ['https://arxiv.org/abs/2610.00001', 'https://arxiv.org/abs/2610.00002v2', 'https://www.arxiv.org/abs/2610.00003?utm_source=x'].map((url) => ({ sha256: sha(1), url }));
    const story = ['https://www.theverge.com/news/1', 'https://techcrunch.com/2026/10/20/x', 'https://arstechnica.com/ai/x'].map((url) => ({ sha256: sha(2), url }));
    expect([...dneskaiSitewidePictures([...arxiv, ...story])]).toEqual([sha(1)]);
    // Two articles of one site, or one article listed twice, are not enough.
    expect(dneskaiSitewidePictures([...arxiv.slice(0, 2), { sha256: sha(1), url: 'https://arxiv.org/abs/2610.00001/' }]).size).toBe(0);
  });
});

type Calls = Array<[string, ...unknown[]]>;
function fakeStore(rows: DneskaiBriefRow[], members: DneskaiCandidate[], options: { owed?: string[]; account?: boolean; coverage?: Parameters<typeof dneskaiBriefRepeat>[1]; media?: Record<string, DneskaiMediaAssetView[]>; articles?: Array<{ sha256: string; url: string }> } = {}) {
  const calls: Calls = [];
  const requests: unknown[] = [];
  const store: DneskaiBriefStore = {
    run: async () => ({ id: runId, date: '2026-10-20', target_date: '2026-10-21', status: 'complete' }),
    briefs: async () => rows.map((row) => ({ ...row })),
    members: async (_owner, _project, ids) => members.filter((item) => ids.includes(item.id)).map((item) => ({ id: item.id, status: item.status, target_date: item.targetDate, content_hash: item.contentHash, candidate: item })),
    owedMedia: async (_owner, _project, ids) => new Set((options.owed ?? []).filter((id) => ids.includes(id))),
    media: async (_owner, _project, id) => ({ assets: options.media?.[id] ?? [] }) as unknown as DneskaiMediaCandidateView,
    coverage: async () => [...(options.coverage ?? [])],
    phashes: async () => new Map(),
    pictureArticles: async (_owner, _project, sha256s, exclude) => { calls.push(['pictureArticles', [...sha256s], [...exclude]]); return options.articles ?? []; },
    takenSlots: async () => [],
    account: async () => options.account ? { remote_account_id: '17840000000000000', handle: 'dneskai' } : null,
    prepare: async (_owner, id, brief, scheduledAt, status, code) => { calls.push(['prepare', id, status, code, scheduledAt]); const row = rows.find((item) => item.id === id)!; Object.assign(row, { status, code, ...(brief ? { brief, scheduled_at: scheduledAt } : {}) }); },
    skip: async (_owner, id, code, duplicateOf) => { calls.push(['skip', id, code, duplicateOf]); Object.assign(rows.find((item) => item.id === id)!, { status: 'skipped', code }); },
    ingest: async (_owner, packet) => { calls.push(['ingest', packet.sourceId]); return { id: '66666666-6666-4666-8666-666666666666' }; },
    admit: async (_owner, id) => { calls.push(['admit', id]); return { campaignId: '77777777-7777-4777-8777-777777777777', entryId: '88888888-8888-4888-8888-888888888888', entryVersion: 1 }; },
    enqueue: async (_owner, request) => { requests.push(request); return { jobId: '99999999-9999-4999-8999-999999999999', status: 'queued', duplicate: false }; },
    queued: async (_owner, id, jobId) => { calls.push(['queued', id, jobId]); Object.assign(rows.find((item) => item.id === id)!, { status: 'queued', job_id: jobId }); },
  };
  return { store, calls, requests };
}
const briefRow = (id: string, rank: number, items: DneskaiCandidate[], category: DneskaiBriefRow['category'] = 'ai-news'): DneskaiBriefRow => ({
  id, user_id: owner, project_id: project, run_id: runId, event_id: dneskaiEventId(items[0]!.id), target_date: '2026-10-21', rank, category, member_ids: items.map((item) => item.id),
  lead_candidate_id: items[0]!.id, member_hash: dneskaiEventMemberHash(items), status: 'pending', code: null, brief: null, scheduled_at: null, calendar_entry_id: null, job_id: null, created_at: '', updated_at: '',
});

describe('createDneskaiBriefs over a store', () => {
  const now = () => new Date('2026-10-20T21:00:00Z');
  const a1 = report('openai-blog', 'a1', 0), a2 = report('the-verge', 'a2', 10), b1 = report('hf-blog', 'b1', 20, undefined, { category: 'tool' });
  const ids = (brief: string, rank: number) => `${brief.padStart(8, '0')}-0000-4000-8000-00000000000${rank}`;

  it('waits while a member still owes media and builds nothing for that event', async () => {
    const rows = [briefRow(ids('a', 1), 1, [a1, a2]), briefRow(ids('b', 2), 2, [b1], 'tool')];
    const { store, calls } = fakeStore(rows, [a1, a2, b1], { owed: [a2.id], account: false });
    const result = await createDneskaiBriefsWithStore(store, { owner, project, runId }, { now });
    expect(result.pending).toBe(true);
    expect(result.created).toEqual([{ briefId: rows[1]!.id, eventId: rows[1]!.event_id, jobId: null }]);
    // The waiting event keeps the better slot; the second takes 12:30.
    expect(calls).toEqual([['prepare', rows[1]!.id, 'pending', 'account-unavailable', '2026-10-21T10:30:00.000Z']]);
  });

  it('holds a built brief as account-unavailable without a job, and a second call creates nothing new but keeps waiting', async () => {
    const rows = [briefRow(ids('a', 1), 1, [a1, a2])];
    const { store, calls } = fakeStore(rows, [a1, a2], { account: false });
    expect(await createDneskaiBriefsWithStore(store, { owner, project, runId }, { now })).toEqual({ created: [{ briefId: rows[0]!.id, eventId: rows[0]!.event_id, jobId: null }], skipped: [], pending: true });
    expect(rows[0]).toMatchObject({ status: 'pending', code: 'account-unavailable', scheduled_at: '2026-10-21T06:00:00.000Z' });
    expect(await createDneskaiBriefsWithStore(store, { owner, project, runId }, { now })).toEqual({ created: [], skipped: [], pending: true });
    expect(calls.filter(([name]) => name === 'enqueue' || name === 'admit')).toEqual([]);
  });

  it('rechecks briefs held for the account without the media and slot reads, and still lapses them', async () => {
    const rows = [briefRow(ids('a', 1), 1, [a1, a2])];
    const { store } = fakeStore(rows, [a1, a2], { account: false });
    expect((await createDneskaiBriefsWithStore(store, { owner, project, runId }, { now })).pending).toBe(true);
    const owedMedia = vi.spyOn(store, 'owedMedia'), takenSlots = vi.spyOn(store, 'takenSlots'), coverage = vi.spyOn(store, 'coverage'), members = vi.spyOn(store, 'members');
    expect(await createDneskaiBriefsWithStore(store, { owner, project, runId }, { now })).toEqual({ created: [], skipped: [], pending: true });
    // 07:45 in Prague: the held 08:00 brief lapses as before.
    expect(await createDneskaiBriefsWithStore(store, { owner, project, runId }, { now: () => new Date('2026-10-21T05:45:00Z') })).toEqual({ created: [], skipped: [{ eventId: rows[0]!.event_id, code: 'brief-slot-passed' }], pending: false });
    expect([owedMedia, takenSlots, coverage, members].map((spy) => spy.mock.calls.length)).toEqual([0, 0, 0, 0]);
  });

  it('admits a brief as one job whose request carries the brief SourcePacket, then never twice', async () => {
    const rows = [briefRow(ids('a', 1), 1, [a1, a2])];
    const { store, calls, requests } = fakeStore(rows, [a1, a2], { account: true, media: { [a1.id]: [asset(9, 0)] } });
    const result = await createDneskaiBriefsWithStore(store, { owner, project, runId }, { now });
    expect(result).toEqual({ created: [{ briefId: rows[0]!.id, eventId: rows[0]!.event_id, jobId: '99999999-9999-4999-8999-999999999999' }], skipped: [], pending: false });
    expect(calls.map(([name]) => name)).toEqual(['prepare', 'ingest', 'admit', 'queued']);
    const request = requests[0] as ReturnType<typeof dneskaiBriefGenerationRequest>;
    expect(request).toMatchObject({ schemaVersion: 'marketing-job/1', calendarEntryId: '88888888-8888-4888-8888-888888888888', calendarEntryVersion: 1,
      generation: { account: { platform: 'instagram', handle: 'dneskai' }, scheduledAt: '2026-10-21T06:00:00.000Z', consent: true, knowledge: [] } });
    expect(request).not.toHaveProperty('template');
    expect(request.idempotencyKey).toBe(request.generation.revisionId);
    expect(GenerationInputSchema.parse(request.generation)).toBeTruthy();
    const packet = parseSourcePacket(request.generation.source);
    expect(packet).toMatchObject({ kind: 'brief', sourceId: rows[0]!.event_id, sourceRevision: rows[0]!.member_hash, canonicalUrl: a1.url });
    expect(packet.brief?.media.map((item) => item.assetSha256)).toEqual([sha(9)]);
    expect(await createDneskaiBriefsWithStore(store, { owner, project, runId }, { now })).toEqual({ created: [], skipped: [], pending: false });
  });

  it('admits a brief for a review-only slot while every publishing slot of the day is taken', async () => {
    const rows = [briefRow(ids('a', 1), 1, [a1, a2])];
    const { store, calls, requests } = fakeStore(rows, [a1, a2], { account: true, media: { [a1.id]: [asset(9, 0)] } });
    const reviewOnly = dneskaiReviewOnlySlots('2026-10-21');
    store.takenSlots = async () => [...dneskaiBriefSlots('2026-10-21'), reviewOnly[0]!];
    // The same day with publishing slots only has nothing left.
    const full = fakeStore([briefRow(ids('a', 1), 1, [a1, a2])], [a1, a2], { account: true });
    full.store.takenSlots = async () => dneskaiBriefSlots('2026-10-21');
    expect((await createDneskaiBriefsWithStore(full.store, { owner, project, runId }, { now })).skipped).toEqual([{ eventId: rows[0]!.event_id, code: 'brief-slot-unavailable' }]);
    const result = await createDneskaiBriefsWithStore(store, { owner, project, runId }, { now, slotInstants: dneskaiReviewOnlySlots });
    expect(result.created).toEqual([{ briefId: rows[0]!.id, eventId: rows[0]!.event_id, jobId: '99999999-9999-4999-8999-999999999999' }]);
    expect(calls[0]).toEqual(['prepare', rows[0]!.id, 'ready', null, reviewOnly[1]]);
    expect((requests[0] as ReturnType<typeof dneskaiBriefGenerationRequest>).generation.scheduledAt).toBe(reviewOnly[1]);
    // After the day's last publishing slot the review-only day is still open: 21:30 in Prague.
    const late = fakeStore([briefRow(ids('a', 1), 1, [a1, a2])], [a1, a2], { account: true });
    expect((await createDneskaiBriefsWithStore(late.store, { owner, project, runId }, { now: () => new Date('2026-10-21T19:30:00Z'), slotInstants: dneskaiReviewOnlySlots })).created).toHaveLength(1);
  });

  it('skips a repeat of recent coverage and marks its reports as duplicates of what covered it', async () => {
    const rows = [briefRow(ids('a', 1), 1, [a1, a2])];
    const { store, calls } = fakeStore(rows, [a1, a2], { account: true, coverage: [{ id: 'rev', duplicateOf: 'revision-1', urls: [a2.url], assetSha256s: [] }] });
    expect(await createDneskaiBriefsWithStore(store, { owner, project, runId }, { now })).toEqual({ created: [], skipped: [{ eventId: rows[0]!.event_id, code: 'collection-already-covered' }], pending: false });
    expect(calls).toEqual([['skip', rows[0]!.id, 'collection-already-covered', 'revision-1']]);
  });

  it('repeats on a recent post’s picture, but not on a site-wide card that other articles of the site carry', async () => {
    const coverage = [{ id: 'rev', duplicateOf: 'revision-1', urls: ['https://example.test/other-story'], assetSha256s: [sha(9)] }];
    const repeated = fakeStore([briefRow(ids('a', 1), 1, [a1, a2])], [a1, a2], { account: true, coverage, media: { [a1.id]: [asset(9, 0)] }, articles: [{ sha256: sha(9), url: 'https://openai.example.test/one' }] });
    expect((await createDneskaiBriefsWithStore(repeated.store, { owner, project, runId }, { now })).skipped).toEqual([{ eventId: dneskaiEventId(a1.id), code: 'collection-already-covered' }]);
    expect(repeated.calls.find(([name]) => name === 'pictureArticles')).toEqual(['pictureArticles', [sha(9)], [a1.id, a2.id]]);
    const card = fakeStore([briefRow(ids('a', 1), 1, [a1, a2])], [a1, a2], { account: true, coverage, media: { [a1.id]: [asset(9, 0)] },
      articles: ['one', 'two', 'three'].map((slug) => ({ sha256: sha(9), url: `https://openai.example.test/${slug}` })) });
    const result = await createDneskaiBriefsWithStore(card.store, { owner, project, runId }, { now });
    expect(result.skipped).toEqual([]);
    expect(result.created).toHaveLength(1);
  });

  it('leaves the slot of a skipped repeat to the next event', async () => {
    const rows = [briefRow(ids('a', 1), 1, [a1, a2]), briefRow(ids('b', 2), 2, [b1], 'tool')];
    const { store } = fakeStore(rows, [a1, a2, b1], { account: false, coverage: [{ id: 'rev', duplicateOf: 'revision-1', urls: [a1.url], assetSha256s: [] }] });
    const result = await createDneskaiBriefsWithStore(store, { owner, project, runId }, { now });
    expect(result.skipped).toEqual([{ eventId: rows[0]!.event_id, code: 'collection-already-covered' }]);
    expect(rows[1]).toMatchObject({ status: 'pending', code: 'account-unavailable', scheduled_at: '2026-10-21T06:00:00.000Z' });
  });

  it('skips an event whose members changed since selection, and closes a target day whose slots have passed', async () => {
    const changed = briefRow(ids('a', 1), 1, [a1, a2]);
    const { store, calls } = fakeStore([changed], [a1, { ...a2, status: 'duplicate' }], { account: true });
    await createDneskaiBriefsWithStore(store, { owner, project, runId }, { now });
    expect(calls).toEqual([['skip', changed.id, 'brief-members-changed', null]]);
    const late = fakeStore([briefRow(ids('b', 1), 1, [b1], 'tool')], [b1], { owed: [b1.id] });
    expect(await createDneskaiBriefsWithStore(late.store, { owner, project, runId }, { now: () => new Date('2026-10-21T19:00:00Z') })).toMatchObject({ skipped: [{ code: 'brief-target-date-passed' }], pending: false });
  });

  it('closes each brief by its own day, so a brief the owner moved to the next day outlives its run’s day (briefs-07)', async () => {
    const closed = briefRow(ids('b', 1), 1, [b1], 'tool');
    const moved = { ...briefRow(ids('a', 2), 2, [a1]), target_date: '2026-10-22', code: 'owner-reslot', scheduled_at: '2026-10-22T06:00:00.000Z' };
    const built = buildDneskaiBrief({ eventId: moved.event_id, memberHash: moved.member_hash, targetDate: '2026-10-22', category: 'ai-news', scheduledAt: '2026-10-22T06:00:00.000Z', observedAt: new Date('2026-10-20T21:00:00Z'), members: [{ candidate: a1, media: [] }] });
    if (!('brief' in built)) throw new Error('fixture brief invalid');
    moved.brief = built.brief;
    const { store, calls } = fakeStore([closed, moved], [a1, b1], { account: false });
    const result = await createDneskaiBriefsWithStore(store, { owner, project, runId }, { now: () => new Date('2026-10-21T19:00:00Z') });
    expect(calls).toEqual([['skip', closed.id, 'brief-target-date-passed', null]]);
    expect(result).toMatchObject({ pending: true, skipped: [{ code: 'brief-target-date-passed' }] });
  });

  it('reports pending while the run is still collecting', async () => {
    const { store } = fakeStore([], []);
    store.run = async () => ({ id: runId, date: '2026-10-20', target_date: '2026-10-21', status: 'running' });
    expect(await createDneskaiBriefsWithStore(store, { owner, project, runId }, { now })).toEqual({ created: [], skipped: [], pending: true });
  });

  it.each([['job-budget-exhausted', true], ['marketing-consent-required', true], ['job-enqueue-failed', true], ['source-unavailable', false], ['template-revision-mismatch', false]] as const)(
    'stays pending after a %s admission failure only when it can pass (%s)', async (code, pending) => {
      const rows = [briefRow(ids('a', 1), 1, [a1, a2])];
      const { store } = fakeStore(rows, [a1, a2], { account: true });
      store.enqueue = async () => { throw new MarketingWorkerRuntimeError(code); };
      expect(await createDneskaiBriefsWithStore(store, { owner, project, runId }, { now })).toEqual({ created: [], skipped: [{ eventId: rows[0]!.event_id, code }], pending });
      expect(rows[0]).toMatchObject({ status: 'ready', code });
    });

  describe('under the five-minute scheduler tick', () => {
    /** The briefs step of runMarketingTick over this store; every other category has nothing to do. */
    function scheduled(store: DneskaiBriefStore, start: string) {
      const clock = { at: Date.parse(start) };
      const leases = new Map<string, Record<string, unknown>>();
      const schedulerStore: MarketingSchedulerStore = {
        beginTick: async () => true, finishTick: async () => true, saveState: async () => true, pruneTicks: async () => 0,
        acquire: async (lease) => ({ acquired: true, until: new Date(clock.at + 90_000).toISOString(), state: structuredClone(leases.get(lease) ?? {}) }),
        release: async (lease, _holder, update) => { if (update.state) leases.set(lease, structuredClone(update.state)); return true; },
      };
      const createBriefs = vi.fn((input: Parameters<MarketingSchedulerPorts['createBriefs']>[0]) => createDneskaiBriefsWithStore(store, input, { now: () => new Date(clock.at) }));
      const ports = {
        store: schedulerStore, dneskaiProject: async () => project, createBriefs, collectionRuns: async () => [{ id: runId, date: '2026-10-20', status: 'complete', pilot: false }],
        pendingMedia: async () => [], publicationWork: async () => false, nextReconciliation: async () => null, tokenMetadata: async () => [],
      } as unknown as MarketingSchedulerPorts;
      let ticks = 0;
      const tick = async () => {
        const result = await runMarketingTick({ owner, env: { MARKETING_DNESKAI_COLLECTION_ENABLED: 'true', DNESKAI_NEW_TOPICS_ENABLED: 'true' }, ports, now: () => new Date(clock.at) }, { tick: `aaaaaaaa-aaaa-4aaa-8aaa-${String(++ticks).padStart(12, '0')}`, kind: 'minute' });
        clock.at += 5 * 60_000;
        return result.did.find((step) => step.category === 'briefs')!;
      };
      return { tick, createBriefs, clock };
    }

    it('admits a brief held for the account on the first tick after the owner verifies it', async () => {
      const rows = [briefRow(ids('a', 1), 1, [a1, a2])];
      const options = { account: false };
      const { store, requests } = fakeStore(rows, [a1, a2], options);
      const { tick, createBriefs } = scheduled(store, '2026-10-20T21:00:00Z');
      expect(await tick()).toMatchObject({ status: 'done', pending: true, detail: { created: 1, jobs: 0 } });
      expect(await tick()).toMatchObject({ status: 'noop', pending: true, detail: { created: 0 } });
      options.account = true;
      expect(await tick()).toMatchObject({ status: 'done', detail: { created: 1, jobs: 1 } });
      expect(rows[0]).toMatchObject({ status: 'queued', job_id: '99999999-9999-4999-8999-999999999999' });
      expect(await tick()).toMatchObject({ status: 'noop', code: 'briefs-current' });
      expect(requests).toHaveLength(1);
      expect(createBriefs).toHaveBeenCalledTimes(3);
    });

    it('does not admit a held brief whose slot is less than 30 minutes away when the account is verified', async () => {
      const rows = [briefRow(ids('a', 1), 1, [a1, a2])];
      const options = { account: false };
      const { store, requests, calls } = fakeStore(rows, [a1, a2], options);
      const { tick, clock } = scheduled(store, '2026-10-20T21:00:00Z');
      expect(await tick()).toMatchObject({ pending: true });
      expect(rows[0]).toMatchObject({ scheduled_at: '2026-10-21T06:00:00.000Z' });
      // 07:57 in Prague: three minutes before the brief's 08:00 slot.
      options.account = true;
      clock.at = Date.parse('2026-10-21T05:57:00Z');
      const late = await tick();
      expect(late).toMatchObject({ status: 'noop', detail: { created: 0, jobs: 0, skipped: 1 } });
      expect(late.pending).toBeUndefined();
      expect(rows[0]).toMatchObject({ status: 'skipped', code: 'brief-slot-passed' });
      expect(requests).toEqual([]);
      expect(calls.filter(([name]) => name === 'admit' || name === 'ingest')).toEqual([]);
    });

    it('builds a brief again on the next tick when storing it first failed in the store', async () => {
      const rows = [briefRow(ids('a', 1), 1, [a1, a2])];
      const { store, requests } = fakeStore(rows, [a1, a2], { account: true });
      const prepare = store.prepare;
      let failing = true;
      store.prepare = async (...args) => { if (failing) { failing = false; throw new DneskaiBriefError('brief-store-unavailable'); } return prepare(...args); };
      const { tick } = scheduled(store, '2026-10-20T21:00:00Z');
      expect(await tick()).toMatchObject({ status: 'noop', pending: true, detail: { created: 0, skipped: 1 } });
      expect(rows[0]).toMatchObject({ status: 'pending', brief: null });
      expect(await tick()).toMatchObject({ status: 'done', detail: { created: 1, jobs: 1 } });
      expect(rows[0]).toMatchObject({ status: 'queued', scheduled_at: '2026-10-21T06:00:00.000Z' });
      expect(await tick()).toMatchObject({ status: 'noop', code: 'briefs-current' });
      expect(requests).toHaveLength(1);
    });

    it('retries a job admission the daily budget refused on the next tick', async () => {
      const rows = [briefRow(ids('a', 1), 1, [a1, a2])];
      const { store, requests } = fakeStore(rows, [a1, a2], { account: true });
      const enqueue = store.enqueue;
      let refused = true;
      store.enqueue = async (who, request) => { if (refused) throw new MarketingWorkerRuntimeError('job-budget-exhausted'); return enqueue(who, request); };
      const { tick } = scheduled(store, '2026-10-20T21:00:00Z');
      expect(await tick()).toMatchObject({ status: 'noop', pending: true, detail: { created: 0, skipped: 1 } });
      expect(rows[0]).toMatchObject({ status: 'ready', code: 'job-budget-exhausted' });
      refused = false;
      expect(await tick()).toMatchObject({ status: 'done', detail: { created: 1, jobs: 1 } });
      expect(await tick()).toMatchObject({ status: 'noop', code: 'briefs-current' });
      expect(requests).toHaveLength(1);
    });

    it('stops calling once the target day has no slot left for a brief that never got its account', async () => {
      const rows = [briefRow(ids('a', 1), 1, [a1, a2])];
      const { store } = fakeStore(rows, [a1, a2], { account: false });
      const { tick, createBriefs, clock } = scheduled(store, '2026-10-20T21:00:00Z');
      expect(await tick()).toMatchObject({ pending: true });
      // 21:00 in Prague on the target day: the last slot is less than 30 minutes away.
      clock.at = Date.parse('2026-10-21T18:00:00Z');
      const closing = await tick();
      expect(closing).toMatchObject({ status: 'noop', detail: { skipped: 1 } });
      expect(closing.pending).toBeUndefined();
      // The held brief had the 21:00 slot: it lapses as its slot passing, as the owner brief describes.
      expect(rows[0]).toMatchObject({ status: 'skipped', code: 'brief-slot-passed' });
      expect(await tick()).toMatchObject({ status: 'noop', code: 'briefs-current' });
      expect(createBriefs).toHaveBeenCalledTimes(2);
    });
  });
});

describe('other events for the Sources tab', () => {
  it('groups unselected reports into one held or duplicate event each, primary first, without the briefed ones', async () => {
    const { dneskaiOtherEventViews } = await import('@/lib/marketing/dneskai-brief-read');
    const a = syntheticCandidate('techcrunch-ai', 'o1', 'Synthetic robot dog learns to open doors', { status: 'duplicate', reason: 'collection-already-covered', fetchedAt: '2026-10-20T21:00:00Z' });
    const b = syntheticCandidate('mit-tech-review', 'o2', 'Synthetic robot dog learns to open doors', { status: 'new', fetchedAt: '2026-10-20T20:05:00Z' });
    const c = syntheticCandidate('wired-ai', 'o3', 'Synthetic satellite outage explained', { status: 'held', reason: 'collection-review-relevance', fetchedAt: '2026-10-20T19:00:00Z' });
    const briefed = syntheticCandidate('openai-blog', 'o4', 'Synthetic launch already briefed', { status: 'new' });
    const views = dneskaiOtherEventViews([a, b, c, briefed], new Set([briefed.id]));
    expect(views.map((view) => [view.status, view.reason, view.members.map((member) => [member.candidateId, member.role])])).toEqual([
      ['duplicate', 'collection-already-covered', [[b.id, 'primary'], [a.id, 'supporting']]],
      ['held', 'collection-review-relevance', [[c.id, 'primary']]],
    ]);
  });

  // SEL-05: an unselected event says which stored selection rule it fails, from the candidate alone.
  it('explains why an open event was not selected, rule by rule, from the stored lead report', async () => {
    const { dneskaiOtherEventViews } = await import('@/lib/marketing/dneskai-brief-read');
    const now = new Date('2026-10-21T21:00:00Z');
    const fresh = '2026-10-21T12:00:00Z', old = '2026-10-18T12:00:00Z';
    const make = (id: string, title: string, patch: Partial<DneskaiCandidate>) => syntheticCandidate('techcrunch-ai', id, title, { status: 'new', reason: null, duplicateOf: null, publishedAt: fresh, fetchedAt: fresh, category: 'ai-news', relevance: 0.9, ...patch });
    const views = dneskaiOtherEventViews([
      make('s1', 'Synthetic unclassified quantum notebook', { category: null, relevance: null }),
      make('s2', 'Synthetic gardening robot fair', { category: 'other', relevance: 0.95 }),
      make('s3', 'Synthetic chip tariff memo', { category: 'tech-news', relevance: 0.6 }),
      make('s4', 'Synthetic model benchmark leak', { publishedAt: old, dateEstimated: true }),
      make('s5', 'Synthetic marketing playbook release', { category: 'marketing', relevance: 0.91, publishedAt: old }),
      make('s6', 'Synthetic satellite outage explained', { status: 'held', reason: 'collection-source-date-unavailable-or-stale', relevance: 0.4 }),
    ], new Set(), 30, now);
    const byTitle = (word: string) => views.find((view) => view.members[0]!.title.includes(word))!;
    expect(byTitle('quantum').selection).toEqual({ code: 'selection-unclassified', category: null, relevance: null, publishedAt: fresh });
    expect(byTitle('gardening').selection).toMatchObject({ code: 'selection-off-topic', category: 'other' });
    expect(byTitle('tariff').selection).toMatchObject({ code: 'selection-below-floor', category: 'tech-news', relevance: 0.6 });
    expect(byTitle('benchmark').selection).toEqual({ code: 'selection-outside-window', category: 'ai-news', relevance: 0.9, publishedAt: old, dateEstimated: true });
    // Thirty days for topics other than AI and tech news: three days old still qualifies, so it simply lost.
    expect(byTitle('playbook').selection).toMatchObject({ code: 'selection-not-picked', category: 'marketing', relevance: 0.91 });
    // A held event keeps its own reason; it gets the facts but no selection code.
    expect(byTitle('satellite')).toMatchObject({ status: 'held', reason: 'collection-source-date-unavailable-or-stale', selection: { code: null, relevance: 0.4 } });
  });

  it('leads with an eligible report when an event mixes eligible and weaker ones, and shows up to 30 events', async () => {
    const { dneskaiOtherEventViews, dneskaiEventSelection } = await import('@/lib/marketing/dneskai-brief-read');
    const now = new Date('2026-10-21T21:00:00Z');
    const base = { status: 'new' as const, reason: null, duplicateOf: null, publishedAt: '2026-10-21T10:00:00Z', fetchedAt: '2026-10-21T10:00:00Z', category: 'ai-news' as const };
    const weak = syntheticCandidate('wired-ai', 'w1', 'Synthetic agent launch', { ...base, relevance: 0.99, publishedAt: '2026-10-10T10:00:00Z' });
    const strong = syntheticCandidate('openai-blog', 'w2', 'Synthetic agent launch', { ...base, relevance: 0.86 });
    expect(dneskaiEventSelection([weak, strong], 'new', now)).toMatchObject({ code: 'selection-not-picked', relevance: 0.86 });
    const many = Array.from({ length: 40 }, (_, index) => syntheticCandidate('techcrunch-ai', `m${index}`, `Synthetic distinct headline number ${index} ${'xyz'.repeat(index % 5)} topic${index}`, { ...base, fetchedAt: new Date(Date.parse(base.fetchedAt) - index * 60000).toISOString() }));
    expect(dneskaiOtherEventViews(many, new Set(), undefined, now)).toHaveLength(30);
  });

  it('mirrors the eligibility thresholds of the finish function it explains', async () => {
    const { DNESKAI_SELECTION_RELEVANCE_FLOOR, DNESKAI_SELECTION_NEWS_WINDOW_HOURS, DNESKAI_SELECTION_WINDOW_DAYS } = await import('@/lib/marketing/dneskai-brief-read');
    const { readFileSync } = await import('node:fs');
    const sql = readFileSync(new URL('../../supabase/migrations/20261021124058_dneskai_events_briefs_finish.sql', import.meta.url), 'utf8');
    const eligible = sql.slice(sql.indexOf('), eligible as ('), sql.indexOf('), leads as ('));
    expect(eligible).toContain(`(candidate->>'relevance')::numeric>=${DNESKAI_SELECTION_RELEVANCE_FLOOR}`);
    expect(eligible).toContain(`candidate->>'category' in('ai-news','tech-news') then interval '${DNESKAI_SELECTION_NEWS_WINDOW_HOURS} hours' else interval '${DNESKAI_SELECTION_WINDOW_DAYS} days'`);
    expect(eligible).toContain("candidate->>'category'<>'other'");
    // 20261022180000 (decisions 11 and 12) keeps the same eligibility and changes only the ranking that the
    // relevance-first explanation names: at most one event outside ai-news and tech-news, then relevance.
    const prior = readFileSync(new URL('../../supabase/migrations/20261022160000_dneskai_event_majority_category.sql', import.meta.url), 'utf8');
    const next = readFileSync(new URL('../../supabase/migrations/20261022180000_dneskai_relevance_first_selection.sql', import.meta.url), 'utf8');
    const eligibleOf = (body: string) => body.slice(body.indexOf('), eligible as ('), body.indexOf('), heads as ('));
    expect(eligibleOf(next)).toBe(eligibleOf(prior));
    expect(next).toContain("from ranked where news or slot_rank=1 order by relevance desc,published_at desc,event_id limit 4");
  });

  it('names the relevance-first rule for an eligible, unpicked event when selection v2 is on', async () => {
    const { dneskaiOtherEventViews, dneskaiEventSelection } = await import('@/lib/marketing/dneskai-brief-read');
    const now = new Date('2026-10-21T21:00:00Z');
    const item = syntheticCandidate('openai-blog', 'v2', 'Synthetic agent launch', { status: 'new', reason: null, duplicateOf: null, publishedAt: '2026-10-21T10:00:00Z', fetchedAt: '2026-10-21T10:00:00Z', category: 'tool', relevance: 0.9 });
    expect(dneskaiEventSelection([item], 'new', now)).toMatchObject({ code: 'selection-not-picked' });
    expect(dneskaiEventSelection([item], 'new', now, true)).toMatchObject({ code: 'selection-not-picked-relevance', category: 'tool' });
    expect(dneskaiOtherEventViews([item], new Set(), 30, now, true)[0]!.selection).toMatchObject({ code: 'selection-not-picked-relevance' });
    // A rule the report fails keeps its own code under either policy.
    expect(dneskaiEventSelection([{ ...item, relevance: 0.5 }], 'new', now, true)).toMatchObject({ code: 'selection-below-floor' });
  });
});


describe('brief/2 evidence with v1 compatibility',()=>{
 it('carries source prose and image descriptions into the brief, packet and model offer',async()=>{
  const candidate=report('openai-blog','rich-page',0,'Short feed text.');
  const articleText='Richer public article evidence. '.repeat(30);
  const outcome=buildDneskaiBrief({eventId:dneskaiEventId(candidate.id),memberHash:dneskaiEventMemberHash([candidate]),targetDate:'2026-10-21',category:'ai-news',scheduledAt:'2026-10-21T06:00:00Z',observedAt:new Date('2026-10-20T20:30:00Z'),members:[{candidate,articleText,media:[asset(19,0,undefined,{sourceAltText:'A source description.'})]}]});
  if(!('brief' in outcome))throw new Error(outcome.code);
  expect(outcome.brief).toMatchObject({schemaVersion:'dneskai-brief/2',suggestedFormat:'carousel',evidence:[{articleText}],media:[{sourceAltText:'A source description.'}]});
  const packet=dneskaiBriefSourcePacket(outcome.brief);expect(packet.content.body).toContain(articleText.trim());
  const {dneskaiBriefOffer,dneskaiBriefPrompt}=await import('@/lib/marketing/dneskai-generation');
  const offer=dneskaiBriefOffer(outcome.brief,['Test publisher']);expect(offer.evidence[0]!.excerpt).toContain('Richer public article evidence.');
  expect(JSON.parse(dneskaiBriefPrompt(offer)).media[0].sourceAltText).toBe('A source description.');
  const {DneskaiBriefSchema}=await import('@/lib/marketing/dneskai-brief');
  const legacy={...outcome.brief,schemaVersion:'dneskai-brief/1',evidence:outcome.brief.evidence.map(({...e})=>{delete (e as {articleText?:string}).articleText;return e;}),media:outcome.brief.media.map(({...m})=>{delete (m as {sourceAltText?:string}).sourceAltText;return m;})};
  expect(DneskaiBriefSchema.safeParse(legacy).success).toBe(true);
  expect(DneskaiBriefSchema.safeParse({...legacy,evidence:outcome.brief.evidence}).success).toBe(false);
 });
 it('never turns a caption-only source into article prose',()=>{
  const candidate=report('instagram:technology','caption-only',0,'Short caption',{url:'https://www.instagram.com/reel/SYNTHETIC/',instagram:{mediaType:'video'}});
  const result=buildDneskaiBrief({eventId:dneskaiEventId(candidate.id),memberHash:dneskaiEventMemberHash([candidate]),targetDate:'2026-10-21',category:'ai-news',scheduledAt:'2026-10-21T06:00:00Z',observedAt:new Date('2026-10-20T20:30:00Z'),members:[{candidate,articleText:'Not a transcript. '.repeat(100),media:[]}]});
  expect(result).toMatchObject({brief:{evidence:[{captionOnly:true,excerpt:'Short caption'}]}});
  if('brief' in result)expect(result.brief.evidence[0]).not.toHaveProperty('articleText');
 });
});


it('builds a strict brief/1 without rich fields for an unmigrated production writer', () => {
  const candidate = report('openai-blog', 'legacy-writer', 0, 'Short feed text.');
  const outcome = buildDneskaiBrief({ eventId: dneskaiEventId(candidate.id), memberHash: dneskaiEventMemberHash([candidate]), targetDate: '2026-10-21', category: 'ai-news', scheduledAt: '2026-10-21T06:00:00Z', observedAt: new Date('2026-10-20T20:30:00Z'), richEvidence: false,
    members: [{ candidate, articleText: 'Full article prose. '.repeat(60), media: [asset(20, 0, undefined, { sourceAltText: 'Source image description.' })] }] });
  expect(outcome).toMatchObject({ brief: { schemaVersion: 'dneskai-brief/1', suggestedFormat: 'single-image' } });
  if (!('brief' in outcome)) throw new Error(outcome.code);
  expect(outcome.brief.evidence[0]).not.toHaveProperty('articleText');
  expect(outcome.brief.media[0]).not.toHaveProperty('sourceAltText');
});
