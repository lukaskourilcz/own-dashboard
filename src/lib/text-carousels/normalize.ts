/**
 * Turns pasted story text into paragraphs. Text copied from a book, a PDF or an e-mail arrives hard-wrapped: every
 * printed line is a line of its own, words are hyphenated at line ends ("důle-\nžitá"), a compound broken at its own
 * hyphen repeats it on the next line ("pár-\n-slov", the Czech rule), and blank lines mark page breaks in
 * mid-sentence. Text typed by hand, a poem, a chat or a list has one paragraph per line. Both become one string per
 * paragraph with single spaces.
 *
 * Every line is read first: a rule or a slide label parts two slides, a heading starts a slide, a list item stays a
 * paragraph of its own. Each paragraph is then cleaned up to Czech typography. Reading the result a second time
 * changes nothing.
 */

import { boldLineHeading, classifyLine, cleanLines, escapeStrayMarks, isThread, lineIndents, markdownInline, threadPart, tidyParagraph, underlinedHeading } from "./tidy";

/** A line of three or more dashes forces a new slide when a story is split. */
export const SLIDE_BREAK = "---";

/**
 * What a single line break means. "auto" decides from the lines themselves, "join" takes every single line break
 * for a wrap (blank lines still part paragraphs) and "keep" makes every line a paragraph of its own.
 */
export type LineBreaks = "auto" | "join" | "keep";
export type StoryOptions = { lineBreaks?: LineBreaks };
/** The paragraphs of a paste, whether its single line breaks were read as wraps, and how many lines held text. */
export type StoryShape = { paragraphs: string[]; wrapped: boolean; lines: number };

