-- A 25-minute publish window, and a story only after its post (2 December 2026).
--
-- One publication goes out per five-minute tick. With an Instagram post, its Threads twin and one container retry due
-- at the same slot, the last of them could fall outside the 15-minute window and fail with publish-window-expired.
-- The three functions that hold the window are rewritten in place with 25 minutes; nothing else in them changes.
-- marketing_sources_valid keeps its own 15 minutes: that is how fresh a source check must be, not the publish window.
--
-- A DNESKAi story is made from the cover of its slot's Instagram post and goes out ten minutes after it. It was
-- claimed on its own, so on 9 November a story was published for a post that never went out. It is now claimed only
-- once that post is published; a story whose post failed runs out of its window and expires.
do $$
declare
  target regprocedure;
  definition text;
begin
  foreach target in array array[
    'public.marketing_claim_due(uuid,integer,text,uuid)'::regprocedure,
    'public.marketing_checkpoint_publication(uuid,uuid,text,text,text,text)'::regprocedure,
    'public.marketing_requeue_publication(uuid)'::regprocedure
  ] loop
    definition := replace(pg_get_functiondef(target), '15 minutes', '25 minutes');
    if target = 'public.marketing_claim_due(uuid,integer,text,uuid)'::regprocedure and position('story_revision_id' in definition) = 0 then
      definition := replace(definition,
        'and not public.marketing_publication_switched_off(p_owner,r.id)',
        'and not public.marketing_publication_switched_off(p_owner,r.id)' || chr(10) ||
        '   and not exists(select 1 from public.marketing_dneskai_plan pl join public.marketing_publications pp on pp.revision_id=pl.head_revision_id and pp.platform=''instagram''' || chr(10) ||
        '     where pl.user_id=p_owner and pl.story_revision_id=r.id and pp.status<>''published'')');
    end if;
    execute definition;
  end loop;
end $$;
