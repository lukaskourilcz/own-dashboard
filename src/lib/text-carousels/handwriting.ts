import type { HandFont } from "./fonts";
import type { HandOp } from "./layout";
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

/**
 * The units of one note line and where each starts in it: words for a pen, letters for a marker. Not split yet,
 * so a line has no units.
 */
export function noteUnits(line: string, unit: "word" | "glyph"): Array<{ text: string; start: number }> {
  void line;
  void unit;
  return [];
}

/** One note line as drawn: its slope, width, units and pale spots. Not laid out yet, so it is empty. */
export function handLine(id: string, index: number, line: string, size: number, recipe: Recipe, measure: Measure): Pick<HandOp, "angle" | "width" | "units" | "patches"> {
  void [id, index, line, size, recipe, measure];
  return { angle: 0, width: 0, units: [], patches: [] };
}
