import 'server-only';
import { createHmac } from 'node:crypto';
import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import { parseContentRevision, parseSourcePacket, sourceUsable, type ContentRevision, type SourcePacket } from './contracts';
import { MarketingAssetUrlError, signMarketingAssetUrls } from './asset-urls';
import { dneskaiPublicText } from './dneskai-caption';
import { createDneskaiBriefStore } from './dneskai-briefs';
import { advanceDneskaiTopicBriefs, createDneskaiTopicBridgeStore, DNESKAI_JANICE_TOPIC_DAYS, DNESKAI_JANICE_TOPIC_PREFIX, type DneskaiTopicBridgeResult } from './dneskai-topic-bridge';
import type { DneskaiTopicReader } from './dneskai-topic-source';

/**
 * The Janice / Muse bridge after intake (10 December 2026). Janice, the agent the owner calls Muse, submits one
 * DNESKAi source packet per morning news item through POST /api/marketing/automation. On its own a stored packet
 * starts nothing: DNESKAi generation reads only `brief` packets, which the night's collection or an approved topic
 * produces. This module closes that gap and gives Janice her drafts back:
 *
 * - `admitJaniceSources` turns each usable packet into an approved news topic (`manual:janice:<sourceId>`). The topic
 *   bridge then stores her text as the topic's report, the media step collects the article's pictures, and the usual
 *   brief, job, generation and render follow. The topic never enters the publishing plan, so the draft stays in review.
 * - `listJaniceDrafts` reports each packet as received, generating, ready or failed and, when ready, returns the
 *   caption, hashtags and slide URLs signed for 24 hours.
 * - `notifyJaniceDrafts` posts the same record once to `MARKETING_JANICE_CALLBACK_URL` when a draft becomes ready.
 *
 * Every DNESKAi source packet that is not a `brief` counts as hers: the pipeline itself writes only briefs, and
 * nothing else submits DNESKAi packets. Nothing here approves, schedules or publishes.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the generated database types do not cover marketing tables
type Database = SupabaseClient<any>;

/** How long a returned slide URL stays valid. */
export const JANICE_DRAFT_URL_SECONDS = 24 * 60 * 60;
/** Drafts one call returns at most, newest first. */
export const JANICE_DRAFT_LIMIT = 50;
/** Drafts worked on at once while one answer is put together. */
export const JANICE_DRAFT_CONCURRENCY = 6;
/** Without `since`, the drafts action looks back this many days. */
export const JANICE_DRAFT_DEFAULT_DAYS = 7;
/** Callback posts one tick sends at most, and attempts per draft before it is left to the pull action. */
export const JANICE_CALLBACK_PER_TICK = 3;
export const JANICE_CALLBACK_ATTEMPTS = 5;

export const janiceTopicRef = (sourceId: string) => `${DNESKAI_JANICE_TOPIC_PREFIX}${sourceId}`;

export type JaniceSourceRow = { source_id: string; created_at: string; packet: unknown };
export type JaniceTopicRow = { id: string; source_ref: string; status: string; brief_id: string | null; evidence: Record<string, unknown> | null };
export type JaniceBriefRow = { id: string; status: string; code: string | null; job_id: string | null };
export type JaniceJobRow = { id: string; status: string; error_code: string | null; revision_id: string | null };
export type JaniceRevisionRow = { id: string; status: string; created_at: string; revision: unknown };

export interface JaniceStore {
  /** Her packets (DNESKAi, not a brief), newest first. */
  sources(owner: string, options: { since: string; sourceId?: string; eligible?: boolean; limit: number }): Promise<JaniceSourceRow[]>;
  /** The newest of her packets with this canonical URL. */
  sourceByUrl(owner: string, url: string): Promise<JaniceSourceRow | null>;
  topics(owner: string, refs: readonly string[]): Promise<JaniceTopicRow[]>;
  /** Inserts topics; one that exists already is left as it is. */
  insertTopics(owner: string, project: string, rows: ReadonlyArray<{ sourceRef: string; title: string; summary: string; evidence: Record<string, unknown>; approvedAt: string }>): Promise<void>;
  /** Closes her topics approved before `before` that never reached a draft; returns how many. */
  expireTopics(owner: string, project: string, before: string): Promise<number>;
  briefs(owner: string, ids: readonly string[]): Promise<JaniceBriefRow[]>;
  jobs(owner: string, ids: readonly string[]): Promise<JaniceJobRow[]>;
  /** The newest revision of the post that started as `revisionId` (the owner's later edits replace it). */
  headRevision(owner: string, revisionId: string): Promise<JaniceRevisionRow | null>;
  sign(owner: string, assets: ContentRevision['assets']): Promise<ContentRevision['assets']>;
  /** Her generated topics the callback has not been told about, oldest first. */
  unannounced(owner: string, project: string, since: string, limit: number): Promise<JaniceTopicRow[]>;
  updateEvidence(owner: string, topicId: string, evidence: Record<string, unknown>): Promise<void>;
}

