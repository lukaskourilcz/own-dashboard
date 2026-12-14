# Dev jobs

Updated 14 December 2026. Dev jobs is the first section of the Career group in the sidebar, at `/career`. Cover letters and CV are the other two; see [Cover letters and CV](career-letters-and-cv.md). The market is Prague and remote work open to Czechia, as employment or B2B. The Oslo search (16 October 2026) is retired; its saved positions, letters and applications stay in the owner account.

## What the owner sees

Dev jobs opens on **Not applied yet / Zatím bez přihlášky**: the saved offers without an application, best chance first, offers without a score last, then the newest saved (`unansweredOffers` in `src/lib/jobs/offers.ts`). An offer that is dismissed or already covered by an application (the same listing, the same link, or the same company and title) stays out, and each posting appears once. The same company ignores case, accents, legal forms such as s.r.o. and a trailing web domain, so an application to "Kiwi.com" covers an offer from "Kiwi" with the same title. Home shows the first five of the same list.

## Tracks

Since 14 December 2026 (owner request) every offer belongs to one of three tracks: **Fullstack**, **Frontend** or **AI**. A toggle above the offers shows one track at a time, in the same order, with the number of offers in each. It starts on Fullstack, and the browser remembers the last choice (`localStorage`, key `od.devJobsTrack`; a browser that blocks storage keeps it for the visit). The arrow keys move between the tracks and pick one, Home and End jump to the first and last. A track without offers says so: "No AI offers. Switch to another track." The heading still counts every offer. Home is not filtered: it shows the first five of all tracks.

The track is `saved_job_positions.track` when it is set, else it is read from the title (`offerTrack` in `src/lib/jobs/tracks.ts`, accents, case and typographic hyphens ignored):

- **AI** when the title names an AI role: AI, GenAI, ML, MLOps, LLM, LLMOps, NLP, agents, forward-deployed, machine or deep learning, prompt engineer, data science, computer vision, umělá inteligence, strojové učení. A title that uses AI only as a way of working ("AI-assisted", "AI-first", "with AI", "AI tools", "AI tooling", "s AI") or for the employer ("AI products", "an AI startup", "do AI firmy", a .ai domain) is AI only when it names no other role, so "AI-assisted Frontend Developer" and "Frontend Developer @ Example.ai" are Frontend.
- **Fullstack** when it says full stack.
- **Frontend** when it names frontend, React, Vue, Angular, Next.js, Nuxt, Svelte, a UI developer or engineer, or a kodér. A framework next to a backend stack (backend, Node, NestJS, Java, .NET, PHP, Python, Go, Ruby) makes the role Fullstack unless the title says frontend, so "Product Engineer (TS, Node, Vue)" is Fullstack and "Frontend Engineer (React, Node.js gateway)" is Frontend.
- **Fullstack** for everything else, backend roles included.

Each offer has a **Track / Zaměření** select. Changing it saves `track` on the offer; the offer moves to that track, a status line says where it went ("React Engineer moved to AI."), and focus stays in the list. Research agents may set `track` when they save an offer: `fullstack`, `frontend` or `ai`, or leave it empty to use the title.

Each offer shows the company logo, the title linking to the ad in a new tab, the company, place and saved date, the owner's note, and the chance. The chance is `match_score`, set by the research agents or by the owner, and labelled as the chance of getting the role, as the owner asked. It is an estimate of how well the offer fits his profile, not a measured hiring rate. An offer marked for review gets a **Needs a check** badge.

Each offer has three actions:

- One letter control. When Cover letters holds letters for the offer, **Letter (n)** opens the newest one. Otherwise the offer's Google Drive letter opens in a new tab. Otherwise **Write letter** opens the composer in Cover letters with the offer chosen.
- **Mark as applied** records the application. See [Career pipeline](career-pipeline.md).
- **Dismiss** hides the offer. The row stays, so an agent's upsert on the same link does not bring it back, and **Dismissed offers** under More restores it.

On a phone the letter control takes its own line, and Mark as applied and Dismiss sit together below it.

**Sent applications / Odeslané přihlášky** follows: every recorded application, newest send date first, with its stage, the first answer and a due follow-up. A stage filter narrows the list. **Update** opens one dialog for the stage, the answer, the follow-up, the notes, the contact, the history and Delete. When a save moves the application out of the filtered stage, or Delete removes it, focus goes to the Sent applications heading.

