# Changelog

What shipped in OwnDashboard, newest first, one dated entry per release.

`src/lib/changelog.ts` is the source of truth for these entries and this file is
generated from it, so edit the module and regenerate — `tests/lib/changelog.test.ts`
fails when the two disagree. Publish a new entry at least every two weeks, with one
authentic `/dev-preview` capture per feature (see `media/changelog/README.md`).
A feature without a capture yet carries no image at all; never stand in a
placeholder or generated screenshot.

## 2026-12-14 — Cover letters catch more mentions of another company, and Career dates applications by the Prague day

### Shipped

- **Dev jobs shows Fullstack, Frontend or AI offers** — A toggle above the offers switches between three tracks: Fullstack, Frontend and AI, each with its number of offers. The list keeps its order, an empty track says so, and the dashboard remembers your choice. The track is read from the title: AI, ML, LLM or agent roles are AI, React, Vue or frontend roles are Frontend, and the rest, backend roles and React or Vue next to Node too, are Fullstack. A title that only uses AI as a way of working, such as "AI-assisted Frontend Developer", stays with its role. When the guess is wrong, the Track select on the offer moves it, and a line above the list says where it went. Home still shows the first five offers of all tracks.

- **Three universal letters, in English and Czech** — Cover letters opens with a Universal letters block: one letter for Fullstack, one for Frontend and one for AI, each in English and Czech, put together from the letters you sent. Open, copy or edit each one, or create it when it is missing; the editor starts with the track and language set. Write {company} and {role} (or {firma} and {pozice}) where they go. When you compose a letter or mark an offer as applied, the universal letter of the offer's track comes first (a letter saved with the offer still wins in Mark as applied), named "Universal: AI", with the company and role filled in. It never counts as a sent letter, so it stays ready for the next offer.

- **Edit your CV in the dashboard and download it as a PDF** — A CV card now has Open and Download PDF instead of the Google Docs link. Open shows the CV in a large dialog: the form on the left in print order, and on the right the PDF page exactly as it downloads, with Edit and Preview tabs on a phone. The PDF keeps the layout of your Google Docs CV: A4, the same margins, sizes, colours, header with photo and bar, dash bullets, dates flush right and a justified summary, with lines breaking where Google Docs breaks them. The letters are Roboto and Fira Sans. A line under the title says whether the CV still fits on one page and, when it does not, which section runs onto page 2 and about how many lines to cut. Save never overwrites a change made elsewhere, unsaved changes stay in the browser tab and are offered again when you reopen the CV, Save as new version starts another role or language from what you see, and a new version starts from the empty template or a copy. The LinkedIn and GitHub rows take your own icon: upload a PNG, JPEG or WebP up to 2 MB, and a transparent background stays transparent on the page. The PDF is made in your browser; nothing goes to Google, and the Google Docs link stays as an optional reference.

- **The other-company warning finds more names** — The warning that a new letter still names another company now also catches possessive forms such as "Northwindův", names declined from a final vowel such as "v Alze" or "v Notinu", and companies named with ordinary words such as Air Bank, Home Credit, Seznam.cz or T-Mobile. Those count only where they are written as a name or as a web address ("na seznam.cz"), so "seznam funkcí" or "mobile app" raises no warning. Every name of a company counts, so Packeta (Zásilkovna) is found as "Packeta" and as "Zásilkovna", and a short brand such as DHL or SCS is found without "IT Services" or "Software". An English letter is checked for the name as written, so "Fortune 500" is not Fortuna. Every public company name in the job research is found when a letter writes it.

### Fixes

- Cover letters: a paragraph from a letter to Make or Seznam keeps "Make no mistake" or "Make sure" at the start of a sentence, also after a quote, a bracket, a dash or a lettered item, instead of turning it into "{company} no mistake".
- Mark as applied: letters for "Seznam.cz" or "Kiwi.com" show up on offers from Seznam or Kiwi, and k.s., s.p. and S.A. count as legal forms like s.r.o.
- Mark as applied and Update accept today between midnight and 1 a.m. (2 a.m. in summer), so an application is no longer dated a day early.
- Mark as applied keeps the offer's score in the note when the score was stored only as the chance.
- Mark as applied asks for the company when the offer has none and the chosen letter still holds {company}, and saves once it is typed or another letter is picked.
- Update: when a save moves an application out of the chosen stage, focus goes to the Sent applications heading instead of the page.

