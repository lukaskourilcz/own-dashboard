/**
 * Cleans pasted text up to Czech typography before it is split into slides: Czech quotation marks, a real
 * ellipsis, an en dash between spaces, no space before punctuation, a space after it, spaced dates. Markdown that
 * the slides cannot show (links, code ticks, `_italic_`) becomes plain text or the editor's own marks. Nothing here
 * changes the words; a paragraph that is already clean comes back as it was.
 */

import { plainText } from "./inline";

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

/**
 * How far each line stands from the left edge, for the lines `cleanLines` gives: it trims them, and the depth of a
 * list item is then gone. The marks of a quotation before the text do not count.
 */
export function lineIndents(raw: string): number[] {
  return raw
    .normalize("NFC")
    .replace(LINE_END, "\n")
    .split("\n")
    .map((line) => /^\s*/u.exec(line.replace(/^(?:\s*>(?!\d))+/u, ""))?.[0].length ?? 0);
}

const URL_LIKE = /^(?:https?:\/\/|www\.)|@\S+\.\S/iu;

/**
 * Runs a cleanup until it changes nothing more. One rule can lay bare what another one looks for ("0x,o" gains a
 * space after its comma and then ends in "0x"), and a text that was cleaned once must come back as it is.
 */
function settled(text: string, step: (text: string) => string): string {
  let current = text;
  for (let pass = 0; pass < 6; pass += 1) {
    const next = step(current);
    if (next === current) break;
    current = next;
  }
  return current;
}

/** Markdown the slides cannot show: links keep their text, images go, code ticks go, `_italic_` becomes `*italic*`. */
export function markdownInline(text: string): string {
  return settled(text, inlineOnce);
}

