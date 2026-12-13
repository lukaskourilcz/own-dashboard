import { linkIconSources } from "@/lib/link-library";
import { appliedPositionMatcher, canonicalJobUrl, careerPositionKey } from "@/lib/jobs/research";
import type { JobApplication, SavedJobPosition } from "@/lib/types";

/**
 * Dev jobs (owner request, 13 December 2026): the saved offers the owner has not answered yet, best chance first.
 * Pure, so Dev jobs, Home and the tests ask the same functions.
 */

const NOTES_SCORE = /^(\d{1,3})% match\./;

/** The score the research agents write at the start of the notes ("86% match. ..."), or null. */
export function parseNotesScore(notes: string | null | undefined): number | null {
  const match = NOTES_SCORE.exec(notes ?? "");
  if (!match) return null;
  const value = Number(match[1]);
  return value >= 0 && value <= 100 ? value : null;
}

const isScore = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 100;

/** The offer's chance, 0 to 100: the column when set, else the notes. Null when neither holds one. */
export function offerScore(row: Pick<SavedJobPosition, "match_score" | "notes">): number | null {
  return isScore(row.match_score) ? row.match_score : parseNotesScore(row.notes);
}

/**
 * The note Mark as applied starts from, so the score survives the saved row: the notes as they are when they
 * already start with "NN% match.", else the `match_score` as that sentence in front of the notes, else the notes.
 */
export function applicationNoteFromOffer(row: Pick<SavedJobPosition, "match_score" | "notes">): string {
  const notes = row.notes ?? "";
  if (NOTES_SCORE.test(notes) || !isScore(row.match_score)) return notes;
  const score = `${row.match_score}% match.`;
  return notes.trim() ? `${score} ${notes.trimStart()}` : score;
}

/** The agents' advice without the leading score sentence, or an empty string. */
export function offerNote(notes: string | null | undefined): string {
  return (notes ?? "").replace(/^\d{1,3}% match\.\s*/, "").trim();
}

type OfferRef = Pick<SavedJobPosition, "id" | "url" | "company" | "title" | "listing_id" | "saved_at" | "match_score" | "notes" | "dismissed_at">;
type ApplicationRef = Pick<JobApplication, "url" | "company" | "title" | "listing_id">;

/**
 * Offers waiting for an application: not dismissed, not covered by an application (same link, same company and
 * title, or same listing), with a usable http(s) link, one row per posting. Highest score first, rows without a
 * score last, then the newest saved, then id for a stable order.
 */
export function unansweredOffers<T extends OfferRef>(saved: readonly T[], applications: readonly ApplicationRef[]): T[] {
  const isApplied = appliedPositionMatcher(applications);
  const appliedListings = new Set(applications.map((app) => app.listing_id).filter(Boolean));
  const seen = new Set<string>();
  return saved
    .filter((row) => !row.dismissed_at)
    .filter((row) => !isApplied(row) && !(row.listing_id && appliedListings.has(row.listing_id)))
    .filter((row) => /^https?:\/\//i.test(row.url) && !!canonicalJobUrl(row.url))
    .sort(compareOffers)
    .filter((row) => {
      const key = careerPositionKey(row.url);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

export function compareOffers(a: OfferRef, b: OfferRef): number {
  const sa = offerScore(a), sb = offerScore(b);
  if (sa !== sb) {
    if (sa === null) return 1;
    if (sb === null) return -1;
    return sb - sa;
  }
  return b.saved_at.localeCompare(a.saved_at) || a.id.localeCompare(b.id);
}

/** Dismissed offers, the latest dismissal first, for the restore list. Applied ones are left out. */
export function dismissedOffers<T extends OfferRef>(saved: readonly T[], applications: readonly ApplicationRef[]): T[] {
  const isApplied = appliedPositionMatcher(applications);
  return saved
    .filter((row) => !!row.dismissed_at && !isApplied(row))
    .sort((a, b) => (b.dismissed_at ?? "").localeCompare(a.dismissed_at ?? "") || a.id.localeCompare(b.id));
}

/** "86%" in English, "86 %" (with the no-break space Intl gives) in Czech. */
export function formatScorePercent(score: number, lang: "en" | "cs"): string {
  return new Intl.NumberFormat(lang === "cs" ? "cs-CZ" : "en-GB", { style: "percent", maximumFractionDigits: 0 }).format(score / 100);
}

const FAVICON_SERVICE = "https://www.google.com/s2/favicons?";

/**
 * Where an offer's logo comes from, in order: the stored `logo_url`, then the favicon service by the host of
 * `company_website`. The job ad's own host is never used: LinkedIn and job-board software would show their own
 * mark. An empty list means the monogram.
 */
export function companyLogoSources(row: Pick<SavedJobPosition, "company_website" | "logo_url">): string[] {
  return linkIconSources(row.company_website ?? "", row.logo_url);
}

/** The favicon service answers a site without an icon with a 16 x 16 globe and a load event, not an error. */
export function isPlaceholderFavicon(src: string, naturalWidth: number): boolean {
  return src.startsWith(FAVICON_SERVICE) && naturalWidth <= 16;
}

/**
 * Today in Prague as YYYY-MM-DD: the latest day an application can be sent on or answered, the same day
 * `record_job_application` and `update_job_application_progress` check against.
 */
export function pragueToday(now: Date = new Date()): string {
  return now.toLocaleDateString("en-CA", { timeZone: "Europe/Prague" });
}

/** A whole number from 0 to 100 typed by the owner, null for an empty field, undefined when it is not valid. */
export function parseScoreInput(value: string): number | null | undefined {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (!/^\d{1,3}$/.test(trimmed)) return undefined;
  const score = Number(trimmed);
  return score <= 100 ? score : undefined;
}

/** A company website typed by the owner: http(s) only, null for an empty field, undefined when it is not valid. */
export function parseWebsiteInput(value: string): string | null | undefined {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length > 2000 || !/^https?:\/\/[^/\s]+/i.test(trimmed)) return undefined;
  try {
    new URL(trimmed);
    return trimmed;
  } catch {
    return undefined;
  }
}

/**
 * A short date for Dev jobs rows: "13 Dec" / "13. 12.", with the year when it is not this year. A plain
 * YYYY-MM-DD (applied_on) is a calendar day; a timestamp (saved_at) is read in Prague time.
 */
export function formatOfferDate(value: string, lang: "en" | "cs", now: Date = new Date()): string {
  const plain = /^\d{4}-\d{2}-\d{2}$/.test(value);
  const date = new Date(plain ? `${value}T12:00:00Z` : value);
  if (Number.isNaN(date.getTime())) return value;
  const timeZone = plain ? "UTC" : "Europe/Prague";
  const year = (d: Date) => d.toLocaleDateString("en-CA", { timeZone, year: "numeric" });
  return new Intl.DateTimeFormat(lang === "cs" ? "cs-CZ" : "en-GB", {
    day: "numeric",
    month: lang === "cs" ? "numeric" : "short",
    ...(year(date) === year(now) ? {} : { year: "numeric" }),
    timeZone,
  }).format(date);
}
