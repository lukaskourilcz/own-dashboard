import { BODY_WEIGHTS, cssFamily, HEAVY_WEIGHTS, TITLE_WEIGHTS, type BodyFont, type FontFamily } from "./fonts";
import { plainText, type InlineStyle } from "./inline";
import {
  BODY_SIZE_MIN,
  coverStyle,
  DEFAULT_TEXT_STYLE,
  SLIDE_HEIGHT,
  SLIDE_WIDTH,
  slideHeight,
  slidePhoto,
  textStyle,
  type Accent,
  type ClosingCover,
  type ClosingSlide,
  type CoverSlide,
  type Deck,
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
const COVER_BAND = { top: 0.6, bottomMargin: 64 };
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

export type DrawOp =
  /**
   * The slide's ground colour, then the photo over it. The closing slide's blurred cover background is this op
   * too: `picturePhoto(cover)` with `blur` and `darken` set, so it loads and draws like any photo.
   */
  | { kind: "photo"; photo: Photo | null; ground: string }
  | { kind: "rect"; x: number; y: number; w: number; h: number; color: string; alpha: number; radius?: number }
  /** Rectangles filled together as one path: see-through ones that touch show no line where they meet. */
  | { kind: "shape"; rects: Array<{ x: number; y: number; w: number; h: number }>; color: string; alpha: number }
  | { kind: "text"; text: string; x: number; y: number; font: FontSpec; color: string; align: TextAlign; shadow?: boolean }
  | { kind: "arrow"; x: number; y: number; size: number; color: string }
  /**
   * A cover or a logo file, shown whole in its box. `placeholder` fills the box while the picture is not loaded or
   * failed; a download stops before it would draw one. A picture with `alpha` is drawn once with its shadow, which
   * then follows its shape; the layout gives it radius 0 and no edge, as a rounded box would not fit its shape.
   */
  | { kind: "image"; picture: Picture; x: number; y: number; w: number; h: number; radius: number; shadow: DrawShadow | null; edge: string | null; placeholder: string }
  /** A box filled with a gradient, for the closing slide's generated backgrounds. */
  | { kind: "gradient"; x: number; y: number; w: number; h: number; geometry: GradientGeometry; stops: GradientStop[] }
  /** Fine noise over the whole slide at a low opacity, the same for the same seed, so gradients do not band in a JPG. */
  | { kind: "grain"; seed: number; alpha: number };

export type SlideWarning =
  | { kind: "empty" }
  | { kind: "shrunk"; size: number }
  | { kind: "overflow" }
  | { kind: "too-wide"; words: string[] }
  /** A closing slide with neither cover. */
  | { kind: "covers-missing" }
  /** A closing slide with one cover: the other one is missing. */
  | { kind: "cover-missing"; cover: ClosingCover }
  /** The closing slide's heading or line takes more than two lines, or its logos more than three rows. */
  | { kind: "too-long"; part: "heading" | "caption" | "logos" }
  /** A cover drawn taller than 0.8 of its own pixels may look blurry; `height` is the height to upload it at. */
  | { kind: "soft"; cover: ClosingCover; height: number };

/**
 * Where a missing cover goes on a closing slide with no cover. The editor draws these boxes over the preview; they
 * are never draw ops, so they never reach a download. `light` says the background under the box is light, so the
 * box is drawn dark.
 */
export type ClosingSlot = { part: ClosingCover; x: number; y: number; w: number; h: number; radius: number; light: boolean };

export type SlideLayout = { width: number; height: number; ops: DrawOp[]; warnings: SlideWarning[]; slots?: ClosingSlot[] };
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

/**
 * The handle pill in the top left corner, the slide number pill in the top right one and the swipe arrow of the
 * cover. They take the band colour, the band opacity and the text colour of their slide, so a slide shows one dark
 * and not two. Under a band too faint to carry text they keep an opacity of their own.
 */
function cornerOps(deck: Deck, slide: Slide, measureFor: MeasureFor, position?: SlidePosition): DrawOp[] {
  const ops: DrawOp[] = [];
  const look = slide.kind === "cover" ? coverStyle(deck, slide) : textStyle(deck, slide);
  const alpha = look.bandOpacity < SHADOW_BELOW ? CORNER.alpha : look.bandOpacity;
  const family = deck.style.bodyFont;
  const font: FontSpec = { family, weight: BODY_WEIGHTS[family].bold, size: CORNER.size };
  const measure = measureFor(font);
  const pill = (text: string, side: "left" | "right") => {
    const w = measure(text) + 2 * CORNER.padX;
    const x = side === "left" ? CORNER.margin : SLIDE_WIDTH - CORNER.margin - w;
    ops.push({ kind: "rect", x, y: CORNER.margin, w, h: CORNER.height, color: look.bandColor, alpha, radius: CORNER.height / 2 });
    ops.push({ kind: "text", text, x: x + w / 2, y: baseline(CORNER.margin, CORNER.height, CORNER.size), font, color: look.textColor, align: "center" });
  };
  const handle = deck.style.handle.trim();
  if (handle) pill(handle, "left");
  if (deck.style.numbering && position && slide.kind === "text") pill(`${position.index + 1}/${position.total}`, "right");
  if (deck.style.swipe && slide.kind === "cover") {
    const x = SLIDE_WIDTH - SWIPE.margin - SWIPE.size;
    const y = (slideHeight(deck) - SWIPE.size) / 2;
    ops.push({ kind: "rect", x, y, w: SWIPE.size, h: SWIPE.size, color: look.bandColor, alpha, radius: SWIPE.size / 2 });
    ops.push({ kind: "arrow", x: x + SWIPE.size / 2, y: y + SWIPE.size / 2, size: SWIPE.size * 0.42, color: look.textColor });
  }
  return ops;
}

export function layoutCover(slide: CoverSlide, deck: Deck, measureFor: MeasureFor): SlideLayout {
  const height = slideHeight(deck);
  const look = coverStyle(deck, slide);
  const ops: DrawOp[] = [{ kind: "photo", photo: slidePhoto(deck, slide), ground: GROUND_COLOR }];
  const warnings: SlideWarning[] = [];
  const title = look.uppercase ? upper(slide.title.trim()) : slide.title.trim();
  const subtitle = upper(slide.subtitle.trim());
  if (!title && !subtitle) return { width: SLIDE_WIDTH, height, ops, warnings: [{ kind: "empty" }] };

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
  const place = slide.band ?? "bottom";
  const bandTop = place === "top"
    ? TEXT_BAND.marginY + CORNER.height / 2
    : place === "center"
      ? (height - block) / 2
      : Math.min(COVER_BAND.top * height, height - COVER_BAND.bottomMargin - block);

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
  return { width: SLIDE_WIDTH, height, ops, warnings };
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
  if (style.bandOpacity > 0) ops.push({ kind: "rect", x: 0, y: Math.max(0, bandTop), w: SLIDE_WIDTH, h: bandHeight, color: style.bandColor, alpha: style.bandOpacity });
  const shadow = style.bandOpacity < SHADOW_BELOW;
  const mark = markColorOf(deck, style);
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

/** The closing slide's photo shows under a veil of the band colour at least this opaque. */
const CLOSING_VEIL = 0.8;
/** Where the empty cover boxes go: a 2:3 book and a square audiobook 0.8 as tall, side by side. */
const CLOSING_SLOTS = { width: 864, gap: 48, place: 0.45, audioScale: 0.8, bookRatio: 2 / 3, radius: 12 };

/** WCAG relative luminance of a #rrggbb colour, from 0 for black to 1 for white. */
function luminanceOf(hex: string): number {
  const channel = (index: number) => {
    const value = Number.parseInt(hex.slice(1 + 2 * index, 3 + 2 * index), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(0) + 0.7152 * channel(1) + 0.0722 * channel(2);
}

/** Whether near-black text reads better on this colour than white does. */
function isLight(hex: string): boolean {
  const own = luminanceOf(hex) + 0.05;
  return own / (luminanceOf("#111111") + 0.05) >= 1.05 / own;
}

/** The ground colour the closing slide's background starts from. */
function closingGround(slide: ClosingSlide, deck: Deck): string {
  const band = textStyle(deck).bandColor;
  if (slide.background.kind !== "generated" || !slide.background.palette.length) return band;
  return slide.background.palette.reduce((darkest, color) => (luminanceOf(color) < luminanceOf(darkest) ? color : darkest));
}

/**
 * The closing slide. So far it draws only its background and reports missing covers, with boxes where the covers
 * go when it has none. A generated background is drawn as its darkest colour for now. The heading, the covers,
 * the line and the logos are not laid out yet.
 */
export function layoutClosing(slide: ClosingSlide, deck: Deck, measureFor: MeasureFor): SlideLayout {
  // Not used yet: the heading, the line and the logo names will be measured with it.
  void measureFor;
  const height = slideHeight(deck);
  const look = textStyle(deck);
  const ground = closingGround(slide, deck);
  const ops: DrawOp[] = [];
  if (slide.background.kind === "photo") {
    const photo = slidePhoto(deck, slide);
    ops.push({ kind: "photo", photo, ground: GROUND_COLOR });
    ops.push({ kind: "rect", x: 0, y: 0, w: SLIDE_WIDTH, h: height, color: look.bandColor, alpha: photo ? Math.max(look.bandOpacity, CLOSING_VEIL) : 1 });
  } else {
    ops.push({ kind: "photo", photo: null, ground });
  }

  const warnings: SlideWarning[] = [];
  if (!slide.book && !slide.audiobook) warnings.push({ kind: "covers-missing" });
  else if (!slide.book) warnings.push({ kind: "cover-missing", cover: "book" });
  else if (!slide.audiobook) warnings.push({ kind: "cover-missing", cover: "audiobook" });
  if (slide.book || slide.audiobook) return { width: SLIDE_WIDTH, height, ops, warnings };

  const s = CLOSING_SLOTS;
  const bookHeight = Math.floor(Math.min(s.place * height, (s.width - s.gap) / (s.bookRatio + s.audioScale)));
  const bookWidth = Math.round(bookHeight * s.bookRatio);
  const audioSide = Math.round(bookHeight * s.audioScale);
  const left = Math.round((SLIDE_WIDTH - (bookWidth + s.gap + audioSide)) / 2);
  const top = Math.round((height - bookHeight) * s.place);
  const light = isLight(ground);
  const slots: ClosingSlot[] = [
    { part: "book", x: left, y: top, w: bookWidth, h: bookHeight, radius: s.radius, light },
    { part: "audiobook", x: left + bookWidth + s.gap, y: top + bookHeight - audioSide, w: audioSide, h: audioSide, radius: s.radius, light },
  ];
  return { width: SLIDE_WIDTH, height, ops, warnings, slots };
}

export function layoutSlide(slide: Slide, deck: Deck, measureFor: MeasureFor, position?: SlidePosition): SlideLayout {
  const layout = slide.kind === "cover" ? layoutCover(slide, deck, measureFor) : slide.kind === "closing" ? layoutClosing(slide, deck, measureFor) : layoutText(slide, deck, measureFor);
  const corners = cornerOps(deck, slide, measureFor, position);
  return corners.length ? { ...layout, ops: [...layout.ops, ...corners] } : layout;
}