## 2026-12-13 — Design studio makes text carousels for Instagram and Threads from a pasted story; Career splits into Dev jobs, Cover letters and CV

### Shipped

- **Design studio: a story becomes a carousel** — A new section under Work. Paste a story and it is split into slides over a photo, in the look of your own posts: a cover with a big title and a text slide with a dark band. You edit every slide, download the pictures and post them yourself. The studio calls no model and posts nothing. A carousel has up to 20 slides in 4:5, 3:4 or 1:1 and is saved as you type.

- **A paste is read the way it was meant** — The dialog shows the split while the story is still in it: how many slides, at what text size, and what does not fit. Text from a mail or a PDF has its wrapped lines joined into paragraphs and its hyphenated words put back together, while a poem, a chat or a list keeps its lines; you can overrule the guess. Markdown headings open a new slide, bold and italic stay, and a line of three dashes starts a slide where you want one. A short first line becomes the cover title and a second one the subtitle. Slides come out evenly full, a date or a name is never cut from its sentence, and 20,000 characters split in about a tenth of a second.

- **Lines break by the Czech rules** — No line ends in a one-letter preposition or conjunction, a number stays with its unit, a date, a title with its name and an abbreviation stay whole, as the language institute's guide asks. On top of that the studio keeps longer prepositions off line ends wherever the text allows it, and the last line of a paragraph never holds a single word. Pasted text gets Czech quotes, dashes, the ellipsis and the spaces dates and abbreviations need. Titles and pull quotes break by sense.

- **An editor built for long texts** — A strip of slides with ticks, drag to reorder and a grid of all slides; the text of one slide or of all of them in one column. Bold, italic, underline, strike and highlight from the toolbar or the keyboard. A long paste into a slide flows on to new slides, two buttons move a sentence to the next slide or back, Backspace at the start of the text joins two slides, and text a slide cannot hold is passed on through the rest of the carousel. Find and replace, undo and redo, a list of slides to fix and a sheet of shortcuts (press ?). Edits save on their own, and a carousel changed in another window or on another device is never written over without asking. Seven ready-made looks, or your own fonts, colours, band and sizes for one slide, the ticked slides or the whole carousel.

- **Photos on every slide, some slides or one** — Upload your own photos or search Pexels. A photo goes on every slide, on the ticked slides or on one slide, with its own position, zoom, darkening, blur and black and white. A new carousel starts with a photo found for your words.

- **A grid with the centre lines, and downloads of any slides** — A grid with both centre lines, the thirds and rulers lies over the preview, with a button under it to hide or show it; it is never drawn into a download. Download all slides, the ticked ones or the open one as PNG or JPG. Several slides come as one ZIP with the caption as a text file, after a check for overflowing slides, missing photos and caption limits. The caption tab counts characters for Instagram and Threads and shows where the feed folds the text.

- **You choose how many slides a story gets** — Above the story field sits Number of slides. On Automatic the studio picks the number from the text size, as before. With a number of your own (1 to 19, the cover is not counted) the text is spread evenly over that many slides. It keeps its size while it fits: the band grows first and the text gets smaller only after that, and the preview says so. The same choice is in the editor: Split the text again on the Carousel tab, and Change the number beside the slide count above the strip. A forced break still starts a slide, a sentence is never cut to make up the number, and Undo brings the old slides back.

- **Load a revised story into a carousel** — Load the text again, at the top of the Text tab and on the Carousel tab, takes a whole new version of the story into a carousel you already made. You choose the number of slides and see the split as in the new carousel dialog. The text on the slides is replaced; the look, the photos on each slide, the caption and the cover stay, and the cover title is not repeated when the story starts with it. Undo brings the old slides back. Both story dialogs can also read the story from a .txt or .md file.

- **The text size you asked for comes back** — When a low number of slides makes the text smaller, the carousel remembers the size you asked for. The next split, Load the text again included, goes back to it once the text fits, also in a carousel you open again later and after Undo. The question before a split says which size it will try, and a size you set by hand on the Carousel tab becomes the new one.

