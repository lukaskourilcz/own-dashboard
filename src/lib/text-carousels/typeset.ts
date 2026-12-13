/**
 * Justified typesetting for slide text without hyphenation. Words are never split; a compound wider than the line
 * may break after its own hyphens, and the next line then repeats the hyphen (Czech rule). Line breaks are chosen
 * for the whole paragraph at once (a small Knuth–Plass) so word gaps stay even. One-letter Czech prepositions and
 * conjunctions stay with the next word (ČSN 01 6910), and a free-standing dash stays with the word before it.
 */

import { parseInline, sameStyle, type InlineStyle, type Run } from "./inline";
import type { Align } from "./model";

/** Width of a string in the font being set, in slide pixels. */
export type Measure = (text: string) => number;
/** The measure of text in an inline style: bold text is measured in the bold weight, italics as upright. */
export type StyleMeasure = (style: InlineStyle) => Measure;

type Token = { runs: Run[]; text: string; width: number; glue: "space" | "none" };

/** A piece of one style inside a set word; `x` counts from the start of the line. */
export type SetRun = { text: string; x: number; width: number; style: InlineStyle };
export type SetWord = { text: string; x: number; width: number; runs: SetRun[] };
export type SetLine = { words: SetWord[]; justified: boolean };
export type SetParagraph = SetLine[];
export type Typeset = { paragraphs: SetParagraph[]; lines: number; tooWide: string[] };
export type TypesetOptions = {
  align?: Align;
  uppercase?: boolean;
  /** Measures for formatted runs; without it every run is measured with `measure`. */
  measureStyle?: StyleMeasure;
};