**More / Více** holds the rest: **Add an offer from a link**, **Dismissed offers** and **Find offers** with three tabs: researched roles, job boards and companies.

## Logos

A logo is the stored `logo_url`, then the favicon of the company's website by host name, then the company's initials. The picture appears only after it has loaded as a real icon, so a broken image or the favicon service's globe never stays on screen. Logos load in the browser only, with no referrer.

## Find offers

**Researched roles / Prověřené role** shows public research without private requests. `czech-research.ts` holds the role assessments and `czech-companies.ts` the official careers directory; `research.ts` holds the market-neutral types, scoring and freshness helpers. Directory membership is not a claim of a suitable current vacancy. The [research register](career-czech-research.md) links to every source and is generated from the data files.

The first page shows the five roles with the best chance of an offer: profile matches of at least 75% without flagged barriers or stale research, ordered by score, with a non-stretch role ahead of a senior stretch at the same score. **Load more / Načíst další** reveals the rest of the current filter. A role the owner has already applied for never appears here. Filters cover Prague, remote, B2B and contracts, AI and automation, senior stretches and roles with a barrier, plus a source filter. Every card opens a dialog with a source link, working arrangement, salary and deadline when known, candidate evidence, gaps and the score breakdown. **Save to Dev jobs** saves the role as an offer with its research score as the chance.

**Job boards / Pracovní portály** lists the live feeds. **Check for new offers / Zkontrolovat nové nabídky** refreshes them through `/api/jobs/refresh`, checks which listings are still open and loads the owner's records for them. Nothing refreshes on focus or on a timer, and there are no paid Actor runs or model calls. A failed load stays retryable instead of looking like an empty account. A listing saved from here reaches Dev jobs with No score: the board's technology match counts only the stack a posting names, so a posting that names only React would rate 100%.

**Companies / Firmy** combines the public Czech careers directory with owner-added `career_companies` links. LinkedIn, StartupJobs, Jobs.cz, Prace.cz, Cocuma and JobStack searches are links for browsing by hand, not scrape integrations.

## Scoring and freshness

Research scores are manual profile-match assessments against lukaskouril.dev. Dev jobs shows them as the chance of getting the role; they are estimates, not measured hiring rates. The weights: stack 40, experience 25, domain 15, location 10 and language 10. A mandatory working language outside the profile caps a role at 49%; other documented mandatory barriers (degree, clearance, on-site outside Prague) cap it at 59%. Role-specific gaps stay explicit, including Java, .NET or Python depth, five-plus-year requirements and degree conditions that appear only in a portal's structured fields.

Job-board and LinkedIn roles were posted roughly within six weeks of the research date; dates are shown only where the source showed one. Research older than 35 days and passed deadlines leave the priority view. The dialog's **Check availability** makes one authenticated, CSRF-checked, rate-limited request for a known research ID, only to the public job boards and the vacancy's own host. Closed, blocked and unknown results are told apart, and HTTP 200 alone is not enough. Always open the original before applying.

## Sources

Live feeds: StartupJobs, Jobs.cz, Prace.cz, the curated leads, the public ATS boards of Apify, FTMO, Braiins, Rohlik, Gen Digital, Deepnote, n8n, Mews, SentinelOne, Ataccama, Keboola and Outreach, plus the remote boards filtered to Czech-compatible locations. Test-automation and security-engineer titles are vetoed as other disciplines. Prague offices and remote work explicitly open to Czechia, the EU, EMEA or worldwide pass discovery; another Czech city is not a Prague office, and unknown remote scopes fail closed.

## Retired

The researched-role letter field, the letter workspace with its templates and tips, the document checklist and the stage board are gone. Letters live in Cover letters; the `cover_letter_templates` table stays in the database and in the exports. The Settings checkbox **Show Czech Career contents** was removed earlier; its `user_preferences.show_czech_career` column stays untouched.

## Limits

Research is a dated snapshot. Agency adverts may duplicate a direct employer role; check recruiter-client overlap before applying twice. Dev jobs does not submit applications or messages. Public preview fixtures hold synthetic offers and letters only.