- **One dark on the cover** — The band under the title and the box under the subtitle now share one colour and one opacity and are drawn as one shape, so a cover no longer shows two different darks. The cover follows the carousel's band opacity (90 % in the default look; it was a fixed 72 %, so existing covers get darker). A Band opacity slider under the subtitle on the cover's Text tab sets it for the cover alone, with a button back to the carousel's value. The handle, the slide number and the swipe arrow take their slide's band colour and opacity too.

- **A closing slide with the book and the audiobook** — Add closing slide, above the strip, ends a carousel with your book cover and audiobook cover, a line under them ("Available on all platforms" by default) and the shops and apps that sell the book. Turn shops on by name, or upload a logo file for any of them; white plates keep every logo readable. The background is made from the colours of your covers, in the style you pick: Glow, Gradient, Mist, Blurred cover or One colour. Other colours gives the same style in other colours, and the slide can also show its photo or the band colour. A book photographed on a white background comes without it: you check the cut before the picture is uploaded and can keep it as it is. The closing slide always stays last, whatever you add, move, split or load again, and a new one copies the covers and shops of your last closing slide, so you upload them once.

- **Credits, font sizes and cover positions on the closing slide** — The closing slide has a second line, under the shop logos, and "Available on all platforms" now starts there. The line under the covers starts empty and is drawn smaller, made for credits such as "napsala: Eva Vzorová | čte: Adam Vzor"; when it takes two lines, the bar stays at the end of the first. The heading and both lines each have a font size from 60 % to 160 %, and a long line still shrinks to fit. A slider in each cover's row moves the book cover or the audiobook cover left or right, as far as the side margins; where they overlap, the audiobook lies on top. Closing slides you made before keep their look; a new one copied from them starts with their line under the logos.

- **Instant photos and your logo** — The cover can show up to three of your photos above the title, each in a white instant print frame with a note written by hand in blue or black ballpoint or black marker. You can also put your logo on the slides in white, in black, or on Auto, which picks whichever reads better, always on a transparent background. Each slide can show or hide it and give it its own colour on its Look tab. Photos, logo and title never overlap, and anything that had to shrink is flagged before you download.

- **Career in three sections, Dev jobs first** — Career is now a group in the sidebar with three sections: Dev jobs, Cover letters and CV. Dev jobs opens on the offers you have not applied for yet, best chance first, with your sent applications below them. Each offer has one letter button, Mark as applied and Dismiss. Adding an offer from a link, dismissed offers and the research, job boards and companies sit under More. Home's five offers follow the same order.

- **Cover letters: your letters, and new ones made from them** — Cover letters keeps the letters you wrote. Paste one with Add a letter, search them, filter by language, and open, copy, edit or delete them. Letters saved with your applications and offers join the list with one click. Compose a new letter, or Write letter on an offer in Dev jobs, lists the paragraphs of your letters in the offer's language, closest role first. Add single paragraphs or a whole letter, put them in order and edit them. The old company and role are replaced with the new ones, and a warning names any other company the letter still mentions. Nothing is written for you and no model is called. A saved letter shows on its offer in Dev jobs as Letter (1), and an unfinished one waits in the tab until you continue or discard it.

- **Mark as applied with the letter you sent** — Mark as applied lists your letters for the offer first, then the ones for the same company, then the Google Drive link. The letter you pick is saved with the application and marked as sent on that day.

- **CV in English and Czech side by side** — CV shows one card per role with the English and the Czech version, each with Open in Google Docs and Download PDF. A missing language has its own Add button, and the dialog links Google's Make a copy page for every version you have. The dashboard keeps only the links and calls no Google API. The CV links moved here from Settings.

### Fixes

