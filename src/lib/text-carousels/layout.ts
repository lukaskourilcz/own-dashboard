import { averageColor, bestText, isLight, mix, NEAR_BLACK, readableOn, WHITE } from "./color";
import { defaultPalette, generatedBackground, type Box, type GeneratedBackground } from "./closing-background";
import { BODY_WEIGHTS, cssFamily, HEAVY_WEIGHTS, TITLE_WEIGHTS, type BodyFont, type FontFamily, type HandFont } from "./fonts";
import { plainText, type InlineStyle } from "./inline";
import { coverStack, LOGO, LOGO_TOP_BAND, topRowY } from "./instant-layout";
import { instantLookOf } from "./instants";
import { deckLogoBox, showsLogo, slideLogoInk, type DeckLogoBox } from "./logo";
import {
  BODY_SIZE_MIN,
  coverStyle,
  DEFAULT_TEXT_STYLE,
  INVISIBLE_CHARACTERS,
  SLIDE_HEIGHT,
  SLIDE_WIDTH,
  slideHeight,
  slidePhoto,
  textStyle,
  type Accent,
  type ClosingCover,
  type ClosingPart,
  type ClosingSlide,
  type CoverLogoPlace,
  type CoverSlide,
  type Deck,
  type Format,
  type Logo,
  type LogoInk,
  type Photo,
  type Picture,
  type Slide,
  type TextSlide,
  type TextStyle,
} from "./model";
import { bodyParagraphs } from "./normalize";
import { balanceLines, typeset, type Measure, type StyleMeasure, type Typeset } from "./typeset";

/**
 * Pure slide geometry: every slide becomes a list of drawing operations in slide pixels (1080 wide, 1350, 1440 or
 * 1080 tall). The browser draws them on a canvas for the editor and for the exported picture, so both always match.
 * Text is measured with the same fonts the canvas draws with, passed in as `measureFor`.
 */

/** A box in slide pixels. The one type for every box, declared beside the closing slide's background. */
export type { Box } from "./closing-background";
/** The logo's distances, where a top band starts and the logo's row; they live with the cover stack, which needs them too. */
export { LOGO, LOGO_TOP_BAND, topRowY };

export type FontSpec = { family: FontFamily; weight: number; size: number; italic?: boolean };
export type MeasureFor = (font: FontSpec) => Measure;

export function fontCss(font: FontSpec): string {
  return `${font.italic ? "italic " : ""}${font.weight} ${font.size}px "${cssFamily(font.family)}", sans-serif`;
}

/** Cap height of the faces, about 0.7 em; a line is centred on its capitals. */
const CAP_HEIGHT = 0.7;
const GROUND_COLOR = "#24222f";

export const BODY = { paragraphGap: 0.62 };
export const QUOTE = { lineHeight: 1.1, max: 64, min: 40, maxLines: 4, gap: 56 };
export const TEXT_BAND = { marginY: 96, padX: 72, padY: 64 };
export const TEXT_WIDTH = SLIDE_WIDTH - 2 * TEXT_BAND.padX;

/** The tallest text a band can hold on a slide of this height. */
export function contentMax(height: number): number {
  return height - 2 * TEXT_BAND.marginY - 2 * TEXT_BAND.padY;
}
export const CONTENT_MAX = contentMax(SLIDE_HEIGHT);

/**
 * How tall the text of one slide may be when a story is split automatically: the band then covers about 60 % of
 * the slide and the photo shows above and below it. A slide edited by hand may still hold up to `contentMax`.
 */
export function splitHeight(height: number): number {
  return Math.round(height * 0.504);
}
export const SPLIT_HEIGHT = splitHeight(SLIDE_HEIGHT);

/** A title stays on one line down to `oneLineMin` before it may take a second line. */
const TITLE = { lineHeight: 0.98, max: 240, min: 96, oneLineMin: 120, step: 4, maxLines: 2, padX: 64, padY: 44 };
const SUBTITLE = { max: 50, min: 28, padX: 34, padY: 24, maxWidth: SLIDE_WIDTH * 0.82 };
/** Slide number and handle: small pills in the top corners. */
/** `alpha`: what a pill keeps when its slide's band is too faint to carry text. */
const CORNER = { size: 28, margin: 40, padX: 18, height: 52, alpha: 0.82 };
/** The swipe cue: a round button with an arrow on the right edge of the cover. */
const SWIPE = { size: 84, margin: 36 };
/** Below this band opacity the text gets a soft shadow so it stays readable on the photo. */
const SHADOW_BELOW = 0.35;

/** Shadow layers behind the cover title, from the front layer to the back one. */
export const ACCENT_LAYERS: Record<Accent, readonly [string, string, string]> = {
  amber: ["#f2c48d", "#c98b4e", "#6b4325"],
  red: ["#ff9f8f", "#d9453b", "#6e1d1a"],
  teal: ["#a6e8dc", "#2fa597", "#114c46"],
  violet: ["#d6bcff", "#8a5cf0", "#3b2370"],
};

export type TextAlign = "left" | "center" | "right";

/** A shadow in slide pixels. The canvas scales blur and offset itself, since shadows ignore the transform. */
export type DrawShadow = { color: string; blur: number; offsetY: number };
/**
 * One colour of a gradient: where it sits from 0 to 1, a #rrggbb colour and its opacity from 0 to 1. The canvas
 * skips a stop with any other colour form, such as #rgb or rgba(), and clamps offset and opacity to 0 to 1.
 */
export type GradientStop = { offset: number; color: string; alpha: number };
/** A linear gradient from one point to another, or a radial one between two circles, in slide pixels. */
export type GradientGeometry =
  | { kind: "linear"; x0: number; y0: number; x1: number; y1: number }
  | { kind: "radial"; x0: number; y0: number; r0: number; x1: number; y1: number; r1: number };

/**
 * One drawn piece of a handwritten note: a word for a pen, a letter for a marker. `x` and `y` are its centre and
 * baseline offset from the line's centre and baseline; `w` is its measured width; `angle` turns it in degrees.
 * `passes` are the marker's extra strokes, each offset from the first.
 */
export type HandUnit = { text: string; x: number; y: number; w: number; size: number; angle: number; alpha: number; passes: Array<{ dx: number; dy: number }> };
/** A pale spot in a ballpoint line, where the pen gave less ink. Line coordinates, as a unit's. */
export type HandPatch = { x: number; y: number; radius: number; alpha: number };
/** One line of a handwritten note. x and baseline are the line's centre and baseline; angle is its slope in degrees. */
export type HandOp = {
  kind: "hand";
  x: number;
  baseline: number;
  angle: number;
  family: HandFont;
  color: string;
  recipe: "pen" | "marker";
  size: number;
  width: number;
  units: HandUnit[];
  patches: HandPatch[];
  /** The frame's strip: a note never draws over its photo. */
  clip: Box;
};
/** A photo cover-fitted into a box, with its own focus, zoom, darken, blur and gray, clipped to the box. */
export type PhotoBoxOp = { kind: "photoBox"; photo: Photo; x: number; y: number; w: number; h: number; placeholder: string; film: boolean; recess: DrawShadow | null; edge: string | null };

/** Ops that may stand inside a group. Spelled out, so the recursive type stays simple. */
export type LeafOp =
  /** `shadows`, each cast by the box's own fill, back to front, before the box is filled. */
  | { kind: "rect"; x: number; y: number; w: number; h: number; color: string; alpha: number; radius?: number; shadows?: DrawShadow[] }
  /** Rectangles filled together as one path: see-through ones that touch show no line where they meet. */
  | { kind: "shape"; rects: Array<{ x: number; y: number; w: number; h: number }>; color: string; alpha: number }
  | { kind: "text"; text: string; x: number; y: number; font: FontSpec; color: string; align: TextAlign; shadow?: boolean }
  | { kind: "arrow"; x: number; y: number; size: number; color: string }
  /** Hand-drawn quadratic bezier accent stroke with optional arrowhead (used in Editorial Collage mode). */
  | { kind: "curve"; x0: number; y0: number; cx: number; cy: number; x1: number; y1: number; color: string; width: number; arrowHead?: boolean }
  /**
   * A cover or a logo file, shown whole in its box. `placeholder` fills the box while the picture is not loaded or
   * failed; a download stops before it would draw one. A picture with `alpha` is drawn once with its shadow, which
   * then follows its shape; the layout gives it radius 0 and no edge, as a rounded box would not fit its shape.
   * `ink`, "#rrggbb" or "auto", draws the picture's shape in one flat colour and keeps its see-through parts clear.
   */
  | { kind: "image"; picture: Picture; x: number; y: number; w: number; h: number; radius: number; shadow: DrawShadow | null; edge: string | null; placeholder: string; ink?: string }
  /** A box filled with a gradient, for the closing slide's generated backgrounds. `radius` rounds the box. */
  | { kind: "gradient"; x: number; y: number; w: number; h: number; geometry: GradientGeometry; stops: GradientStop[]; radius?: number }
  | PhotoBoxOp
  | HandOp;

