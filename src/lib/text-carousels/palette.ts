import { MAX_PALETTE } from "./model";

/**
 * The colours of the closing slide's covers, for its generated background (owner request, 13 December 2026).
 * Pure: pixels in, #rrggbb colours out. The browser reads the pixels of a cover when it is set and stores the
 * palette on the slide, so the layout stays pure and a download draws what the preview shows.
 */

/** RGBA pixels row by row, four numbers per pixel, as a canvas gives them. */
export type Pixels = { data: ArrayLike<number>; width: number; height: number };

type Rgb = [number, number, number];

/** Pixels more see-through than this are left out: a removed backdrop, the empty parts of a cut-out book. */
const MIN_ALPHA = 128;
/** Each picture is read on a grid of at most this many points a side, so a large cover costs as little as a small one. */
export const PALETTE_SAMPLE = 64;
/** Two colours closer than this (RGB distance) count as one. */
const SAME_COLOUR = 28;
/** The palette has at least this many colours when the picture has any, so every background style has enough. */
export const PALETTE_MIN = 3;

/** The opaque pixels of a picture on a grid of at most PALETTE_SAMPLE × PALETTE_SAMPLE points. */
function sample(pixels: Pixels): Rgb[] {
  const { data, width, height } = pixels;
  if (width < 1 || height < 1 || data.length < width * height * 4) return [];
  const across = Math.min(width, PALETTE_SAMPLE);
  const down = Math.min(height, PALETTE_SAMPLE);
  const points: Rgb[] = [];
  for (let row = 0; row < down; row += 1) {
    const y = Math.floor(((row + 0.5) * height) / down);
    for (let column = 0; column < across; column += 1) {
      const x = Math.floor(((column + 0.5) * width) / across);
      const at = (y * width + x) * 4;
      if (data[at + 3] < MIN_ALPHA) continue;
      points.push([data[at], data[at + 1], data[at + 2]]);
    }
  }
  return points;
}

function distance(a: Rgb, b: Rgb): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function hex(color: Rgb): string {
  return `#${color.map((channel) => Math.round(Math.min(255, Math.max(0, channel))).toString(16).padStart(2, "0")).join("")}`;
}

/** The channel a group of colours spreads most along, and how far. */
function widest(box: Rgb[]): { channel: 0 | 1 | 2; range: number } {
  let best: { channel: 0 | 1 | 2; range: number } = { channel: 0, range: -1 };
  for (const channel of [0, 1, 2] as const) {
    let low = 255;
    let high = 0;
    for (const color of box) {
      low = Math.min(low, color[channel]);
      high = Math.max(high, color[channel]);
    }
    if (high - low > best.range) best = { channel, range: high - low };
  }
  return best;
}

function mean(box: Rgb[]): Rgb {
  const sum: Rgb = [0, 0, 0];
  for (const color of box) {
    sum[0] += color[0];
    sum[1] += color[1];
    sum[2] += color[2];
  }
  return [sum[0] / box.length, sum[1] / box.length, sum[2] / box.length];
}

/**
 * Median cut: the group that spreads most (its range times its size) is halved at its median along its widest
 * channel, until there are `boxes` groups or nothing is left to split. Deterministic: the sort is stable.
 */
function medianCut(points: Rgb[], boxes: number): Rgb[][] {
  const groups: Rgb[][] = [points];
  while (groups.length < boxes) {
    let pick = -1;
    let score = 0;
    groups.forEach((group, index) => {
      if (group.length < 2) return;
      const spread = widest(group).range * group.length;
      if (spread > score) {
        score = spread;
        pick = index;
      }
    });
    if (pick < 0) break;
    const group = groups[pick];
    const { channel } = widest(group);
    const ordered = [...group].sort((a, b) => a[channel] - b[channel]);
    const half = Math.floor(ordered.length / 2);
    groups.splice(pick, 1, ordered.slice(0, half), ordered.slice(half));
  }
  return groups;
}

/** Rounds of k-means after the median cut. */
const ROUNDS = 6;

/** K-means from the given centres: each point joins its nearest centre, each centre moves to its points' mean. */
function refine(points: Rgb[], centres: Rgb[]): Array<{ color: Rgb; weight: number }> {
  let current = centres;
  let members: Rgb[][] = [];
  for (let round = 0; round < ROUNDS; round += 1) {
    members = current.map(() => []);
    for (const point of points) {
      let best = 0;
      let bestDistance = Infinity;
      current.forEach((centre, index) => {
        const gap = (point[0] - centre[0]) ** 2 + (point[1] - centre[1]) ** 2 + (point[2] - centre[2]) ** 2;
        if (gap < bestDistance) {
          bestDistance = gap;
          best = index;
        }
      });
      members[best].push(point);
    }
    current = current.map((centre, index) => (members[index].length ? mean(members[index]) : centre));
  }
  return current.map((color, index) => ({ color, weight: members[index].length })).filter((group) => group.weight > 0);
}

/** A colour moved towards black (amount below 0) or white (amount above 0). */
function shade(color: Rgb, amount: number): Rgb {
  const target = amount < 0 ? 0 : 255;
  const share = Math.abs(amount);
  return [color[0] + (target - color[0]) * share, color[1] + (target - color[1]) * share, color[2] + (target - color[2]) * share];
}

/**
 * Up to `count` colours of one or more pictures, the most used first. See-through pixels are skipped, so a cover
 * whose plain backdrop was removed gives only the colours of the book. A picture of one or two colours gets a
 * darker and a lighter shade of its main colour as well, so the palette has at least three. No opaque pixel at
 * all gives an empty palette: the carousel's colours then stand in.
 */
export function extractPalette(sources: Pixels | ReadonlyArray<Pixels>, count: number = MAX_PALETTE): string[] {
  const list: ReadonlyArray<Pixels> = Array.isArray(sources) ? sources : [sources as Pixels];
  const points = list.flatMap(sample);
  const wanted = Math.min(MAX_PALETTE, Math.max(1, Math.floor(count)));
  if (!points.length) return [];
  // Three times as many groups as wanted, so a small but distinct colour can still win a place after near ones
  // merge. A few rounds of k-means then pull each group to the colours nearest it: a group's plain mean would mix
  // a vivid colour with its neighbours and come out dull.
  const groups = refine(points, medianCut(points, wanted * 3).map(mean));
  groups.sort((a, b) => b.weight - a.weight);
  const merged: Array<{ color: Rgb; weight: number }> = [];
  for (const group of groups) {
    const near = merged.find((item) => distance(item.color, group.color) < SAME_COLOUR);
    if (!near) {
      merged.push({ ...group });
      continue;
    }
    const total = near.weight + group.weight;
    near.color = near.color.map((channel, index) => (channel * near.weight + group.color[index] * group.weight) / total) as Rgb;
    near.weight = total;
  }
  merged.sort((a, b) => b.weight - a.weight);
  const colors = merged.slice(0, wanted).map((item) => item.color);
  for (const amount of [-0.55, 0.45, -0.8, 0.75]) {
    if (colors.length >= Math.min(PALETTE_MIN, wanted)) break;
    const extra = shade(colors[0], amount);
    if (colors.every((color) => distance(color, extra) >= SAME_COLOUR)) colors.push(extra);
  }
  const unique: string[] = [];
  for (const color of colors.map(hex)) if (!unique.includes(color)) unique.push(color);
  return unique;
}
