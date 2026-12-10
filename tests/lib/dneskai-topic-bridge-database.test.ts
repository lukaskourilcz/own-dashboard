import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createDneskaiBriefStore, type DneskaiBriefRow, type DneskaiBriefStore } from '@/lib/marketing/dneskai-briefs';
import { advanceDneskaiTopicBriefs, createDneskaiTopicBridgeStore, dneskaiTopicEventId, type DneskaiBridgeTopic, type DneskaiTopicBridgeStore } from '@/lib/marketing/dneskai-topic-bridge';
import { dneskaiFinishEvents, groupDneskaiEvents } from '@/lib/marketing/dneskai-events';
import { dneskaiMediaCapabilities } from '@/lib/marketing/dneskai-media-plan';
import { contentHash } from '@/lib/marketing/hashes';
import type { DneskaiTopicReader } from '@/lib/marketing/dneskai-topic-source';
import { DneskaiCandidateSchema } from '@/lib/marketing/dneskai-contracts';
import type { DneskaiMediaAssetView } from '@/lib/marketing/dneskai-media-contracts';
import { BRIEF_MIGRATIONS, briefsRpcClient, createBriefsDatabase, insertCandidates, pgliteRestClient, syntheticCandidate } from './marketing-dneskai-briefs-db';
vi.mock('server-only', () => ({}));

/**
 * The topic-to-brief bridge (#155) over the prepared migrations in isolated PGlite: an approved education topic from a
 * collected report ends as a queued generation job with its evidence and picture. Every value is synthetic.
 */
const owner = '11111111-1111-4111-8111-111111111111', project = '22222222-2222-4222-8222-222222222222', fence = '55555555-5555-4555-8555-555555555555';
const topicId = '66666666-6666-4666-8666-666666666666';
const instant = '2026-10-20T20:30:00Z'; // 22:30 in Prague: today's slots are gone, so the topic takes tomorrow 08:00.
const MIGRATIONS = [...BRIEF_MIGRATIONS, '20261023100000_dneskai_topics.sql', '20261023100200_dneskai_topic_briefs.sql'];
let db: PGlite; let runId: string; let briefs: DneskaiBriefStore; let topics: DneskaiTopicBridgeStore;
const json = JSON.stringify;
const rows = async <T,>(sql: string, args: unknown[] = []) => (await db.query<T>(sql, args)).rows;
const report = syntheticCandidate('show-hn', '4242', 'Show HN: A synthetic tool that turns screenshots into notes', { publishedAt: '2026-10-20T15:00:00Z', fetchedAt: '2026-10-20T20:10:00Z' },
  'Show HN: A synthetic tool that turns screenshots into notes. Synthetic description of what it does. '.repeat(12), 'https://example.com/tool');
const picture = 'd'.repeat(64);

/** The production brief store over a PostgREST stand-in, with SQL for the reads that use embedded relations. */
function briefStore(): DneskaiBriefStore {
  const rpc = briefsRpcClient(db);
  const real = createDneskaiBriefStore(pgliteRestClient(db) as never, {
    enqueue: async (who, request) => {
      const value = request as { idempotencyKey: string; generation: { source: { observedAt: string } } };
      const { data, error } = await rpc.rpc('marketing_enqueue_job', { p_owner: who, p_key: value.idempotencyKey, p_hash: contentHash({ ...value, generation: { ...value.generation, source: { ...value.generation.source, observedAt: null } } }), p_request: request });
      if (error) throw new Error(error.message);
      return data as { jobId: string; status: string; duplicate: boolean };
    },
  });
  return {
    ...real,
    media: async (who, projectId, candidateId) => ({ candidateId, assets: (await rows<{ asset_id: string; sha256: string; position: number; origin_kind: DneskaiMediaAssetView['originKind']; origin_url: string; credit: string; width: number; height: number }>(
      'select a.id asset_id,a.sha256,l.position,l.origin_kind,l.origin_url,l.credit,a.width,a.height from marketing_media_asset_links l join marketing_media_assets a on a.id=l.asset_id where l.user_id=$1 and l.project_id=$2 and l.candidate_id=$3 order by l.position', [who, projectId, candidateId]))
      .map((row) => ({ assetId: row.asset_id, sha256: row.sha256, position: row.position, originKind: row.origin_kind, originUrl: row.origin_url, credit: row.credit, width: row.width, height: row.height, mime: 'image/jpeg', bytes: 1000, fetchedAt: instant, ...dneskaiMediaCapabilities(row), duplicateOfAssetId: null, duplicateOfSha256: null, purged: false, previewUrl: null })) }) as never,
    takenSlots: async () => [],
    coverage: async () => [],
    pictureArticles: async () => [],
  };
}

