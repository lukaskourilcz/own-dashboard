import { fnv, handLine, INKS, mulberry32, NOTE, RECIPES, signed } from "./handwriting";
import { fanOf, instantAngle } from "./instants";
import type { Box, DrawOp, DrawShadow, GroupOp, HandOp, LeafOp, LogoSlot, MeasureFor, SlideWarning } from "./layout";
import type { DeckLogoBox } from "./logo";
import { instantNote, type BandPosition, type CoverLogoPlace, type Format, type InstantLook, type InstantPhoto, type InstantShape } from "./model";
import { balanceLines } from "./typeset";

/**
 * Where a cover's instant photos and its logo go, and how the band gives them room. Pure: it returns numbers and
 * draw ops in slide pixels. It imports only types from the layout, which calls it, so there is no import cycle;
 * the logo's row geometry lives here for the same reason and layout.ts passes it on.
 */

/** Measured prints, in millimetres: the frame, the picture in it and the frame's side and top edges. */
export const INSTANT_FRAMES = {
  square: { width: 88.5, height: 107.5, side: 4.75, top: 5, pictureW: 79, pictureH: 79 },
  wide: { width: 108, height: 86, side: 4.5, top: 5, pictureW: 99, pictureH: 62 },
} as const;

export const INSTANT_PLACE = {
  /** The highest frame corner: the handle pill ends at 92. */
  top: 120,
  /** Under a top-row logo; 92 + 28 = 120, the same top as with no logo. */
  rowGap: 28,
  /** Between any frame corner and the band, the subtitle box or a logo above the title. */
  gap: 32,
  /** Under the frames when the cover has no title and no subtitle. */
  emptyBottom: 72,
  /** Where frames may stand from left to right. A 1:1 slide shows as 3:4 in the profile grid. */
  safeX: { "4:5": [72, 1008], "3:4": [72, 1008], "1:1": [136, 944] },
  /** The widest square frame per count at size l. */
  caps: { 1: 500, 2: 420, 3: 350 },
  sizes: { s: 0.72, m: 0.86, l: 1 },
  /** The narrowest frame before the logo gives way, the centre band moves, or the slide warns. */
  small: 240,
  /** Narrower than this, the frames are left out. */
  floor: 120,
} as const;

/** The swipe button grown by 16 px; no frame may touch it. */
export const arrowBox = (H: number) => ({ x0: 944, x1: 1060, y0: H / 2 - 58, y1: H / 2 + 58 });

/**
 * The owner's logo, in slide pixels. Top-row logos share the corner pills' row: the pills stand 40 px from the top
 * and are 52 px tall, so their centre line is at 66.
 */
export const LOGO = {
  /** The slide margin a logo keeps, the pills' own margin. */
  margin: 40,
  /** Between a pill and the logo. */
  gap: 16,
  /** The pills' centre line. */
  line: 66,
  /** The tallest logo that stays inside the pills' row, the pill height. */
  row: 52,
  /** Between a top-row logo and a band at the top. */
  bandGap: 30,
  /** Between a logo above the title and the band. */
  titleGap: 24,
  /** Below this share of its drawn width in file pixels, a logo may look soft, as for the closing slide's covers. */
  soft: 0.8,
} as const;

/** Where a band at the top of the cover starts: under the pills' row, as today. A logo above the title never goes higher. */
export const LOGO_TOP_BAND = 122;

/** A logo up to a pill's height sits on the pills' centre line; a taller one starts at the pills' top edge. */
export function topRowY(h: number): number {
  return h <= LOGO.row ? LOGO.line - h / 2 : LOGO.margin;
}

export type CoverStackInput = {
  height: number;
  format: Format;
  place: BandPosition;
  /** No title and no subtitle. */
  empty: boolean;
  /** The band's height plus the subtitle box's. */
  block: number;
  swipe: boolean;
  slideId: string;
  instants: InstantPhoto[];
  look: InstantLook;
  logo: (DeckLogoBox & { place: CoverLogoPlace }) | null;
};