- Design studio: cover titles and pull quotes keep a number with its unit and a preposition with its word when they are set in capitals.
- Design studio: ranges (5–10 km, 1 500–2 000 Kč), sums in millions (2 mil. Kč), prices per unit (299 Kč/měsíc) and seconds at the end of a paragraph stay on one line with their unit.
- Design studio: a web or e-mail address with a hyphen is left whole, a line never starts with -li, never runs past the measure behind a repeated hyphen and never cuts an emoji in half.
- Design studio reads pasted text more carefully: words a PDF divided at line ends are joined, a page from a document no longer gets paragraph breaks it never had, a mail with a greeting is still read as a mail, and verse, a chat or a list typed in lower case stays one paragraph per line.
- Design studio: underlined headings, nested lists, quoted blocks, code written in ticks, ">90 %", emoticons, italics around emoji and hashtags, "C#" in a heading, links with brackets, file names with dimensions and quotation marks after a colon come out as written.
- Design studio: a cover you put at the end of a carousel stays there when the text is split again, and the opening cover stays first even behind an empty slide.
- Design studio: Split the text again and Change the number are off while the slides hold no text, so a split no longer answers with 0 slides or breaks the editor.
- Design studio: a long paste in the outline is cleaned and flows on to new slides as in the slide's own field, a paste into a paragraph that runs over slides keeps it one paragraph, and the caret lands right after the pasted text.
- Design studio: Replace all no longer cuts a text that would get too long; it leaves that field alone and says how many matches it skipped.
- Design studio: two slides that both have a pull quote are not joined, so no quote is lost, and a split with the caret between the two stars of bold no longer leaves stray stars.
- Design studio: a line under the title that stays in the story because you typed your own subtitle keeps its end mark and its formatting.
- Design studio: a heading no longer stands alone on a slide; it stays with the text under it.
- Design studio: a long paste with no blank lines splits about ten times faster, and a story with more forced breaks than slides keeps its text size instead of dropping to 22 px.
- Design studio: bold, italic or highlight across a long cut sentence keeps its style, a bold abbreviation or date no longer ends a sentence, and italics closed at a sentence start leave no stray stars.
- Design studio: a link or a row of characters longer than a slide holds is cut into pieces, so the carousel can be saved, and a pasted row of thousands of = or * signs no longer slows the split or leaves backslashes.
- Design studio: the note that a slide has no text is red on the Text tab too, as it is in the slides to fix and the download check.

## 2026-12-10 — Links get a public page; growth plans get a section, daily tasks on Home and reminders from Muse; Career reads like an application tracker; devShark posts rotate black, white and green; Muse proposals come back as finished DNESKAi posts

### Shipped

- **Muse reminds you of the growth plan tasks every day** — Muse can now read the growth plans' tasks for a day, which of them you ticked and how far each plan has got, and remind you every morning and evening. She only reads; you still tick the tasks in the Growth plans section or on Home. Before the plans start on 11 December, Home already shows the first day's tasks.

- **A public page with your links** — The link library has a public page at /odkazy that works without signing in, so you can send it to friends. It is laid out like the Links section: one card per category in up to four columns, each link with its logo and a green dot when it is fully free, yellow when it is partly free and red when it is paid only. Visitors filter by words, category and pricing, sort by name or newest, and open a description with one click or all of them at once. A link shows there only once it has a public description, a separate text that says what the tool is and never which project uses it. Links about adult and AI companion products stay private. The Links section has a button that opens the page, and search engines are asked not to index it. Links to GitHub projects show the project's or organization's logo instead of GitHub's, and sites Google has no icon for show their own.

- **Growth plans with daily tasks on Home** — The two 21-day plans to the end of 2026, your Threads profile and devShark, have their own section under Planning. Each plan shows what it should prove, its targets, the decision table for 31 December and every day from 11 to 31 December with tasks to tick off. Home lists today's tasks from both plans in the order of the day, and says how many earlier tasks are still unticked. The numbers the plans ask you to record are not stored here yet.

- **Career as a pipeline** — Career navigation now runs in the order of the search: Researched roles, Open positions, Saved, Applications to send and Sent applications. Documents and Career links sit in a second group. Sent applications open with one counted stage filter (Applied, Interviewing, Offer, Rejected, Withdrawn) and one line of response numbers where eight stat tiles used to be. Each application starts with a company monogram, carries a stage dot and says whether its cover letter is on Google Drive, stored as text or missing.

- **Documents: CVs and cover letters in one place** — The former letters tab is now Documents. It links both CVs and lists the cover letter of every sent application and every prepared position with its date, so a missing letter is visible at a glance. The list filters by where the letter lives, and a stored letter opens in place. The draft letter and the templates stay below it.

- **Morning proposals from Muse become rendered drafts** — Each DNESKAi proposal that Muse (Janice in the code) sends in the morning now becomes a post without a click: the article's photos are collected, the slides and caption are written and the images rendered. The draft waits in review at a time after 23:00 and takes no publishing slot. The plan never approves or publishes it; you post it by hand.

