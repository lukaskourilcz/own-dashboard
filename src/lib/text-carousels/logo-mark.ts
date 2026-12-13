import type { Pixels } from "./palette";

/**
 * The owner's logo without its flat background. Pure: RGBA pixels in, RGBA pixels out, no DOM.
 *
 * Unlike backdrop.ts, which cuts a photographed book out of its paper, a logo's background is taken away
 * everywhere, also inside the letters (the hole of an O), and in any colour. A mark lighter than its background
 * keeps its soft edge and no dark rim: an edge pixel keeps the mark's colour at the share it has of it.
 */

export type { Pixels };
type Rgb = [number, number, number];

/** The flat colour a mark stands on, and the share of the file's border that has it. */
export type FlatBackdrop = { color: Rgb; share: number };
/** The mark as RGBA pixels, cropped to what shows plus 1 px, and where that crop sits in the file. */
export type MarkCutout = { data: Uint8ClampedArray<ArrayBuffer>; width: number; height: number; crop: { x: number; y: number; width: number; height: number } };

/** How thick the border is that the background is read from, in pixels. */
const BORDER = 2;
/** A border pixel this close (RGB distance) to the border's median counts as background. */
const BORDER_NEAR = 24;
/**
 * A flat background: at least this share of the border is close to the median. Lower than a cover's 0.9, since a
 * tight logo file touches its edges.
 */
export const MARK_BACKDROP_SHARE = 0.6;
/** A pixel this close to the background is background, wherever it is: JPEG noise and the inside of an O too. */
const NEAR = 28;
/** A mark pixel more than this many steps from every background pixel is the mark's own colour, fully opaque. */
const CORE = 2;
/** How far around an edge pixel the mark's own colour is looked for, in pixels. */
const INK_REACH = 3;
/**
 * How far a soft edge may stray from the line between the background and its ink: a share of its own distance from
 * the background.
 */
const BLEND_SLACK = 0.15;
/** A group of at most this many pixels off the background, none of them deep in a mark, is noise. */
const SPECK = 12;
/** Pixels at least this opaque count as shown, when the mark is cropped. */
const SHOWN = 8;
/** A pixel at least this opaque counts in the mark's colours. */
const SOLID = 230;
/** A one-colour mark: this share of its solid pixels lies within MONO_NEAR of their median colour. */
const MONO_SHARE = 0.95;
const MONO_NEAR = 48;
/**
 * And under this share lies farther than twice MONO_NEAR. Text in a second colour on a plate is 0.8 % of it and
 * more; the stray pixels JPEG leaves at a one-colour mark's edges were at most 0.15 % at quality 70.
 */
const MONO_STRAY = 0.005;

const rgbAt = (data: ArrayLike<number>, index: number): Rgb => [data[index * 4], data[index * 4 + 1], data[index * 4 + 2]];
const distance = (a: Rgb, b: Rgb) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/**
 * How far `color` lies from the background towards `ink`, along the line between them: 0 at the background, 1 at
 * the ink. 1 when the two are the same colour.
 */
function shareOf(color: Rgb, ground: Rgb, ink: Rgb): number {
  const span: Rgb = [ink[0] - ground[0], ink[1] - ground[1], ink[2] - ground[2]];
  const length = span[0] ** 2 + span[1] ** 2 + span[2] ** 2;
  if (length < 1) return 1;
  return ((color[0] - ground[0]) * span[0] + (color[1] - ground[1]) * span[1] + (color[2] - ground[2]) * span[2]) / length;
}

/**
 * Whether `color` is `ink` over the background at some share: a soft edge of that ink. It may stray from the line
 * between the two by BLEND_SLACK of its own distance from the background, so JPEG noise passes and a thin stroke in
 * another hue, such as light blue beside navy, does not.
 */
function blendOf(color: Rgb, ground: Rgb, ink: Rgb): boolean {
  const share = Math.min(1, Math.max(0, shareOf(color, ground, ink)));
  const onLine: Rgb = [ground[0] + share * (ink[0] - ground[0]), ground[1] + share * (ink[1] - ground[1]), ground[2] + share * (ink[2] - ground[2])];
  return distance(color, onLine) <= BLEND_SLACK * distance(color, ground);
}