/** The bridge store as SQL against the same database (the service role's writes). */
function topicStore(): DneskaiTopicBridgeStore {
  return {
    topics: async () => rows<DneskaiBridgeTopic>("select id,kind,status,source_ref,title_cs,summary,brief_id,evidence from marketing_dneskai_topics where user_id=$1 and status in('approved','enriching','briefed') order by approved_at", [owner]),
    brief: async (_who, _project, id) => (await rows<DneskaiBriefRow>('select * from marketing_dneskai_briefs where id=$1', [id]))[0] ?? null,
    async candidate(_who, _project, id) {
      const row = (await rows<{ id: string; run_id: string; status: string; target_date: string | null; content_hash: string; candidate: unknown }>('select id,run_id,status,target_date::text,content_hash,candidate from marketing_dneskai_candidates where id=$1', [id]))[0];
      return row ? { ...row, status: row.status as never, candidate: DneskaiCandidateSchema.parse(row.candidate) } : null;
    },
    async selectCandidate(_who, _project, candidate, targetDate) {
      await db.query("update marketing_dneskai_candidates set status='selected',target_date=$2,candidate=$3 where id=$1", [candidate.id, targetDate, json({ ...candidate.candidate, status: 'selected', targetDate })]);
    },
    async insertTopicBrief(who, row) {
      const existing = (await rows<DneskaiBriefRow>('select * from marketing_dneskai_briefs where topic_id=$1', [row.topic_id]))[0];
      if (existing) return existing;
      return (await rows<DneskaiBriefRow>(`insert into marketing_dneskai_briefs(user_id,project_id,run_id,event_id,target_date,rank,category,member_ids,lead_candidate_id,member_hash,status,topic_id)
        values($1,$2,$3,$4,$5,5,$6,$7,$8,$9,'pending',$10) returning *`, [who, row.project_id, row.run_id, row.event_id, row.target_date, row.category, row.member_ids, row.lead_candidate_id, row.member_hash, row.topic_id]))[0]!;
    },
    async updateTopic(_who, id, patch) {
      await db.query('update marketing_dneskai_topics set status=coalesce($2,status),brief_id=coalesce($3,brief_id),evidence=coalesce($4,evidence) where id=$1', [id, patch.status ?? null, patch.brief_id ?? null, patch.evidence ? json(patch.evidence) : null]);
    },
    job: async (_who, id) => { const row = (await rows<{ status: string; revision_id: string | null }>("select status,request->'generation'->>'revisionId' revision_id from marketing_jobs where id=$1", [id]))[0]; return row ? { status: row.status, revisionId: row.revision_id } : null; },
  };
}
const advance = () => advanceDneskaiTopicBriefs({ topics, briefs }, { owner, project, now: new Date(instant), signal: new AbortController().signal, remainingMs: () => 40_000 });
const topic = async () => (await rows<{ status: string; brief_id: string | null; evidence: Record<string, unknown> }>('select status,brief_id,evidence from marketing_dneskai_topics where id=$1', [topicId]))[0]!;

