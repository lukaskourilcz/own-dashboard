-- Design studio: text carousels for Instagram and Threads (owner request, 13 December 2026).
-- One row per carousel. `deck` holds the slides as JSON (schema in src/lib/text-carousels/model.ts); slides are
-- drawn in the browser, so nothing is rendered or published by the server. Uploaded photos live in the private
-- bucket `design-studio-photos` under `<owner>/<carousel>/<file>`; Pexels photos are only referenced by URL.
create table public.design_carousels (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 title text not null default '' check (char_length(title) <= 200),
 deck jsonb not null check (jsonb_typeof(deck) = 'object' and octet_length(deck::text) <= 200000),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index design_carousels_owner_updated on public.design_carousels (user_id, updated_at desc);

create function public.design_carousels_touch() returns trigger language plpgsql set search_path = '' as $$
begin
 if tg_op = 'UPDATE' then
  new.user_id := old.user_id;
  new.created_at := old.created_at;
 end if;
 new.updated_at := now();
 return new;
end;
$$;
revoke all on function public.design_carousels_touch() from public, anon, authenticated;
create trigger design_carousels_touch before insert or update on public.design_carousels
for each row execute function public.design_carousels_touch();

alter table public.design_carousels enable row level security;
revoke all on public.design_carousels from public, anon, authenticated;
grant select, insert, update, delete on public.design_carousels to authenticated;
grant all on public.design_carousels to service_role;
create policy design_carousels_select_own on public.design_carousels for select to authenticated
 using ((select auth.uid()) = user_id);
create policy design_carousels_insert_own on public.design_carousels for insert to authenticated
 with check ((select auth.uid()) = user_id);
create policy design_carousels_update_own on public.design_carousels for update to authenticated
 using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy design_carousels_delete_own on public.design_carousels for delete to authenticated
 using ((select auth.uid()) = user_id);

-- Photos the owner uploads in the studio. The browser writes them itself, only into its own folder.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('design-studio-photos','design-studio-photos',false,10485760,array['image/jpeg','image/png','image/webp'])
on conflict(id) do update set name=excluded.name,public=false,
 file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;

create policy design_studio_photos_owner_read on storage.objects
for select to authenticated using (
 bucket_id='design-studio-photos' and (storage.foldername(name))[1]=(select auth.uid())::text
);
create policy design_studio_photos_owner_insert on storage.objects
for insert to authenticated with check (
 bucket_id='design-studio-photos' and (storage.foldername(name))[1]=(select auth.uid())::text
);
create policy design_studio_photos_owner_delete on storage.objects
for delete to authenticated using (
 bucket_id='design-studio-photos' and (storage.foldername(name))[1]=(select auth.uid())::text
);
-- Restrictive policies combine with any broader permissive policy of another feature.
create policy design_studio_photos_owner_guard on storage.objects as restrictive
for all to authenticated using (
 bucket_id<>'design-studio-photos' or (storage.foldername(name))[1]=(select auth.uid())::text
) with check (
 bucket_id<>'design-studio-photos' or (storage.foldername(name))[1]=(select auth.uid())::text
);
create policy design_studio_photos_anon_guard on storage.objects as restrictive
for all to anon using (bucket_id<>'design-studio-photos') with check (bucket_id<>'design-studio-photos');
