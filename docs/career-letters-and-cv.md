# Cover letters and CV

Added 13 December 2026 at the owner's request. Cover letters and CV are the second and third sections of the Career group, after [Dev jobs](career-workspace.md). Neither calls a model. CV calls no Google API. The repository is public: tests and `/dev-preview` use synthetic letters, companies, CVs and document ids only, and the owner's letters, CV content, photo and document links stay in his database and storage.

## Cover letters

`/cover-letters`, Motivační dopis in Czech. The owner keeps the letters he wrote here and composes new ones from their paragraphs.

### Universal letters

Since 14 December 2026 (owner request) the section opens with **Universal letters / Univerzální dopisy**: one letter for each track of Dev jobs (Fullstack, Frontend, AI) in English and in Czech, six in all. Each shows its language, word count, last change and first lines, with **Open**, **Copy** and **Edit**, or **Create** when it is missing. Create opens the editor with the track and language set and the title filled in ("Universal letter: AI, CZ"). A universal letter has a title, tags and text only: no company, role, offer or sent date, and its language stays fixed. Write `{company}` and `{role}` (or `{firma}` and `{pozice}`) where the company and role go.

A universal letter is never listed among the letters below, never counted in their number and never marked as sent. Where it helps:

- The composer lists the universal letter of the offer's track in the letter's language first and opens it, named "Universal: AI". For another company the typed role picks the track.
- Mark as applied lists the universal letters of the offer's track first, the one in the offer's language first, as "Universal: AI, EN". It picks one when the offer has no letter in Cover letters, no Drive letter and no letter saved with the offer, sends it with the placeholders filled in from the offer and leaves it unsent, ready for the next offer. The check for another company's name works as for every letter.

The dashboard does not write these letters. The first six were put together from the owner's own sent letters and inserted straight into the database after the migration; he edits them here. Their text is never in the repository, which holds only the synthetic preview letters.

### The list

The letters show newest change first, each with its title, language, the day it was sent or Not sent, and the offer it was written for. A title made of the company and role is not repeated under itself. Search matches every word in the title, company, role, tags and text, case and accents ignored. A filter shows all letters, English only or Czech only. A letter opens in full with Copy, Edit and Delete; Delete asks first.

**Add a letter** takes a pasted letter: title, company, role, language, offer, sent date, tags and text. The title follows the company and role until the owner types his own. The form checks what the database checks: a title of 1 to 200 characters, a text of 1 to 20,000, at most 20 tags, and a sent date not in the future.

**Letters stored with applications and offers** lists, read only, the texts saved with sent applications and saved offers before this section existed. **Add to my letters** copies one into the list; the original stays where it was.

### Compose a new letter

**Compose a new letter**, or **Write letter** on an offer in Dev jobs, opens the composer in three steps:

1. **For whom**: an offer not applied for yet, or another company and role typed by hand, and the language. The language is guessed from the offer's description: Czech when characters with Czech diacritics make up at least 3% of its letters, else English. The owner can change it.
2. **Paragraphs**: the paragraphs of his letters and stored letters in that language, grouped by letter. Letters whose role shares words with the target role come first, then the newest. A paragraph that appears in several letters is listed once, with the number of letters it is in. **Add** takes one paragraph, **Use whole letter** takes them all. **From your portfolio** adds the public portfolio paragraphs from `src/lib/jobs/letter-helper.ts`, the ones matching the offer first; it opens by itself only when there is no letter in that language. Search narrows the paragraphs.
3. **Your letter**: the chosen paragraphs, each editable, with move up, move down and remove. Moving keeps focus on the same control of the moved paragraph, and every change is announced.