const packetOf = (row: JaniceSourceRow): SourcePacket | null => { try { return parseSourcePacket(row.packet); } catch { return null; } };
const squeeze = (value: string, max: number) => value.replace(/\s+/g, ' ').trim().slice(0, max).trim();

/**
 * Makes an approved news topic for each of her usable packets of the last three days that has none yet. The topic is
 * a news topic on purpose: the plan fills its slots only with education topics and places only proposed news, so an
 * approved news topic is never planned, approved for publishing or published by the pipeline.
 */
export async function admitJaniceSources(store: JaniceStore, input: { owner: string; project: string; now: Date }): Promise<{ admitted: number }> {
  const since = new Date(input.now.getTime() - DNESKAI_JANICE_TOPIC_DAYS * 86400000).toISOString();
  const packets = (await store.sources(input.owner, { since, eligible: true, limit: JANICE_DRAFT_LIMIT })).flatMap((row) => {
    const packet = packetOf(row);
    return packet && packet.kind !== 'brief' && packet.kind !== 'instagram-reference' && sourceUsable(packet, input.now) && squeeze(packet.content.title, 160) ? [packet] : [];
  });
  if (!packets.length) return { admitted: 0 };
  const known = new Set((await store.topics(input.owner, packets.map((packet) => janiceTopicRef(packet.sourceId)))).map((topic) => topic.source_ref));
  const fresh = packets.filter((packet) => !known.has(janiceTopicRef(packet.sourceId)));
  if (!fresh.length) return { admitted: 0 };
  await store.insertTopics(input.owner, input.project, fresh.map((packet) => ({
    sourceRef: janiceTopicRef(packet.sourceId), title: squeeze(packet.content.title, 160), summary: squeeze(packet.content.body, 600), approvedAt: input.now.toISOString(),
    evidence: { urls: [packet.canonicalUrl], janice: { sourceId: packet.sourceId, sourceRevision: packet.sourceRevision }, approvedBy: 'janice-bridge' },
  })));
  return { admitted: fresh.length };
}

/**
 * The topic bridge's page reader for her topics: instead of fetching the article, it returns what she wrote. Her
 * packet's Czech title and body become the report the brief is built from, so the post keeps the facts she verified.
 */
export function janiceTopicReader(store: Pick<JaniceStore, 'sourceByUrl'>, owner: string): DneskaiTopicReader {
  return async (url) => {
    const row = await store.sourceByUrl(owner, url);
    const packet = row ? packetOf(row) : null;
    return packet && packet.kind !== 'brief' ? { title: packet.content.title.slice(0, 500), text: packet.content.body.slice(0, 12000) } : null;
  };
}

export type JaniceDraftStatus = 'received' | 'generating' | 'ready' | 'failed';
/** Bridge codes that will not change on a later pass. */
const FINAL_TOPIC_CODES = new Set(['topic-source-unreadable', 'topic-source-missing', 'topic-source-unsupported', 'topic-source-unavailable']);
/** A draft in one of these states can still be posted; any other state means the owner or the pipeline set it aside. */
const LIVE_REVISION_STATUSES = new Set(['review', 'approved', 'publishing', 'published', 'reconciliation']);
const code = (value: unknown) => typeof value === 'string' && /^[a-z0-9-]{1,64}$/.test(value) ? value : null;

/**
 * Where one packet stands. `reason` is a short code: why it failed, or what a waiting one waits for (for example
 * `job-budget-exhausted`). A finished job wins over the topic's own status, which the bridge updates a tick later.
 */
