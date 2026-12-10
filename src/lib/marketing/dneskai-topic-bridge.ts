import 'server-only';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import { DneskaiCandidateSchema, type DneskaiCandidate } from './dneskai-contracts';
import { createDneskaiBriefsWithStore, dneskaiFreeSlots, dneskaiMemberHash, dneskaiReviewOnlyDay, dneskaiReviewOnlySlots, type DneskaiBriefRow, type DneskaiBriefStore } from './dneskai-briefs';
import { pragueDayAfter } from './dneskai-workspace';
import { pragueMarketingDate } from './weekly-planning';
import { dneskaiActiveSlotTimes, type DneskaiDailyMix } from './dneskai-daily-mix';
import { DNESKAI_TOPIC_READER_ATTEMPTS, dneskaiOwnerLinkCandidate, dneskaiTopicUrl, dneskaiTopicUrls, type DneskaiTopicReader } from './dneskai-topic-source';
import { dneskaiCheapIdentity } from './dneskai-registry';
import { dneskaiSeriesOf } from './dneskai-series';
import { contentHash } from './hashes';

/**
 * The topic-to-brief bridge (#155, plan A6). An approved topic (námět) becomes a brief, then a queued generation job
 * through the same guarded path as the night's selection: brief build with the stored source pictures, repeat check,
 * slot, marketing_dneskai_prepare_brief, source head, calendar entry and marketing_enqueue_job. Nothing is generated
 * for a topic the owner has not approved, and the owner still approves the exact rendered post.
 *
 * - A news topic points at the brief row its event already has; the bridge builds and admits that row.
 * - An education topic from a collected report gets its own brief row (rank 5–16, `topic_id`) in the report's run,
 *   for the first day with a free slot (today, else tomorrow). Its report becomes `selected` for that day, so the
 *   scheduler's media step collects its pictures (og:image, article figures, GitHub social preview) first.
 * - A topic from the link library or added by hand (#210) has no collected report. Its stored URL is read through
 *   Jina Reader (URL only) and saved as one report (`owner-link`) in the project's latest finished run; from there it
 *   takes the education path above, pictures included. A manual topic with a title and no URL stops with
 *   `topic-source-missing`: a post needs a source it can cite. A page the reader cannot read is tried three times,
 *   then stops with `topic-source-unreadable`. Up to two further URLs (a series topic, 8 November 2026) become reports
 *   of their own and members of the same brief, so their pictures are offered too; an unreadable one is left out.
 *
 * - A topic of the Janice / Muse bridge (`manual:janice:<sourceId>`, 10 December 2026) is a hand-added topic whose page
 *   text is the proposal Janice wrote. It is worked only by a pass with `janice: true`, which gives it a review-only
 *   slot (23:00 to 23:59 Prague) instead of a publishing slot. Every other pass leaves it alone, and so does the
 *   plan, so its draft stays in review until the owner acts.
 *
 * Status: approved → enriching (brief row exists, waiting for pictures or a slot) → briefed (job queued) →
 * generated (the job's draft is in review). A brief that lapses leaves its code on the topic.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the generated database types do not cover marketing tables
type Database = SupabaseClient<any>;

/** `source_ref` prefix of a topic made from a source packet Janice (Muse) submitted; the rest is her `sourceId`. */
export const DNESKAI_JANICE_TOPIC_PREFIX = 'manual:janice:';
/** How long a Janice topic is worked. Her packets expire after two days, so an older one has nothing left to wait for. */
export const DNESKAI_JANICE_TOPIC_DAYS = 3;

export type DneskaiBridgeTopic = { id: string; kind: 'news' | 'education'; status: 'approved' | 'enriching' | 'briefed'; source_ref: string; title_cs: string; summary?: string | null; brief_id: string | null; evidence: Record<string, unknown> | null };
export type DneskaiBridgeCandidate = { id: string; run_id: string; status: DneskaiCandidate['status']; target_date: string | null; content_hash: string; candidate: DneskaiCandidate };

/**
 * The publishing plan (owner decision, 7 November 2026): a planned topic carries its slot in `evidence.planDate` and
 * `evidence.planTime`. With `plannedUntil` the bridge takes only planned topics whose day has come into the plan's
 * horizon, briefs each one for exactly its day and time, and leaves every unplanned approved topic alone.
 */
