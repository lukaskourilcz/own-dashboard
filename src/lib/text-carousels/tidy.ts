/**
 * Cleans pasted text up to Czech typography before it is split into slides: Czech quotation marks, a real
 * ellipsis, an en dash between spaces, no space before punctuation, a space after it, spaced dates. Markdown that
 * the slides cannot show (links, code ticks, `_italic_`) becomes plain text or the editor's own marks. Nothing here
 * changes the words; a paragraph that is already clean comes back as it was.
 */

/**
 * Characters that take no room and only confuse measuring: the soft hyphen, zero-width spaces and joiners between
 * words (U+034F, U+180E, U+200B, U+200C, U+2060 to U+2064, U+FEFF) and direction marks (U+061C, U+200E, U+200F,
 * U+202A to U+202E, U+2066 to U+206F).
 */
const INVISIBLE = /[\u00ad\u034f\u061c\u180e\u200b\u200c\u200e\u200f\u202a-\u202e\u2060-\u2064\u2066-\u206f\ufeff]/gu;

/**
 * Everything that reads as a space: the tab, the no-break and the typographic spaces, the blank Braille pattern
 * (U+2800) and the Hangul fillers (U+115F, U+1160, U+3164, U+FFA0) that Instagram captions use as spacers, and a
 * line end of any kind that is left inside a paragraph.
 */
const SPACE_LIKE = /[\t\u000b\u000c\u0085\u00a0\u115f\u1160\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u2800\u3000\u3164\uffa0]+/gu;

/** Line ends of every kind: CR LF, the Unicode line and paragraph separators, next line, vertical tab, form feed. */
const LINE_END = /\r\n?|[\u000b\u000c\u0085\u2028\u2029]/gu;

/** Removes invisible characters and turns every kind of space into a plain one. Emoji joiners (U+200D) stay. */
export function plainSpaces(text: string): string {
  return text.replace(INVISIBLE, "").replace(SPACE_LIKE, " ");
}

/**
 * The lines of pasted or typed text, each with plain single spaces and no invisible characters. A line that holds
 * only spaces, spacer characters or zero-width characters comes back empty.
 */
export function cleanLines(raw: string): string[] {
  return raw
    .normalize("NFC")
    .replace(LINE_END, "\n")
    .split("\n")
    .map((line) => {
      const text = plainSpaces(line).replace(/ {2,}/gu, " ").trim();
      // A joiner with no emoji around it is the only thing plainSpaces keeps that cannot be seen.
      return text.replace(/\u200d/gu, "") ? text : "";
    });
}

const URL_LIKE = /^(?:https?:\/\/|www\.)|@\S+\.\S/iu;