const NBSP = "\u00a0";
const ONE_LETTER = /^["'„“«(]?[vkszouaiVKSZOUAI]$/u;
const DASH = /^[–—-]$/u;
/** Spaces may shrink to this share of their width before a line counts as too full. */
const MIN_SPACE = 0.8;
const HYPHEN_BREAK_PENALTY = 60;
const LONELY_LAST_WORD_PENALTY = 15;
/** A line that cannot be justified (one word) is worse than any amount of stretch. */
const UNJUSTIFIABLE_LINE_COST = 10_000;
/** The most a loose line may cost, so one loose line always beats two lines of one word. */
const LOOSE_LINE_CAP = UNJUSTIFIABLE_LINE_COST - 1;
/** A line whose spaces would grow past this many times their width is set flush left instead. */
const MAX_STRETCH = 4;
/** A compound wider than this share of the line may break after its inner hyphens. */
const BREAKABLE_COMPOUND = 1 / 3;

/** Words of a paragraph with ties applied: a tied group is joined by no-break spaces. */
export function tieWords(paragraph: string): string[] {
  return tieRunWords(paragraph.split(" ").filter(Boolean).map((word) => [{ text: word, style: PLAIN_STYLE }])).map(runText);
}

const PLAIN_STYLE: InlineStyle = { bold: false, italic: false, underline: false, strike: false, mark: false };

function runText(runs: Run[]): string {
  return runs.map((run) => run.text).join("");
}

/** Joins runs, merging neighbours of the same style. */
function merge(runs: Run[]): Run[] {
  const out: Run[] = [];
  for (const run of runs) {
    if (!run.text) continue;
    const last = out[out.length - 1];
    if (last && sameStyle(last.style, run.style)) out[out.length - 1] = { text: last.text + run.text, style: last.style };
    else out.push(run);
  }
  return out;
}

function joinTied(left: Run[], right: Run[]): Run[] {
  const last = left[left.length - 1];
  return merge([...left.slice(0, -1), { text: last.text + NBSP, style: last.style }, ...right]);
}

function tieRunWords(words: Run[][]): Run[][] {
  const out: Run[][] = [];
  let carry: Run[] | null = null;
  for (const word of words) {
    const plain = runText(word);
    if (DASH.test(plain) && out.length && !carry) {
      out[out.length - 1] = joinTied(out[out.length - 1], word);
      continue;
    }
    const joined: Run[] = carry ? joinTied(carry, word) : word;
    if (ONE_LETTER.test(plain)) {
      carry = joined;
      continue;
    }
    out.push(joined);
    carry = null;
  }
  if (carry) out.push(carry);
  return out;
}

/** Splits formatted text into words at spaces; a word may hold runs of several styles. */
function runWords(runs: Run[]): Run[][] {
  const words: Run[][] = [];
  let current: Run[] = [];
  for (const run of runs) {
    run.text.split(/ +/).forEach((part, index) => {
      if (index > 0 && current.length) {
        words.push(merge(current));
        current = [];
      }
      if (part) current.push({ text: part, style: run.style });
    });
  }
  if (current.length) words.push(merge(current));
  return words;
}

/** Splits a compound after its inner hyphens ("moc-důležitá" → "moc-", "důležitá"). */
export function hyphenParts(word: string): string[] {
  const parts = word.split(/(?<=\p{L}-)(?=\p{L})/u);
  return parts.length > 1 ? parts : [word];
}

/** The runs between two character offsets of a word. */
function sliceRuns(runs: Run[], from: number, to: number): Run[] {
  const out: Run[] = [];
  let at = 0;
  for (const run of runs) {
    const start = Math.max(from, at);
    const end = Math.min(to, at + run.text.length);
    if (start < end) out.push({ text: run.text.slice(start - at, end - at), style: run.style });
    at += run.text.length;
  }
  return out;
}

function tokens(paragraph: string, measureRuns: (runs: Run[]) => number, width: number, uppercase: boolean): { tokens: Token[]; tooWide: string[] } {
  const parsed = parseInline(paragraph).map((run) => (uppercase ? { text: run.text.toLocaleUpperCase("cs"), style: run.style } : run));
  const out: Token[] = [];
  const tooWide: string[] = [];
  for (const word of tieRunWords(runWords(parsed))) {
    const text = runText(word);
    const whole = measureRuns(word);
    const parts = hyphenParts(text);
    if (whole <= width && (parts.length === 1 || whole <= width * BREAKABLE_COMPOUND)) {
      out.push({ runs: word, text, width: whole, glue: "space" });
      continue;
    }
    let offset = 0;
    parts.forEach((part, index) => {
      const runs = sliceRuns(word, offset, offset + part.length);
      offset += part.length;
      const partWidth = measureRuns(runs);
      if (partWidth > width) tooWide.push(part);
      out.push({ runs, text: part, width: partWidth, glue: index === 0 ? "space" : "none" });
    });
  }
  return { tokens: out, tooWide };
}

function breakParagraph(list: Token[], leadWidth: (token: Token) => number, width: number, space: number, align: Align): Array<[number, number]> {
  const n = list.length;
  const justify = align === "justify";
  const best = new Array<number>(n + 1).fill(Number.POSITIVE_INFINITY);
  const from = new Array<number>(n + 1).fill(-1);
  best[0] = 0;
  for (let end = 1; end <= n; end += 1) {
    let words = 0;
    let spaces = 0;
    for (let start = end - 1; start >= 0; start -= 1) {
      words += list[start].width;
      if (start < end - 1 && list[start + 1].glue === "space") spaces += 1;
      const lead = start > 0 && list[start].glue === "none" ? leadWidth(list[start]) : 0;
      const tight = words + lead + spaces * space * (justify ? MIN_SPACE : 1);
      if (tight > width && end - start > 1) break;
      if (!Number.isFinite(best[start])) continue;
      const last = end === n;
      const natural = words + lead + spaces * space;
      let cost: number;
      if (end - start === 1 && words + lead > width) cost = 1_000;
      else if (!justify) cost = last ? 0 : (10 * (width - natural) / width) ** 2;
      else if (last) cost = natural <= width ? 0 : 300 * (1 - (width - words - lead) / (spaces * space)) ** 2;
      else if (spaces === 0) cost = UNJUSTIFIABLE_LINE_COST;
      else {
        const ratio = (width - words - lead) / (spaces * space);
        cost = ratio >= 1 ? Math.min(LOOSE_LINE_CAP, 100 * (ratio - 1) ** 2) : 300 * (1 - ratio) ** 2;
      }
      if (!last && list[end].glue === "none") cost += HYPHEN_BREAK_PENALTY;
      if (last && end - start === 1 && n > 1 && start > 0) cost += LONELY_LAST_WORD_PENALTY;
      if (best[start] + cost < best[end]) {
        best[end] = best[start] + cost;
        from[end] = start;
      }
    }
    if (!Number.isFinite(best[end])) {
      // Nothing fits (one token wider than the line): put the token on a line of its own.
      best[end] = best[end - 1] + 1_000;
      from[end] = end - 1;
    }
  }
  const lines: Array<[number, number]> = [];
  for (let end = n; end > 0; end = from[end]) lines.unshift([from[end], end]);
  return lines;
}

function placeLine(list: Token[], start: number, end: number, last: boolean, measureRuns: (runs: Run[]) => number, width: number, space: number, align: Align): SetLine {
  const lead = start > 0 && list[start].glue === "none";
  const words = list.slice(start, end).map((token, index) => {
    if (index > 0 || !lead) return { runs: token.runs, text: token.text, width: token.width };
    const runs = merge([{ text: "-", style: token.runs[0].style }, ...token.runs]);
    return { runs, text: `-${token.text}`, width: measureRuns(runs) };
  });
  const spaces = list.slice(start + 1, end).filter((token) => token.glue === "space").length;
  const natural = words.reduce((sum, word) => sum + word.width, 0);
  // A last line is set flush left unless its spaces had to shrink to fit; so is a line too loose to justify.
  const justified = align === "justify" && spaces > 0 && (!last || natural + spaces * space > width) && (width - natural) / spaces <= space * MAX_STRETCH;
  const gap = justified ? (width - natural) / spaces : space;
  const used = natural + spaces * gap;
  let x = align === "right" ? width - used : align === "center" ? (width - used) / 2 : 0;
  const set: SetWord[] = [];
  words.forEach((word, index) => {
    if (index > 0 && list[start + index].glue === "space") x += gap;
    const wordX = x;
    const runs: SetRun[] = word.runs.map((run) => {
      const runWidth = word.runs.length === 1 ? word.width : measureRuns([run]);
      const placed = { text: run.text, x, width: runWidth, style: run.style };
      x += runWidth;
      return placed;
    });
    x = wordX + word.width;
    set.push({ text: word.text, x: wordX, width: word.width, runs });
  });
  return { words: set, justified };
}

/**
 * Sets paragraphs (with inline formatting) into lines of `width`. Justified text keeps the last line of a paragraph
 * flush left; other alignments place ragged lines balanced in length.
 */
export function typeset(paragraphs: string[], measure: Measure, width: number, options: TypesetOptions = {}): Typeset {
  const align = options.align ?? "justify";
  const caches = new Map<string, Map<string, number>>();
  const measureRun = (run: Run) => {
    const key = `${run.style.bold ? "b" : "r"}`;
    let cache = caches.get(key);
    if (!cache) {
      cache = new Map();
      caches.set(key, cache);
    }
    let value = cache.get(run.text);
    if (value === undefined) {
      value = (options.measureStyle ? options.measureStyle(run.style) : measure)(run.text);
      cache.set(run.text, value);
    }
    return value;
  };
  const measureRuns = (runs: Run[]) => runs.reduce((sum, run) => sum + measureRun(run), 0);
  const space = measureRun({ text: " ", style: PLAIN_STYLE });
  const leadWidth = (token: Token) => measureRun({ text: "-", style: token.runs[0]?.style ?? PLAIN_STYLE });
  const tooWide: string[] = [];
  let count = 0;
  const set = paragraphs.map((paragraph) => {
    const { tokens: list, tooWide: wide } = tokens(paragraph, measureRuns, width, options.uppercase ?? false);
    tooWide.push(...wide);
    if (!list.length) return [];
    const breaks = breakParagraph(list, leadWidth, width, space, align);
    count += breaks.length;
    return breaks.map(([start, end], index) => placeLine(list, start, end, index === breaks.length - 1, measureRuns, width, space, align));
  });
  return { paragraphs: set, lines: count, tooWide };
}

/** Greedy wrap without justification, for titles and pull quotes: the fewest lines, each at most `width`. */
export function wrapLines(text: string, measure: Measure, width: number): string[] {
  const words = tieWords(text.replace(/\s+/g, " ").trim());
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (line && measure(next) > width) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * Re-wraps lines so they are about equally long, keeping the same line count: titles and quotes look better as
 * "ONE TWO / THREE FOUR" than "ONE TWO THREE / FOUR".
 */
export function balanceLines(text: string, measure: Measure, width: number): string[] {
  const greedy = wrapLines(text, measure, width);
  if (greedy.length < 2) return greedy;
  let low = 0;
  let high = width;
  let best = greedy;
  for (let step = 0; step < 12; step += 1) {
    const middle = (low + high) / 2;
    const attempt = wrapLines(text, measure, middle);
    if (attempt.length <= greedy.length && attempt.every((line) => measure(line) <= middle || !line.includes(" "))) {
      best = attempt;
      high = middle;
    } else low = middle;
  }
  return best;
}