const SENTENCE_END = /[.!?…]["'“”»)\]*_~=]*$/u;
/** An emoji closes a line of a caption the way a full stop does. */
const EMOJI_END = /\p{Extended_Pictographic}\ufe0f?$/u;
const BREAK_LINE = /^-{3,}$/;
/** The marks of a quotation, as tidy.ts reads them: not a ">" right before a digit. */
const QUOTE_MARKS = /^(?:>(?!\d)\s?)+/u;
/** A code fence, the same pattern as in tidy.ts. It tells a fence from the rule under the head of a table. */
const FENCE = /^(?:`{3,}[^`]*|~{3,}[^~]*)$/u;
const STAR_BULLET = /^\*\s/u;
const WORD_HYPHEN_END = /\p{L}-$/u;
const LOWER_START = /^\p{Ll}/u;
/** A line that goes on in mid-sentence: a lower-case letter or a digit, after a quote, a bracket or a repeated hyphen. */
const RUNS_ON_START = /^["'„“‚(«\[-]*[\p{Ll}\d]/u;
/** A sentence ends inside the line and another one starts on it. */
const MID_SENTENCE = /[.!?…]["'“”»)\]]*\s+\S/u;
/** The same, and the new sentence starts with a capital. "popř. polohrubé" and a chat typed in lower case hold none. */
const NEW_SENTENCE = /[.!?…]["'“”»)\]]*\s+["'„“‚(«\[–—-]*\p{Lu}/u;
/** A word no writer ends a line of his own with: a one-letter word, a common preposition, conjunction or relative pronoun. */
const FUNCTION_WORD_END =
  /(?:^| )(?:a|i|k|s|v|z|o|u|do|na|od|po|ve|ze|ke|za|pro|při|nad|pod|bez|před|přes|mezi|se|si|že|aby|když|nebo|ale|ani|než|či|protože|pokud|jestli|kter(?:ý|á|é|ou|ého|ému|ým|ých|ými|í)|jehož|jejíž|jejichž)$/u;
/** Verb forms that take the conditional "-li" ("bude-li"). "je" is left out: "jeli" is a word of its own. */
const BEFORE_LI =
  /(?:^|[^\p{L}])(?:bude|budeš|budeme|budete|budou|nebude|nebudou|jsi|jsme|jste|jsou|není|nejsou|má|máš|máme|máte|mají|nemá|nemají|lze|nelze|chce|chceš|chcete|chtějí|jde|půjde|přijde|dá|stane|zbude|platí|víš|byl|byla|bylo|měl|měla|ne)-$/iu;
const LI_START = /^li(?!\p{L})/u;

/** The narrowest column a wrap is believed at. Poems, chats and lists have shorter lines and are never joined. */
const MIN_COLUMN = 38;
/** A narrower column counts only when every break sits right at it and the lines read as prose. */
const MIN_EXACT_COLUMN = 28;
/** The widest one. Longer lines are paragraphs somebody typed. */
const MAX_COLUMN = 150;
/** The share of mid-sentence line breaks a column must explain before the paste counts as wrapped. */
const WRAPPED_SHARE = 0.7;
/**
 * The share of those breaks that must sit right at the column before the paste counts as an e-mail. A fixed column
 * explains every one of them. A page in a proportional face explains most, and its short lines are no paragraph ends.
 */
const FIXED_SHARE = 0.9;
/** In a wrapped paste at least this share of lines stops in the middle of a sentence. */
const OPEN_SHARE = 0.3;
/** When this share of the lines after an unfinished line starts with a capital, somebody typed sentences without full stops. */
const CAPITAL_SHARE = 0.6;
/** Lines of a typeset page differ in length; one that reaches this share of the column counts as full. */
const PAGE_FULL = 0.75;
/**
 * The share of unfinished lines that must show a mark of prose (see `proseCue`). Measured on the four sample texts
 * wrapped at 38 to 150 columns: never under 0.5. A poem or a list of long lines shows none.
 */
const CUE_SHARE = 0.15;
/** The same share for a column under `MIN_COLUMN`, where a poem is the likelier source. */
const NARROW_CUE_SHARE = 0.4;
/** A line under this share of the column was ended by its writer: a heading, a list item, a greeting. */
const SHORT_LINE = 0.5;

type Wrap = {
  /** Most single line breaks were made by a column and not by the writer. */
  wrapped: boolean;
  /** Every break falls exactly where the next word stopped fitting: an e-mail or a terminal, not a typeset page. */
  fixed: boolean;
  /** Whether the break between two lines was made by the column: the first word of `next` did not fit. */
  full: (line: string, next: string) => boolean;
  /** Whether a line is too short to have been cut by the column, whatever word follows it. */
  short: (line: string) => boolean;
};

/** Whether a line stops where its writer could have stopped: at the end of a sentence or at an emoji. */
function ended(line: string): boolean {
  return SENTENCE_END.test(line) || EMOJI_END.test(line);
}

/**
 * Marks of running prose cut by a column: a hyphenated word, a sentence that ends inside the line while the line
 * itself stops in mid-sentence, or a line that ends in a word that cannot end a line a writer made.
 */
function proseCue(line: string, next: string): boolean {
  return (WORD_HYPHEN_END.test(line) && /^[\p{Ll}-]/u.test(next)) || MID_SENTENCE.test(line) || FUNCTION_WORD_END.test(line);
}

function firstWord(line: string): string {
  const space = line.indexOf(" ");
  return space < 0 ? line : line.slice(0, space);
}

/**
 * Reads the wrap column off the lines: the longest length that at least three lines (a quarter of them) come close
 * to. A break was made by the column when the next word would have run past it. Only breaks in mid-sentence count
 * as evidence: the line before is unfinished and the line after starts in lower case. Runs of lines are given with
 * `null` between them wherever a blank line, a rule or another line that is no running text stands. The lines of
 * list items come in `others`: a column cut them too, so their lengths help to find it, but where they end says
 * nothing about a wrap.
 */
function wrapOf(lines: ReadonlyArray<string | null>, others: readonly string[] = []): Wrap {
  const filled = lines.filter((line): line is string => line !== null);
  const lengths = [...filled, ...others].map((line) => line.length).sort((a, b) => b - a);
  const need = Math.max(3, Math.ceil(lengths.length / 4));
  let column = 0;
  for (let index = 0, last = 0; index < lengths.length && !column; index += 1) {
    if (index > 0 && lengths[index] === lengths[index - 1]) continue;
    last = Math.max(last, index);
    while (last + 1 < lengths.length && lengths[last + 1] >= 0.8 * lengths[index]) last += 1;
    if (last - index + 1 >= need) column = lengths[index];
  }
  const open: Array<[string, string]> = [];
  for (let index = 0; index + 1 < lines.length; index += 1) {
    const line = lines[index];
    const next = lines[index + 1];
    if (line !== null && next !== null && !ended(line)) open.push([line, next]);
  }
  const running = open.filter(([, next]) => RUNS_ON_START.test(next));
  const reach = (line: string, next: string) => line.length + 1 + firstWord(next).length;
  const share = (limit: number) => (running.length ? running.filter(([line, next]) => reach(line, next) > limit).length / running.length : 0);
  // A short line was ended by its writer (a greeting, a sign-off), not by the column: it says nothing about the kind of wrap.
  const cut = running.filter(([line]) => line.length >= SHORT_LINE * column);
  const fixed = cut.length > 0 && cut.filter(([line, next]) => reach(line, next) > column).length >= FIXED_SHARE * cut.length;
  const limit = fixed ? column : PAGE_FULL * column;
  const cues = open.filter(([line, next]) => proseCue(line, next)).length;
  const openLines = filled.slice(0, -1).filter((line) => !ended(line)).length;
  // Two or three unfinished lines cannot show whether they are prose; from four on they have to.
  const enough = running.length >= 4 ? cues >= CUE_SHARE * open.length : running.length === 3 || (running.length === 2 && fixed && cues > 0);
  const believable = column <= MAX_COLUMN && (column >= MIN_COLUMN || (column >= MIN_EXACT_COLUMN && fixed && running.length >= 4 && cues >= NARROW_CUE_SHARE * open.length));
  // Lines in lower case are verse, a chat or a list as often as a wrap. A wrap shows a sentence that ends ahead of
  // the last line (at a line end with no line in lower case right after it, or inside a line before a capital) or a
  // line cut after a word no writer ends a line with. The mark after the last line shows nothing: a poem or a list
  // may close with one too.
  const last = lines.reduce((at: number, line, index) => (line === null ? at : index), 0);
  const closed = lines.slice(0, last).some((line, index) => line !== null && ended(line) && !LOWER_START.test(lines[index + 1] ?? ""));
  const shown =
    closed ||
    others.some(ended) ||
    [...filled, ...others].some((line) => NEW_SENTENCE.test(line)) ||
    open.some(([line, next]) => FUNCTION_WORD_END.test(line) || (WORD_HYPHEN_END.test(line) && /^[\p{Ll}-]/u.test(next)));
  const wrapped =
    believable && enough && shown && share(limit) >= WRAPPED_SHARE && openLines / Math.max(1, filled.length - 1) >= OPEN_SHARE && running.length > (1 - CAPITAL_SHARE) * open.length;
  return { wrapped, fixed, full: (line, next) => reach(line, next) > limit, short: (line) => line.length < SHORT_LINE * column };
}

/**
 * Whether the lines come from a page, an e-mail or another source that broke them at a column. Single line breaks
 * of such a paste are joined; those of typed text, a poem, a chat or a list each start a paragraph.
 */
export function looksHardWrapped(lines: string[]): boolean {
  return wrapOf(lines.map((line) => (line && !BREAK_LINE.test(line) ? line : null))).wrapped;
}

/**
 * Joins the next printed line to the text before it, undoing line-end hyphenation. A typeset page hyphenates words,
 * so the hyphen goes unless a capital follows ("Praha-\nBrno") or the next line is the conditional "li" after a verb
 * ("bude-\nli"). An e-mail never hyphenates and breaks only after a real hyphen: `keepHyphen` keeps every one.
 * A hyphen before "a", "i", "nebo", "až" or "ani" stays with a space after it in both.
 */
export function joinWrapped(before: string, next: string, options: { keepHyphen?: boolean } = {}): string {
  if (WORD_HYPHEN_END.test(before)) {
    // A compound broken at its own hyphen repeats it on the next line: one of the two goes.
    if (next.startsWith("-")) return before + next.slice(1);
    // "dvou- a třípokojové": the hyphen stands for the rest of the word. No divided word leaves one of these as its rest.
    if (/^(?:a|i|nebo|až|ani)\s/u.test(next)) return `${before} ${next}`;
    if (options.keepHyphen || !LOWER_START.test(next) || (LI_START.test(next) && BEFORE_LI.test(before))) return before + next;
    return before.slice(0, -1) + next;
  }
  return `${before} ${next}`;
}

/** One line of a paste, read. */
type Line =
  | { kind: "blank" }
  | { kind: "break" }
  | { kind: "heading"; text: string }
  /** `line` is the line as pasted, `star` says that a star was its bullet, `indent` how far the line was indented. */
  | { kind: "item"; text: string; line: string; star: boolean; indent: number }
  /** `alone` marks a line of a code block: it never joins another line. */
  | { kind: "text"; text: string; alone: boolean };

/** A short line in capitals with no full stop at its end. */
function inCapitals(text: string): boolean {
  if (text.length > 60 || /[.!…,;]$/u.test(text) || /\p{Ll}/u.test(text)) return false;
  return (text.match(/\p{Lu}/gu) ?? []).length >= 4;
}

/** The text of a line that is bold from end to end and is no sentence. "**Title**:" keeps its colon. */
function boldHeading(text: string): string | null {
  const inner = boldLineHeading(text);
  if (inner === null || /[.…,;]$/u.test(inner)) return null;
  return text.endsWith(":") ? `${inner}:` : inner;
}

/**
 * Reads every line by itself: blank lines, rules and slide labels, headings, list items, text. The counters of a
 * numbered thread ("1/", "2/7") go and each part starts a slide. The marks around a code block go and its lines
 * stay, each a paragraph. `indents` holds how far each line was indented before it was trimmed.
 */
function readLines(lines: string[], indents: readonly number[] = []): Line[] {
  // Inside a quoted block every ">" is a quotation mark, also right before a digit. The block is a run of lines
  // that start with ">", at least one of them not before a digit.
  const quoted = lines.map(() => false);
  for (let from = 0, to = 0; from < lines.length; from = to + 1) {
    to = from;
    while (lines[to]?.startsWith(">")) to += 1;
    if (lines.slice(from, to).some((line) => QUOTE_MARKS.test(line))) quoted.fill(true, from, to);
  }
  // A backslash at the end of a line is Markdown for a line break.
  const stripped = lines.map((line, index) => line.replace(quoted[index] ? /^(?:>\s?)+/u : QUOTE_MARKS, "").replace(/(?<!\\)\\$/u, "").trim());
  const thread = isThread(stripped.filter(Boolean));
  const out: Line[] = [];
  let fenced = false;
  // A line that is a paragraph by itself: no running text stands right above it.
  const lone = (index: number) => !stripped[index - 1] || classifyLine(stripped[index - 1]).kind !== "text";
  for (const [index, line] of stripped.entries()) {
    // A lone line with a row under it is a heading, and the row goes.
    if (!fenced && lone(index) && underlinedHeading(line, stripped[index + 1] ?? "")) {
      out.push({ kind: "heading", text: line });
      continue;
    }
    if (!fenced && index > 0 && lone(index - 1) && underlinedHeading(stripped[index - 1], line)) {
      out.push({ kind: "blank" });
      continue;
    }
    const part = thread ? threadPart(line) : null;
    const read = part ? ({ kind: "break", text: part.text } as const) : classifyLine(line);
    if (read.kind === "skip") {
      if (FENCE.test(line)) fenced = !fenced;
      out.push({ kind: "blank" });
    } else if (read.kind === "break") {
      out.push({ kind: "break" });
      if (read.text) out.push({ kind: "text", text: read.text, alone: fenced });
    } else if (read.kind === "heading") {
      out.push({ kind: "heading", text: read.text });
    } else if (read.kind === "item") {
      out.push({ kind: "item", text: read.text, line, star: STAR_BULLET.test(line), indent: indents[index] ?? 0 });
    } else {
      out.push(read.text ? { kind: "text", text: read.text, alone: fenced } : { kind: "blank" });
    }
  }
  return out;
}

/**
 * Settles what a line is from the lines around it. A line in bold is a heading when text follows it. A single
 * line after a star is a footnote and no list: a list has a second star next to it.
 */
function settleLines(lines: Line[]): Line[] {
  // The nearest line with text after and before each line.
  const after: Array<Line | undefined> = [];
  const before: Array<Line | undefined> = [];
  for (let index = lines.length - 1, seen: Line | undefined; index >= 0; index -= 1) {
    after[index] = seen;
    if (lines[index].kind !== "blank") seen = lines[index];
  }
  for (let index = 0, seen: Line | undefined; index < lines.length; index += 1) {
    before[index] = seen;
    if (lines[index].kind !== "blank") seen = lines[index];
  }
  const starred = (line: Line | undefined) => line?.kind === "item" && line.star;
  // "+ levné" next to "- daleko": the marks are a plus and a minus sign, and one bullet for both would hide which
  // is which. A run of items that holds both keeps them. Blank lines do not end the run. The items stand at one
  // depth: a nested list that changes its marker with the level gets its bullets.
  const sign = (line: Line) => (line.kind === "item" ? (/^[+-](?=\s)/u.exec(line.line)?.[0] ?? "") : "");
  const filled = lines.map((_, index) => index).filter((index) => lines[index].kind !== "blank");
  const signed = new Set<number>();
  for (let from = 0; from < filled.length; from += 1) {
    let to = from;
    while (to < filled.length && sign(lines[filled[to]])) to += 1;
    const run = filled.slice(from, to).map((index) => lines[index]);
    const level = new Set(run.map((line) => (line.kind === "item" ? line.indent : 0))).size === 1;
    if (level && new Set(run.map(sign)).size === 2) for (const index of filled.slice(from, to)) signed.add(index);
    from = Math.max(from, to - 1);
  }
  return lines.map((line, index) => {
    if (line.kind === "item" && signed.has(index)) return { ...line, text: sign(line) + line.text.slice(1) };
    const next = after[index];
    if (line.kind === "item" && line.star && !starred(next) && !starred(before[index])) return { kind: "text", text: line.line, alone: false };
    if (line.kind !== "text" || line.alone || !next || next.kind === "break") return line;
    const bold = boldHeading(line.text);
    return bold === null ? line : { kind: "heading", text: bold };
  });
}

/**
 * Finds the headings that only show once the paragraphs stand: a paragraph that is one short line in capitals
 * (in a wrapped paste it stood between blank lines), or one that is bold from end to end. Text has to follow it,
 * and after capitals that text is not in capitals too, or the whole paste is shouting. Read from the end, so
 * that two headings in a row are both found.
 */
function settleParagraphs(parts: Array<Paragraph | null>): void {
  for (let index = parts.length - 2; index >= 0; index -= 1) {
    const part = parts[index];
    const next = parts[index + 1];
    if (!part || part.kind !== "text" || !next) continue;
    const bold = boldHeading(part.text);
    if (bold !== null) parts[index] = { kind: "heading", text: bold };
    else if (inCapitals(part.text) && !(next.kind === "text" && inCapitals(next.text))) parts[index] = { kind: "heading", text: part.text };
  }
}

type Paragraph = { kind: "text" | "item" | "heading"; text: string };

/**
 * One paragraph, cleaned up: Markdown the slides cannot show goes, Czech typography comes, and a star or another
 * mark that formats nothing gets a backslash, so that the editor draws it instead of reading it.
 */
function cleanParagraph(text: string): string {
  return escapeStrayMarks(tidyParagraph(markdownInline(text)));
}

/**
 * The paragraphs of a paste and what was detected about it, for the dialog that offers the owner the other two
 * readings of the line breaks. `paragraphs` holds `SLIDE_BREAK` where the text asks for a new slide. A heading is
 * a paragraph of its own, written in bold, with a slide break before it unless the text starts with it.
 *
 * "Split the text again" reads the paragraphs of the slides a second time, one per line. That must change
 * nothing, so the result is read again here until it stands. It almost always stands at once; it does not when
 * joined lines start like something else, as a lone "#" joined to the line after it starts like a heading.
 */
export function storyShape(raw: string, options: StoryOptions = {}): StoryShape {
  const shape = readStory(raw, options.lineBreaks ?? "auto");
  for (let pass = 0; pass < 4; pass += 1) {
    const again = readStory(shape.paragraphs.join("\n"), "keep").paragraphs;
    if (again.length === shape.paragraphs.length && again.every((paragraph, index) => paragraph === shape.paragraphs[index])) break;
    shape.paragraphs = again;
  }
  return shape;
}

function readStory(raw: string, mode: LineBreaks): StoryShape {
  const lines = settleLines(readLines(cleanLines(raw), lineIndents(raw)));
  // Only running text shows a wrap column. A list item is a line its writer ended.
  const running = lines.map((line) => (line.kind === "text" && !line.alone ? line.text : null));
  const wrap = wrapOf(
    running,
    lines.flatMap((line) => (line.kind === "item" ? [line.line] : [])),
  );
  const joining = mode === "join" || (mode === "auto" && wrap.wrapped);
  // A page divides words at its line ends more often than it holds a hyphenated word. An e-mail breaks only the
  // compounds it holds, so two divided words that outnumber the hyphens inside the lines show a page.
  const divided = running.filter((line, index) => line && WORD_HYPHEN_END.test(line) && LOWER_START.test(running[index + 1] ?? "")).length;
  const hyphenated = running.reduce((sum: number, line) => sum + (line?.match(/\p{L}-\p{L}/gu)?.length ?? 0), 0);
  // A page also repeats the hyphen of a broken compound; an e-mail never does.
  const repeated = running.some((line, index) => line?.startsWith("-") && WORD_HYPHEN_END.test(running[index - 1] ?? ""));
  const keepHyphen = wrap.fixed && !(divided >= 2 && divided > hyphenated) && !repeated;
  const parts: Array<Paragraph | null> = [];
  let current: Paragraph | null = null;
  let previous = "";
  let blank = false;
  const flush = () => {
    if (current) parts.push(current);
    current = null;
  };
  lines.forEach((line, index) => {
    if (line.kind === "blank") {
      blank = true;
      return;
    }
    if (line.kind === "break" || line.kind === "heading") {
      flush();
      parts.push(line.kind === "break" ? null : { kind: "heading", text: line.text });
      previous = "";
    } else if (line.kind === "item" && (!joining || !current || listed(wrap, current, previous, line.line, blank, lines[index - 1], lines[index + 1]))) {
      flush();
      current = { kind: "item", text: line.text };
      previous = line.line;
    } else {
      // Running text, or a line of a wrapped paragraph that only starts like a list item.
      const text = line.kind === "item" ? line.line : line.text;
      const alone = line.kind === "text" && line.alone;
      if (current && !alone && joins(mode, wrap, current, previous, text, blank)) current.text = joinWrapped(current.text, text, { keepHyphen });
      else {
        flush();
        current = { kind: "text", text };
      }
      if (alone) flush();
      previous = alone ? "" : text;
    }
    blank = false;
  });
  flush();
  // Clean every paragraph and drop those that hold nothing after it, such as a line with only a picture.
  const cleaned = parts.map((part) => (part ? { kind: part.kind, text: cleanParagraph(part.text) } : null)).filter((part) => !part || part.text);
  settleParagraphs(cleaned);
  const paragraphs: string[] = [];
  let afterHeading = false;
  for (const part of cleaned) {
    if (!part || (part.kind === "heading" && !afterHeading)) {
      if (paragraphs.length && paragraphs[paragraphs.length - 1] !== SLIDE_BREAK) paragraphs.push(SLIDE_BREAK);
    }
    if (!part) continue;
    // Bold inside a bold heading would only end it early. A star behind a backslash is text and stays.
    paragraphs.push(part.kind === "heading" ? `**${part.text.replace(/(\\[\s\S])|\*\*/gu, "$1")}**` : part.text);
    afterHeading = part.kind === "heading";
  }
  if (paragraphs[paragraphs.length - 1] === SLIDE_BREAK) paragraphs.pop();
  return { paragraphs, wrapped: mode === "auto" ? wrap.wrapped : mode === "join", lines: lines.filter((line) => line.kind !== "blank" && line.kind !== "break").length };
}

/**
 * Whether a line that starts like a list item is one, in a paste whose line breaks are joined. It is when it
 * follows a blank line, a colon or another item, when the next line is an item too, or when the line before it
 * stopped short of the wrap column. Otherwise a wrapped sentence just happens to go on with "- " or "2. ".
 */
function listed(wrap: Wrap, current: Paragraph, previous: string, line: string, blank: boolean, above: Line | undefined, below: Line | undefined): boolean {
  if (blank || current.kind === "item" || previous.endsWith(":")) return true;
  if (above?.kind === "item" || below?.kind === "item") return true;
  return wrap.wrapped && !wrap.full(previous, line);
}

/**
 * Whether a line continues the paragraph before it. In a wrapped paste it does when the line before it was full,
 * ended in a hyphenated word or in a preposition, or stopped in mid-sentence before a lower-case start and was not
 * short. A blank line is then a page break, and the text runs on over it only when the sentence before it is
 * unfinished. A list item goes on only when its line was full, and never over a blank line.
 */
function joins(mode: LineBreaks, wrap: Wrap, current: Paragraph, previous: string, line: string, blank: boolean): boolean {
  if (mode === "keep") return false;
  if (mode === "join") return !blank;
  if (!wrap.wrapped) return false;
  if (current.kind === "item") return !blank && (wrap.full(previous, line) || WORD_HYPHEN_END.test(previous));
  const closed = ended(current.text);
  const unfinished = !closed && (FUNCTION_WORD_END.test(previous) || (LOWER_START.test(line) && !wrap.short(previous)));
  const runsOn = wrap.full(previous, line) || WORD_HYPHEN_END.test(previous) || unfinished;
  return blank ? !closed && runsOn : runsOn;
}

/** The paragraphs of pasted story text, with `SLIDE_BREAK` where the text asks for a new slide. */
export function normalizeStoryText(raw: string, options: StoryOptions = {}): string[] {
  return storyShape(raw, options).paragraphs;
}

/** Paragraphs of a slide's body as the editor holds them: one per line, blank lines ignored. */
export function bodyParagraphs(body: string): string[] {
  return cleanLines(body).filter(Boolean);
}
