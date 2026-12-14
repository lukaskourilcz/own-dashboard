import { createClient } from "@/lib/supabase/client";
import { foldName } from "@/lib/jobs/research";
import type { LetterLanguage } from "@/lib/jobs/letter-helper";
import { isOfferTrack, offerTrack, type OfferTrack } from "@/lib/jobs/tracks";
import type { JobApplication, SavedJobPosition } from "@/lib/types";

/**
 * Cover letters (owner request, 13 December 2026): the letters the owner wrote, and new ones composed in the browser
 * from their paragraphs. No model is called anywhere here; every word comes from the owner's own letters or the
 * public portfolio paragraphs in `src/lib/jobs/letter-helper.ts`.
 */

export type { LetterLanguage };

export type CoverLetter = {
  id: string;
  title: string;
  company: string;
  role: string;
  language: LetterLanguage;
  body: string;
  saved_position_id: string | null;
  sent_on: string | null;
  tags: string[];
  created_at: string;
  updated_at: string;
  /**
   * Set on a universal letter (20261214190920): the one letter for this track and language, kept with an empty
   * company and no sent date. It is offered first for an offer of its track and never counts as sent.
   */
  universal_track?: OfferTrack | null;
};

/** Only which offers have letters, for Dev jobs, without the bodies. */
export type CoverLetterLink = Pick<CoverLetter, "id" | "saved_position_id" | "updated_at">;

export type CoverLetterInput = Pick<CoverLetter, "title" | "company" | "role" | "language" | "body" | "saved_position_id" | "sent_on" | "tags">
  & { universal_track: OfferTrack | null };

export const COVER_LETTER_READ_LIMIT = 500;
export const COVER_LETTER_BODY_MAX = 20000;
export const COVER_LETTER_TITLE_MAX = 200;
export const COVER_LETTER_FIELD_MAX = 200;
export const COVER_LETTER_TAGS_MAX = 20;
/** Mark as applied lists at most this many letters for one offer. */
export const OFFER_LETTER_LIMIT = 20;
const COLUMNS = "id,title,company,role,language,body,saved_position_id,sent_on,tags,created_at,updated_at,universal_track";

/** The owner's letters, newest change first. Own-only RLS decides what is visible. */
export async function fetchCoverLetters(): Promise<CoverLetter[]> {
  const { data, error } = await createClient()
    .from("cover_letters")
    .select(COLUMNS)
    .order("updated_at", { ascending: false })
    .limit(COVER_LETTER_READ_LIMIT);
  if (error) throw error;
  return (data ?? []) as CoverLetter[];
}

/** Which saved offers have letters: ids only, so Dev jobs never pulls the bodies. */
export async function fetchCoverLetterLinks(): Promise<CoverLetterLink[]> {
  const { data, error } = await createClient()
    .from("cover_letters")
    .select("id,saved_position_id,updated_at")
    .not("saved_position_id", "is", null)
    .order("updated_at", { ascending: false })
    .limit(COVER_LETTER_READ_LIMIT);
  if (error) throw error;
  return (data ?? []) as CoverLetterLink[];
}

type OfferForLetters = Pick<SavedJobPosition, "id" | "company" | "title" | "track">;

/**
 * The letters Mark as applied offers for one offer: the universal letters of the offer's track, then the ones
 * written for it, then the ones for the same company (folded the way applications are matched), newest first, at
 * most twenty. A database filter cannot fold accents and legal suffixes, so the company match reads only ids and
 * company names, and the texts of the matches after.
 */
