import { BODY_SIZE_MIN, MAX_SLIDES } from "./model";
import { bodyHeight, CONTENT_MAX, memoMeasureFor, setBody, type MeasureFor } from "./layout";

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
  const parts = paragraph.split(/(?<=[^\s„«(\[.!?…][.!?…]+["'“”»)\]]*)\s+(?=["'„“«(–—-]?\s?[\p{Lu}\d])/u);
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

type Unit = { text: string; startsParagraph: boolean };

function unitsOf(paragraphs: string[]): Unit[] {
  return paragraphs.flatMap((paragraph) => sentences(paragraph).map((text, index) => ({ text, startsParagraph: index === 0 })));
}

function bodyOf(units: Unit[]): string {
  let body = "";
  units.forEach((unit, index) => {
    body += index === 0 ? unit.text : unit.startsParagraph ? `\n${unit.text}` : ` ${unit.text}`;
  });
  return body;
}

export type Pagination = { bodies: string[]; size: number; truncated: boolean };

type Options = { size: number; measureFor: MeasureFor; maxSlides?: number; height?: number };

/** Cuts a unit that is taller than a slide into pieces of whole words that each fit. */
function splitTallUnit(unit: Unit, fits: (text: string) => boolean): Unit[] {
  const words = unit.text.split(" ");
  const out: Unit[] = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (current && !fits(next)) {
      out.push({ text: current, startsParagraph: out.length === 0 && unit.startsParagraph });
      current = word;
    } else current = next;
  }
  if (current) out.push({ text: current, startsParagraph: out.length === 0 && unit.startsParagraph });
  return out;
}

function paginateAt(paragraphs: string[], size: number, measureFor: MeasureFor, height: number): string[] {
  const heightOf = (units: Unit[]) => bodyHeight(setBody(bodyOf(units), size, measureFor), size);
  const units = unitsOf(paragraphs).flatMap((unit) => (heightOf([unit]) <= height ? [unit] : splitTallUnit(unit, (text) => heightOf([{ text, startsParagraph: true }]) <= height)));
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
  for (let end = n; end > 0; end = from[end]) bodies.unshift(bodyOf(units.slice(from[end], end)));
  return bodies;
}

/**
 * Bodies for the text slides of a deck. When the story needs more slides than a carousel can hold, the size
 * shrinks a step at a time; at the smallest size the rest is cut off and `truncated` is set.
 */
export function paginateStory(paragraphs: string[], options: Options): Pagination {
  const maxSlides = options.maxSlides ?? MAX_SLIDES - 1;
  const height = options.height ?? CONTENT_MAX;
  const measureFor = memoMeasureFor(options.measureFor);
  for (let size = options.size; size >= BODY_SIZE_MIN; size -= 2) {
    const bodies = paginateAt(paragraphs, size, measureFor, height);
    if (bodies.length <= maxSlides) return { bodies, size, truncated: false };
  }
  const bodies = paginateAt(paragraphs, BODY_SIZE_MIN, measureFor, height);
  return { bodies: bodies.slice(0, maxSlides), size: BODY_SIZE_MIN, truncated: true };
}

/**
 * Splits one slide's body where it stops fitting: the head is the longest run of whole sentences (or words, when a
 * single sentence is too tall) that fits `height`; the tail is what should move to the next slide.
 */
export function splitOverflow(body: string, size: number, rawMeasureFor: MeasureFor, height: number): { head: string; tail: string } {
  const measureFor = memoMeasureFor(rawMeasureFor);
  const paragraphs = body.split("\n").map((line) => line.trim()).filter(Boolean);
  const units = unitsOf(paragraphs);
  const heightOf = (list: Unit[]) => bodyHeight(setBody(bodyOf(list), size, measureFor), size);
  let count = 0;
  while (count < units.length && heightOf(units.slice(0, count + 1)) <= height) count += 1;
  if (count === 0 && units.length) {
    const pieces = splitTallUnit(units[0], (text) => heightOf([{ text, startsParagraph: true }]) <= height);
    const rest = [{ ...units[0], text: pieces.slice(1).map((piece) => piece.text).join(" ") }, ...units.slice(1)].filter((unit) => unit.text);
    return { head: pieces[0]?.text ?? "", tail: bodyOf(rest) };
  }
  const tail = units.slice(count);
  if (tail.length) tail[0] = { ...tail[0], startsParagraph: true };
  return { head: bodyOf(units.slice(0, count)), tail: bodyOf(tail) };
}
