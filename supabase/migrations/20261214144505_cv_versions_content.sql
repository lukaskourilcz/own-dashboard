-- CV editor (owner request, 14 December 2026). A CV version now holds the CV itself as JSON in `content`
-- (CvContentV1, src/lib/cv-content.ts). It is edited in a dialog and turned into a PDF in the browser; no Google API
-- and no model is called. The Google Docs link becomes an optional reference. The photo and the two header icons live in
-- the private bucket `cv-assets` under `<owner>/<file>`. Only adds and relaxes: nothing is dropped or rewritten.
alter table public.cv_versions
 add column content jsonb
 constraint cv_versions_content_shape check (content is null or (
  jsonb_typeof(content) = 'object'
  -- coalesce: a missing key gives null, and a check that evaluates to null would pass.
  and coalesce(jsonb_typeof(content->'schemaVersion') = 'number', false)
  and octet_length(content::text) <= 200000));

-- The existing check on doc_url (a docs.google.com/document/d/<id>/ link of at most 500 characters) still applies
-- whenever a link is present; a null link passes it.
alter table public.cv_versions alter column doc_url drop not null;

-- A version is a Google Docs link not yet filled in, its own content, or both.
alter table public.cv_versions
 add constraint cv_versions_link_or_content check (doc_url is not null or content is not null);

-- The photo and icons of the CVs. The browser uploads them itself, only into its own folder.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('cv-assets','cv-assets',false,5242880,array['image/jpeg','image/png'])
on conflict(id) do update set name=excluded.name,public=false,
 file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;

create policy cv_assets_owner_read on storage.objects
for select to authenticated using (
 bucket_id='cv-assets' and (storage.foldername(name))[1]=(select auth.uid())::text
);
create policy cv_assets_owner_insert on storage.objects
for insert to authenticated with check (
 bucket_id='cv-assets' and (storage.foldername(name))[1]=(select auth.uid())::text
);
-- Restrictive policies combine with any broader permissive policy of another feature.
create policy cv_assets_owner_guard on storage.objects as restrictive
for all to authenticated using (
 bucket_id<>'cv-assets' or (storage.foldername(name))[1]=(select auth.uid())::text
) with check (
 bucket_id<>'cv-assets' or (storage.foldername(name))[1]=(select auth.uid())::text
);
create policy cv_assets_anon_guard on storage.objects as restrictive
for all to anon using (bucket_id<>'cv-assets') with check (bucket_id<>'cv-assets');
