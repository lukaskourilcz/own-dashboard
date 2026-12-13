import { readFileSync } from 'node:fs';
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { applyMigration, createMigratedDatabase } from '../helpers/supabase-pglite';

/**
 * Dev jobs offer fields (20261213184229) in isolated PGlite: rows saved the way the research agents save them,
 * then the file applied on top. Synthetic companies and notes only.
 */
const FILE = '20261213184229_saved_job_positions_offer_fields.sql';
const owner = '11111111-1111-4111-8111-111111111111', stranger = '99999999-9999-4999-8999-999999999999';
const UPDATED = '2026-12-01T08:00:00.000Z';
let db: PGlite;
const as = async (role: string, user = owner) => { await db.query(`set role ${role}`); await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user]); };
const save = (url: string, notes: string | null) => db.query(
  'insert into public.saved_job_positions(user_id,title,company,url,notes,updated_at) values($1,$2,$3,$4,$5,$6)',
  [owner, 'Frontend Engineer', 'Example Studio', url, notes, UPDATED]);
const score = async (url: string) => (await db.query<{ match_score: number | null }>('select match_score from public.saved_job_positions where url=$1', [url])).rows[0]?.match_score;

beforeAll(async () => {
  db = await createMigratedDatabase({ owner, instant: '2026-12-13T12:00:00.000Z', before: FILE });
  await save('https://jobs.example/a', '86% match. Lead with the booking product.');
  await save('https://jobs.example/b', '101% match. Out of range.');
  await save('https://jobs.example/c', '86 % match. A space before the sign.');
  await save('https://jobs.example/d', 'Strong technical match, 80%.');
  await save('https://jobs.example/e', null);
  await save('https://jobs.example/f', '0% match. Lowest.');
  await applyMigration(db, FILE);
}, 120000);
afterAll(async () => { await db?.close(); });

describe('saved_job_positions offer fields', () => {
  it('fills the score only from notes that start with "NN% match." and a number from 0 to 100', async () => {
    expect(await score('https://jobs.example/a')).toBe(86);
    expect(await score('https://jobs.example/f')).toBe(0);
    for (const url of ['b', 'c', 'd', 'e']) expect(await score(`https://jobs.example/${url}`), url).toBeNull();
  });

  it('leaves updated_at as the agents wrote it', async () => {
    const rows = (await db.query<{ updated_at: Date }>("select updated_at from public.saved_job_positions where url ~ '^https://jobs\\.example/[a-f]$'")).rows;
    expect(rows).toHaveLength(6);
    for (const row of rows) expect(new Date(row.updated_at).toISOString()).toBe(UPDATED);
  });

  it('never overwrites a score that is already set when the backfill runs again', async () => {
    await db.query('reset role');
    await db.query("insert into public.saved_job_positions(user_id,title,url,notes,match_score) values($1,'Kept','https://jobs.example/kept','90% match. Old note.',40)", [owner]);
    const backfill = readFileSync(`supabase/migrations/${FILE}`, 'utf8').replace(/--[^\n]*/g, '').match(/update public\.saved_job_positions[\s\S]*?;/)?.[0];
    expect(backfill).toBeTruthy();
    await db.exec(backfill!);
    expect(await score('https://jobs.example/kept')).toBe(40);
  });

  it('refuses a score outside 0 to 100, a website that is not http(s) and a logo that is not https or an inline image', async () => {
    await db.query('reset role');
    const insert = (url: string, column: string, value: unknown) => db.query(
      `insert into public.saved_job_positions(user_id,title,url,${column}) values($1,'Role',$2,$3)`, [owner, url, value]);
    await expect(insert('https://jobs.example/s1', 'match_score', 101)).rejects.toThrow();
    await expect(insert('https://jobs.example/s2', 'match_score', -1)).rejects.toThrow();
    await expect(insert('https://jobs.example/w1', 'company_website', 'javascript:alert(1)')).rejects.toThrow();
    await expect(insert('https://jobs.example/w2', 'company_website', 'example.com')).rejects.toThrow();
    await expect(insert('https://jobs.example/l1', 'logo_url', 'http://example.com/logo.png')).rejects.toThrow();
    await expect(insert('https://jobs.example/l2', 'logo_url', 'data:text/html,<b>x</b>')).rejects.toThrow();
    await expect(insert('https://jobs.example/l3', 'logo_url', `https://example.com/${'x'.repeat(2000)}`)).rejects.toThrow();
    await insert('https://jobs.example/ok1', 'company_website', 'http://example.com');
    await insert('https://jobs.example/ok2', 'logo_url', 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg"/>');
    await insert('https://jobs.example/ok3', 'match_score', 100);
  });

  it('lets only the owner dismiss and restore an offer', async () => {
    await db.query('reset role');
    await db.query('insert into auth.users(id) values($1) on conflict do nothing', [stranger]);
    await as('authenticated', stranger);
    const foreign = await db.query("update public.saved_job_positions set dismissed_at=now() where url='https://jobs.example/a' returning id");
    expect(foreign.rows).toHaveLength(0);
    await as('authenticated', owner);
    const own = await db.query<{ dismissed: boolean }>("update public.saved_job_positions set dismissed_at=now() where url='https://jobs.example/a' returning dismissed_at is not null dismissed");
    expect(own.rows).toEqual([{ dismissed: true }]);
    const restored = await db.query<{ dismissed_at: string | null }>("update public.saved_job_positions set dismissed_at=null where url='https://jobs.example/a' returning dismissed_at");
    expect(restored.rows).toEqual([{ dismissed_at: null }]);
    await db.query('reset role');
  });
});