A paragraph taken from an old letter gets that letter's company and role replaced by placeholders, whole words only, and the placeholders are filled with the target. The company is replaced only where it is written as a name, capitalised or exactly as the company writes it, so "make" stays a verb in a letter to Make. A company named with an ordinary word (Make, Seznam) that starts a sentence, a line, a bullet, a dash or a numbered or lettered item, also after a closing quote or bracket or a quote opened after a colon, is replaced only when the text goes on like a name ("Make is", "Make's", "Make,", "Seznam je"), so "Make no mistake" and "Make 3 changes" keep their first word. `{company}` and `{firma}` become the company, `{role}` and `{pozice}` the role. A placeholder without a value stays visible with a warning. A check names any other company the letter still mentions, with the paragraph. It looks for the most specific word of each name of a company as a whole word. In a Czech letter the word also takes a Czech case or possessive ending, so "Clipsteru" and "Clipsterův" are caught too, and a name ending in -a, -o or -e is matched by its stem with an ending ("v Alze", "do Alzy", "v Notinu"), while the bare stem alone ("twist" for Twisto) is not. An English letter is checked for the name as written, so "good fortune" and "Fortune 500" are not Fortuna. A name made only of generic or ordinary words (Air Bank, Home Credit, Seznam.cz, T-Mobile Czech Republic) is looked for as the whole name, without a country such as "Czech Republic" at its end, and counts only where it is written as a name or as its web address: "Air Bank", "v Seznamu" and "na seznam.cz" are companies, "my home office" and "seznam funkcí" are not. Such a name also counts without the generic words at its end when a brand of up to three capitals remains, written in those capitals: "V DHL" is DHL IT Services and "At SCS" is SCS Software, while "Gen Z" is not Gen Digital and "UX research" is not UX Studio. A description in brackets that starts in lower case, such as "(klient z bankovnictví)", is left out. Every other name in brackets, every name in a list in brackets and every name around a "·" counts on its own, so Packeta (Zásilkovna) is found as "Packeta" or "Zásilkovna", CNC (Czech News Center) as "CNC" or "Czech News Center", and ABUGO (Smartsupp, Reservio, Shopsys) by any of the four. A place in brackets, such as "(Praha)", is no name, and a letter to one name of a company is not warned about its other names. Every public company name in `src/lib/jobs` is found when a letter writes it as it is written. The word count and both checks update as the owner types.

**Copy letter** copies the result with a blank line between paragraphs. **Save as new letter** saves it to the list, linked to the offer, titled with the company and role, or with the day ("Letter 13 Dec 2026") when both are empty. Dev jobs then shows **Letter (1)** on that offer.

Unfinished work is kept in the browser tab (`sessionStorage`, key `od.coverLetterDraft`), for the composer and for the add and edit form. Leaving the section and coming back shows "You have an unfinished letter" with Continue and Discard. Leaving a changed form asks before discarding it. Opening a form without changing it keeps an older draft.

### Data

`cover_letters` holds the title, company, role, language (`en` or `cs`), text, sent date, tags, an optional `saved_position_id` and, for a universal letter, `universal_track` (`fullstack`, `frontend` or `ai`). A universal letter has an empty company and no sent date, and the database keeps one per owner, track and language. The policies are own-only, and a letter can point only at the owner's own saved offer. When Mark as applied removes a saved offer, its letters keep their text and lose the link (`on delete set null`). Mark as applied writes `sent_on` on the letter that went out, unless the letter already has one. It fills the letter's placeholders from the offer, and when an offer without a company leaves `{company}` or `{firma}` in the letter, it asks for the company before it saves. Dev jobs reads only the ids and offer links of letters, never their text. See [Career pipeline](career-pipeline.md).

## CV

`/cv`, Životopis in Czech. Since 14 December 2026 (owner request) each CV version holds the CV itself, and the owner edits it and downloads it as a PDF in the dashboard. One card per role shows English and Czech side by side.

### Cards

A version with a CV shows **Open** and **Download PDF**. Download PDF makes the saved CV into a PDF in this browser, without opening the editor, and names the file `CV - <role> - EN.pdf` or `CV - <role> - CZ.pdf`. When the photo or a header icon does not load, it names what is missing and asks before making a PDF without it (**Download anyway**); pressing Download PDF again tries the load again. A version without content yet (one added from a Google Docs link before the editor existed) shows "No content yet" and **Edit**. A stored CV the app cannot read shows a note and Open only. Each version also has **Details** (role, language, Google Docs link and note; a version without content keeps its link, because the link is all it holds) and **Remove**, which asks first and removes the CV from the dashboard; an original in Google Docs stays there. A missing language shows **Add English** or **Add Czech**.