function inlineOnce(text: string): string {
  return text
    // The address may hold pairs of brackets, as the links of an encyclopedia do: ".../Chata_(stavba)".
    .replace(/!\[[^\]]*\]\([^()\s]*(?:\([^()\s]*\)[^()\s]*)*\)/gu, "")
    .replace(/\[([^\]]+)\]\((?:https?:\/\/|mailto:|\/|#)[^()\s]*(?:\([^()\s]*\)[^()\s]*)*\)/gu, "$1")
    .replace(/`+([^`]+)`+/gu, "$1")
    // An underscore behind a backslash is text: it neither opens nor closes the italics. It opens at the start of a
    // word and closes at the end of one, whatever the text between them starts and ends with: a hash, an emoji, a
    // per cent sign. The mouth of an emoticon has an eye on both sides and stays: "-_-", "^_^".
    .replace(/(?<=^|[\s(\[„“"«]|\*\*)_(?=[^\s_)\]])((?:[^_\\]|\\[\s\S])+?)(?<=[^\s\\(\[])_(?=$|[\s.,;:!?…)\]“”"»]|\*\*)/gu, "*$1*")
    .replace(/(?<!\\)\\$/u, "");
}

const MARK_CHARS = "*_~=";
/** Python's names between double underscores. Read as underlining they would lose what makes them names. */
const DUNDERS = new Set("all call class del dict doc enter eq exit file getitem hash init iter len main name new next repr setitem slots str version".split(" "));

/** One side of a pair of marks: "**", "*", "__", "~~" or "==". */
type Delimiter = { token: string; canOpen: boolean; canClose: boolean; inWord: boolean; at: number; stray: boolean };
type Atom =
  | { kind: "char"; char: string }
  /** A backslash that the reader is to see. */
  | { kind: "slash" }
  /** A mark that already has its backslash. */
  | { kind: "escaped"; char: string }
  /** Mark characters in a row. One that is no mark at all (a single "_") has `plain` set. */
  | { kind: "run"; char: string; size: number; plain: boolean; delimiters: Delimiter[] };

/**
 * Splits a paragraph into characters, backslashes and runs of mark characters. The editor reads a backslash before
 * a mark or before another backslash as "show the next character as it is". "\*" is read the same way here. "\_",
 * "\~" and "\=" hide a mark only next to a second one, because a single "_" is no mark: alone, as in a shrug
 * emoticon, the backslash is a character of the text.
 */
function markAtoms(text: string): Atom[] {
  const chars = Array.from(text);
  const atoms: Atom[] = [];
  for (let index = 0; index < chars.length; ) {
    const char = chars[index];
    if (char === "\\") {
      let count = 1;
      while (chars[index + count] === "\\") count += 1;
      for (let pair = 0; pair < Math.floor(count / 2); pair += 1) atoms.push({ kind: "slash" });
      index += count;
      if (count % 2 === 0) continue;
      const next = chars[index] ?? "";
      const last = atoms[atoms.length - 1];
      const twin = (count === 1 && last?.kind === "escaped" && last.char === next) || (chars[index + 1] === "\\" && chars[index + 2] === next);
      if (next === "*" || (next !== "" && MARK_CHARS.includes(next) && twin)) {
        atoms.push({ kind: "escaped", char: next });
        index += 1;
      } else atoms.push({ kind: "slash" });
    } else if (MARK_CHARS.includes(char)) {
      let size = 1;
      while (chars[index + size] === char) size += 1;
      atoms.push({ kind: "run", char, size, plain: char !== "*" && size === 1, delimiters: [] });
      index += size;
    } else {
      atoms.push({ kind: "char", char });
      index += 1;
    }
  }
  return atoms;
}

function atomClass(atom: Atom | undefined): "space" | "word" | "other" {
  if (!atom) return "space";
  if (atom.kind !== "char") return "other";
  if (/\s/u.test(atom.char)) return "space";
  return /[\p{L}\p{N}\p{M}]/u.test(atom.char) ? "word" : "other";
}

const isDigit = (atom: Atom | undefined) => atom?.kind === "char" && /\p{Nd}/u.test(atom.char);
const isSpace = (atom: Atom) => atom.kind === "char" && /\s/u.test(atom.char);

/** Finds the partner of each mark of one kind, in the order of the text, and sets `stray` on those without one. */
function pairMarks(atoms: Atom[], sides: Delimiter[]): void {
  const paired = new Set<Delimiter>();
  // A mark inside a word pairs only with its neighbour in the same word: "ne**uvěřitelné**".
  for (let index = 0; index + 1 < sides.length; index += 1) {
    const [left, right] = [sides[index], sides[index + 1]];
    const sameWord = !atoms.slice(left.at + 1, right.at).some(isSpace);
    if ((left.inWord || right.inWord) && sameWord && left.canOpen && right.canClose) {
      paired.add(left).add(right);
      index += 1;
    }
  }
  // The other marks pair across words: each closing one with the nearest opening one before it.
  let open: Delimiter | undefined;
  for (const side of sides) {
    if (paired.has(side)) continue;
    if (side.inWord) side.stray = true;
    else if (side.canClose && open) open = undefined;
    else if (side.canOpen) {
      if (open) open.stray = true;
      open = side;
    } else side.stray = true;
  }
  if (open) open.stray = true;
}

/**
 * Puts a backslash before every mark of the editor (`*`, `**`, `__`, `~~`, `==`) that does not open or close a
 * proper run, so that the editor draws it as the character it is: a star inside a word ("z*traceně"), between
 * spaces or digits ("5 * 3"), three or more in a row, one without a partner (a footnote star, ":*"). A mark opens
 * a run when text follows it directly and closes one when text stands directly before it, as in Markdown. A
 * backslash of the text is kept by doubling it where the editor would otherwise read it as an escape. For pasted
 * text only: what the owner typed in the editor already means what it says. Escaping twice changes nothing.
 */
export function escapeStrayMarks(paragraph: string): string {
  if (!/[*_~=\\]/u.test(paragraph)) return paragraph;
  const atoms = markAtoms(paragraph);
  const delimiters: Delimiter[] = [];
  atoms.forEach((atom, at) => {
    if (atom.kind !== "run" || atom.plain) return;
    const tokens = atom.char === "*" ? [["*"], ["**"], ["**", "*"]][atom.size - 1] : atom.size === 2 ? [atom.char.repeat(2)] : undefined;
    // Four stars or three other marks in a row are no formatting.
    if (!tokens) return;
    const before = atomClass(atoms[at - 1]);
    const after = atomClass(atoms[at + 1]);
    // A star between two digits multiplies.
    const sign = atom.char === "*" && isDigit(atoms[at - 1]) && isDigit(atoms[at + 1]);
    const canOpen = !sign && after !== "space" && (after === "word" || before !== "word");
    const canClose = !sign && before !== "space" && (before === "word" || after !== "word");
    atom.delimiters = tokens.map((token) => ({ token, canOpen, canClose, inWord: before === "word" && after === "word", at, stray: false }));
    delimiters.push(...atom.delimiters);
  });
  // Marks that are known to format nothing. "__init__" and its kin are names.
  const dead = new Set<Delimiter>();
  atoms.forEach((atom, at) => {
    if (atom.kind !== "run" || atom.char !== "_" || atom.size !== 2 || atomClass(atoms[at - 1]) === "word") return;
    let end = at + 1;
    let name = "";
    for (let next = atoms[end]; next?.kind === "char" && /[a-z]/u.test(next.char); next = atoms[end]) {
      name += next.char;
      end += 1;
    }
    const close = atoms[end];
    if (!DUNDERS.has(name) || close?.kind !== "run" || close.char !== "_" || close.size !== 2) return;
    for (const delimiter of [...atom.delimiters, ...close.delimiters]) dead.add(delimiter);
  });
  for (let settled = false; !settled; ) {
    for (const delimiter of delimiters) delimiter.stray = dead.has(delimiter);
    for (const token of ["**", "*", "__", "~~", "=="]) pairMarks(atoms, delimiters.filter((delimiter) => delimiter.token === token && !delimiter.stray));
    settled = true;
    // Three stars are bold and italic at once or nothing: with one of the two left over, all three are text.
    for (const atom of atoms) {
      if (atom.kind !== "run" || atom.delimiters.length !== 2 || atom.delimiters[0].stray === atom.delimiters[1].stray) continue;
      for (const delimiter of atom.delimiters) dead.add(delimiter);
      settled = false;
    }
  }
  return atoms
    .map((atom, at) => {
      if (atom.kind === "char") return atom.char;
      if (atom.kind === "escaped") return `\\${atom.char}`;
      // One backslash is enough before a character that cannot be escaped.
      if (atom.kind === "slash") return atoms[at + 1]?.kind === "char" ? "\\" : "\\\\";
      if (atom.plain) return atom.char;
      if (!atom.delimiters.length) return `\\${atom.char}`.repeat(atom.size);
      const hidden = atom.delimiters.filter((delimiter) => delimiter.stray).map((delimiter) => `\\${atom.char}`.repeat(delimiter.token.length));
      return [...hidden, ...atom.delimiters.filter((delimiter) => !delimiter.stray).map((delimiter) => delimiter.token)].join("");
    })
    .join("");
}

/** Straight and English quotation marks become Czech ones: „ opens, “ closes. */
function czechQuotes(text: string): string {
  let source = text;
  // Marks typed as two commas and two apostrophes: ,,slovo''.
  if (/(?:^|[\s(\[]),,(?=\S)/u.test(source)) source = source.replace(/(?<=^|[\s(\[]),,(?=\S)/gu, "„").replace(/(?<=\S)''/gu, "“");
  // The English closing mark after a Czech opening one is a slip of the keyboard. Without a Czech opening mark the
  // paragraph is quoted the English way; its pairs are recognised by the closing mark, which Czech never uses.
  if (source.includes("„")) source = source.replaceAll("”", "“");
  else if (source.includes("”")) source = source.replaceAll("“", "„").replaceAll("”", "“");
  // Every double mark and whether it opens or closes.
  const marks: Array<{ at: number; opens: boolean }> = [];
  let open = 0;
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (char !== "„" && char !== "“" && char !== '"') continue;
    const before = source[index - 1] ?? "";
    const after = source[index + 1] ?? "";
    // A straight mark opens after a space, a bracket or a dash when text follows it directly. After a colon it opens
    // only before a letter or a digit ('řekl:"Pojď"'): before a full stop, a comma or a bracket it closes ('"Pozor:".').
    const start = before === "" || /[\s(\[–—„-]/u.test(before) || (before === ":" && /[\p{L}\p{N}]/u.test(after));
    const opens = char === "„" || (char === '"' && start && after !== "" && !/\s/u.test(after));
    // With no quotation open, a straight mark after a digit is the sign for inches or seconds and stays.
    if (char === '"' && !opens && open === 0 && /\d/u.test(before)) continue;
    marks.push({ at: index, opens });
    open = opens ? open + 1 : Math.max(0, open - 1);
  }
  // The level of each mark: 1 for the outer pair, 2 for a pair inside it. The inner pair gets the single marks,
  // but only when every mark has its partner. Otherwise nothing tells an inner pair from a forgotten closing mark.
  let depth = 0;
  let sound = true;
  const levels = marks.map((mark) => {
    if (mark.opens) return (depth += 1);
    if (depth < 1) sound = false;
    return depth--;
  });
  if (depth !== 0 || levels.some((level) => level > 2)) sound = false;
  const chars = Array.from({ length: source.length }, (_, index) => source[index]);
  marks.forEach((mark, index) => {
    const inner = sound && levels[index] === 2;
    chars[mark.at] = mark.opens ? (inner ? "\u201a" : "„") : inner ? "\u2018" : "“";
  });
  const out = chars.join("");
  if (!sound) return out;
  // Single marks around two or more characters inside a quotation are an inner pair too.
  return out.replace(/„[^„“]*“/gu, (span) => span.replace(/(?<=[\s(\[„])['\u2018](?=\S)([^'\u2018\u2019]{2,}?)(?<=\S)['\u2019](?=[\s.,;:!?)\]…“])/gu, "\u201a$1\u2018"));
}

/** Abbreviations of several one-letter words that are written with spaces: "s. r. o.", "př. n. l.". */
const SPACED_ABBREVIATIONS = ["př.n.l.", "s.r.o.", "v.o.s.", "o.p.s.", "v.v.i.", "a.s.", "k.s.", "n.l.", "t.č.", "m.j.", "z.s.", "z.ú.", "č.p.", "č.j.", "r.o."];
const SPACED_ABBREVIATION = new RegExp(String.raw`(?<![\p{L}\p{N}.@/-])(?:${SPACED_ABBREVIATIONS.map((word) => word.replaceAll(".", String.raw`\.`)).join("|")})(?![\p{L}\p{N}])`, "giu");

function tidyWord(word: string): string {
  if (URL_LIKE.test(word)) return word;
  return word
    // A missing space after a comma or after the end of a sentence: "slovo,slovo", "konec.Začátek".
    .replace(/(?<=\p{L}),(?=\p{L})/gu, ", ")
    .replace(/(?<=\p{Ll})([.!?…])(?=\p{Lu}\p{Ll})/gu, "$1 ")
    // An ellipsis in the middle of a sentence: "mohl…bych".
    .replace(/(?<=\p{L})…(?=\p{Ll})/gu, "… ")
    // 13.12.2026 is written with spaces. 01.02.2007 is the form of official letters and stays: with spaces it
    // would be a form the language institute calls wrong.
    .replace(/(?<![\d.])([1-9]\d?)\.([1-9]\d?)\.(\d{4})(?!\d|\.\d)/gu, "$1. $2. $3")
    // Dimensions take the multiplication sign between spaces (1920 × 1080), "three times" takes it attached (3×).
    // A file name or an address keeps its "x": foto_1920x1080.jpg, example.com/1920x1080.jpg. The word is read
    // without the marks around it, and a slash makes an address only next to a letter: "10x15/13x18" is two formats.
    .replace(/(?<!\b0)(?<=\d)[x×](?=\d)/gu, /[_\\]|\p{L}\/|\/\p{L}|\.\p{Ll}[\p{Ll}\d]{1,3}$/u.test(word.replace(/^[_*~=(„]+|[_*~=.,;:!?)“]+$/gu, "")) ? "$&" : " × ")
    // "Times" stands at the end of the word, before the marks that close it, or before the second half of "2x-3x".
    .replace(/(?<=\d)x(?=[.,;:!?)“\u2018]*$|[-–]\d+x)/gu, "×")
    .replace(SPACED_ABBREVIATION, (match) => match.replace(/\.(?=\p{L})/gu, ". "))
    // A number and its unit are two words. Only these units: anything else after a digit may be a name or a code.
    .replace(/(?<=\d)(km|kg|cm|mm|ml|Kč)(?![\p{L}\p{N}])/gu, " $1")
    .replace(/(?<=\p{L})'(?=\p{L})/gu, "’");
}

/** One paragraph of pasted text, cleaned up. Inline marks (`**bold**`, `==highlight==`) pass through untouched. */
export function tidyParagraph(paragraph: string): string {
  return settled(paragraph, tidyOnce);
}

function tidyOnce(paragraph: string): string {
  // The hyphen U+2010 and the no-break hyphen U+2011 are the hyphen of the keyboard.
  let text = plainSpaces(paragraph).replace(/ {2,}/gu, " ").trim().replace(/[\u2010\u2011]/gu, "-");
  text = text.replace(/(?:\.\s?){2,}\./gu, "…").replace(/…\.+/gu, "…");
  // The space after the dash is only looked at, so that two dashes in a row ("a — - b") both change in one go.
  text = text.replace(/(?<=\S) (?:-{1,2}|—)(?= \S)/gu, " –").replace(/(?<=[\p{L}\p{N}])(?:--|—)(?=[\p{L}\p{N}])/gu, " – ");
  text = czechQuotes(text);
  // Quotation marks and brackets hug what they hold. A bracket after ":", ";" or "-" is the mouth of a smiley.
  text = text.replace(/(?<=[„\u201a]) +(?=\S)/gu, "").replace(/(?<=\S) +(?=[“\u2018](?:[\s.,;:!?)\]…–]|$))/gu, "");
  text = text.replace(/(?<![:;=-])([(\[]) +(?=\S)/gu, "$1").replace(/(?<=[\p{L}\p{N}.!?…“\u2018%]) +(?=[)\]])/gu, "");
  // No space before a comma, a semicolon or the mark that ends a sentence.
  text = text.replace(/(?<=[\p{L}\p{N}…“)\]%]) +(?=[,;](?:\s|$))/gu, "").replace(/(?<=[\p{L}\p{N}“)\]%]) +(?=[.!?]+(?:\s|$|[“)\]]))/gu, "");
  // A comma typed before the space instead of after it ("ven ,ale"), and a space before a colon after a word.
  text = text.replace(/(?<=[\p{L}\p{N}…“)\]%]) +,(?=\p{L})/gu, ", ").replace(/(?<=\p{L}) +:(?=\s|$)/gu, ":");
  // An ellipsis hangs on the word before it: "slovo …" has no space. After a comma or a bracket it stands alone.
  text = text.replace(/(?<=[\p{L}\p{N}]) +…(?=[\s.,;:!?)\]“\u2018]|$)/gu, "…");
  // A hyphen before a temperature is a minus sign.
  text = text.replace(/(?<=^|[\s(])-(?=\d+(?:[.,]\d+)? ?°)/gu, "\u2212");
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
/** A code fence: a row of ticks with no tick after it, or of tildes with no tilde after it. "```kód``` a text" is a line of text. */
const FENCE = /^(?:`{3,}[^`]*|~{3,}[^~]*)$/u;
/**
 * "Slide 3: text", "Snímek č. 4 –", "SLIDE 2". A separator or the end of the line follows the number, so "Snímek 5
 * byl rozmazaný" is text. The separator, the space after it and the text come back as groups 1 to 3.
 */
const SLIDE_LABEL = /^(?:slide|slajd|snímek)\s*(?:č\.\s*)?#?\d{1,2}(?:\s*([:.)–—-])(\s*)(.*)|\s*)$/iu;
/** A page counter alone on its line: "3/7". */
const PAGE_COUNT = /^(\d{1,2})\s?\/\s?(\d{1,2})$/u;
/** A Markdown heading. Hashes that close it stand behind a space; a "#" on the last word ("C#") is text. */
const HEADING = /^#{1,6}\s+(.+?)(?:\s+#+)?\s*$/u;
const BOLD_LINE = /^\*\*([^*]+)\*\*:?$/u;
/** A hyphen, a star, a plus or a bullet before a list item. An en or em dash is left out: it opens direct speech. */
const BULLET = /^([-*+•·\u25aa\u25e6\u2023])\s+(?:\[[ xX]\]\s+)?(.+)$/u;
/** "- 5 °C bylo ráno" is a temperature and no list item. */
const DEGREES = /^[-+]\s\d+(?:[.,]\d+)?\s?°/u;
const MONTHS = "ledna|února|března|dubna|května|června|července|srpna|září|října|listopadu|prosince";
/** "1. text", "2) text". A date is no list number: "13. 12. 2026 jsme odjeli", "5. května jsme se vrátili". */
const NUMBERED = new RegExp(String.raw`^(\d{1,2})[.)]\s+(?!\d{1,2}\.(?:\s|$))(?!(?:${MONTHS})(?!\p{L}))(.+)$`, "u");
/** The marks of a quotation. A ">" right before a digit is "more than": ">90 %". */
const BLOCKQUOTE = /^(?:>(?!\d)\s?)+(.*)$/u;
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
  // "Slide 12-15 ukazuje" holds a range and "Snímek 5. byl nejlepší." an ordinal: both are sentences. The ordinal
  // one ends like a sentence. "Slide 1. úvod do tématu" has no mark at its end and is a label with its title.
  const ordinal = label?.[1] === "." && /^\p{Ll}/u.test(label[3]) && /[.!?…]$/u.test(label[3]);
  const sentence = label && ((/[–—-]/u.test(label[1] ?? "") && label[2] === "" && /^\d/u.test(label[3])) || ordinal);
  if (label && !sentence) return { kind: "break", text: (label[3] ?? "").trim() };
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

/**
 * A line with a row of "=" or of four or more hyphens under it is a heading, Markdown's second way to write one.
 * The row is at least as long as the line and the line is short and no sentence; otherwise the row is a rule the
 * writer drew. Three hyphens are always the slide break.
 */
export function underlinedHeading(line: string, below: string): boolean {
  return /^(?:={3,}|-{4,})$/u.test(below) && below.length >= line.length && line !== "" && line.length <= 60 && !/[.!?…,;:]$/u.test(line) && classifyLine(line).kind === "text";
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
/** A first line with no blank line after it is believed as a title only when it is this short. */
const TITLE_BARE_MAX = 45;
/** A line that opens with a quotation mark or a dash is speech. */
const SPEECH_START = /^["'„“‚«–—-]/u;
/** "Petr: Ahoj": the speaker of a line in a chat. */
const SPEAKER = /^\p{Lu}\p{L}{1,15}: \S/u;

/** The text of a line that may be a title or a subtitle: short, no sentence, no speech, no list item. */
function titleText(line: string): { text: string; marked: boolean } | null {
  const heading = HEADING.exec(line);
  const bold = heading ? null : boldLineHeading(line);
  const text = (heading ? heading[1] : (bold ?? line)).replace(/^\*\*(.+)\*\*$/u, "$1").trim();
  // A line of marks or emoji alone ("?", three flames) names nothing.
  if (text.length > TITLE_MAX || !/[\p{L}\p{N}]/u.test(text)) return null;
  const marked = heading !== null || bold !== null;
  if (!marked && (/[.,;:…]$/u.test(text) || SPEECH_START.test(text) || classifyLine(line).kind !== "text" || threadPart(line))) return null;
  return { text, marked };
}

/**
 * The cover shows plain text. The title gets the same cleanup as a paragraph, loses the marks that would format
 * it and keeps the ones that are text ("5 * 3"). A full stop or an exclamation mark at its end goes, unless the
 * stop belongs to an abbreviation.
 */
function coverText(text: string): string {
  const plain = plainText(escapeStrayMarks(tidyParagraph(markdownInline(text)))).trim();
  // The full stop of an abbreviation belongs to it: "s. r. o.", "atd.".
  return /(?:^|\s)(?:\p{Ll}\. \p{Ll}|atd|apod|atp|aj)\.$/u.test(plain) ? plain : plain.replace(/[.!]+$/u, "").trim();
}

/**
 * A first line that reads as a title: short, without a full stop at its end, no speech, and followed by a much
 * longer text. It is set apart by a blank line (a line of spacer characters counts as one), written as a Markdown
 * heading, or it stands right above a line at least twice its length. A second short line before the blank line
 * is the subtitle. A short first paragraph followed by another short one is a run of opening lines and no title.
 * Returns the title, the subtitle if there is one, and the text without them.
 */
export function leadingTitle(raw: string): { title: string; rest: string; subtitle?: string } | null {
  const lines = cleanLines(raw);
  const at = lines.findIndex(Boolean);
  if (at < 0) return null;
  // An underlined first line reads as the heading it is.
  if (underlinedHeading(lines[at], lines[at + 1] ?? "")) lines.splice(at, 2, `# ${lines[at]}`);
  const title = titleText(lines[at]);
  if (!title) return null;
  const second = lines[at + 1] ?? "";
  // The first paragraph from a line on: its lines up to the next blank one.
  const paragraphFrom = (index: number) => {
    const from = lines.findIndex((line, position) => position >= index && line !== "");
    const to = from < 0 ? -1 : lines.findIndex((line, position) => position > from && line === "");
    return from < 0 ? [] : lines.slice(from, to < 0 ? undefined : to);
  };
  let skip = 1;
  let subtitle: string | undefined;
  if (second) {
    const below = titleText(second);
    const chat = SPEAKER.test(lines[at]) && SPEAKER.test(second);
    if (below && !chat && lines[at + 2] === "" && (paragraphFrom(at + 2)[0]?.length ?? 0) >= 2 * title.text.length) {
      // Two short lines and then a blank one: a title and its subtitle.
      subtitle = coverText(below.text);
      skip = 2;
    } else if (!title.marked) {
      // No blank line: a short line right above a long one.
      if (chat || title.text.length >= TITLE_BARE_MAX || /[!?]$/u.test(title.text) || second.length < 2 * title.text.length) return null;
    }
  }
  const rest = lines.slice(at + skip).join("\n").replace(/^\n+/u, "");
  if (rest.trim().length < Math.max(80, title.text.length * 2)) return null;
  // "Nikdy jsem nevěřil na náhody", a blank line, "Až do toho dne": the first of several one-line paragraphs.
  const next = paragraphFrom(at + skip);
  if (!title.marked && (second === "" || subtitle !== undefined) && next.length === 1 && next[0].length <= TITLE_MAX) return null;
  return { title: coverText(title.text), ...(subtitle ? { subtitle } : {}), rest };
}
