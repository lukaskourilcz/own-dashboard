# Career applications

Updated 14 December 2026. Dev jobs records the applications the owner sends and follows them until an answer. The company directory, the atomic sent transition, the Update dialog and the response metrics are described here. Dev jobs itself is in [Dev jobs](career-workspace.md), letters and CVs in [Cover letters and CV](career-letters-and-cv.md). Both languages are supported.

## Mark as applied

The owner applies through the employer's own site, then presses **Mark as applied / Označit jako odeslanou** on the offer. This records an action he has already taken; nothing contacts an employer. The dialog asks for:

- **Sent on**: today by default, never in the future. Today is the Prague day (`pragueToday` in `src/lib/jobs/offers.ts`), the same day `record_job_application` checks since `20261213235224_job_applications_prague_day.sql`, so an application sent just after midnight is dated that day.
- **Letter you sent**: his letters from Cover letters come first, the ones linked to this offer before the ones for the same company, newest first, at most 20 (`fetchLettersForOffer` in `src/lib/cover-letters.ts`). The same company ignores case, accents, legal forms (s.r.o., a.s., k.s., s.p., S.A.) and a trailing web domain ("Seznam.cz" is Seznam, "Kiwi.com" is Kiwi; `foldName` in `src/lib/jobs/research.ts`), so the dialog reads the ids and company names of up to 500 letters, matches them in the browser and then reads only the matching letters. Then come the Google Drive link, the letter stored with the offer when there is one, and No letter. A letter linked to this offer is chosen by default, else the Drive link. A letter for the same company may be for another role, so the owner picks it himself. Typing a Drive link chooses it.
- **Note (optional)**: it starts from the offer's score and notes, because the save removes the saved offer. Notes that already start with "NN% match." stay as they are; otherwise a score kept only in `match_score` goes in front of them as "NN% match." (`applicationNoteFromOffer` in `src/lib/jobs/offers.ts`).

Saving calls `record_job_application`, which records the application, adds its first history row and removes the saved offer in one transaction. A library letter goes with the application as its text (`cover_letter`), with `{company}`, `{firma}`, `{role}` and `{pozice}` filled from the offer. When the offer has no company and the chosen letter still holds `{company}` or `{firma}`, the dialog names the placeholders left and shows a **Company** field; Save waits until the company is typed or another letter is picked, and the typed company goes with the application too. A Drive letter goes as its link (`cover_letter_url`); with neither key the function keeps the letter stored with the offer. After the function succeeds, a chosen library letter gets its `sent_on` date in a second write, only when it has none, so an earlier send date stays. When only that second write fails, the application stands and the owner is told the letter could not be marked as sent. Removing the saved offer clears the `saved_position_id` of its letters, because the foreign key is `on delete set null`.

Focus then moves to the offer that took the place of the recorded one.

## Update

Every sent application has **Update / Upravit**, which opens one dialog:

- the stage: applied, interviewing, offer, rejected or withdrawn;
- the first substantive response and its date, at the latest today in Prague; an automated receipt does not count;
- the follow-up date;
- the contact at the company, name and e-mail;
- notes and the next step;
- the letter that was sent, to open in Google Drive or copy;
- the history: sent, stage changes, answer and follow-up updates;
- **Delete application**, after a confirmation.

Saving calls `update_job_application_progress` with the stage, response and follow-up together and adds history only when a value changed. The contact is a separate own-only update and is reported separately when it fails.

There is no stage board any more. A stage filter above Sent applications narrows the list, with the count of each stage. When a save moves an application out of the chosen stage, or Delete removes it, focus moves to the Sent applications heading; otherwise it returns to the Update button.

## Follow-ups outside Career

A follow-up date on an active application (applied or interviewing) now shows up
where work is planned, derived at read time from the records already loaded:

- **Work overview** lists the due applications with the date, linking to Dev jobs.

`dueFollowUps` in `src/lib/jobs/board.ts` is the one rule, shared with the count above Sent applications. Home shows no follow-ups; it shows the first five offers of Dev jobs.

Nothing writes to `notifications`. Email or push reminders would need a cron
entry and Resend credentials; this surfacing needs neither and cannot drift out
of sync with the record.

## Contacts

`contact_name` and `contact_email` are structured columns on `job_applications`,
matching the pair `client_opportunities` already has, and are edited in the
response dialog. They are validated, never verified, and the application never
sends mail to either. They arrive with
`20260916141348_job_application_contacts.sql`; until it is applied, PostgREST
omits both keys and the dialog says so rather than offering fields that cannot
save.

## Why this integration

