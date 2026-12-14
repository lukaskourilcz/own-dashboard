import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createMigratedDatabase } from '../helpers/supabase-pglite';

/**
 * Cover letters and CV versions (20261213205804) in isolated PGlite, after every migration. Synthetic companies,
 * letters and document ids only.
 */
const owner = '11111111-1111-4111-8111-111111111111', stranger = '99999999-9999-4999-8999-999999999999';
const DOC = 'https://docs.google.com/document/d/preview-frontend-en-000000000/edit';
let db: PGlite;
const as = async (user: string) => {
  await db.query('reset role');
  await db.query('set role authenticated');
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user]);
};
const asAdmin = () => db.query('reset role');
const offer = async (user: string, url: string) => {
  await asAdmin();
  return (await db.query<{ id: string }>('insert into public.saved_job_positions(user_id,title,company,url) values($1,$2,$3,$4) returning id', [user, 'Frontend Engineer', 'Example Studio', url])).rows[0].id;
};
const letter = (fields: Record<string, unknown>) => {
  const columns = Object.keys(fields);
  return db.query<{ id: string }>(
    `insert into public.cover_letters(${columns.join(',')}) values(${columns.map((_, index) => `$${index + 1}`).join(',')}) returning id`,
    Object.values(fields),
  );
};

beforeAll(async () => {
  db = await createMigratedDatabase({ owner, instant: '2026-12-13T12:00:00.000Z' });
  await db.query('insert into auth.users(id) values($1)', [stranger]);
}, 120000);
afterAll(async () => { await db?.close(); });

describe('cover_letters', () => {
  it('stores a letter for the signed-in owner and hides it from anyone else', async () => {
    await as(owner);
    const { rows } = await letter({ title: 'Example Studio · Frontend Engineer', language: 'cs', body: 'Dobrý den,\n\nsynthetic letter.' });
    expect(rows).toHaveLength(1);
    await as(stranger);
    expect((await db.query('select id from public.cover_letters')).rows).toHaveLength(0);
    expect((await db.query("update public.cover_letters set title='Taken' returning id")).rows).toHaveLength(0);
    expect((await db.query('delete from public.cover_letters returning id')).rows).toHaveLength(0);
    await as(owner);
    expect((await db.query<{ title: string }>('select title from public.cover_letters')).rows.map((row) => row.title)).toEqual(['Example Studio · Frontend Engineer']);
  });

  it('refuses an empty letter, an empty title, an unknown language and more than 20 tags', async () => {
    await as(owner);
    await expect(letter({ title: 'T', language: 'en', body: '   ' })).rejects.toThrow();
    await expect(letter({ title: ' ', language: 'en', body: 'Text' })).rejects.toThrow();
    await expect(letter({ title: 'T', language: 'de', body: 'Text' })).rejects.toThrow();
    await expect(letter({ title: 'T', language: 'en', body: 'x'.repeat(20001) })).rejects.toThrow();
    await expect(letter({ title: 'T', language: 'en', body: 'Text', tags: Array.from({ length: 21 }, (_, index) => `t${index}`) })).rejects.toThrow();
  });

  it("refuses a link to another owner's saved offer, on insert and on update", async () => {
    const foreign = await offer(stranger, 'https://jobs.example/foreign');
    await as(owner);
    await expect(letter({ title: 'T', language: 'en', body: 'Text', saved_position_id: foreign })).rejects.toThrow();
    const { rows } = await letter({ title: 'Own', language: 'en', body: 'Text' });
    await expect(db.query('update public.cover_letters set saved_position_id=$1 where id=$2', [foreign, rows[0].id])).rejects.toThrow();
  });

  it('keeps the owner and the creation time on update and stamps updated_at', async () => {
    await as(owner);
    const { rows } = await letter({ title: 'Stamp', language: 'en', body: 'Text' });
    await asAdmin();
    await db.query("select set_config('marketing.test_time','2026-12-14T09:00:00.000Z',false)");
    await as(owner);
    const updated = await db.query<{ user_id: string; created_at: Date; updated_at: Date }>(
      'update public.cover_letters set user_id=$1, created_at=$2 where id=$3 returning user_id, created_at, updated_at',
      [owner, '2020-01-01T00:00:00Z', rows[0].id],
    );
    expect(updated.rows[0].user_id).toBe(owner);
    expect(new Date(updated.rows[0].created_at).toISOString()).toBe('2026-12-13T12:00:00.000Z');
    expect(new Date(updated.rows[0].updated_at).toISOString()).toBe('2026-12-14T09:00:00.000Z');
    await asAdmin();
    await db.query("select set_config('marketing.test_time','2026-12-13T12:00:00.000Z',false)");
  });

  it('keeps a letter, without its offer link, when the offer is marked as applied', async () => {
    const saved = await offer(owner, 'https://jobs.example/applied');
    await as(owner);
    const { rows } = await letter({ title: 'Linked', company: 'Example Studio', role: 'Frontend Engineer', language: 'en', body: 'Text', saved_position_id: saved });
    await db.query('select public.record_job_application($1,$1,$2)', [saved, JSON.stringify({ title: 'Frontend Engineer', company: 'Example Studio', url: 'https://jobs.example/applied', applied_on: '2026-12-13' })]);
    const after = await db.query<{ saved_position_id: string | null; company: string; body: string }>('select saved_position_id, company, body from public.cover_letters where id=$1', [rows[0].id]);
    expect(after.rows).toEqual([{ saved_position_id: null, company: 'Example Studio', body: 'Text' }]);
    expect((await db.query('select id from public.saved_job_positions where id=$1', [saved])).rows).toHaveLength(0);
  });

  it('is closed to anonymous visitors', async () => {
    await asAdmin();
    await db.query('set role anon');
    await expect(db.query('select id from public.cover_letters')).rejects.toThrow();
    await asAdmin();
  });
});

