import { isGoogleLetterUrl } from "@/lib/jobs/pipeline";
import type { JobApplication, SavedJobPosition } from "@/lib/types";

// The Documents view of Career: which cover letter went out with which
// application, and which prepared letters are still waiting. Pure, so the
// table and its counters can be tested without a browser.

/** Where the letter of one application or saved position lives. */
export type LetterKind = "drive" | "text" | "missing";

export type CareerDocumentRow = {
  id: string;
  /** "sent" rows come from applications, "prepared" rows from saved positions. */
  stage: "sent" | "prepared";
  company: string;
  title: string;
  /** ISO date the row is sorted by: applied_on for sent, saved_at for prepared. */
  date: string;
  letter: LetterKind;
  /** Google Docs or Drive link; null unless `letter` is "drive". */
  letterUrl: string | null;
  /** The stored letter text, empty when there is none. */
  letterText: string;
  /** The advert, when one was recorded. */
  url: string | null;
};

export type CareerDocumentSummary = {
  total: number;
  drive: number;
  text: number;
  missing: number;
};

/** A link counts only when it is a real Google Docs or Drive document. */
export function letterKind(row: { cover_letter?: string | null; cover_letter_url?: string | null }): LetterKind {
  const url = row.cover_letter_url?.trim();
  if (url && isGoogleLetterUrl(url)) return "drive";
  return row.cover_letter?.trim() ? "text" : "missing";
}

function toRow(
  row: Pick<JobApplication, "id" | "title" | "company" | "url" | "cover_letter" | "cover_letter_url">,
  stage: CareerDocumentRow["stage"],
  date: string,
): CareerDocumentRow {
  const letter = letterKind(row);
  return {
    id: row.id,
    stage,
    company: row.company?.trim() || "",
    title: row.title,
    date,
    letter,
    letterUrl: letter === "drive" ? row.cover_letter_url!.trim() : null,
    letterText: row.cover_letter?.trim() ?? "",
    url: row.url,
  };
}

/**
 * Sent applications first (newest first), then saved positions that already
 * carry a letter. A saved position without any letter is not a document yet.
 */
export function careerDocumentRows(
  applications: JobApplication[],
  savedPositions: SavedJobPosition[] = [],
): CareerDocumentRow[] {
  const sent = applications
    .map((app) => toRow(app, "sent", app.applied_on))
    .sort((a, b) => b.date.localeCompare(a.date));
  const prepared = savedPositions
    .map((position) => toRow(position, "prepared", position.saved_at.slice(0, 10)))
    .filter((row) => row.letter !== "missing")
    .sort((a, b) => b.date.localeCompare(a.date));
  return [...sent, ...prepared];
}

export function careerDocumentSummary(rows: CareerDocumentRow[]): CareerDocumentSummary {
  const summary: CareerDocumentSummary = { total: rows.length, drive: 0, text: 0, missing: 0 };
  for (const row of rows) summary[row.letter] += 1;
  return summary;
}