export type DneskaiTopicPlanSlot = { date: string; time: string };
export function dneskaiTopicPlanSlot(topic: Pick<DneskaiBridgeTopic, 'evidence'>): DneskaiTopicPlanSlot | null {
  const date = topic.evidence?.planDate, time = topic.evidence?.planTime;
  return typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) && typeof time === 'string' && /^\d{2}:\d{2}$/.test(time) ? { date, time } : null;
}

export interface DneskaiTopicBridgeStore {
  /** Approved, enriching and briefed topics, oldest approval first (bounded); with `plannedUntil` only planned topics up to that day. */
  topics(owner: string, project: string, options?: { plannedUntil?: string; plannedFrom?: string; /** Only Janice topics approved since this instant, newest first; without it Janice topics are left out. */ janiceSince?: string }): Promise<DneskaiBridgeTopic[]>;
  brief(owner: string, project: string, briefId: string): Promise<DneskaiBriefRow | null>;
  candidate(owner: string, project: string, candidateId: string): Promise<DneskaiBridgeCandidate | null>;
  /** Marks a report selected for a day, so media collection and the brief's member checks accept it. */
  selectCandidate(owner: string, project: string, candidate: DneskaiBridgeCandidate, targetDate: string): Promise<void>;
  /** Inserts the topic's brief row with the next free rank from 5; returns the existing row on a repeat. */
  insertTopicBrief(owner: string, row: Pick<DneskaiBriefRow, 'project_id' | 'run_id' | 'event_id' | 'target_date' | 'category' | 'member_ids' | 'lead_candidate_id' | 'member_hash'> & { topic_id: string }): Promise<DneskaiBriefRow>;
  updateTopic(owner: string, topicId: string, patch: { status?: 'approved' | 'enriching' | 'briefed' | 'generated'; brief_id?: string; evidence?: Record<string, unknown> }): Promise<void>;
  /** The job's status and its draft revision id. */
  job(owner: string, jobId: string): Promise<{ status: string; revisionId: string | null } | null>;
  /** #156: kinds of the topics already committed to a Prague day (enriching, briefed or generated for it). */
  committed?(owner: string, project: string, date: string): Promise<Array<'news' | 'education'>>;
  /** #210: the report already stored for this normalised URL (its sha256), if any. */
  candidateByUrl?(owner: string, project: string, canonicalUrlHash: string): Promise<{ id: string } | null>;
  /** #210: the project's newest collection run that is not running; an owner link's report is stored in it. */
  latestRun?(owner: string, project: string): Promise<{ id: string } | null>;
  /** #210: stores an owner link's report; returns the id of the row the table now holds for it. */
  insertCandidate?(owner: string, project: string, runId: string, row: ReturnType<typeof dneskaiOwnerLinkCandidate>): Promise<{ id: string }>;
}

/** Topics one pass reads. */
export const DNESKAI_BRIDGE_TOPICS = 24;
/**
 * Topic briefs one collection run may hold (ranks 5 and up). It was 12 until 2 December 2026; the thirteenth approved
 * topic of one night then stopped the whole step for two weeks.
 */
export const DNESKAI_TOPIC_RANKS = 2000;

export type DneskaiTopicBridgeResult = { enriching: number; briefed: number; generated: number; waiting: number; unsupported: number; /** Topics whose step threw, and the last such code. */ failed?: number; failedCode?: string;
  /** The Janice / Muse pass: packets turned into topics, drafts announced to the callback, and why intake or the callback failed. */ janiceAdmitted?: number; janiceSent?: number; janiceCode?: string };

