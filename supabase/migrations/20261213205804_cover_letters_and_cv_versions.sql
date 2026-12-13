-- Cover letters and CV (owner request, 13 December 2026). The owner keeps the letters he wrote and composes
-- new ones from their paragraphs in the browser; no model is called. CV versions are links to his own copies
-- in Google Docs, one per role and language; the dashboard calls no Google API.
create table public.cover_letters (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 title text not null check (char_length(btrim(title)) between 1 and 200),
 company text not null default '' check (char_length(company) <= 200),
 role text not null default '' check (char_length(role) <= 200),
 language text not null check (language in ('en', 'cs')),
 body text not null check (char_length(btrim(body)) between 1 and 20000),
 -- A letter written for a saved offer. Sending the offer deletes the saved row; the letter stays and keeps
 -- its company, role and sent_on.
 saved_position_id uuid references public.saved_job_positions(id) on delete set null,
 sent_on date,
 tags text[] not null default '{}' check (cardinality(tags) <= 20),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index cover_letters_owner_updated on public.cover_letters (user_id, updated_at desc);
create index cover_letters_saved_position on public.cover_letters (saved_position_id) where saved_position_id is not null;

create function public.cover_letters_touch() returns trigger language plpgsql set search_path = '' as $$
begin
 if tg_op = 'UPDATE' then
  new.user_id := old.user_id;
  new.created_at := old.created_at;
 end if;
 new.updated_at := now();
 return new;
end;
$$;
revoke all on function public.cover_letters_touch() from public, anon, authenticated;
create trigger cover_letters_touch before insert or update on public.cover_letters
for each row execute function public.cover_letters_touch();

alter table public.cover_letters enable row level security;
revoke all on public.cover_letters from public, anon, authenticated;
grant select, insert, update, delete on public.cover_letters to authenticated;
grant all on public.cover_letters to service_role;
create policy cover_letters_select_own on public.cover_letters for select to authenticated
 using ((select auth.uid()) = user_id);
-- A foreign key alone would accept another owner's saved offer, so the offer must be the owner's too.
create policy cover_letters_insert_own on public.cover_letters for insert to authenticated
 with check ((select auth.uid()) = user_id and (saved_position_id is null or exists (
  select 1 from public.saved_job_positions s where s.id = saved_position_id and s.user_id = (select auth.uid()))));
create policy cover_letters_update_own on public.cover_letters for update to authenticated
 using ((select auth.uid()) = user_id)
 with check ((select auth.uid()) = user_id and (saved_position_id is null or exists (
  select 1 from public.saved_job_positions s where s.id = saved_position_id and s.user_id = (select auth.uid()))));
create policy cover_letters_delete_own on public.cover_letters for delete to authenticated
 using ((select auth.uid()) = user_id);

create table public.cv_versions (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 role text not null check (char_length(btrim(role)) between 1 and 80),
 language text not null check (language in ('en', 'cs')),
 doc_url text not null check (char_length(doc_url) <= 500
  and doc_url ~ '^https://docs\.google\.com/document/d/[A-Za-z0-9_-]{20,}/'),
 note text not null default '' check (char_length(note) <= 500),
 sort_order integer not null default 0,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
-- One version per role and language; "Frontend" and "frontend " are the same role.
create unique index cv_versions_owner_role_language on public.cv_versions (user_id, lower(btrim(role)), language);

create function public.cv_versions_touch() returns trigger language plpgsql set search_path = '' as $$
begin
 if tg_op = 'UPDATE' then
  new.user_id := old.user_id;
  new.created_at := old.created_at;
 end if;
 new.updated_at := now();
 return new;
end;
$$;
revoke all on function public.cv_versions_touch() from public, anon, authenticated;
create trigger cv_versions_touch before insert or update on public.cv_versions
for each row execute function public.cv_versions_touch();

alter table public.cv_versions enable row level security;
revoke all on public.cv_versions from public, anon, authenticated;
grant select, insert, update, delete on public.cv_versions to authenticated;
grant all on public.cv_versions to service_role;
create policy cv_versions_select_own on public.cv_versions for select to authenticated
 using ((select auth.uid()) = user_id);
create policy cv_versions_insert_own on public.cv_versions for insert to authenticated
 with check ((select auth.uid()) = user_id);
create policy cv_versions_update_own on public.cv_versions for update to authenticated
 using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy cv_versions_delete_own on public.cv_versions for delete to authenticated
 using ((select auth.uid()) = user_id);