/**
 * Ops drawn in a box of w × h whose centre stands at (x, y), turned by angle degrees clockwise. Children use the
 * box's own coordinates, origin top left. An instant photo's frame is one group, with the id `instant:<photo id>`.
 */
export type GroupOp = { kind: "group"; id: string; x: number; y: number; angle: number; w: number; h: number; ops: LeafOp[] };

export type DrawOp =
  /**
   * The slide's ground colour, then the photo over it. The closing slide's blurred cover background is this op
   * too: `picturePhoto(cover)` with `blur` and `darken` set, so it loads and draws like any photo.
   */
  | { kind: "photo"; photo: Photo | null; ground: string }
  /** Fine noise over the whole slide at a low opacity, the same for the same seed, so gradients do not band in a JPG. */
  | { kind: "grain"; seed: number; alpha: number }
  | GroupOp
  | LeafOp;

export type SlideWarning =
  | { kind: "empty" }
  | { kind: "shrunk"; size: number }
  | { kind: "overflow" }
  | { kind: "too-wide"; words: string[] }
  /** A closing slide with neither cover. */
  | { kind: "covers-missing" }
  /** A closing slide with one cover: the other one is missing. */
  | { kind: "cover-missing"; cover: ClosingCover }
  /** A text of the closing slide takes more than two lines, or its logos more than three rows. */
  | { kind: "too-long"; part: ClosingPart | "logos" }
  /** A cover drawn taller than 0.8 of its own pixels may look blurry; `height` is the height to upload it at. */
  | { kind: "soft"; cover: ClosingCover; height: number }
  /** The narrowest instant photo frame shown is under 240 px wide; `width` is its width, rounded. */
  | { kind: "instant-small"; width: number }
  /** The cover has no room for its instant photos, so they are left out. */
  | { kind: "instant-no-room" }
  /** A note does not fit its frame at the smallest size; `photo` is the frame's place in the list, from 1. */
  | { kind: "note-long"; photo: number }
  /** The logo gave way to the instant photos; `width` is the width it is drawn at. */
  | { kind: "logo-shrunk"; width: number }
  /** The logo is drawn smaller than its set size to fit beside the pills, above a scrim or above the title; `width` is the width it is drawn at. */
  | { kind: "logo-fitted"; width: number }
  /** The logo does not fit on the slide, so it is left out. */
  | { kind: "logo-no-room" }
  /** The logo is drawn wider than 0.8 of its file's width; `drawn` and `file` are both widths in pixels. */
  | { kind: "logo-soft"; drawn: number; file: number }
  /** On a 1:1 cover the logo reaches into what the profile grid cuts off. */
  | { kind: "logo-grid" }
  /** The flat logo colour has under 3:1 contrast with what lies under it, measured on the drawn pixels. */
  | { kind: "logo-contrast"; ink: "white" | "black"; ratio: number };

/**
 * Where a missing cover goes on a closing slide with no cover. The editor draws these boxes over the preview; they
 * are never draw ops, so they never reach a download. `light` says the background under the box is light, so the
 * box is drawn dark.
 */
export type ClosingSlot = { part: ClosingCover; x: number; y: number; w: number; h: number; radius: number; light: boolean };

/** The height a cover or closing layout leaves for the logo, and where it starts. `h` 0 means there is no room. */
export type LogoSlot = { y: number; h: number };
/** Where the logo is drawn: `at` is its image op's index in `ops`, `mode` the slide's logo colour. */
export type SlideLogo = { at: number; x: number; y: number; w: number; h: number; mode: LogoInk };
/** How far a closing slide's cover can move left (`min`, below 0) and right (`max`) before it reaches a side margin. */
export type ShiftRange = { min: number; max: number };

export type SlideLayout = {
  width: number;
  height: number;
  ops: DrawOp[];
  warnings: SlideWarning[];
  slots?: ClosingSlot[];
  /** The shift range of each cover a closing slide shows, for the editor's sliders. */
  shifts?: Partial<Record<ClosingCover, ShiftRange>>;
  logoSlot?: LogoSlot;
  logo?: SlideLogo;
};
/** Where a slide sits in its carousel, for the slide number. */
export type SlidePosition = { index: number; total: number };

/** Remembers widths per font and text, so splitting a long story measures each word once per size. */
export function memoMeasureFor(measureFor: MeasureFor): MeasureFor {
  const fonts = new Map<string, Measure>();
  return (font) => {
    const key = `${font.family}/${font.weight}/${font.size}/${font.italic ? "i" : "n"}`;
    let measure = fonts.get(key);
    if (!measure) {
      const raw = measureFor(font);
      const widths = new Map<string, number>();
      measure = (text) => {
        let width = widths.get(text);
        if (width === undefined) {
          width = raw(text);
          widths.set(text, width);
        }
        return width;
      };
      fonts.set(key, measure);
    }
    return measure;
  };
}

export function bodyFont(size: number, family: BodyFont = "figtree", style?: Pick<InlineStyle, "bold" | "italic">): FontSpec {
  const font: FontSpec = { family, weight: style?.bold ? BODY_WEIGHTS[family].bold : BODY_WEIGHTS[family].regular, size };
  return style?.italic ? { ...font, italic: true } : font;
}

/** Height of set body text: line boxes plus the gaps between paragraphs. */
export function bodyHeight(set: Typeset, size: number, lineHeight = DEFAULT_TEXT_STYLE.lineHeight): number {
  const paragraphs = set.paragraphs.filter((lines) => lines.length).length;
  return set.lines * size * lineHeight + Math.max(0, paragraphs - 1) * size * BODY.paragraphGap;
}

function styleMeasure(measureFor: MeasureFor, family: BodyFont, size: number): StyleMeasure {
  return (style) => measureFor(bodyFont(size, family, style));
}

export function setBody(body: string, size: number, measureFor: MeasureFor, style: TextStyle = DEFAULT_TEXT_STYLE): Typeset {
  return typeset(bodyParagraphs(body), measureFor(bodyFont(size, style.bodyFont)), TEXT_WIDTH, {
    align: style.align,
    uppercase: style.uppercase,
    measureStyle: styleMeasure(measureFor, style.bodyFont, size),
  });
}

function baseline(lineTop: number, lineBox: number, size: number): number {
  return lineTop + lineBox / 2 + (CAP_HEIGHT * size) / 2;
}

function upper(text: string): string {
  return text.toLocaleUpperCase("cs");
}

/** Colour of highlighted words: the slide's own, else the front layer of the title shadow. */
export function markColorOf(deck: Deck, style: TextStyle): string {
  return style.markColor ?? ACCENT_LAYERS[deck.accent][0];
}

type FittedLines = { lines: string[]; size: number; fits: boolean };

/**
 * The largest size from `max` down to `min` at which the text needs at most `maxLines` lines of `width`. `text` is
 * the text as typed: the Czech bonds read its capitals (Kč, km, a name), so capitals are put on only for measuring
 * and for the lines that come back.
 *
 * Lines break by sense (a preposition stays with its word). When that fits at no size, only the ties hold: one
 * preposition at a line end is better than a line too many. Text that still does not fit comes back broken by sense.
 */