**Add a CV** takes a role of up to 80 characters, the language, where the CV starts from (the empty template, or a copy of another version that has content) and an optional Google Docs link and note. **Create and open** saves the version and opens it in the editor. A role is the same role whatever its case and spaces, and each role can have one English and one Czech version. The Google Docs link is a reference only ("Original in Google Docs"): only `docs.google.com/document/d/<id>` links are accepted and the stored form is `https://docs.google.com/document/d/<id>/edit`.

### Editor

Open shows a large dialog: the form on the left in the order the CV prints, and on the right the PDF page exactly as it downloads, drawn from the same bytes. Phones get **Edit** and **Preview** tabs and the actions at the bottom. Above both, a status line says whether the CV still fits on one A4 page and how many lines are left; when it does not, it names the section that runs onto page 2 and about how many lines to cut. It also warns about a header line or a job line too wide for its place, about characters the CV fonts cannot print and about a photo or a LinkedIn or GitHub icon that could not be loaded.

The form has the header (photo, name, two headline lines, e-mail, phone, location, website, LinkedIn and GitHub, each link with its printed text and its address) and the sections in print order. A section has its heading, printed exactly as typed, and its entries: paragraphs, jobs (company, role, place, dates and bullet points), schools (name, dates and a description) or skill groups. Sections, entries and bullets move up and down and can be removed; every change is announced to a screen reader and focus stays on the moved item. In a bullet, Enter adds the next bullet and Backspace in an empty bullet removes it. A list stops at the most the CV allows (12 bullets in a job, 20 entries in a section, 15 skill groups, 10 sections): its Add button turns off and says so. A link inside a paragraph or bullet is written as `[text](https://address)`. The photo takes JPEG, PNG or WebP up to 10 MB; the browser scales it to at most 1200 px and stores a JPEG in the private `cv-assets` bucket, and the CV crops it to the photo box from the centre. The LinkedIn and GitHub rows each take the owner's own icon (the repository ships no logos): PNG, JPEG or WebP up to 2 MB, scaled to at most 256 px and stored as a PNG that keeps a transparent background, drawn 15 pt square before the link; without one the PDF leaves the icon space empty.

**Save** (also Ctrl+S or Cmd+S) stores the CV. It saves only over the version that was opened: when the CV changed somewhere else in the meantime, the editor says so and offers to save over it or load the saved one. A save that fails keeps every change on screen. Fields with an error are marked and Save, Download PDF and Save as new version move to the first one; a list with too many items counts as such a field. **Download PDF** in the editor downloads what is on screen, unsaved changes included, and asks first when a picture did not load. **Save as new version** creates a version for another role or language from what is in the editor. Closing with unsaved changes asks first. Unsaved changes are also kept in the browser tab (`sessionStorage`, key `od.cvDraft.<id>`), and reopening the version offers Continue or Discard. A draft is kept even when a field in it still has an error (the editor marks it). A continued draft saves against the version it was made from, so a save made on another device since then shows the conflict instead of being replaced.

A version without content opens on **Start this CV**: the empty template or a copy of another version. Nothing is saved until Save. A stored CV that does not pass the format check opens read only, lists what is wrong and offers **Copy stored content**.

### The PDF

The PDF has the layout of the owner's Google Docs CV: A4, 2 cm side margins, the header with the photo, name, headline, contacts and the bar, dash bullets, dates flush right and a justified summary. The layout is computed in `src/lib/cv-layout/` (line breaking, justification, page breaks and the fit status) and drawn with `@react-pdf/renderer` 4.9.2, pinned exactly, in `src/components/career/cv-pdf/`. The text stays real text with real links, and the four fonts are embedded. The letter-spacing of the text that wraps (summary, bullets, skills) is fitted so that lines break where they break in Google Docs. The letter-spacing of the one-line rows (header, job and school lines, dates) is fitted on the word positions of the Google Docs export, and each header slot starts at the x the export uses. Measured against the six exports, every line breaks at the same word and starts within 0.42 pt of the original, across and down the page. `tests/lib/cv-fidelity.local.test.tsx` renders CVs kept outside the repository for that comparison.

