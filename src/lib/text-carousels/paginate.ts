import { marksOpenAt, wrapOpenMarks, type InlineMark } from "./inline";
import { BODY_SIZE_MIN, DEFAULT_TEXT_STYLE, MAX_SLIDES, type TextStyle } from "./model";
import { bodyHeight, CONTENT_MAX, memoMeasureFor, setBody, type MeasureFor } from "./layout";
import { SLIDE_BREAK } from "./normalize";

/**
 * Splits a story into slide bodies. Breaks fall between sentences and, where possible, at a paragraph end; a
 * sentence taller than a slide is cut between words. The choice is made for the whole story at once, so slides are
 * filled evenly and the last one is not left with a single line.
 */

const ABBREVIATIONS = /(?:^|[\s(„"])(?:tzv|např|atd|apod|mj|resp|tj|č|str|sv|p|pí|sl|Dr|Ing|Mgr|Bc|MUDr|JUDr|PhDr|doc|prof|tel|min|max|hod|cca|vs|Mr|Mrs|Ms|St)\.$/u;

/**
 * Splits a paragraph into sentences; a closing quote or bracket stays with its sentence. An ellipsis right after an
 * opening quote („... dvě tisícovky) opens speech and does not end a sentence.
 */
export function sentences(paragraph: string): string[] {
  const parts = paragraph.split(/(?<=[^\s„«(\[.!?…][.!?…]+["'“”»)\]*_~=]*)\s+(?=(?:["'„“«(–—-]|\*\*?|__|~~|==)?\s?[\p{Lu}\d])/u);
  const out: string[] = [];
  for (const part of parts) {
    const last = out[out.length - 1];
    if (last !== undefined && (ABBREVIATIONS.test(last) || insideQuote(last))) out[out.length - 1] += ` ${part}`;
    else out.push(part);
  }
  return out;
}

/** A sentence that opens a Czech quote („) it does not close (“) continues with the next one, so speech stays on one slide. */
function insideQuote(text: string): boolean {
  return (text.match(/„/g)?.length ?? 0) > (text.match(/“/g)?.length ?? 0);
}

/** A sentence (or a piece of one) with the formatting marks still open before it in its paragraph. */
type Unit = { text: string; startsParagraph: boolean; open: InlineMark[] };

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
  return list.map((text, index) => ({ text, startsParagraph: index === 0, open: open[index] }));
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

type Options = { size: number; measureFor: MeasureFor; maxSlides?: number; height?: number; style?: TextStyle };

/** Cuts a unit that is taller than a slide into pieces of whole words that each fit. */
function splitTallUnit(unit: Unit, fits: (text: string) => boolean): Unit[] {
  const words = unit.text.split(" ");
  const pieces: string[] = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (current && !fits(wrapOpenMarks(next, unit.open, []))) {
      pieces.push(current);
      current = word;
    } else current = next;
  }
  if (current) pieces.push(current);
  // Marks opened inside the sentence stay open into the next piece.
  const whole = wrapOpenMarks(unit.text, unit.open, []);
  const lead = whole.length - unit.text.length;
  const offsets: number[] = [];
  let cursor = 0;
  for (const piece of pieces) {
    const at = unit.text.indexOf(piece, cursor);
    offsets.push(lead + (at < 0 ? cursor : at));
    cursor = (at < 0 ? cursor : at) + piece.length;
  }
  const open = marksOpenAt(whole, offsets);
  return pieces.map((text, index) => ({ text, startsParagraph: index === 0 && unit.startsParagraph, open: index === 0 ? unit.open : open[index] }));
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
  const heightOf = (units: Unit[]) => bodyHeight(setBody(bodyOf(units), size, measureFor, style), size, style.lineHeight);
  const units = unitsOf(paragraphs).flatMap((unit) => (heightOf([unit]) <= height ? [unit] : splitTallUnit(unit, (text) => heightOf([{ text, startsParagraph: true, open: [] }]) <= height)));
  const n = units.length;
  if (!n) return [];
  const best = new Array<number>(n + 1).fill(Number.POSITIVE_INFINITY);
  const from = new Array<number>(n + 1).fill(-1);
  best[0] = 0;
  for (let start = 0; start < n; start += 1) {
    if (!Number.isFinite(best[start])) continue;
    for (let end = start + 1; end <= n; end += 1) {
      const used = heightOf(units.slice(start, end));
      if (used > height && end - start > 1) break;
      const fill = Math.min(1, used / height);
      const last = end === n;
      let cost = 10;
      if (!last) cost += 100 * (1 - fill) ** 2 + (units[end].startsParagraph ? 0 : 4);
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
 * Splits one slide's body where it stops fitting: the head is the longest run of whole sentences (or words, when a
 * single sentence is too tall) that fits `height`; the tail is what should move to the next slide.
 */
export function splitOverflow(body: string, size: number, rawMeasureFor: MeasureFor, height: number, style: TextStyle = DEFAULT_TEXT_STYLE): { head: string; tail: string } {
  const measureFor = memoMeasureFor(rawMeasureFor);
  const paragraphs = body.split("\n").map((line) => line.trim()).filter(Boolean);
  const units = unitsOf(paragraphs);
  const heightOf = (list: Unit[]) => bodyHeight(setBody(bodyOf(list), size, measureFor, style), size, style.lineHeight);
  let count = 0;
  while (count < units.length && heightOf(units.slice(0, count + 1)) <= height) count += 1;
  if (count === 0 && units.length) {
    const pieces = splitTallUnit(units[0], (text) => heightOf([{ text, startsParagraph: true, open: units[0].open }]) <= height);
    const rest = [...pieces.slice(1), ...units.slice(1)];
    return { head: pieces[0] ? bodyOf([pieces[0]], rest[0] && { ...rest[0], startsParagraph: false }) : "", tail: tailBody(rest) };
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
