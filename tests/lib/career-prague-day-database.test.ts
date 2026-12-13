import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createMigratedDatabase } from '../helpers/supabase-pglite';

/**
 * Career applications on the Prague day (20261213235224) in isolated PGlite, every migration applied. The database
 * clock stands at 00:30 on 2 January 2030 in Prague, still 1 January in UTC: today is the Prague day. Synthetic
 * company and role only.
 */
const owner = '11111111-1111-4111-8111-111111111111';
const AFTER_MIDNIGHT = '2030-01-01T23:30:00.000Z';
let db: PGlite;

const record = (requestId: string, day: string) => db.query<{ id: string; applied_on: string }>(
  "select id, applied_on::text from public.record_job_application($1, null, $2)",
  [requestId, JSON.stringify({ title: 'Frontend Engineer', company: 'Example Studio', applied_on: day })]);
const progress = (id: string, day: string) => db.query(
  "select * from public.update_job_application_progress($1, 'interviewing', $2::date, 'positive', null, '')", [id, day]);

beforeAll(async () => {
  db = await createMigratedDatabase({ owner, instant: AFTER_MIDNIGHT });
  await db.query('set role authenticated');
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [owner]);
}, 120000);
afterAll(async () => { await db?.close(); });

describe('job applications on the Prague day', () => {
  it('records an application sent today in Prague between midnight and 1 a.m., and refuses tomorrow', async () => {
    const { rows } = await record('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2030-01-02');
    expect(rows[0].applied_on).toBe('2030-01-02');
    await expect(record('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '2030-01-03')).rejects.toThrow('Invalid application date');
  });

  it('takes a first answer dated today in Prague, and refuses tomorrow', async () => {
    const { rows } = await record('cccccccc-cccc-4ccc-8ccc-cccccccccccc', '2030-01-01');
    await expect(progress(rows[0].id, '2030-01-02')).resolves.toBeTruthy();
    await expect(progress(rows[0].id, '2030-01-03')).rejects.toThrow('Response cannot be in the future');
  });

  it('keeps both functions security invoker with an empty search path, for signed-in users only', async () => {
    await db.query('reset role');
    const { rows } = await db.query<{ name: string; definer: boolean; config: string[]; anon: boolean; authenticated: boolean }>(`
      select p.proname as name, p.prosecdef as definer, p.proconfig as config,
        has_function_privilege('anon', p.oid, 'execute') as anon,
        has_function_privilege('authenticated', p.oid, 'execute') as authenticated
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname in ('record_job_application', 'update_job_application_progress')
      order by p.proname`);
    expect(rows).toEqual([
      { name: 'record_job_application', definer: false, config: ['search_path=""'], anon: false, authenticated: true },
      { name: 'update_job_application_progress', definer: false, config: ['search_path=""'], anon: false, authenticated: true },
    ]);
  });
});