- **Muse reads the finished posts back** — The same endpoint and token now answer a drafts request: for each proposal its state (received, generating, ready or failed with a reason) and, once ready, the caption, the hashtags and the slide images as links that work for 24 hours. With MARKETING_JANICE_CALLBACK_URL set, a ready post is also pushed to that address once. docs/janice-dneskai-bridge.md has the request and answer examples.

- **Three grounds across the devShark profile** — Every devShark Instagram post up to 11 December went out white. Concepts were written alternately white and black, the plan fills the Instagram slot and the Threads-only slot in turn, so Instagram always drew a white one. The plan now gives each Instagram post its ground in publish order: black, white, green, white, green, black, green, black, white, then again. A post never has the ground of the post before it or of the post above it in the three-column grid. All slides of a post share its ground, a post can be green, and a white closing slide carries the green logo. Posts already published stay as they are; scripts/data/2026-12-10-devshark-backgrounds.sql sets the ground of the posts planned from 12 December.

## 2026-11-06 — Career searches the Czech market; DNESKAi makes every post in Spotlight and pauses new topics

### Shipped

- **Career for Prague and remote work from Czechia** — Career no longer looks at Oslo. Researched roles lists 98 live frontend, fullstack and AI integration roles at 77 companies, found on Czech job boards, LinkedIn and employer job boards, each scored against the lukaskouril.dev profile. Career links holds 132 official Czech careers pages next to your own links, and Check for new offers also reads ten Prague employers' job boards. The Show Czech Career contents setting is gone; history from the Oslo search stays visible.

- **Every DNESKAi post in Spotlight** — New and regenerated posts are made in the Spotlight kit, and the Design Lab offers Spotlight as the only kit to switch to. A post already saved in another kit keeps it and its approval until you move it to Spotlight.

- **New DNESKAi topics paused** — No new night is collected, scouting proposes nothing and proposed news topics no longer expire, so the topics waiting for review stay as they are. Your own topics, approvals and the posts already on their way continue. Náměty says so; DNESKAI_NEW_TOPICS_ENABLED=true resumes.

## 2026-10-23 — DNESKAi gets a design lab, a smaller workspace and the next phase behind switches

### Shipped

- **Six design kits and stricter post rules** — The Design Lab offers six kits for every post: Editorial, Bold, Explainer, Magazine, Ticker and Spotlight, picked by keys 1 to 6. Spotlight can add a round inset picture to the cover. Every kit follows the post rules: the first slide shows only its headline, no slide shows page counts, picture credits or a sources slide, and the caption carries no sources and at most 10 hashtags. A post whose slot has passed can still be edited, and "Publish now" sends an approved post straight away.

- **A DNESKAi workspace with four tabs** — The tabs are Dnes ke schválení, Kalendář, Příspěvky and Zdroje. Errors and costs, the Instagram account, topic recovery and keyboard shortcuts open from the ⋯ menu. Cards show their state as a background tint, dates read DD/MM, and the review tab has Instagram, Threads and LinkedIn sub-tabs, the last two disabled until an account is connected. Zdroje lists the Instagram profiles and websites the pipeline reads. Every project workspace dropped its page header; the toolbar breadcrumb carries the context.

- **Topics first, keyword DMs and Reels, all off until switched on** — Built and merged, each behind its own switch that stays off until the owner turns it on: a Náměty list where the owner approves working titles before anything is generated; nightly scouting, FACT or HYPE checks and titling that fill it; a comment keyword and DM message per post, with a comment watcher and webhook that send one private reply per matching comment; and Reels rendered from the approved slides with a track from the music library or a trending Instagram sound. They need the 23 prepared migrations pushed first.

### Fixes

- CI installs ffprobe in seconds instead of sometimes hanging until the check job timed out.
- The Design Lab's decision tests freeze the browser clock only after Home unloads, which removed an intermittent hydration error.

## 2026-09-28 — IG TIPS meet the marketing calendars

### Shipped