function fitLines(text: string, uppercase: boolean, font: Omit<FontSpec, "size">, max: number, min: number, step: number, maxLines: number, width: number, measureFor: MeasureFor): FittedLines {
  const shown = (value: string) => (uppercase ? upper(value) : value);
  const fit = (sense: boolean): FittedLines => {
    let last: FittedLines = { lines: [], size: min, fits: false };
    for (let size = max; size >= min; size -= step) {
      const measure = measureFor({ ...font, size });
      const lines = balanceLines(text, (value) => measure(shown(value)), width, sense).map(shown);
      const fits = lines.length <= maxLines && lines.every((line) => measure(line) <= width);
      last = { lines, size, fits };
      if (fits) return last;
    }
    return last;
  };
  const bySense = fit(true);
  // One line holds every word either way, so there is nothing to give up.
  if (bySense.fits || maxLines === 1) return bySense;
  const byTies = fit(false);
  return byTies.fits ? byTies : bySense;
}

function textLines(lines: string[], top: number, size: number, lineHeight: number, font: FontSpec, x: number, align: TextAlign, color: string, shadow = false): DrawOp[] {
  const box = size * lineHeight;
  return lines.map((text, index) => ({ kind: "text", text, x, y: baseline(top + index * box, box, size), font, color, align, ...(shadow ? { shadow } : {}) }));
}

/** A corner pill's box and its text. */
export type CornerPill = Box & { text: string };
/** Where the handle pill, the slide number pill and the cover's swipe button stand; null where a slide has none. */
export type CornerBoxes = { handle: CornerPill | null; number: CornerPill | null; swipe: Box | null };

function cornerFont(deck: Deck): FontSpec {
  const family = deck.style.bodyFont;
  return { family, weight: BODY_WEIGHTS[family].bold, size: CORNER.size };
}

/**
 * The boxes of the handle pill in the top left corner, the slide number pill in the top right one and the swipe
 * button on the right edge of the cover, in slide pixels. Nothing else may stand on them.
 */
export function cornerBoxes(deck: Deck, slide: Slide, measureFor: MeasureFor, position?: SlidePosition): CornerBoxes {
  const measure = measureFor(cornerFont(deck));
  const pill = (text: string, side: "left" | "right"): CornerPill => {
    const w = measure(text) + 2 * CORNER.padX;
    return { text, x: side === "left" ? CORNER.margin : SLIDE_WIDTH - CORNER.margin - w, y: CORNER.margin, w, h: CORNER.height };
  };
  const handle = deck.style.handle.trim();
  return {
    handle: handle ? pill(handle, "left") : null,
    number: deck.style.numbering && position && slide.kind === "text" ? pill(`${position.index + 1}/${position.total}`, "right") : null,
    swipe: deck.style.swipe && slide.kind === "cover" ? { x: SLIDE_WIDTH - SWIPE.margin - SWIPE.size, y: (slideHeight(deck) - SWIPE.size) / 2, w: SWIPE.size, h: SWIPE.size } : null,
  };
}

/**
 * The handle pill, the slide number pill and the swipe arrow of the cover, drawn in their boxes. They take the band
 * colour, the band opacity and the text colour of their slide, so a slide shows one dark and not two. Under a band
 * too faint to carry text they keep an opacity of their own.
 */
function cornerOps(deck: Deck, slide: Slide, measureFor: MeasureFor, position?: SlidePosition): DrawOp[] {
  const ops: DrawOp[] = [];
  const look = slide.kind === "cover" ? coverStyle(deck, slide) : textStyle(deck, slide);
  const alpha = look.bandOpacity < SHADOW_BELOW ? CORNER.alpha : look.bandOpacity;
  const font = cornerFont(deck);
  const boxes = cornerBoxes(deck, slide, measureFor, position);
  for (const pill of [boxes.handle, boxes.number]) {
    if (!pill) continue;
    ops.push({ kind: "rect", x: pill.x, y: pill.y, w: pill.w, h: pill.h, color: look.bandColor, alpha, radius: CORNER.height / 2 });
    ops.push({ kind: "text", text: pill.text, x: pill.x + pill.w / 2, y: baseline(pill.y, pill.h, CORNER.size), font, color: look.textColor, align: "center" });
  }
  if (boxes.swipe) {
    const { x, y, w, h } = boxes.swipe;
    ops.push({ kind: "rect", x, y, w, h, color: look.bandColor, alpha, radius: SWIPE.size / 2 });
    ops.push({ kind: "arrow", x: x + w / 2, y: y + h / 2, size: SWIPE.size * 0.42, color: look.textColor });
  }
  return ops;
}

/**
 * The cover: the photo, the title on its band, the subtitle in its box and, above the title, up to three instant
 * photos. `logo` is the logo's box when the cover shows it; the cover makes room for it and says where it goes in
 * `logoSlot`, and `layoutSlide` draws it. `coverStack` decides where the band, the frames and the logo go.
 */
export function layoutCover(slide: CoverSlide, deck: Deck, measureFor: MeasureFor, logo?: DeckLogoBox): SlideLayout {
  const height = slideHeight(deck);
  const look = coverStyle(deck, slide);
  const ops: DrawOp[] = [{ kind: "photo", photo: slidePhoto(deck, slide), ground: GROUND_COLOR }];
  const warnings: SlideWarning[] = [];
  const title = look.uppercase ? upper(slide.title.trim()) : slide.title.trim();
  const subtitle = upper(slide.subtitle.trim());
  const place = slide.band ?? "bottom";
  const stackOf = (empty: boolean, block: number) =>
    coverStack({
      height,
      format: deck.format,
      place,
      empty,
      block,
      swipe: deck.style.swipe,
      slideId: slide.id,
      instants: slide.instants ?? [],
      look: instantLookOf(slide),
      logo: logo ? { ...logo, place: logo.place as CoverLogoPlace } : null,
    }, measureFor);
  if (!title && !subtitle) {
    // No title and no subtitle: the instant photos alone, or an empty cover with the logo where the band would start.
    const stack = stackOf(true, 0);
    const slot = stack.logoSlot ? { logoSlot: stack.logoSlot } : {};
    if (!stack.ops.length) return { width: SLIDE_WIDTH, height, ops, warnings: [{ kind: "empty" }, ...stack.warnings], ...slot };
    return { width: SLIDE_WIDTH, height, ops: [...ops, ...stack.ops], warnings: stack.warnings, ...slot };
  }

  const titleFont = { family: look.titleFont, weight: TITLE_WEIGHTS[look.titleFont] };
  let fittedTitle: FittedLines | null = null;
  let bandHeight = 0;
  if (title) {
    // The shadow reaches three offsets to the right, so the title keeps that much room.
    const width = SLIDE_WIDTH - 2 * TITLE.padX - 0.09 * TITLE.max;
    // The lines are fitted on the title as typed, which the Czech bonds read.
    const typed = slide.title.trim();
    if (slide.titleSize) {
      fittedTitle = fitLines(typed, look.uppercase, titleFont, slide.titleSize, slide.titleSize, 1, 3, width, measureFor);
    } else {
      const oneLine = fitLines(typed, look.uppercase, titleFont, TITLE.max, TITLE.oneLineMin, TITLE.step, 1, width, measureFor);
      fittedTitle = oneLine.fits ? oneLine : fitLines(typed, look.uppercase, titleFont, TITLE.max, TITLE.min, TITLE.step, TITLE.maxLines, width, measureFor);
    }
    if (!fittedTitle.fits) warnings.push({ kind: "overflow" });
    bandHeight = fittedTitle.lines.length * fittedTitle.size * TITLE.lineHeight + 2 * TITLE.padY;
  }

  const subtitleFont = { family: deck.style.bodyFont, weight: BODY_WEIGHTS[deck.style.bodyFont].bold };
  let sub: { size: number; width: number } | null = null;
  if (subtitle) {
    for (let size = SUBTITLE.max; size >= SUBTITLE.min; size -= 2) {
      const width = measureFor({ ...subtitleFont, size })(subtitle);
      sub = { size, width };
      if (width + 2 * SUBTITLE.padX <= SUBTITLE.maxWidth) break;
    }
    if (sub && sub.width + 2 * SUBTITLE.padX > SLIDE_WIDTH) warnings.push({ kind: "overflow" });
  }
  const subHeight = sub ? sub.size + 2 * SUBTITLE.padY : 0;
  const block = bandHeight + subHeight;
  // Without frames and a logo the band stands under the pills, in the middle or above the bottom margin.
  const stack = stackOf(false, block);
  warnings.push(...stack.warnings);
  const bandTop = stack.bandTop;

  // The band under the title and the box under the subtitle are one shape in one colour at one opacity, so the
  // two always match. At opacity 0 neither is drawn.
  const subWidth = sub ? Math.min(SLIDE_WIDTH, sub.width + 2 * SUBTITLE.padX) : 0;
  const subTop = bandTop + bandHeight;
  const rects: Extract<DrawOp, { kind: "shape" }>["rects"] = [];
  if (fittedTitle) rects.push({ x: 0, y: bandTop, w: SLIDE_WIDTH, h: bandHeight });
  if (sub) rects.push({ x: SLIDE_WIDTH - subWidth, y: subTop, w: subWidth, h: subHeight });
  if (look.bandOpacity > 0) ops.push({ kind: "shape", rects, color: look.bandColor, alpha: look.bandOpacity });

  if (fittedTitle) {
    const { lines, size } = fittedTitle;
    const font = { ...titleFont, size };
    const offset = Math.max(3, Math.round(size * 0.03));
    const [front, middle, back] = ACCENT_LAYERS[deck.accent];
    const top = bandTop + TITLE.padY;
    const centre = SLIDE_WIDTH / 2 - offset;
    ops.push(...textLines(lines, top + 3 * offset, size, TITLE.lineHeight, font, centre + 3 * offset, "center", back));
    ops.push(...textLines(lines, top + 2 * offset, size, TITLE.lineHeight, font, centre + 2 * offset, "center", middle));
    ops.push(...textLines(lines, top + offset, size, TITLE.lineHeight, font, centre + offset, "center", front));
    ops.push(...textLines(lines, top, size, TITLE.lineHeight, font, centre, "center", look.textColor));
  }
  if (sub) {
    // On a faint box the subtitle gets the soft shadow the text of a text slide gets on a faint band.
    const shadow = look.bandOpacity < SHADOW_BELOW;
    ops.push({ kind: "text", text: subtitle, x: SLIDE_WIDTH - subWidth / 2, y: baseline(subTop, subHeight, sub.size), font: { ...subtitleFont, size: sub.size }, color: look.textColor, align: "center", ...(shadow ? { shadow } : {}) });
  }
  // The frames go over the band and the title; they never overlap them.
  ops.push(...stack.ops);
  return { width: SLIDE_WIDTH, height, ops, warnings, ...(stack.logoSlot ? { logoSlot: stack.logoSlot } : {}) };
}

