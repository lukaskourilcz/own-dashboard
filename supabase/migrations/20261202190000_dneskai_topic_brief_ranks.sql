-- A collection run may hold more than twelve topic briefs (2 December 2026).
--
-- Topic briefs take ranks from 5 up, and the check stopped at 16. The thirteenth approved topic whose report sat in
-- one run made the topic bridge throw on every tick from 19 November, and no post was generated for two weeks.
-- Ranks 1 to 4 stay the night's own selection; a higher rank still needs a topic.
alter table public.marketing_dneskai_briefs drop constraint if exists marketing_dneskai_briefs_rank_range;
alter table public.marketing_dneskai_briefs add constraint marketing_dneskai_briefs_rank_range
  check (rank >= 1 and rank <= 2004 and (rank <= 4 or topic_id is not null));
