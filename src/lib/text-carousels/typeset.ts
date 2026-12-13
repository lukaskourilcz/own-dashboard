/**
 * Typesetting for slide text without hyphenation. Words are never split; a compound wider than a third of the line
 * may break after its own hyphens, and the next line then repeats the hyphen (Czech rule). Line breaks are chosen
 * for the whole paragraph at once (a small Knuth–Plass), so word gaps stay even.
 *
 * Czech line-end rules come from `bondAfter` in `czech.ts`. A tie (v lese, 5 km, 13. 12.) is a space that stretches
 * like any other in justified text but where a line never ends. A strong or weak bond (a preposition, a number and
 * what it counts) makes a line end there cost extra. The last line of a paragraph is kept from holding a single
 * word or a stub, the way CSS `text-wrap: pretty` does.
 */

import { bondAfter } from "./czech";
import { parseInline, sameStyle, type InlineStyle, type Run } from "./inline";
import type { Align } from "./model";

/** Width of a string in the font being set, in slide pixels. */
export type Measure = (text: string) => number;
/** The measure of text in an inline style: bold text is measured in the bold weight, italics as upright. */
export type StyleMeasure = (style: InlineStyle) => Measure;

/**
 * A word or a piece of one. `glue` is what stands before it: a space where a line may end, a tie (a space where it
 * may not) or nothing (a piece of the same word). `penalty` is the extra cost of ending a line before it, and
 * `repeat` says that a line starting with this piece repeats the hyphen of the compound it belongs to.
 */
type Token = { runs: Run[]; text: string; width: number; glue: "space" | "tie" | "none"; penalty: number; repeat: boolean };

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
/** Spaces may shrink to this share of their width before a line counts as too full (the lower limit Czech typesetting names for a word space). */
const MIN_SPACE = 0.75;
/** A line that cannot be justified (one word) is worse than any amount of stretch. */
const UNJUSTIFIABLE_LINE_COST = 10_000;
/** The most a loose line may cost, so one loose line always beats two lines of one word. */
const LOOSE_LINE_CAP = UNJUSTIFIABLE_LINE_COST - 1;
/** A line whose spaces would grow past this many times their width is set flush left instead. */
const MAX_STRETCH = 4;
/** A compound wider than this share of the line may break after its inner hyphens. */
const BREAKABLE_COMPOUND = 1 / 3;
/** Ending a line at a tie is allowed only when nothing else fits. */
const TIE_BREAK_COST = 1_000_000;
/**
 * What a line end costs in justified text, on the scale where a line stretched to twice its spaces costs 100. The
 * other alignments have no stretch to trade, so there the same choices cost `RAGGED_SCALE` of these. Measured on
 * the two texts of `tests/lib/text-carousels-typography.test.ts` (632 justified lines at nine sizes): with a strong
 * bond at 1,000 one line ends in a preposition (the story alone had 29 before the rule) for about one more loose
 * line in a hundred.
 */
const STRONG_BOND_COST = 1_000;
const WEAK_BOND_COST = 150;
const HYPHEN_BREAK_COST = 60;
/** A paragraph's last line holding one word (or one tied group), or narrower than `STUB_SHARE` of the line. */
const ORPHAN_COST = 1_000;
const STUB_SHARE = 0.2;
const RAGGED_SCALE = 0.15;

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

/**
 * Splits a compound after its inner hyphens ("moc-důležitá" → "moc-", "důležitá"). At least two letters stay on
 * each side, so "e-mail" is never split, and "-li" is not left to start a line, nor "-LI" on a slide set in capitals.
 */
export function hyphenParts(word: string): string[] {
  const parts = word.split(/(?<=\p{L}{2}-)(?=\p{L}{2})(?!(?:li|LI)(?:\P{L}|$))/u);
  return parts.length > 1 ? parts : [word];
}

