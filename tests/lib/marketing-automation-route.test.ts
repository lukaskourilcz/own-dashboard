import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => {
  // The growth action reads the owner's ticks; the other actions only pass the client on.
  const checks = { rows: [] as { task_id: string }[], error: null as unknown, owner: null as string | null };
  const from = vi.fn((table: string) => ({ select: () => ({ eq: (_column: string, value: string) => { checks.owner = value; return Promise.resolve(table === 'growth_plan_checks' ? { data: checks.rows, error: checks.error } : { data: null, error: 'wrong table' }); } }) }));
  return { ingest: vi.fn(), save: vi.fn(), drafts: vi.fn(), store: vi.fn(() => ({ janice: true })), admin: vi.fn(() => ({ admin: true, from })), from, checks };
});
vi.mock('server-only', () => ({}));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: mocks.admin }));
vi.mock('@/lib/marketing/store', () => ({ ingestSource: mocks.ingest, saveRevision: mocks.save }));
vi.mock('@/lib/marketing/dneskai-janice', () => ({ createJaniceStore: mocks.store, listJaniceDrafts: mocks.drafts }));
import { POST } from '@/app/api/marketing/automation/route';
import { signAutomationBody } from '@/lib/marketing/automation-auth';

// Synthetic, test-only credentials.
const owner = '11111111-1111-4111-8111-111111111111';
const janice = 'j'.repeat(40), dneskai = 'd'.repeat(40), worker = 'w'.repeat(40), publisher = 'p'.repeat(40), scheduler = 's'.repeat(40);
const url = 'https://own.example/api/marketing/automation';
const bearer = (body: unknown, token = janice) => POST(new Request(url, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }));
const signed = (body: unknown, secret: string) => { const raw = JSON.stringify(body); return POST(new Request(url, { method: 'POST', headers: signAutomationBody(raw, secret), body: raw })); };

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('MARKETING_OWNER_ID', owner);
  vi.stubEnv('MARKETING_JANICE_SOURCE_TOKEN', janice);
  vi.stubEnv('MARKETING_DNESKAI_SECRET', dneskai);
  vi.stubEnv('MARKETING_WORKER_SECRET', worker);
  vi.stubEnv('MARKETING_PUBLISH_SECRET', publisher);
  vi.stubEnv('MARKETING_SCHEDULER_SECRET', scheduler);
  mocks.drafts.mockResolvedValue({ drafts: [{ sourceId: 'janice-a', status: 'ready' }] });
  mocks.ingest.mockResolvedValue({ id: 'source', usable: true });
});
afterEach(() => { vi.unstubAllEnvs(); });

describe('POST /api/marketing/automation: the Janice / Muse return path', () => {
  it('returns her drafts to the Janice token, scoped to the configured owner, and is never cached', async () => {
    const response = await bearer({ action: 'drafts' });
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(await response.json()).toEqual({ drafts: [{ sourceId: 'janice-a', status: 'ready' }] });
    expect(mocks.drafts).toHaveBeenCalledWith({ janice: true }, { owner });
  });

  it('passes since and sourceId through and refuses anything else in the body', async () => {
    await bearer({ action: 'drafts', since: '2026-12-10T08:00:00+01:00', sourceId: 'janice-a' });
    expect(mocks.drafts).toHaveBeenLastCalledWith({ janice: true }, { owner, since: '2026-12-10T07:00:00.000Z', sourceId: 'janice-a' });
    for (const body of [{ action: 'drafts', since: 'yesterday' }, { action: 'drafts', sourceId: '' }, { action: 'drafts', brand: 'devshark' }, { action: 'drafts', owner: '22222222-2222-4222-8222-222222222222' }]) {
      expect((await bearer(body)).status).toBe(400);
    }
    expect(mocks.drafts).toHaveBeenCalledTimes(1);
  });

  it('refuses drafts to a wrong token and to every signed secret, the DNESKAi producer included', async () => {
    expect((await bearer({ action: 'drafts' }, 'x'.repeat(40))).status).toBe(401);
    for (const secret of [dneskai, worker, publisher, scheduler]) expect((await signed({ action: 'drafts' }, secret)).status).toBe(403);
    expect(mocks.drafts).not.toHaveBeenCalled();
  });

  it('keeps the Janice token to sources and drafts: no revision, no publishing, no other action', async () => {
    expect((await bearer({ action: 'source', packet: { any: 'thing' } })).status).toBe(200);
    expect(mocks.ingest).toHaveBeenCalledWith(expect.objectContaining({ admin: true }), owner, { any: 'thing' }, 'dneskai');
    expect((await bearer({ action: 'revision', id: '33333333-3333-4333-8333-333333333333', revision: {}, slides: [] })).status).toBe(403);
    for (const action of ['publish', 'tick', 'approve']) expect((await bearer({ action })).status).toBe(400);
    expect(mocks.save).not.toHaveBeenCalled();
  });

  it('answers 409 without detail when the drafts cannot be read', async () => {
    mocks.drafts.mockRejectedValueOnce(new Error('janice-sources-unavailable: secret detail'));
    const response = await bearer({ action: 'drafts' });
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: 'marketing-action-failed' });
  });
});

describe('POST /api/marketing/automation: growth plan reminders for Muse', () => {
  beforeEach(() => { mocks.checks.rows = []; mocks.checks.error = null; mocks.checks.owner = null; });

  it('returns the Prague day\'s agenda with the owner\'s ticks, in Czech by default, never cached', async () => {
    mocks.checks.rows = [{ task_id: 'threads:2026-12-15:post' }];
    const response = await bearer({ action: 'growth', date: '2026-12-15' });
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    const agenda = await response.json();
    expect(mocks.from).toHaveBeenCalledWith('growth_plan_checks');
    expect(mocks.checks.owner).toBe(owner);
    expect(agenda).toMatchObject({ date: '2026-12-15', timezone: 'Europe/Prague', plan: { status: 'active', day: 5 }, tasksDate: '2026-12-15', dashboardUrl: 'https://own.example/growth' });
    expect(agenda.message).toMatch(/^Plány růstu, den 5 z 21/);
    expect(agenda.tasks.length).toBeGreaterThan(0);
  });

  it('uses today in Prague when no date is given and answers in English on request', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-14T23:30:00Z'), toFake: ['Date'] });
    try {
      const agenda = await (await bearer({ action: 'growth', lang: 'en' })).json();
      expect(agenda.date).toBe('2026-12-15');
      expect(agenda.message).toMatch(/^Growth plans, day 5 of 21/);
    } finally { vi.useRealTimers(); }
  });

  it('refuses a wrong token, every signed secret and any other field', async () => {
    expect((await bearer({ action: 'growth' }, 'x'.repeat(40))).status).toBe(401);
    for (const secret of [dneskai, worker, publisher, scheduler]) expect((await signed({ action: 'growth' }, secret)).status).toBe(403);
    for (const body of [{ action: 'growth', date: '15. 12.' }, { action: 'growth', lang: 'de' }, { action: 'growth', done: ['threads:2026-12-15:post'] }, { action: 'growth', owner }]) {
      expect((await bearer(body)).status).toBe(400);
    }
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it('answers 409 without detail when the ticks cannot be read', async () => {
    mocks.checks.error = { message: 'secret detail' };
    const response = await bearer({ action: 'growth', date: '2026-12-15' });
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: 'marketing-action-failed' });
  });
});
