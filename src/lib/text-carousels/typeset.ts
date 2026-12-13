/**
 * Justified typesetting for slide text without hyphenation. Words are never split; a compound wider than the line
 * may break after its own hyphens, and the next line then repeats the hyphen (Czech rule). Line breaks are chosen
 * for the whole paragraph at once (a small Knuth–Plass) so word gaps stay even. One-letter Czech prepositions and
 * conjunctions stay with the next word (ČSN 01 6910), and a free-standing dash stays with the word before it.
 */

/** Width of a string in the font being set, in slide pixels. */
export type Measure = (text: string) => number;

type Token = { text: string; width: number; glue: "space" | "none" };

export type SetWord = { text: string; x: number };
export type SetLine = { words: SetWord[]; justified: boolean };
export type SetParagraph = SetLine[];
export type Typeset = { paragraphs: SetParagraph[]; lines: number; tooWide: string[] };

const NBSP = " ";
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
  const words = paragraph.split(" ").filter(Boolean);
  const out: string[] = [];
  let carry = "";
  for (const word of words) {
    if (DASH.test(word) && out.length && !carry) {
      out[out.length - 1] += NBSP + word;
      continue;
    }
    const joined = carry ? carry + NBSP + word : word;
    if (ONE_LETTER.test(word)) {
      carry = joined;
      continue;
    }
    out.push(joined);
    carry = "";
  }
  if (carry) out.push(carry);
  return out;
}

/** Splits a compound after its inner hyphens ("moc-důležitá" → "moc-", "důležitá"). */
export function hyphenParts(word: string): string[] {
  const parts = word.split(/(?<=\p{L}-)(?=\p{L})/u);
  return parts.length > 1 ? parts : [word];
}

function tokens(paragraph: string, measure: Measure, width: number): { tokens: Token[]; tooWide: string[] } {
  const out: Token[] = [];
  const tooWide: string[] = [];
  for (const word of tieWords(paragraph)) {
    const whole = measure(word);
    const parts = hyphenParts(word);
    if (whole <= width && (parts.length === 1 || whole <= width * BREAKABLE_COMPOUND)) {
      out.push({ text: word, width: whole, glue: "space" });
      continue;
    }
    parts.forEach((part, index) => {
      const partWidth = measure(part);
      if (partWidth > width) tooWide.push(part);
      out.push({ text: part, width: partWidth, glue: index === 0 ? "space" : "none" });
    });
  }
  return { tokens: out, tooWide };
}

function breakParagraph(list: Token[], measure: Measure, width: number, space: number): Array<[number, number]> {
  const n = list.length;
  const hyphen = measure("-");
  const best = new Array<number>(n + 1).fill(Number.POSITIVE_INFINITY);
  const from = new Array<number>(n + 1).fill(-1);
  best[0] = 0;
  for (let end = 1; end <= n; end += 1) {
    let words = 0;
    let spaces = 0;
    for (let start = end - 1; start >= 0; start -= 1) {
      words += list[start].width;
      if (start < end - 1 && list[start + 1].glue === "space") spaces += 1;
      const lead = start > 0 && list[start].glue === "none" ? hyphen : 0;
      const tight = words + lead + spaces * space * MIN_SPACE;
      if (tight > width && end - start > 1) break;
      if (!Number.isFinite(best[start])) continue;
      const last = end === n;
      let cost: number;
      if (end - start === 1 && words + lead > width) cost = 1_000;
      else if (last) cost = words + lead + spaces * space <= width ? 0 : 300 * (1 - (width - words - lead) / (spaces * space)) ** 2;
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

function placeLine(list: Token[], start: number, end: number, last: boolean, measure: Measure, width: number, space: number): SetLine {
  const lead = start > 0 && list[start].glue === "none";
  const texts = list.slice(start, end).map((token, index) => (index === 0 && lead ? `-${token.text}` : token.text));
  const widths = texts.map((text, index) => (index === 0 && lead ? measure(text) : list[start + index].width));
  const spaces = list.slice(start + 1, end).filter((token) => token.glue === "space").length;
  const natural = widths.reduce((sum, value) => sum + value, 0);
  // A last line is set flush left unless its spaces had to shrink to fit; so is a line too loose to justify.
  const justified = spaces > 0 && (!last || natural + spaces * space > width) && (width - natural) / spaces <= space * MAX_STRETCH;
  const gap = justified ? (width - natural) / spaces : space;
  const words: SetWord[] = [];
  let x = 0;
  texts.forEach((text, index) => {
    if (index > 0 && list[start + index].glue === "space") x += gap;
    words.push({ text, x });
    x += widths[index];
  });
  return { words, justified };
}

/** Sets paragraphs into justified lines of `width`; the last line of a paragraph is set flush left. */
export function typeset(paragraphs: string[], measure: Measure, width: number, justify = true): Typeset {
  const cache = new Map<string, number>();
  const cached: Measure = (text) => {
    let value = cache.get(text);
    if (value === undefined) {
      value = measure(text);
      cache.set(text, value);
    }
    return value;
  };
  const space = cached(" ");
  const tooWide: string[] = [];
  let count = 0;
  const set = paragraphs.map((paragraph) => {
    const { tokens: list, tooWide: wide } = tokens(paragraph, cached, width);
    tooWide.push(...wide);
    if (!list.length) return [];
    const breaks = breakParagraph(list, cached, width, space);
    count += breaks.length;
    return breaks.map(([start, end], index) => placeLine(list, start, end, !justify || index === breaks.length - 1, cached, width, space));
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
