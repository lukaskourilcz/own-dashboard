# OwnDashboard

OwnDashboard is a bilingual, self-hosted personal operating system for running professional work. It connects projects, client acquisition, clients, career, invoices, costs, planning, and reusable knowledge in one authenticated, own-data-only workspace.

It is deliberately a personal application—not a SaaS, team workspace, CRM, or accounting suite. OwnDashboard remains the temporary product name until a replacement is explicitly approved; all application branding is centralized in `src/lib/brand.ts`.

Start with the [system map](./docs/SYSTEM-MAP.md): what the app does today, how it connects to Supabase, Vercel, Quorum, Meta, Anthropic and the rest, and where each part lives.

## Product areas

- **Home** — an attention-focused daily surface with a priority-first randomized seven-task focus, a 49-day completion garden and task waiting age. Inbox (capture, notifications, routing into records) and References are hidden from navigation and still open at `/inbox` and `/references`.
- **Work** — portfolio overview, explainable project health, guided weekly planning (last week's calendar time by client, own-project and admin channel, finished focus tasks, carry-forward, next week's objectives, a summary), a read-only Marketing card with the next seven days across the marketing calendars, project workspaces, client opportunities, organizations/clients with ARES fill and VIES VAT checks, Career, and the canonical invoice workflow.
- **Projects** — a sortable portfolio table with the owner's own products first and freelance client work behind a "Freelance" divider, plus a workspace per project with overview, the library links the project uses, tasks, activity, client communication history, GitHub repository documents, development/production links, crons with heartbeat freshness, finance with shared-subscription allocations, competition, knowledge, scaling and monetization. The daily projects come from a code-level registry, so they exist without GitHub, and the boardlessAI ventures Design Lab and GoVIRAL are listed under their parent. Projects match GitHub repositories by id, so a repository rename updates the project instead of duplicating it; renamed projects keep their earlier slugs as redirects.
- **Strategy** — a project tab for devShark and DNESKAi: live-content audit, separate faceless growth plans, 25 ideas per brand, review-queue handoffs, publishing-calendar links, experiments, scoped Apify research and manual native-Insights snapshots. See [growth strategy](docs/marketing-growth-strategy.md).
- **Competition** — per-project competitor research: most useful features, social-media content, pricing model, lessons, a relevance score and a review date that is marked as needing a refresh once it is 90 days old.
- **Opportunities** — **Contacts**: tradespeople the owner offers a website with a booking form to, per trade (first trade: Hodinový manžel), with search, region, outreach-status and website filters, sorting by website quality and 50-row pages; **Emails**: one editable template per trade with variables and a live preview. A row opens the filled-in e-mail in the owner's mail client or copies it; the dashboard sends nothing. `npm run import:leads` fills the contacts ([import](docs/lead-contacts.md)).
- **Clients** — organizations with their projects, invoices, tasks, notes and dates.
- **Career**: three sections for a Prague and Czech-remote frontend, fullstack and AI integration search. **Dev jobs** lists the offers not applied for yet, best chance first, then the sent applications with Update and follow-ups; More holds adding an offer from a link, dismissed offers and Find offers (a ranked research grid, the job boards and 132 official Czech careers pages). **Cover letters** keeps the owner's letters and composes new ones from their paragraphs without a model. **CV** keeps his CVs, English and Czech per role, edits them with a live preview and downloads them as PDFs made in the browser. See [Dev jobs](docs/career-workspace.md) and [Cover letters and CV](docs/career-letters-and-cv.md).
- **Money and invoices** — a development-finance overview (recurring tooling and hosting spend split between own projects, client projects and unallocated overhead, per-project and per-vendor breakdowns, a committed-versus-paid timeline, and how much rests on amounts not yet checked against an invoice), accounts, CSV import and bank sync behind one provider interface (GoCardless, Fio, Enable Banking), staged transaction rules that file a payment by description, account, amount, date or direction and can be applied retroactively, deterministic pairing of incoming payments with issued invoices by variable symbol and amount, subscriptions grouped by operational purpose and importance with lifecycle dates, renewal countdowns and project allocations, project costs, static FX summaries, Czech VAT-aware invoices, QR Platba, print output, and deterministic PDF text extraction with a review form.
- **Planning** — GLOBAL priority-6 tasks, active-project/client-linked tasks, Google Calendar agenda and event creation, professional goals, and project/organization-linked deadlines, launches, renewals, interviews, and milestones.
- **Library** — BlockNote notes with full-context copy and automatic stale-empty cleanup; prompts grouped by the kind of job (design, audit, competition, UX and UI, analysis, documentation, new project, SEO, marketing) with the links an agent should open and a copy preview that fills in a project and its links; Tools, which lists by itself what the active projects' repositories use (their `about-project.md`, or `package.json` as a fallback) next to the library links added by hand with what each does, its status, cost and how it helps each project; masonry-grouped enriched links showing which projects use them; and IG TIPS, the tips saved from Instagram Reels and research, grouped by topic, each card saying in plain sentences what the tip is and how to use it and which marketing plans apply it, read live from the devShark and DNESKAi calendars. Project Knowledge renders the linked repository's `about-project.md` as formatted Markdown.
- **Settings** — database-synchronized appearance, navigation, task density, active GitHub projects with an Own/Freelance choice for each active one, integrations, notification controls, own-only exports, legacy archive download, and account controls.

