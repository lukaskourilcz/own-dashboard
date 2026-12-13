/**
 * Turns pasted story text into paragraphs. Text copied from a book or a PDF arrives hard-wrapped: every printed
 * line is a line of its own, words are hyphenated at line ends ("důle-\nžitá"), a compound broken at its own hyphen
 * repeats it on the next line ("pár-\n-slov", the Czech rule), and blank lines mark page breaks in mid-sentence.
 * Text typed by hand has one paragraph per line. Both become one string per paragraph with single spaces.
 */

const SENTENCE_END = /[.!?…]["'“”»)\]*_~=]*$/u;
/** A line of three or more dashes forces a new slide when a story is split. */
export const SLIDE_BREAK = "---";
const BREAK_LINE = /^-{3,}$/;
const SENTENCE_START = /^["'„“«([–—-]?\s?[\p{Lu}\d]/u;
const WORD_HYPHEN_END = /\p{L}-$/u;

function cleanLine(line: string): string {
  return line.replace(/\u00ad/g, "").replace(/[\t\u00a0\u2007\u202f ]+/g, " ").trim();
}

/**
 * A hard-wrapped paste has mostly short lines that end in the middle of a sentence. Typed text has long lines that
 * end a sentence. Single line breaks of a hard-wrapped paste are joined; those of typed text start a paragraph.
 */
export function looksHardWrapped(lines: string[]): boolean {
  const filled = lines.filter((line) => line && !BREAK_LINE.test(line));
  if (filled.length < 4) return false;
  const lengths = filled.map((line) => line.length).sort((a, b) => a - b);
  const median = lengths[Math.floor(lengths.length / 2)];
  const open = filled.slice(0, -1).filter((line) => !SENTENCE_END.test(line)).length;
  return median <= 90 && open / Math.max(1, filled.length - 1) >= 0.5;
}

/** Joins the next printed line to the text before it, undoing line-end hyphenation. */
export function joinWrapped(before: string, next: string): string {
  if (WORD_HYPHEN_END.test(before)) {
    if (next.startsWith("-")) return before + next.slice(1);
    if (/^\p{Ll}/u.test(next)) return before.slice(0, -1) + next;
    return before + next;
  }
  return `${before} ${next}`;
}

export function normalizeStoryText(raw: string): string[] {
  const lines = raw.normalize("NFC").replace(/\r\n?/g, "\n").split("\n").map(cleanLine);
  const wrapped = looksHardWrapped(lines);
  const paragraphs: string[] = [];
  let current = "";
  let blank = false;
  for (const line of lines) {
    if (!line) {
      if (current) blank = true;
      continue;
    }
    if (BREAK_LINE.test(line)) {
      if (current) paragraphs.push(current);
      if (paragraphs.length && paragraphs[paragraphs.length - 1] !== SLIDE_BREAK) paragraphs.push(SLIDE_BREAK);
      current = "";
      blank = false;
      continue;
    }
    if (!current) {
      current = line;
      blank = false;
      continue;
    }
    // In a hard-wrapped paste a blank line ends a paragraph only between two sentences; elsewhere it is a page break.
    const breaks = blank ? !wrapped || (SENTENCE_END.test(current) && SENTENCE_START.test(line)) : !wrapped;
    if (breaks) {
      paragraphs.push(current);
      current = line;
    } else {
      current = joinWrapped(current, line);
    }
    blank = false;
  }
  if (current) paragraphs.push(current);
  if (paragraphs[paragraphs.length - 1] === SLIDE_BREAK) paragraphs.pop();
  return paragraphs.map((paragraph) => paragraph.replace(/ {2,}/g, " "));
}

/** Paragraphs of a slide's body as the editor holds them: one per line, blank lines ignored. */
export function bodyParagraphs(body: string): string[] {
  return body.normalize("NFC").replace(/\r\n?/g, "\n").split("\n").map(cleanLine).filter(Boolean);
}