function fitQuote(slide: TextSlide, style: TextStyle, measureFor: MeasureFor): FittedLines | null {
  const text = plainText(slide.quote).trim();
  return text ? fitLines(text, true, { family: style.bodyFont, weight: HEAVY_WEIGHTS[style.bodyFont] }, QUOTE.max, QUOTE.min, 2, QUOTE.maxLines, TEXT_WIDTH, measureFor) : null;
}

function roomFor(quote: FittedLines | null, hasBody: boolean, height: number): { quoteHeight: number; room: number } {
  const quoteHeight = quote ? quote.lines.length * quote.size * QUOTE.lineHeight : 0;
  return { quoteHeight, room: contentMax(height) - quoteHeight - (hasBody && quote ? QUOTE.gap : 0) };
}

/** Height left for the body of a text slide once its pull quote is placed. */
export function bodyRoom(slide: TextSlide, deck: Deck, measureFor: MeasureFor): number {
  return roomFor(fitQuote(slide, textStyle(deck, slide), measureFor), true, slideHeight(deck)).room;
}

type PlacedRun = { x: number; width: number; style: InlineStyle; color: string };

/** Boxes behind highlighted runs (the marker look), one per stretch of highlighted words on a line. */
function markBoxes(runs: PlacedRun[], left: number, y: number, size: number, color: string): DrawOp[] {
  const ops: DrawOp[] = [];
  const padX = size * 0.1;
  const top = y - size * 0.9;
  const height = size * 1.18;
  let open: { x: number; end: number } | null = null;
  const close = () => {
    if (open) ops.push({ kind: "rect", x: left + open.x - padX, y: top, w: open.end - open.x + 2 * padX, h: height, color, alpha: 1, radius: size * 0.16 });
    open = null;
  };
  for (const run of runs) {
    if (!run.style.mark) {
      close();
      continue;
    }
    if (open) open.end = run.x + run.width;
    else open = { x: run.x, end: run.x + run.width };
  }
  close();
  return ops;
}

/** Underline or strike-through lines under the runs that carry them, joined across the spaces between such runs. */
function decorations(runs: PlacedRun[], kind: "underline" | "strike", left: number, y: number, size: number): DrawOp[] {
  const ops: DrawOp[] = [];
  const thickness = Math.max(2, Math.round(size * 0.065));
  const top = kind === "underline" ? y + size * 0.12 : y - size * 0.32;
  let open: { x: number; end: number; color: string } | null = null;
  const close = () => {
    if (open) ops.push({ kind: "rect", x: left + open.x, y: top, w: open.end - open.x, h: thickness, color: open.color, alpha: 1 });
    open = null;
  };
  for (const run of runs) {
    if (!run.style[kind]) {
      close();
      continue;
    }
    if (open && open.color === run.color) open.end = run.x + run.width;
    else {
      close();
      open = { x: run.x, end: run.x + run.width, color: run.color };
    }
  }
  close();
  return ops;
}

