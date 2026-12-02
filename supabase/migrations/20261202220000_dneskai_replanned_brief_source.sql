-- A replanned topic's brief may replace its stored source (2 December 2026).
--
-- A brief's source is keyed by its event and carries the member hash as its revision. When a topic loses its slot and
-- is planned again, the same reports give the same revision, but the brief's content differs (another day, another
-- time, sometimes more pictures). marketing_ingest_source refused that as "revision hash conflict", so every
-- replanned topic stopped at brief-source-save-failed. For sources of kind brief the newer packet now replaces the
-- stored one, in the history too; every other kind keeps the conflict check. Revisions written from the older content
-- are superseded by the loop that follows, as before.
do $$
declare
  definition text := pg_get_functiondef('public.marketing_ingest_source(uuid,jsonb)'::regprocedure);
begin
  if position('p_packet->>''kind''<>''brief''' in definition) = 0 then
    definition := replace(definition,
      'and s.content_hash<>p_packet->>''contentHash'' then raise exception',
      'and s.content_hash<>p_packet->>''contentHash'' and p_packet->>''kind''<>''brief'' then raise exception');
    definition := replace(definition,
      'on conflict(source_id,source_revision) do nothing;',
      'on conflict(source_id,source_revision) do update set packet=excluded.packet where excluded.packet->>''kind''=''brief'';');
    execute definition;
  end if;
end $$;