Pulse, habits/streaks, books/reading, and couples mode are retired. The cleanup migration archives their rows before removal, restores strict own-only policies, and keeps the archive downloadable from Settings → Data & export.

## AI and safety boundaries

Outside the owner-authorized marketing workflow (DNESKAi generation with Claude, story classification with Jev, and topic titling and FACT or HYPE verdicts with Claude Haiku behind their switches; see the [system map](./docs/SYSTEM-MAP.md)), OwnDashboard makes no model calls. Link enrichment reads the submitted URL through Jina Reader and fills the form for review; the prompt library only composes text for the owner to copy. Owner records are never sent to an external model. See [AI and privacy](./docs/ai-and-privacy.md). Invoices are marked paid by the deterministic payment matcher in `src/lib/payment-matching.ts`, which compares a variable symbol and an amount, or by hand.

## Architecture and stack

| Layer | Implementation |
| --- | --- |
| Web | Modified Next.js `16.2.6` App Router, React `19.2`, strict TypeScript 5, Tailwind CSS 4, Motion |
| Data/auth | Supabase Postgres and Auth via `@supabase/ssr`/`supabase-js`; explicit Data API grants and own-only RLS |
| Client data | TanStack React Query 5 with centralized keys, route-scoped server seeds, lazy destination fetches, bounded stale times, invalidation, cancellation, and optimistic updates where reversible |
| UI | Radix primitives, Lucide, Recharts, BlockNote, date-fns, QRCode |
| Extraction | pdf.js deterministic invoice extraction in the browser; optional Jina Reader link enrichment |
| Operations | Vercel functions/crons, optional Upstash rate limiting, Resend email, PostHog analytics, Sentry monitoring |
| Integrations | Google Calendar OAuth, GitHub OAuth/repository files and commits, bank sync through GoCardless, Fio banka or Enable Banking |
| Quality | ESLint, TypeScript, Vitest, Playwright, axe accessibility checks |

The authenticated dashboard uses one canonical catch-all route and interactive shell to preserve navigation state. The server now seeds only the entities required by the requested destination; moving within the shell enables the corresponding React Query fetchers on demand. Google Calendar windows follow the same model through an authenticated, bounded endpoint. Supabase RLS remains the final data boundary, including ownership checks on related project and organization IDs.

## Information architecture and routes

```text
Home
Work: Overview · Projects · Competition · Opportunities · Clients · Invoices
Career: Dev jobs · Cover letters · CV
Money: Overview · Accounts · Transactions · Subscriptions · Categories
Planning: Tasks · Calendar · Goals · Dates
Library: Notes · Prompts · Tools · Links · IG TIPS
Settings
Hidden from navigation, open by URL: /inbox · /references
```

Project workspaces use `/projects/[id-or-slug]`; an earlier slug (for example `/projects/aifirst`) redirects to the current one. Meaningful old bookmarks redirect:

- `/overview` → `/`
- `/todos` → `/tasks`
- `/plans` → `/goals`
- `/jobs` → `/career`
- `/finances` → `/money`
- `/github`, `/repositories`, `/costs`, `/scaling` → `/projects`
- `/ai`, `/ai-links` → `/links`
- `/shortcuts` → `/references`
- `/tugedr` → `/opportunities`
- `/works` → `/projects`

Removed personal destinations such as `/streaks`, `/books`, and `/couple` return 404. Stale stored navigation preferences are normalized and cannot resurrect removed sections.

## Local setup

1. Install dependencies:

```bash
npm ci
```

2. Copy `.env.example` to `.env.local`. The minimum browser-safe variables are:

```bash
NEXT_PUBLIC_SUPABASE_URL=https://YOUR-PROJECT.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=YOUR-PUBLISHABLE-OR-ANON-KEY
```

`.env.example` lists the optional variables: OAuth, cron, heartbeat, email, bank, rate limiting, analytics, monitoring, Vercel Web Analytics and Apify. [External setup](./docs/external-setup.md) covers each provider account, and [Career workspace](./docs/career-workspace.md) covers the Apify import.

3. Prepare the database.