beforeAll(async () => {
  db = await createBriefsDatabase([owner], [{ id: project, owner }], instant, MIGRATIONS);
  await db.exec("create or replace function pg_catalog.now() returns timestamptz language sql stable as $$ select current_setting('marketing.test_time')::timestamptz $$");
  runId = (await rows<{ r: { id: string } }>('select marketing_dneskai_admit($1,$2,$3,$4) r', [owner, project, '2026-10-20', json([{ id: 'show-hn', kind: 'hnsearch', maxItems: 10 }])]))[0]!.r.id;
  await db.query('select marketing_dneskai_claim($1,$2,$3)', [owner, runId, fence]);
  await db.query("update marketing_dneskai_stages set status='ok',cost_usd=0 where run_id=$1", [runId]);
  await insertCandidates(db, owner, project, runId, [report]);
  await db.query('select marketing_dneskai_finish($1,$2,$3,$4,null,$5)', [owner, runId, fence, 'complete', json(dneskaiFinishEvents(groupDneskaiEvents([])))]);
  await db.query("insert into marketing_accounts(user_id,brand,platform,remote_account_id,handle,verified_at,enabled) values($1,'dneskai','instagram','17840000000000000','dneskai',now(),false)", [owner]);
  await db.query(`insert into marketing_dneskai_topics(id,user_id,project_id,kind,source_kind,source_ref,title_cs,keyword,status,approved_at,evidence)
    values($1,$2,$3,'education','feed',$4,'Nástroj z jednoho snímku obrazovky udělá poznámky','Poznamky','approved',now(),$5)`, [topicId, owner, project, `report:${report.id}`, json({ titled: true, urls: [report.url] })]);
  briefs = briefStore(); topics = topicStore();
}, 60_000);
afterAll(async () => { await db?.close(); });

describe('topic briefs (#155)', () => {
  it('keeps ranks 1 to 4 for the night and lets only a topic brief use 5 to 16', async () => {
    await expect(db.query(`insert into marketing_dneskai_briefs(user_id,project_id,run_id,event_id,target_date,rank,category,member_ids,lead_candidate_id,member_hash)
      values($1,$2,$3,$4,'2026-10-21',6,'tool',$5,$6,$7)`, [owner, project, runId, 'a'.repeat(64), [report.id], report.id, 'b'.repeat(64)])).rejects.toThrow(/marketing_dneskai_briefs_rank_range/);
    await expect(db.query(`insert into marketing_dneskai_briefs(user_id,project_id,run_id,event_id,target_date,rank,category,member_ids,lead_candidate_id,member_hash,topic_id)
      values($1,$2,$3,$4,'2026-10-21',17,'tool',$5,$6,$7,$8)`, [owner, project, runId, 'a'.repeat(64), [report.id], report.id, 'b'.repeat(64), topicId])).rejects.toThrow(/marketing_dneskai_briefs_rank_range/);
  });

  it('writes the brief row and selects the report for the first day with a free slot', async () => {
    expect(await advance()).toMatchObject({ enriching: 1, briefed: 0 });
    const state = await topic();
    expect(state.status).toBe('enriching');
    const [row] = await rows<{ rank: number; target_date: string; event_id: string; topic_id: string; status: string; member_ids: string[] }>('select rank,target_date::text,event_id,topic_id,status,member_ids from marketing_dneskai_briefs where id=$1', [state.brief_id]);
    expect(row).toEqual({ rank: 5, target_date: '2026-10-21', event_id: dneskaiTopicEventId(topicId), topic_id: topicId, status: 'pending', member_ids: [report.id] });
    expect((await rows<{ status: string; target_date: string }>('select status,target_date::text from marketing_dneskai_candidates where id=$1', [report.id]))[0]).toEqual({ status: 'selected', target_date: '2026-10-21' });
    // Until its pictures are collected the brief waits.
    expect(await advance()).toMatchObject({ waiting: 1, briefed: 0 });
    expect(await rows('select id from marketing_jobs')).toEqual([]);
  });

  it('ends as a queued job with the report as evidence and its picture, once the media step collected it', async () => {
    const [asset] = await rows<{ id: string }>("insert into marketing_media_assets(user_id,project_id,sha256,candidate_id,source_id,external_id,origin_url,origin_kind,position,width,height,mime,bytes,storage_path,credit) values($1,$2,$3,$4,'show-hn','4242','https://images.example.test/tool.jpg','og-image',0,1600,900,'image/jpeg',1000,$5,'Obrázek: Example') returning id",
      [owner, project, picture, report.id, `marketing-media/${owner}/${picture}.jpg`]);
    await db.query("insert into marketing_media_asset_links(user_id,project_id,candidate_id,asset_id,origin_url,origin_kind,position,credit) values($1,$2,$3,$4,'https://images.example.test/tool.jpg','og-image',0,'Obrázek: Example')", [owner, project, report.id, asset!.id]);
    await db.query("insert into marketing_media_collections(user_id,project_id,candidate_id,status,asset_count) values($1,$2,$3,'complete',1)", [owner, project, report.id]);
    expect(await advance()).toMatchObject({ briefed: 1 });
    const state = await topic();
    expect(state.status).toBe('briefed');
    const jobs = await rows<{ id: string; status: string; request: { generation: { scheduledAt: string; education?: { keyword: string }; source: { kind: string; brief: { evidence: Array<{ candidateId: string }>; media: Array<{ assetSha256: string }> } } } } }>('select id,status,request from marketing_jobs');
    expect(jobs).toHaveLength(1);
    expect(jobs[0]!.status).toBe('queued');
    expect(state.evidence.jobId).toBe(jobs[0]!.id);
    expect(jobs[0]!.request.generation.scheduledAt).toBe('2026-10-21T06:00:00.000Z');
    // #222: the education topic's keyword reaches generation in capitals.
    expect(jobs[0]!.request.generation.education).toEqual({ keyword: 'POZNAMKY' });
    expect(jobs[0]!.request.generation.source.brief.evidence.map((item) => item.candidateId)).toEqual([report.id]);
    expect(jobs[0]!.request.generation.source.brief.media.map((item) => item.assetSha256)).toEqual([picture]);
    // Idempotent: nothing new on the next pass; the topic becomes generated once its draft is in review.
    expect(await advance()).toMatchObject({ briefed: 0, generated: 0 });
    await db.query("update marketing_jobs set status='review' where id=$1", [jobs[0]!.id]);
    expect(await advance()).toMatchObject({ generated: 1 });
    expect((await topic()).status).toBe('generated');
    expect(await rows('select id from marketing_jobs')).toHaveLength(1);
  });
});

