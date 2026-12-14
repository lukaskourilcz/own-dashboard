-- Career tracks (owner request, 14 December 2026): Dev jobs shows Fullstack, Frontend or AI offers, and Cover
-- letters keeps one universal letter per track and language. Both columns are optional. An offer without a track
-- is sorted by its title in the app; an agent or the owner may set it. A letter with a track is a universal letter;
-- the app saves it with an empty company and no sent date, and it never counts as sent.
alter table public.saved_job_positions
 add column track text,
 add constraint saved_job_positions_track_known
  check (track is null or track in ('fullstack', 'frontend', 'ai'));

alter table public.cover_letters
 add column universal_track text,
 add constraint cover_letters_universal_track_known
  check (universal_track is null or universal_track in ('fullstack', 'frontend', 'ai'));

-- One universal letter per owner, track and language. Ordinary letters (no track) are not limited.
create unique index cover_letters_universal_track_language
 on public.cover_letters (user_id, universal_track, language)
 where universal_track is not null;
