import { bondAfter } from "./czech";
import { marksOpenAt, wrapOpenMarks, type InlineMark } from "./inline";
import { BODY_SIZE_MIN, DEFAULT_TEXT_STYLE, MAX_SLIDES, type TextStyle } from "./model";
import { bodyHeight, CONTENT_MAX, memoMeasureFor, setBody, type MeasureFor } from "./layout";
import { SLIDE_BREAK } from "./normalize";

/**
 * Splits a story into slide bodies. Breaks fall between sentences and, where possible, at a paragraph end; a
 * sentence taller than a slide is cut into even pieces at a clause end. The choice is made for the whole story at
 * once, so slides are filled evenly and the last one is not left with a single line.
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
const MARKS_AT_EDGES = /^(?:\*\*?|__|~~|==)+|(?:\*\*?|__|~~|==)+$/gu;
/** A number of a list standing alone: "1." before "První krok". */
const LIST_NUMBER = /^\d{1,3}\.$/u;
/** The end of a composite abbreviation: a. s., s. r. o., n. m., př. n. l. */
const COMPOSITE_ABBREVIATION = /(?:^|[\s(„"])\p{Ll}\. \p{Ll}\.$/u;
/** A name with its ordinal: Karel IV., Rudolf II. Only I, V and X count, so "CD." and "MIX." still end a sentence. */
const NAME_WITH_ORDINAL = /(?:^|[\s(„"])\p{Lu}\p{Ll}+ (?=[IVX])X{0,3}(?:IX|IV|V?I{0,3})\.$/u;

/** The word without the formatting marks around it, as `bondAfter` wants it. */
function bareWord(word: string): string {
  return word.replace(MARKS_AT_EDGES, "");
}

/**
 * Whether the text really ends a sentence where the split put a gap. It does not when the Czech rules tie its last
 * word to the next one (13. | 12., J. | Novák, odst. | 2, s. | 15) or when it ends in a list number, an
 * abbreviation, a composite abbreviation or a name's ordinal. Two sentences that might be one ("Bydlí v bloku C.
 * Petr …") stay together: a unit of two sentences is harmless, a slide break inside a name is not.
 */
function endsSentence(text: string, next: string): boolean {
  const plain = text.replace(/(?:\*\*?|__|~~|==)+$/u, "");
  if (ABBREVIATIONS.test(plain) || COMPOSITE_ABBREVIATION.test(plain) || NAME_WITH_ORDINAL.test(plain)) return false;
  const words = plain.split(" ").map(bareWord).filter(Boolean);
  const last = words[words.length - 1] ?? "";
  if (words.length === 1 && LIST_NUMBER.test(last)) return false;
  const first = bareWord(next.split(" ", 1)[0]);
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
 * The body made of these units. A paragraph cut by the slide boundary closes its open marks at the end of this
 * slide (`next` is the unit that follows) and its first unit here opens again the marks open before it.
 */
function bodyOf(units: Unit[], next?: Unit): string {
  let body = "";
  units.forEach((unit, index) => {
    const text = index === 0 && !unit.startsParagraph ? wrapOpenMarks(unit.text, unit.open, []) : unit.text;
    body += index === 0 ? text : unit.startsParagraph ? `\n${text}` : ` ${text}`;
  });
  return next && !next.startsParagraph && next.open.length ? wrapOpenMarks(body, [], next.open) : body;
}

export type Pagination = { bodies: string[]; size: number; truncated: boolean };

/**
 * What a slide break costs on the scale where a slide left half empty costs 25. A break inside a paragraph is
 * worth leaving a slide a fifth empty to avoid; a break inside speech, a little more than a quarter.
 */
const PARAGRAPH_BREAK_COST = 4;
const QUOTE_BREAK_COST = 8;

type Options = { size: number; measureFor: MeasureFor; maxSlides?: number; height?: number; style?: TextStyle };

/** How tall a body made of these units is, and the tallest a slide may be. */
type Room = { heightOf: (units: Unit[], next?: Unit) => number; limit: number };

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

function wordGroups(text: string): WordGroup[] {
  const words = [...text.matchAll(/\S+/gu)].map((match) => ({ text: bareWord(match[0]), start: match.index, end: match.index + match[0].length }));
  const groups: WordGroup[] = [];
  words.forEach((word, index) => {
    const bond = index > 0 ? bondAfter(words[index - 1].text, word.text, { previous: words[index - 2]?.text }) : "free";
    const last = groups[groups.length - 1];
    if (last && (bond === "tie" || bond === "strong")) {
      last.end = word.end;
      last.clauseEnd = CLAUSE_END.test(word.text);
    } else groups.push({ start: word.start, end: word.end, clauseEnd: CLAUSE_END.test(word.text), weak: bond === "weak" });
  });
  return groups;
}

/** The unit cut after the groups listed in `cuts`. Marks opened inside the unit stay open into the next piece. */
function piecesOf(unit: Unit, groups: WordGroup[], cuts: number[]): Unit[] {
  const whole = wrapOpenMarks(unit.text, unit.open, []);
  const lead = whole.length - unit.text.length;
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
  const fits = (pieces: Unit[]) => pieces.every((piece, index) => room.heightOf([piece], pieces[index + 1] ?? next) <= room.limit);
  const fewest = Math.max(2, Math.ceil(room.heightOf([unit], next) / room.limit));
  for (let count = fewest; count <= Math.min(groups.length, fewest + 3); count += 1) {
    const pieces = piecesOf(unit, groups, evenCuts(groups, count, unit.text.length));
    if (fits(pieces)) return pieces;
  }
  // Groups of very uneven width (one very long word): fill each piece as far as it goes.
  const cuts: number[] = [];
  for (let index = 1; index < groups.length; index += 1) {
    // A piece of one group goes as it is, even when that group alone is too tall.
    if (index === (cuts[cuts.length - 1] ?? -1) + 1) continue;
    const pieces = piecesOf(unit, groups, index < groups.length - 1 ? [...cuts, index] : cuts);
    if (room.heightOf([pieces[cuts.length]], pieces[cuts.length + 1] ?? next) > room.limit) cuts.push(index - 1);
  }
  return piecesOf(unit, groups, cuts);
}

/**
 * The head of a unit that is taller than a slide and the rest of it: the head takes as many word groups as fit,
 * stepping back to a clause end when one is close.
 */
function fillFirst(unit: Unit, next: Unit | undefined, room: Room): Unit[] {
  const groups = wordGroups(unit.text);
  if (groups.length < 2) return [unit];
  const headFits = (count: number) => {
    const pieces = piecesOf(unit, groups, [count - 1]);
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
    if (groups[count - 1].clauseEnd) return piecesOf(unit, groups, [count - 1]);
  }
  return piecesOf(unit, groups, [low - 1]);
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

function paginateAt(paragraphs: string[], size: number, measureFor: MeasureFor, height: number, style: TextStyle): string[] {
  return groups(paragraphs).flatMap((group) => paginateGroup(group, size, measureFor, height, style));
}

function paginateGroup(paragraphs: string[], size: number, measureFor: MeasureFor, height: number, style: TextStyle): string[] {
  // The text measured is the text drawn: a mark still open where the slide ends is closed there.
  const heightOf = (units: Unit[], next?: Unit) => bodyHeight(setBody(bodyOf(units, next), size, measureFor, style), size, style.lineHeight);
  const room: Room = { heightOf, limit: height };
  const units = unitsOf(paragraphs).flatMap((unit, index, all) => (heightOf([unit], all[index + 1]) <= height ? [unit] : splitTallUnit(unit, all[index + 1], room)));
  const n = units.length;
  if (!n) return [];
  const best = new Array<number>(n + 1).fill(Number.POSITIVE_INFINITY);
  const from = new Array<number>(n + 1).fill(-1);
  best[0] = 0;
  for (let start = 0; start < n; start += 1) {
    if (!Number.isFinite(best[start])) continue;
    for (let end = start + 1; end <= n; end += 1) {
      const used = heightOf(units.slice(start, end), units[end]);
      if (used > height && end - start > 1) break;
      const fill = Math.min(1, used / height);
      const last = end === n;
      let cost = 10;
      if (!last) cost += 100 * (1 - fill) ** 2 + (units[end].startsParagraph ? 0 : PARAGRAPH_BREAK_COST) + (units[end].quoted ? QUOTE_BREAK_COST : 0);
      else if (fill < 0.3 && start > 0) cost += 40;
      if (best[start] + cost < best[end]) {
        best[end] = best[start] + cost;
        from[end] = start;
      }
    }
  }
  const bodies: string[] = [];
  for (let end = n; end > 0; end = from[end]) bodies.unshift(bodyOf(units.slice(from[end], end), units[end]));
  return bodies;
}

/**
 * Bodies for the text slides of a deck. When the story needs more slides than a carousel can hold, the size
 * shrinks a step at a time; at the smallest size the rest is cut off and `truncated` is set.
 */
export function paginateStory(paragraphs: string[], options: Options): Pagination {
  const maxSlides = options.maxSlides ?? MAX_SLIDES - 1;
  const height = options.height ?? CONTENT_MAX;
  const style = options.style ?? DEFAULT_TEXT_STYLE;
  const measureFor = memoMeasureFor(options.measureFor);
  for (let size = options.size; size >= BODY_SIZE_MIN; size -= 2) {
    const bodies = paginateAt(paragraphs, size, measureFor, height, style);
    if (bodies.length <= maxSlides) return { bodies, size, truncated: false };
  }
  const bodies = paginateAt(paragraphs, BODY_SIZE_MIN, measureFor, height, style);
  return { bodies: bodies.slice(0, maxSlides), size: BODY_SIZE_MIN, truncated: true };
}

/**
 * Splits one slide's body where it stops fitting: the head is the longest run of whole sentences that fits
 * `height` (or, when a single sentence is too tall, of its words, cut where the Czech rules allow); the tail is
 * what should move to the next slide.
 */
export function splitOverflow(body: string, size: number, rawMeasureFor: MeasureFor, height: number, style: TextStyle = DEFAULT_TEXT_STYLE): { head: string; tail: string } {
  const measureFor = memoMeasureFor(rawMeasureFor);
  const paragraphs = body.split("\n").map((line) => line.trim()).filter(Boolean);
  const units = unitsOf(paragraphs);
  const heightOf = (list: Unit[], next?: Unit) => bodyHeight(setBody(bodyOf(list, next), size, measureFor, style), size, style.lineHeight);
  let count = 0;
  while (count < units.length && heightOf(units.slice(0, count + 1), units[count + 1]) <= height) count += 1;
  if (count === 0 && units.length) {
    const [head, ...rest] = [...fillFirst(units[0], units[1], { heightOf, limit: height }), ...units.slice(1)];
    return { head: bodyOf([head], rest[0]), tail: tailBody(rest) };
  }
  const tail = units.slice(count);
  return { head: bodyOf(units.slice(0, count), tail[0]), tail: tailBody(tail) };
}

/** The moved part starts a new slide: its first unit opens the marks still open before it, as on any slide. */
function tailBody(units: Unit[]): string {
  if (!units.length) return "";
  const [first, ...rest] = units;
  return bodyOf([{ ...first, startsParagraph: false }, ...rest]);
}
