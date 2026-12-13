-- Dev jobs (owner request, 13 December 2026): Career opens on the offers the owner has not applied for,
-- each with a logo and a score. The research agents write the score as "NN% match." at the start of the
-- notes; it moves into its own column. Dismissing an offer keeps the row, so an agent that saves the same
-- URL again (upsert on user_id, url) does not bring it back, and the owner can restore it.
alter table public.saved_job_positions
 add column match_score integer,
 add column company_website text,
 add column logo_url text,
 add column dismissed_at timestamptz;

alter table public.saved_job_positions
 add constraint saved_job_positions_match_score_range
  check (match_score is null or match_score between 0 and 100),
 add constraint saved_job_positions_company_website_http
  check (company_website is null or (char_length(company_website) <= 2000 and company_website ~ '^https?://[^/[:space:]]+')),
 add constraint saved_job_positions_logo_url_safe
  check (logo_url is null or (char_length(logo_url) <= 2000
   and logo_url ~ '^(https://|data:image/(svg\+xml|png|x-icon|vnd\.microsoft\.icon)[;,])'));

-- Fill the score from the notes once. Only rows without a score whose notes start with the exact
-- "NN% match." sentence and a number from 0 to 100; updated_at is left as the agents wrote it.
update public.saved_job_positions
set match_score = (substring(notes from '^([0-9]{1,3})% match\.'))::integer
where match_score is null
 and notes ~ '^[0-9]{1,3}% match\.'
 and (substring(notes from '^([0-9]{1,3})% match\.'))::integer between 0 and 100;