export function layoutText(slide: TextSlide, deck: Deck, measureFor: MeasureFor): SlideLayout {
  const height = slideHeight(deck);
  const style = textStyle(deck, slide);
  const ops: DrawOp[] = [{ kind: "photo", photo: slidePhoto(deck, slide), ground: GROUND_COLOR }];
  const warnings: SlideWarning[] = [];
  const quote = fitQuote(slide, style, measureFor);
  if (quote && !quote.fits) warnings.push({ kind: "overflow" });
  const hasBody = bodyParagraphs(slide.body).length > 0;
  const { quoteHeight, room } = roomFor(quote, hasBody, height);

  let size = slide.size ?? deck.bodySize;
  let set = hasBody ? setBody(slide.body, size, measureFor, style) : null;
  if (set && slide.size === null) {
    if (bodyHeight(set, size, style.lineHeight) > room && size > BODY_SIZE_MIN) {
      // The largest size at which the text fits, found by halving: smaller text is never taller. When no size
      // fits, the smallest one is used and the slide warns that it overflows.
      let low = BODY_SIZE_MIN;
      let high = size - 1;
      size = BODY_SIZE_MIN;
      set = null;
      while (low <= high) {
        const middle = Math.ceil((low + high) / 2);
        const tried = setBody(slide.body, middle, measureFor, style);
        if (bodyHeight(tried, middle, style.lineHeight) <= room) {
          size = middle;
          set = tried;
          low = middle + 1;
        } else high = middle - 1;
      }
      set ??= setBody(slide.body, size, measureFor, style);
    }
    if (size < deck.bodySize) warnings.push({ kind: "shrunk", size });
  }
  const textHeight = set ? bodyHeight(set, size, style.lineHeight) : 0;
  if (set && textHeight > room) warnings.push({ kind: "overflow" });
  if (set?.tooWide.length) warnings.push({ kind: "too-wide", words: set.tooWide });
  if (!set && !quote) return { width: SLIDE_WIDTH, height, ops, warnings: [{ kind: "empty" }] };

  const content = textHeight + quoteHeight + (set && quote ? QUOTE.gap : 0);
  const bandHeight = Math.min(height, content + 2 * TEXT_BAND.padY);
  const bandTop = slide.band === "top" ? TEXT_BAND.marginY : slide.band === "bottom" ? height - TEXT_BAND.marginY - bandHeight : (height - bandHeight) / 2;
  const bandY = Math.max(0, bandTop);
  const mark = markColorOf(deck, style);

  if (deck.creativeMode === "photo-story") {
    // Airy full-bleed photo with a smooth cinematic gradient scrim under the floating text.
    const scrimTop = Math.max(0, bandY - 180);
    ops.push({
      kind: "gradient",
      x: 0,
      y: scrimTop,
      w: SLIDE_WIDTH,
      h: height - scrimTop,
      geometry: { kind: "linear", x0: 0, y0: scrimTop, x1: 0, y1: height },
      stops: [
        { offset: 0, color: "#000000", alpha: 0 },
        { offset: 0.45, color: "#000000", alpha: 0.52 },
        { offset: 1, color: "#000000", alpha: 0.82 },
      ],
    });
  } else if (deck.creativeMode === "editorial-collage") {
    // Inset warm paper card with soft drop shadow and a hand-drawn red editorial accent arrow.
    const cardInset = 40;
    ops.push({
      kind: "rect",
      x: cardInset,
      y: bandY,
      w: SLIDE_WIDTH - cardInset * 2,
      h: bandHeight,
      color: style.bandColor,
      alpha: style.bandOpacity,
      radius: 16,
      shadows: [{ color: "rgba(17,17,17,0.18)", blur: 32, offsetY: 12 }],
    });
    ops.push({
      kind: "rect",
      x: cardInset,
      y: bandY + 24,
      w: 6,
      h: Math.max(40, bandHeight - 48),
      color: mark,
      alpha: 0.9,
      radius: 3,
    });
    if (bandY > 120) {
      ops.push({
        kind: "curve",
        x0: 36,
        y0: Math.max(80, bandY - 150),
        cx: 68,
        cy: bandY - 38,
        x1: 148,
        y1: bandY - 14,
        color: mark,
        width: 4,
        arrowHead: true,
      });
    }
  } else {
    if (style.bandOpacity > 0) ops.push({ kind: "rect", x: 0, y: bandY, w: SLIDE_WIDTH, h: bandHeight, color: style.bandColor, alpha: style.bandOpacity });
    if (deck.creativeMode === "studio-bold" && style.bandOpacity > 0) {
      ops.push({ kind: "rect", x: TEXT_BAND.padX, y: bandY, w: 120, h: 6, color: mark, alpha: 1, radius: 3 });
    }
  }
  const shadow = deck.creativeMode === "photo-story" || style.bandOpacity < SHADOW_BELOW;
  const boxed = style.markStyle === "box";
  // On a box, highlighted words take the band colour, so they read dark on a light box and light on a dark one.
  const onBox = style.bandColor;

  let top = bandTop + TEXT_BAND.padY;
  if (set) {
    const box = size * style.lineHeight;
    for (const lines of set.paragraphs) {
      if (!lines.length) continue;
      for (const line of lines) {
        const y = baseline(top, box, size);
        const runs = line.words.flatMap((word) => word.runs).map((run) => ({ ...run, color: run.style.mark ? (boxed ? onBox : mark) : style.textColor }));
        if (boxed) ops.push(...markBoxes(runs, TEXT_BAND.padX, y, size, mark));
        for (const run of runs) {
          ops.push({ kind: "text", text: run.text, x: TEXT_BAND.padX + run.x, y, font: bodyFont(size, style.bodyFont, run.style), color: run.color, align: "left", ...(shadow && !(boxed && run.style.mark) ? { shadow } : {}) });
        }
        ops.push(...decorations(runs, "underline", TEXT_BAND.padX, y, size), ...decorations(runs, "strike", TEXT_BAND.padX, y, size));
        top += box;
      }
      top += size * BODY.paragraphGap;
    }
    top -= size * BODY.paragraphGap;
  }
  if (quote) {
    if (set) top += QUOTE.gap;
    const font = { family: style.bodyFont, weight: HEAVY_WEIGHTS[style.bodyFont], size: quote.size };
    ops.push(...textLines(quote.lines, top, quote.size, QUOTE.lineHeight, font, SLIDE_WIDTH / 2, "center", style.quoteColor === "mark" ? mark : style.textColor, shadow));
  }
  return { width: SLIDE_WIDTH, height, ops, warnings };
}

/**
 * The closing slide's geometry in slide pixels. Everything stays inside x 72 to 1008 and y `top` to `bottom`:
 * clear of the handle pill (40 + 52) and of the bottom edge. Text sizes are maxima; `one` is the smallest size a
 * heading or line keeps on one line before it may take two. `cap` is the tallest a cover may be drawn. A logo
 * plate is P tall: its logo file is 0.6 P tall and at most 4.5 P wide, a name is 0.4 P, with 0.35 P on each side.
 * `caption` is the line under the covers, about 0.8 the size of `footer`, the line under the logos. Each gap is the
 * room above its block; the first block under the covers takes the caption's gap.
 */
export const CLOSING = {
  left: 72,
  width: 936,
  pairMax: 864,
  audioScale: 0.8,
  place: 0.45,
  radius: 12,
  veilMin: 0.8,
  soft: 0.8,
  step: 4,
  headingLineHeight: 0.98,
  captionLineHeight: 1.2,
  plate: { inner: 0.6, text: 0.4, padX: 0.35, gap: 0.25, rowGap: 0.25, maxWide: 4.5 },
  formats: {
    "4:5": { top: 120, bottom: 1254, heading: { max: 88, one: 64, min: 48, gap: 48 }, coverGap: 48, cap: 640, caption: { max: 36, one: 28, min: 24, gap: 56 }, logos: { max: 84, min: 56, gap: 40 }, footer: { max: 44, one: 36, min: 28, gap: 40 } },
    "3:4": { top: 120, bottom: 1344, heading: { max: 88, one: 64, min: 48, gap: 56 }, coverGap: 48, cap: 700, caption: { max: 36, one: 28, min: 24, gap: 64 }, logos: { max: 84, min: 56, gap: 48 }, footer: { max: 44, one: 36, min: 28, gap: 48 } },
    "1:1": { top: 112, bottom: 1016, heading: { max: 72, one: 56, min: 44, gap: 36 }, coverGap: 40, cap: 480, caption: { max: 30, one: 26, min: 22, gap: 40 }, logos: { max: 72, min: 48, gap: 32 }, footer: { max: 38, one: 32, min: 26, gap: 32 } },
  },
} as const;

/** Text on a generated background reads at least this well (WCAG AA for body text). */
const LEGIBLE = 4.5;
/** On a plain or photo background the look's own text colour stays while it reaches this (WCAG AA for large text). */
const LOOK_CONTRAST = 3;
/**
 * The soft box under a block of text that reads on nothing else: 0.55 opaque, more in steps of 0.05 until the text
 * reads. Sizes are multiples of the font size.
 */
const SCRIM = { alpha: 0.55, step: 0.05, padX: 0.5, padY: 0.3, radius: 0.35 };
/** Covers on a dark background cast a deep shadow; on a light one a soft shadow and a faint edge line. */
const COVER_LOOK = {
  dark: { shadow: { color: "rgba(0,0,0,0.5)", blur: 40, offsetY: 16 }, edge: null },
  light: { shadow: { color: "rgba(17,17,17,0.22)", blur: 36, offsetY: 12 }, edge: "rgba(0,0,0,0.12)" },
} as const;
/** Between a top-row logo on the closing slide and the stack, or a scrim above its heading. */
const CLOSING_LOGO_GAP = 8;
/** On a light background each white plate gets a faint line around it, 1 px out on each side. */
const HAIRLINE = { color: "#000000", alpha: 0.12 };

type ClosingFormat = (typeof CLOSING.formats)[Format];
type ClosingText = { lines: string[]; size: number; height: number; width: number; fits: boolean };
type LogoBox = { logo: Logo; w: number; inner: { w: number; h: number } | null };
type LogoRows = { size: number; rows: LogoBox[][]; fits: boolean };

/**
 * A heading or a line in capitals: on one line from `max` down to `one`, else on two lines from `max` down to
 * `min`. Text that still does not fit keeps its first two lines and `fits` is false. Null for no text, and for text
 * of invisible characters only, which would take room and show nothing.
 */
function fitClosingText(text: string, font: Omit<FontSpec, "size">, sizes: { max: number; one: number; min: number }, lineHeight: number, measureFor: MeasureFor): ClosingText | null {
  const typed = text.trim();
  if (!typed.replace(INVISIBLE_CHARACTERS, "").trim()) return null;
  const one = fitLines(typed, true, font, sizes.max, sizes.one, CLOSING.step, 1, CLOSING.width, measureFor);
  const fitted = one.fits ? one : fitLines(typed, true, font, sizes.max, sizes.min, CLOSING.step, 2, CLOSING.width, measureFor);
  const lines = fitted.lines.slice(0, 2);
  const measure = measureFor({ ...font, size: fitted.size });
  return { lines, size: fitted.size, height: lines.length * fitted.size * lineHeight, width: Math.max(...lines.map((line) => measure(line))), fits: fitted.fits };
}

type TextSizes = { max: number; one: number; min: number };

