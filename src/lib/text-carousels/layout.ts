import { BODY_SIZE_MIN, SLIDE_HEIGHT, SLIDE_WIDTH, slidePhoto, type Accent, type CoverSlide, type Deck, type Photo, type Slide, type TextSlide } from "./model";
import { bodyParagraphs } from "./normalize";
import { balanceLines, typeset, type Measure, type Typeset } from "./typeset";

/**
 * Pure slide geometry: every slide becomes a list of drawing operations in slide pixels (1080 × 1350). The browser
 * draws them on a canvas for the editor and for the exported PNG, so both always match. Text is measured with the
 * same font the canvas draws with, passed in as `measureFor`.
 */

export const FONT_FAMILY = "OwnDashboard Studio Figtree";
export type FontWeight = 600 | 800 | 900;
export type FontSpec = { weight: FontWeight; size: number };
export type MeasureFor = (font: FontSpec) => Measure;

export function fontCss(font: FontSpec): string {
  return `${font.weight} ${font.size}px "${FONT_FAMILY}", sans-serif`;
}

/** Figtree's cap height is 0.7 em; a line is centred on its capitals. */
const CAP_HEIGHT = 0.7;
const TEXT_COLOR = "#ffffff";
const BAND_COLOR = "#1d1b29";
const GROUND_COLOR = "#24222f";

export const BODY = { weight: 600 as const, lineHeight: 1.42, paragraphGap: 0.62 };
export const QUOTE = { weight: 900 as const, lineHeight: 1.1, max: 64, min: 40, maxLines: 4, gap: 56 };
export const TEXT_BAND = { marginY: 96, padX: 72, padY: 64, alpha: 0.9 };
export const TEXT_WIDTH = SLIDE_WIDTH - 2 * TEXT_BAND.padX;
/** The tallest text a band can hold. */
export const CONTENT_MAX = SLIDE_HEIGHT - 2 * TEXT_BAND.marginY - 2 * TEXT_BAND.padY;
/**
 * How tall the text of one slide may be when a story is split automatically: the band then covers about 60 % of
 * the slide and the photo shows above and below it. A slide edited by hand may still hold up to CONTENT_MAX.
 */
export const SPLIT_HEIGHT = 680;

/** A title stays on one line down to `oneLineMin` before it may take a second line. */
const TITLE = { weight: 900 as const, lineHeight: 0.98, max: 240, min: 96, oneLineMin: 120, step: 4, maxLines: 2, padX: 64, padY: 44 };
const SUBTITLE = { weight: 800 as const, max: 50, min: 28, padX: 34, padY: 24, maxWidth: SLIDE_WIDTH * 0.82 };
const COVER_BAND = { top: 0.6 * SLIDE_HEIGHT, bottomMargin: 64, alpha: 0.72 };

/** Shadow layers behind the cover title, from the front layer to the back one. */
export const ACCENT_LAYERS: Record<Accent, readonly [string, string, string]> = {
  amber: ["#f2c48d", "#c98b4e", "#6b4325"],
  red: ["#ff9f8f", "#d9453b", "#6e1d1a"],
  teal: ["#a6e8dc", "#2fa597", "#114c46"],
  violet: ["#d6bcff", "#8a5cf0", "#3b2370"],
};

export type DrawOp =
  | { kind: "photo"; photo: Photo | null; ground: string }
  | { kind: "rect"; x: number; y: number; w: number; h: number; color: string; alpha: number }
  | { kind: "text"; text: string; x: number; y: number; font: FontSpec; color: string; align: "left" | "center" };

export type SlideWarning =
  | { kind: "empty" }
  | { kind: "shrunk"; size: number }
  | { kind: "overflow" }
  | { kind: "too-wide"; words: string[] };

export type SlideLayout = { ops: DrawOp[]; warnings: SlideWarning[] };