describe('link-library and manual topics (#210)', () => {
  const libraryId = '77777777-7777-4777-8777-777777777777', manualId = '88888888-8888-4888-8888-888888888888';
  const url = 'https://tools.example.test/notes?utm_source=library';

  it('reads the stored URL once, keeps the page as an owner-link report and writes its brief; a title-only topic gets a code', async () => {
    await db.query(`insert into marketing_dneskai_topics(id,user_id,project_id,kind,source_kind,source_ref,title_cs,summary,status,approved_at,evidence)
      values($1,$2,$3,'education','library','library:synthetic-link','Poznámky ze snímku obrazovky','Syntetický popis odkazu z knihovny.','approved',now(),$4)`, [libraryId, owner, project, json({ urls: [url], titled: true })]);
    await db.query(`insert into marketing_dneskai_topics(id,user_id,project_id,kind,source_kind,source_ref,title_cs,status,approved_at)
      values($1,$2,$3,'education','manual',$4,'Jen titulek bez odkazu','approved',now())`, [manualId, owner, project, `manual:${'e'.repeat(64)}`]);
    // The production store's reads and writes for owner links, over the same database.
    const real = createDneskaiTopicBridgeStore(pgliteRestClient(db) as never);
    const store: DneskaiTopicBridgeStore = { ...topics, candidateByUrl: real.candidateByUrl, latestRun: real.latestRun, insertCandidate: real.insertCandidate, insertTopicBrief: real.insertTopicBrief };
    const reader = vi.fn<DneskaiTopicReader>(async () => ({ title: 'Synthetic notes tool', text: 'A synthetic page about a tool that turns screenshots into notes. '.repeat(6) }));
    const pass = () => advanceDneskaiTopicBriefs({ topics: store, briefs }, { owner, project, now: new Date(instant), signal: new AbortController().signal, remainingMs: () => 40_000, reader });

    expect(await pass()).toMatchObject({ enriching: 1, unsupported: 1 });
    expect(reader).toHaveBeenCalledTimes(1);
    expect(reader.mock.calls[0]![0]).toBe(url);
    const library = (await rows<{ status: string; brief_id: string; evidence: Record<string, unknown> }>('select status,brief_id,evidence from marketing_dneskai_topics where id=$1', [libraryId]))[0]!;
    expect(library.status).toBe('enriching');
    expect(library.evidence.reportId).toBe(`owner-link:${libraryId}`);
    const [candidate] = await rows<{ run_id: string; status: string; target_date: string; candidate: { sourceId: string; title: string; url: string } }>('select run_id,status,target_date::text,candidate from marketing_dneskai_candidates where id=$1', [`owner-link:${libraryId}`]);
    expect(candidate).toMatchObject({ run_id: runId, status: 'selected', target_date: '2026-10-21', candidate: { sourceId: 'owner-link', title: 'Synthetic notes tool', url } });
    const [brief] = await rows<{ rank: number; member_ids: string[]; topic_id: string }>('select rank,member_ids,topic_id from marketing_dneskai_briefs where id=$1', [library.brief_id]);
    expect(brief).toEqual({ rank: 6, member_ids: [`owner-link:${libraryId}`], topic_id: libraryId });
    const manual = (await rows<{ status: string; evidence: Record<string, unknown> }>('select status,evidence from marketing_dneskai_topics where id=$1', [manualId]))[0]!;
    expect(manual).toEqual({ status: 'approved', evidence: { bridgeCode: 'topic-source-missing' } });

    // The page is read once: the next pass waits for its pictures and leaves the title-only topic alone.
    expect(await pass()).toMatchObject({ waiting: 1, unsupported: 1 });
    expect(reader).toHaveBeenCalledTimes(1);
  });

  it('finds the stored report again by its normalised URL instead of storing the page twice', async () => {
    const real = createDneskaiTopicBridgeStore(pgliteRestClient(db) as never);
    expect(await real.candidateByUrl!(owner, project, contentHash('https://tools.example.test/notes'))).toEqual({ id: `owner-link:${libraryId}` });
    expect(await real.latestRun!(owner, project)).toEqual({ id: runId });
  });
});