/** The counts of two passes of one tick added up; the Janice fields come from her pass. */
export function mergeDneskaiBridgeResults(janice: DneskaiTopicBridgeResult, rest: DneskaiTopicBridgeResult): DneskaiTopicBridgeResult {
  const failed = (janice.failed ?? 0) + (rest.failed ?? 0), failedCode = rest.failedCode ?? janice.failedCode;
  return { enriching: janice.enriching + rest.enriching, briefed: janice.briefed + rest.briefed, generated: janice.generated + rest.generated, waiting: janice.waiting + rest.waiting, unsupported: janice.unsupported + rest.unsupported,
    ...(failed ? { failed } : {}), ...(failedCode ? { failedCode } : {}),
    ...(janice.janiceAdmitted ? { janiceAdmitted: janice.janiceAdmitted } : {}), ...(janice.janiceSent ? { janiceSent: janice.janiceSent } : {}), ...(janice.janiceCode ? { janiceCode: janice.janiceCode } : {}) };
}

/** A stable 64-hex event id per topic, so one topic is one brief and one calendar entry. */
export function dneskaiTopicEventId(topicId: string): string {
  return createHash('sha256').update(`dneskai-topic-event/1\n${z.uuid().parse(topicId)}`).digest('hex');
}

/**
 * Today when it still has a free slot at least 30 minutes ahead, else tomorrow, else null. With a daily mix (#156)
 * only the active times count, and a day that already holds as many topics of this kind as the mix asks is full.
 */
export async function dneskaiTopicTargetDate(store: Pick<DneskaiBriefStore, 'takenSlots'>, owner: string, project: string, now: Date,
  mix?: { daily: DneskaiDailyMix; kind: 'news' | 'education'; committed?: DneskaiTopicBridgeStore['committed'] }): Promise<string | null> {
  for (const date of [pragueMarketingDate(now), pragueDayAfter(pragueMarketingDate(now), 1)]) {
    if (mix) {
      const target = mix.kind === 'news' ? mix.daily.newsPerDay : mix.daily.educationPerDay;
      const used = mix.committed ? (await mix.committed(owner, project, date)).filter((kind) => kind === mix.kind).length : 0;
      if (used >= target) continue;
    }
    // The run id only excludes that run's own briefs; a nil id excludes none.
    if (dneskaiFreeSlots(date, await store.takenSlots(owner, project, date, '00000000-0000-4000-8000-000000000000'), now, mix ? dneskaiActiveSlotTimes(mix.daily) : undefined).length) return date;
  }
  return null;
}

/**
 * #210: the report id of a link-library or manual topic, stored on first use. `{ code, waiting }` when there is none
 * yet: waiting codes are tried again on the next pass, the others are final until the owner changes the topic.
 */
async function ownerLinkReport(store: DneskaiTopicBridgeStore, reader: DneskaiTopicReader | undefined, topic: DneskaiBridgeTopic, input: { owner: string; project: string; now: Date; signal: AbortSignal }):
  Promise<{ id: string } | { code: string; waiting: boolean; evidence?: Record<string, unknown> }> {
  if (typeof topic.evidence?.reportId === 'string') return { id: topic.evidence.reportId };
  const url = dneskaiTopicUrl(topic.evidence);
  if (!url) return { code: 'topic-source-missing', waiting: false };
  if (!reader || !store.candidateByUrl || !store.latestRun || !store.insertCandidate) return { code: 'topic-source-unsupported', waiting: false };
  const known = await store.candidateByUrl(input.owner, input.project, contentHash(dneskaiCheapIdentity({ title: '', text: '', url }).canonicalUrl));
  if (known) return known;
  const attempts = typeof topic.evidence?.readerAttempts === 'number' ? topic.evidence.readerAttempts : 0;
  if (attempts >= DNESKAI_TOPIC_READER_ATTEMPTS) return { code: 'topic-source-unreadable', waiting: false };
  const run = await store.latestRun(input.owner, input.project);
  if (!run) return { code: 'topic-run-unavailable', waiting: true };
  const page = await reader(url, input.signal);
  if (!page) return { code: 'topic-source-unreadable', waiting: attempts + 1 < DNESKAI_TOPIC_READER_ATTEMPTS, evidence: { readerAttempts: attempts + 1 } };
  const row = dneskaiOwnerLinkCandidate({ topicId: topic.id, kind: topic.kind, url, page, fallbackTitle: topic.title_cs, fallbackText: topic.summary ?? null, now: input.now, lead: dneskaiSeriesOf(topic.evidence) ? topic.summary : null });
  return store.insertCandidate(input.owner, input.project, run.id, row);
}

