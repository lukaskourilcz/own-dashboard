import { bondAfter } from "./czech";
import { INLINE_MARKS, marksOpenAt, parseInline, wrapOpenMarks, type InlineMark, type InlineStyle } from "./inline";
import { BODY_SIZE_MIN, DEFAULT_TEXT_STYLE, MAX_BODY_CHARS, MAX_SLIDES, type TextStyle } from "./model";
import { BODY, bodyFont, bodyHeight, CONTENT_MAX, memoMeasureFor, setBody, TEXT_WIDTH, type MeasureFor } from "./layout";
import { bodyParagraphs, SLIDE_BREAK } from "./normalize";
import { lineCounters } from "./typeset";

/**
 * Splits a story into slide bodies. Breaks fall between sentences and, where possible, at a paragraph end; a
 * sentence taller than a slide is cut into even pieces at a clause end. The choice is made for the whole story at
 * once, in two passes: the first finds how many slides the story needs, the second spreads the text evenly over
 * that many, so the last slide is not left with the remainder.
 */

/** Abbreviations whose full stop does not end a sentence, whatever follows. */
const ABBREVIATIONS = /(?:^|[\s(„"])(?:tzv|tzn|např|popř|příp|mj|resp|tj|č|str|sv|p|pí|sl|Dr|Ing|Mgr|Bc|MUDr|JUDr|PhDr|doc|prof|tel|cca|vs|Mr|Mrs|Ms|St|ul|nám|tř|pozn)\.$/u;
/** Abbreviations that go on only into a number (max. 5 lidí, v 8 hod. 30 min.); before a word they end the sentence. */
const BEFORE_A_NUMBER = /(?:^|[\s(„"])(?:min|max|hod)\.$/u;
/** Thousands and millions go on into their currency: 5 mil. Kč. */
const BEFORE_A_CURRENCY = /(?:^|[\s(„"])(?:tis|mil|mld)\.$/u;
const CURRENCY = /^(?:Kč|Kčs|CZK|EUR|USD|[€$£])/u;
/** Where a sentence may end: after its closing mark and before a capital, a digit or an opening quote. */
const SENTENCE_GAP = /(?<=[^\s„«(\[.!?…][.!?…]+["'“”»)\]*_~=]*)\s+(?=(?:["'„“«(–—-]|\*\*?|__|~~|==)?\s?[\p{Lu}\d])/u;
/** Every formatting mark, and a backslash with the character it guards. */
const MARKS = /\\([*_~=\\])|\*\*?|__|~~|==/gu;
/** A number of a list standing alone: "1." before "První krok". */
const LIST_NUMBER = /^\d{1,3}\.$/u;
/** The end of a composite abbreviation: a. s., s. r. o., n. m., př. n. l. */
const COMPOSITE_ABBREVIATION = /(?:^|[\s(„"])\p{Ll}\. \p{Ll}\.$/u;
/** A name with its ordinal: Karel IV., Rudolf II. Only I, V and X count, so "CD." and "MIX." still end a sentence. */
const NAME_WITH_ORDINAL = /(?:^|[\s(„"])\p{Lu}\p{Ll}+ (?=[IVX])X{0,3}(?:IX|IV|V?I{0,3})\.$/u;

/**
 * The word without formatting marks, wherever in it they stand ("**13**." is "13."), as `bondAfter` wants it and as
 * the line breaker reads it. A character behind a backslash stays.
 */
function bareWord(word: string): string {
  return word.replace(MARKS, "$1");
}

/**
 * Whether the text really ends a sentence where the split put a gap. It does not when the Czech rules tie its last
 * word to the next one (13. | 12., J. | Novák, odst. | 2, s. | 15) or when it ends in a list number, an
 * abbreviation, a composite abbreviation or a name's ordinal. Two sentences that might be one ("Bydlí v bloku C.
 * Petr …") stay together: a unit of two sentences is harmless, a slide break inside a name is not.
 *
 * The rules read the text as it is drawn: without its formatting marks, and with one space wherever a space of any
 * kind stands. So "**Karel IV.** Lucemburský" and a date with a no-break space in it stay whole too.
 */
function endsSentence(text: string, next: string): boolean {
  const plain = bareWord(text).replace(/\s+/gu, " ").trim();
  if (ABBREVIATIONS.test(plain) || COMPOSITE_ABBREVIATION.test(plain) || NAME_WITH_ORDINAL.test(plain)) return false;
  const words = plain.split(" ").filter(Boolean);
  const last = words[words.length - 1] ?? "";
  if (words.length === 1 && LIST_NUMBER.test(last)) return false;
  const first = bareWord(next).trim().split(/\s+/u, 1)[0];
  if (BEFORE_A_NUMBER.test(plain) && /^\d/u.test(first)) return false;
  if (BEFORE_A_CURRENCY.test(plain) && CURRENCY.test(first)) return false;
  return bondAfter(last, first, { previous: words[words.length - 2] }) !== "tie";
}

/**
 * Splits a paragraph into sentences; a closing quote or bracket stays with its sentence. An ellipsis right after an
 * opening quote („... dvě tisícovky) opens speech and does not end a sentence. A full stop inside a date, after an
 * initial, a title, a list number or an abbreviation does not end one either.
 */
export function sentences(paragraph: string): string[] {
  const parts = paragraph.split(SENTENCE_GAP);
  const out: string[] = [];
  for (const part of parts) {
    const last = out[out.length - 1];
    if (last !== undefined && !endsSentence(last, part)) out[out.length - 1] += ` ${part}`;
    else out.push(part);
  }
  return out;
}

/**
 * Whether a Czech quote („) is still open at each offset of a paragraph (offsets ascending). The marks “ and ” and
 * a straight quote all close one, so a quote closed the English way does not count as open for the rest of the
 * paragraph.
 */
function quoteOpenAt(paragraph: string, offsets: number[]): boolean[] {
  const out: boolean[] = [];
  let depth = 0;
  let at = 0;
  for (const offset of offsets) {
    for (; at < offset && at < paragraph.length; at += 1) {
      const char = paragraph[at];
      if (char === "„") depth += 1;
      else if (char === "“" || char === "”" || char === '"') depth = Math.max(0, depth - 1);
    }
    out.push(depth > 0);
  }
  return out;
}

/**
 * A sentence (or a piece of one) with the formatting marks still open before it in its paragraph. `quoted` says
 * that it starts inside speech, so a slide break before it parts a quotation.
 */
type Unit = { text: string; startsParagraph: boolean; open: InlineMark[]; quoted: boolean };

/** Units of a paragraph: its sentences, each knowing which marks the paragraph has open where it starts. */
function paragraphUnits(paragraph: string): Unit[] {
  const list = sentences(paragraph);
  const offsets: number[] = [];
  let cursor = 0;
  for (const text of list) {
    const at = paragraph.indexOf(text, cursor);
    offsets.push(at < 0 ? cursor : at);
    cursor = (at < 0 ? cursor : at) + text.length;
  }
  const open = marksOpenAt(paragraph, offsets);
  const quoted = quoteOpenAt(paragraph, offsets);
  return list.map((text, index) => ({ text, startsParagraph: index === 0, open: open[index], quoted: quoted[index] }));
}

function unitsOf(paragraphs: string[]): Unit[] {
  return paragraphs.flatMap(paragraphUnits);
}

/**
 * A unit that continues a paragraph at the top of a slide, with the marks open before it opened again. A unit that
 * starts with the star that closes italics has them closed already, at the end of the slide before: that star goes
 * and the italics are not opened, because the two stars together would read as a bold mark with no partner.
 */
function reopened(unit: Unit): string {
  if (unit.open.includes("italic") && /^\*(?!\*)/u.test(unit.text)) return wrapOpenMarks(unit.text.slice(1), unit.open.filter((mark) => mark !== "italic"), []);
  return wrapOpenMarks(unit.text, unit.open, []);
}

/**
 * The body made of these units. A paragraph cut by the slide boundary closes its open marks at the end of this
 * slide (`next` is the unit that follows) and its first unit here opens again the marks open before it.
 */
function bodyOf(units: Unit[], next?: Unit): string {
  let body = "";
  units.forEach((unit, index) => {
    const text = index === 0 && !unit.startsParagraph ? reopened(unit) : unit.text;
    body += index === 0 ? text : unit.startsParagraph ? `\n${text}` : ` ${text}`;
  });
  return next && !next.startsParagraph && next.open.length ? wrapOpenMarks(body, [], next.open) : body;
}

/**
 * Every letter of a line with the styles it is drawn in. Spaces are left out: the space at a join takes the style
 * of the words around it, as it had before the paragraph was cut.
 */
function drawn(line: string): string {
  return parseInline(line)
    .flatMap((run) => {
      const style = INLINE_MARKS.map((mark) => (run.style[mark] ? "1" : "0")).join("");
      return [...run.text].filter((char) => char.trim()).map((char) => char + style);
    })
    .join("");
}

const MARKS_AT_END = /(?:\*|__|~~|==)+$/u;

/**
 * Two halves of one paragraph as one line, and where the second half starts in it. Formatting that was closed
 * where the paragraph was cut and opened again after it becomes one run again (`**a** **b**` gives `**a b**`), as
 * long as the line is still drawn the same.
 */
function joinLine(before: string, after: string): { line: string; at: number } {
  const plain = `${before} ${after}`;
  const run = MARKS_AT_END.exec(before)?.[0] ?? "";
  for (let length = run.length; length > 0; length -= 1) {
    const opening = [...run.slice(run.length - length)].reverse().join("");
    if (!after.startsWith(opening)) continue;
    const joined = `${before.slice(0, before.length - length)} ${after.slice(length)}`;
    if (drawn(joined) === drawn(plain)) return { line: joined, at: before.length - length + 1 };
  }
  return { line: plain, at: before.length + 1 };
}

/**
 * Two bodies as one, and where the second one starts in it. A tail that continues the head's last paragraph
 * follows it after a space; any other tail starts a paragraph of its own.
 */
export function joinAt(head: string, tail: string, continues: boolean): { body: string; at: number } {
  const first = head.trim();
  const second = tail.trim();
  if (!first || !second) return { body: first || second, at: first.length };
  const cut = first.lastIndexOf("\n") + 1;
  const end = second.indexOf("\n");
  const before = first.slice(cut);
  const after = end < 0 ? second : second.slice(0, end);
  if (!continues || before.trim() === SLIDE_BREAK || after.trim() === SLIDE_BREAK) return { body: `${first}\n${second}`, at: first.length + 1 };
  const { line, at } = joinLine(before, after);
  return { body: first.slice(0, cut) + line + (end < 0 ? "" : second.slice(end)), at: cut + at };
}

/** Two bodies as one (see `joinAt`). */
export function joinBodies(head: string, tail: string, continues: boolean): string {
  return joinAt(head, tail, continues).body;
}

/**
 * The slides of a story. `continues[i]` is true when body `i` starts in the middle of a paragraph that began on the
 * slide before it, so joining the two again takes a space and not a paragraph break. `rest` is the text that was
 * cut off when `truncated` is set: its paragraphs in order, with the forced breaks (`---`) between them.
 */
export type Pagination = {
  bodies: string[];
  size: number;
  truncated: boolean;
  continues: boolean[];
  rest: string[];
  /** How a split held to a number of slides ended. Present only when `slides` was given. */
  count?: SlideCount;
};

/**
 * The number of slides that was asked for and what came of it. "met": the story has that many slides. "more": it
 * needed more, even at the smallest size with the slides filled as far as they go. "fewer": it has fewer places to
 * break than slides were asked for, because a sentence is never cut to make up the number.
 */
export type SlideCount = { asked: number; outcome: "met" | "more" | "fewer" };

/** Bodies in order, with what the deck needs to know about each. `forced`: a forced break (`---`) starts it. */
type Plan = { bodies: string[]; continues: boolean[]; forced: boolean[] };

/**
 * What a slide break costs on the scale where a slide left half empty costs 25. A break inside a paragraph is
 * worth leaving a slide a fifth empty to avoid; a break inside speech, a little more than a quarter.
 */
const PARAGRAPH_BREAK_COST = 4;
const QUOTE_BREAK_COST = 8;
/** One line of a cut paragraph alone at the bottom or the top of a slide. */
const LONE_LINE_COST = 6;
/** A heading on a slide with none of the text under it: dearer than any other choice of breaks. */
const LONE_HEADING_COST = 1_000;
/** A heading as a pasted story holds it: a paragraph that is bold from its first character to its last. */
const HEADING = /^\*\*(?:[^*]|\*(?!\*))+\*\*$/u;

type Options = {
  size: number;
  measureFor: MeasureFor;
  maxSlides?: number;
  height?: number;
  style?: TextStyle;
  /**
   * The tallest the text of a slide may get. At the smallest size, before any text is cut off, the slides may fill
   * from `height` up to this. Left out, slides never get taller than `height`.
   */
  maxHeight?: number;
  /** The smallest size the text may shrink to. Left out, the smallest a slide allows (22 px). */
  minSize?: number;
  /**
   * How many slides the story should be split into, from 1 to `maxSlides`. The text is spread evenly over them. It
   * keeps its size while the story fits that many slides: the slides fill up to `maxHeight` first and the size
   * shrinks only after that. Left out, the story takes as many slides as it needs at `height`.
   */
  slides?: number;
  /**
   * How candidate slides are measured. False sets every candidate slide whole and tries every size. "texts" sets
   * each text a slide cuts out of a paragraph by itself, as the split did before the lines of a cut paragraph were
   * counted in one pass. Both are slow and kept for the tests that prove the three ways agree.
   */
  cache?: boolean | "texts";
};

/** How many times the allowed height grows on the way from `height` to `maxHeight`. */
const GROW_STEPS = 4;

/** How tall a body made of these units is, and the tallest a slide may be. */
type Room = { heightOf: (units: Unit[], next?: Unit) => number; limit: number };

/** Marks opened again at a slide's start and closed at its end add at most this many characters to its body. */
const MARKS_ROOM = 18;

/** A body holds 2,000 characters, so text longer than that counts as too tall whatever its height. */
function tooLong(units: Unit[]): boolean {
  return units.reduce((sum, unit) => sum + unit.text.length + 1, MARKS_ROOM - 1) > MAX_BODY_CHARS;
}

function fitsIn(room: Room, units: Unit[], next?: Unit): boolean {
  return !tooLong(units) && room.heightOf(units, next) <= room.limit;
}

/**
 * Words of a unit that the Czech rules keep together (v lese, 5 km, do kopce, 500 lidí), with where the group sits
 * in the unit's text. `clauseEnd`: the group ends a clause (a comma, a semicolon, a colon, a dash or a sentence
 * mark). `weak`: the group before it holds it a little, so a cut before it is better avoided.
 */
type WordGroup = { start: number; end: number; clauseEnd: boolean; weak: boolean };

const CLAUSE_END = /(?:[,;:.!?…]["'“”’»)\]]*|^[–—])$/u;
/** A clause end this close to the even spot (as a share of a piece) is taken instead of it. */
const CLAUSE_REACH = 0.12;
const WEAK_BOND_REACH = 0.3;

/**
 * A group never outgrows what a body holds, so every piece of a cut unit can be a body. A word longer than that (a
 * link, a row of letters) is cut where it must be, and words tied to each other stop holding at that length.
 */
const GROUP_MAX = MAX_BODY_CHARS - MARKS_ROOM;

/**
 * How far a cut steps back to stand before the marks at it. Five styles closed and five opened side by side take
 * 18 characters.
 */
const MARKS_BACK = 18;

/**
 * Where a part of a long word ends when it starts at `from` and may reach `end`: at `end` or a little before it,
 * never between the two halves of an emoji, inside a formatting mark or between a backslash and the character it
 * guards. The cut steps back to stand before the marks at it. A row of marks and backslashes longer than
 * `MARKS_BACK` is cut inside, between two marks. Stepping back without a limit cut a pasted row of 1,000 equals
 * signs into parts of one character: the split took seconds and a slide could end between a backslash and its sign.
 */
function partEnd(word: string, from: number, end: number): number {
  const marked = (at: number) => /[\uDC00-\uDFFF]/.test(word[at]) || /[*_~=\\]/.test(word[at - 1]);
  let at = end;
  while (at > end - MARKS_BACK && marked(at)) at -= 1;
  if (!marked(at)) return at;
  // The row is read as the editor reads it: a backslash takes the character after it, and two equal marks are one
  // mark. The reading starts where the row starts, or where the part does, which is between two marks as well.
  const top = /[\uDC00-\uDFFF]/.test(word[end]) ? end - 1 : end;
  let start = top;
  while (start > from && /[*_~=\\]/.test(word[start - 1])) start -= 1;
  for (at = start; at < top; ) {
    const pair = word[at] === "\\" ? /[*_~=\\]/.test(word[at + 1]) : word[at + 1] === word[at];
    if (pair && at + 2 > top) break;
    at += pair ? 2 : 1;
  }
  return at;
}

/** The parts of a word that is longer than a group may be, and the word itself when it is not. */
function wordParts(word: string): Array<{ from: number; to: number }> {
  const parts: Array<{ from: number; to: number }> = [];
  for (let from = 0; from < word.length; ) {
    const end = from + GROUP_MAX;
    const to = end < word.length ? partEnd(word, from, end) : word.length;
    parts.push({ from, to });
    from = to;
  }
  return parts;
}

function wordGroups(text: string): WordGroup[] {
  const words = [...text.matchAll(/\S+/gu)].flatMap((match) => wordParts(match[0]).map(({ from, to }) => ({ text: bareWord(match[0].slice(from, to)), start: match.index + from, end: match.index + to })));
  const groups: WordGroup[] = [];
  words.forEach((word, index) => {
    const bond = index > 0 ? bondAfter(words[index - 1].text, word.text, { previous: words[index - 2]?.text }) : "free";
    const last = groups[groups.length - 1];
    if (last && (bond === "tie" || bond === "strong") && word.end - last.start <= GROUP_MAX) {
      last.end = word.end;
      last.clauseEnd = CLAUSE_END.test(word.text);
    } else groups.push({ start: word.start, end: word.end, clauseEnd: CLAUSE_END.test(word.text), weak: bond === "weak" });
  });
  return groups;
}

/**
 * The unit cut after the groups listed in `cuts`. Marks opened inside the unit stay open into the next piece. The
 * marks open before the unit and after it (`next` is the unit that follows) are written around it first, so that a
 * run that goes on into the next sentence finds its partner, as it does in the paragraph.
 */
function piecesOf(unit: Unit, groups: WordGroup[], cuts: number[], next?: Unit): Unit[] {
  const whole = wrapOpenMarks(unit.text, unit.open, next && !next.startsParagraph ? next.open : []);
  const lead = wrapOpenMarks("", unit.open, []).length;
  const starts = [0, ...cuts.map((cut) => groups[cut + 1].start)];
  const ends = [...cuts.map((cut) => groups[cut].end), unit.text.length];
  const open = marksOpenAt(whole, starts.map((start) => lead + start));
  return starts.map((start, index) => ({
    text: unit.text.slice(start, ends[index]),
    startsParagraph: index === 0 && unit.startsParagraph,
    open: index === 0 ? unit.open : open[index],
    quoted: index === 0 && unit.quoted,
  }));
}

/** Where to cut a unit into `count` pieces of about equal length, taking a clause end near the even spot. */
function evenCuts(groups: WordGroup[], count: number, length: number): number[] {
  const piece = length / count;
  const cuts: number[] = [];
  for (let part = 1; part < count; part += 1) {
    const target = piece * part;
    let best = -1;
    let bestScore = Number.POSITIVE_INFINITY;
    // Every later piece still needs a group of its own.
    for (let index = (cuts[cuts.length - 1] ?? -1) + 1; index < groups.length - (count - part); index += 1) {
      const reach = groups[index].clauseEnd ? 0 : groups[index + 1].weak ? WEAK_BOND_REACH : CLAUSE_REACH;
      const score = Math.abs(groups[index].end - target) / piece + reach;
      if (score < bestScore) {
        bestScore = score;
        best = index;
      }
    }
    cuts.push(best);
  }
  return cuts;
}

/**
 * Cuts a unit that is taller than a slide into the fewest pieces of about equal height that each fit. A piece never
 * ends in a preposition or a one-letter word and never parts a number from its unit, because cuts fall only
 * between word groups; a clause end near the even spot is preferred. Even pieces that come out a line too tall are
 * tried again one piece more.
 */
function splitTallUnit(unit: Unit, next: Unit | undefined, room: Room): Unit[] {
  const groups = wordGroups(unit.text);
  if (groups.length < 2) return [unit];
  const fits = (pieces: Unit[]) => pieces.every((piece, index) => fitsIn(room, [piece], pieces[index + 1] ?? next));
  const fewest = Math.max(2, Math.ceil(room.heightOf([unit], next) / room.limit), Math.ceil(unit.text.length / (MAX_BODY_CHARS - MARKS_ROOM)));
  for (let count = fewest; count <= Math.min(groups.length, fewest + 3); count += 1) {
    const pieces = piecesOf(unit, groups, evenCuts(groups, count, unit.text.length), next);
    if (fits(pieces)) return pieces;
  }
  // Groups of very uneven width (one very long word): fill each piece as far as it goes.
  const cuts: number[] = [];
  for (let index = 1; index < groups.length; index += 1) {
    // A piece of one group goes as it is, even when that group alone is too tall.
    if (index === (cuts[cuts.length - 1] ?? -1) + 1) continue;
    const pieces = piecesOf(unit, groups, index < groups.length - 1 ? [...cuts, index] : cuts, next);
    if (!fitsIn(room, [pieces[cuts.length]], pieces[cuts.length + 1] ?? next)) cuts.push(index - 1);
  }
  return piecesOf(unit, groups, cuts, next);
}

/**
 * The head of a unit that is taller than a slide and the rest of it: the head takes as many word groups as fit,
 * stepping back to a clause end when one is close.
 */
function fillFirst(unit: Unit, next: Unit | undefined, room: Room): Unit[] {
  const groups = wordGroups(unit.text);
  if (groups.length < 2) return [unit];
  const headFits = (count: number) => {
    const pieces = piecesOf(unit, groups, [count - 1], next);
    return room.heightOf([pieces[0]], pieces[1]) <= room.limit;
  };
  // The longest head that fits, found by halving. One group always goes, so the head is never empty.
  let low = 1;
  let high = groups.length - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (headFits(middle)) low = middle;
    else high = middle - 1;
  }
  const end = groups[low - 1].end;
  for (let count = low; count >= 1 && end - groups[count - 1].end <= CLAUSE_REACH * end; count -= 1) {
    if (groups[count - 1].clauseEnd) return piecesOf(unit, groups, [count - 1], next);
  }
  return piecesOf(unit, groups, [low - 1], next);
}

/** Paragraph groups between forced slide breaks (`---`). */
function groups(paragraphs: string[]): string[][] {
  const out: string[][] = [[]];
  for (const paragraph of paragraphs) {
    if (paragraph === SLIDE_BREAK) out.push([]);
    else out[out.length - 1].push(paragraph);
  }
  return out.filter((group) => group.length);
}

/** Counts the lines of one set paragraph, remembering every text it has seen. */
type LineCount = (text: string) => number;

/** Starts a count of the lines of a paragraph that grows a part at a time (see `lineCounters`). */
type StartCount = () => (part: string) => number;

/**
 * How a story is being set: the size, the look and the height a slide may take. With `linesOf`, paragraphs are set
 * one at a time and remembered; without it every candidate slide is set whole, which is slow and kept for the test
 * that compares the two. With `startCount`, a paragraph that a slide cuts short is not set at all (see `cutLines`).
 */
type Setting = { size: number; measureFor: MeasureFor; height: number; style: TextStyle; linesOf: LineCount | null; startCount: StartCount | null };

/** What the split needs to know about a candidate slide: its height and the lines of its first and last paragraph. */
type Measured = { height: number; top: number; bottom: number };

/**
 * Measures the body made of these units. The text measured is the text drawn: a mark still open where the slide
 * ends is closed there. A body is as tall as its paragraphs' lines plus the gaps between them, so the paragraphs
 * are set one by one: adding a sentence to a slide sets only the paragraph it lands in, and a whole paragraph is
 * set once however many candidate slides hold it.
 */
function measure(list: Unit[], next: Unit | undefined, setting: Setting, cut?: (from: number, to: number) => number | null): Measured {
  const { size, style, linesOf } = setting;
  if (!linesOf) {
    const set = setBody(bodyOf(list, next), size, setting.measureFor, style);
    const filled = set.paragraphs.filter((lines) => lines.length);
    return { height: bodyHeight(set, size, style.lineHeight), top: filled[0]?.length ?? 0, bottom: filled[filled.length - 1]?.length ?? 0 };
  }
  let lines = 0;
  let paragraphs = 0;
  let top = 0;
  let bottom = 0;
  for (let from = 0; from < list.length; ) {
    let to = from + 1;
    while (to < list.length && !list[to].startsParagraph) to += 1;
    const count = cut?.(from, to) ?? linesOf(bodyOf(list.slice(from, to), to < list.length ? list[to] : next));
    if (count) {
      paragraphs += 1;
      if (!lines) top = count;
      bottom = count;
    }
    lines += count;
    from = to;
  }
  // The same sum as `bodyHeight`, so both ways of measuring give the same number to the last bit.
  return { height: lines * size * style.lineHeight + Math.max(0, paragraphs - 1) * size * BODY.paragraphGap, top, bottom };
}

/**
 * Whether a unit reads the same by itself as inside its paragraph: it is one clean line, so what is set is the
 * text as it stands, and every formatting mark in it has its partner in it.
 */
function standsAlone(text: string): boolean {
  const lines = bodyParagraphs(text);
  if (lines.length !== 1 || lines[0] !== text) return false;
  if (!/[*_~=]/u.test(text)) return true;
  const counts = new Map<string, number>();
  for (const [mark] of text.matchAll(/\\[*_~=\\]|\*\*|__|~~|==|\*/gu)) if (!mark.startsWith("\\")) counts.set(mark, (counts.get(mark) ?? 0) + 1);
  return [...counts.values()].every((count) => count % 2 === 0);
}

/**
 * Counts the lines of the paragraphs that candidate slides cut short. Candidates that start at the same sentence of
 * a paragraph hold longer and longer beginnings of one text, so one pass over that text counts the lines of them
 * all, as far as they are asked for (see `lineCounters`). Setting each of them by itself took over a second for one
 * paragraph of 20,000 characters.
 *
 * The answer for units `from` to `to` of one paragraph is the number `linesOf` gives for their body, or null where a
 * pass cannot give it: a mark is open where the slide starts or ends, or a unit does not stand alone. One unit and
 * a whole paragraph are left to `linesOf`, which has them remembered.
 */
function cutLines(units: Unit[], startCount: StartCount): (from: number, to: number) => number | null {
  const noneOpen = (unit: Unit | undefined) => !unit || unit.startsParagraph || !unit.open.length;
  const alone: boolean[] = [];
  const counts: Array<{ add: (part: string) => number; lines: number[] }> = [];
  return (from, to) => {
    const whole = units[from].startsParagraph && (!units[to] || units[to].startsParagraph);
    if (to - from < 2 || whole || !noneOpen(units[from]) || !noneOpen(units[to])) return null;
    const count = (counts[from] ??= { add: startCount(), lines: [] });
    // A unit that does not stand alone ends the pass: no beginning that holds it is counted here.
    for (let at = from + count.lines.length; at < to && (alone[at] ??= standsAlone(units[at].text)); at += 1) count.lines.push(count.add(units[at].text));
    return count.lines[to - from - 1] ?? null;
  };
}

/** The parts of a story, split one by one, as one plan. A part that follows another starts at a forced break. */
function planOf(parts: Array<Pick<Plan, "bodies" | "continues">>): Plan {
  const plan: Plan = { bodies: [], continues: [], forced: [] };
  for (const part of parts) {
    plan.forced.push(...part.bodies.map((_, index) => index === 0 && plan.bodies.length > 0));
    plan.bodies.push(...part.bodies);
    plan.continues.push(...part.continues);
  }
  return plan;
}

function paginateAt(paragraphs: string[], setting: Setting): Plan {
  return planOf(groups(paragraphs).map((group) => paginateGroup(group, setting)));
}

/**
 * A group of paragraphs ready to be split at one setting: its units, a sentence taller than a slide already cut
 * into pieces. `measured` measures a candidate slide (units start to end) once. `reach[start]` is where a slide
 * that starts at `start` must end at the latest for its body to stay within 2,000 characters. `lead` is 1 when the
 * group opens with a heading that text follows: that unit should not get a slide to itself.
 */
type Prepared = { units: Unit[]; measured: (start: number, end: number) => Measured; reach: number[]; lead: number };

function prepareGroup(paragraphs: string[], setting: Setting): Prepared {
  const room: Room = { heightOf: (list, next) => measure(list, next, setting).height, limit: setting.height };
  const all = unitsOf(paragraphs);
  // A heading counts when text follows it and it leaves at least half of the slide for that text.
  const headed = paragraphs.length > 1 && HEADING.test(paragraphs[0]) && all[1].startsParagraph && room.heightOf([all[0]]) * 2 <= room.limit;
  const lead = headed ? 1 : 0;
  // The sentence after a heading has the room the heading leaves. One that fits a slide but not that room is cut,
  // so that its start stays under the heading; only its first piece is measured there.
  const under: Room = { heightOf: (list, next) => room.heightOf(list[0].startsParagraph ? [all[0], ...list] : list, next), limit: room.limit };
  const units = all.flatMap((unit, index) => {
    const space = headed && index === 1 ? under : room;
    return fitsIn(space, [unit], all[index + 1]) ? [unit] : splitTallUnit(unit, all[index + 1], space);
  });
  const n = units.length;
  const cut = setting.startCount ? cutLines(units, setting.startCount) : null;
  // Each candidate slide (units start to end) is measured once.
  const rows: Measured[][] = [];
  const measured = (start: number, end: number) => ((rows[start] ??= [])[end - start - 1] ??= measure(units.slice(start, end), units[end], setting, cut ? (from, to) => cut(start + from, start + to) : undefined));
  const lengths = units.map((unit) => unit.text.length + 1);
  const reach: number[] = [];
  for (let start = 0, end = 0, sum = MARKS_ROOM - 1; start < n; sum -= lengths[start], start += 1) {
    // A unit goes on a slide of its own even when it is too long: there is nothing shorter to put there.
    while (end < n && (end === start || sum + lengths[end] <= MAX_BODY_CHARS)) {
      sum += lengths[end];
      end += 1;
    }
    reach.push(end);
  }
  return { units, measured, reach, lead };
}

/** The bodies of a group whose slides end at `ends`. */
function slidesOf(units: Unit[], ends: number[]): Pick<Plan, "bodies" | "continues"> {
  const starts = ends.map((_, index, all) => all[index - 1] ?? 0);
  return {
    bodies: ends.map((end, index) => bodyOf(units.slice(starts[index], end), units[end])),
    continues: starts.map((start) => !units[start].startsParagraph),
  };
}

function paginateGroup(paragraphs: string[], setting: Setting): Pick<Plan, "bodies" | "continues"> {
  const { height } = setting;
  const { units, measured, reach, lead } = prepareGroup(paragraphs, setting);
  const n = units.length;
  if (!n) return { bodies: [], continues: [] };
  const best = new Array<number>(n + 1).fill(Number.POSITIVE_INFINITY);
  const from = new Array<number>(n + 1).fill(-1);
  best[0] = 0;
  for (let start = 0; start < n; start += 1) {
    if (!Number.isFinite(best[start])) continue;
    for (let end = start + 1; end <= reach[start]; end += 1) {
      const used = measured(start, end).height;
      if (used > height && end - start > 1) break;
      const fill = Math.min(1, used / height);
      const last = end === n;
      let cost = 10;
      if (!last) cost += 100 * (1 - fill) ** 2 + (units[end].startsParagraph ? 0 : PARAGRAPH_BREAK_COST) + (units[end].quoted ? QUOTE_BREAK_COST : 0);
      else if (fill < 0.3 && start > 0) cost += 40;
      if (lead && start === 0 && end === lead) cost += LONE_HEADING_COST;
      if (best[start] + cost < best[end]) {
        best[end] = best[start] + cost;
        from[end] = start;
      }
    }
  }
  const ends: number[] = [];
  for (let end = n; end > 0; end = from[end]) ends.unshift(end);
  const even = ends.length > 1 ? evenEnds(units, ends.length, measured, height, reach, lead) : null;
  return slidesOf(units, even ?? ends);
}

/**
 * The second pass: the same search held to exactly `count` slides, where a slide costs the square of how far its
 * height is from an even share of the text. The first pass fills every slide as far as it goes and leaves the
 * remainder on the last one; this pass spreads the same text over the same number of slides. Breaks inside a
 * paragraph and inside speech cost what they cost in the first pass, and a cut paragraph should not leave one line
 * alone at the bottom of a slide or carry one line alone to the top of the next. A heading (`lead`) should not be
 * left on a slide with none of the text under it. Returns where each slide ends.
 */
function evenEnds(units: Unit[], count: number, measured: (start: number, end: number) => Measured, height: number, reach: number[], lead: number): number[] | null {
  const n = units.length;
  const share = measured(0, n).height / count;
  // Where the paragraph of each unit starts and ends.
  const paragraphStart: number[] = [];
  units.forEach((unit, index) => paragraphStart.push(unit.startsParagraph || index === 0 ? index : paragraphStart[index - 1]));
  const paragraphEnd = new Array<number>(n).fill(n);
  for (let index = n - 2; index >= 0; index -= 1) paragraphEnd[index] = units[index + 1].startsParagraph ? index + 1 : paragraphEnd[index + 1];
  let costs = new Array<number>(n + 1).fill(Number.POSITIVE_INFINITY);
  costs[0] = 0;
  const steps: number[][] = [];
  for (let slide = 1; slide <= count; slide += 1) {
    const next = new Array<number>(n + 1).fill(Number.POSITIVE_INFINITY);
    const from = new Array<number>(n + 1).fill(-1);
    for (let start = slide - 1; start < n; start += 1) {
      if (!Number.isFinite(costs[start])) continue;
      for (let end = start + 1; end <= reach[start]; end += 1) {
        const { height: used, top, bottom } = measured(start, end);
        if (used > height && end - start > 1) break;
        // Only the last slide may end the text, and it must.
        if ((slide === count) !== (end === n)) continue;
        let cost = 100 * ((used - share) / height) ** 2;
        if (end < n) {
          cost += (units[end].startsParagraph ? 0 : PARAGRAPH_BREAK_COST) + (units[end].quoted ? QUOTE_BREAK_COST : 0);
          if (!units[end].startsParagraph && paragraphStart[end - 1] >= start && bottom === 1) cost += LONE_LINE_COST;
        }
        if (start > 0 && !units[start].startsParagraph && paragraphEnd[start] <= end && top === 1) cost += LONE_LINE_COST;
        if (lead && start === 0 && end === lead) cost += LONE_HEADING_COST;
        if (costs[start] + cost < next[end]) {
          next[end] = costs[start] + cost;
          from[end] = start;
        }
      }
    }
    steps.push(from);
    costs = next;
  }
  if (!Number.isFinite(costs[n])) return null;
  const ends: number[] = [];
  for (let slide = count, end = n; slide >= 1; end = steps[slide - 1][end], slide -= 1) ends.unshift(end);
  return ends;
}

/**
 * How many slides a group takes when every slide is filled as far as it goes. No split of the group has fewer, so
 * a candidate that needs too many slides is told apart here, before any even split is searched for.
 */
function fewestByFilling(group: Prepared, height: number): number {
  const n = group.units.length;
  let count = 0;
  for (let start = 0; start < n; count += 1) {
    let end = start + 1;
    while (end < group.reach[start] && group.measured(start, end + 1).height <= height) end += 1;
    start = end;
  }
  return count;
}

/** Where the slides of a group end, and how many they are. */
type Fit = { count: number; ends: number[] };

/**
 * The even split of a group into `count` slides. Should no split have that many slides, the next count up is
 * taken; a slide for every unit always works.
 */
function evenSplit(group: Prepared, count: number, height: number): Fit {
  const n = group.units.length;
  for (let slides = Math.max(1, count); slides < n; slides += 1) {
    const ends = evenEnds(group.units, slides, group.measured, height, group.reach, group.lead);
    if (ends) return { count: slides, ends };
  }
  return { count: n, ends: group.units.map((_, index) => index + 1) };
}

function total(numbers: number[]): number {
  return numbers.reduce((sum, value) => sum + value, 0);
}

/** The text of the slides from `from` on, as paragraphs, with the forced breaks between them. */
function restOf(plan: Plan, from: number): string[] {
  let text = "";
  for (let index = from; index < plan.bodies.length; index += 1) {
    if (plan.forced[index] && text) text += `\n${SLIDE_BREAK}`;
    text = joinBodies(text, plan.bodies[index], index > from && plan.continues[index]);
  }
  return text ? text.split("\n") : [];
}

/**
 * Bodies for the text slides of a deck. When the story needs more slides than a carousel can hold, the size
 * shrinks a step at a time. When the smallest size is not enough either, the text may take more of each slide, a
 * step at a time up to `maxHeight`. Only then is the rest cut off: `truncated` is set and `rest` holds it.
 *
 * A size at which the story's lines alone would fill more slides than allowed is not tried: setting the story once
 * tells that, and a full split costs a hundred times more.
 *
 * With `slides` the story is held to that many slides instead (see `heldTo` below) and `count` says how that went.
 */
export function paginateStory(paragraphs: string[], options: Options): Pagination {
  const maxSlides = options.maxSlides ?? MAX_SLIDES - 1;
  const height = options.height ?? CONTENT_MAX;
  const maxHeight = Math.max(height, options.maxHeight ?? height);
  const style = options.style ?? DEFAULT_TEXT_STYLE;
  const measureFor = memoMeasureFor(options.measureFor);
  const cached = options.cache ?? true;
  const counters = new Map<number, LineCount>();
  const linesAt = (size: number): LineCount => {
    let counter = counters.get(size);
    if (!counter) {
      const seen = new Map<string, number>();
      counter = (text) => {
        let lines = seen.get(text);
        if (lines === undefined) {
          lines = setBody(text, size, measureFor, style).lines;
          seen.set(text, lines);
        }
        return lines;
      };
      counters.set(size, counter);
    }
    return counter;
  };
  const story = paragraphs.filter((paragraph) => paragraph !== SLIDE_BREAK);
  const cannotFit = (size: number, tall: number, most = maxSlides) => {
    const lines = story.reduce((sum, paragraph) => sum + linesAt(size)(paragraph), 0);
    return (lines * size * style.lineHeight) / tall > most;
  };
  // One maker of line counts per size, with the measures `setBody` sets a body with.
  const makers = new Map<number, StartCount>();
  const startAt = (size: number): StartCount => {
    let maker = makers.get(size);
    if (!maker) {
      const measureStyle = (run: InlineStyle) => measureFor(bodyFont(size, style.bodyFont, run));
      maker = lineCounters(measureFor(bodyFont(size, style.bodyFont)), TEXT_WIDTH, { align: style.align, uppercase: style.uppercase, measureStyle });
      makers.set(size, maker);
    }
    return maker;
  };
  const settingAt = (size: number, tall: number): Setting => ({ size, measureFor, height: tall, style, linesOf: cached ? linesAt(size) : null, startCount: cached === true ? startAt(size) : null });
  const split = (size: number, tall: number) => paginateAt(paragraphs, settingAt(size, tall));
  const whole = (plan: Plan, size: number): Pagination => ({ bodies: plan.bodies, size, truncated: false, continues: plan.continues, rest: [] });
  const smallest = Math.min(options.size, Math.max(BODY_SIZE_MIN, options.minSize ?? BODY_SIZE_MIN));
  /** How tall a slide may get at a step of the way from `height` to `maxHeight`. */
  const tallAt = (step: number) => Math.round(height + ((maxHeight - height) * step) / GROW_STEPS);

  /** A plan that needs more slides than a carousel holds, with its end cut off and handed back. */
  const cutOff = (plan: Plan, size: number): Pagination => ({ bodies: plan.bodies.slice(0, maxSlides), size, truncated: true, continues: plan.continues.slice(0, maxSlides), rest: restOf(plan, maxSlides) });

  /** The story on as many slides as it needs. */
  const automatic = (): Pagination => {
    // More parts between forced breaks than slides: no size brings the story under the limit, and its end is cut
    // off at every one. So the text is not shrunk for the limit's sake. It keeps the largest size, and the slides
    // the least height, at which as much of the story stays as at the smallest size on the fullest slides.
    if (groups(paragraphs).length > maxSlides) {
      const least = cutOff(split(smallest, maxHeight > height ? tallAt(GROW_STEPS) : height), smallest);
      const tries: Array<{ size: number; tall: number }> = [];
      for (let size = options.size; size > smallest; size = Math.max(smallest, size - 2)) tries.push({ size, tall: height });
      for (let step = 0; step < GROW_STEPS && maxHeight > height; step += 1) tries.push({ size: smallest, tall: step ? tallAt(step) : height });
      for (const { size, tall } of tries) {
        const tried = cutOff(split(size, tall), size);
        if (tried.rest.join("\n") === least.rest.join("\n")) return tried;
      }
      return least;
    }
    let plan: Plan | null = null;
    // Two px at a time, and the smallest size always, also when the steps from an odd size would pass it by.
    for (let size = options.size; ; size = Math.max(smallest, size - 2)) {
      if (!cached || !cannotFit(size, height)) {
        const tried = split(size, height);
        if (tried.bodies.length <= maxSlides) return whole(tried, size);
        if (size === smallest) plan = tried;
      }
      if (size === smallest) break;
    }
    for (let step = 1; step <= GROW_STEPS && maxHeight > height; step += 1) {
      const tall = tallAt(step);
      // The last step is always split: it is the one the story is cut from.
      if (cached && step < GROW_STEPS && cannotFit(smallest, tall)) continue;
      plan = split(smallest, tall);
      if (plan.bodies.length <= maxSlides) return whole(plan, smallest);
    }
    plan ??= split(smallest, height);
    return cutOff(plan, smallest);
  };

  // The sizes and slide heights a story held to a number of slides is tried at, in order: the asked size at
  // `height`, the asked size at each taller step up to `maxHeight`, then each smaller size at `maxHeight`.
  const top = Math.min(maxHeight, tallAt(GROW_STEPS));
  const candidates = [{ size: options.size, tall: height }];
  for (let step = 1; step <= GROW_STEPS && maxHeight > height; step += 1) candidates.push({ size: options.size, tall: Math.min(maxHeight, tallAt(step)) });
  for (let size = options.size; size > smallest; ) {
    size = Math.max(smallest, size - 2);
    candidates.push({ size, tall: top });
  }

  /**
   * The story held to `wanted` slides, at the first candidate (up to candidate `upTo`) at which it fits. So the
   * text keeps its size as long as it can, and the slides fill up before the text shrinks.
   *
   * The story fits a candidate when its parts (the text between forced breaks), each on the fewest slides it can
   * have there, take no more than `wanted` slides together. The slides left over go, one at a time, to the part
   * whose slides are then the fullest; a part never gets more slides than it has sentences, its heading not
   * counted. Every part is then spread evenly over its slides.
   *
   * A story that fits no candidate gets the fewest slides it can have at the last one, at the first candidate that
   * still gives that number. Null when even that is more than a carousel holds: the automatic split cuts it.
   */
  const heldTo = (wanted: number, upTo = candidates.length - 1): Pagination | null => {
    for (let index = 0; index <= upTo; index += 1) {
      const { size, tall } = candidates[index];
      // The last candidate is always split: it tells how many slides the story needs at the least.
      const last = index === candidates.length - 1;
      if (!last && cached && cannotFit(size, tall, wanted)) continue;
      const setting = settingAt(size, tall);
      const parts = groups(paragraphs).map((group) => prepareGroup(group, setting)).filter((part) => part.units.length);
      const filled = parts.map((part) => fewestByFilling(part, tall));
      if (!last && total(filled) > wanted) continue;
      const fewest = parts.map((part, at) => evenSplit(part, filled[at], tall));
      const needed = total(fewest.map((fit) => fit.count));
      if (needed > wanted) {
        if (!last) continue;
        if (needed > maxSlides) return null;
        // An earlier candidate that gives as few slides keeps the text larger.
        const least = heldTo(needed, index - 1) ?? whole(planOf(fewest.map((fit, at) => slidesOf(parts[at].units, fit.ends))), size);
        return { ...least, count: { asked: wanted, outcome: "more" } };
      }
      const counts = fewest.map((fit) => fit.count);
      const heights = parts.map((part) => part.measured(0, part.units.length).height);
      for (let left = wanted - needed; left > 0; left -= 1) {
        let fullest = -1;
        parts.forEach((part, at) => {
          if (counts[at] < part.units.length - part.lead && (fullest < 0 || heights[at] / counts[at] > heights[fullest] / counts[fullest])) fullest = at;
        });
        // Every part has a slide for each of its sentences: the story has fewer places to break than slides asked.
        if (fullest < 0) break;
        counts[fullest] += 1;
      }
      const fits = parts.map((part, at) => (counts[at] === fewest[at].count ? fewest[at] : evenSplit(part, counts[at], tall)));
      const plan = planOf(fits.map((fit, at) => slidesOf(parts[at].units, fit.ends)));
      if (plan.bodies.length > maxSlides) return null;
      return { ...whole(plan, size), count: { asked: wanted, outcome: plan.bodies.length === wanted ? "met" : plan.bodies.length > wanted ? "more" : "fewer" } };
    }
    return null;
  };

  if (typeof options.slides !== "number" || !Number.isFinite(options.slides)) return automatic();
  const wanted = Math.max(1, Math.min(maxSlides, Math.round(options.slides)));
  const held = heldTo(wanted);
  if (held) return held;
  // The story needs more slides than a carousel holds, so its end is cut off exactly as without a number.
  const cut = automatic();
  return { ...cut, count: { asked: wanted, outcome: cut.truncated || cut.bodies.length > wanted ? "more" : cut.bodies.length < wanted ? "fewer" : "met" } };
}

/**
 * Splits one slide's body where it stops fitting: the head is the longest run of whole sentences that fits
 * `height` (or, when a single sentence is too tall, of its words, cut where the Czech rules allow); the tail is
 * what should move to the next slide. `continues` is true when the tail starts in the middle of a paragraph.
 */
export function splitOverflow(body: string, size: number, rawMeasureFor: MeasureFor, height: number, style: TextStyle = DEFAULT_TEXT_STYLE): { head: string; tail: string; continues: boolean } {
  const measureFor = memoMeasureFor(rawMeasureFor);
  const paragraphs = body.split("\n").map((line) => line.trim()).filter(Boolean);
  const units = unitsOf(paragraphs);
  const heightOf = (list: Unit[], next?: Unit) => bodyHeight(setBody(bodyOf(list, next), size, measureFor, style), size, style.lineHeight);
  let count = 0;
  while (count < units.length && heightOf(units.slice(0, count + 1), units[count + 1]) <= height) count += 1;
  if (count === 0 && units.length) {
    const [head, ...rest] = [...fillFirst(units[0], units[1], { heightOf, limit: height }), ...units.slice(1)];
    return { head: bodyOf([head], rest[0]), tail: tailBody(rest), continues: rest.length > 0 && !rest[0].startsParagraph };
  }
  const tail = units.slice(count);
  return { head: bodyOf(units.slice(0, count), tail[0]), tail: tailBody(tail), continues: tail.length > 0 && !tail[0].startsParagraph };
}

/**
 * A body cut after its first `keep` sentences, or before its last ones when `keep` is negative: what stays, what
 * goes, whether what goes starts in the middle of a paragraph, and how many sentences the body has. Formatting open
 * at the cut is closed on the one side and opened again on the other.
 */
export function cutBody(body: string, keep: number): { head: string; tail: string; continues: boolean; sentences: number } {
  const units = unitsOf(body.split("\n").map((line) => line.trim()).filter(Boolean));
  const count = Math.max(0, Math.min(units.length, keep < 0 ? units.length + keep : keep));
  const tail = units.slice(count);
  return { head: bodyOf(units.slice(0, count), tail[0]), tail: tailBody(tail), continues: tail.length > 0 && !tail[0].startsParagraph, sentences: units.length };
}

/** The moved part starts a new slide: its first unit opens the marks still open before it, as on any slide. */
function tailBody(units: Unit[]): string {
  if (!units.length) return "";
  const [first, ...rest] = units;
  return bodyOf([{ ...first, startsParagraph: false }, ...rest]);
}
