@AGENTS.md

# OwnDashboard control document

OwnDashboard is a bilingual, self-hosted, own-only professional operating system for one software engineer/freelancer. It connects projects, outreach contacts, organizations, Career, Czech invoices, money, planning, knowledge (notes, prompts, tools and the link library), integrations, notifications, and weekly reviews. External model calls are allowed only in the explicitly owner-authorized marketing workflow (2026-10-13, issue #93); every other product area keeps its no-model-call boundary. Opportunities (owner request, 12 November 2026) has two views only: Contacts, the tradespeople the owner offers a website to, filtered per trade from the `lead_trades` dictionary, and Emails, one editable template per trade with a live preview. The owner sends every e-mail himself through `mailto:` or a copy; the dashboard sends nothing. `scripts/import-lead-contacts.ts` fills the contacts and never overwrites outreach status, last-contacted date or note, nor touches a `do_not_contact` row. Do not restore the client opportunity pipeline, the freelance platform directory or Tugedr there; their tables stay in the database and their rows are archived in `docs/archive/`. Pulse, lifestyle habits/streaks, books/reading, couples, partner data, and general lifestyle tracking are retired and must not return. Home shows only five active backlog tasks and up to five unapplied saved offers from Dev jobs in Dev jobs order (owner request 10 November 2026, order changed 13 December 2026) and, on a day the growth plans cover, that day's plan tasks to tick off (owner request, 10 December 2026). The plans are the two 21-day plans in `src/lib/growth-plans.ts` with their own Growth plans section; only the ticks are stored (`growth_plan_checks`). Before the plans start, Home shows their first day. Muse reads the day's tasks and ticks through the automation endpoint's read-only `growth` action and reminds the owner every day (`docs/janice-growth-reminders.md`). Do not restore dates, events, follow-ups, daily-focus widgets or customization there. Existing `daily_focus_*` history stays stored. Career (owner request, 13 December 2026) is a sidebar group with three sections: Dev jobs, Cover letters and CV (`docs/career-workspace.md`, `docs/career-letters-and-cv.md`). Cover letters calls no model: a new letter is composed in the browser from his own saved letters, and letter text is never committed; tests and `/dev-preview` use synthetic letters. CV (owner request, 14 December 2026) keeps each version's CV as JSON (`cv_versions.content`) and edits it in a dialog with a live preview; the PDF is made in the browser with react-pdf and the Roboto and Fira Sans fonts from google/fonts, and no Google API or model is called. His photo and header icons live in the private `cv-assets` bucket. Never commit his CV content, name, contact details, employers, dates, document ids or links, photo or icons: tests and `/dev-preview` use the synthetic Alex Example CV and draw the photo and icons in code. Strategy execution shares canonical backlog rows with JA / AI ownership; cost evidence separates recurring estimates, direct payments, usage and credits. The link library has one public surface, `/odkazy` (owner request, 10 December 2026): a logged-out page with the links by category. A link appears there only when its `public_description` is set, and that text never names the owner, his projects or where a tool was used; the private `description` is never published. When adding a link that should be public, write both, set its pricing, and set `icon_url` when the favicon service has no icon for the site. Adult and AI-companion links stay private. Design studio (owner request, 13 December 2026) is the owner's manual tool for text carousels: a story split into slides over a photo, downloaded as pictures. It calls no model and posts nothing. Never commit the owner's own stories or photos: tests and `/dev-preview` use the synthetic "Noční vlak" carousel. The grid with centre lines and rulers over the slide preview stays on by default with its show/hide button under the preview, and guides never reach a download. The closing slide's built-in shops are names only: never commit brand logos or the owner's book covers, and the preview draws its covers and logos in code. Its generated gradients are slide content the owner downloads, not dashboard UI, so the gradient rule below does not apply to them. Never commit the owner's instant photos or his logo: tests and the preview draw them in code. Keep the temporary name OwnDashboard centralized in `src/lib/brand.ts`; never rename it to Takt.

## Read before changing

- Product and architecture: `README.md`, `DOCS.md`, `docs/ai-and-privacy.md`, `docs/migration-guide.md`
- Design: `docs/design/product-design-audit.md`, `docs/design/brand-system.md`, `docs/design/design-system.md`
- Modified Next.js: `AGENTS.md` and the relevant local guide in `node_modules/next/dist/docs/`
- External/PWA rollout: `docs/external-setup.md`, `NEEDED.md`

## Non-negotiable architecture

`src/app/[[...slug]]/page.tsx` is the authenticated, route-scoped server boundary; `src/components/dashboard-shell.tsx` is the persistent History API shell. Keep the canonical navigation model, `dashboardDataKeysForTab`, centralized query keys, `useEntityStore`, lazy destination fetchers, bounded results, invalidation, and project workspaces at `/projects/[id-or-slug]`. Preserve own-only RLS and related-foreign-record ownership, authenticated service-role boundaries, static FX, project/cron costs, invoice/VAT/QR/print correctness, direct Google Calendar behavior, GitHub/bank boundaries, legacy export, and the no-model-call boundary outside marketing: link enrichment sends only the submitted URL to Jina Reader (`docs/ai-and-privacy.md`).

Project communications stay owned and project-scoped. Subscription operational groups and importance are canonical; renewal dates remain explicit rather than inferred from live billing providers.

## Product and design rules

Design for “calm operational intelligence” through the approved macOS-native operational-cartography system: a graphite desktop, an app window inset 20 px vertically and 30 px horizontally, 224 px translucent dark sidebar, 52 px toolbar, compact white modules, system UI typography, tabular figures, and restrained semantic macOS accents. Desktop window chrome is an OwnDashboard presentation device, not an Apple mark. Search before creating; reuse semantic tokens and shared components; never add filler media, fake UI, glow, generic decorative gradients, sparkles/metrics, nested-card walls, or a second icon system. Gradients are limited to the graphite desktop, primary control, and avatar treatment. Preserve restrained motion, reduced-motion support, and EN/CS parity. Validate long content, non-happy paths, mobile widths, keyboard flow, and WCAG 2.2 AA behavior.

Brand-media production starts with current primary provider research for at least three low-cost or free generators. Compare real cost/free quota, output rights, watermark, privacy/retention, formats, quality fit, and credential requirements. Select and document the safest viable provider, but do not register, purchase, expose credentials, or upload private data without owner authorization. Preserve authentic `/dev-preview` screenshots, never generate UI, and leave media deferred without placeholders if no provider qualifies.

## Project workflows

Use these local skills when applicable:

- `.claude/skills/own-dashboard-product/SKILL.md`
- `.claude/skills/own-dashboard-design-system/SKILL.md`
- `.claude/skills/own-dashboard-brand-media/SKILL.md`
- `.claude/skills/own-dashboard-visual-qa/SKILL.md`
- `.claude/skills/own-dashboard-release/SKILL.md`
- `.claude/skills/dneskai-post-content/SKILL.md` — binding: what a DNESKAi slide and caption may never show (no sources slide, credits, page counts or text about sources; headline-only first slide; at most 10 hashtags)

Narrow agents live in `.claude/agents/`; executable command playbooks live in `.claude/commands/`.

## Shared skills

Four skills in `.claude/skills/` are vendored verbatim from upstream and kept
identical across every repository. Each carries an `UPSTREAM.md` with its
source, pinned commit, and license — re-vendor rather than hand-editing them.

- **`task-observer`** — invoke at the **start of every task-oriented session**,
  before producing deliverables. It records corrections and workflow friction in
  an observation log so they can become skill improvements later. Its log lives
  outside the repo; `.claude/observations/` is git-ignored.
- **`stop-slop`** — apply to every piece of prose that ships: documentation,
  `NEEDED.md` entries, UI copy, commit bodies, and pull-request descriptions.
- **`ui-ux-pro-max`** — consult before visual or interaction decisions. Query
  the bundled database with
  `python3 .claude/skills/ui-ux-pro-max/scripts/search.py "<query>" --domain <domain>`
  (domains: `ux`, `style`, `color`, `typography`, `product`, `chart`, `gsap`).
  It is generic advice. **This repository's own design contract always wins**
  where the two disagree — never let a generic recommendation override a
  documented product invariant.
- **`find-skills`** — use when a capability might already exist as an
  installable skill instead of hand-rolling one. Its `npx skills` commands need
  network access; fall back to working directly when that is unavailable.

## Session routine & markdown conventions

This repo follows a shared markdown contract (see the `session-start`,
`session-end`, and `markdown-checkup` skills under `.claude/skills/`):

- **`NEEDED.md`** — owner/agent action items. Each task:
  `- [ ] **Title** — desc. [imp:1-5] [owner:me|ai] [time:30m] [kind:K]`, where
  `[kind:K]` is one of `setup` `deploy` `legal` `content` `decision`.
- **`about-project.md`** — project summary + the tech stack.
- **`scaling.md`** — cost & scaling only (renamed from `stack-and-scaling.md`).
- **`monetization.md`** — how the project could earn (options table).

At session start, check `NEEDED.md` for `[owner:ai]` tasks that can now be done;
at session end, update `NEEDED.md` (finished + newly-needed owner items).

## Validation and Git

Run `npm run lint`, `npx tsc --noEmit`, `npm run test`, `npm run build`, and `npm run test:e2e`; use `/dev-preview` for deterministic visual/axe checks. Report exact results only. During large work, inspect Git first, preserve unrelated changes, create coherent imperative commits, and never push unless explicitly requested. The Git workflow block in the shared `session-end` skill does not override this rule. Merging to `main` deploys to Vercel production. Definition of done includes business logic, RLS/privacy, responsive/a11y states, localization, tests/build, docs, media provenance/deferment, and a known clean implementation state.

## Current integration scope (28 September 2026)

The existing Finance features are sufficient. Preserve working connections and data, but do not revive unfinished bank, business-data, usage-billing or email integration rollouts. NEEDED.md contains only necessary unfinished work; completed items, optional ideas and decisions belong in reports, not the action list.