/**
 * The reports of a topic's further pages (owner decision, 8 November 2026), stored in `evidence.extraReports` by URL.
 * They only add pictures, so a page that cannot be read is left out: after `DNESKAI_TOPIC_READER_ATTEMPTS` passes
 * the topic goes on with the pages it has. `evidence` is the patch to store when something changed.
 */
async function ownerLinkExtras(store: DneskaiTopicBridgeStore, reader: DneskaiTopicReader | undefined, topic: DneskaiBridgeTopic, input: { owner: string; project: string; now: Date; signal: AbortSignal }):
  Promise<{ ids: string[]; evidence?: Record<string, unknown> }> {
  const urls = dneskaiTopicUrls(topic.evidence).slice(1);
  const stored = topic.evidence?.extraReports;
  const known: Record<string, string> = stored && typeof stored === 'object' && !Array.isArray(stored)
    ? Object.fromEntries(Object.entries(stored).filter((entry): entry is [string, string] => typeof entry[1] === 'string')) : {};
  const ids = () => urls.flatMap((url) => known[url] ? [known[url]] : []);
  const attempts = typeof topic.evidence?.extraAttempts === 'number' ? topic.evidence.extraAttempts : 0;
  const missing = urls.filter((url) => !known[url]);
  if (!missing.length || attempts >= DNESKAI_TOPIC_READER_ATTEMPTS || !reader || !store.candidateByUrl || !store.latestRun || !store.insertCandidate) return { ids: ids() };
  const run = await store.latestRun(input.owner, input.project);
  if (!run) return { ids: ids() };
  for (const url of missing) {
    if (input.signal.aborted) break;
    const found = await store.candidateByUrl(input.owner, input.project, contentHash(dneskaiCheapIdentity({ title: '', text: '', url }).canonicalUrl));
    if (found) { known[url] = found.id; continue; }
    const page = await reader(url, input.signal);
    if (!page) continue;
    const row = dneskaiOwnerLinkCandidate({ topicId: topic.id, kind: topic.kind, url, page, fallbackTitle: topic.title_cs, fallbackText: null, now: input.now, part: urls.indexOf(url) + 2 });
    known[url] = (await store.insertCandidate(input.owner, input.project, run.id, row)).id;
  }
  return { ids: ids(), evidence: { extraReports: known, extraAttempts: attempts + 1 } };
}

