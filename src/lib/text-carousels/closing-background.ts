import { bestText, contrast, isLight, luminance, mix, NEAR_BLACK, WHITE } from "./color";
import type { DrawOp, GradientGeometry, GradientStop } from "./layout";
import { MAX_PALETTE, picturePhoto, type BackgroundStyle, type Picture } from "./model";

/**
 * The closing slide's generated backgrounds (owner request, 13 December 2026): a glow behind the covers, a linear
 * gradient, soft blobs of colour, the cover blurred over the whole slide, or one colour. Each is canvas gradient
 * code drawn from a few colours taken from the covers, the same for the same colours and variant, so the preview
 * and a download match. These gradients are slide content the owner downloads, not dashboard decoration.
 *
 * Pure. It imports only types from layout.ts, so layout.ts can import it without a cycle.
 */

export type BackgroundSpec = { style: BackgroundStyle; palette: ReadonlyArray<string>; variant: number };
/** The slide's size and the middle of the covers, which the glow sits behind. */
export type BackgroundFrame = { width: number; height: number; focus: { x: number; y: number } };
export type Box = { x: number; y: number; w: number; h: number };

export type GeneratedBackground = {
  /** The ground and the gradients, drawn first. */
  ops: DrawOp[];
  /** Colours a box on the slide may sit on, for choosing a text colour that reads there. */
  under: (box: Box) => string[];
  /** The colour of a scrim under text that reads on none of them: the palette's darkest, darker if text needs it. */
  scrim: string;
};

/** How far the blurred cover is blurred and darkened. Darkened by 0.55, even white reads 4.5 : 1 under white text. */
export const BLURRED_COVER = { blur: 40, darken: 0.55, zoom: 1.08 };
/** The palette used when none is given and nothing else stands in. */
const FALLBACK = "#1d1b29";
/** White or near-black text reads at least this well on a scrim drawn solid. */
const SCRIM_READS = 5;
/** The lightest a dark glow's middle may be: white text on it reads at 4.77 : 1. */
const GLOW_LIGHTEST = 0.17;
/** Angles of the linear gradient as CSS reads them: 180 runs from top to bottom. */
const ANGLES = [180, 160, 200, 135, 225, 110, 250] as const;

/**
 * The colours of a closing slide before a cover gives its own: the carousel's band colour and two shades of its
 * accent mixed into it. A dark band gives a dark palette with a warm or cool glow, a light band a light one, so the
 * slide keeps the carousel's look.
 */
export function defaultPalette(band: string, accent: readonly [string, string, string]): string[] {
  const [front, middle, back] = accent;
  return isLight(band)
    ? [band, mix(band, front, 0.3), mix(band, middle, 0.16)]
    : [band, mix(band, middle, 0.42), mix(band, back, 0.55)];
}

