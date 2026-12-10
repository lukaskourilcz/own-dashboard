-- Ticks for the 21-day growth plans (owner request, 10 December 2026). The plans and their daily tasks are data in
-- code (`src/lib/growth-plans.ts`); this table stores only which task the owner ticked off. A row exists while the
-- task is done; unticking deletes it.

create table public.growth_plan_checks (
 user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 task_id text not null check (char_length(task_id) between 1 and 120),
 done_at timestamptz not null default now(),
 primary key (user_id, task_id)
);

alter table public.growth_plan_checks enable row level security;
revoke all on public.growth_plan_checks from public,anon,authenticated;
grant select,insert,delete on public.growth_plan_checks to authenticated;
grant all on public.growth_plan_checks to service_role;
create policy "growth_plan_checks select own" on public.growth_plan_checks for select to authenticated using ((select auth.uid())=user_id);
create policy "growth_plan_checks insert own" on public.growth_plan_checks for insert to authenticated with check ((select auth.uid())=user_id);
create policy "growth_plan_checks delete own" on public.growth_plan_checks for delete to authenticated using ((select auth.uid())=user_id);