export function janiceDraftState(input: { usable: boolean; expired: boolean; topic: JaniceTopicRow | null; brief: JaniceBriefRow | null; job: JaniceJobRow | null; head: JaniceRevisionRow | null }): { status: JaniceDraftStatus; reason: string | null } {
  const { topic, brief, job, head } = input;
  if (!topic) return input.usable ? { status: 'received', reason: null } : { status: 'failed', reason: input.expired ? 'source-expired' : 'source-not-eligible' };
  const bridgeCode = code(topic.evidence?.bridgeCode);
  if (job?.status === 'review') {
    if (!head) return { status: 'failed', reason: 'draft-unavailable' };
    if (!LIVE_REVISION_STATUSES.has(head.status)) return { status: 'failed', reason: `draft-${code(head.status) ?? 'closed'}` };
    return { status: 'ready', reason: null };
  }
  // A generated topic whose job row is gone has nothing left to hand over.
  if (topic.status === 'generated' && !job) return { status: 'failed', reason: 'draft-unavailable' };
  if (job?.status === 'failed') return { status: 'failed', reason: code(job.error_code) ?? 'generation-failed' };
  if (brief?.status === 'skipped') return { status: 'failed', reason: code(brief.code) ?? 'brief-skipped' };
  if (topic.status === 'rejected' || topic.status === 'expired') return { status: 'failed', reason: bridgeCode ?? code(brief?.code) ?? `topic-${topic.status}` };
  if (topic.status === 'approved') return bridgeCode && FINAL_TOPIC_CODES.has(bridgeCode) ? { status: 'failed', reason: bridgeCode } : { status: 'received', reason: bridgeCode };
  return { status: 'generating', reason: bridgeCode ?? code(brief?.code) };
}

const HASHTAG = /#[\p{L}\p{N}_]+/gu;
export type JaniceDraftSlide = { position: number; url: string; width: number; height: number; mimeType: string; sha256: string; alt: string };
export type JaniceDraft = {
  sourceId: string; sourceRevision: string; status: JaniceDraftStatus; reason: string | null; title: string; canonicalUrl: string; receivedAt: string;
  draft: null | { revisionId: string; title: string; format: string; caption: string; hashtags: string[]; slides: JaniceDraftSlide[]; slideUrlsExpireAt: string; updatedAt: string };
};

/**
 * Her packets and their drafts, newest first: only DNESKAi packets that are not briefs, only for this owner, and
 * only the fields below. `since` bounds the packet's arrival; `sourceId` asks for one packet whatever its age.
 */
export async function listJaniceDrafts(store: JaniceStore, input: { owner: string; since?: string; sourceId?: string; now?: Date }): Promise<{ drafts: JaniceDraft[] }> {
  const now = input.now ?? new Date();
  const since = input.sourceId ? '1970-01-01T00:00:00.000Z' : input.since ?? new Date(now.getTime() - JANICE_DRAFT_DEFAULT_DAYS * 86400000).toISOString();
  const sources = (await store.sources(input.owner, { since, ...(input.sourceId ? { sourceId: input.sourceId } : {}), limit: JANICE_DRAFT_LIMIT })).flatMap((row) => {
    const packet = packetOf(row);
    return packet && packet.brand === 'dneskai' && packet.kind !== 'brief' ? [{ row, packet }] : [];
  });
  if (!sources.length) return { drafts: [] };
  const topics = new Map((await store.topics(input.owner, sources.map(({ packet }) => janiceTopicRef(packet.sourceId)))).map((topic) => [topic.source_ref, topic]));
  const briefs = new Map((await store.briefs(input.owner, [...topics.values()].flatMap((topic) => topic.brief_id ? [topic.brief_id] : []))).map((brief) => [brief.id, brief]));
  const jobIdOf = (topic: JaniceTopicRow) => (topic.brief_id ? briefs.get(topic.brief_id)?.job_id : null) ?? (z.uuid().safeParse(topic.evidence?.jobId).success ? topic.evidence!.jobId as string : null);
  const jobs = new Map((await store.jobs(input.owner, [...topics.values()].flatMap((topic) => { const id = jobIdOf(topic); return id ? [id] : []; }))).map((job) => [job.id, job]));
  const one = async ({ row, packet }: (typeof sources)[number]): Promise<JaniceDraft> => {
    const topic = topics.get(janiceTopicRef(packet.sourceId)) ?? null;
    const brief = topic?.brief_id ? briefs.get(topic.brief_id) ?? null : null;
    const jobId = topic ? jobIdOf(topic) : null;
    const job = jobId ? jobs.get(jobId) ?? null : null;
    const head = job?.status === 'review' && job.revision_id ? await store.headRevision(input.owner, job.revision_id) : null;
    let state = janiceDraftState({ usable: sourceUsable(packet, now), expired: packet.expiresAt !== null && Date.parse(packet.expiresAt) <= now.getTime(), topic, brief, job, head });
    let draft: JaniceDraft['draft'] = null;
    if (state.status === 'ready' && head) {
      try {
        const revision = parseContentRevision(head.revision);
        if (revision.brand !== 'dneskai' || !revision.assets.length) throw new MarketingAssetUrlError('draft-not-rendered');
        const caption = dneskaiPublicText(revision.caption);
        const signed = await store.sign(input.owner, revision.assets);
        draft = {
          revisionId: head.id, title: revision.title, format: revision.format, caption, hashtags: [...new Set(caption.match(HASHTAG) ?? [])],
          slides: signed.map((asset, index) => ({ position: index + 1, url: asset.url, width: asset.width, height: asset.height, mimeType: asset.mimeType, sha256: asset.sha256, alt: asset.alt })),
          slideUrlsExpireAt: new Date(now.getTime() + JANICE_DRAFT_URL_SECONDS * 1000).toISOString(), updatedAt: head.created_at,
        };
      } catch (failure) {
        // A draft whose slides cannot be handed over is not ready; the code says why and nothing else leaks.
        state = { status: 'failed', reason: failure instanceof MarketingAssetUrlError && failure.code === 'draft-not-rendered' ? 'draft-not-rendered' : 'slides-unavailable' };
      }
    }
    return { sourceId: packet.sourceId, sourceRevision: packet.sourceRevision, ...state, title: packet.content.title, canonicalUrl: packet.canonicalUrl, receivedAt: new Date(row.created_at).toISOString(), draft };
  };
  // A few at a time: each ready draft reads its newest revision and signs its slides.
  const drafts: JaniceDraft[] = [];
  for (let index = 0; index < sources.length; index += JANICE_DRAFT_CONCURRENCY) drafts.push(...await Promise.all(sources.slice(index, index + JANICE_DRAFT_CONCURRENCY).map(one)));
  return { drafts };
}