describe('cv_versions', () => {
  it('stores one version per role and language, the role folded for case and spaces', async () => {
    await as(owner);
    await db.query("insert into public.cv_versions(role,language,doc_url) values('frontend ','en',$1)", [DOC]);
    await db.query("insert into public.cv_versions(role,language,doc_url) values('frontend','cs',$1)", [DOC]);
    await expect(db.query("insert into public.cv_versions(role,language,doc_url) values('Frontend','en',$1)", [DOC])).rejects.toThrow();
    await as(stranger);
    // Another owner may use the same role name.
    await db.query("insert into public.cv_versions(role,language,doc_url) values('Frontend','en',$1)", [DOC]);
    expect((await db.query('select role from public.cv_versions')).rows).toEqual([{ role: 'Frontend' }]);
    await as(owner);
    expect((await db.query('select role from public.cv_versions order by language')).rows).toHaveLength(2);
  });

  it('accepts only a Google Docs document link', async () => {
    await as(owner);
    const insert = (role: string, url: string) => db.query("insert into public.cv_versions(role,language,doc_url) values($1,'en',$2)", [role, url]);
    await expect(insert('A', 'https://drive.google.com/file/d/preview-frontend-en-000000000/view')).rejects.toThrow();
    await expect(insert('B', 'http://docs.google.com/document/d/preview-frontend-en-000000000/edit')).rejects.toThrow();
    await expect(insert('C', 'https://docs.google.com/document/d/short/edit')).rejects.toThrow();
    await expect(insert('D', 'javascript:alert(1)')).rejects.toThrow();
    await expect(insert(' ', DOC)).rejects.toThrow();
    await insert('E', 'https://docs.google.com/document/d/preview-ai-native-en-0000000/edit');
  });

  it('holds CV content as an object with a numeric schema version, up to 200,000 bytes, with or without a link (20261214144505)', async () => {
    await as(owner);
    const content = JSON.stringify({ schemaVersion: 1, header: { name: 'Alex Example' }, sections: [] });
    const insert = (role: string, url: string | null, json: string | null) =>
      db.query<{ id: string }>("insert into public.cv_versions(role,language,doc_url,content) values($1,'en',$2,$3::jsonb) returning id", [role, url, json]);
    const { rows } = await insert('Content only', null, content);
    expect(rows).toHaveLength(1);
    await insert('Link and content', 'https://docs.google.com/document/d/preview-content-en-000000000/edit', content);
    for (const bad of ['[]', '"cv"', '{"header":{}}', '{"schemaVersion":"1"}', JSON.stringify({ schemaVersion: 1, text: 'x'.repeat(200001) })]) {
      await expect(insert(`Bad ${bad.slice(0, 12)}`, null, bad), bad.slice(0, 20)).rejects.toThrow();
    }
    // Neither a link nor content is no version; a link that is not a Google Docs document is still refused.
    await expect(insert('Nothing', null, null)).rejects.toThrow();
    await expect(insert('Drive', 'https://drive.google.com/file/d/preview-content-en-000000000/view', content)).rejects.toThrow();
    // The owner can edit his content; another owner can neither read nor change it.
    expect((await db.query("update public.cv_versions set content=jsonb_set(content,'{header,name}','\"Jordan Sample\"') where id=$1 returning id", [rows[0].id])).rows).toHaveLength(1);
    await as(stranger);
    expect((await db.query('select content from public.cv_versions where id=$1', [rows[0].id])).rows).toHaveLength(0);
    expect((await db.query("update public.cv_versions set content='{\"schemaVersion\":1}' where id=$1 returning id", [rows[0].id])).rows).toHaveLength(0);
    await as(owner);
    expect((await db.query<{ name: string }>("select content->'header'->>'name' as name from public.cv_versions where id=$1", [rows[0].id])).rows).toEqual([{ name: 'Jordan Sample' }]);
    await asAdmin();
  });

  it("does not let another owner change or remove a version", async () => {
    await as(stranger);
    expect((await db.query("update public.cv_versions set note='x' where role='frontend ' returning id")).rows).toHaveLength(0);
    expect((await db.query("delete from public.cv_versions where role='frontend' returning id")).rows).toHaveLength(0);
    await as(owner);
    expect((await db.query("select id from public.cv_versions where role in ('frontend ','frontend')")).rows).toHaveLength(2);
    await asAdmin();
  });
});