For a new database, run `supabase/schema.sql` once, create the one owner account in Supabase Auth, then apply every migration in timestamp order. The owner account has to exist before `20260908063200_seed_owner_saved_positions.sql`, which refuses to run unless `auth.users` holds exactly one row. `npx supabase db reset` cannot build this schema: it applies only `supabase/migrations`, and the first migration alters tables that only the baseline creates. The exact commands are in [Fresh install](./docs/migration-guide.md#fresh-install).

For an existing installation, link the intended Supabase project and push migrations in timestamp order:

```bash
npx supabase db push --linked
```

The migrations, in the order they run:

1. `20260721165419_professional_restructure_core.sql` — professional entities, relationships, explicit grants/indexes, transaction-safe opportunity conversion, and own-only relationship policies.
2. `20260721165421_remove_legacy_personal_scope.sql` — archive legacy data, restore own-only reads, then remove retired personal tables and sharing infrastructure.
3. `20260722150000_atomic_inbox_routing.sql` — route one owned Inbox item and mark it processed in a single `SECURITY INVOKER` transaction.
4. `20260722190000_operational_workflow_extensions.sql` — subscription grouping/importance, project development links and communication history, plus the own-only VPS agent task queue and atomic claim RPC.
5. `20260723065433_daily_focus_synced_preferences.sql` — GLOBAL task priority, daily focus sets/completion garden, synchronized UI preferences, and permanent owner-scoped Career deletion tombstones.
6. `20260723082424_sync_preferences_project_tabs.sql` — reliable authenticated preference grants and own-only policies, synchronized project-workspace tab visibility, and repository-aware daily-focus selection.
7. `20260723120000_prompts_description.sql` — a short description on each prompt.
8. `20260724090000_task_time_and_kind.sql` — estimated minutes and a work kind on tasks.
9. `20260724100000_prompts_visibility.sql` — `prompts.is_public`, separating the owner's prompts from curated ones.
10. `20260724110000_cron_runs.sql` — the `cron_runs` log and its two-week purge function.
11. `20260908062146_add_saved_job_positions.sql` — `saved_job_positions` with own-only RLS.
12. `20260908063200_seed_owner_saved_positions.sql` — seeds eight saved positions for the single owner and raises an exception when `auth.users` does not hold exactly one row.
13. `20260911080040_career_directory_and_application_pipeline.sql` — `career_companies`, application readiness and response tracking, and the application RPCs.
14. `20260911102058_freelance_opportunities.sql` — `freelance_platforms`, freelance fields on opportunities, and the `opportunity_events` history written by a trigger.
15. `20260911103455_freelance_metrics.sql` — the `freelance_opportunity_metrics` RPC.
16. `20260911104131_freelance_resources.sql` — `freelance_platforms.resources_url`.
17. `20260915210805_link_ideas_and_relevance.sql` — record type, rating, pricing evidence and project relevance on library links.
18. `20260916094243_portfolio_works_competition_finance.sql` — project subsections (`parent_id`) and registry keys (`portfolio_key`), subscription lifecycle fields and the quarterly cycle, subscription allocations, transaction-to-subscription links, competitor research, and the since-dropped `projects.scope`.
19. `20260916125652_organization_registry_verification.sql` — ARES fill provenance and the cached VIES verdict on organizations.
20. `20260916125708_subscription_amount_confirmation.sql` — `subscriptions.amount_confirmed_on`.
21. `20260916125718_invoice_payment_matching.sql` — variable symbol, match time and match source on transactions, for pairing payments with invoices.
22. `20260916125742_transaction_rules.sql` — staged, specificity-ranked `transaction_rules`, backfilled from the legacy keyword rules.
23. `20260916135326_cron_heartbeats.sql` — per-cron push-monitor URL and last-success timestamp, so a scheduled job that stops running is visible instead of silent.
24. `20260916141348_job_application_contacts.sql` — contact name and address on job applications.
25. `20260916141837_bank_provider_abstraction.sql` — provider-neutral bank connections and service-role-only `bank_provider_credentials`.
26. `20260916195556_link_project_references.sql` — `ai_link_projects` and `projects.video_url` from the archived busy-carson line; superseded by `project_links` and dropped again below.
27. `20260925090000_project_repository_identity.sql` — `projects.repo_id`, earlier repository names, and repository-id matching in `create_daily_focus_set`.
28. `20260925090100_project_engagement_and_names.sql` — own versus client projects, `previous_slugs`, and the DNESKAi / devShark / boardlessAI renames.
29. `20260925090200_fix_hidden_project_tabs_check.sql` — the corrected project-tab check on `user_preferences.hidden_project_tabs`.
30. `20260925090300_project_links.sql` — `project_links`.
31. `20260925090400_prompt_kinds_and_links.sql` — `prompts.kind` and `prompt_links`.
32. `20260925090500_tools.sql` — `tools`.
33. `20260925200000_fix_project_parent_policies.sql` — the corrected parent-ownership check in the `projects` insert and update policies.
34. `20260925200100_project_engagement_replaces_scope.sql` — drops `projects.scope`; `engagement` is the one own-versus-client field.
35. `20260925200200_project_competition_tab.sql` — adds `competition` to the `user_preferences.hidden_project_tabs` check.
36. `20260925200300_drop_link_project_references.sql` — guarded drop of the unused `ai_link_projects` and `projects.video_url`.
37. `20260925210000_restrict_purge_old_cron_runs.sql` — takes `purge_old_cron_runs()` away from `anon` and `authenticated`, leaving it to `service_role` and the scheduler.
38. `20260926140000_ig_tips.sql` — `ai_links.tip_group` and `ai_links.tip_summary`: the topic group and the plain summary each IG TIPS card shows.
39. `20261013193104_marketing_control_surface.sql` — owned campaigns/sources/revisions/approval and fenced publication queue.
40. `20261013193105_marketing_durable_jobs.sql` — consent-bound durable jobs, calendar rebinding and publishing receipts.
41. `20261013193106_marketing_knowledge_import.sql` — provenance-backed atomic procedures and consent-bound extraction.
42. `20261013193107_marketing_private_assets.sql` — private immutable worker assets with owner-prefix reads.
43. `20261013193108_marketing_staging_pilot_guard.sql` — immutable owner pilot limits, lifetime reservations and fenced invocation deadlines.
44. `20261013193131_marketing_offline_import.sql` — owner-bound offline draft imports with immutable review holds and active pilot checks.
45. `20261013193132_marketing_story_receipts.sql` — accepts a verified Story publication ID without requiring a permanent public URL.
46. `20261013193134_marketing_dneskai_collection.sql` — owner-scoped DNESKAi research collection, fenced daily runs and bounded provider reservations; no approval or publication.
47. `20261013193136_dneskai_collection_pilot.sql` — separate immutable Preview collection scope, one lifetime run with at most $0.24 reserved provider spend; generation limits and final approval requirements remain unchanged.
48. `20261015234547_oslo_career_preferences.sql` — Czech Career opt-in column; retired on 2026-11-06 and no longer read or written.
49. `20261021122104_dneskai_collection_cursor_limits.sql` — DNESKAi collection cursor advances after a read capped only by its item limit; Instagram cap 10 per profile and 50 per day within the unchanged $0.25 daily ceiling; Jev stages planned from the candidate count (at most 16).
50. `20261021122220_marketing_account_tokens.sql` — one long-lived Meta token per marketing account, readable only through service-role functions; the owner sees expiry, refresh time and scopes.
51. `20261021122330_scope_retired_pilot_ledgers.sql` — retired October pilot ledgers block ordinary admission and paid collection only while their window is unexpired, and a reserved pilot job is never claimed as ordinary work; every ledger row and reservation is kept.
52. `20261021122453_dneskai_source_media.sql` — DNESKAi source pictures for selected topics: private `marketing-media` bucket (JPEG, PNG, WebP, 32 MiB), one asset per owner and sha256 with origin, order, size, pHash and credit, links per candidate, per-candidate collection state, and service-role functions for collection, lookup and retention.
53. `20261021122551_marketing_revision_media_identity.sql` — revisions keep their approval across signed-URL renewal: a service-role function rewrites only `assets[].url` for the same private objects; deck renders attach once to an unready revision, and approval refuses a blocking render report.
54. `20261021123547_dneskai_events_briefs.sql` — DNESKAi events and briefs, part 1 of 3: one owner-readable brief row per selected event and the event and member identity helpers.
55. `20261021124058_dneskai_events_briefs_finish.sql` — part 2: `marketing_dneskai_finish` takes the event grouping and selects up to four events; the five-argument function is renamed `marketing_dneskai_finish_retired_20261021` and locked, as production applied it.
56. `20261021124144_dneskai_events_briefs_functions.sql` — part 3: service-role functions that build, skip, admit (DNESKAi daily campaign and one calendar entry) and re-read a brief.
57. `20261021124400_marketing_scheduler.sql` — the scheduler's tick record (`marketing_ticks`) and one lease per category with backoff and small state.
58. `20261021124438_marketing_scheduler_functions.sql` — the service-role functions that record ticks and take, release and save category leases.
59. `20261021124628_marketing_scheduler_cron.sql` — pg_cron, pg_net and pgcrypto; a Vault-configured, signed request to `/api/marketing/tick` every five minutes and daily at 02:18 UTC that sends nothing until both Vault secrets exist; the history prune job is in 20261022000000.
60. `20261021124651_dneskai_daily_generation_budget.sql` — the DNESKAi daily generation ceiling: a private spend ledger and a service-role function that reserves a job's maximum before every paid DNESKAi model call and refuses it when the last 24 hours plus that maximum would pass the configured ceiling.
61. `20261021124706_marketing_job_render_report.sql` — a finished generation job stores the studio's render report beside the DNESKAi revision it saves, so the review shows advisories on a generated post as it already did after an owner edit.
62. `20261021124712_dneskai_hideable_project_tabs.sql` — recreates the `user_preferences.hidden_project_tabs` check with the four DNESKAi workspace tabs (For review today, Calendar, Published, Errors and costs) after the eleven project tabs, so Settings can hide them. No row is rewritten.
63. `20261021125123_restrict_pg_net_browser_roles.sql` — revokes `net` from `anon` and `authenticated` where `pg_net` exists; recorded in production, where it changed nothing because Supabase grants `net.http_post` to `PUBLIC`.
64. `20261022000000_marketing_scheduler_retention.sql` — unapplied, `marketing_scheduler_prune_ticks` (14 days of ticks) and the `marketing-cron-history-prune` job, which the scheduler release left out of production.
65. `20261022013957_dneskai_apify_research.sql` — unapplied, isolated $150 research ledger and derived public metrics; no scheduler, production switch or pipeline budget changes.
66. `20261022020702_dneskai_richer_brief_evidence.sql` — unapplied, bounded article prose stored under the existing media lease; source image alt metadata stays in the fixed plan.
67. `20261022020759_dneskai_brief_v2_compatibility.sql` — unapplied, accept brief/2 while retaining strict brief/1 reads and old snapshots.
68. `20261022021835_dneskai_release_lapsed_reports.sql` — future skips release only lapsed, never-generated reports; prepared, unapplied.
69. `20261022110000_marketing_requeue_unpublished_publication.sql` — owner "give up and queue again" for a stuck publication that provably published nothing (approval-04); prepared, unapplied.
70. `20261022141512_dneskai_owner_recovery.sql` — unapplied, owner-only release of a held report to the next nightly review and reslot of a lapsed, unadmitted brief; called only with `DNESKAI_OWNER_RECOVERY_ENABLED=true`.
71. `20261022141613_dneskai_release_lapsed_brief.sql` — unapplied, owner-only release of a lapsed brief's selected reports; refuses to apply before migration 68; called only with `DNESKAI_LAPSED_RELEASE_ENABLED=true`.
72. `20261022160000_dneskai_event_majority_category.sql` — unapplied, `marketing_dneskai_finish` takes an event's optional majority category from `p_events` (SEL-10); the deployed function ignores it.
73. `20261022171000_dneskai_collection_unresolved_scope.sql` — unapplied, an unknown collection cost blocks paid stages only on its own run and Prague day; the old reservation rows stay unchanged.
74. `20261022180000_dneskai_relevance_first_selection.sql` — unapplied, `marketing_dneskai_finish` picks the day's events by relevance with at most one outside ai-news and tech-news (owner decisions 11 and 12).
75. `20261022180100_dneskai_held_requeue.sql` — unapplied, `marketing_dneskai_requeue_held` gives a recent Jev hold one automatic second review (decision 13); called only with `DNESKAI_SELECTION_V2_ENABLED=true`.
76. `20261022190000_dneskai_regenerate_with_note.sql` — unapplied, a finished regeneration job supersedes the returned or in-review version it replaces (owner decision 8); called only with `DNESKAI_REGENERATE_ENABLED=true`.
77. `20261023100000_dneskai_topics.sql` — unapplied, `marketing_dneskai_topics` (náměty: title-only topics the owner approves before anything is paid for) with own-only reads and three owner functions to approve, reject, restore, edit and create; read only with `DNESKAI_TOPICS_ENABLED=true`.
78. `20261023100100_dneskai_topic_spend.sql` — unapplied, the spend ledger for paid topic work: Apify reel transcripts under their own $0.50 daily ceiling, and topic model calls (FACT or HYPE, titling) counted inside the $1 DNESKAi generation ceiling; used only with `DNESKAI_FACT_OR_HYPE_ENABLED=true` or the titling switch.
79. `20261023100200_dneskai_topic_briefs.sql` — unapplied, `marketing_dneskai_briefs.topic_id` and ranks 5–16 for a topic's own brief, so an approved topic goes through the ordinary brief, calendar and job guards; used only with `DNESKAI_TOPIC_BRIEFS_ENABLED=true`.
80. `20261023100300_dneskai_daily_mix.sql` — unapplied, `marketing_dneskai_daily_mix`: news and education posts a day (0 to 4 each, default 1 and 1) and the active times (default 08:00 and 17:00), own-only; read only with `DNESKAI_DAILY_MIX_ENABLED=true`.
81. `20261023110000_dneskai_sources_table.sql` — unapplied, `marketing_dneskai_sources`: the sources Zdroje edits (Instagram profiles and websites, own-only reads, three owner functions to seed, save and remove); read only with `DNESKAI_SOURCES_TABLE_ENABLED=true`.
82. `20261023120000_dneskai_comment_replies.sql` — unapplied, `marketing_instagram_comment_replies` (one private reply per keyword comment, unique comment id, no commenter data) and `marketing_instagram_comment_checks` (where the comment watcher continues and the counts of its last pass), both own-read with service-role writes, plus the per-account comment-reply switch on `marketing_accounts`; used only with `DNESKAI_ENGAGEMENT_ENABLED=true`.
83. `20261023130000_dneskai_reel_bucket.sql` — unapplied, the private `marketing-reels` bucket (MP4 only, 64 MiB) for rendered DNESKAi Reels, owner-prefix reads and no browser writes; used only with `MARKETING_DNESKAI_REELS_ENABLED=true`.
84. `20261023130100_dneskai_audio_tracks.sql` — unapplied, the DNESKAi audio library: `marketing_audio_tracks` (own-only reads, service-role writes) and the private `marketing-audio` bucket; used only with `MARKETING_DNESKAI_REELS_ENABLED=true`.
85. `20261023130200_dneskai_audio_trends.sql` — unapplied, `marketing_audio_trends`: the day's trending sounds from Meta's Audio API under Facebook Login (own-only reads, service-role writes); used only with `DNESKAI_AUDIO_TRENDS_ENABLED=true`.
86. `20261023130300_dneskai_tiktok_spend.sql` — unapplied, a fourth kind `tiktok` in the topic spend ledger for the daily TikTok CZ sound chart under its own ceiling, plus service-only run lookup and binding; used only with `DNESKAI_TIKTOK_TRENDS_ENABLED=true`.
87. `20261107140000_dneskai_plan.sql` — applied 7 November 2026, the rolling 30-day DNESKAi publishing plan (Instagram and Threads slots), with service-only approval, Threads-twin retirement and news-brief extension for the plan step; used with `DNESKAI_PLAN_ENABLED=true`.
88. `20261107140100_dneskai_today_project_tab.sql` — applied 7 November 2026, allows hiding the DNESKAi "Dnes a zítra" tab.
89. `20261107180000_devshark_plan.sql` — devShark concepts the owner approves through `marketing_devshark_decide`, and the plan of one Instagram post (12:00, also on Threads) and one Threads post (19:00) a day; filled only with `DEVSHARK_PLAN_ENABLED=true`.
90. `20261107200000_devshark_studio.sql` — `marketing_devshark_save` for studio edits (a save returns the concept to review) and the hideable `devshark-studio` project tab.
91. `20261107210000_dneskai_plan_stories.sql` — each DNESKAi plan slot's Instagram story (made from the post's cover, ten minutes after it) and the plan's approval of it.
92. `20261107220000_devshark_publish.sql` — the revisions a devShark plan slot publishes (Instagram carousel, Threads post, Instagram story) and `marketing_devshark_plan_approve`, which approves only those.
93. `20261107230000_devshark_concept_cost.sql` — what each generated devShark concept cost, for the daily concept ceiling.
94. `20261108120000_dneskai_media_more_sources.sql` — DNESKAi pictures from newsrooms, stock and AI illustrations, and Claude vision scores on each picture.
95. `20261108130000_marketing_comment_inbox.sql` — the comment inbox: captured comments with their author and text for DNESKAi and devShark on Instagram and Threads, their owner-drafted replies, a per-brand style sample, and the per-account inbox switch.
96. `20261108150000_dneskai_plan_extra_times.sql` — DNESKAi plan slots may also sit at 10:00 and 14:30.
97. `20261108151000_marketing_job_budget_24.sql` — 24 marketing jobs per rolling 24 hours instead of 8.
98. `20261108160000_dneskai_restyle.sql` — stock pictures for an older brief and a calendar move, for the plan's restyle step.
99. `20261108200000_backlog_items.sql` — the shared backlog every agent on the owner's laptop adds tasks to, with own-only RLS.
100. `20261108200100_project_heydarlink_name.sql` — the phone-app project is called heyDarlink.
101. `20261108210000_heydarlink_ambient.sql` — HeyDarlink ambient batches and frames (moved from Quorum), with a claim for one frame per tick.
102. `20261108220000_heydarlink_ambient_tick.sql` — the HeyDarlink ambient batches get their own signed tick every five minutes.
103. `20261108230000_publishing_switches.sql` — per-channel sharing switches for planned posts; the publishers' claim skips a switched-off version.
104. `20261108240000_backlog_notes.sql` — the owner's note on a backlog item and the `ready_for_agent` status for handing it to an agent.
105. `20261108250000_drop_comment_reply_signature.sql` — comment replies carry no signature; the per-reply signature column is removed.
106. `20261109010000_dneskai_series_waves.sql` — the DNESKAi series refill waves: one wave per twelve days, its cap reserved up front.
107. `20261109020000_publishing_times.sql` — DNESKAi 17:00 → 19:00 and 20:00 → 21:00, devShark 12:00 → 16:00; unpublished slots ahead move.
108. `20261109021000_dneskai_reslot_times.sql` — an owner's reslot of a lapsed DNESKAi brief takes the new times 19:00 and 21:00.
109. `20261109030000_heydarlink_ambient_inbox.sql` — the private inbox bucket for the owner's own HeyDarlink ambient pictures, and the record of each import.
110. `20261109040000_heydarlink_ambient_import_gate.sql` — an imported ambient picture records whether Claude or the owner's review looked at it.
111. `20261109050000_dneskai_finish_day_cap.sql` — a DNESKAi run picks only what is left of the day's four events, so a day with briefs no longer breaks its count.
112. `20261109120000_ig_collection.sql` — IG Kolekce: saved-post columns on the knowledge sources (posts already in IG TIPS backfilled as done), the hashed share token and import high-water mark, and the import, requeue, claim and finish functions.
113. `20261109130000_dneskai_illustrations.sql` — the DNESKAi illustration library: a private bucket, the tagged pictures with their licence and use count, and its own signed tick.
114. `20261109140000_dneskai_illustration_checks.sql` — the DNESKAi post versions whose photographs the plan has checked.
115. `20261109150000_dneskai_closing_settings.sql` — the DNESKAi closing slide's switch and words, edited by the owner in the Design Lab.
116. `20261109160000_dneskai_codex_illustrations.sql` — generated Codex illustrations can share the DNESKAi library and supply pictures for briefs.
117. `20261109204711_dneskai_promo_tab.sql` — allows the Promo slide tab to be hidden in workspace settings.
118. `20261110210000_marketing_strategy.sql` — shared devShark/DNESKAi Strategy tab, idempotent unapproved draft/topic handoffs and own-only manual Insights snapshots; applied in production on 10 November 2026.
119. `20261110222156_backlog_executor.sql` — canonical backlog execution category JA / AI.
120. `20261110222929_project_cost_evidence.sql` — dated provider consumption and credits, separate from monthly budgets and payments.
121. `20261110224047_project_cost_evidence_ownership.sql` — verifies project ownership on cost inserts and updates.
122. `20261112172222_lead_contacts.sql` — Opportunities → Contacts and Emails: trades, contacts, one outreach template per trade, and the service-role import.
123. `20261202190000_dneskai_topic_brief_ranks.sql` — DNESKAi: a collection run may hold up to 2,000 topic briefs instead of twelve.
124. `20261202210000_marketing_publish_window.sql` — Marketing: a 25-minute publish window, and a DNESKAi story is claimed only after its Instagram post is published.
125. `20261202220000_dneskai_replanned_brief_source.sql` — DNESKAi: a replanned topic's brief replaces its stored source instead of failing on a revision hash conflict.
126. `20261210200000_growth_plan_checks.sql` — Growth plans: the ticks for the daily tasks of the two 21-day plans, own-only.
127. `20261210210000_public_link_library.sql` — Links: `public_description`, the text a link needs to show on the public link library page.
128. `20261210230000_link_icons.sql` — Links: `icon_url`, an icon address for a link whose site the favicon service does not know.
129. `20261213042759_design_carousels.sql` — Design studio: `design_carousels`, the owner's text carousels, and the private `design-studio-photos` bucket for their photos.
130. `20261213184229_saved_job_positions_offer_fields.sql`: Dev jobs, `match_score`, `company_website`, `logo_url` and `dismissed_at` on saved offers, and the score filled from the notes (unapplied).
131. `20261213205804_cover_letters_and_cv_versions.sql`: Cover letters and CV, the tables `cover_letters` and `cv_versions` with own-only RLS (unapplied).
132. `20261213235224_job_applications_prague_day.sql`: Dev jobs, `record_job_application` and `update_job_application_progress` take today as the Prague day instead of the UTC day (unapplied; apply before the app deploy).
133. `20261214144505_cv_versions_content.sql`: CV, the CV itself as JSON in `cv_versions.content`, an optional Google Docs link and the private `cv-assets` bucket for the photo and icons (unapplied; apply before the app deploy).
134. `20261214190920_career_tracks.sql`: Dev jobs and Cover letters, the track of a saved offer (`saved_job_positions.track`) and of a universal letter (`cover_letters.universal_track`), one universal letter per owner, track and language (unapplied; apply before the app deploy).