/** Places where an address or another long string without spaces may break, with no sign added at the break. */
function addressParts(word: string): string[] {
  const parts = word.split(/(?<=[/._?&=#–—-])(?=[^/._?&=#–—-])/u).filter(Boolean);
  return parts.length > 1 ? parts : [word];
}

/** Cuts a string into the longest pieces that fit the line, between any two characters. */
function chunks(runs: Run[], measureRuns: (runs: Run[]) => number, width: number): Run[][] {
  const text = runText(runs);
  const length = text.length;
  const out: Run[][] = [];
  let from = 0;
  while (from < length) {
    let to = from + 1;
    while (to < length && measureRuns(sliceRuns(runs, from, to + 1)) <= width) to += 1;
    // Never between the two halves of one character (an emoji): the cut moves in front of it, or behind it when
    // the piece would hold nothing else.
    const unit = text.charCodeAt(to - 1);
    if (to < length && unit >= 0xd800 && unit <= 0xdbff) to += to - from > 1 ? -1 : 1;
    out.push(sliceRuns(runs, from, to));
    from = to;
  }
  return out;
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

/** The pieces of a word as runs, given the pieces as strings in order. */
function runPieces(word: Run[], parts: string[]): Run[][] {
  let offset = 0;
  return parts.map((part) => {
    const runs = sliceRuns(word, offset, offset + part.length);
    offset += part.length;
    return runs;
  });
}

/** A bare "s" that ends a paragraph cannot be the preposition: it is seconds and stays with the number before it. */
function endsInSeconds(words: string[], index: number): boolean {
  return index === words.length - 1 && words[index] === "s" && /^\d/u.test(words[index - 1] ?? "");
}

function tokens(paragraph: string, measureRuns: (runs: Run[]) => number, width: number, uppercase: boolean): { tokens: Token[]; tooWide: string[] } {
  // Bonds are read from the words as typed: units and names are told by their capitals.
  const typed = runWords(parseInline(paragraph));
  const plain = typed.map(runText);
  const out: Token[] = [];
  const tooWide: string[] = [];
  typed.forEach((source, index) => {
    const word = uppercase ? source.map((run) => ({ text: run.text.toLocaleUpperCase("cs"), style: run.style })) : source;
    const bond = index > 0 ? bondAfter(plain[index - 1], plain[index], { previous: plain[index - 2] }) : "free";
    const glue = bond === "tie" || endsInSeconds(plain, index) ? "tie" : "space";
    const penalty = bond === "strong" ? STRONG_BOND_COST : bond === "weak" ? WEAK_BOND_COST : 0;
    const text = runText(word);
    const whole = measureRuns(word);
    // A web or e-mail address is no compound: nothing may be added to it, so it stays whole while it fits the line.
    const compound = /@|[\p{L}\d]\.\p{L}/u.test(text) ? [text] : hyphenParts(text);
    if (whole <= width && (compound.length === 1 || whole <= width * BREAKABLE_COMPOUND)) {
      out.push({ runs: word, text, width: whole, glue, penalty, repeat: false });
      return;
    }
    // A compound breaks after its hyphens and repeats the hyphen; what is still too wide (an address, a chain of
    // names) breaks at its own signs and then between any two characters, with nothing added.
    let first = true;
    const push = (runs: Run[], repeat: boolean) => {
      out.push({ runs, text: runText(runs), width: measureRuns(runs), glue: first ? glue : "none", penalty: first ? penalty : HYPHEN_BREAK_COST, repeat: !first && repeat });
      first = false;
    };
    // A word cut between two characters is reported, so the owner can shorten or reword it.
    let cut = false;
    // A piece that can start a line behind the repeated hyphen leaves room for it.
    const lead = (runs: Run[]) => (first ? 0 : measureRuns([{ text: "-", style: runs[0]?.style ?? PLAIN_STYLE }]));
    for (const part of runPieces(word, compound)) {
      if (measureRuns(part) <= width - lead(part)) {
        push(part, true);
        continue;
      }
      let inner = true;
      for (const piece of runPieces(part, addressParts(runText(part)))) {
        const room = width - (inner ? lead(piece) : 0);
        const fits = measureRuns(piece) <= room;
        if (!fits) cut = true;
        for (const chunk of fits ? [piece] : chunks(piece, measureRuns, room)) {
          // Only the first piece of a compound part starts after a hyphen that the next line repeats.
          push(chunk, inner);
          inner = false;
        }
      }
    }
    if (cut) tooWide.push(text);
  });
  return { tokens: out, tooWide };
}

function breakParagraph(list: Token[], leadWidth: (token: Token) => number, width: number, space: number, align: Align): Array<[number, number]> {
  const n = list.length;
  const justify = align === "justify";
  const scale = justify ? 1 : RAGGED_SCALE;
  const best = new Array<number>(n + 1).fill(Number.POSITIVE_INFINITY);
  const from = new Array<number>(n + 1).fill(-1);
  best[0] = 0;
  for (let end = 1; end <= n; end += 1) {
    let words = 0;
    let spaces = 0;
    // Groups that a line could end between: a line of one group reads as one word.
    let groups = 1;
    for (let start = end - 1; start >= 0; start -= 1) {
      words += list[start].width;
      if (start < end - 1 && list[start + 1].glue !== "none") spaces += 1;
      if (start < end - 1 && list[start + 1].glue === "space") groups += 1;
      const lead = start > 0 && list[start].repeat ? leadWidth(list[start]) : 0;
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
      if (start > 0 && list[start].glue === "tie") cost += TIE_BREAK_COST;
      if (!last) cost += list[end].penalty * scale;
      // The last line of a paragraph of several lines: not one word alone, not a stub.
      if (last && start > 0 && (groups === 1 || natural < STUB_SHARE * width)) cost += ORPHAN_COST * scale;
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
  const lead = start > 0 && list[start].repeat;
  const words = list.slice(start, end).map((token, index) => {
    if (index > 0 || !lead) return { runs: token.runs, text: token.text, width: token.width };
    const runs = merge([{ text: "-", style: token.runs[0].style }, ...token.runs]);
    return { runs, text: `-${token.text}`, width: measureRuns(runs) };
  });
  const spaces = list.slice(start + 1, end).filter((token) => token.glue !== "none").length;
  const natural = words.reduce((sum, word) => sum + word.width, 0);
  // A last line is set flush left unless its spaces had to shrink to fit; so is a line too loose to justify.
  const justified = align === "justify" && spaces > 0 && (!last || natural + spaces * space > width) && (width - natural) / spaces <= space * MAX_STRETCH;
  const gap = justified ? (width - natural) / spaces : space;
  const used = natural + spaces * gap;
  let x = align === "right" ? width - used : align === "center" ? (width - used) / 2 : 0;
  const set: SetWord[] = [];
  words.forEach((word, index) => {
    if (index > 0 && list[start + index].glue !== "none") x += gap;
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

/**
 * Makes counters of the lines of a paragraph that grows a part at a time. Each call of a counter adds a part, which
 * follows the parts before it after a space, and returns how many lines `typeset` sets the parts so far in. Where
 * the lines before a word end does not depend on what follows it, only the last line does, so a call costs the new
 * words and one line, not the whole paragraph again. Each part is read by itself, so its formatting marks must pair
 * inside it. The counters share what they have measured: a part is turned into tokens once for all of them.
 */
export function lineCounters(measure: Measure, width: number, options: TypesetOptions = {}): () => (part: string) => number {
  const justify = (options.align ?? "justify") === "justify";
  const scale = justify ? 1 : RAGGED_SCALE;
  // Widths are remembered the way `typeset` remembers them: by text, for the regular and the bold weight.
  const widths = [new Map<string, number>(), new Map<string, number>()];
  const measureRun = (run: Run) => {
    const known = widths[run.style.bold ? 1 : 0];
    let value = known.get(run.text);
    if (value === undefined) {
      value = (options.measureStyle ? options.measureStyle(run.style) : measure)(run.text);
      known.set(run.text, value);
    }
    return value;
  };
  const measureRuns = (runs: Run[]) => runs.reduce((sum, run) => sum + measureRun(run), 0);
  const space = measureRun({ text: " ", style: PLAIN_STYLE });
  /** The tokens of a part and its last two words, by the part and the words before it. */
  const parts = new Map<string, { tokens: Token[]; words: string[] }>();
  /**
   * A part is set behind the two words before it and in front of one more word, so its first words get their bonds
   * and its last word is not taken for the end of the paragraph. The tokens of those three words are left out.
   */
  const partAfter = (context: string[], part: string) => {
    const text = [...context, part, "x"].join(" ");
    // The number of words before the part tells "a" before "b c" from "a b" before "c".
    const key = `${context.length} ${text}`;
    let found = parts.get(key);
    if (!found) {
      found = { tokens: [], words: runWords(parseInline(part)).map(runText).slice(-2) };
      let word = -1;
      for (const token of tokens(text, measureRuns, width, options.uppercase ?? false).tokens.slice(0, -1)) {
        if (token.glue !== "none") word += 1;
        if (word >= context.length) found.tokens.push(token);
      }
      parts.set(key, found);
    }
    return found;
  };
  return () => {
    const list: Token[] = [];
    // What the best lines before each token cost when the paragraph goes on after them, and how many they are.
    const best = [0];
    const depth = [0];
    /** The best last line of the tokens before `end`, chosen as `breakParagraph` chooses it. `last`: it ends the paragraph. */
    const lineBefore = (end: number, last: boolean): { start: number; cost: number } => {
      let found = end - 1;
      let least = Number.POSITIVE_INFINITY;
      let words = 0;
      let spaces = 0;
      let groups = 1;
      for (let start = end - 1; start >= 0; start -= 1) {
        words += list[start].width;
        if (start < end - 1 && list[start + 1].glue !== "none") spaces += 1;
        if (start < end - 1 && list[start + 1].glue === "space") groups += 1;
        const lead = start > 0 && list[start].repeat ? measureRun({ text: "-", style: list[start].runs[0]?.style ?? PLAIN_STYLE }) : 0;
        const tight = words + lead + spaces * space * (justify ? MIN_SPACE : 1);
        if (tight > width && end - start > 1) break;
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
        if (start > 0 && list[start].glue === "tie") cost += TIE_BREAK_COST;
        if (!last) cost += list[end].penalty * scale;
        if (last && start > 0 && (groups === 1 || natural < STUB_SHARE * width)) cost += ORPHAN_COST * scale;
        if (best[start] + cost < least) {
          least = best[start] + cost;
          found = start;
        }
      }
      // Nothing fits (one token wider than the line): the token goes on a line of its own.
      return Number.isFinite(least) ? { start: found, cost: least } : { start: end - 1, cost: best[end - 1] + 1_000 };
    };
    /** The last two words so far, which the bonds of the next word read. */
    let before: string[] = [];
    let lines = 0;
    return (part) => {
      const added = partAfter(before.map((word) => word.replace(/[*_~=\\]/gu, "\\$&")), part);
      if (!added.tokens.length) return lines;
      const known = list.length;
      for (const token of added.tokens) list.push(token);
      before = [...before, ...added.words].slice(-2);
      // A line may now end before every token that has another one after it.
      for (let end = Math.max(1, known); end < list.length; end += 1) {
        const line = lineBefore(end, false);
        best[end] = line.cost;
        depth[end] = depth[line.start] + 1;
      }
      // A bare "s" that ends the paragraph for now is seconds, as in `tokens`.
      const final = list.length - 1;
      const kept = list[final];
      if (endsInSeconds(before, before.length - 1)) list[final] = { ...kept, glue: "tie" };
      lines = depth[lineBefore(list.length, true).start] + 1;
      list[final] = kept;
      return lines;
    };
  };
}

/**
 * Words of a paragraph with ties applied: a tied group is joined by no-break spaces. With a measure and a width
 * (titles and pull quotes), a preposition or a conjunction also stays with the next word when the pair fits a line.
 */
export function tieWords(paragraph: string, measure?: Measure, width = Number.POSITIVE_INFINITY): string[] {
  const words = paragraph.split(" ").filter(Boolean);
  const bonds = words.map((word, index) => {
    if (index === 0) return "free";
    return endsInSeconds(words, index) ? "tie" : bondAfter(words[index - 1], word, { previous: words[index - 2], display: measure !== undefined });
  });
  const groups: string[] = [];
  words.forEach((word, index) => {
    const last = groups.length - 1;
    const joined = `${groups[last]}${NBSP}${word}`;
    // The pair is held when the two fit the line. A unit tied behind them (za 100 Kč) may then make the group wider
    // than the line: the title is set smaller for it, and the preposition is let go only when no size fits.
    if (bonds[index] === "tie" || (bonds[index] === "strong" && measure && measure(joined) <= width)) groups[last] = joined;
    else groups.push(word);
  });
  return groups;
}

/**
 * Greedy wrap without justification, for titles and pull quotes: the fewest lines, each at most `width`. Lines
 * break by sense: no preposition or conjunction is left at a line end when it fits with the next word. With
 * `sense` off only the ties hold.
 */
export function wrapLines(text: string, measure: Measure, width: number, sense = true): string[] {
  return wrapGroups(tieWords(text.replace(/\s+/g, " ").trim(), sense ? measure : undefined, width), measure, width);
}

/** The fewest lines of at most `width` that hold the groups in order. A group is never cut. */
function wrapGroups(words: string[], measure: Measure, width: number): string[] {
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
 * "ONE TWO / THREE FOUR" than "ONE TWO THREE / FOUR". With `sense` off only the ties hold, as in `wrapLines`.
 */
export function balanceLines(text: string, measure: Measure, width: number, sense = true): string[] {
  // The groups are made once, at the real width: a pair that fits the line stays whole at every narrower trial.
  const groups = tieWords(text.replace(/\s+/g, " ").trim(), sense ? measure : undefined, width);
  const greedy = wrapGroups(groups, measure, width);
  if (greedy.length < 2) return greedy;
  let low = 0;
  let high = width;
  let best = greedy;
  for (let step = 0; step < 12; step += 1) {
    const middle = (low + high) / 2;
    const attempt = wrapGroups(groups, measure, middle);
    if (attempt.length <= greedy.length && attempt.every((line) => measure(line) <= middle || !line.includes(" "))) {
      best = attempt;
      high = middle;
    } else low = middle;
  }
  return best;
}
