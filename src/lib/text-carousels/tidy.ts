/**
 * Cleans pasted text up to Czech typography before it is split into slides: Czech quotation marks, a real
 * ellipsis, an en dash between spaces, no space before punctuation, a space after it, spaced dates. Markdown that
 * the slides cannot show (links, code ticks, `_italic_`) becomes plain text or the editor's own marks. Nothing here
 * changes the words; a paragraph that is already clean comes back as it was.
 */

/** Characters that take no room and only confuse measuring: zero-width spaces, joiners between words, direction marks. */
const INVISIBLE = /[\u200b\u200c\u2060\ufeff\u00ad\u200e\u200f\u202a-\u202e]/gu;

/** Removes invisible characters and turns every kind of space into a plain one. Emoji joiners (U+200D) stay. */
export function plainSpaces(text: string): string {
  return text.replace(INVISIBLE, "").replace(/[\t\u00a0\u1680\u2000-\u200a\u202f\u205f\u3000]+/gu, " ");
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

const RULE = /^(?:-{3,}|\*{3,}|_{3,}|={3,}|~{3,}|—{2,}|–{2,}|(?:[-*_] ){2,}[-*_])$/u;
const FENCE = /^(?:```|~~~)/u;
const SLIDE_LABEL = /^(?:slide|slajd|snímek)\s*(?:č\.\s*)?#?\d{1,2}\s*[:.)–—-]?\s*(.*)$/iu;
const HEADING = /^#{1,6}\s+(.+?)\s*#*$/u;
const BOLD_LINE = /^\*\*([^*]+)\*\*:?$/u;
const BULLET = /^([-–—*+•·\u25aa\u25e6\u2023])\s+(?:\[[ xX]\]\s+)?(.+)$/u;
const NUMBERED = /^(\d{1,2})([.)])\s+(.+)$/u;
const BLOCKQUOTE = /^>+\s?(.*)$/u;

/**
 * What one pasted line is, before lines are joined into paragraphs. A Markdown heading or a rule starts a new
 * slide, "Slide 3:" labels from a carousel script are dropped and start a new slide too, and list items stay
 * paragraphs of their own. A dash before a list item becomes an en dash, the Czech list mark.
 */
export function classifyLine(raw: string): LineKind {
  const line = raw.replace(BLOCKQUOTE, "$1").trim();
  if (!line) return { kind: "text", text: "" };
  if (FENCE.test(line)) return { kind: "skip" };
  if (RULE.test(line)) return { kind: "break", text: "" };
  const label = SLIDE_LABEL.exec(line);
  if (label) return { kind: "break", text: label[1].trim() };
  const heading = HEADING.exec(line);
  if (heading) return { kind: "heading", text: heading[1].replace(/^\*\*(.+)\*\*$/u, "$1").trim() };
  const bullet = BULLET.exec(line);
  if (bullet) return { kind: "item", text: `${/[-–—]/u.test(bullet[1]) ? "–" : "•"} ${bullet[2].trim()}` };
  const numbered = NUMBERED.exec(line);
  if (numbered) return { kind: "item", text: `${numbered[1]}${numbered[2]} ${numbered[3].trim()}` };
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

/** Thread numbering counts only when the parts run 1, 2, 3 … in order; "1/2 kg mouky" alone is a fraction. */
export function isThread(lines: string[]): boolean {
  const parts = lines.map(threadPart).filter((part): part is { part: number; text: string } => part !== null).map((part) => part.part);
  return parts.length >= 2 && parts.every((part, index) => part === index + 1);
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