/** The callback's signature headers: hex HMAC-SHA256 of `timestamp + "." + body` with Janice's token. The token itself is never sent. */
export function janiceCallbackHeaders(body: string, token: string, now: Date): Record<string, string> {
  const timestamp = String(Math.floor(now.getTime() / 1000));
  return { 'Content-Type': 'application/json', 'X-Marketing-Timestamp': timestamp, 'X-Marketing-Signature': createHmac('sha256', token).update(`${timestamp}.${body}`).digest('hex') };
}

/** The callback URL when it is a plain https URL without credentials, else null. */
export function janiceCallbackUrl(env: Record<string, string | undefined>): string | null {
  const value = env.MARKETING_JANICE_CALLBACK_URL?.trim();
  if (!value) return null;
  try { const url = new URL(value); return url.protocol === 'https:' && !url.username && !url.password ? url.href : null; } catch { return null; }
}

/**
 * Optional push: when `MARKETING_JANICE_CALLBACK_URL` is set, each draft that became ready is posted there once as
 * `{ "event": "draft-ready", "draft": <the drafts action's record> }`. Unset, nothing is sent. A post that is not
 * answered with 2xx is tried again on later ticks, five times at most; the pull action always has the same record.
 */
export async function notifyJaniceDrafts(store: JaniceStore, input: { owner: string; project: string; now: Date; signal: AbortSignal; env: Record<string, string | undefined>; fetcher?: typeof fetch }): Promise<{ sent: number; failed: number; code?: string }> {
  const url = janiceCallbackUrl(input.env), token = input.env.MARKETING_JANICE_SOURCE_TOKEN;
  if (!input.env.MARKETING_JANICE_CALLBACK_URL?.trim()) return { sent: 0, failed: 0 };
  if (!url || !token || token.length < 32) return { sent: 0, failed: 0, code: 'janice-callback-misconfigured' };
  const since = new Date(input.now.getTime() - DNESKAI_JANICE_TOPIC_DAYS * 86400000).toISOString();
  const result = { sent: 0, failed: 0 };
  for (const topic of await store.unannounced(input.owner, input.project, since, JANICE_CALLBACK_PER_TICK)) {
    if (input.signal.aborted) break;
    const evidence = topic.evidence ?? {};
    const attempts = typeof evidence.janiceCallbackAttempts === 'number' ? evidence.janiceCallbackAttempts : 0;
    const sourceId = topic.source_ref.slice(DNESKAI_JANICE_TOPIC_PREFIX.length);
    const draft = (await listJaniceDrafts(store, { owner: input.owner, sourceId, now: input.now })).drafts.find((item) => item.sourceId === sourceId);
    let delivered = false;
    if (draft?.status === 'ready') {
      const body = JSON.stringify({ event: 'draft-ready', draft });
      try {
        const response = await (input.fetcher ?? fetch)(url, { method: 'POST', headers: janiceCallbackHeaders(body, token, input.now), body, redirect: 'error', signal: AbortSignal.any([input.signal, AbortSignal.timeout(8000)]) });
        delivered = response.ok;
      } catch { delivered = false; }
    }
    // A draft that is not ready any more (returned, superseded) counts as an attempt too, so it does not hold a seat for ever.
    const last = attempts + 1 >= JANICE_CALLBACK_ATTEMPTS;
    await store.updateEvidence(input.owner, topic.id, { ...evidence, janiceCallbackAttempts: attempts + 1, ...(delivered || last ? { janiceCallbackAt: input.now.toISOString(), janiceCallback: delivered ? 'delivered' : 'gave-up' } : {}) });
    if (delivered) result.sent++; else result.failed++;
  }
  return result;
}