[Teal's tracker](https://www.tealhq.com/tools/job-tracker) and [Huntr's tracker](https://huntr.co/product/job-tracker) connect saved jobs, documents and hiring stages. OwnDashboard already had saved positions, applications and events, so extending those records keeps one history and avoids synchronizing a second tracking system. This is an implementation decision informed by those workflows, not a claim that their internal architecture is the same.

Google Drive remains the document editor; Supabase stores the document URL and a text snapshot. Opening a link uses the user's existing Google session and [Drive permissions](https://support.google.com/drive/answer/2494822?hl=en), with no new OAuth scope or public sharing required. Editing a Google Doc does not automatically update the dashboard's text copy. When an exact copy of the sent text matters, keep it as a letter in Cover letters and pick it in Mark as applied. Deleting or moving a file into another account can make the link inaccessible.

A direct link is sufficient for this workflow and creates no extra background API traffic. Automatic document synchronization or mailbox response detection would require additional authorization, revision handling and reconciliation; neither is part of this implementation.

## Data and consistency

- `career_companies` stores the owner, company name, URL, category, country, research notes and last check date. The directory loads only when the Companies tab under Find offers is open, with a user-scoped React Query key and a 1,000-row bound. The public Czech careers directory is available in production and merges with owner links.
- `saved_job_positions` adds `cover_letter_url` and `readiness`. Existing saved positions keep their identities and drafts. Readiness is a review flag shown as **Needs a check**, not a second application status. `20261213184229_saved_job_positions_offer_fields.sql` adds the chance (`match_score`), the company website and logo, and `dismissed_at`.
- `job_applications` adds the letter URL, idempotent request ID, first-response date and response kind. Existing status and follow-up columns remain authoritative. A later migration adds the contact pair; the progress RPC does not take it, so the contact is a separate own-only update guarded by the same RLS policies and reported separately when it fails.
- `record_job_application` records the application, adds its initial event and consumes the saved position in one transaction. An owner/request unique key and transaction lock make retries return the original record. A manually saved position retains a null listing foreign key instead of incorrectly using its saved-row UUID.
- `update_job_application_progress` updates the stage, response and follow-up together, adding history only when values change. Response dates cannot precede sending or lie in the future through the RPC.
- Both functions take today as the Prague day, `(now() at time zone 'Europe/Prague')::date`, since `20261213235224_job_applications_prague_day.sql`; before it they used the UTC day and refused today from midnight to 1 a.m. (2 a.m. in summer). That migration must be applied before the app that offers the Prague day.

The functions use `SECURITY INVOKER`, an empty search path and explicit owner checks, following [Supabase's function guidance](https://supabase.com/docs/guides/database/functions). Directory access has explicit authenticated grants and [own-only RLS policies](https://supabase.com/docs/guides/database/postgres/row-level-security). [PostgreSQL transaction and row locks](https://www.postgresql.org/docs/current/explicit-locking.html) keep the sent transition atomic. Anonymous callers cannot read the directory or execute these functions.

Career and professional exports include the directory, `cover_letters` and `cv_versions`; the saved offer and application exports include the added fields. Private company imports, real letters and owner identifiers are data, and are not committed as public preview fixtures.

## Metric definitions

| Metric | Definition |
| --- | --- |
| Sent | Number of recorded applications in the selected cohort |
| Last 7 / 30 days | Sent dates within those rolling windows; future dates excluded |
| Active | Applied or interviewing |
| Responses | Applications with an explicitly recorded response kind and valid date |
| Response rate | Responses divided by sent applications in the selected cohort; blank for zero applications |
| Median days to response | Median calendar-day difference from sending to first response, among replies only |
| Follow-ups due | Active applications (applied or interviewing) whose next follow-up timestamp has arrived. A malformed timestamp is skipped, not guessed at. |

A recent cohort has had less time to receive replies, so its response rate should not be compared directly with a mature cohort. The median describes received replies, not the expected response time of silent companies. Rejections can be recorded as negative replies; a status change alone does not imply a reply.

## Validation and deployment

Migration: `20260911080040_career_directory_and_application_pipeline.sql`. The migration was applied to the connected OwnDashboard project before application rollout. A transaction-rollback test verified the sent transition, null listing foreign key, repeat-call idempotency, preserved letter snapshot, progress history, invalid response dates, cross-user isolation and anonymous permission denial. No test application was retained.

The security advisor reported no new Career finding. It also reported existing unrelated `purge_old_cron_runs` execute grants and disabled leaked-password protection; those settings were not changed by this feature. `20260925210000_restrict_purge_old_cron_runs.sql` later revoked the grants. See [function-grant remediation](https://supabase.com/docs/guides/database/database-linter?lint=0028_anon_security_definer_function_executable) and [password protection](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection).

The Vercel project is already linked to this repository. [Vercel's GitHub integration](https://vercel.com/docs/git/vercel-for-github) builds branch previews and deploys the production branch. The additive database migration is compatible with the previous frontend, allowing the code to be reviewed before switching the interface.

Local verification passed lint, TypeScript and the production build, plus 276 unit tests. The full E2E run passed 45 checks and skipped 33 project duplicates; its two remaining stale/external-dependency test failures were corrected and both passed the targeted rerun, leaving all 47 executed checks covered. Details and visual limitations are recorded in `docs/design/visual-qa.md`.