/** Where the band starts, where the logo goes, the frames as group ops in drawing order and the warnings. */
export type CoverStack = { bandTop: number; logoSlot?: LogoSlot; ops: DrawOp[]; warnings: SlideWarning[] };

/** Where the band starts today, with no frames and no logo: under the pills, centred, or above the bottom margin. */
const BAND = { top: LOGO_TOP_BAND, share: 0.6, bottomMargin: 64 };
/** The width all fan offsets are measured in: the square frame's, in millimetres. */
const UNIT = INSTANT_FRAMES.square.width;
/** Steps of the lift rule, the arrow fit, the centre band and the logo giving way. */
const STEPS = { lift: 30, liftBy: 0.01, arrow: 20, band: 24, logo: 20 };
/** A hair of tolerance for halving searches that land a rounding error under a limit. */
const EPSILON = 1e-6;

/** The paper, its two shadows, the window's recess and edge line: the frame as drawn, from measured prints. */
const PAPER = {
  color: "#f1ede4",
  light: ["#f7f4ee", "#f1ede4", "#e6e0d4"] as const,
  radius: 0.006,
  soft: { color: "rgba(0, 0, 0, 0.42)", blur: 0.075, offsetY: 0.03 },
  contact: { color: "rgba(0, 0, 0, 0.38)", blur: 0.012, offsetY: 0.004 },
  placeholder: "#1a1a1a",
  recess: "rgba(0, 0, 0, 0.5)",
  edge: "rgba(0, 0, 0, 0.22)",
};

type Point = readonly [number, number];
/** One frame: its shape, its size, its centre and its turn in degrees, and its four corners. */
type Frame = { shape: InstantShape; w: number; h: number; cx: number; cy: number; angle: number; corners: Point[] };
type Bounds = { minX: number; maxX: number; minY: number; maxY: number; w: number; h: number };

/** The four corners of a box of w × h centred on (cx, cy) and turned by `angle` degrees clockwise. */
function turnedCorners(cx: number, cy: number, w: number, h: number, angle: number): Point[] {
  const cos = Math.cos((angle * Math.PI) / 180);
  const sin = Math.sin((angle * Math.PI) / 180);
  const at = (u: number, v: number): Point => [cx + u * cos - v * sin, cy + u * sin + v * cos];
  return [at(-w / 2, -h / 2), at(w / 2, -h / 2), at(w / 2, h / 2), at(-w / 2, h / 2)];
}

/** Whether two convex shapes overlap: no edge of either separates them. Shapes that only touch do not overlap. */
function overlaps(p: ReadonlyArray<Point>, q: ReadonlyArray<Point>): boolean {
  for (const shape of [p, q]) {
    for (let index = 0; index < shape.length; index += 1) {
      const [x0, y0] = shape[index];
      const [x1, y1] = shape[(index + 1) % shape.length];
      const ax = y0 - y1;
      const ay = x1 - x0;
      const a = p.map(([x, y]) => x * ax + y * ay);
      const b = q.map(([x, y]) => x * ax + y * ay);
      if (Math.max(...a) <= Math.min(...b) || Math.max(...b) <= Math.min(...a)) return false;
    }
  }
  return true;
}

function rectangle(x0: number, y0: number, x1: number, y1: number): Point[] {
  return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
}