/** Whether the scheduler has anything of hers to work: a packet of the last three days. */
export async function janiceWork(store: Pick<JaniceStore, 'sources'>, owner: string, now: Date): Promise<boolean> {
  return (await store.sources(owner, { since: new Date(now.getTime() - DNESKAI_JANICE_TOPIC_DAYS * 86400000).toISOString(), limit: 1 })).length > 0;
}

/**
 * One scheduler pass over her packets, inside the enrichment step (`DNESKAI_TOPIC_BRIEFS_ENABLED`, under the briefs
 * lease): packets become topics, topics older than three days are closed, the topic bridge moves each topic one step
 * with her text as its report and a review-only slot, and ready drafts are announced to the callback when one is set.
 * A failure in intake or the callback is recorded as a code and never stops the bridge pass.
 */
export async function advanceJaniceDrafts(db: Database, input: { owner: string; project: string; now: Date; signal: AbortSignal; remainingMs: () => number; env: Record<string, string | undefined>; fetcher?: typeof fetch }):
  Promise<DneskaiTopicBridgeResult & { janiceAdmitted: number; janiceSent: number; janiceCode?: string }> {
  const store = createJaniceStore(db);
  const safe = (failure: unknown, fallback: string) => failure instanceof Error && /^[a-z0-9-]{1,64}$/.test(failure.message) ? failure.message : fallback;
  let admitted = 0, sent = 0, janiceCode: string | undefined;
  try {
    admitted = (await admitJaniceSources(store, input)).admitted;
    await store.expireTopics(input.owner, input.project, new Date(input.now.getTime() - DNESKAI_JANICE_TOPIC_DAYS * 86400000).toISOString());
  } catch (failure) { janiceCode = safe(failure, 'janice-intake-failed'); }
  const bridge = await advanceDneskaiTopicBriefs({ topics: createDneskaiTopicBridgeStore(db), briefs: createDneskaiBriefStore(db) },
    { owner: input.owner, project: input.project, now: input.now, signal: input.signal, remainingMs: input.remainingMs, janice: true, reader: janiceTopicReader(store, input.owner) });
  if (input.remainingMs() > 12_000 && !input.signal.aborted) {
    try { const told = await notifyJaniceDrafts(store, input); sent = told.sent; janiceCode ??= told.code; }
    catch (failure) { janiceCode ??= safe(failure, 'janice-callback-failed'); }
  }
  return { ...bridge, janiceAdmitted: admitted, janiceSent: sent, ...(janiceCode ? { janiceCode } : {}) };
}

const read = <T>(result: { data: T | null; error: unknown }, failure: string): T | null => { if (result.error) throw new Error(failure); return result.data; };