/** Markdown the slides cannot show: links keep their text, images go, code ticks go, `_italic_` becomes `*italic*`. */
export function markdownInline(text: string): string {
  return text
    .replace(/!\[[^\]]*\]\([^)\s]*\)/gu, "")
    .replace(/\[([^\]]+)\]\((?:https?:\/\/|mailto:|\/|#)[^)\s]*\)/gu, "$1")
    .replace(/`+([^`]+)`+/gu, "$1")
    .replace(/(?<![\p{L}\p{N}_\\])_(?=\S)([^_]+?)(?<=\S)_(?![\p{L}\p{N}_])/gu, "*$1*")
    .replace(/\\$/u, "");
}

/** Straight and English quotation marks become Czech ones: „ opens, “ closes. */
function czechQuotes(text: string): string {
  // English curly pairs (“text”) are recognised by their closing mark, which Czech never uses.
  const english = text.includes("”") && !text.includes("„");
  let out = "";
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    const straight = char === '"';
    const curlyOpen = english && char === "“";
    const curlyClose = english && char === "”";
    if (!straight && !curlyOpen && !curlyClose) {
      out += char;
      continue;
    }
    const before = out[out.length - 1] ?? "";
    const after = text[index + 1] ?? "";
    const opens = curlyOpen || (straight && (before === "" || /[\s(\[–—-]/u.test(before)) && after !== "" && !/\s/u.test(after));
    out += opens ? "„" : "“";
  }
  return out;
}

function tidyWord(word: string): string {
  if (URL_LIKE.test(word)) return word;
  return word
    // A missing space after a comma or after the end of a sentence: "slovo,slovo", "konec.Začátek".
    .replace(/(?<=\p{L}),(?=\p{L})/gu, ", ")
    .replace(/(?<=\p{Ll})([.!?…])(?=\p{Lu}\p{Ll})/gu, "$1 ")
    // 13.12.2026 is written with spaces.
    .replace(/(?<![\d.])(\d{1,2})\.(\d{1,2})\.(\d{4})(?![\d.])/gu, "$1. $2. $3")
    // 3x and 1920x1080 take the multiplication sign.
    .replace(/(?<!\b0)(?<=\d)x(?=\d)/gu, "×")
    .replace(/(?<=\d)x(?=[.,;!?)]*$)/gu, "×")
    .replace(/(?<=\p{L})'(?=\p{L})/gu, "’");
}

/** One paragraph of pasted text, cleaned up. Inline marks (`**bold**`, `==highlight==`) pass through untouched. */
export function tidyParagraph(paragraph: string): string {
  let text = plainSpaces(paragraph);
  text = text.replace(/(?:\.\s?){2,}\./gu, "…").replace(/…\.+/gu, "…");
  text = text.replace(/(?<=\S) (?:-{1,2}|—) (?=\S)/gu, " – ").replace(/(?<=[\p{L}\p{N}])--(?=[\p{L}\p{N}])/gu, " – ");
  text = czechQuotes(text);
  // No space before a comma, a semicolon or the mark that ends a sentence.
  text = text.replace(/(?<=[\p{L}\p{N}…“)\]%]) +(?=[,;](?:\s|$))/gu, "").replace(/(?<=[\p{L}\p{N}“)\]%]) +(?=[.!?]+(?:\s|$|[“)\]]))/gu, "");
  text = text.split(" ").map(tidyWord).join(" ");
  return text.replace(/ {2,}/gu, " ").trim();
}

export type LineKind =
  | { kind: "text"; text: string }
  /** A rule or a slide label: the next text starts a new slide. */
  | { kind: "break"; text: string }
  | { kind: "heading"; text: string }
  | { kind: "item"; text: string }
  /** A code fence or another line that carries no text. */
  | { kind: "skip" };

/** A line that only parts two pieces of text: "---", "***", "* * *", "• • •", a lone em dash. */
const RULE = /^(?:-{3,}|\*{3,}|_{3,}|={3,}|~{3,}|—+|–{2,}|[•·]{3,}|(?:[-*_•·] ){2,}[-*_•·])$/u;
const FENCE = /^(?:```|~~~)/u;
/** "Slide 3: text", "Snímek č. 4 –", "SLIDE 2". A separator or the end of the line follows the number, so "Snímek 5 byl rozmazaný" is text. */
const SLIDE_LABEL = /^(?:slide|slajd|snímek)\s*(?:č\.\s*)?#?\d{1,2}(?:\s*[:.)–—-]\s*(.*)|\s*)$/iu;
/** A page counter alone on its line: "3/7". */
const PAGE_COUNT = /^(\d{1,2})\s?\/\s?(\d{1,2})$/u;
const HEADING = /^#{1,6}\s+(.+?)\s*#*$/u;
const BOLD_LINE = /^\*\*([^*]+)\*\*:?$/u;
/** A hyphen, a star, a plus or a bullet before a list item. An en or em dash is left out: it opens direct speech. */
const BULLET = /^([-*+•·\u25aa\u25e6\u2023])\s+(?:\[[ xX]\]\s+)?(.+)$/u;
/** "- 5 °C bylo ráno" is a temperature and no list item. */
const DEGREES = /^[-+]\s\d+(?:[.,]\d+)?\s?°/u;
const MONTHS = "ledna|února|března|dubna|května|června|července|srpna|září|října|listopadu|prosince";
/** "1. text", "2) text". A date is no list number: "13. 12. 2026 jsme odjeli", "5. května jsme se vrátili". */
const NUMBERED = new RegExp(String.raw`^(\d{1,2})[.)]\s+(?!\d{1,2}\.(?:\s|$))(?!(?:${MONTHS})(?!\p{L}))(.+)$`, "u");
const BLOCKQUOTE = /^(?:>\s?)+(.*)$/u;
const TABLE_ROW = /^\|(.+)\|$/u;
const TABLE_RULE = /^:?-+:?$/u;