export async function advanceDneskaiTopicBriefs(stores: { topics: DneskaiTopicBridgeStore; briefs: DneskaiBriefStore }, input: { owner: string; project: string; now: Date; signal: AbortSignal; remainingMs: () => number; mix?: DneskaiDailyMix; reader?: DneskaiTopicReader; plannedUntil?: string;
  /** Works only the Janice / Muse topics, each for a review-only slot. `mix` and `plannedUntil` do not apply to them. */ janice?: boolean }): Promise<DneskaiTopicBridgeResult> {
  const { owner, project, now } = input;
  z.uuid().parse(owner); z.uuid().parse(project);
  const result: DneskaiTopicBridgeResult = { enriching: 0, briefed: 0, generated: 0, waiting: 0, unsupported: 0 };
  const evidence = (topic: DneskaiBridgeTopic, patch: Record<string, unknown>) => ({ ...(topic.evidence ?? {}), ...patch });
  const time = () => input.remainingMs() > 8_000 && !input.signal.aborted;

  /** Builds and admits one brief row; moves the topic to briefed when its job exists. */
  const admit = async (topic: DneskaiBridgeTopic, row: DneskaiBriefRow) => {
    const planned = input.plannedUntil && !input.janice ? dneskaiTopicPlanSlot(topic) : null;
    const slotTimes = input.janice ? null : planned ? [planned.time] : input.mix ? dneskaiActiveSlotTimes(input.mix) : null;
    const outcome = await createDneskaiBriefsWithStore(stores.briefs, { owner, project, runId: row.run_id, signal: input.signal },
      { now: () => now, only: new Set([row.id]), ...(slotTimes ? { slotTimes } : {}), ...(input.janice ? { slotInstants: dneskaiReviewOnlySlots } : {}) });
    const created = outcome.created.find((item) => item.briefId === row.id);
    if (created?.jobId) {
      await stores.topics.updateTopic(owner, topic.id, { status: 'briefed', brief_id: row.id, evidence: evidence(topic, { jobId: created.jobId, bridgeCode: null }) });
      result.briefed++; return;
    }
    const skipped = outcome.skipped.find((item) => item.eventId === row.event_id);
    if (skipped) await stores.topics.updateTopic(owner, topic.id, { evidence: evidence(topic, { bridgeCode: skipped.code }) });
    result.waiting++;
  };

  /** One topic's step. A failure stays with its topic (its code is stored) and the pass goes on to the next one. */
  const advance = async (first: DneskaiBridgeTopic) => {
    let topic = first;
    if (topic.status === 'briefed') {
      // Generation finished: the topic is generated and points at its draft.
      const row = topic.brief_id ? await stores.topics.brief(owner, project, topic.brief_id) : null;
      const jobId = row?.job_id ?? (typeof topic.evidence?.jobId === 'string' ? topic.evidence.jobId : null);
      const job = jobId ? await stores.topics.job(owner, jobId) : null;
      if (job?.status === 'review') { await stores.topics.updateTopic(owner, topic.id, { status: 'generated', evidence: evidence(topic, { revisionId: job.revisionId }) }); result.generated++; }
      return;
    }
    if (topic.source_ref.startsWith('event:')) {
      const row = topic.brief_id ? await stores.topics.brief(owner, project, topic.brief_id) : null;
      if (!row) { await stores.topics.updateTopic(owner, topic.id, { evidence: evidence(topic, { bridgeCode: 'topic-brief-unavailable' }) }); result.unsupported++; return; }
      if (row.status === 'queued' && row.job_id) { await stores.topics.updateTopic(owner, topic.id, { status: 'briefed', evidence: evidence(topic, { jobId: row.job_id, bridgeCode: null }) }); result.briefed++; return; }
      if (row.status === 'skipped') { await stores.topics.updateTopic(owner, topic.id, { evidence: evidence(topic, { bridgeCode: row.code ?? 'brief-skipped' }) }); result.waiting++; return; }
      // #156: a news event belongs to its own day; it waits while that day already has the news posts the mix asks for.
      if (input.mix && topic.status === 'approved') {
        const used = stores.topics.committed ? (await stores.topics.committed(owner, project, row.target_date)).filter((kind) => kind === 'news').length : 0;
        if (used >= input.mix.newsPerDay) { await stores.topics.updateTopic(owner, topic.id, { evidence: evidence(topic, { bridgeCode: 'topic-daily-mix-full' }) }); result.waiting++; return; }
        await stores.topics.updateTopic(owner, topic.id, { status: 'enriching', evidence: evidence(topic, { targetDate: row.target_date, bridgeCode: null }) });
        topic = { ...topic, status: 'enriching', evidence: evidence(topic, { targetDate: row.target_date }) };
      }
      await admit(topic, row); return;
    }
    const ownerLink = topic.source_ref.startsWith('library:') || topic.source_ref.startsWith('manual:');
    if (!topic.source_ref.startsWith('report:') && !ownerLink) {
      if (topic.evidence?.bridgeCode !== 'topic-source-unsupported') await stores.topics.updateTopic(owner, topic.id, { evidence: evidence(topic, { bridgeCode: 'topic-source-unsupported' }) });
      result.unsupported++; return;
    }
    if (topic.status === 'enriching' && topic.brief_id) {
      const row = await stores.topics.brief(owner, project, topic.brief_id);
      if (!row) { result.unsupported++; return; }
      if (row.status === 'queued' && row.job_id) { await stores.topics.updateTopic(owner, topic.id, { status: 'briefed', evidence: evidence(topic, { jobId: row.job_id, bridgeCode: null }) }); result.briefed++; return; }
      if (row.status === 'skipped') { await stores.topics.updateTopic(owner, topic.id, { evidence: evidence(topic, { bridgeCode: row.code ?? 'brief-skipped' }) }); result.waiting++; return; }
      await admit(topic, row); return;
    }
    // approved, from a report: pick the day, select the report and write the brief row.
    let reportId = topic.source_ref.slice('report:'.length);
    if (ownerLink) {
      const report = await ownerLinkReport(stores.topics, input.reader, topic, input);
      if ('code' in report) {
        if (topic.evidence?.bridgeCode !== report.code || report.evidence) await stores.topics.updateTopic(owner, topic.id, { evidence: evidence(topic, { ...report.evidence, bridgeCode: report.code }) });
        if (report.waiting) result.waiting++; else result.unsupported++;
        return;
      }
      if (topic.evidence?.reportId !== report.id) {
        await stores.topics.updateTopic(owner, topic.id, { evidence: evidence(topic, { reportId: report.id, bridgeCode: null }) });
        topic = { ...topic, evidence: evidence(topic, { reportId: report.id, bridgeCode: null }) };
      }
      reportId = report.id;
    }
    const candidate = await stores.topics.candidate(owner, project, reportId);
    if (!candidate) { await stores.topics.updateTopic(owner, topic.id, { evidence: evidence(topic, { bridgeCode: 'topic-source-unavailable' }) }); result.unsupported++; return; }
    let extras: DneskaiBridgeCandidate[] = [];
    if (ownerLink) {
      const found = await ownerLinkExtras(stores.topics, input.reader, topic, input);
      if (found.evidence) {
        await stores.topics.updateTopic(owner, topic.id, { evidence: evidence(topic, found.evidence) });
        topic = { ...topic, evidence: evidence(topic, found.evidence) };
      }
      const rows = await Promise.all(found.ids.filter((id) => id !== candidate.id).map((id) => stores.topics.candidate(owner, project, id)));
      extras = rows.filter((row): row is DneskaiBridgeCandidate => !!row);
    }
    const planned = input.plannedUntil && !input.janice ? dneskaiTopicPlanSlot(topic) : null;
    if (input.plannedUntil && !input.janice && (!planned || planned.date > input.plannedUntil)) { result.waiting++; return; }
    const targetDate = input.janice ? dneskaiReviewOnlyDay(now) : planned ? planned.date : await dneskaiTopicTargetDate(stores.briefs, owner, project, now, input.mix ? { daily: input.mix, kind: topic.kind, committed: stores.topics.committed } : undefined);
    if (!targetDate) { await stores.topics.updateTopic(owner, topic.id, { evidence: evidence(topic, { bridgeCode: input.mix ? 'topic-daily-mix-full' : 'topic-slot-unavailable' }) }); result.waiting++; return; }
    const members = [candidate, ...extras];
    for (const member of members) if (member.status !== 'selected' || member.target_date !== targetDate) await stores.topics.selectCandidate(owner, project, member, targetDate);
    const row = await stores.topics.insertTopicBrief(owner, { project_id: project, run_id: candidate.run_id, event_id: dneskaiTopicEventId(topic.id), target_date: targetDate,
      category: topic.kind === 'news' ? 'ai-news' : 'tool', member_ids: members.map((member) => member.id), lead_candidate_id: candidate.id, member_hash: dneskaiMemberHash(members), topic_id: topic.id });
    await stores.topics.updateTopic(owner, topic.id, { status: 'enriching', brief_id: row.id, evidence: evidence(topic, { targetDate, bridgeCode: null }) });
    result.enriching++;
    };
  const wanted = input.janice ? { janiceSince: new Date(now.getTime() - DNESKAI_JANICE_TOPIC_DAYS * 86400000).toISOString() }
    : input.plannedUntil ? { plannedUntil: input.plannedUntil, plannedFrom: pragueMarketingDate(now) } : undefined;
  for (const topic of await stores.topics.topics(owner, project, wanted)) {
    // A store that ignores the option must not hand a Janice topic to an ordinary pass, nor another topic to hers.
    if (topic.source_ref.startsWith(DNESKAI_JANICE_TOPIC_PREFIX) !== !!input.janice) continue;
    if (!time()) break;
    try { await advance(topic); }
    catch (failure) {
      const message = failure instanceof Error ? failure.message : '';
      const code = /^[a-z0-9-]{1,64}$/.test(message) ? message : 'topic-bridge-error';
      result.failed = (result.failed ?? 0) + 1; result.failedCode = code;
      try { if (topic.evidence?.bridgeCode !== code) await stores.topics.updateTopic(owner, topic.id, { evidence: evidence(topic, { bridgeCode: code }) }); } catch { /* the next pass tries again */ }
    }
  }
  return result;
}

