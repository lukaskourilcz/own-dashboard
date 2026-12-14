import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * The private `cv-assets` bucket (20261214144505): the CV photo and header icons. The storage stand-ins and a broad
 * permissive policy of another feature show that the restrictive guards keep the bucket own-only. Synthetic ids only.
 */
const owner = "11111111-1111-4111-8111-111111111111";
const other = "22222222-2222-4222-8222-222222222222";
const file = (user: string, name: string) => `${user}/${name}`;
let db: PGlite;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`create schema auth; create schema storage;
    create role anon; create role authenticated; create role service_role bypassrls;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    create function storage.foldername(text) returns text[] language sql immutable as $$ select (string_to_array($1,'/'))[1:array_length(string_to_array($1,'/'),1)-1] $$;
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text references storage.buckets(id),name text,metadata jsonb default '{}',unique(bucket_id,name));
    alter table storage.objects enable row level security;
    grant usage on schema auth,storage to anon,authenticated,service_role;
    grant execute on function auth.uid(),storage.foldername(text) to anon,authenticated,service_role;
    grant all on storage.objects to anon,authenticated,service_role;
    create table public.cv_versions(id uuid primary key default gen_random_uuid(), role text not null, language text not null,
      doc_url text not null check (char_length(doc_url) <= 500 and doc_url ~ '^https://docs\\.google\\.com/document/d/[A-Za-z0-9_-]{20,}/'));
    create policy existing_feature_access on storage.objects for all to anon,authenticated using(true) with check(true);`);
  await db.exec(readFileSync("supabase/migrations/20261214144505_cv_versions_content.sql", "utf8"));
  await db.query("insert into storage.objects(bucket_id,name) values('cv-assets',$1),('cv-assets',$2)", [
    file(owner, "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.jpg"),
    file(other, "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb.png"),
  ]);
}, 30000);
afterAll(async () => { await db?.close(); });

async function asRole<T>(role: "anon" | "authenticated", user: string | null, action: () => Promise<T>): Promise<T> {
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user ?? ""]);
  await db.exec(`set role ${role}`);
  try { return await action(); } finally { await db.exec("reset role"); }
}

describe("cv-assets bucket (20261214144505)", () => {
  it("is private, JPEG and PNG only, and capped at 5 MiB", async () => {
    const bucket = await db.query("select public,file_size_limit::int,allowed_mime_types from storage.buckets where id='cv-assets'");
    expect(bucket.rows[0]).toEqual({ public: false, file_size_limit: 5242880, allowed_mime_types: ["image/jpeg", "image/png"] });
  });

  it("lets the owner read and add files only in his own folder", async () => {
    const own = await asRole("authenticated", owner, () => db.query<{ name: string }>("select name from storage.objects where bucket_id='cv-assets'"));
    expect(own.rows.map((row) => row.name)).toEqual([file(owner, "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.jpg")]);
    await asRole("authenticated", owner, () => db.query("insert into storage.objects(bucket_id,name) values('cv-assets',$1)", [file(owner, "cccccccc-cccc-4ccc-8ccc-cccccccccccc.jpg")]));
    await asRole("authenticated", owner, async () => {
      await expect(db.query("insert into storage.objects(bucket_id,name) values('cv-assets',$1)", [file(other, "dddddddd-dddd-4ddd-8ddd-dddddddddddd.jpg")])).rejects.toThrow("row-level security");
      // Another owner's file is neither visible nor removable, despite the other feature's broad policy.
      expect((await db.query("delete from storage.objects where name like $1 returning id", [`${other}/%`])).rows).toEqual([]);
    });
  });

  it("gives anon nothing", async () => {
    await asRole("anon", null, async () => {
      expect((await db.query("select name from storage.objects where bucket_id='cv-assets'")).rows).toEqual([]);
      await expect(db.query("insert into storage.objects(bucket_id,name) values('cv-assets',$1)", [file(owner, "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee.jpg")])).rejects.toThrow("row-level security");
    });
  });
});