export async function fetchLettersForOffer(offer: OfferForLetters): Promise<CoverLetter[]> {
  const client = createClient();
  const company = foldName(offer.company);
  const [linked, names, universal] = await Promise.all([
    client.from("cover_letters").select(COLUMNS).eq("saved_position_id", offer.id).order("updated_at", { ascending: false }).limit(OFFER_LETTER_LIMIT),
    company
      ? client.from("cover_letters").select("id,company").order("updated_at", { ascending: false }).limit(COVER_LETTER_READ_LIMIT)
      : Promise.resolve({ data: [], error: null }),
    // At most one per language.
    client.from("cover_letters").select(COLUMNS).eq("universal_track", offerTrack(offer)).limit(2),
  ]);
  if (linked.error) throw linked.error;
  if (names.error) throw names.error;
  if (universal.error) throw universal.error;
  const linkedRows = (linked.data ?? []) as CoverLetter[];
  const universalRows = (universal.data ?? []) as CoverLetter[];
  const known = new Set(linkedRows.map((letter) => letter.id));
  const ids = ((names.data ?? []) as Pick<CoverLetter, "id" | "company">[])
    .filter((letter) => !known.has(letter.id) && foldName(letter.company) === company)
    .map((letter) => letter.id)
    .slice(0, OFFER_LETTER_LIMIT);
  if (ids.length === 0) return offerLetterChoices([...universalRows, ...linkedRows], offer);
  const same = await client.from("cover_letters").select(COLUMNS).in("id", ids);
  if (same.error) throw same.error;
  return offerLetterChoices([...universalRows, ...linkedRows, ...((same.data ?? []) as CoverLetter[])], offer);
}

/** Whether a letter is a universal letter (it has a track). */
export const isUniversalLetter = (letter: Pick<CoverLetter, "universal_track">): boolean => isOfferTrack(letter.universal_track);

/** The universal letters of one track, the given language first. */
export function universalLetters(letters: readonly CoverLetter[], track: OfferTrack, language?: LetterLanguage): CoverLetter[] {
  return letters
    .filter((letter) => letter.universal_track === track)
    .sort((a, b) => Number(b.language === language) - Number(a.language === language) || a.language.localeCompare(b.language));
}

/** What Mark as applied lists for an offer: the universal letters of its track, then `lettersForOffer`. */
export function offerLetterChoices(letters: readonly CoverLetter[], offer: OfferForLetters): CoverLetter[] {
  return [...universalLetters(letters, offerTrack(offer)), ...lettersForOffer(letters, offer)];
}

/** Linked letters first, then the same folded company, newest first, each once. Universal letters are left out. */
export function lettersForOffer(letters: readonly CoverLetter[], offer: Pick<SavedJobPosition, "id" | "company">): CoverLetter[] {
  const company = foldName(offer.company);
  const seen = new Set<string>();
  return letters
    .filter((letter) => !isUniversalLetter(letter))
    .filter((letter) => letter.saved_position_id === offer.id || (!!company && foldName(letter.company) === company))
    .sort((a, b) => Number(b.saved_position_id === offer.id) - Number(a.saved_position_id === offer.id) || b.updated_at.localeCompare(a.updated_at))
    .filter((letter) => {
      if (seen.has(letter.id)) return false;
      seen.add(letter.id);
      return true;
    })
    .slice(0, OFFER_LETTER_LIMIT);
}

/** Inserts a letter, or updates the one with `id`. Returns the stored row. */
export async function saveCoverLetter(input: CoverLetterInput, id?: string): Promise<CoverLetter> {
  const table = createClient().from("cover_letters");
  const query = id ? table.update(input).eq("id", id) : table.insert(input);
  const { data, error } = await query.select(COLUMNS).single();
  if (error || !data) throw error ?? new Error("no-data");
  return data as CoverLetter;
}

export async function deleteCoverLetter(id: string): Promise<void> {
  const { error } = await createClient().from("cover_letters").delete().eq("id", id);
  if (error) throw error;
}

/** Records the day a library letter went out with an application. A letter sent before keeps its first date. */
export async function markLetterSent(id: string, sentOn: string): Promise<void> {
  const { error } = await createClient().from("cover_letters").update({ sent_on: sentOn }).eq("id", id).is("sent_on", null);
  if (error) throw error;
}

/* Pure helpers ------------------------------------------------------------------------------------------------- */

