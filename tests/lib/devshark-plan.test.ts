import { describe, expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));
import { DEVSHARK_PLAN_SLOTS, devsharkPlanAssignments, devsharkPlanBackgrounds, devsharkPlanDailyCounts, devsharkPlanEmptySlots, devsharkPlanEnabled, fillDevsharkPlan } from '@/lib/marketing/devshark-plan';

/** The devShark cadence (owner request, 7 November 2026): one Instagram post and two Threads posts a day. */
describe('devShark plan cadence', () => {
  it('holds exactly one Instagram and two Threads posts on every day', () => {
    const slots = devsharkPlanEmptySlots([], '2026-11-08', '2026-12-07');
    const counts = devsharkPlanDailyCounts(slots);
    expect(counts.size).toBe(30);
    for (const day of counts.values()) expect(day).toEqual({ instagram: 1, threads: 2 });
  });

  it('posts on Instagram and Threads at 16:00 and on Threads alone at 19:00', () => {
    expect(DEVSHARK_PLAN_SLOTS).toEqual([{ time: '16:00', instagram: true, threads: true }, { time: '19:00', instagram: false, threads: true }]);
  });

  it('leaves taken slots alone', () => {
    const slots = devsharkPlanEmptySlots([{ date: '2026-11-08', local_time: '16:00' }], '2026-11-08', '2026-11-09');
    expect(slots.map((slot) => `${slot.date} ${slot.time}`)).toEqual(['2026-11-08 19:00', '2026-11-09 16:00', '2026-11-09 19:00']);
  });

  it('reserves strong concepts for Wednesday and Friday Instagram slots', () => {
    const slots = devsharkPlanEmptySlots([{ date: '2026-11-11', local_time: '16:00' }], '2026-11-10', '2026-11-13');
    const assigned = devsharkPlanAssignments(slots, [{ id: 'regular' }], [{ id: 'strong' }, { id: 'later' }]);
    expect(assigned.map(({ slot, draft }) => [slot.date, slot.time, draft.id])).toEqual([
      ['2026-11-10', '16:00', 'regular'],
      ['2026-11-13', '16:00', 'strong'],
    ]);
  });

  it('is off unless DEVSHARK_PLAN_ENABLED is true', () => {
    expect(devsharkPlanEnabled({})).toBe(false);
    expect(devsharkPlanEnabled({ DEVSHARK_PLAN_ENABLED: 'true' })).toBe(true);
  });
});