/** A text's sizes times the owner's font size. At 1 the table's own stay, so a slide without one draws as before. */
function scaledSizes(sizes: TextSizes, scale = 1): TextSizes {
  if (scale === 1) return sizes;
  return { max: Math.round(sizes.max * scale), one: Math.round(sizes.one * scale), min: Math.round(sizes.min * scale) };
}

/** Each logo's plate width at plate height `size`, and the box its logo file is shown in. */
function logoBoxes(logos: ReadonlyArray<Logo>, size: number, font: Omit<FontSpec, "size">, measureFor: MeasureFor): LogoBox[] {
  const plate = CLOSING.plate;
  const measure = measureFor({ ...font, size: Math.round(plate.text * size) });
  return logos.map((logo) => {
    if (!logo.picture) return { logo, w: measure(logo.name.trim()) + 2 * plate.padX * size, inner: null };
    const ratio = logo.picture.width / logo.picture.height;
    const w = Math.min(ratio * plate.inner * size, plate.maxWide * size);
    return { logo, w: w + 2 * plate.padX * size, inner: { w, h: w / ratio } };
  });
}

/** Items in order, filled into rows no wider than `limit`; an item wider than that gets a row of its own. */
function wrapRows(widths: ReadonlyArray<number>, gap: number, limit: number): number[][] {
  const rows: number[][] = [];
  let row: number[] = [];
  let used = 0;
  widths.forEach((width, index) => {
    const needed = row.length ? used + gap + width : width;
    if (row.length && needed > limit) {
      rows.push(row);
      row = [index];
      used = width;
    } else {
      row.push(index);
      used = needed;
    }
  });
  if (row.length) rows.push(row);
  return rows;
}

/** The same number of rows as a plain fill, made as even as they go: five names give rows of three and two. */
function balancedRows(widths: ReadonlyArray<number>, gap: number, limit: number): number[][] {
  const rows = wrapRows(widths, gap, limit);
  if (rows.length < 2) return rows;
  let low = Math.max(...widths);
  let high = limit;
  while (high - low > 0.5) {
    const middle = (low + high) / 2;
    if (wrapRows(widths, gap, middle).length <= rows.length) high = middle;
    else low = middle;
  }
  return wrapRows(widths, gap, high);
}

/**
 * The plate height and rows of the logos: the largest size from `max` down to `min` at which two rows hold them
 * all, else three rows at `min`. More than three rows keeps the first three and `fits` is false. Null for none.
 */
function fitLogos(logos: ReadonlyArray<Logo>, sizes: { max: number; min: number }, font: Omit<FontSpec, "size">, measureFor: MeasureFor): LogoRows | null {
  if (!logos.length) return null;
  // Two pixels narrower than the text, so the hairline around a plate stays inside the margins too.
  const limit = CLOSING.width - 2;
  const rowsAt = (size: number) => {
    const boxes = logoBoxes(logos, size, font, measureFor);
    return balancedRows(boxes.map((box) => box.w), CLOSING.plate.gap * size, limit).map((row) => row.map((index) => boxes[index]));
  };
  for (let size = sizes.max; size >= sizes.min; size -= CLOSING.step) {
    const rows = rowsAt(size);
    if (rows.length <= 2) return { size, rows, fits: true };
  }
  const rows = rowsAt(sizes.min);
  return { size: sizes.min, rows: rows.slice(0, 3), fits: rows.length <= 3 };
}

/** What the closing slide stands on, and how to judge text over it. */
type ClosingGround = GeneratedBackground & { keepsLook: boolean };

/**
 * The background ops of the closing slide. "photo" is the slide's or carousel's photo under a veil of the band
 * colour, "plain" the band colour; both keep the look's text colour while it reads. "generated" is drawn from the
 * slide's palette, or from the carousel's band colour and accent before a cover gives one.
 */
function closingGround(slide: ClosingSlide, deck: Deck, focus: { x: number; y: number }): ClosingGround {
  const look = textStyle(deck);
  const height = slideHeight(deck);
  const band = look.bandColor;
  const flat = (ops: DrawOp[]): ClosingGround => ({ ops, under: () => [band], scrim: band, keepsLook: true });
  if (slide.background.kind === "photo") {
    const photo = slidePhoto(deck, slide);
    return flat([
      { kind: "photo", photo, ground: GROUND_COLOR },
      { kind: "rect", x: 0, y: 0, w: SLIDE_WIDTH, h: height, color: band, alpha: photo ? Math.max(look.bandOpacity, CLOSING.veilMin) : 1 },
    ]);
  }
  if (slide.background.kind === "plain") return flat([{ kind: "photo", photo: null, ground: band }]);
  const { style, palette, variant } = slide.background;
  const colors = palette.length ? palette : defaultPalette(band, ACCENT_LAYERS[deck.accent]);
  return { ...generatedBackground({ style, palette: colors, variant }, { width: SLIDE_WIDTH, height, focus }, slide.audiobook ?? slide.book), keepsLook: false };
}

/** A picture's box on the slide, or the empty box of a missing cover. */
type CoverPlace = { part: ClosingCover; picture: Picture | null; x: number; y: number; w: number; h: number };

/**
 * The closing slide (owner request, 13 December 2026): an optional heading, the book and audiobook covers side by
 * side, a line under them, the shops' logos and a line under those, stacked in that order inside the margins. The
 * text blocks are measured first and the covers take the height left, up to a cap; the stack sits a little above
 * the middle. Each text can be drawn larger or smaller and each cover moved left or right within the margins.
 * Text takes a colour that reads on the background under it, on a soft scrim where no colour does. The owner's
 * logo, when the slide shows it, is the last part of the stack, under the shops and the line under them, or stands
 * in the pills' row above the stack; `logoSlot` says where.
 */