The migration guide describes migrations 1–6 under Apply and Verify and gives every later migration its own entry. The first 38 migrations were verified in production on 2026-09-28. Production holds migrations 1–63 (through `20261021125123`); its history matches this list since the 22 October reconciliation. Migrations 64–86, the 23 files marked unapplied, wait for the owner's `npx supabase db push --linked`.

Do not rerun `supabase/schema.sql` on an existing project, and do not apply the cleanup migration alone. Never copy a migration's objects back into `supabase/schema.sql`; every schema change is a new migration file. No repository change claims that a linked/production database was migrated. Follow [Migration and rollback](./docs/migration-guide.md).

4. Start the app:

```bash
npm run dev
```

Open <http://localhost:3000>. `/dev-preview` provides deterministic data for local UI validation and returns 404 in ordinary production builds. Playwright alone sets the server-only `NEXT_E2E=1` flag on its local optimized test build; never configure that flag in a deployed environment.

## Validation

```bash
npm run lint
npx tsc --noEmit
npm run test
npm run build
npm run test:e2e
```

The deterministic `/dev-preview` harness drives the Playwright responsive matrix at 360, 430, 768, 1024, 1440, and 1728 px, including mobile destination access, Czech copy, dark mode, overflow, axe checks, PWA metadata, and single-page A4 invoice output. It contains fixtures only and remains unavailable in deployed production.

