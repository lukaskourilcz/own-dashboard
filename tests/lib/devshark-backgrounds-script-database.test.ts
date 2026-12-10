import type { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createMigratedDatabase } from '../helpers/supabase-pglite';
import { devsharkNextBackground, type DevsharkBackground } from '@/lib/marketing/devshark-background';

/**
 * scripts/data/2026-12-10-devshark-backgrounds.sql in isolated PGlite: the Instagram posts not yet prepared take the
 * rotation, prepared posts and Threads-only posts keep their ground, and a second run changes nothing.
 */
const owner = '11111111-1111-4111-8111-111111111111', project = '22222222-2222-4222-8222-222222222222';
const script = readFileSync('scripts/data/2026-12-10-devshark-backgrounds.sql', 'utf8');
const day = (n: number) => `2026-12-${String(n).padStart(2, '0')}`;
let db: PGlite;
const run = async () => (await db.exec(script)).at(-1)!.rows as Array<{ date: Date | string; title: string; cover: string }>;
const covers = async (time: string) => (await db.query<{ date: string; cover: string }>(
  "select p.date::text date, d.deck->>'cover' cover from public.marketing_devshark_plan p join public.marketing_devshark_drafts d on d.id=p.draft_id where p.local_time=$1 order by p.date", [time])).rows;

beforeAll(async () => {
  db = await createMigratedDatabase({ owner, instant: '2026-12-10T12:00:00.000Z' });
  await db.query("insert into public.projects(id,user_id,name,slug,portfolio_key) values($1,$2,'devShark','devshark','react-express-app')", [project, owner]);
  // The plan as it stood on 10 December: white at 16:00, black at 19:00, prepared through 11 December.
  for (let n = 9; n <= 30; n += 1) for (const [time, instagram, cover] of [['16:00', true, 'light'], ['19:00', false, 'dark']] as const) {
    const deck = JSON.stringify({ schemaVersion: 'devshark-deck/1', cover, slides: [{ kind: 'cover', headline: 'A' }, { kind: 'closing', headline: 'B' }] });
    const { rows } = await db.query<{ id: string }>("insert into public.marketing_devshark_drafts(user_id,project_id,title,deck,caption,origin,status) values($1,$2,$3,$4,'Caption','concept','planned') returning id", [owner, project, `${day(n)} ${time}`, deck]);
    await db.query('insert into public.marketing_devshark_plan(user_id,project_id,date,local_time,instagram,threads,draft_id,status) values($1,$2,$3,$4,$5,true,$6,$7)', [owner, project, day(n), time, instagram, rows[0]!.id, n <= 11 ? 'approved' : 'planned']);
  }
}, 120000);
afterAll(async () => { await db?.close(); });

describe('devShark backgrounds data script', () => {
  it('rotates the unprepared Instagram posts exactly as the plan would after three white posts', async () => {
    const changed = await run();
    const expected: DevsharkBackground[] = ['light', 'light', 'light'];
    for (let n = 12; n <= 30; n += 1) expected.push(devsharkNextBackground(expected));
    const instagram = await covers('16:00');
    expect(instagram.map((row) => row.cover)).toEqual(expected);
    // 9 to 11 December were already prepared and stay white.
    expect(instagram.slice(0, 3).map((row) => row.cover)).toEqual(['light', 'light', 'light']);
    expect(instagram.slice(3, 12).map((row) => row.cover)).toEqual(['dark', 'green', 'dark', 'light', 'dark', 'light', 'green', 'light', 'green']);
    // It reports only the posts whose ground changed: 19 posts, 6 of them white before and after.
    expect(changed).toHaveLength(13);
    for (const row of changed) expect(row.cover).not.toBe('light');
    for (let n = 1; n < instagram.length; n += 1) if (n >= 3) expect(instagram[n]!.cover, instagram[n]!.date).not.toBe(instagram[n - 1]!.cover);
    for (let n = 6; n < instagram.length; n += 1) expect(instagram[n]!.cover, instagram[n]!.date).not.toBe(instagram[n - 3]!.cover);
  });

  it('leaves the Threads-only posts on their ground and the rest of each deck intact', async () => {
    expect(new Set((await covers('19:00')).map((row) => row.cover))).toEqual(new Set(['dark']));
    const { rows } = await db.query<{ deck: { schemaVersion: string; slides: unknown[] } }>('select deck from public.marketing_devshark_drafts');
    for (const row of rows) expect([row.deck.schemaVersion, row.deck.slides.length]).toEqual(['devshark-deck/1', 2]);
  });

  it('changes nothing on a second run, nor after more posts are prepared', async () => {
    const before = await covers('16:00');
    expect(await run()).toHaveLength(0);
    await db.query("update public.marketing_devshark_plan set status='approved' where date<=$1", [day(14)]);
    expect(await run()).toHaveLength(0);
    expect(await covers('16:00')).toEqual(before);
  });

  it('keeps a post that was prepared before the script ran', async () => {
    await db.query("update public.marketing_devshark_drafts d set deck=jsonb_set(d.deck,'{cover}','\"light\"') from public.marketing_devshark_plan p where p.draft_id=d.id and p.instagram and p.date=$1", [day(13)]);
    expect(await run()).toHaveLength(0);
    await db.query("update public.marketing_devshark_plan set status='planned' where date=$1 and instagram", [day(13)]);
    expect((await run()).map((row) => row.cover)).toEqual(['green']);
  });
});