/** Counts of each channel value, 0 to 255, for medians without sorting a million pixels. */
type Histogram = [Uint32Array, Uint32Array, Uint32Array];
const histogram = (): Histogram => [new Uint32Array(256), new Uint32Array(256), new Uint32Array(256)];
function tally(into: Histogram, color: Rgb) {
  for (let channel = 0; channel < 3; channel += 1) into[channel][Math.min(255, Math.max(0, Math.round(color[channel])))] += 1;
}
/** The median colour, channel by channel: the value at place floor(n / 2) in sorted order. */
function medianOf(counts: Histogram, total: number): Rgb {
  const middle = Math.floor(total / 2);
  const channelMedian = (values: Uint32Array) => {
    let seen = 0;
    for (let value = 0; value < 256; value += 1) {
      seen += values[value];
      if (seen > middle) return value;
    }
    return 255;
  };
  return [channelMedian(counts[0]), channelMedian(counts[1]), channelMedian(counts[2])];
}

/**
 * The flat colour the mark stands on: the median of a 2 px border, any colour, dark or light. Null when the border
 * has any see-through pixel, or when under 60 % of it is close to that median.
 */
export function detectFlatBackdrop(pixels: Pixels): FlatBackdrop | null {
  const { width, height, data } = pixels;
  if (width < 8 || height < 8 || data.length < width * height * 4) return null;
  const border: number[] = [];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (x < BORDER || y < BORDER || x >= width - BORDER || y >= height - BORDER) border.push(y * width + x);
    }
  }
  if (border.some((index) => data[index * 4 + 3] < 250)) return null;
  const colors = border.map((index) => rgbAt(data, index));
  const counts = histogram();
  for (const other of colors) tally(counts, other);
  const color = medianOf(counts, colors.length);
  const share = colors.filter((other) => distance(other, color) <= BORDER_NEAR).length / colors.length;
  return share >= MARK_BACKDROP_SHARE ? { color, share } : null;
}

/** The pixels cropped to those at least SHOWN opaque, plus 1 px on every side; null when none shows. */
function cropShown(data: ArrayLike<number>, width: number, height: number): MarkCutout | null {
  let left = width;
  let top = height;
  let right = -1;
  let bottom = -1;
  for (let index = 0; index < width * height; index += 1) {
    if (data[index * 4 + 3] < SHOWN) continue;
    const x = index % width;
    const y = (index - x) / width;
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  if (right < left) return null;
  const x = Math.max(0, left - 1);
  const y = Math.max(0, top - 1);
  const crop = { x, y, width: Math.min(width, right + 2) - x, height: Math.min(height, bottom + 2) - y };
  const result = new Uint8ClampedArray(crop.width * crop.height * 4);
  for (let row = 0; row < crop.height; row += 1) {
    const from = ((crop.y + row) * width + crop.x) * 4;
    for (let at = 0; at < crop.width * 4; at += 1) result[row * crop.width * 4 + at] = data[from + at];
  }
  return { data: result, width: crop.width, height: crop.height, crop };
}

/**
 * The mark without its background. Every pixel close to the background colour becomes clear, inside letters too.
 * Small specks of noise off the background become clear. A pixel deep in the mark keeps its colour, fully opaque.
 * A pixel at the mark's edge is a blend of the background and the mark's colour next to it: it takes that colour,
 * at the share it has of it. Cropped to what shows plus 1 px. Null when under 5 % or over 99.8 % of the pixels
 * were background: then there was no mark on a flat ground to cut out.
 */
export function knockOutBackdrop(pixels: Pixels, backdrop: FlatBackdrop): MarkCutout | null {
  const { width, height, data } = pixels;
  const count = width * height;
  const ground = backdrop.color;
  const clear = new Uint8Array(count);
  let taken = 0;
  for (let index = 0; index < count; index += 1) {
    if (distance(rgbAt(data, index), ground) <= NEAR) {
      clear[index] = 1;
      taken += 1;
    }
  }
  if (taken < count * 0.05 || taken > count * 0.998) return null;

  // Steps (8 neighbours) to the nearest background pixel, up to CORE + 1, which means deep in the mark.
  const reach = new Uint8Array(count).fill(CORE + 1);
  for (let index = 0; index < count; index += 1) if (clear[index]) reach[index] = 0;
  for (let step = 1; step <= CORE; step += 1) {
    for (let index = 0; index < count; index += 1) {
      if (reach[index] !== CORE + 1) continue;
      const x = index % width;
      const y = (index - x) / width;
      let near = false;
      for (let dy = -1; dy <= 1 && !near; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          if (reach[ny * width + nx] === step - 1) {
            near = true;
            break;
          }
        }
      }
      if (near) reach[index] = step;
    }
  }

  // Specks: a small group of pixels off the background with no deep pixel in it is JPEG noise or dust.
  const seen = new Uint8Array(count);
  for (let start = 0; start < count; start += 1) {
    if (clear[start] || seen[start]) continue;
    const members = [start];
    seen[start] = 1;
    let deep = false;
    for (let at = 0; at < members.length; at += 1) {
      const index = members[at];
      if (reach[index] > CORE) deep = true;
      const x = index % width;
      const y = (index - x) / width;
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const near = ny * width + nx;
          if (clear[near] || seen[near]) continue;
          seen[near] = 1;
          members.push(near);
        }
      }
    }
    if (!deep && members.length <= SPECK) for (const index of members) clear[index] = 1;
  }

  // The mark's main colour: the median of its innermost pixels, deep in it if any are, else as far in as any are.
  // A hairline has no deep pixel near it and none of its own pixels is fully covered, so it needs this colour. It
  // takes it only in a mark of one colour, where nearly every pixel that shows is that colour over the background
  // at some share: in a mark of two colours, a thin stroke of the second keeps its own.
  const levels = [histogram(), histogram(), histogram()];
  const sizes = [0, 0, 0];
  for (let index = 0; index < count; index += 1) {
    if (clear[index]) continue;
    tally(levels[reach[index] - 1], rgbAt(data, index));
    sizes[reach[index] - 1] += 1;
  }
  const inmost = sizes[2] ? 2 : sizes[1] ? 1 : 0;
  const main = sizes[inmost] ? medianOf(levels[inmost], sizes[inmost]) : null;
  let blends = 0;
  if (main) for (let index = 0; index < count; index += 1) if (!clear[index] && blendOf(rgbAt(data, index), ground, main)) blends += 1;
  const hairInk = main && blends >= MONO_SHARE * (sizes[0] + sizes[1] + sizes[2]) ? main : null;

  const out = new Uint8ClampedArray(count * 4);
  for (let index = 0; index < count; index += 1) {
    if (clear[index]) continue;
    const pixel = rgbAt(data, index);
    if (reach[index] > CORE) {
      out.set([pixel[0], pixel[1], pixel[2], 255], index * 4);
      continue;
    }
    // The mark's colour here: the mean of the deep pixels around. With none around, the main colour of a one-colour
    // mark when the neighbour farthest from the background is a soft edge of it, else that neighbour.
    const x = index % width;
    const y = (index - x) / width;
    const sum = [0, 0, 0];
    let cells = 0;
    let far: Rgb = pixel;
    for (let dy = -INK_REACH; dy <= INK_REACH; dy += 1) {
      for (let dx = -INK_REACH; dx <= INK_REACH; dx += 1) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const other = rgbAt(data, ny * width + nx);
        if (reach[ny * width + nx] > CORE) {
          sum[0] += other[0];
          sum[1] += other[1];
          sum[2] += other[2];
          cells += 1;
        }
        if (distance(other, ground) > distance(far, ground)) far = other;
      }
    }
    const ink: Rgb = cells ? [sum[0] / cells, sum[1] / cells, sum[2] / cells] : hairInk && blendOf(far, ground, hairInk) ? hairInk : far;
    // The share of the mark in this pixel: how far it lies from the background towards the mark's colour.
    const alpha = Math.min(1, Math.max(0, shareOf(pixel, ground, ink)));
    out.set([ink[0], ink[1], ink[2], Math.round(alpha * 255)], index * 4);
  }
  return cropShown(out, width, height);
}