/** Lower case without diacritics, for search and comparison. */
export function foldText(value: string): string {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

/** A paragraph with its whitespace folded, so the same paragraph in two letters counts once. */
export function paragraphKey(value: string): string {
  return foldText(value).replace(/\s+/g, " ").trim();
}

/**
 * A letter's paragraphs: split at blank lines, trimmed, empty pieces dropped. A letter written with single line
 * breaks (two or fewer blank-line pieces but five or more lines) is split at every line break instead.
 */
export function splitParagraphs(body: string): string[] {
  const text = body.replace(/\r\n?/g, "\n");
  const pieces = text.split(/\n[ \t]*\n/).map((piece) => piece.trim()).filter(Boolean);
  const lines = text.split("\n").map((line) => line.trim()).filter(Boolean);
  return pieces.length <= 2 && lines.length >= 5 ? lines : pieces;
}

/** Paragraphs back into one letter, one blank line between them. */
export function joinParagraphs(paragraphs: readonly string[]): string {
  return paragraphs.map((paragraph) => paragraph.trim()).filter(Boolean).join("\n\n");
}

export function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

export type PlaceholderValues = { company: string; role: string };

const PLACEHOLDER = /\{(company|firma|role|pozice)\}/gi;

/** `{company}` and `{firma}` become the company, `{role}` and `{pozice}` the role; empty values leave them as they are. */
export function fillPlaceholders(text: string, values: PlaceholderValues): string {
  return text.replace(PLACEHOLDER, (whole, name: string) => {
    const value = /^(company|firma)$/i.test(name) ? values.company.trim() : values.role.trim();
    return value || whole;
  });
}

/** The placeholders still in the text, each once, as written in lower case. */
export function unfilledPlaceholders(text: string): string[] {
  return [...new Set([...text.matchAll(PLACEHOLDER)].map((match) => match[0].toLowerCase()))];
}

const CZECH_LETTERS = /[ěščřžýáíéůúťďňĚŠČŘŽÝÁÍÉŮÚŤĎŇ]/g;
/** Measured on the owner's letters: English ones 0.3 to 0.7 % (names, signature), Czech ones 9.8 to 12.2 %. */
const CZECH_SHARE = 0.03;

/** Czech when Czech letters with diacritics are at least 3 % of all letters, else English; null without letters. */
export function guessLetterLanguage(text: string): LetterLanguage | null {
  const letters = text.match(/\p{L}/gu)?.length ?? 0;
  if (letters === 0) return null;
  const czech = text.match(CZECH_LETTERS)?.length ?? 0;
  return czech / letters >= CZECH_SHARE ? "cs" : "en";
}

const isWordChar = (char: string | undefined) => !!char && /[\p{L}\p{N}]/u.test(char);

/** The text folded character by character, with the original index of every folded character. */
function foldWithMap(text: string): { folded: string; map: number[] } {
  let folded = "";
  const map: number[] = [];
  for (let index = 0; index < text.length; index++) {
    const piece = foldText(text[index]);
    for (let inner = 0; inner < piece.length; inner++) {
      folded += piece[inner];
      map.push(index);
    }
  }
  return { folded, map };
}

/** Every whole-word occurrence of `needle` in `text`, case and accents ignored, as original [start, end) ranges. */
function wholeWordRanges(text: string, needle: string): [number, number][] {
  const target = foldText(needle).replace(/\s+/g, " ").trim();
  if (!target) return [];
  const { folded, map } = foldWithMap(text);
  const ranges: [number, number][] = [];
  let from = 0;
  for (;;) {
    const at = folded.indexOf(target, from);
    if (at < 0) break;
    const end = at + target.length;
    if (!isWordChar(folded[at - 1]) && !isWordChar(folded[end])) ranges.push([map[at], map[end - 1] + 1]);
    from = at + 1;
  }
  return ranges;
}

/** A company name used as a name: capitalised, or written exactly as the company writes it ("iQuest"). */
const isNameUse = (found: string, name: string) => /^\p{Lu}/u.test(found) || found.replace(/\s+/g, " ") === name.replace(/\s+/g, " ");

/**
 * Text before a position where any word is capitalised: the start of the text or a line, a sentence (also after a
 * closing quote or bracket, as in `"ship it." Make` or `(I did.) Make`), a quote opened after a colon or semicolon, a
 * bullet or dash, or a numbered or lettered item ("1.", "a)").
 */
const STARTS_SENTENCE = /(?:^|[.!?…]["'“”‘’»)\]]*\s+|[:;]\s+["'“„‚«]|\n)[ \t]*(?:(?:[-*•●▪◦‣\u2013\u2014]|\d+[.)]|[a-z][.)])[ \t]+)?["'“„‘‚«(]*$/u;
/**
 * Text after a word that reads as a name: a possessive, anything but a lower-case word or a number ("Make 3 changes"
 * is a verb), or "is", "has", "je", "má".
 */
const CONTINUES_AS_NAME = /^(?:['’]s(?![\p{L}\p{N}])|\s*(?:$|[^\s\p{Ll}\p{N}])|\s+(?:is|was|has|je|má|byl|byla|bylo)(?![\p{L}\p{N}]))/u;

/**
 * Whether a hit of the company in a letter is the company. A capitalised ordinary word at the start of a sentence, a
 * line or a bullet ("Make no mistake") is a name only when the text goes on like one ("Make is", "Make's", "Make,").
 */
function isCompanyUse(text: string, [start, end]: [number, number], company: string): boolean {
  if (!isNameUse(text.slice(start, end), company)) return false;
  if (distinctiveWord(company) !== null || !STARTS_SENTENCE.test(text.slice(0, start))) return true;
  return CONTINUES_AS_NAME.test(text.slice(end));
}

/**
 * The source letter's own company and role as placeholders, so a paragraph taken from an old letter names the new
 * company. Only exact whole words, accents ignored. The role matches in any case; the company only where it is
 * written as a name, so "make" stays a verb in a letter to Make, and "Make no mistake" keeps its first word. Declined
 * Czech forms ("Clipsteru") stay, and the other-company check finds them.
 */
export function templatize(text: string, source: PlaceholderValues, language: LetterLanguage): string {
  const names = { company: language === "cs" ? "{firma}" : "{company}", role: language === "cs" ? "{pozice}" : "{role}" };
  const needles = (["company", "role"] as const)
    .map((kind) => ({ kind, value: source[kind].trim(), placeholder: names[kind] }))
    .filter((item) => item.value.length > 0)
    // The longer name first, so a role that contains the company name is replaced whole.
    .sort((a, b) => b.value.length - a.value.length);
  let result = text;
  for (const needle of needles) {
    const ranges = wholeWordRanges(result, needle.value)
      .filter((range) => needle.kind === "role" || isCompanyUse(result, range, needle.value));
    for (const [start, end] of ranges.reverse()) result = result.slice(0, start) + needle.placeholder + result.slice(end);
  }
  return result;
}

/** Words that name many companies, so they do not identify one. */
const GENERIC_COMPANY_WORDS = new Set([
  "labs", "studio", "studios", "systems", "software", "solutions", "technologies", "technology", "tech", "group",
  "digital", "consulting", "services", "international", "global", "company", "analytics", "data", "cloud", "czech",
  "praha", "prague", "europe", "holding", "media", "works", "apps", "platform", "it",
]);

/**
 * Ordinary English and Czech words a letter uses that are also the specific part of some company names. Measured on
 * the 199 public company names in `src/lib/jobs` (Alma Career, Air Bank, T-Mobile, Seznam.cz, Košík.cz, Česká národní
 * banka, Digitální a informační agentura and others), plus Software Mind. A name made only of such words is checked
 * as the whole name written as a name.
 */
const COMMON_LETTER_WORDS = new Set([
  "career", "bank", "banka", "home", "credit", "make", "mind", "center", "republic", "republika", "czechia", "partners",
  "research", "interactive", "entertainment", "scientific", "algorithmic", "soft", "link", "linear", "student",
  "heroes", "brands", "holdings", "recruiter", "operator", "integrator", "phrase", "ruby", "technologie",
  "mobile", "agency", "agentura", "news", "kosik", "seznam", "mapy", "ceska", "ceske", "cesko", "narodni", "komercni",
  "ceskoslovenska", "obchodni", "pojistovna", "digitalni", "informacni", "direct", "nice", "resistant", "outreach",
  "auto", "pure", "storage", "televize",
]);

/** A company name without a description in brackets that starts in lower case: "Manpower IT (klient z bankovnictví)". */
const withoutDescription = (company: string) => company.replace(/\(\s*\p{Ll}[^)]*\)/gu, " ");

/**
 * The word that identifies a company in a letter: its longest specific word of four or more letters, leaving out a
 * description in brackets. Null when the name has only generic or ordinary words (Gen Digital); the check then looks
 * for the whole name instead.
 */
export function distinctiveWord(company: string): string | null {
  const specific = foldName(withoutDescription(company))
    .split(" ")
    .filter((word) => word.length >= 4 && /[a-z]/.test(word) && !GENERIC_COMPANY_WORDS.has(word) && !COMMON_LETTER_WORDS.has(word));
  if (specific.length === 0) return null;
  return specific.reduce((longest, word) => (word.length > longest.length ? word : longest));
}

/**
 * Czech endings after a company name, folded: the cases (Northwindu, Northwindem, Northwindě, Northwindovi) and the
 * possessive and adjective forms (Northwindův, Northwindovou, Northwindové, Northwindových).
 */
const CZECH_NAME_ENDINGS = "(?:a|u|e|i|y|em|ou|ovi|ech|um|ami|uv|ova|ovo|ovu|ovou|ove|ovy|ovych|ovym|ovymi|ovem)?";
/** After the stem of a name ending in -a (Alza): Alza, Alzy, Alze, Alzu, Alzou. After -ia (Economia): Economie, Economii. */
const FEMININE_ENDINGS = "a|y|e|u|ou|o";
const SOFT_FEMININE_ENDINGS = "a|e|i|u|o";
/** After the stem of a name ending in -o or -e (Notino, Oracle): Notinu, Notina, Notinem, Oraclu, Notinův, Notinova. */
const NEUTER_ENDINGS = "o|e|a|u|i|em|ovi|uv|ova|ovo|ovu|ovou|ove|ovy|ovych|ovym|ovymi|ovem";

/**
 * A folded word of a company name with the Czech endings a Czech letter gives it. A name ending in -a, -o or -e drops
 * that vowel and needs an ending, so Alza matches "Alze" and "Alzy" and Twisto matches "Twistu", while "twist" alone
 * does not. A stem ending in k, g or h also takes -ce or -ze, as "banka" becomes "bance". An English letter has the
 * name as written ("Fortune 500" is not Fortuna); its possessive ("Alza's") matches too, as the name ends before "'s".
 */
function wordPattern(word: string, language: LetterLanguage): string {
  if (language === "en" || word.length < 3) return word;
  const stem = word.slice(0, -1);
  const last = word.at(-1);
  if (word.length >= 4 && last === "a") {
    const softened = /[kg]$|[^c]h$/.test(stem) ? `|${stem.slice(0, -1)}${stem.endsWith("k") ? "c" : "z"}e` : "";
    return `(?:${stem}(?:${stem.endsWith("i") ? SOFT_FEMININE_ENDINGS : FEMININE_ENDINGS})${softened})`;
  }
  if (word.length >= 4 && (last === "o" || last === "e")) return `${stem}(?:${NEUTER_ENDINGS})`;
  return `${word}${CZECH_NAME_ENDINGS}`;
}

/** Country words after a brand: a letter names "O2" or "T-Mobile" without "Czech Republic". */
const COUNTRY_WORDS = new Set(["czech", "republic", "republika", "czechia", "cesko", "ceska", "cz"]);

/**
 * What the check looks for in a letter: folded words in a row, whether they count only when written as a name, and
 * the capitals a short brand must be written in ("DHL").
 */
type CompanyNeedle = { words: string[]; asName: boolean; exact?: string };

/** Abbreviations a developer's letter uses on their own, so never a short brand: "UX" of UX Studio, "AI" of AI Labs. */
const COMMON_ABBREVIATIONS = new Set(["ai", "api", "app", "bi", "crm", "dev", "erp", "hr", "it", "ml", "qa", "seo", "sql", "ui", "ux", "web"]);

/**
 * A name without the generic words at its end, as a letter shortens it: "Air Bank" of Air Bank Group, "DHL" of DHL IT
 * Services, "SCS" of SCS Software. A single word counts only as a brand of up to three letters written in capitals,
 * and only in those capitals, so "Gen" of Gen Digital, "Ruby" of Ruby Labs and "UX" of UX Studio stay words.
 */
function shorterName(part: string, words: readonly string[]): CompanyNeedle | null {
  const shorter = [...words];
  const isGeneric = (word: string) => GENERIC_COMPANY_WORDS.has(word) || COUNTRY_WORDS.has(word);
  while (shorter.length > 1 && isGeneric(shorter[shorter.length - 1])) shorter.pop();
  if (shorter.length === words.length) return null;
  if (shorter.length > 1) return { words: shorter, asName: true };
  const written = part.match(/[\p{L}\p{N}]+/gu)?.find((word) => foldText(word) === shorter[0]);
  if (!written || written.length > 3 || /\p{Ll}/u.test(written) || !/\p{Lu}/u.test(written) || COMMON_ABBREVIATIONS.has(shorter[0])) return null;
  return { words: shorter, asName: true, exact: written };
}

/**
 * The names one company goes by: the name, every name in brackets and every name around a "·". "Packeta (Zásilkovna)"
 * is Packeta and Zásilkovna, "ABUGO (Smartsupp, Reservio)" is ABUGO, Smartsupp and Reservio.
 */
function companyNames(company: string): string[] {
  return withoutDescription(company)
    .split(/[()]/)
    .flatMap((part, index) => (index % 2 === 1 ? part.split(",") : [part]))
    .flatMap((part) => part.split("·"));
}

/** Whether every folded word is a generic word or a country, as in "(Praha)" or "(Czech Republic)". */
const onlyGenericWords = (words: readonly string[]) => words.every((word) => GENERIC_COMPANY_WORDS.has(word) || COUNTRY_WORDS.has(word));

/**
 * For every name of the company, its distinctive word, in any case. A name made only of generic and ordinary words
 * (Air Bank, Home Credit, Seznam.cz) is looked for as the whole name instead, without country words at its end, and
 * counts only where it is written as a name, so "my home office" is not Home Credit and "seznam" is a list. So CNC
 * (Czech News Center) is "CNC" or "Czech News Center", and Microsoft (GitHub) is "Microsoft" or "GitHub". Such a
 * name also counts without its generic words at the end ("DHL" of DHL IT Services). A name of generic words and
 * places only ("Northwind (Praha)") is left out when the company has another name.
 */
function companyNeedles(company: string): CompanyNeedle[] {
  const needles = companyNames(company).flatMap((part): (CompanyNeedle & { generic: boolean })[] => {
    const word = distinctiveWord(part);
    if (word) return [{ words: [word], asName: false, generic: false }];
    const words = foldName(part).split(" ").filter(Boolean);
    while (words.length > 1 && COUNTRY_WORDS.has(words[words.length - 1])) words.pop();
    if (words.join("").length < 2) return [];
    const shorter = shorterName(part, words);
    return [{ words, asName: true, generic: onlyGenericWords(words) }, ...(shorter ? [{ ...shorter, generic: false }] : [])];
  });
  const specific = needles.filter((needle) => !needle.generic);
  return (specific.length > 0 ? specific : needles).map(({ words, asName, exact }) => ({ words, asName, exact }));
}

/** Whether `inner` appears in `outer` as whole words, both folded and space separated. */
const hasWords = (outer: string, inner: string) => ` ${outer} `.includes(` ${inner} `);

/** A web domain right after a name, as in "seznam.cz" or "t-mobile.cz": the name in lower case is still the company. */
const WEB_DOMAIN_AFTER = /^\.(?:cz|com|ai|gg|io|eu|sk|net|org)(?![\p{L}\p{N}])/iu;

/**
 * Other companies a composed letter still names, except the target company: the distinctive word of every known
 * company as a whole word, in a Czech letter also with a Czech ending (so "Northwindu" counts for Northwind Labs and
 * "Alze" for Alza), or the whole name of a company made of common words, written as a name or as its web domain
 * ("seznam.cz"). One entry per company, with the first paragraph (1-based) that names it.
 */
export function otherCompanyMentions(
  paragraphs: readonly string[],
  companies: readonly string[],
  target: string,
  language: LetterLanguage,
): { name: string; paragraph: number }[] {
  const targetFolded = foldName(target);
  const texts = paragraphs.map((paragraph) => ({ paragraph, ...foldWithMap(paragraph) }));
  const seen = new Set<string>();
  const hits: { name: string; paragraph: number }[] = [];
  for (const company of companies) {
    const name = company.trim();
    const key = foldName(name);
    if (!key || seen.has(key) || key === targetFolded) continue;
    seen.add(key);
    const needles = companyNeedles(name);
    // A target that is one of the company's names is the company: "Zásilkovna" in a letter to Packeta is no other company.
    if (targetFolded && needles.some(({ words }) => hasWords(targetFolded, words.join(" ")) || hasWords(words.join(" "), targetFolded))) continue;
    const checks = needles
      .map(({ words, asName, exact }) => ({
        asName,
        exact,
        pattern: new RegExp(`(?<![\\p{L}\\p{N}])${words.map((word) => wordPattern(word, language)).join("[^\\p{L}\\p{N}]+")}(?![\\p{L}\\p{N}])`, "gu"),
      }));
    const index = texts.findIndex(({ paragraph, folded, map }) => checks.some(({ asName, exact, pattern }) =>
      [...folded.matchAll(pattern)].some((match) => {
        if (!asName) return true;
        const end = map[match.index + match[0].length - 1] + 1;
        const found = paragraph.slice(map[match.index], end);
        return (exact ? found.startsWith(exact) : isNameUse(found, name)) || WEB_DOMAIN_AFTER.test(paragraph.slice(end));
      })));
    if (index >= 0) hits.push({ name, paragraph: index + 1 });
  }
  return hits;
}

/** Words of three or more letters two titles share, case and accents ignored. */
export function wordOverlap(a: string, b: string): number {
  const words = (value: string) => new Set(foldText(value).split(/[^\p{L}\p{N}]+/u).filter((word) => word.length >= 3));
  const left = words(a);
  let shared = 0;
  for (const word of words(b)) if (left.has(word)) shared += 1;
  return shared;
}

/** Every word of the query, case and accents ignored, appears somewhere in the fields. */
export function matchesSearch(query: string, fields: readonly (string | null | undefined)[]): boolean {
  const words = foldText(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const haystack = foldText(fields.filter(Boolean).join(" "));
  return words.every((word) => haystack.includes(word));
}

export const letterTitle = (company: string, role: string) => [company.trim(), role.trim()].filter(Boolean).join(" · ");

/* Composer sources ---------------------------------------------------------------------------------------------- */

export type SourceKind = "letter" | "application" | "offer";

/** A letter the composer can take paragraphs from. */
export type LetterSource = {
  key: string;
  kind: SourceKind;
  title: string;
  company: string;
  role: string;
  /** Sent, applied or saved day, YYYY-MM-DD. */
  date: string | null;
  language: LetterLanguage;
  body: string;
};

/** A letter stored with an application or an offer, not yet in the library. */
export type StoredLetter = LetterSource & { kind: "application" | "offer"; applicationId?: string; offerId?: string; sentOn: string | null };

/** The letter texts stored with applications and with saved offers, read only, newest first. */
export function storedLetters(
  applications: readonly Pick<JobApplication, "id" | "title" | "company" | "cover_letter" | "applied_on">[],
  offers: readonly Pick<SavedJobPosition, "id" | "title" | "company" | "cover_letter" | "saved_at">[],
  fallback: LetterLanguage,
): StoredLetter[] {
  const fromApplications: StoredLetter[] = applications
    .filter((app) => app.cover_letter?.trim())
    .map((app) => ({
      key: `application:${app.id}`, kind: "application", applicationId: app.id, title: letterTitle(app.company ?? "", app.title),
      company: app.company ?? "", role: app.title, date: app.applied_on, sentOn: app.applied_on,
      language: guessLetterLanguage(app.cover_letter) ?? fallback, body: app.cover_letter,
    }));
  const fromOffers: StoredLetter[] = offers
    .filter((offer) => offer.cover_letter?.trim())
    .map((offer) => ({
      key: `offer:${offer.id}`, kind: "offer", offerId: offer.id, title: letterTitle(offer.company ?? "", offer.title),
      company: offer.company ?? "", role: offer.title, date: offer.saved_at.slice(0, 10), sentOn: null,
      language: guessLetterLanguage(offer.cover_letter) ?? fallback, body: offer.cover_letter,
    }));
  return [...fromApplications, ...fromOffers].sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "") || a.key.localeCompare(b.key));
}

export function libraryLetterSource(letter: CoverLetter): LetterSource {
  return {
    key: `letter:${letter.id}`, kind: "letter", title: letter.title, company: letter.company, role: letter.role,
    date: letter.sent_on ?? letter.updated_at.slice(0, 10), language: letter.language, body: letter.body,
  };
}

export type SourceParagraph = { text: string; key: string; number: number; count: number };
export type SourceGroup = Omit<LetterSource, "body"> & { paragraphs: SourceParagraph[]; all: SourceParagraph[] };

/**
 * The composer's paragraph groups in one language: the source keyed `first` (the universal letter of the target's
 * track), then letters that share words with the target role, then the newest. A paragraph that appears in several letters is listed once, in the first group that has it, with the
 * number of letters it is in. `all` keeps every paragraph of the letter for "Use whole letter".
 */
export function paragraphGroups(sources: readonly LetterSource[], language: LetterLanguage, targetRole: string, first?: string): SourceGroup[] {
  const ordered = sources
    .filter((source) => source.language === language)
    .map((source) => ({ source, overlap: wordOverlap(source.role || source.title, targetRole) }))
    .sort((a, b) => Number(b.source.key === first) - Number(a.source.key === first)
      || b.overlap - a.overlap || (b.source.date ?? "").localeCompare(a.source.date ?? "") || a.source.key.localeCompare(b.source.key))
    .map(({ source }) => source);
  const counts = new Map<string, number>();
  const split = ordered.map((source) => {
    const paragraphs = splitParagraphs(source.body).map((text, index) => ({ text, key: paragraphKey(text), number: index + 1, count: 1 }));
    for (const key of new Set(paragraphs.map((paragraph) => paragraph.key))) counts.set(key, (counts.get(key) ?? 0) + 1);
    return { source, paragraphs };
  });
  const shown = new Set<string>();
  return split
    .map(({ source, paragraphs }) => {
      const all = paragraphs.map((paragraph) => ({ ...paragraph, count: counts.get(paragraph.key) ?? 1 }));
      const unique = all.filter((paragraph) => {
        if (shown.has(paragraph.key)) return false;
        shown.add(paragraph.key);
        return true;
      });
      const { key, kind, title, company, role, date, language: groupLanguage } = source;
      return { key, kind, title, company, role, date, language: groupLanguage, paragraphs: unique, all };
    })
    .filter((group) => group.all.length > 0);
}

/** Every company the owner wrote to or saved an offer from, for the other-company check. */
export function knownCompanies(
  letters: readonly Pick<CoverLetter, "company">[],
  applications: readonly Pick<JobApplication, "company">[],
  offers: readonly Pick<SavedJobPosition, "company">[],
): string[] {
  return [...new Set([...letters, ...applications, ...offers].map((row) => row.company?.trim() ?? "").filter(Boolean))];
}

/** Plural words for counts: 1 dopis, 2 dopisy, 5 dopisů. */
export function pluralWord(count: number, lang: LetterLanguage, forms: { one: string; few?: string; other: string }): string {
  const rule = new Intl.PluralRules(lang === "cs" ? "cs-CZ" : "en-GB").select(count);
  if (rule === "one") return forms.one;
  if (rule === "few" && forms.few) return forms.few;
  return forms.other;
}

/* The add and edit form ----------------------------------------------------------------------------------------- */

/** Comma separated tags: trimmed, empty ones dropped, each once. */
export function parseTags(value: string): string[] {
  const seen = new Set<string>();
  return value.split(",").map((tag) => tag.trim()).filter((tag) => {
    const key = tag.toLowerCase();
    if (!tag || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export type LetterFormErrors = {
  title?: "missing" | "long";
  company?: "long";
  role?: "long";
  body?: "missing" | "long";
  sentOn?: "future";
  tags?: "many";
};

/** The form's checks, the same as the database's, so a refused save is rare. `today` is the Prague day. */
export function validateLetterForm(
  form: { title: string; company: string; role: string; body: string; sentOn: string; tags: string },
  today: string,
): LetterFormErrors {
  const errors: LetterFormErrors = {};
  const title = form.title.trim();
  if (!title) errors.title = "missing";
  else if (title.length > COVER_LETTER_TITLE_MAX) errors.title = "long";
  if (form.company.length > COVER_LETTER_FIELD_MAX) errors.company = "long";
  if (form.role.length > COVER_LETTER_FIELD_MAX) errors.role = "long";
  const body = form.body.trim();
  if (!body) errors.body = "missing";
  else if (body.length > COVER_LETTER_BODY_MAX) errors.body = "long";
  if (form.sentOn && (!/^\d{4}-\d{2}-\d{2}$/.test(form.sentOn) || form.sentOn > today)) errors.sentOn = "future";
  if (parseTags(form.tags).length > COVER_LETTER_TAGS_MAX) errors.tags = "many";
  return errors;
}