export function layoutClosing(slide: ClosingSlide, deck: Deck, measureFor: MeasureFor, logo?: DeckLogoBox): SlideLayout {
  const height = slideHeight(deck);
  const format: ClosingFormat = CLOSING.formats[deck.format];
  const look = textStyle(deck);
  const warnings: SlideWarning[] = [];

  // The text blocks first: the covers take the height they leave.
  const titleFont = { family: deck.style.titleFont, weight: TITLE_WEIGHTS[deck.style.titleFont] };
  const boldFont = { family: look.bodyFont, weight: BODY_WEIGHTS[look.bodyFont].bold };
  const heading = fitClosingText(slide.heading, titleFont, scaledSizes(format.heading, slide.headingScale), CLOSING.headingLineHeight, measureFor);
  // A slide saved before the line under the logos holds its availability line under the covers. That line keeps
  // the size it was drawn at, which is now the size of the line under the logos.
  const captionSizes = slide.footer === undefined ? format.footer : format.caption;
  const caption = fitClosingText(slide.caption, boldFont, scaledSizes(captionSizes, slide.captionScale), CLOSING.captionLineHeight, measureFor);
  const logos = fitLogos(slide.logos, format.logos, boldFont, measureFor);
  const footer = fitClosingText(slide.footer ?? "", boldFont, scaledSizes(format.footer, slide.footerScale), CLOSING.captionLineHeight, measureFor);
  const logosHeight = logos ? logos.rows.length * logos.size + (logos.rows.length - 1) * CLOSING.plate.rowGap * logos.size : 0;
  // The first block under the covers keeps the caption's gap.
  const logosGap = caption ? format.logos.gap : format.caption.gap;
  const footerGap = caption || logos ? format.footer.gap : format.caption.gap;
  // The owner's logo under the shops is the last part of the stack, under the line under them too, and keeps the
  // shops' gap above it. The covers give up the height it takes.
  const under = logo?.place === "under-shops" ? format.logos.gap + logo.h : 0;
  const fixed = (heading ? heading.height + format.heading.gap : 0) + (caption ? format.caption.gap + caption.height : 0) + (logos ? logosGap + logosHeight : 0) + (footer ? footerGap + footer.height : 0) + under;
  const room = format.bottom - format.top - fixed;

  // The covers: a pair, the audiobook 0.8 as tall as the book, as large as the room, the cap and the pair's width
  // allow. One cover alone is drawn larger. With neither, the pair's boxes show where they go.
  const { book, audiobook } = slide;
  if (!book && !audiobook) warnings.push({ kind: "covers-missing" });
  else if (!book) warnings.push({ kind: "cover-missing", cover: "book" });
  else if (!audiobook) warnings.push({ kind: "cover-missing", cover: "audiobook" });
  const bookRatio = book ? book.width / book.height : 2 / 3;
  const audioRatio = audiobook ? audiobook.width / audiobook.height : 1;
  const pair = Boolean(book) === Boolean(audiobook);
  const fit = pair
    ? Math.min(room, format.cap, (CLOSING.pairMax - format.coverGap) / (bookRatio + CLOSING.audioScale * audioRatio))
    : book
      ? Math.min(room, format.cap, CLOSING.pairMax / bookRatio)
      : Math.min(room, 0.85 * format.cap, CLOSING.pairMax / audioRatio);
  const coverHeight = Math.max(1, Math.floor(fit));
  const stackTop = format.top + Math.round((format.bottom - format.top - fixed - coverHeight) * CLOSING.place);
  const coverTop = stackTop + (heading ? heading.height + format.heading.gap : 0);
  const coverBottom = coverTop + coverHeight;
  const bookSize = pair || book ? { w: Math.round(coverHeight * bookRatio), h: coverHeight } : null;
  const audioHeight = pair ? Math.round(coverHeight * CLOSING.audioScale) : coverHeight;
  const audioSize = pair || audiobook ? { w: Math.round(audioHeight * audioRatio), h: audioHeight } : null;
  const groupWidth = (bookSize?.w ?? 0) + (bookSize && audioSize ? format.coverGap : 0) + (audioSize?.w ?? 0);
  const covers: CoverPlace[] = [];
  const shifts: Partial<Record<ClosingCover, ShiftRange>> = {};
  let left = Math.round((SLIDE_WIDTH - groupWidth) / 2);
  const place = (part: ClosingCover, picture: Picture | null, size: { w: number; h: number }) => {
    let x = left;
    // A cover the owner moved stays inside the side margins: a shift that no longer fits, after a change of
    // format, cover or text, stops at the margin. The audiobook is drawn after the book, so it lies on top.
    if (picture) {
      const range = { min: CLOSING.left - left, max: CLOSING.left + CLOSING.width - left - size.w };
      shifts[part] = range;
      x += Math.min(range.max, Math.max(range.min, slide[`${part}Shift` as const] ?? 0));
    }
    covers.push({ part, picture, x, y: coverBottom - size.h, ...size });
    left += size.w + format.coverGap;
  };
  if (bookSize) place("book", book, bookSize);
  if (audioSize) place("audiobook", audiobook, audioSize);
  const coverLeft = Math.min(...covers.map((cover) => cover.x));
  const coverArea: Box = { x: coverLeft, y: coverTop, w: Math.max(...covers.map((cover) => cover.x + cover.w)) - coverLeft, h: coverHeight };

  // The background, then a text colour for each block that reads on what lies under it.
  const ground = closingGround(slide, deck, { x: SLIDE_WIDTH / 2, y: coverTop + coverHeight / 2 });
  const ops: DrawOp[] = [...ground.ops];
  const scrims: DrawOp[] = [];
  // On a plain or photo background the look's own text colour stays while it reads; else white or near-black.
  const lookInk = (under: string[]) => (bestText([look.textColor], under).contrast >= LOOK_CONTRAST ? look.textColor : readableOn(under[0]));
  const inkFor = (box: Box, size: number): string => {
    const under = ground.under(box);
    if (ground.keepsLook) return lookInk(under);
    const best = bestText([WHITE, NEAR_BLACK], under);
    if (best.contrast >= LEGIBLE) return best.color;
    // Neither white nor near-black reads everywhere under the block, as on a busy mist: a soft scrim goes under it.
    const padX = SCRIM.padX * size;
    const padY = SCRIM.padY * size;
    const x = Math.max(CORNER.margin, box.x - padX);
    const w = Math.min(SLIDE_WIDTH - CORNER.margin, box.x + box.w + padX) - x;
    const onScrim = (alpha: number) => bestText([WHITE, NEAR_BLACK], under.map((color) => mix(color, ground.scrim, alpha)));
    let alpha = SCRIM.alpha;
    while (alpha < 1 && onScrim(alpha).contrast < LEGIBLE) alpha = Math.min(1, Math.round((alpha + SCRIM.step) * 100) / 100);
    scrims.push({ kind: "rect", x, y: box.y - padY, w, h: box.h + 2 * padY, color: ground.scrim, alpha, radius: SCRIM.radius * size });
    return onScrim(alpha).color;
  };
  const textBox = (block: ClosingText, top: number): Box => ({ x: (SLIDE_WIDTH - block.width) / 2, y: top, w: block.width, h: block.height });
  const captionTop = coverBottom + format.caption.gap;
  const logosTop = caption ? captionTop + caption.height + format.logos.gap : coverBottom + format.caption.gap;
  const footerTop = logos ? logosTop + logosHeight + footerGap : caption ? captionTop + caption.height + footerGap : coverBottom + footerGap;
  const headingInk = heading ? inkFor(textBox(heading, stackTop), heading.size) : look.textColor;
  const captionInk = caption ? inkFor(textBox(caption, captionTop), caption.size) : look.textColor;
  const footerInk = footer ? inkFor(textBox(footer, footerTop), footer.size) : look.textColor;
  const coverUnder = ground.under(coverArea);
  const coverLight = isLight(averageColor(coverUnder));
  // The faint box a cover shows while it loads takes the same colour as text over the covers.
  const coverInk = ground.keepsLook ? lookInk(coverUnder) : readableOn(averageColor(coverUnder));

  // The logos: rows centred on the slide, each logo on its white plate unless plates are off.
  const logoOps: DrawOp[] = [];
  if (logos) {
    const size = logos.size;
    const gap = CLOSING.plate.gap * size;
    const widths = logos.rows.map((row) => row.reduce((sum, item) => sum + item.w, 0) + (row.length - 1) * gap);
    const area: Box = { x: (SLIDE_WIDTH - Math.max(...widths)) / 2, y: logosTop, w: Math.max(...widths), h: logosHeight };
    const nameFont = { ...boldFont, size: Math.round(CLOSING.plate.text * size) };
    const under = ground.under(area);
    const light = isLight(averageColor(under));
    // Names on plates are near-black on white. Without plates they take a colour that reads on the background.
    const names = slide.plates ? NEAR_BLACK : slide.logos.some((logo) => !logo.picture) ? inkFor(area, nameFont.size) : readableOn(averageColor(under));
    let top = logosTop;
    logos.rows.forEach((row, index) => {
      let x = (SLIDE_WIDTH - widths[index]) / 2;
      for (const item of row) {
        if (slide.plates) {
          if (light) logoOps.push({ kind: "rect", x: x - 1, y: top - 1, w: item.w + 2, h: size + 2, color: HAIRLINE.color, alpha: HAIRLINE.alpha, radius: size / 4 + 1 });
          logoOps.push({ kind: "rect", x, y: top, w: item.w, h: size, color: "#ffffff", alpha: 1, radius: size / 4 });
        }
        if (item.inner && item.logo.picture) {
          logoOps.push({ kind: "image", picture: item.logo.picture, x: x + (item.w - item.inner.w) / 2, y: top + (size - item.inner.h) / 2, w: item.inner.w, h: item.inner.h, radius: 0, shadow: null, edge: null, placeholder: slide.plates ? NEAR_BLACK : names });
        } else {
          logoOps.push({ kind: "text", text: item.logo.name.trim(), x: x + item.w / 2, y: baseline(top, size, nameFont.size), font: nameFont, color: names, align: "center" });
        }
        x += item.w + gap;
      }
      top += size + CLOSING.plate.rowGap * size;
    });
  }

  ops.push(...scrims);
  if (heading) {
    if (!heading.fits) warnings.push({ kind: "too-long", part: "heading" });
    ops.push(...textLines(heading.lines, stackTop, heading.size, CLOSING.headingLineHeight, { ...titleFont, size: heading.size }, SLIDE_WIDTH / 2, "center", headingInk));
  }
  const coverLook = coverLight ? COVER_LOOK.light : COVER_LOOK.dark;
  for (const cover of covers) {
    if (!cover.picture) continue;
    const { picture } = cover;
    // A see-through picture is drawn in its own shape: no rounded corners and no edge line around a box.
    ops.push({ kind: "image", picture, x: cover.x, y: cover.y, w: cover.w, h: cover.h, radius: picture.alpha ? 0 : CLOSING.radius, shadow: { ...coverLook.shadow }, edge: picture.alpha ? null : coverLook.edge, placeholder: coverInk });
    if (picture.height < CLOSING.soft * cover.h) warnings.push({ kind: "soft", cover: cover.part, height: Math.ceil(cover.h) });
  }
  if (caption) {
    if (!caption.fits) warnings.push({ kind: "too-long", part: "caption" });
    ops.push(...textLines(caption.lines, captionTop, caption.size, CLOSING.captionLineHeight, { ...boldFont, size: caption.size }, SLIDE_WIDTH / 2, "center", captionInk));
  }
  if (logos && !logos.fits) warnings.push({ kind: "too-long", part: "logos" });
  ops.push(...logoOps);
  if (footer) {
    if (!footer.fits) warnings.push({ kind: "too-long", part: "footer" });
    ops.push(...textLines(footer.lines, footerTop, footer.size, CLOSING.captionLineHeight, { ...boldFont, size: footer.size }, SLIDE_WIDTH / 2, "center", footerInk));
  }

  let logoSlot: LogoSlot | undefined;
  if (logo && under) {
    const stackBottom = footer ? footerTop + footer.height : logos ? logosTop + logosHeight : caption ? captionTop + caption.height : coverBottom;
    logoSlot = { y: stackBottom + format.logos.gap, h: logo.h };
  } else if (logo) {
    // A logo in the pills' row stays clear of the stack and of a scrim above the heading. When it would come
    // closer, it is drawn smaller, down to its smallest size; under that it is left out.
    const stackStart = Math.min(stackTop, ...scrims.map((scrim) => (scrim.kind === "rect" ? scrim.y : stackTop)));
    const h = Math.min(logo.h, Math.floor(2 * (stackStart - CLOSING_LOGO_GAP - LOGO.line)));
    if (h < logo.minH) warnings.push({ kind: "logo-no-room" });
    logoSlot = h < logo.minH ? { y: LOGO.margin, h: 0 } : { y: topRowY(h), h };
  }
  const layout: SlideLayout = { width: SLIDE_WIDTH, height, ops, warnings, ...(book || audiobook ? { shifts } : {}), ...(logoSlot ? { logoSlot } : {}) };
  if (book || audiobook) return layout;
  return { ...layout, slots: covers.map((cover) => ({ part: cover.part, x: cover.x, y: cover.y, w: cover.w, h: cover.h, radius: CLOSING.radius, light: coverLight })) };
}

