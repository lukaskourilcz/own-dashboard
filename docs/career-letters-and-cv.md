# Cover letters and CV

Added 13 December 2026 at the owner's request. Cover letters and CV are the second and third sections of the Career group, after [Dev jobs](career-workspace.md). Neither calls a model. CV calls no Google API. The repository is public: tests and `/dev-preview` use synthetic letters, companies and document ids only, and the owner's letters, CV content and document links stay in his database.

## Cover letters

`/cover-letters`, Motivační dopis in Czech. The owner keeps the letters he wrote here and composes new ones from their paragraphs.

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

`cover_letters` holds the title, company, role, language (`en` or `cs`), text, sent date, tags and an optional `saved_position_id`. The policies are own-only, and a letter can point only at the owner's own saved offer. When Mark as applied removes a saved offer, its letters keep their text and lose the link (`on delete set null`). Mark as applied writes `sent_on` on the letter that went out, unless the letter already has one. It fills the letter's placeholders from the offer, and when an offer without a company leaves `{company}` or `{firma}` in the letter, it asks for the company before it saves. Dev jobs reads only the ids and offer links of letters, never their text. See [Career pipeline](career-pipeline.md).

## CV

`/cv`, Životopis in Czech. The CV versions are the owner's own copies in Google Docs, one card per role with English and Czech side by side.

Each version has:

- **Open in Google Docs**: the document's `/edit` address in a new tab;
- **Download PDF**: Google's `/export?format=pdf` address in a new tab, which works through the owner's Google sign-in in that browser;
- **Edit** and **Remove**. Remove asks first and removes only the link; the document stays in Google Docs.

A missing language shows **Add English** or **Add Czech**, which opens the dialog with the role and language set and the cursor in the link field.

The dialog takes a role of up to 80 characters, the language, a Google Docs link and an optional note of up to 500 characters. Only `docs.google.com/document/d/<id>` links are accepted, with or without an account segment such as `/u/0/`; the stored form is always `https://docs.google.com/document/d/<id>/edit`. A role is the same role whatever its case and spaces, and each role can have one English and one Czech version. The dialog lists Google's **Make a copy** page (`/copy`) for every existing version, the usual start of a new role or language.

These are plain browser navigations. The dashboard sends nothing to Google, reads no document and stores only the link and the note.

The CV links that used to sit in Settings are gone from Settings. When the old preference still holds a Google Docs link that no version uses, the CV section offers **Add it as a version**.

`cv_versions` holds the role, language, link, note and sort order, with own-only policies and one row per owner, folded role and language.

## Migration

`20261213205804_cover_letters_and_cv_versions.sql` adds both tables. It only adds; nothing is dropped or rewritten. Until it is applied, both sections show a load failure with Try again, and Dev jobs works without letter links. See the [migration guide](migration-guide.md).

## Exports

The career and professional exports include `cover_letters` and `cv_versions`. `cover_letter_templates` stays in both exports and in the database, though no screen uses it.