const read = <T>(result: { data: T | null; error: unknown }, code: string): T | null => { if (result.error) throw new Error(code); return result.data; };

/** The service-role store. Every query filters on the owner; writes keep the topic's project. */
export function createDneskaiTopicBridgeStore(db: Database): DneskaiTopicBridgeStore {
  return {
    async topics(owner, project, options) {
      let query = db.from('marketing_dneskai_topics').select('id,kind,status,source_ref,title_cs,summary,brief_id,evidence').eq('user_id', owner).eq('project_id', project)
        .in('status', ['approved', 'enriching', 'briefed']);
      if (options?.janiceSince) {
        return (read(await query.like('source_ref', `${DNESKAI_JANICE_TOPIC_PREFIX}%`).gte('approved_at', options.janiceSince).order('approved_at', { ascending: false }).limit(DNESKAI_BRIDGE_TOPICS), 'topic-bridge-unavailable') ?? []) as DneskaiBridgeTopic[];
      }
      query = query.not('source_ref', 'like', `${DNESKAI_JANICE_TOPIC_PREFIX}%`);
      if (options?.plannedUntil) query = query.not('evidence->>planDate', 'is', null).lte('evidence->>planDate', options.plannedUntil);
      // A planned topic is worked in the order of its slot, soonest first, and only while its day has not passed
      // (2 December 2026): ordered by approval, a dozen old topics that could never be briefed held every seat.
      if (options?.plannedFrom) query = query.gte('evidence->>planDate', options.plannedFrom);
      const ordered = options?.plannedUntil ? query.order('evidence->>planDate', { ascending: true }).order('evidence->>planTime', { ascending: true }) : query.order('approved_at', { ascending: true });
      return (read(await ordered.limit(DNESKAI_BRIDGE_TOPICS), 'topic-bridge-unavailable') ?? []) as DneskaiBridgeTopic[];
    },
    async brief(owner, project, briefId) {
      return read(await db.from('marketing_dneskai_briefs').select('*').eq('user_id', owner).eq('project_id', project).eq('id', briefId).maybeSingle(), 'topic-bridge-unavailable') as DneskaiBriefRow | null;
    },
    async candidate(owner, project, candidateId) {
      const row = read(await db.from('marketing_dneskai_candidates').select('id,run_id,status,target_date,content_hash,candidate').eq('user_id', owner).eq('project_id', project).eq('id', candidateId).maybeSingle(), 'topic-bridge-unavailable') as (Omit<DneskaiBridgeCandidate, 'candidate'> & { candidate: unknown }) | null;
      const parsed = row ? DneskaiCandidateSchema.safeParse(row.candidate) : null;
      return row && parsed?.success && parsed.data.id === row.id ? { ...row, candidate: parsed.data } : null;
    },
    async selectCandidate(owner, project, candidate, targetDate) {
      const { error } = await db.from('marketing_dneskai_candidates').update({ status: 'selected', target_date: targetDate, updated_at: new Date().toISOString(),
        candidate: { ...candidate.candidate, status: 'selected', targetDate, reason: 'topic-approved-by-owner' } }).eq('user_id', owner).eq('project_id', project).eq('id', candidate.id);
      if (error) throw new Error('topic-bridge-write-failed');
    },
    async insertTopicBrief(owner, row) {
      const existing = read(await db.from('marketing_dneskai_briefs').select('*').eq('user_id', owner).eq('topic_id', row.topic_id).maybeSingle(), 'topic-bridge-unavailable') as DneskaiBriefRow | null;
      // A topic planned again after its first brief lapsed takes that row for the new day; a row with a job stays as it is.
      if (existing && existing.status === 'skipped' && !existing.job_id && existing.target_date !== row.target_date) {
        const reset = await db.from('marketing_dneskai_briefs').update({ target_date: row.target_date, member_ids: row.member_ids, lead_candidate_id: row.lead_candidate_id, member_hash: row.member_hash,
          status: 'pending', code: null, brief: null, scheduled_at: null, updated_at: new Date().toISOString() }).eq('user_id', owner).eq('id', existing.id).select('*').single();
        return read(reset, 'topic-bridge-write-failed') as DneskaiBriefRow;
      }
      if (existing) return existing;
      const ranks = (read(await db.from('marketing_dneskai_briefs').select('rank').eq('user_id', owner).eq('run_id', row.run_id), 'topic-bridge-unavailable') ?? []) as Array<{ rank: number }>;
      const rank = Array.from({ length: DNESKAI_TOPIC_RANKS }, (_, index) => index + 5).find((value) => !ranks.some((item) => item.rank === value));
      if (!rank) throw new Error('topic-brief-rank-unavailable');
      const inserted = await db.from('marketing_dneskai_briefs').insert({ user_id: owner, ...row, rank, status: 'pending' }).select('*').single();
      return read(inserted, 'topic-bridge-write-failed') as DneskaiBriefRow;
    },
    async updateTopic(owner, topicId, patch) {
      const { error } = await db.from('marketing_dneskai_topics').update({ ...patch, updated_at: new Date().toISOString() }).eq('user_id', owner).eq('id', topicId);
      if (error) throw new Error('topic-bridge-write-failed');
    },
    async committed(owner, project, date) {
      const rows = (read(await db.from('marketing_dneskai_topics').select('kind').eq('user_id', owner).eq('project_id', project).in('status', ['enriching', 'briefed', 'generated'])
        .eq('evidence->>targetDate', date).limit(20), 'topic-bridge-unavailable') ?? []) as Array<{ kind: 'news' | 'education' }>;
      return rows.map((row) => row.kind);
    },
    async candidateByUrl(owner, project, canonicalUrlHash) {
      return read(await db.from('marketing_dneskai_candidates').select('id').eq('user_id', owner).eq('project_id', project).eq('canonical_url_hash', canonicalUrlHash).maybeSingle(), 'topic-bridge-unavailable') as { id: string } | null;
    },
    async latestRun(owner, project) {
      return read(await db.from('marketing_dneskai_runs').select('id').eq('user_id', owner).eq('project_id', project).neq('status', 'running')
        .order('date', { ascending: false }).limit(1).maybeSingle(), 'topic-bridge-unavailable') as { id: string } | null;
    },
    async insertCandidate(owner, project, runId, row) {
      const inserted = await db.from('marketing_dneskai_candidates').insert({ id: row.candidate.id, user_id: owner, project_id: project, run_id: runId, candidate: row.candidate,
        canonical_url_hash: row.canonicalUrlHash, normalized_text_hash: row.normalizedTextHash, content_hash: row.candidate.contentHash, status: row.candidate.status }).select('id').single();
      if (!inserted.error) return inserted.data as { id: string };
      // The table keeps one report per id, normalised URL, text and content: a unique violation means the page is stored already.
      if ((inserted.error as { code?: string }).code !== '23505') throw new Error('topic-bridge-write-failed');
      for (const [column, value] of [['id', row.candidate.id], ['canonical_url_hash', row.canonicalUrlHash], ['normalized_text_hash', row.normalizedTextHash], ['content_hash', row.candidate.contentHash]] as const) {
        const stored = read(await db.from('marketing_dneskai_candidates').select('id').eq('user_id', owner).eq('project_id', project).eq(column, value).maybeSingle(), 'topic-bridge-unavailable') as { id: string } | null;
        if (stored) return stored;
      }
      throw new Error('topic-bridge-write-failed');
    },
    async job(owner, jobId) {
      const row = read(await db.from('marketing_jobs').select('status,revision_id:request->generation->>revisionId').eq('user_id', owner).eq('id', jobId).maybeSingle(), 'topic-bridge-unavailable') as { status: string; revision_id: string | null } | null;
      return row ? { status: row.status, revisionId: row.revision_id } : null;
    },
  };
}