function bounds(frames: ReadonlyArray<Frame>): Bounds {
  const xs = frames.flatMap((frame) => frame.corners.map((point) => point[0]));
  const ys = frames.flatMap((frame) => frame.corners.map((point) => point[1]));
  const box = { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
  return { ...box, w: box.maxX - box.minX, h: box.maxY - box.minY };
}

/**
 * Where a frame's note is written, in its own turned box: the middle 0.9 of the picture's width, and from 0.12 to
 * 0.82 of the strip under the picture. A frame lying over its neighbour must stay off this box.
 */
function noteArea(frame: Frame): Point[] {
  const size = INSTANT_FRAMES[frame.shape];
  const scale = frame.w / size.width;
  const strip = (size.height - size.top - size.pictureH) * scale;
  const half = 0.45 * size.pictureW * scale;
  const top = -frame.h / 2 + (size.top + size.pictureH) * scale;
  const cos = Math.cos((frame.angle * Math.PI) / 180);
  const sin = Math.sin((frame.angle * Math.PI) / 180);
  const at = (u: number, v: number): Point => [frame.cx + u * cos - v * sin, frame.cy + u * sin + v * cos];
  return [at(-half, top + 0.12 * strip), at(half, top + 0.12 * strip), at(half, top + 0.82 * strip), at(-half, top + 0.82 * strip)];
}

/**
 * The frames at one millimetre per slide pixel, in the fan for their count: each turned by its own tilt or the
 * fan's, placed left to right so each covers its share of the narrower neighbour, and raised or lowered by the fan.
 *
 * The lift rule: a tilt the owner set can swing an upper frame onto a lower frame's note. For each pair in drawing
 * order, the upper frame moves up a hundredth of a square frame's width at a time, at most 30 times, until it stays
 * off the lower frame's note. The default fan never needs it.
 */
function arrangeUnit(instants: ReadonlyArray<InstantPhoto>): Frame[] {
  const count = instants.length;
  const fan = fanOf(count);
  const shapes = instants.map((instant) => instant.shape ?? "square");
  const angles = instants.map((instant, index) => instantAngle(instant, index, count));
  const dy = instants.map((_, index) => fan.dy[index] ?? 0);
  const build = (): Frame[] => {
    const frames: Frame[] = [];
    shapes.forEach((shape, index) => {
      const { width: w, height: h } = INSTANT_FRAMES[shape];
      const turn = (angles[index] * Math.PI) / 180;
      const across = w * Math.abs(Math.cos(turn)) + h * Math.abs(Math.sin(turn));
      const before = frames[index - 1];
      const beforeAcross = before ? before.w * Math.abs(Math.cos((before.angle * Math.PI) / 180)) + before.h * Math.abs(Math.sin((before.angle * Math.PI) / 180)) : 0;
      const cx = before ? before.cx + beforeAcross / 2 - Math.min(before.w, w) * (fan.overlap[index] ?? 0) + across / 2 : across / 2;
      const cy = dy[index] * UNIT;
      frames.push({ shape, w, h, cx, cy, angle: angles[index], corners: turnedCorners(cx, cy, w, h, angles[index]) });
    });
    return frames;
  };
  let frames = build();
  const order = fan.z.filter((index) => index < count);
  for (let back = 0; back < order.length; back += 1) {
    for (let front = back + 1; front < order.length; front += 1) {
      const lower = order[back];
      const upper = order[front];
      for (let step = 0; step < STEPS.lift && overlaps(frames[upper].corners, noteArea(frames[lower])); step += 1) {
        dy[upper] -= STEPS.liftBy;
        frames = build();
      }
    }
  }
  return frames;
}

/** The frames scaled by `k` and moved by (dx, dy). */
function scaled(unit: ReadonlyArray<Frame>, k: number, dx: number, dy: number): Frame[] {
  return unit.map((frame) => ({
    ...frame,
    w: frame.w * k,
    h: frame.h * k,
    cx: frame.cx * k + dx,
    cy: frame.cy * k + dy,
    corners: frame.corners.map(([x, y]): Point => [x * k + dx, y * k + dy]),
  }));
}

type Placed = { k: number; frames: Frame[] };

/** The text of a note set to fit its frame's strip, or null for an empty note. */
type FittedNote = { size: number; lines: string[]; fits: boolean };

/**
 * A note at the largest size that fits its strip, never under the ink's floor: one line from 0.44 B down to 0.32 B,
 * else two balanced lines from 0.34 B down to 0.25 B (Czech ties kept, then only the ties), each at most 0.9 of the
 * picture width. A note that fits at no size keeps two lines at the smallest size; the strip clip cuts the rest.
 */
export function fitNote(text: string, measureAt: (size: number) => (text: string) => number, pictureW: number, strip: number, floor: number): FittedNote | null {
  if (!text) return null;
  const maxW = NOTE.width * pictureW;
  const oneMin = Math.max(floor, Math.round(NOTE.oneMin * strip));
  const oneMax = Math.max(oneMin, Math.round(NOTE.oneMax * strip));
  for (let size = oneMax; size >= oneMin; size -= 1) if (measureAt(size)(text) <= maxW) return { size, lines: [text], fits: true };
  const twoCap = Math.floor((NOTE.room * strip) / (2 * NOTE.lineBox));
  const twoMin = Math.max(floor, Math.round(NOTE.twoMin * strip));
  const twoMax = Math.min(Math.max(twoMin, Math.round(NOTE.twoMax * strip)), twoCap);
  for (const sense of [true, false]) {
    for (let size = twoMax; size >= twoMin; size -= 1) {
      const measure = measureAt(size);
      const lines = balanceLines(text, measure, maxW, sense);
      if (lines.length <= 2 && lines.every((line) => measure(line) <= maxW)) return { size, lines, fits: true };
    }
  }
  const lines = balanceLines(text, measureAt(twoMin), maxW, true);
  return { size: twoMin, lines: lines.length > 2 ? [lines[0], lines.slice(1).join(" ")] : lines, fits: false };
}

/** One frame as a group op: its paper with two shadows, a light falloff, the photo in its window and the note. */
function frameOp(frame: Frame, instant: InstantPhoto, look: InstantLook, measureFor: MeasureFor): { op: GroupOp; long: boolean } {
  const size = INSTANT_FRAMES[frame.shape];
  const k = frame.w / size.width;
  const W = frame.w;
  const H = frame.h;
  const shadow = (layer: { color: string; blur: number; offsetY: number }): DrawShadow => ({ color: layer.color, blur: layer.blur * W, offsetY: layer.offsetY * W });
  const ops: LeafOp[] = [
    { kind: "rect", x: 0, y: 0, w: W, h: H, color: PAPER.color, alpha: 1, radius: PAPER.radius * W, shadows: [shadow(PAPER.soft), shadow(PAPER.contact)] },
    {
      kind: "gradient",
      x: 0,
      y: 0,
      w: W,
      h: H,
      radius: PAPER.radius * W,
      geometry: { kind: "linear", x0: 0, y0: 0, x1: W, y1: H },
      stops: [{ offset: 0, color: PAPER.light[0], alpha: 1 }, { offset: 0.55, color: PAPER.light[1], alpha: 1 }, { offset: 1, color: PAPER.light[2], alpha: 1 }],
    },
    {
      kind: "photoBox",
      photo: instant.photo,
      x: size.side * k,
      y: size.top * k,
      w: size.pictureW * k,
      h: size.pictureH * k,
      placeholder: PAPER.placeholder,
      film: look.film,
      recess: { color: PAPER.recess, blur: Math.max(2, 0.01 * W), offsetY: Math.max(1, 0.003 * W) },
      edge: PAPER.edge,
    },
  ];
  const ink = INKS[look.ink];
  const recipe = RECIPES[ink.recipe];
  const strip = (size.height - size.top - size.pictureH) * k;
  const stripTop = (size.top + size.pictureH) * k;
  const measureAt = (fontSize: number) => measureFor({ family: ink.family, weight: 400, size: fontSize });
  const note = fitNote(instantNote(instant.note), measureAt, size.pictureW * k, strip, ink.floor);
  if (note) {
    const clip: Box = { x: 0, y: stripTop, w: W, h: H - stripTop };
    const middle = stripTop + NOTE.middle * strip;
    const lineBox = NOTE.lineBox * note.size;
    const x = W / 2 + signed(mulberry32(fnv(`${instant.id}|note`))) * NOTE.jitterX * W;
    const measure = measureAt(note.size);
    note.lines.forEach((line, index) => {
      const baseline = middle - (note.lines.length * lineBox) / 2 + index * lineBox + lineBox / 2 + 0.3 * note.size;
      const drawn = handLine(instant.id, index, line, note.size, recipe, measure);
      const op: HandOp = { kind: "hand", x, baseline, family: ink.family, color: ink.color, recipe: ink.recipe, size: note.size, ...drawn, clip };
      ops.push(op);
    });
  }
  return { op: { kind: "group", id: `instant:${instant.id}`, x: frame.cx, y: frame.cy, angle: frame.angle, w: W, h: H, ops }, long: Boolean(note && !note.fits) };
}

/**
 * Decides where the band, the frames and the logo go. The title and the subtitle never shrink for them. When room
 * runs out the logo gives way first, as far as it helps the frames; then the frames shrink below 240 px and the
 * slide warns; under 120 px they are left out. The logo is left out only when it has no room of its own.
 */
export function coverStack(input: CoverStackInput, measureFor: MeasureFor): CoverStack {
  const { height: H, place, block, logo } = input;
  const warnings: SlideWarning[] = [];
  const lowest = Math.min(BAND.share * H, H - BAND.bottomMargin - block);
  const aboveTitle = logo?.place === "above-title";

  // The logo's own room: an above-title logo between a top band's start and the lowest band, a top-row logo above
  // the lowest band. Less than its smallest size leaves it out.
  let full = 0;
  if (logo) {
    const room = aboveTitle ? lowest - LOGO_TOP_BAND - LOGO.titleGap : lowest - LOGO.bandGap - LOGO.margin;
    full = Math.min(logo.h, Math.floor(room));
    if (full < logo.minH) {
      full = 0;
      warnings.push({ kind: "logo-no-room" });
    }
  }
  const above = (h: number) => (aboveTitle && h ? h + LOGO.titleGap : 0);
  const framesTop = (h: number) => (logo && !aboveTitle && h ? Math.max(INSTANT_PLACE.top, topRowY(h) + h + INSTANT_PLACE.rowGap) : INSTANT_PLACE.top);
  const slotAt = (y: number, h: number): LogoSlot | undefined => (logo ? (h ? { y, h } : { y, h: 0 }) : undefined);

  /** The cover as it is without frames: the logo rules alone. */
  const withoutFrames = (h: number): CoverStack => {
    if (input.empty) {
      // No band: an above-title logo stands where the band would start.
      const start = place === "top" ? BAND.top : place === "center" ? H / 2 : Math.min(BAND.share * H, H - BAND.bottomMargin);
      const y = aboveTitle ? Math.max(LOGO_TOP_BAND, start - LOGO.titleGap - h) : topRowY(h);
      return { bandTop: start, logoSlot: slotAt(y, h), ops: [], warnings };
    }
    const gap = above(h);
    let bandTop = place === "top" ? BAND.top + gap : place === "center" ? (H - block + gap) / 2 : lowest;
    if (logo && !aboveTitle && h) bandTop = Math.max(bandTop, topRowY(h) + h + LOGO.bandGap);
    if (gap) bandTop = Math.max(bandTop, LOGO_TOP_BAND + gap);
    return { bandTop, logoSlot: slotAt(gap ? bandTop - gap : topRowY(h), h), ops: [], warnings };
  };

  const instants = input.instants.slice(0, 3);
  if (!instants.length) return withoutFrames(full);

  const unit = arrangeUnit(instants);
  const box = bounds(unit);
  const count = instants.length as 1 | 2 | 3;
  const capK = (INSTANT_PLACE.caps[count] * INSTANT_PLACE.sizes[input.look.size]) / UNIT;
  const [left, right] = INSTANT_PLACE.safeX[input.format];
  const narrowest = Math.min(...unit.map((frame) => INSTANT_FRAMES[frame.shape].width));
  const narrow = (k: number) => k * narrowest;
  const fitK = (top: number, bottom: number) => Math.max(0, Math.min(capK, (right - left) / box.w, (bottom - top) / box.h));
  const arrow = arrowBox(H);
  const arrowShape = rectangle(arrow.x0, arrow.y0, arrow.x1, arrow.y1);

  /**
   * The group at scale k in the rows from `top` to `bottom`: centred across, and `bias` of the room left above it
   * (0 at the top, 1 at the bottom). With the swipe button on, a group that would touch it is made smaller, keeping
   * the largest scale that stays clear.
   */
  const placeGroup = (k: number, top: number, bottom: number, bias: number): Placed => {
    const at = (scale: number) => {
      const y = top + (bottom - top - box.h * scale) * bias;
      const x = (left + right) / 2 - (box.w * scale) / 2;
      return scaled(unit, scale, x - box.minX * scale, y - box.minY * scale);
    };
    const touches = (frames: Frame[]) => input.swipe && frames.some((frame) => overlaps(frame.corners, arrowShape));
    let frames = at(k);
    if (!touches(frames)) return { k, frames };
    let low = 0;
    let high = k;
    for (let step = 0; step < STEPS.arrow; step += 1) {
      const middle = (low + high) / 2;
      if (touches(at(middle))) high = middle;
      else low = middle;
    }
    frames = at(low);
    return { k: low, frames };
  };

  /** The band, the frames and the logo's place for a logo of height h. */
  const stackFor = (h: number): Placed & { bandTop: number; logoY: number } => {
    const top = framesTop(h);
    const gap = above(h);
    if (input.empty) {
      // No band: the frames sit in the middle of the slide, an above-title logo 32 px under them.
      const bottom = H - INSTANT_PLACE.emptyBottom - (aboveTitle && h ? h + INSTANT_PLACE.gap : 0);
      const placed = placeGroup(fitK(top, bottom), top, bottom, 0.5);
      return { ...placed, bandTop: H, logoY: aboveTitle ? bounds(placed.frames).maxY + INSTANT_PLACE.gap : topRowY(h) };
    }
    if (place === "bottom") {
      const bottom = lowest - gap - INSTANT_PLACE.gap;
      const placed = placeGroup(fitK(top, bottom), top, bottom, 0.7);
      return { ...placed, bandTop: lowest, logoY: gap ? lowest - gap : topRowY(h) };
    }
    if (place === "top") {
      // The photos go above the title, so the band moves under them. They get the size they would get with the
      // band at the bottom and stand from the top down.
      const k = fitK(top, lowest - gap - INSTANT_PLACE.gap);
      const placed = placeGroup(k, top, top + box.h * k, 0);
      const bandTop = bounds(placed.frames).maxY + INSTANT_PLACE.gap + gap;
      return { ...placed, bandTop, logoY: gap ? bandTop - gap : topRowY(h) };
    }
    // The centre: the frames take the room above the band, and the band moves down only as far as it must.
    let bandTop = (H - block + gap) / 2;
    const widthAt = (at: number) => narrow(fitK(top, at - gap - INSTANT_PLACE.gap));
    if (widthAt(bandTop) < INSTANT_PLACE.small) {
      if (widthAt(lowest) < INSTANT_PLACE.small) bandTop = lowest;
      else {
        let low = bandTop;
        let high = lowest;
        for (let step = 0; step < STEPS.band; step += 1) {
          const middle = (low + high) / 2;
          if (widthAt(middle) >= INSTANT_PLACE.small) high = middle;
          else low = middle;
        }
        bandTop = high;
      }
    }
    let k = fitK(top, bandTop - gap - INSTANT_PLACE.gap);
    // Frames, logo and title then sit together in the middle of the room under the pills.
    const stackTop = Math.max(top, (top + (H - BAND.bottomMargin) - (box.h * k + INSTANT_PLACE.gap + gap + block)) / 2);
    bandTop = Math.min(lowest, Math.max(bandTop, stackTop + box.h * k + INSTANT_PLACE.gap + gap));
    // A band held at the lowest place leaves less room, and the frames then shrink to stay under the pills.
    k = Math.min(k, fitK(top, bandTop - gap - INSTANT_PLACE.gap));
    const bottom = bandTop - gap - INSTANT_PLACE.gap;
    const placed = placeGroup(k, bottom - box.h * k, bottom, 1);
    return { ...placed, bandTop, logoY: gap ? bandTop - gap : topRowY(h) };
  };

  let h = full;
  let stack = stackFor(h);
  // The logo gives way first, but only a logo that takes room from the frames: one above the title, or a top-row
  // logo taller than the pills' row. A top-row logo never goes under the row's height, where it stops taking room.
  const takesRoom = Boolean(logo) && h > 0 && (aboveTitle || topRowY(h) + h + INSTANT_PLACE.rowGap > INSTANT_PLACE.top);
  if (logo && takesRoom && narrow(stack.k) < INSTANT_PLACE.small - EPSILON) {
    const least = aboveTitle ? logo.minH : Math.max(logo.minH, LOGO.row);
    if (least < h) {
      let given = least;
      if (narrow(stackFor(least).k) >= INSTANT_PLACE.small - EPSILON) {
        let low = least;
        let high = h;
        for (let step = 0; step < STEPS.logo; step += 1) {
          const middle = (low + high) / 2;
          if (narrow(stackFor(middle).k) >= INSTANT_PLACE.small - EPSILON) low = middle;
          else high = middle;
        }
        given = Math.floor(low);
      }
      if (given < h) {
        h = given;
        stack = stackFor(h);
        warnings.push({ kind: "logo-shrunk", width: Math.max(1, Math.round(h * logo.ratio)) });
      }
    }
  }

  const width = narrow(stack.k);
  if (width < INSTANT_PLACE.floor) {
    // No room for the frames: the cover is laid out without them and the logo gets its full size back.
    const kept = warnings.filter((warning) => warning.kind !== "logo-shrunk");
    warnings.length = 0;
    warnings.push(...kept, { kind: "instant-no-room" });
    return withoutFrames(full);
  }
  if (width < INSTANT_PLACE.small - EPSILON) warnings.push({ kind: "instant-small", width: Math.round(width) });

  // The frames as groups, back to front.
  const ops: DrawOp[] = [];
  const order = fanOf(count).z.filter((index) => index < count);
  const long: number[] = [];
  for (const index of order) {
    const drawn = frameOp(stack.frames[index], instants[index], input.look, measureFor);
    ops.push(drawn.op);
    if (drawn.long) long.push(index + 1);
  }
  for (const photo of long.sort((a, b) => a - b)) warnings.push({ kind: "note-long", photo });
  return { bandTop: stack.bandTop, logoSlot: slotAt(stack.logoY, h), ops, warnings };
}

/** The id of the instant photo whose frame is drawn on top at a point of the slide, or null. */
export function instantAt(ops: ReadonlyArray<DrawOp>, x: number, y: number): string | null {
  for (let index = ops.length - 1; index >= 0; index -= 1) {
    const op = ops[index];
    if (op.kind !== "group" || !op.id.startsWith("instant:")) continue;
    const turn = (op.angle * Math.PI) / 180;
    const dx = x - op.x;
    const dy = y - op.y;
    const u = dx * Math.cos(turn) + dy * Math.sin(turn) + op.w / 2;
    const v = -dx * Math.sin(turn) + dy * Math.cos(turn) + op.h / 2;
    if (u >= 0 && u <= op.w && v >= 0 && v <= op.h) return op.id.slice("instant:".length);
  }
  return null;
}