## Product design and media

OwnDashboard follows the documented **calm operational intelligence** thesis through a **macOS-native operational cartography** visual direction. The authenticated product is framed as a private graphite desktop window with translucent navigation, compact toolbar, semantic system accents, dense tables, canonical localized statuses, one Lucide icon family, and authentic application rendering. Generated UI, fabricated metrics, and filler illustration are prohibited.

No generated brand media is currently shipped. The next media-production pass must compare at least three current low-cost or free generators from primary provider sources and may use only a documented option with suitable output rights, privacy, formats, and no watermark. The login layout exposes its media seam, existing empty states remain complete without illustration, and the manifest records prompts and proposed destinations without referencing nonexistent files.

## Deployment and owner actions

The repository cannot safely configure external account secrets, OAuth consent screens, production domains, or a linked Supabase project. The current owner-only rollout list is in [NEEDED.md](./NEEDED.md). Cost tiers and scaling triggers are documented in [scaling.md](./scaling.md).

## More documentation

- [Architecture and product reference](./DOCS.md)
- [Changelog — what shipped, by date](./CHANGELOG.md)
- [External services, callbacks, and rename checklist](./docs/external-setup.md)
- [Migration and rollback](./docs/migration-guide.md)
- [Portfolio, Competition and development finance](./docs/portfolio-competition-finance.md)
- [AI and privacy](./docs/ai-and-privacy.md)
- [Product design audit](./docs/design/product-design-audit.md)
- [Reference research](./docs/design/reference-research.md)
- [Brand system](./docs/design/brand-system.md) and [design system](./docs/design/design-system.md)
- [Brand-media opportunity audit](./docs/design/brand-media-opportunity-audit.md), [art direction](./docs/design/brand-media-art-direction.md), and [manifest](./docs/design/generated-media-manifest.json)
- [Visual QA record](./docs/design/visual-qa.md)
- [Future-agent control document](./CLAUDE.md)

Dev jobs, its source research and operating limits: [Dev jobs](docs/career-workspace.md). Letters and CVs: [Cover letters and CV](docs/career-letters-and-cv.md).

Career tracking and integration decisions: [Career pipeline](docs/career-pipeline.md).

## Backlog for agents

The Backlog section (`backlog_items` in the OwnDashboard Supabase project) is shared by every agent session on the
owner's laptop. Statuses: `open`, `ready_for_agent`, `in_progress`, `done`, `dropped`.

- **Add a task:** `insert into public.backlog_items(project, title, description, source, external_ref) values (...)`,
  with `project` one of `heyDarlink`, `DNESKAi`, `devShark`, `personal` and `source` like `claude:<session>`.
- **Pick up handed-over work:** the owner writes `note` and moves the item to `ready_for_agent` ("Save and hand to an
  agent"). A session reads them with `select id, project, title, description, note, external_ref from
  public.backlog_items where status = 'ready_for_agent' order by created_at`, sets `status = 'in_progress'` before it
  starts, and `status = 'done'` when finished (`dropped` if it will not be done). Put the outcome in `note` when the
  owner should read it.
