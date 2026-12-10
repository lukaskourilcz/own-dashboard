-- devShark: rotate black, white and green across the Instagram posts that are planned but not yet prepared
-- (owner request, 10 December 2026). Every Instagram post up to 11 December went out white.
--
-- What it touches: `deck.cover` of the concepts in Instagram slots (16:00) from 12 December 2026 on, whose plan row
-- is still `planned` with no revision, so nothing rendered, approved or published changes. A post prepared before
-- this runs keeps its ground. Threads-only slots (19:00) keep theirs. The sequence is the one
-- `devsharkNextBackground` (src/lib/marketing/devshark-background.ts) gives after three white posts, and the plan
-- continues it for concepts placed later; tests/lib/devshark-backgrounds-script-database.test.ts pins both.
--
-- Idempotent: the position of a post counts every Instagram slot from 12 December, prepared or not, so a second
-- run finds each concept already on its ground and changes nothing. One statement, returns the rows it changed.
-- Run it after the release that lets a deck be green is live; the older code refuses `cover: green`.
with instagram as (
  select p.draft_id, p.date, p.status, p.instagram_revision_id, p.threads_revision_id, p.story_revision_id,
         (row_number() over (partition by p.user_id, p.project_id order by p.date))::int - 1 as position
  from public.marketing_devshark_plan p
  where p.instagram and p.date >= date '2026-12-12'
), ground as (
  select i.draft_id, i.date,
         (array['dark','green','dark','light','dark','light','green','light','green'])[i.position % 9 + 1] as cover
  from instagram i
  where i.status = 'planned' and i.instagram_revision_id is null and i.threads_revision_id is null and i.story_revision_id is null
)
update public.marketing_devshark_drafts d
set deck = jsonb_set(d.deck, '{cover}', to_jsonb(g.cover)), updated_at = clock_timestamp()
from ground g
where d.id = g.draft_id and d.status = 'planned' and d.deck->>'cover' is distinct from g.cover
returning g.date, d.title, g.cover;