A CV can also carry Google Docs fidelity overrides, which the form does not show and keeps on every save: a section heading's size (`titleSizePt`), line height (`titleLineHeight`) and space before (`titleSpaceBeforePt`), the skills text size (`fontSizePt`) and a job's space after each bullet (`bulletSpaceAfterPt`). The Czech CVs use them where their Google Docs spacing differs from the English ones.

The letter shapes come from Roboto and Fira Sans, because Helvetica Neue and Trebuchet MS cannot ship in a public repository. The fonts sit in `public/cv/fonts/` with their OFL licences and load only when the editor opens or a card downloads (about 950 KB):

- `roboto-300.ttf`, `roboto-400.ttf`, `roboto-700.ttf`: static instances of `ofl/roboto/Roboto[wdth,wght].ttf` from github.com/google/fonts (commit `97b86ff6f36da243cc5de16185f9e82eebec2970`), cut with fonttools 4.60.2 `varLib.instancer wght=<300|400|700> wdth=100 --static --update-name-table`;
- `fira-sans-600.ttf`: `ofl/firasans/FiraSans-SemiBold.ttf`, unchanged;
- `roboto-OFL.txt` and `fira-sans-OFL.txt`: the licences, unchanged.

`public/cv/fonts/SOURCES.txt` records the source addresses and the SHA-256 of every file. The PDF engine compiles WebAssembly and reads the fonts as `data:` addresses, so the security policy allows `'wasm-unsafe-eval'` (JavaScript `eval` stays forbidden) and `data:` in `connect-src` (`next.config.ts`).

### Privacy

The dashboard sends nothing to Google and calls no model. The PDF is made in the browser; the CV goes only to the owner's database and his photo and icons only to the private `cv-assets` bucket (`<owner id>/<uuid>.jpg` for the photo, `.png` for an icon, own-only policies). The repository is public: never commit his CV content, name, contact details, employers, dates, document ids or links, photo or icons. Tests and `/dev-preview` use the synthetic Alex Example CV (`src/lib/demo/cv-sample.ts`) and draw its photo and icons in code. His six CVs are imported once by the lead after the migration and a backup, from files kept outside the repository.

The CV links that used to sit in Settings are gone from Settings. When the old preference still holds a Google Docs link that no version uses, the CV section offers **Add it as a version**, a version without content that keeps the link as its reference.

### Data

`cv_versions` holds the role, language, the CV as JSON in `content`, the optional Google Docs link, the note and the sort order. `readCvContent` in `src/lib/cv-content.ts` checks the content (schema version 1, the field limits, at most 100,000 bytes) before every save and after every read; the database checks that it is an object with a numeric `schemaVersion` and at most 200,000 bytes. Every row has content or a link. The policies are own-only, with one row per owner, folded role and language.

## Migration

`20261213205804_cover_letters_and_cv_versions.sql` adds both tables. It only adds; nothing is dropped or rewritten. Until it is applied, both sections show a load failure with Try again, and Dev jobs works without letter links.

`20261214144505_cv_versions_content.sql` adds `cv_versions.content`, makes the Google Docs link optional (a row needs content or a link) and adds the private `cv-assets` bucket (JPEG and PNG up to 5 MB) with own-only read and upload policies. It only adds and relaxes; no row changes. Apply it before the app that uses it is deployed. See the [migration guide](migration-guide.md).

`20261214190920_career_tracks.sql` adds `saved_job_positions.track` and `cover_letters.universal_track`, each null or one of `fullstack`, `frontend`, `ai`, and a unique index on owner, universal track and language. It only adds; every existing row keeps a null track. The app reads `universal_track` with every letter, so apply it before the app is deployed; until then Cover letters shows a load failure.

## Exports

The career and professional exports include `cover_letters` and `cv_versions`. `cover_letter_templates` stays in both exports and in the database, though no screen uses it.