/** Instagram posts rotate black, white and green by publish order (owner request, 10 December 2026). */
describe('devShark plan backgrounds', () => {
  // Concepts are written alternately white and black, as the 66 concepts of November 2026 were.
  const concepts = Array.from({ length: 24 }, (_, at) => ({ id: `concept-${at}`, deck: { cover: at % 2 ? 'dark' : 'light' } }));

  it('gives the Instagram slots a rotating ground, whatever ground the concepts were written with', () => {
    const assignments = devsharkPlanAssignments(devsharkPlanEmptySlots([], '2026-12-31', '2027-01-11'), concepts, []);
    const grounds = devsharkPlanBackgrounds(assignments, []);
    const instagram = assignments.filter(({ slot }) => slot.instagram);
    // The cause of the all-white profile: every Instagram slot draws a concept written white.
    expect(new Set(instagram.map(({ draft }) => draft.deck?.cover))).toEqual(new Set(['light']));
    expect(instagram.map(({ draft }) => grounds.get(draft.id))).toEqual(['dark', 'light', 'green', 'light', 'green', 'dark', 'green', 'dark', 'light', 'dark', 'light', 'green']);
    // A Threads-only concept keeps its own ground.
    for (const { slot, draft } of assignments) if (!slot.instagram) expect(grounds.has(draft.id)).toBe(false);
  });

  it('continues from the Instagram posts already planned, skipping days without one', () => {
    const planned = [{ date: '2026-12-26', cover: 'dark' }, { date: '2026-12-27', cover: 'light' }, { date: '2026-12-30', cover: 'green' }] as const;
    const assignments = devsharkPlanAssignments(devsharkPlanEmptySlots([], '2027-01-02', '2027-01-04'), concepts, []);
    const grounds = devsharkPlanBackgrounds(assignments, planned);
    expect(assignments.filter(({ slot }) => slot.instagram).map(({ draft }) => grounds.get(draft.id))).toEqual(['light', 'green', 'dark']);
  });

  it('leaves a run of white posts with a black one', () => {
    const planned = ['2026-12-09', '2026-12-10', '2026-12-11'].map((date) => ({ date, cover: 'light' as const }));
    const grounds = devsharkPlanBackgrounds([{ slot: { date: '2026-12-12', instagram: true }, draft: concepts[0]! }], planned);
    expect(grounds.get('concept-0')).toBe('dark');
  });

  it('stores the rotated ground in the concept when it places it', async () => {
    const owner = '11111111-1111-4111-8111-111111111111', project = '22222222-2222-4222-8222-222222222222';
    const approved = [0, 1, 2, 3].map((at) => ({ id: `0000000${at}-0000-4000-8000-000000000000`, deck: { schemaVersion: 'devshark-deck/1', cover: at % 2 ? 'dark' : 'light', slides: [] as unknown[] } }));
    const planned = [{ date: '2026-12-08', draft_id: 'a' }, { date: '2026-12-09', draft_id: 'b' }, { date: '2026-12-10', draft_id: 'c' }];
    const updates: Array<{ id: string; patch: Record<string, unknown> }> = [];
    const inserts: Array<Record<string, unknown>> = [];
    // A minimal PostgREST stand-in: each chain remembers its table and filters and resolves when awaited.
    const db = { from(table: string) {
      const state = { table, columns: '', filters: [] as Array<[string, ...unknown[]]>, patch: null as Record<string, unknown> | null };
      const result = () => {
        if (state.patch) { updates.push({ id: String(state.filters.find(([kind, column]) => kind === 'eq' && column === 'id')?.[2]), patch: state.patch }); return { data: null, error: null }; }
        if (state.table === 'marketing_devshark_plan') return { data: state.filters.some(([kind, column]) => kind === 'eq' && column === 'instagram') ? planned : [], error: null };
        if (state.filters.some(([kind]) => kind === 'in')) return { data: planned.map((row) => ({ id: row.draft_id, deck: { cover: 'light' } })), error: null };
        return { data: state.filters.some(([kind]) => kind === 'contains') ? [] : approved, error: null };
      };
      const chain: Record<string, unknown> = { then: (resolve: (value: unknown) => unknown) => Promise.resolve(result()).then(resolve) };
      for (const method of ['eq', 'gte', 'lte', 'order', 'limit', 'not', 'contains', 'in']) chain[method] = (...args: unknown[]) => { state.filters.push([method, ...args]); return chain; };
      chain.select = (columns: string) => { state.columns = columns; return chain; };
      chain.update = (patch: Record<string, unknown>) => { state.patch = patch; return chain; };
      chain.insert = (row: Record<string, unknown>) => { inserts.push(row); return { select: () => Promise.resolve({ data: [{ id: 'plan' }], error: null }) }; };
      return chain;
    } };
    const filled = await fillDevsharkPlan(db as never, owner, project, new Date('2026-12-10T10:00:00Z'));
    expect(filled.placed).toBe(4);
    expect(inserts.map((row) => [row.date, row.local_time, row.draft_id])).toEqual([
      ['2026-12-11', '16:00', approved[0]!.id], ['2026-12-11', '19:00', approved[1]!.id], ['2026-12-12', '16:00', approved[2]!.id], ['2026-12-12', '19:00', approved[3]!.id]]);
    const decks = new Map(updates.map(({ id, patch }) => [id, patch.deck as { cover: string; schemaVersion: string } | undefined]));
    // The two Instagram concepts were written white; they leave the white run as black, then green, with the deck intact.
    expect(decks.get(approved[0]!.id)).toEqual({ ...approved[0]!.deck, cover: 'dark' });
    expect(decks.get(approved[2]!.id)).toEqual({ ...approved[2]!.deck, cover: 'green' });
    // The Threads-only concepts keep their decks untouched.
    expect(decks.get(approved[1]!.id)).toBeUndefined();
    expect(decks.get(approved[3]!.id)).toBeUndefined();
    for (const { patch } of updates) expect(patch.status).toBe('planned');
  });
});
