import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { applyMigration, createMigratedDatabase } from '../helpers/supabase-pglite';

/**
 * Career tracks (20261214190920) in isolated PGlite: offers and letters saved before the file keep working, then
 * the track columns, their checks and the one universal letter per track and language. Synthetic rows only.
 */
const FILE = '20261214190920_career_tracks.sql';
const owner = '11111111-1111-4111-8111-111111111111', stranger = '99999999-9999-4999-8999-999999999999';
let db: PGlite;
const as = async (user: string) => {
  await db.query('reset role');
  await db.query('set role authenticated');
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user]);
};
const asAdmin = () => db.query('reset role');
const universal = (track: string | null, language: string, title = `Universal ${track} ${language}`) => db.query<{ id: string }>(
  "insert into public.cover_letters(title,company,language,body,universal_track) values($1,'',$2,'Hello {company} team,',$3) returning id",
  [title, language, track]);

beforeAll(async () => {
  db = await createMigratedDatabase({ owner, instant: '2026-12-14T12:00:00.000Z', before: FILE });
  await db.query('insert into auth.users(id) values($1)', [stranger]);
  await db.query("insert into public.saved_job_positions(user_id,title,company,url) values($1,'Frontend Engineer','Example Studio','https://jobs.example/before')", [owner]);
  await db.query("insert into public.cover_letters(user_id,title,company,language,body,sent_on) values($1,'Example Studio · Frontend Engineer','Example Studio','en','Dear team,','2026-12-01')", [owner]);
  await applyMigration(db, FILE);
}, 120000);
afterAll(async () => { await db?.close(); });

describe('saved_job_positions.track', () => {
  it('leaves earlier offers without a track and accepts only fullstack, frontend or ai', async () => {
    await asAdmin();
    expect((await db.query("select track from public.saved_job_positions where url='https://jobs.example/before'")).rows).toEqual([{ track: null }]);
    const insert = (url: string, track: string | null) => db.query(
      "insert into public.saved_job_positions(user_id,title,url,track) values($1,'Role',$2,$3)", [owner, url, track]);
    for (const track of ['fullstack', 'frontend', 'ai', null]) await insert(`https://jobs.example/${track}`, track);
    for (const track of ['backend', 'AI', '', 'Fullstack']) await expect(insert(`https://jobs.example/bad-${track}`, track), track).rejects.toThrow();
  });

  it('lets the owner move his own offer and nobody else', async () => {
    await as(owner);
    expect((await db.query("update public.saved_job_positions set track='ai' where url='https://jobs.example/before' returning track")).rows).toEqual([{ track: 'ai' }]);
    await as(stranger);
    expect((await db.query("update public.saved_job_positions set track='frontend' where url='https://jobs.example/before' returning id")).rows).toHaveLength(0);
    await asAdmin();
  });
});

describe('cover_letters.universal_track', () => {
  it('keeps the letters saved before as ordinary letters', async () => {
    await asAdmin();
    expect((await db.query("select universal_track, sent_on::text from public.cover_letters where company='Example Studio'")).rows)
      .toEqual([{ universal_track: null, sent_on: '2026-12-01' }]);
  });

  it('holds one universal letter per owner, track and language', async () => {
    await as(owner);
    for (const track of ['fullstack', 'frontend', 'ai']) for (const language of ['en', 'cs']) await universal(track, language);
    await expect(universal('ai', 'en', 'A second AI letter')).rejects.toThrow();
    await expect(universal('backend', 'en')).rejects.toThrow();
    // Ordinary letters are not limited.
    await universal(null, 'en', 'Ordinary one');
    await universal(null, 'en', 'Ordinary two');
    expect((await db.query('select id from public.cover_letters where universal_track is not null')).rows).toHaveLength(6);
    // Another owner has his own six.
    await as(stranger);
    await universal('ai', 'en');
    expect((await db.query('select universal_track from public.cover_letters')).rows).toEqual([{ universal_track: 'ai' }]);
    await asAdmin();
  });

  it('refuses moving a letter onto a track and language that already has one', async () => {
    await as(owner);
    await expect(db.query("update public.cover_letters set universal_track='ai' where title='Ordinary one'")).rejects.toThrow();
    expect((await db.query("update public.cover_letters set universal_track=null where title='Universal ai en' returning id")).rows).toHaveLength(1);
    await universal('ai', 'en', 'New AI letter');
    await asAdmin();
  });
});