/** Remembers widths per font and text, so splitting a long story measures each word once per size. */
export function memoMeasureFor(measureFor: MeasureFor): MeasureFor {
  const fonts = new Map<string, Measure>();
  return (font) => {
    const key = `${font.weight}/${font.size}`;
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

export function bodyFont(size: number): FontSpec {
  return { weight: BODY.weight, size };
}

/** Height of set body text: line boxes plus the gaps between paragraphs. */
export function bodyHeight(set: Typeset, size: number): number {
  const paragraphs = set.paragraphs.filter((lines) => lines.length).length;
  return set.lines * size * BODY.lineHeight + Math.max(0, paragraphs - 1) * size * BODY.paragraphGap;
}

export function setBody(body: string, size: number, measureFor: MeasureFor): Typeset {
  return typeset(bodyParagraphs(body), measureFor(bodyFont(size)), TEXT_WIDTH);
}

function baseline(lineTop: number, lineBox: number, size: number): number {
  return lineTop + lineBox / 2 + (CAP_HEIGHT * size) / 2;
}

function upper(text: string): string {
  return text.toLocaleUpperCase("cs");
}

type FittedLines = { lines: string[]; size: number; fits: boolean };

/** The largest size from `max` down to `min` at which the text needs at most `maxLines` lines of `width`. */
function fitLines(text: string, weight: FontWeight, max: number, min: number, step: number, maxLines: number, width: number, measureFor: MeasureFor): FittedLines {
  let last: FittedLines = { lines: [], size: min, fits: false };
  for (let size = max; size >= min; size -= step) {
    const measure = measureFor({ weight, size });
    const lines = balanceLines(text, measure, width);
    const fits = lines.length <= maxLines && lines.every((line) => measure(line) <= width);
    last = { lines, size, fits };
    if (fits) return last;
  }
  return last;
}

function textLines(lines: string[], top: number, size: number, lineHeight: number, font: FontSpec, x: number, align: "left" | "center", color = TEXT_COLOR): DrawOp[] {
  const box = size * lineHeight;
  return lines.map((text, index) => ({ kind: "text", text, x, y: baseline(top + index * box, box, size), font, color, align }));
}

export function layoutCover(slide: CoverSlide, deck: Deck, measureFor: MeasureFor): SlideLayout {
  const ops: DrawOp[] = [{ kind: "photo", photo: slidePhoto(deck, slide), ground: GROUND_COLOR }];
  const warnings: SlideWarning[] = [];
  const title = upper(slide.title.trim());
  const subtitle = upper(slide.subtitle.trim());
  if (!title && !subtitle) return { ops, warnings: [{ kind: "empty" }] };

  let bandTop = COVER_BAND.top;
  let fittedTitle: FittedLines | null = null;
  let bandHeight = 0;
  if (title) {
    // The shadow reaches three offsets to the right, so the title keeps that much room.
    const width = SLIDE_WIDTH - 2 * TITLE.padX - 0.09 * TITLE.max;
    const oneLine = fitLines(title, TITLE.weight, TITLE.max, TITLE.oneLineMin, TITLE.step, 1, width, measureFor);
    fittedTitle = oneLine.fits ? oneLine : fitLines(title, TITLE.weight, TITLE.max, TITLE.min, TITLE.step, TITLE.maxLines, width, measureFor);
    if (!fittedTitle.fits) warnings.push({ kind: "overflow" });
    bandHeight = fittedTitle.lines.length * fittedTitle.size * TITLE.lineHeight + 2 * TITLE.padY;
  }

  let sub: { size: number; width: number } | null = null;
  if (subtitle) {
    for (let size = SUBTITLE.max; size >= SUBTITLE.min; size -= 2) {
      const width = measureFor({ weight: SUBTITLE.weight, size })(subtitle);
      sub = { size, width };
      if (width + 2 * SUBTITLE.padX <= SUBTITLE.maxWidth) break;
    }
    if (sub && sub.width + 2 * SUBTITLE.padX > SLIDE_WIDTH) warnings.push({ kind: "overflow" });
  }
  const subHeight = sub ? sub.size + 2 * SUBTITLE.padY : 0;
  bandTop = Math.min(bandTop, SLIDE_HEIGHT - COVER_BAND.bottomMargin - subHeight - bandHeight);

  if (fittedTitle) {
    const { lines, size } = fittedTitle;
    ops.push({ kind: "rect", x: 0, y: bandTop, w: SLIDE_WIDTH, h: bandHeight, color: BAND_COLOR, alpha: COVER_BAND.alpha });
    const font = { weight: TITLE.weight, size };
    const offset = Math.max(3, Math.round(size * 0.03));
    const [front, middle, back] = ACCENT_LAYERS[deck.accent];
    const top = bandTop + TITLE.padY;
    const centre = SLIDE_WIDTH / 2 - offset;
    ops.push(...textLines(lines, top + 3 * offset, size, TITLE.lineHeight, font, centre + 3 * offset, "center", back));
    ops.push(...textLines(lines, top + 2 * offset, size, TITLE.lineHeight, font, centre + 2 * offset, "center", middle));
    ops.push(...textLines(lines, top + offset, size, TITLE.lineHeight, font, centre + offset, "center", front));
    ops.push(...textLines(lines, top, size, TITLE.lineHeight, font, centre, "center"));
  }
  if (sub) {
    const w = Math.min(SLIDE_WIDTH, sub.width + 2 * SUBTITLE.padX);
    const y = bandTop + bandHeight;
    ops.push({ kind: "rect", x: SLIDE_WIDTH - w, y, w, h: subHeight, color: BAND_COLOR, alpha: 1 });
    ops.push({ kind: "text", text: subtitle, x: SLIDE_WIDTH - w / 2, y: baseline(y, subHeight, sub.size), font: { weight: SUBTITLE.weight, size: sub.size }, color: TEXT_COLOR, align: "center" });
  }
  return { ops, warnings };
}

function fitQuote(slide: TextSlide, measureFor: MeasureFor): FittedLines | null {
  const text = upper(slide.quote.trim());
  return text ? fitLines(text, QUOTE.weight, QUOTE.max, QUOTE.min, 2, QUOTE.maxLines, TEXT_WIDTH, measureFor) : null;
}

function roomFor(quote: FittedLines | null, hasBody: boolean): { quoteHeight: number; room: number } {
  const quoteHeight = quote ? quote.lines.length * quote.size * QUOTE.lineHeight : 0;
  return { quoteHeight, room: CONTENT_MAX - quoteHeight - (hasBody && quote ? QUOTE.gap : 0) };
}

/** Height left for the body of a text slide once its pull quote is placed. */
export function bodyRoom(slide: TextSlide, measureFor: MeasureFor): number {
  return roomFor(fitQuote(slide, measureFor), true).room;
}

export function layoutText(slide: TextSlide, deck: Deck, measureFor: MeasureFor): SlideLayout {
  const ops: DrawOp[] = [{ kind: "photo", photo: slidePhoto(deck, slide), ground: GROUND_COLOR }];
  const warnings: SlideWarning[] = [];
  const quote = fitQuote(slide, measureFor);
  if (quote && !quote.fits) warnings.push({ kind: "overflow" });
  const hasBody = bodyParagraphs(slide.body).length > 0;
  const { quoteHeight, room } = roomFor(quote, hasBody);

  let size = slide.size ?? deck.bodySize;
  let set = hasBody ? setBody(slide.body, size, measureFor) : null;
  if (set && slide.size === null) {
    while (bodyHeight(set, size) > room && size > BODY_SIZE_MIN) {
      size -= 1;
      set = setBody(slide.body, size, measureFor);
    }
    if (size < deck.bodySize) warnings.push({ kind: "shrunk", size });
  }
  const textHeight = set ? bodyHeight(set, size) : 0;
  if (set && textHeight > room) warnings.push({ kind: "overflow" });
  if (set?.tooWide.length) warnings.push({ kind: "too-wide", words: set.tooWide });
  if (!set && !quote) return { ops, warnings: [{ kind: "empty" }] };

  const content = textHeight + quoteHeight + (set && quote ? QUOTE.gap : 0);
  const bandHeight = Math.min(SLIDE_HEIGHT, content + 2 * TEXT_BAND.padY);
  const bandTop = slide.band === "top" ? TEXT_BAND.marginY : slide.band === "bottom" ? SLIDE_HEIGHT - TEXT_BAND.marginY - bandHeight : (SLIDE_HEIGHT - bandHeight) / 2;
  ops.push({ kind: "rect", x: 0, y: Math.max(0, bandTop), w: SLIDE_WIDTH, h: bandHeight, color: BAND_COLOR, alpha: TEXT_BAND.alpha });

  let top = bandTop + TEXT_BAND.padY;
  if (set) {
    const font = bodyFont(size);
    const box = size * BODY.lineHeight;
    for (const lines of set.paragraphs) {
      if (!lines.length) continue;
      for (const line of lines) {
        const y = baseline(top, box, size);
        for (const word of line.words) ops.push({ kind: "text", text: word.text, x: TEXT_BAND.padX + word.x, y, font, color: TEXT_COLOR, align: "left" });
        top += box;
      }
      top += size * BODY.paragraphGap;
    }
    top -= size * BODY.paragraphGap;
  }
  if (quote) {
    if (set) top += QUOTE.gap;
    ops.push(...textLines(quote.lines, top, quote.size, QUOTE.lineHeight, { weight: QUOTE.weight, size: quote.size }, SLIDE_WIDTH / 2, "center"));
  }
  return { ops, warnings };
}

export function layoutSlide(slide: Slide, deck: Deck, measureFor: MeasureFor): SlideLayout {
  return slide.kind === "cover" ? layoutCover(slide, deck, measureFor) : layoutText(slide, deck, measureFor);
}