describe('Janice / Muse topics (10 December 2026)', () => {
  const janiceId = '99999999-9999-4999-8999-999999999999';
  const url = 'https://news.example.test/ai-agent-search';

  it('briefs her text for a review-only slot the SQL guards accept, and queues one job at 23:00', async () => {
    await db.query(`insert into marketing_dneskai_topics(id,user_id,project_id,kind,source_kind,source_ref,title_cs,summary,status,approved_at,evidence)
      values($1,$2,$3,'news','manual','manual:janice:janice-2026-10-20-a','Vyhledávač pro AI agenty získal investici','Syntetické shrnutí.','approved',now(),$4)`, [janiceId, owner, project, json({ urls: [url], approvedBy: 'janice-bridge' })]);
    const real = createDneskaiTopicBridgeStore(pgliteRestClient(db) as never);
    const store: DneskaiTopicBridgeStore = { ...topics, candidateByUrl: real.candidateByUrl, latestRun: real.latestRun, insertCandidate: real.insertCandidate, insertTopicBrief: real.insertTopicBrief };
    const reader = vi.fn<DneskaiTopicReader>(async () => ({ title: 'Vyhledávač pro AI agenty získal investici', text: 'Syntetický český text, který napsala Janice, s ověřenými fakty. '.repeat(8) }));
    const jobsBefore = (await rows('select id from marketing_jobs')).length;
    // Every publishing slot of the day is taken: her brief must not need one.
    const full: DneskaiBriefStore = { ...briefs, takenSlots: async () => ['2026-10-21T06:00:00.000Z', '2026-10-21T10:30:00.000Z', '2026-10-21T17:00:00.000Z', '2026-10-21T19:00:00.000Z'] };
    const pass = () => advanceDneskaiTopicBriefs({ topics: store, briefs: full }, { owner, project, now: new Date(instant), signal: new AbortController().signal, remainingMs: () => 40_000, reader, janice: true });

    // 22:30 in Prague: today's 23:00 is too close, so the draft is for tomorrow.
    expect(await pass()).toMatchObject({ enriching: 1, unsupported: 0 });
    const reportId = `owner-link:${janiceId}`;
    const [candidate] = await rows<{ status: string; target_date: string; candidate: { text: string; category: string } }>('select status,target_date::text,candidate from marketing_dneskai_candidates where id=$1', [reportId]);
    expect(candidate).toMatchObject({ status: 'selected', target_date: '2026-10-21', candidate: { category: 'ai-news' } });
    expect(candidate!.candidate.text).toContain('napsala Janice');
    expect(await pass()).toMatchObject({ waiting: 1, briefed: 0 });

    await db.query("insert into marketing_media_collections(user_id,project_id,candidate_id,status,asset_count) values($1,$2,$3,'complete',0)", [owner, project, reportId]);
    expect(await pass()).toMatchObject({ briefed: 1 });
    const state = (await rows<{ status: string; brief_id: string; evidence: Record<string, unknown> }>('select status,brief_id,evidence from marketing_dneskai_topics where id=$1', [janiceId]))[0]!;
    expect(state.status).toBe('briefed');
    const jobs = await rows<{ id: string; status: string; request: { calendarEntryId: string; generation: { scheduledAt: string; education?: unknown; source: { kind: string; brief: { category: string; evidence: Array<{ candidateId: string; excerpt: string }> } } } } }>('select id,status,request from marketing_jobs where id=$1', [state.evidence.jobId]);
    expect(jobs).toHaveLength(1);
    expect((await rows('select id from marketing_jobs')).length).toBe(jobsBefore + 1);
    expect(jobs[0]!.status).toBe('queued');
    // 23:00 Prague on 21 October is 21:00 UTC.
    expect(jobs[0]!.request.generation.scheduledAt).toBe('2026-10-21T21:00:00.000Z');
    expect(jobs[0]!.request.generation.education).toBeUndefined();
    expect(jobs[0]!.request.generation.source).toMatchObject({ kind: 'brief', brief: { category: 'ai-news' } });
    expect(jobs[0]!.request.generation.source.brief.evidence[0]).toMatchObject({ candidateId: reportId });
    expect(jobs[0]!.request.generation.source.brief.evidence[0]!.excerpt).toContain('napsala Janice');
    const [entry] = await rows<{ local_time: string; date: string; status: string }>('select local_time,date::text,status from marketing_calendar_entries where id=$1', [jobs[0]!.request.calendarEntryId]);
    expect(entry).toEqual({ local_time: '23:00', date: '2026-10-21', status: 'planned' });
    const [brief] = await rows<{ status: string; scheduled_at: string }>('select status,scheduled_at::text from marketing_dneskai_briefs where id=$1', [state.brief_id]);
    expect(brief!.status).toBe('queued');

    // Another pass creates nothing; the ordinary pass never touches her topic.
    expect(await pass()).toMatchObject({ briefed: 0, enriching: 0 });
    expect((await rows('select id from marketing_jobs')).length).toBe(jobsBefore + 1);
  });

  it('gives a second draft of the same day the next minute', async () => {
    const secondId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', secondUrl = 'https://news.example.test/second-story';
    await db.query(`insert into marketing_dneskai_topics(id,user_id,project_id,kind,source_kind,source_ref,title_cs,status,approved_at,evidence)
      values($1,$2,$3,'news','manual','manual:janice:janice-2026-10-20-b','Druhá zpráva dne','approved',now(),$4)`, [secondId, owner, project, json({ urls: [secondUrl] })]);
    const real = createDneskaiTopicBridgeStore(pgliteRestClient(db) as never);
    const store: DneskaiTopicBridgeStore = { ...topics, candidateByUrl: real.candidateByUrl, latestRun: real.latestRun, insertCandidate: real.insertCandidate, insertTopicBrief: real.insertTopicBrief };
    const reader: DneskaiTopicReader = async () => ({ title: 'Druhá zpráva dne', text: 'Jiný syntetický český text o druhé události dne s vlastními fakty. '.repeat(8) });
    // The first draft's slot is taken, as the production store reports it.
    const taken: DneskaiBriefStore = { ...briefs, takenSlots: async () => ['2026-10-21T21:00:00.000Z'] };
    const pass = () => advanceDneskaiTopicBriefs({ topics: store, briefs: taken }, { owner, project, now: new Date(instant), signal: new AbortController().signal, remainingMs: () => 40_000, reader, janice: true });
    expect(await pass()).toMatchObject({ enriching: 1 });
    await db.query("insert into marketing_media_collections(user_id,project_id,candidate_id,status,asset_count) values($1,$2,$3,'complete',0)", [owner, project, `owner-link:${secondId}`]);
    expect(await pass()).toMatchObject({ briefed: 1 });
    const [row] = await rows<{ scheduled: string }>("select to_char(scheduled_at at time zone 'Europe/Prague','HH24:MI') scheduled from marketing_dneskai_briefs where topic_id=$1", [secondId]);
    expect(row).toEqual({ scheduled: '23:01' });
  });
});