- **Tips know which plans apply them** — Each IG TIPS card now says which marketing plans apply the tip and how often, as in "Applied in devShark ×12, DNESKAi ×3", and each count opens that calendar filtered by the tip. The counts come live from the devShark and DNESKAi calendar documents in the quorum repository, read through the server-side GitHub connection and never stored; a calendar that cannot be read is named with the reason. A "Not yet applied" chip lists the tips no plan uses, and `/ig-tips?q=<title>`, the link the calendars use, opens IG TIPS with that tip's card expanded.

  ![IG TIPS with the topic chips followed by a "Not yet applied 3" chip, a line reading "Marketing plans: devShark (5 entries), DNESKAi (1 entry)", and the card "Plan a month of posts around two topics" ending with "Applied in devShark ×3, DNESKAi ×1"; the carousel tip below it reads "Applied in devShark ×1".](media/changelog/2026-09-28-ig-tips-plans.png)

- **A marketing week in the Work overview** — A read-only Marketing card beside Weekly planning lists the next seven days across the marketing calendars: date, time, project, platform, kind, title and status, each linking to the entry in its calendar. Before a plan starts it counts down to the launch (devShark and DNESKAi start on Sunday 4 October) and lists the pre-launch items due that week, overdue ones marked. Empty weeks and unreadable calendars say so.

  ![The Work overview's Marketing card: "Marketing starts Thu 8 Oct · in 10 days · DNESKAi", two pre-launch items with an Overdue and Planned badge, then Mon 28 Sep and Wed 30 Sep with devShark entries on Threads and Instagram marked Queued, Drafted and Planned, links to open the devShark and DNESKAi calendars and a disabled "Check the calendars again" button.](media/changelog/2026-09-28-marketing-week.png)

- **IG TIPS export by topic** — "Copy IG tips to JSON / Markdown" selects all tips, chosen topics or chosen tips, groups them by topic and has no price filter any more, since tips carry no pricing. Every tip in the export names its topic and card text as `tip_group` and `tip_summary`, so a plan generator can read it directly.

## 2026-09-26 — IG TIPS, Tools from the repositories and the Own or Freelance switch

### Shipped

- **IG TIPS** — The tips saved from Instagram Reels and from research left Links for a Library section of their own, grouped by topic: content ideas, formats and editing, platforms and reach, growth and retention, pricing and monetization, research and testing, design and web, AI cost, quality and safety, and operations and career. A card has no icon and says in two to four plain sentences what the tip is and how to use it; the research notes, the sources and the projects it helps sit under Details. Topic chips and search narrow the list, and a link still moves into IG TIPS from its editor.

  ![IG TIPS: a search field, topic chips for All topics, Content ideas, Formats & editing, Platforms & reach, Growth & retention and Ungrouped, and a count of 5 of 5 tips. Under Content ideas, the card "Plan a month of posts around two topics" explains the tip in three sentences, names an Instagram Reel as its source and own-dashboard as its project, and ends with Details, Open original, Edit and Delete as plain text; the Formats & editing group follows with a longer tip from example.com.](media/changelog/2026-09-26-ig-tips.png)

- **Tools fill themselves from the repositories** — Tools reads each active project's `about-project.md`, its Tech stack and Third-party libraries, or the runtime dependencies in `package.json` when that file lists nothing, through the server-side GitHub connection. Every tool appears once with the projects that use it and is marked as detected, and a tool the owner added by hand gains a line naming those repositories instead of a second entry. A repository that cannot be read says why. Nothing is stored and no model is called.

  ![Found in repositories, 8 tools read from 4 of 9 active projects. Next.js is listed once for DNESKAi, own-dashboard and boardlessAI and marked auto-detected from package.json and about-project.md; React, Resend, Sentry, sharp, Stripe, TanStack Query and Vite follow, each with the projects that list it. The Check the repositories again button is disabled in the preview.](media/changelog/2026-09-26-tools.png)

- **Own or Freelance from Settings** — Settings → Active projects gives every active project an Own or Freelance control beside its switch. A change moves the project across the Freelance divider in the sidebar, in the Projects table and in the Money split at once, without a reload, and a failed save puts it back and says so.

  ![Settings, Active projects: nine of nine projects active, each row with an Own or Freelance control and a switch. DNESKAi, own-dashboard, devShark, boardlessAI, Design Lab, GoVIRAL and Recipe box app are Own; Acme customer portal and Harbor Bakery website are Freelance, and the sidebar lists those two under a Freelance divider.](media/changelog/2026-09-26-settings-engagement.png)

### Fixes

- The freelance divider reads "Freelance" instead of "Freelance — hired".

## 2026-09-25 — Tools, project links, Competition, payment matching and weekly planning

### Shipped

- **Own and freelance projects** — Projects lists the owner's own products first and freelance client work behind a "Freelance — hired" divider, from one field, `projects.engagement`. DNESKAi, devShark and boardlessAI carry their new names while their earlier slugs keep old links working, and a GitHub repository is matched by its id, so a rename updates the project instead of adding a second one.

  ![Projects: the sidebar lists DNESKAi, own-dashboard, devShark, boardlessAI, Design Lab, GoVIRAL and Recipe box app, then a "Freelance — hired" divider above Acme customer portal and Harbor Bakery website; the page shows the monthly cost donut and a table that opens with DNESKAi, own-dashboard, devShark and boardlessAI, each with its summary and repository.](media/changelog/2026-09-25-projects.png)

- **Portfolio registry and venture subsections** — The daily projects are materialized from a code-level registry, so a repository shows up in Projects even when the GitHub allow-list predates it. Design Lab and GoVIRAL are rows of their own under boardlessAI, each with its own workspace, and the registry never renames a project or changes its engagement.

- **Links a project uses, prompt kinds and Tools** — Every project workspace lists the library links it really uses, each with a role and a note, and link cards say which projects use them. Prompts are grouped by the kind of job and linked to the resources an agent should open, and the copy preview fills in the project and its links. Tools lists the links in use, what each does and how it helps each project. Nothing here calls a model.

- **Career and Opportunities load on request** — Career and Opportunities make no request until **Check for new offers** is pressed, and the daily job scrape is gone. Inbox and References left the navigation and still open by URL.

- **Competition** — Each project keeps its competitors with a score, useful features, social content, pricing model and the lessons taken from them, editable in a dialog and reachable from a project workspace tab.

  ![Competition grouped by project in registry order, with filters for project, type and review date, a count of two competitors of which one needs a refresh, and TLDR AI under DNESKAi marked direct and scored 5 of 5.](media/changelog/2026-09-25-competition.png)

- **Development finance in the Money overview** — Money reports recurring commitments, paid invoices, the unallocated remainder and a twelve-month timeline, split between own projects and client work. A subscription is split across projects by share and a paid invoice inherits that split, so nothing has to be guessed.

  ![Development finance in the Money overview: 2 806,05 Kč recurring per month, split 80% to own projects, 15% to client work and 4% unallocated, a warning that two subscription amounts are unchecked against an invoice, and a twelve-month committed-versus-paid bar chart above by-project and by-vendor donuts.](media/changelog/2026-09-25-development-finance.png)

- **Staged transaction rules** — The single-keyword auto-category is replaced by a rule list: conditions over description, account, amount, date and direction, ten operators, three stages and least-specific-first ranking inside a stage, with actions that write category, project, subscription or description. The editor shows how many transactions a rule matches before anything is applied, and the same engine files rows from bank sync, CSV import and a retroactive apply. The old table stays as the rollback path.

- **Invoice payment matching** — Incoming payments are paired with issued invoices on variable symbol and amount, inside the invoice's own rounding tolerance and with no model involved. Every leftover carries a reason and can be linked by hand, and the variable symbol is captured at ingest from both the bank feed and CSV. Whether a Czech bank sends that symbol as a structured field or only inside the message text is not yet known from a real account.

- **Company registers behind the client form** — An IČO fills a client's legal name and address from the Czech economic-subject register, and a DIČ can be checked against VIES. The verdict is cached against the exact number it was obtained for, so editing the VAT id invalidates it instead of carrying an answer for a different one, and a member state that does not answer is recorded as unavailable rather than as a negative. The invoice buyer block shows the stored verdict and flags a registered name that differs from the one on the invoice. Neither service needs credentials.

- **One interface in front of bank sync** — `bank_connections` was shaped around GoCardless and did not model the ninety-day PSD2 consent lapse at all, so a lapse only surfaced when a sync happened to run. A provider interface and a single registry now sit in front of three adapters: GoCardless, whose behaviour is unchanged, Fio with a per-user read-only token, and Enable Banking. A Fio token is one person's bank credential, so it is stored service-role-only with no policy at all and never appears in a response body. Only the GoCardless path has ever run against a live account: Fio's HTTP path is untested and Enable Banking raises a typed unavailable error instead of pretending to connect.

- **Cron heartbeats** — A cron that stops firing reports nothing, because nothing runs. A successful run now pings an outbound push monitor and stamps its own `last_success_at`, so freshness shows beside each cron's cost with no external service involved. A cron with no heartbeat URL is unmonitored and says so rather than implying a health it cannot know. The alerting half needs a push monitor hosted somewhere; this app does not host one, so nothing alerts yet.

- **A guided weekly planning flow** — The weekly review's six textareas became five steps: last week's calendar time split into client, own-project and admin work, the daily-focus tasks actually finished, what carries forward, next week's objectives, and a summary that still holds the legacy free-text lists. The split is a whole-word, diacritic-insensitive match on organization and project names, and the number of events that named neither is always on screen. Only aggregates are stored — no event title, location or attendee. With Google Calendar disconnected the step says so and offers the relink button instead of a fabricated split.

- **A career pipeline board with contacts** — Applications have a stage board beside the list, a contact name and address per application, and follow-up dates. The recruiter or hiring manager used to live in the free-text notes, which meant it could not be shown on a card or exported as a column; it now uses the same pair `client_opportunities` already models. The email check is format validation — nothing in an application ever contacts an address.

- **Competitor review freshness** — A competitor reviewed more than ninety days ago, or never reviewed, is labelled rather than silently trusted. The review date sits in the always-visible metadata and a filter narrows the list to what needs a refresh.

- **Confirmed subscription amounts** — Development finance separates a figure read from an invoice from one inferred from a renewal notice. `amount_confirmed_on` records the check, the editor clears it the moment the amount, currency or cycle changes, and Money prints how much of the recurring total still rests on an unconfirmed figure.

### Fixes

- The parent check in the `projects` insert and update policies compared a parent with itself, so no project with a parent could be saved. It now checks the row being written.
- The Competition tab can be hidden in Settings; the stored-preference check had no room for it, and the earlier check still allowed the removed Operations tab while rejecting Scaling and Monetization.
- A weekly review opened between midnight and the UTC offset hour on a Monday keyed to the previous Sunday, because `mondayKey` built a local Monday and then read the UTC date off it. It now formats in local time like `todayKey`; a row written in that window keeps its Sunday date and is still exported.
- The Links library can merge one category into another, and category names that collapse to the same key are flagged as likely duplicates.
- Subscription vendor notes recorded during the import are readable in the app, and quarterly billing joined the supported cycles.
- Inactive subscription rows on Home use muted text instead of reduced opacity, which the mobile accessibility scan had flagged for contrast.
- The payment-matching cron is registered daily rather than hourly, because the recorded Vercel plan cannot fire more often. The matcher is idempotent, so a paid plan changes the schedule string and nothing else.

## 2026-09-16 — Reviewed Ideas and pricing-filtered link exports

### Shipped

- **Reviewed Ideas and pricing-filtered link exports** — The resource library gained reviewed Ideas, a tighter link taxonomy and exports that can be filtered by pricing model.

### Fixes

- Ideas reconcile against the current resource library instead of the original seed list.

## 2026-09-11 — Resource library, freelance profiles and Drive-backed applications

### Shipped

- **Searchable resource library** — Links are browsable as expandable cards with search, so a saved resource can be found without scrolling the whole list.

- **Freelance profiles and proposal tracking** — Opportunities gained an own-only platform directory with editable profile and service drafts, proposal text, document links and a platform-filtered response rate. A draft never implies a published external account or a sent proposal.

- **Prepared applications connected to Drive** — Career links each prepared position to its posting and its Google Drive letter, records a sent snapshot atomically, keeps progress history and reports first replies, follow-up dates and cohort response statistics.

## 2026-09-07 — Career rebuilt around job matching

### Shipped

- **Match scoring and tailored letters** — Career was redesigned around an explicit, comparable match score per listing and application letters written for the specific position, with selected leads and letter guidance alongside them.

  ![Career's open positions beside one listing's detail: a senior React role at Ecomail.cz scored 88% stack overlap, the six matched skills listed, GraphQL named as the single gap, and the note that overlap is not a hiring probability.](media/changelog/2026-09-07-career-matching.png)

- **A saved stage before applying** — A position can be saved before it becomes an application, so the pipeline separates interest from a letter that was actually sent.

### Fixes

- Live job pages are given longer to respond before a listing is treated as gone.