/** The part of a 1:1 cover the 3:4 profile grid shows, from left to right. */
const PROFILE_GRID = { left: 135, right: 945 };

/**
 * The logo op of a slide that shows it, and what to warn about. A top-row logo goes in the free span between the
 * pills: at the left edge, at the right edge, or centred and pushed sideways only when a pill is in the way. A logo
 * wider than the span is made smaller; under its smallest size it is left out. A text slide's bottom places stand
 * 40 px over the bottom edge. Covers and closing slides say in `slot` how tall the logo may be and where; a slot
 * of height 0 means no room, and those layouts have warned already.
 *
 * The logo keeps a transparent background in every colour: white, black and Auto draw its shape in one flat ink,
 * own colours draw the file as it is. A logo that kept its file's background is never inked.
 */
function deckLogoOps(deck: Deck, slide: Slide, box: DeckLogoBox, measureFor: MeasureFor, position: SlidePosition | undefined, slot: LogoSlot | undefined): { op: Extract<DrawOp, { kind: "image" }> | null; warnings: SlideWarning[] } {
  const logo = deck.logo;
  if (!logo) return { op: null, warnings: [] };
  const top = box.place.startsWith("top-");
  const bottom = box.place.startsWith("bottom-");
  if (slide.kind !== "text" && (!slot || slot.h < 1)) return { op: null, warnings: [] };
  let h = slot ? Math.min(box.h, slot.h) : box.h;
  let w = h === box.h ? box.w : Math.max(1, Math.round(h * box.ratio));
  let left: number = LOGO.margin;
  let right = SLIDE_WIDTH - LOGO.margin;
  if (top) {
    const corners = cornerBoxes(deck, slide, measureFor, position);
    if (corners.handle) left = Math.max(left, corners.handle.x + corners.handle.w + LOGO.gap);
    if (corners.number) right = Math.min(right, corners.number.x - LOGO.gap);
    if (w > right - left) {
      w = Math.floor(right - left);
      h = Math.round(w / box.ratio);
      if (w < 1 || h < box.minH) return { op: null, warnings: [{ kind: "logo-no-room" }] };
    }
  }
  const y = top ? topRowY(h) : bottom ? slideHeight(deck) - LOGO.margin - h : slot?.y ?? 0;
  const x = box.place.endsWith("-left") ? left : box.place.endsWith("-right") ? right - w : Math.min(right - w, Math.max(left, (SLIDE_WIDTH - w) / 2));
  const warnings: SlideWarning[] = [];
  // A logo drawn smaller than its set size says so. `layoutSlide` turns this into `logo-shrunk` when the photos
  // took the room, so the text names the right reason.
  if (w < box.w || h < box.h) warnings.push({ kind: "logo-fitted", width: Math.round(w) });
  if (logo.picture.width < LOGO.soft * w) warnings.push({ kind: "logo-soft", drawn: Math.round(w), file: logo.picture.width });
  if (slide.kind === "cover" && deck.format === "1:1" && (x < PROFILE_GRID.left || x + w > PROFILE_GRID.right)) warnings.push({ kind: "logo-grid" });
  const mode = slideLogoInk(deck, slide);
  const ink = !logo.picture.alpha || mode === "own" ? undefined : mode === "white" ? WHITE : mode === "black" ? NEAR_BLACK : "auto";
  const placeholder = ink && ink !== "auto" ? ink : WHITE;
  return { op: { kind: "image", picture: logo.picture, x, y, w, h, radius: 0, shadow: null, edge: null, placeholder, ...(ink ? { ink } : {}) }, warnings };
}

/**
 * The slide's warnings with the logo's. One size warning stays, with the width the logo is drawn at. When the cover
 * made the logo give way to the photos, it stays a `logo-shrunk` in the cover's place; otherwise the logo's own
 * `logo-fitted` stands.
 */
function withLogoWarnings(own: SlideWarning[], mark: SlideWarning[]): SlideWarning[] {
  const at = own.findIndex((warning) => warning.kind === "logo-shrunk");
  if (at < 0) return mark.length ? [...own, ...mark] : own;
  const size = mark.find((warning) => warning.kind === "logo-fitted");
  const kept = own.filter((warning) => warning.kind !== "logo-shrunk");
  const rest = mark.filter((warning) => warning !== size);
  return size ? [...kept.slice(0, at), { kind: "logo-shrunk", width: size.width }, ...kept.slice(at), ...rest] : [...kept, ...rest];
}

/**
 * One slide as drawing operations: the kind's own ops, then the owner's logo when the slide shows it, then the
 * corner pills, which nothing covers.
 */
export function layoutSlide(slide: Slide, deck: Deck, measureFor: MeasureFor, position?: SlidePosition): SlideLayout {
  const box = deck.logo && showsLogo(deck, slide) ? deckLogoBox(deck.logo, slide.kind) : undefined;
  const layout = slide.kind === "cover" ? layoutCover(slide, deck, measureFor, box) : slide.kind === "closing" ? layoutClosing(slide, deck, measureFor, box) : layoutText(slide, deck, measureFor);
  const mark = box ? deckLogoOps(deck, slide, box, measureFor, position, layout.logoSlot) : null;
  const corners = cornerOps(deck, slide, measureFor, position);
  if (!mark && !corners.length) return layout;
  const ops = [...layout.ops];
  let placed: SlideLogo | undefined;
  if (mark?.op) {
    const { x, y, w, h } = mark.op;
    placed = { at: ops.length, x, y, w, h, mode: slideLogoInk(deck, slide) };
    ops.push(mark.op);
  }
  ops.push(...corners);
  return { ...layout, ops, warnings: mark ? withLogoWarnings(layout.warnings, mark.warnings) : layout.warnings, ...(placed ? { logo: placed } : {}) };
}
