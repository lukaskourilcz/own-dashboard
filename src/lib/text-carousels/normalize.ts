/**
 * Turns pasted story text into paragraphs. Text copied from a book, a PDF or an e-mail arrives hard-wrapped: every
 * printed line is a line of its own, words are hyphenated at line ends ("důle-\nžitá"), a compound broken at its own
 * hyphen repeats it on the next line ("pár-\n-slov", the Czech rule), and blank lines mark page breaks in
 * mid-sentence. Text typed by hand, a poem, a chat or a list has one paragraph per line. Both become one string per
 * paragraph with single spaces.
 */

import { cleanLines } from "./tidy";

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
const WORD_HYPHEN_END = /\p{L}-$/u;
const LOWER_START = /^\p{Ll}/u;
/** A line that goes on in mid-sentence: a lower-case letter or a digit, after a quote, a bracket or a repeated hyphen. */
const RUNS_ON_START = /^["'„“‚(«\[-]*[\p{Ll}\d]/u;
/** A sentence ends inside the line and another one starts on it. */
const MID_SENTENCE = /[.!?…]["'“”»)\]]*\s+\S/u;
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
 * `null` between them wherever a blank line, a rule or another line that is no running text stands.
 */
function wrapOf(lines: ReadonlyArray<string | null>): Wrap {
  const filled = lines.filter((line): line is string => line !== null);
  const lengths = filled.map((line) => line.length).sort((a, b) => b - a);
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
  const fixed = share(column) >= WRAPPED_SHARE;
  const limit = fixed ? column : PAGE_FULL * column;
  const cues = open.filter(([line, next]) => proseCue(line, next)).length;
  const openLines = filled.slice(0, -1).filter((line) => !ended(line)).length;
  // Two or three unfinished lines cannot show whether they are prose; from four on they have to.
  const enough = running.length >= 4 ? cues >= CUE_SHARE * open.length : running.length === 3 || (running.length === 2 && fixed && cues > 0);
  const believable = column <= MAX_COLUMN && (column >= MIN_COLUMN || (column >= MIN_EXACT_COLUMN && fixed && running.length >= 4 && cues >= NARROW_CUE_SHARE * open.length));
  const wrapped =
    believable && enough && share(limit) >= WRAPPED_SHARE && openLines / Math.max(1, filled.length - 1) >= OPEN_SHARE && running.length > (1 - CAPITAL_SHARE) * open.length;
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
 */
export function joinWrapped(before: string, next: string, options: { keepHyphen?: boolean } = {}): string {
  if (WORD_HYPHEN_END.test(before)) {
    // A compound broken at its own hyphen repeats it on the next line: one of the two goes.
    if (next.startsWith("-")) return before + next.slice(1);
    if (options.keepHyphen || !LOWER_START.test(next) || (LI_START.test(next) && BEFORE_LI.test(before))) return before + next;
    return before.slice(0, -1) + next;
  }
  return `${before} ${next}`;
}

/**
 * The paragraphs of a paste and what was detected about it, for the dialog that offers the owner the other two
 * readings of the line breaks. `paragraphs` holds `SLIDE_BREAK` where the text asks for a new slide.
 */
export function storyShape(raw: string, options: StoryOptions = {}): StoryShape {
  const mode = options.lineBreaks ?? "auto";
  const lines = cleanLines(raw);
  const running = lines.map((line) => (line && !BREAK_LINE.test(line) ? line : null));
  const wrap = wrapOf(running);
  const wrapped = mode === "auto" ? wrap.wrapped : mode === "join";
  // A page repeats the hyphen of a broken compound; an e-mail never does.
  const keepHyphen = wrap.fixed && !running.some((line, index) => line?.startsWith("-") && WORD_HYPHEN_END.test(running[index - 1] ?? ""));
  const paragraphs: string[] = [];
  let current = "";
  let previous = "";
  let blank = false;
  const flush = () => {
    if (current) paragraphs.push(current);
    current = "";
  };
  for (const line of lines) {
    if (!line) {
      blank = true;
      continue;
    }
    if (BREAK_LINE.test(line)) {
      flush();
      if (paragraphs.length && paragraphs[paragraphs.length - 1] !== SLIDE_BREAK) paragraphs.push(SLIDE_BREAK);
    } else if (!current) {
      current = line;
    } else if (joins(mode, wrap, current, previous, line, blank)) {
      current = joinWrapped(current, line, { keepHyphen });
    } else {
      flush();
      current = line;
    }
    previous = line;
    blank = false;
  }
  flush();
  if (paragraphs[paragraphs.length - 1] === SLIDE_BREAK) paragraphs.pop();
  return { paragraphs: paragraphs.map((paragraph) => paragraph.replace(/ {2,}/g, " ")), wrapped, lines: running.filter((line) => line !== null).length };
}

/**
 * Whether a line continues the paragraph before it. In a wrapped paste it does when the line before it was full,
 * ended in a hyphenated word or in a preposition, or stopped in mid-sentence before a lower-case start and was not
 * short. A blank line is then a page break, and the text runs on over it only when the sentence before it is
 * unfinished.
 */
function joins(mode: LineBreaks, wrap: Wrap, current: string, previous: string, line: string, blank: boolean): boolean {
  if (mode === "keep") return false;
  if (mode === "join") return !blank;
  if (!wrap.wrapped) return false;
  const closed = ended(current);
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
