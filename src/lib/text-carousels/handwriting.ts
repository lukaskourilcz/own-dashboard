import type { HandFont } from "./fonts";
import type { HandOp, HandPatch, HandUnit } from "./layout";
import type { InstantInk } from "./model";
import type { Measure } from "./typeset";

/**
 * Pure helpers for the handwritten notes on instant photos. Every random number comes from a seed made of the
 * photo's id, the line and the unit, never from the text, so typing a word leaves the words before it as they were.
 */

/** Each writing tool: the face it is drawn in, its ink colour, how it moves and the smallest size it is drawn at. */
export const INKS: Record<InstantInk, { family: HandFont; color: string; recipe: "pen" | "marker"; floor: number }> = {
  "ballpoint-blue": { family: "caveat", color: "#1f3a93", recipe: "pen", floor: 30 },
  "ballpoint-black": { family: "caveat", color: "#23232b", recipe: "pen", floor: 30 },
  "marker-black": { family: "caveat-brush", color: "#141416", recipe: "marker", floor: 26 },
};

/**
 * Note sizes and places as shares of the frame's strip height B or picture width: one line from 0.44 B down to
 * 0.32 B, two lines from 0.34 B down to 0.25 B, each line box 1.04 × size, two lines within 0.86 B, a line at most
 * 0.9 of the picture width, the note's middle at 0.47 B into the strip and a sideways shift of up to 0.015 W.
 */
export const NOTE = { oneMax: 0.44, oneMin: 0.32, twoMax: 0.34, twoMin: 0.25, lineBox: 1.04, room: 0.86, width: 0.9, middle: 0.47, jitterX: 0.015 } as const;

/**
 * How a hand moves, as the largest random change of each unit: `rotate` in degrees, `baseline` and `wave` as
 * shares of the size, `waveLength` in sizes, `size` as a share, `slope` of the whole line in degrees, `alpha` from
 * and to, `patches` as the opacity of a ballpoint's pale spots and `passes` as the marker's second stroke offset.
 */
export type Recipe = { unit: "word" | "glyph"; rotate: number; baseline: number; wave: number; waveLength: number; size: number; slope: number; alpha: readonly [number, number]; patches: number; passes: number };

export const RECIPES: Record<"pen" | "marker", Recipe> = {
  pen: { unit: "word", rotate: 1.2, baseline: 0.025, wave: 0.02, waveLength: 7, size: 0.025, slope: 0.8, alpha: [0.88, 0.97], patches: 0.18, passes: 0 },
  marker: { unit: "glyph", rotate: 1.6, baseline: 0.025, wave: 0.02, waveLength: 7, size: 0.03, slope: 0.8, alpha: [0.95, 1], patches: 0, passes: 0.007 },
};

/** FNV-1a, 32 bit, over the UTF-16 units of the text. */
export function fnv(text: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
}

/** A small seeded random source: the same seed always gives the same numbers, each from 0 up to 1. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The next random number from -1 up to 1. */
export const signed = (random: () => number): number => random() * 2 - 1;

/** Graphemes of Czech text: a letter with its marks is one unit. Made once, as it is not cheap. */
let graphemes: Intl.Segmenter | null = null;

/**
 * The units of one note line and where each starts in it, in UTF-16 units of the line in NFC: words for a pen,
 * letters for a marker. A pen splits on plain spaces only, so words tied with a no-break space stay one unit and
 * the face's joined letters stay whole. A marker draws letter by letter and skips every space. Only drawn units
 * are listed, so their index counts drawn units.
 */
export function noteUnits(line: string, unit: "word" | "glyph"): Array<{ text: string; start: number }> {
  const text = line.normalize("NFC");
  const units: Array<{ text: string; start: number }> = [];
  if (unit === "word") {
    let start = 0;
    for (const word of text.split(" ")) {
      if (word) units.push({ text: word, start });
      start += word.length + 1;
    }
    return units;
  }
  graphemes ??= new Intl.Segmenter("cs", { granularity: "grapheme" });
  for (const { segment, index } of graphemes.segment(text)) if (!/^\s+$/u.test(segment)) units.push({ text: segment, start: index });
  return units;
}

/**
 * One note line as drawn: its slope in degrees, its width at `size`, its units and, for a pen, the pale spots where
 * the ink ran thin. Units and spots are placed from the line's centre and baseline. Every random number comes from
 * a seed made of the photo's id, the line and the unit, drawn in a fixed order, so typing a fourth word leaves the
 * first three exactly as they were and the preview and the download match.
 */
export function handLine(id: string, index: number, line: string, size: number, recipe: Recipe, measure: Measure): Pick<HandOp, "angle" | "width" | "units" | "patches"> {
  const text = line.normalize("NFC");
  const width = measure(text);
  const lineRandom = mulberry32(fnv(`${id}|line|${index}`));
  const phase = lineRandom() * 2 * Math.PI;
  const angle = signed(lineRandom) * recipe.slope;
  const units = noteUnits(text, recipe.unit).map((part, at): HandUnit => {
    const random = mulberry32(fnv(`${id}|${index}|${at}`));
    const left = measure(text.slice(0, part.start));
    const w = measure(part.text);
    const unitSize = size * (1 + signed(random) * recipe.size);
    const y = (recipe.wave * Math.sin((left / (size * recipe.waveLength)) * 2 * Math.PI + phase) + signed(random) * recipe.baseline) * size;
    const turn = signed(random) * recipe.rotate;
    const alpha = recipe.alpha[0] + random() * (recipe.alpha[1] - recipe.alpha[0]);
    // A marker goes over each letter twice more, a hair off the first stroke, which roughens its edge.
    const passes = recipe.passes > 0 ? [0, 1].map(() => ({ dx: signed(random) * recipe.passes * size, dy: signed(random) * recipe.passes * size })) : [];
    return { text: part.text, x: left + w / 2 - width / 2, y, w, size: unitSize, angle: turn, alpha, passes };
  });
  const patches: HandPatch[] = [];
  if (recipe.patches > 0 && units.length) {
    // Soft pale spots over the ink, about five per size of the line's layer, as a ballpoint that skips a little.
    const random = mulberry32(fnv(`${id}|${index}|ink`));
    const pad = Math.ceil(0.9 * size);
    const layer = Math.ceil(width + 2 * pad);
    const count = Math.round((layer / size) * 5);
    for (let spot = 0; spot < count; spot += 1) {
      const x = random() * layer - layer / 2;
      const y = -random() * 0.9 * size;
      const radius = size * (0.12 + random() * 0.22);
      const alpha = recipe.patches * (0.5 + random() * 0.5);
      patches.push({ x, y, radius, alpha });
    }
  }
  return { angle, width, units, patches };
}