/** The service-role store. Every query filters on the owner and, for packets, on the DNESKAi brand. */
export function createJaniceStore(db: Database): JaniceStore {
  const packets = (owner: string) => db.from('marketing_sources').select('source_id,created_at,packet').eq('user_id', owner).eq('brand', 'dneskai').neq('packet->>kind', 'brief');
  return {
    async sources(owner, options) {
      let query = packets(owner).gte('created_at', options.since);
      if (options.sourceId) query = query.eq('source_id', options.sourceId);
      if (options.eligible) query = query.eq('eligible', true);
      return (read(await query.order('created_at', { ascending: false }).limit(options.limit), 'janice-sources-unavailable') ?? []) as JaniceSourceRow[];
    },
    async sourceByUrl(owner, url) {
      const rows = (read(await packets(owner).eq('packet->>canonicalUrl', url).order('created_at', { ascending: false }).limit(1), 'janice-sources-unavailable') ?? []) as JaniceSourceRow[];
      return rows[0] ?? null;
    },
    async topics(owner, refs) {
      if (!refs.length) return [];
      return (read(await db.from('marketing_dneskai_topics').select('id,source_ref,status,brief_id,evidence').eq('user_id', owner).in('source_ref', [...refs]).limit(refs.length), 'janice-topics-unavailable') ?? []) as JaniceTopicRow[];
    },
    async insertTopics(owner, project, rows) {
      const { error } = await db.from('marketing_dneskai_topics').upsert(rows.map((row) => ({ user_id: owner, project_id: project, kind: 'news', source_kind: 'manual', source_ref: row.sourceRef,
        title_cs: row.title, summary: row.summary || null, evidence: row.evidence, status: 'approved', approved_at: row.approvedAt })), { onConflict: 'user_id,source_ref', ignoreDuplicates: true });
      if (error) throw new Error('janice-topic-write-failed');
    },
    async expireTopics(owner, project, before) {
      const rows = read(await db.from('marketing_dneskai_topics').update({ status: 'expired', updated_at: new Date().toISOString() }).eq('user_id', owner).eq('project_id', project)
        .like('source_ref', `${DNESKAI_JANICE_TOPIC_PREFIX}%`).in('status', ['approved', 'enriching', 'briefed']).lt('approved_at', before).select('id'), 'janice-topic-write-failed') as Array<{ id: string }> | null;
      return rows?.length ?? 0;
    },
    async briefs(owner, ids) {
      if (!ids.length) return [];
      return (read(await db.from('marketing_dneskai_briefs').select('id,status,code,job_id').eq('user_id', owner).in('id', [...ids]).limit(ids.length), 'janice-briefs-unavailable') ?? []) as JaniceBriefRow[];
    },
    async jobs(owner, ids) {
      if (!ids.length) return [];
      return (read(await db.from('marketing_jobs').select('id,status,error_code,revision_id:request->generation->>revisionId').eq('user_id', owner).in('id', [...ids]).limit(ids.length), 'janice-jobs-unavailable') ?? []) as JaniceJobRow[];
    },
    async headRevision(owner, revisionId) {
      let id = revisionId;
      for (let step = 0; step < 30; step++) {
        const next = (read(await db.from('marketing_revisions').select('id').eq('user_id', owner).eq('brand', 'dneskai').eq('replaces_id', id).order('created_at', { ascending: false }).limit(1), 'janice-revision-unavailable') ?? []) as Array<{ id: string }>;
        if (!next.length) break;
        id = next[0]!.id;
      }
      return read(await db.from('marketing_revisions').select('id,status,created_at,revision').eq('user_id', owner).eq('brand', 'dneskai').eq('id', id).maybeSingle(), 'janice-revision-unavailable') as JaniceRevisionRow | null;
    },
    sign: (owner, assets) => signMarketingAssetUrls(db as never, owner, assets, JANICE_DRAFT_URL_SECONDS),
    async unannounced(owner, project, since, limit) {
      return (read(await db.from('marketing_dneskai_topics').select('id,source_ref,status,brief_id,evidence').eq('user_id', owner).eq('project_id', project).like('source_ref', `${DNESKAI_JANICE_TOPIC_PREFIX}%`)
        .eq('status', 'generated').is('evidence->>janiceCallbackAt', null).gte('approved_at', since).order('approved_at', { ascending: true }).limit(limit), 'janice-topics-unavailable') ?? []) as JaniceTopicRow[];
    },
    async updateEvidence(owner, topicId, evidence) {
      const { error } = await db.from('marketing_dneskai_topics').update({ evidence, updated_at: new Date().toISOString() }).eq('user_id', owner).eq('id', topicId);
      if (error) throw new Error('janice-topic-write-failed');
    },
  };
}