/**
 * What one pasted line is, before lines are joined into paragraphs. A Markdown heading or a rule starts a new
 * slide, "Slide 3:" labels from a carousel script are dropped and start a new slide too, and list items stay
 * paragraphs of their own. Every bullet is written "•" and every list number "1.", so that reading the result
 * again changes nothing. A row of a table becomes its cells with en dashes between them.
 */
export function classifyLine(raw: string): LineKind {
  const line = raw.replace(BLOCKQUOTE, "$1").trim();
  if (!line) return { kind: "text", text: "" };
  if (FENCE.test(line)) return { kind: "skip" };
  const count = PAGE_COUNT.exec(line);
  if (RULE.test(line) || (count && Number(count[1]) >= 1 && Number(count[1]) <= Number(count[2]))) return { kind: "break", text: "" };
  const label = SLIDE_LABEL.exec(line);
  if (label) return { kind: "break", text: (label[1] ?? "").trim() };
  const heading = HEADING.exec(line);
  if (heading) return { kind: "heading", text: heading[1].replace(/^\*\*(.+)\*\*$/u, "$1").trim() };
  const row = TABLE_ROW.exec(line);
  if (row) {
    const cells = row[1].split("|").map((cell) => cell.trim()).filter(Boolean);
    if (cells.every((cell) => TABLE_RULE.test(cell))) return { kind: "skip" };
    return { kind: "item", text: cells.join(" – ") };
  }
  const bullet = BULLET.exec(line);
  if (bullet && !DEGREES.test(line)) return { kind: "item", text: `• ${bullet[2].trim()}` };
  const numbered = NUMBERED.exec(line);
  if (numbered) return { kind: "item", text: `${numbered[1]}. ${numbered[2].trim()}` };
  return { kind: "text", text: line };
}

/** A line that is bold from end to end ("**Why it matters**") reads as a heading. */
export function boldLineHeading(line: string): string | null {
  const match = BOLD_LINE.exec(line.trim());
  return match && match[1].trim().length <= 80 ? match[1].trim() : null;
}

/** "1/ text", "2/8 text": the numbered parts of a pasted thread. Returns the part number and the text after it. */
export function threadPart(line: string): { part: number; text: string } | null {
  const match = /^(\d{1,2})\/(?:\d{1,2})?(?:\s+(.*))?$/u.exec(line.trim());
  return match ? { part: Number(match[1]), text: (match[2] ?? "").trim() } : null;
}

/**
 * Thread numbering counts only when the parts run 1, 2, 3 … in order; "1/2 kg mouky" alone is a fraction. Where
 * the parts name their total ("2/8") it is the same everywhere, which "1/2 kg" and "2/3 hrnku" are not.
 */
export function isThread(lines: string[]): boolean {
  const numbered = lines.filter((line) => threadPart(line) !== null);
  const totals = new Set(numbered.map((line) => /^\d{1,2}\/(\d{1,2})/u.exec(line.trim())?.[1]).filter(Boolean));
  if (totals.size > 1 || [...totals].some((total) => Number(total) < numbered.length)) return false;
  return numbered.length >= 2 && numbered.every((line, index) => threadPart(line)?.part === index + 1);
}

const TITLE_MAX = 60;

/**
 * A first line that reads as a title: short, without a full stop at its end, set apart by a blank line or written
 * as a Markdown heading, and followed by a much longer text. Returns the title and the text without it.
 */
export function leadingTitle(raw: string): { title: string; rest: string } | null {
  const lines = raw.replace(/\r\n?/g, "\n").split("\n");
  const at = lines.findIndex((line) => plainSpaces(line).trim());
  if (at < 0) return null;
  const first = plainSpaces(lines[at]).trim();
  const heading = HEADING.exec(first);
  const text = (heading ? heading[1] : boldLineHeading(first) ?? first).replace(/^\*\*(.+)\*\*$/u, "$1").trim();
  const rest = lines.slice(at + 1).join("\n");
  const body = plainSpaces(rest).trim();
  if (!text || text.length > TITLE_MAX || body.length < Math.max(80, text.length * 2)) return null;
  if (!heading && !boldLineHeading(first)) {
    const setApart = !plainSpaces(lines[at + 1] ?? "").trim();
    if (!setApart || /[.,;:…]$/u.test(text) || classifyLine(first).kind !== "text" || threadPart(first)) return null;
  }
  return { title: text.replace(/[.!]+$/u, "").trim(), rest: rest.replace(/^\n+/u, "") };
}
