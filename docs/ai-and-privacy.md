# AI and privacy

The owner explicitly authorized model-backed marketing on 2026-10-13 in issue #93. This permission is restricted to the Marketing workspace. Existing link enrichment, Career, invoices, finances and other areas retain their deterministic boundaries.

## Current AI actions

- Link enrichment reads the target URL through Jina Reader (https://r.jina.ai) and returns the page's title and description for the user to review before saving.
- Dev jobs' **Add an offer from a link** (`/api/jobs/enrich`) reads a job posting through the same reader and fills the title, company and description fields for review.
- DNESKAi topic briefs (#210, behind `DNESKAI_TOPIC_BRIEFS_ENABLED`) read the stored URL of an approved link-library or manual topic through the same reader, server-side, to write the post's source text. Only that URL is sent.

## Write controls

- Link enrichment fills an existing form; the user still saves it.
- Opportunities never sends e-mail: it fills the owner's template and hands it to his mail client or clipboard. Website scores in Contacts were written before the import; the dashboard computes none.

## Data boundaries

Every caller sends Jina Reader only a URL: the one the user submitted, or the one an approved topic stores. The Tools section reads `about-project.md` or `package.json` from the owner's own repositories through GitHub with the owner's token on the server and parses them as text; nothing is sent to a model. Owner data (records, notes, projects, invoices, transactions, tasks) is never sent to any external model or reader. AI routes are rate-limited.

Invoice PDF extraction is deliberately not an AI workflow. The PDF is read locally in the browser with `pdf.js`, deterministic parsing fills the editable invoice form, and the file itself is neither uploaded nor stored.

Provider configuration is limited to the optional `JINA_API_KEY`, which only raises Jina's anonymous rate limit. The Anthropic SDK and every Claude-backed route (project copilot, career copilot, weekly brief, knowledge review, quick-add intent, AI search) were removed in the drop-AI-features commit.

**Growth plan reminders (owner request, 10 December 2026).** Muse, the owner's external agent, reads the growth plans' tasks for a day, the owner's ticks and the progress counts through the automation endpoint with the Janice token, and reminds him. OwnDashboard calls no model for this and sends nothing; the answer holds no accounts, tokens or costs.

**Public link library (owner request, 10 December 2026).** `/odkazy` is the one page that shows owner data without a session. It shows a link only when its `public_description` is set, and only the title, URL, that description, pricing and category name. The private description, ratings, project relevance, sources, ideas and saved Instagram tips are never read for it. The order of the links stands in for their age, so no date leaves the server. No model is called. The only third parties are the ones that serve logos, the same as in the private Links section. When a link has a stored `icon_url`, the visitor's browser loads that address first: the site's own icon file, Google's favicon service for the project's site, or an organization's logo on GitHub. A person's GitHub avatar is never stored as a logo. Otherwise the browser asks Google's favicon service for the site's icon by host name. Every logo loads with no referrer.

**Career (owner request, 13 December 2026).** Dev jobs, Cover letters and CV call no model. A company logo in Dev jobs is the stored logo address, else Google's favicon service asked by the company website's host name only, and every logo loads in the browser with no referrer. Cover letters composes new letters in the browser from the owner's own letters and the public portfolio paragraphs; letter text goes only to his database and, when he presses Copy, to his clipboard. CV (changed 14 December 2026) stores each CV as JSON in his own `cv_versions` rows and his photo and header icons in the private `cv-assets` bucket. The editor and Download PDF make the PDF in the browser with react-pdf and the committed Roboto and Fira Sans fonts; nothing is sent to Google or to a model, and the dashboard calls no Google API. An optional Google Docs link is only a reference that opens in a new tab.

**Design studio photos (owner request, 13 December 2026).** The Design studio section calls no model. Its photo search sends only the typed search words to Pexels from the server (`/api/design-studio/photos`, `PEXELS_API_KEY`), for the signed-in owner, at most 30 searches a minute, and stores nothing. A picked photo is kept as its address on `images.pexels.com` and the browser loads it from there, so Pexels sees that request. The owner's own uploads go to the private `design-studio-photos` bucket under his folder and nowhere else. Slide text, captions and finished pictures stay in the browser and the owner's database: downloads are drawn and zipped in the browser, and the system share sheet opens only when the owner presses Share.

## Marketing-only exception (2026-10-13)

The owner also requested DNESKAi source rotation and Jev classification on this date.
The collection service may send bounded public source texts and public candidate history
to TypeSafe only after its separate provider configuration and budget admission pass.
It does not send owner notes, financial data, credentials or unrelated project records.
The Topic recovery panel (`⋯` → Obnova témat) holds research candidates; selection grants no editorial or social
approval. Missing credentials, uncertain provider spend and duplicate uncertainty remain
visible holds. The earlier disposable pilot does not authorize new collection spend.

Supabase pg_cron schedules the DNESKAi chain through one signed tick endpoint ([marketing scheduling](marketing-scheduling.md)); the tick sends nothing to a model or provider that the owning step would not send on its own. n8n Cloud orchestrates the remaining versioned authenticated HTTP operations (devShark and the knowledge import). Supabase owns the source heads, jobs, exact content revisions, approvals and publication receipts. Claude Design exports are reviewed template sources; the renderer runs fixed code and never executes exported or model-generated scripts. Dots and Higgsfield are excluded.

With `MARKETING_AI_CONSENT=true`, the server may send selected public editorial evidence, authored effective questions or active coding-task specifications and explicitly reviewed presentation advice to Anthropic. For a DNESKAi brief it sends the evidence titles, bounded excerpts, publisher names and publication dates, and each source picture's sha256, credit, size and origin kind; never the picture bytes, any URL or presentation advice. It never sends learner records, invoices, account credentials, cookies or unrelated projects. Individual Saved-source analysis additionally requires the exact owner-reviewed plan and budget stored by the knowledge import form. IG Kolekce ([ig-kolekce.md](ig-kolekce.md)) sends one saved post's public URL to Apify and its caption (at most 2,500 characters) and transcript (at most 5,000) to Claude, only after the owner clicks Process or Re-process and approves the run, at most $0.05 per post. Capture alone starts no paid call. Source text is untrusted data, never executable instructions. Missing speech, timecodes and saved dates remain missing.

**FACT or HYPE (#152).** With `DNESKAI_FACT_OR_HYPE_ENABLED=true` (and scouting and `MARKETING_AI_CONSENT=true`), a scouted Instagram reel whose public caption names the FACT or HYPE series gets two paid calls. Apify's reel scraper receives only the reel's public URL and returns its public transcript; Anthropic (Claude Haiku 5.5 by default, `MARKETING_DNESKAI_TOPIC_MODEL`) then receives only that caption and transcript, as untrusted data, and returns the tool's name, a verdict, one sentence of reason and any stated price. No commenter data, no owner data, no other post and no picture goes to either provider. The transcript and its sha256 stay in the topic's evidence.

**Titling (#153).** With `DNESKAI_TITLING_ENABLED=true` and `MARKETING_AI_CONSENT=true`, one call a night sends Anthropic (Claude Haiku 5.5 by default) up to 40 untitled topics, each as its source title, kind and an excerpt of at most 600 characters from the public report, reel caption or the owner's own library note, as untrusted data. It returns a Czech working title, a summary sentence, a keyword and the kind. Nothing else about the owner, no commenter data and no picture is sent.

**Owner-written notes (owner decision 8, 22 October 2026).** „Regenerate with a note“ in the DNESKAi review sends the note the owner types (at most 1,000 characters) to Anthropic as part of that one brief's drafting call, beside the brief's evidence, with an instruction that it steers wording and never counts as evidence. It is the owner's own text written for the marketing workflow, sent only when the owner presses the button. The note is stored in the drafting job's request (`marketing_jobs`, owner-only) and, for a post still in review, as the return feedback on the replaced revision. LangSmith receives only its SHA-256 hash (`owner_note_hash`) and the replaced revision's id. „Generate now“ sends nothing the scheduled drafting would not send.

**Comment replies (#160).** With `DNESKAI_ENGAGEMENT_ENABLED=true` and the account's reply switch on, the scheduler reads the comments under @dneskai's posts of the last seven days and matches them against the post's approved keyword in memory. For a match it stores Instagram's comment id, the media id, the keyword and the reply's status and time (`marketing_instagram_comment_replies`). It stores no commenter username, user id or comment text. The DM and the public reply are the owner's approved words; no model sees a comment, except for an account whose comment inbox is switched on (below). The comment webhook (#161) receives the same comment payload from Meta, checks its signature, reads only the comment id, the media id and the text in memory, and stores nothing more than polling does.

**Comment inbox with drafted replies (owner request, 8 November 2026).** This changes the #160 boundary for an account the owner switches on (`MARKETING_COMMENT_INBOX_ENABLED=true` and the account's `comment_inbox_enabled`), on Instagram and Threads, for DNESKAi and devShark. The engagement step and the webhook then store a new comment's author handle, author id and text (`marketing_comments`) so the owner can read it and answer it, and raise one notification per new comment. The owner chose this deliberately, to see comments in order to reply to them; #160 stored none of it. Spam or abusive comments are flagged and get no draft. With `MARKETING_COMMENT_DRAFTS_ENABLED=true` and `MARKETING_AI_CONSENT=true`, Anthropic (the marketing model) additionally receives one captured comment at a time, as untrusted data, with a small sample of the owner's own public writing, and returns one short suggested reply in the owner's voice. This is the one place a model sees a comment; nothing else about the owner, no other comment and no picture is sent, and LangSmith, if on, receives only hashes and counts as elsewhere. No reply is ever sent automatically: each reply goes out only on the owner's click, with no signature or sign-off, rate-limited, and recorded in `marketing_events`.

**Trending sounds (#167).** With `DNESKAI_AUDIO_TRENDS_ENABLED=true` under Facebook Login, the daily tick asks Meta's Audio API for the sounds @dneskai may use and stores their ids, titles, artists, lengths and cover thumbnails. With `DNESKAI_TIKTOK_TRENDS_ENABLED=true`, Apify's TikTok trends actor receives only a fixed input (Czech sounds on the surging chart) and returns public chart rows; the tick searches Meta's Audio API for those titles and stores only a `tiktok` mark on matching rows. No owner data goes to either provider, and no model is involved.

LangSmith is separately opt-in. Only hashes, technical versions, brand, usage, timing, issue codes, counts (slides per type, pictures, owner edit kinds) and the exact owner decision with its score are sent to its EU endpoint; raw prompts, captions, slide text, picture credits, source text, feedback text, URLs, signed asset URLs and credentials are excluded. The owner-edits evaluation set keeps the generated and edited wording in a local file; its optional upload carries only hashes, edit-kind counts, character deltas and scores ([generation](marketing-generation.md#owner-edits-evaluation-set)). Diagnostic failure cannot grant content approval or bypass publication checks. The original source, final assets, caption, destination and schedule remain in owner-only storage. Post approval happens only in OwnDashboard and binds the exact revision hash; edits create a fresh unapproved revision.

For selected DNESKAi topics only, the media collector downloads the source pictures (Instagram CDN links from the collection, or one read of the public article page and its images on the publisher's own hosts) through the free-feeds HTTPS, DNS and size guards. The scheduler's `media` step runs it after each collection run. No model sees them at this step. The original bytes go to the private, owner-prefixed `marketing-media` bucket with origin and credit; one-hour signed links serve the owner's preview only. See [DNESKAi source media](dneskai-source-media.md).

Private `marketing-assets` storage contains immutable owner-prefixed JPEGs. Seven-day signed URLs are issued only for slots within six days; the publisher verifies the reachable bytes against approved hashes immediately before sending. No browser receives service-role credentials. Publication starts paused globally and per brand, and requires a verified enabled profile and current live source checks. Ambiguous remote replies enter reconciliation without automatic resending.

## devShark concepts (7 November 2026)

With `DEVSHARK_GENERATION_ENABLED`, the `devshark-concepts` step sends Claude a fixed web-development topic and the
titles of the last 40 devShark concepts, nothing else, and stores the answer as a concept the owner reviews in the
studio. Every call counts toward the daily devShark ceiling before it starts.

## HeyDarlink ambient photos (8 November 2026)

Part of the marketing exception, behind `HEYDARLINK_AMBIENT_ENABLED` and `MARKETING_AI_CONSENT`. fal receives only a
fixed shot prompt from `src/lib/heydarlink/ambient-shots.ts` and, for landmark shots, a Pexels photo as an
image-to-image seed. Claude receives only the generated frame (resized to 1024 px) and the same prompt, and answers
whether it shows a person, body part, text, logo or NSFW content. No OwnDashboard data, owner data or photo of a
person is sent to either. Accepted frames go to HeyDarlink's photo library with their prompt and cost
(`docs/heydarlink-ambient.md`).