/** Valid colours of the palette in lower case, at most five, with the fallback when none is left. */
function cleanPalette(palette: ReadonlyArray<string>): string[] {
  const colors = palette.filter((color) => /^#[0-9a-f]{6}$/i.test(color)).map((color) => color.toLowerCase()).slice(0, MAX_PALETTE);
  return colors.length ? colors : [FALLBACK];
}

/** The palette from darkest to lightest; colours of the same lightness keep their order. */
function byLightness(palette: ReadonlyArray<string>): string[] {
  return palette.map((color, index) => ({ color, index, light: luminance(color) })).sort((a, b) => a.light - b.light || a.index - b.index).map((item) => item.color);
}

/** A whole number from 0 to `size - 1`, also for a negative or broken variant. */
function pick(variant: number, size: number): number {
  const whole = Number.isFinite(variant) ? Math.trunc(variant) : 0;
  return ((whole % size) + size) % size;
}

/** Numbers from 0 to 1, the same for the same seed (mulberry32). */
function random(seed: number): () => number {
  let state = (Number.isFinite(seed) ? Math.trunc(seed) : 0) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/**
 * The scrim's colour: the palette's darkest colour, made darker only when neither white nor near-black reads on it
 * well, as on a mid grey. Drawn solid enough, text on it then always reads.
 */
function scrimOf(dark: string): string {
  if (bestText([WHITE, NEAR_BLACK], [dark]).contrast >= SCRIM_READS) return dark;
  let share = 0;
  while (share < 1 && contrast(WHITE, mix(dark, "#000000", share)) < SCRIM_READS) share = Math.round((share + 0.05) * 100) / 100;
  return mix(dark, "#000000", share);
}

const fill = (frame: BackgroundFrame, geometry: GradientGeometry, stops: GradientStop[]): DrawOp => ({ kind: "gradient", x: 0, y: 0, w: frame.width, h: frame.height, geometry, stops });

/**
 * The glow's middle on a dark palette, mixed toward the darkest colour until white text reads on it at 4.5 : 1.
 * The heading and the line sit inside the glow, and a bright middle such as lime or orange would need a scrim.
 */
function toned(centre: string, dark: string): string {
  if (luminance(centre) <= GLOW_LIGHTEST) return centre;
  let low = 0;
  let high = 1;
  for (let step = 0; step < 12; step += 1) {
    const middle = (low + high) / 2;
    if (luminance(mix(centre, dark, middle)) <= GLOW_LIGHTEST) high = middle;
    else low = middle;
  }
  return mix(centre, dark, high);
}

/** A glow from `centre` behind the covers falling softly to `dark` at the far corner. */
function glow(frame: BackgroundFrame, centre: string, dark: string, reach: number): DrawOp {
  const { x, y } = frame.focus;
  const corner = Math.max(...[[0, 0], [frame.width, 0], [0, frame.height], [frame.width, frame.height]].map(([cx, cy]) => Math.hypot(cx - x, cy - y)));
  // Eased steps: the middle stays bright for a while, then falls off; even steps would show a hard ring.
  const steps: Array<[number, number]> = [[0, 0], [0.22, 0.1], [0.45, 0.36], [0.7, 0.72], [1, 1]];
  return fill(frame, { kind: "radial", x0: x, y0: y, r0: 0, x1: x, y1: y, r1: corner * reach }, steps.map(([offset, share]) => ({ offset, color: mix(centre, dark, share), alpha: 1 })));
}

/** The colours of a linear gradient: the darkest, the middle one and the lightest, two when that is all there is. */
function linearColors(sorted: string[]): string[] {
  if (sorted.length === 1) return [sorted[0], mix(sorted[0], WHITE, 0.18)];
  if (sorted.length === 2) return sorted;
  return [sorted[0], sorted[Math.ceil((sorted.length - 1) / 2)], sorted[sorted.length - 1]];
}

/** A linear gradient across the whole slide at `angle` degrees, corner to corner, with evenly spaced colours. */
function linear(frame: BackgroundFrame, colors: string[], angle: number): DrawOp {
  const radians = (angle * Math.PI) / 180;
  const dx = Math.sin(radians);
  const dy = -Math.cos(radians);
  // Half the length of the line that reaches both far corners, so the first and last colour sit in the corners.
  const half = (Math.abs(frame.width * dx) + Math.abs(frame.height * dy)) / 2;
  const cx = frame.width / 2;
  const cy = frame.height / 2;
  const stops = colors.map((color, index) => ({ offset: index / (colors.length - 1), color, alpha: 1 }));
  // Rounded to a hundredth of a pixel, so 180 degrees gives a plain vertical line and not one off by 1e-13.
  const at = (value: number) => Math.round(value * 100) / 100 + 0;
  return fill(frame, { kind: "linear", x0: at(cx - dx * half), y0: at(cy - dy * half), x1: at(cx + dx * half), y1: at(cy + dy * half) }, stops);
}

/**
 * Where mist blobs may sit, as shares of the slide: the corners and the middles of the sides. None sits above or
 * below the middle, where the heading, the line and the logos are.
 */
const MIST_ANCHORS: ReadonlyArray<readonly [number, number]> = [[0.06, 0.08], [0.94, 0.12], [0.04, 0.9], [0.96, 0.88], [0, 0.48], [1, 0.54]];

/**
 * Soft blobs of the palette's lighter colours over a dark base. They sit near the edges, so each colour stays
 * clear instead of blending into the others, and the middle, where the text is, stays calm. The variant picks
 * the places and moves each blob a little.
 */
function mist(frame: BackgroundFrame, colors: string[], variant: number): DrawOp[] {
  const next = random(variant * 7919 + 17);
  const anchors = [...MIST_ANCHORS];
  // A shuffle by the variant: the first anchors after it are the blobs' places.
  for (let index = anchors.length - 1; index > 0; index -= 1) {
    const other = Math.floor(next() * (index + 1));
    [anchors[index], anchors[other]] = [anchors[other], anchors[index]];
  }
  const count = colors.length >= 4 ? 4 : 3;
  return Array.from({ length: count }, (_, index) => {
    const color = colors[index % colors.length];
    const [ax, ay] = anchors[index];
    const x = frame.width * (ax + (next() - 0.5) * 0.12);
    const y = frame.height * (ay + (next() - 0.5) * 0.12);
    const r = frame.width * (0.5 + 0.16 * next());
    const alpha = 0.78 + 0.12 * next();
    return fill(frame, { kind: "radial", x0: x, y0: y, r0: 0, x1: x, y1: y, r1: r }, [
      { offset: 0, color, alpha },
      { offset: 0.42, color, alpha: alpha * 0.5 },
      { offset: 1, color, alpha: 0 },
    ]);
  });
}

/** The colour of one gradient at a point, as the canvas paints it: position along the line or out from the centre. */
function gradientAt(op: Extract<DrawOp, { kind: "gradient" }>, x: number, y: number): { color: string; alpha: number } | null {
  const stops = op.stops.filter((stop) => /^#[0-9a-f]{6}$/i.test(stop.color) && Number.isFinite(stop.offset) && Number.isFinite(stop.alpha));
  if (!stops.length || x < op.x || y < op.y || x > op.x + op.w || y > op.y + op.h) return null;
  const shape = op.geometry;
  let t: number;
  if (shape.kind === "linear") {
    const dx = shape.x1 - shape.x0;
    const dy = shape.y1 - shape.y0;
    const length = dx * dx + dy * dy;
    t = length ? ((x - shape.x0) * dx + (y - shape.y0) * dy) / length : 0;
  } else {
    // Only circles around one centre are made here; the outer circle's centre stands for both otherwise.
    const span = shape.r1 - shape.r0;
    t = span ? (Math.hypot(x - shape.x1, y - shape.y1) - shape.r0) / span : 1;
  }
  const clamp = (value: number) => Math.min(1, Math.max(0, value));
  const sorted = stops.map((stop) => ({ ...stop, offset: clamp(stop.offset), alpha: clamp(stop.alpha) })).sort((a, b) => a.offset - b.offset);
  t = clamp(t);
  const after = sorted.findIndex((stop) => stop.offset >= t);
  if (after <= 0) return { color: sorted[Math.max(0, after)].color, alpha: sorted[Math.max(0, after)].alpha };
  const [from, to] = [sorted[after - 1], sorted[after]];
  const share = to.offset > from.offset ? (t - from.offset) / (to.offset - from.offset) : 1;
  // Stops are either one colour fading in opacity or opaque colours, so straight and premultiplied mixing agree.
  return { color: mix(from.color, to.color, share), alpha: from.alpha + (to.alpha - from.alpha) * share };
}

/**
 * The colour the background ops paint at a point: the ground of the photo op, then each gradient over it. A
 * photo's own pixels are not known here and are left out.
 */
export function colorAt(ops: ReadonlyArray<DrawOp>, x: number, y: number): string {
  let color = "#000000";
  for (const op of ops) {
    if (op.kind === "photo") color = op.ground;
    else if (op.kind === "gradient") {
      const paint = gradientAt(op, x, y);
      if (paint && paint.alpha > 0) color = mix(color, paint.color, paint.alpha);
    }
  }
  return color;
}

/** Colours at a grid of points over a box, its edges included, for judging text on it. */
function sampled(ops: ReadonlyArray<DrawOp>, box: Box): string[] {
  const colors: string[] = [];
  for (let row = 0; row <= 2; row += 1) {
    for (let column = 0; column <= 6; column += 1) colors.push(colorAt(ops, box.x + (box.w * column) / 6, box.y + (box.h * row) / 2));
  }
  return colors;
}

/**
 * A generated background for the closing slide. `cover` is the picture the "blur" style shows, the audiobook or
 * else the book; without one that style draws the glow. Same spec, frame and cover, same ops.
 */
export function generatedBackground(spec: BackgroundSpec, frame: BackgroundFrame, cover: Picture | null): GeneratedBackground {
  const palette = cleanPalette(spec.palette);
  const sorted = byLightness(palette);
  const dark = sorted[0];
  const lighter = sorted.slice(1);
  const ground = (color: string): DrawOp => ({ kind: "photo", photo: null, ground: color });
  const scrim = scrimOf(dark);
  const gradientBackground = (ops: DrawOp[]): GeneratedBackground => ({ ops, under: (box) => sampled(ops, box), scrim });

  if (spec.style === "blur" && cover) {
    const photo = { ...picturePhoto(cover), blur: BLURRED_COVER.blur, darken: BLURRED_COVER.darken, zoom: BLURRED_COVER.zoom };
    // The blurred cover's pixels are not known here. Its colours are the palette's, and white stands for any
    // colour the palette missed; each is darkened as it is drawn. The ground, shown while the cover loads, is
    // darkened the same way, so the text reads on it too.
    const darkened = [...palette, WHITE].map((color) => mix(color, "#000000", BLURRED_COVER.darken));
    return { ops: [{ kind: "photo", photo, ground: mix(dark, "#000000", BLURRED_COVER.darken) }], under: () => darkened, scrim };
  }
  if (spec.style === "solid") return gradientBackground([ground(dark)]);
  if (spec.style === "linear") {
    const colors = linearColors(sorted);
    const ordered = Math.floor(pick(spec.variant, ANGLES.length * 2) / ANGLES.length) === 1 ? [...colors].reverse() : colors;
    return gradientBackground([ground(dark), linear(frame, ordered, ANGLES[pick(spec.variant, ANGLES.length)])]);
  }
  if (spec.style === "mist") {
    const base = isLight(dark) ? dark : mix(dark, "#000000", 0.35);
    return gradientBackground([ground(base), ...mist(frame, lighter.length ? lighter : [mix(dark, WHITE, 0.22)], spec.variant)]);
  }
  // The glow, also for "blur" without a cover. A light palette glows from its lightest colour; a dark one from a
  // middle colour, the variant stepping through the lighter ones.
  const centre = isLight(dark)
    ? sorted[sorted.length - 1]
    : lighter.length
      ? lighter[(Math.floor((lighter.length - 1) / 2) + pick(spec.variant, lighter.length)) % lighter.length]
      : mix(dark, WHITE, 0.16);
  // Once the variant has stepped through the lighter colours, the glow reaches less far, then further.
  const reach = [0.95, 0.8, 1.1][Math.floor(pick(spec.variant, 1000) / Math.max(1, lighter.length)) % 3];
  return gradientBackground([ground(dark), glow(frame, isLight(dark) ? centre : toned(centre, dark), dark, reach)]);
}