/**
 * A file that already has see-through parts, cropped the same way, so empty margins do not count in the logo's
 * size and do not push it off centre. Null when nothing shows.
 */
export function trimClear(pixels: Pixels): MarkCutout | null {
  return cropShown(pixels.data, pixels.width, pixels.height);
}

/**
 * Whether the mark has one colour, so it can be drawn white or black without losing a part, and that colour as
 * #rrggbb. Read from the solid pixels: one colour when 95 % of them lie close to their median and almost none lie
 * far from it. A plate or a badge with a little text in a second colour is not one colour: drawn flat, its text
 * would vanish.
 */
export function markInk(pixels: Pixels): { mono: boolean; ink: string } {
  const { data, width, height } = pixels;
  const counts = histogram();
  let solid = 0;
  for (let index = 0; index < width * height; index += 1) {
    if (data[index * 4 + 3] < SOLID) continue;
    tally(counts, rgbAt(data, index));
    solid += 1;
  }
  if (!solid) return { mono: false, ink: "#000000" };
  const center = medianOf(counts, solid);
  let close = 0;
  let stray = 0;
  for (let index = 0; index < width * height; index += 1) {
    if (data[index * 4 + 3] < SOLID) continue;
    const gap = distance(rgbAt(data, index), center);
    if (gap <= MONO_NEAR) close += 1;
    else if (gap > 2 * MONO_NEAR) stray += 1;
  }
  return { mono: close / solid >= MONO_SHARE && stray / solid < MONO_STRAY, ink: `#${center.map((value) => value.toString(16).padStart(2, "0")).join("")}` };
}
