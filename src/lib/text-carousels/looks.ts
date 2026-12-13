import { styleSlides } from "./deck";
import { ACCENT_LAYERS } from "./layout";
import { coverStyle, DEFAULT_DECK_STYLE, DEFAULT_TEXT_STYLE, type Accent, type CoverSlide, type Deck, type DeckStyle, type TextSlide, type TextStyle } from "./model";

/**
 * Ready-made looks of a text carousel, and how far a change of look reaches. A look is what the owner otherwise
 * sets with about ten controls: the faces, the alignment and line spacing, the text, band and highlight colours,
 * the highlight style and the title shadow. Pure functions, shared by the editor and the tests.
 */

export const LOOK_IDS = ["classic", "editorial", "paper", "contrast", "clean", "night", "forest"] as const;
export type LookId = (typeof LOOK_IDS)[number];
/** The title shadow and the style fields one look sets. The handle, slide numbers and swipe arrow are not part of a look. */
export type LookPreset = { id: LookId; accent: Accent; style: Partial<DeckStyle> };

type LookStyle = TextStyle & Pick<DeckStyle, "titleFont">;
const BASE: LookStyle = { ...DEFAULT_TEXT_STYLE, titleFont: DEFAULT_DECK_STYLE.titleFont };

/** Every look sets the same fields, so choosing one after another leaves nothing of the earlier look behind. */
function look(id: LookId, accent: Accent, style: Partial<LookStyle> = {}): LookPreset {
  return { id, accent, style: { ...BASE, ...style } };
}

/**
 * The looks on offer, the carousel default first. Colours come from the swatches of the Look tab and from the
 * title shadow layers; the text always reads clearly on its band, and so do highlighted words.
 */
export const LOOK_PRESETS: readonly LookPreset[] = [
  look("classic", "amber"),
  look("editorial", "amber", { bodyFont: "source-serif-4", titleFont: "petrona", align: "left", lineHeight: 1.5, textColor: "#f5efe6", bandColor: "#000000", bandOpacity: 0.86, quoteColor: "mark" }),
  look("paper", "red", { bodyFont: "literata", titleFont: "literata", align: "left", lineHeight: 1.5, textColor: "#111111", markColor: "#6e1d1a", bandColor: "#f5efe6", bandOpacity: 0.94, quoteColor: "mark" }),
  look("contrast", "amber", { bodyFont: "archivo", titleFont: "anton", align: "left", lineHeight: 1.36, markColor: "#ffe14d", markStyle: "box", bandColor: "#000000", bandOpacity: 0.92, quoteColor: "mark" }),
  look("clean", "violet", { bodyFont: "inter", titleFont: "outfit", align: "left", lineHeight: 1.46, textColor: "#111111", markColor: "#3b2370", markStyle: "box", bandColor: "#ffffff", bandOpacity: 0.94 }),
  look("night", "violet", { bodyFont: "outfit", titleFont: "outfit", lineHeight: 1.4, bandColor: "#3b2370" }),
  look("forest", "teal", { bodyFont: "space-grotesk", titleFont: "barlow-condensed", align: "left", lineHeight: 1.44, textColor: "#f5efe6", bandColor: "#114c46", quoteColor: "mark" }),
];

/** The colour of highlighted words in a look: its own, else the front layer of its title shadow. */
export function lookMarkColor(preset: LookPreset): string {
  return preset.style.markColor ?? ACCENT_LAYERS[preset.accent][0];
}

function luminance(hex: string): number {
  const channel = (at: number) => {
    const value = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

/** WCAG contrast of two `#rrggbb` colours: 1 for the same colour, 21 for black on white. */
export function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

/** Below this a cover title is hard to read on its band (the WCAG minimum for large text). */
const TITLE_CONTRAST = 3;

function sameValue(a: unknown, b: unknown): boolean {
  if (typeof a === "string" && typeof b === "string") return a.toLowerCase() === b.toLowerCase();
  if (typeof a === "number" && typeof b === "number") return Math.abs(a - b) < 1e-6;
  return a === b;
}

function defined<T extends object>(value: Partial<T>): Partial<T> {
  return Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined)) as Partial<T>;
}

/** Whether the carousel's own look is this one. Slides with their own look do not count. */
export function lookMatches(deck: Deck, preset: LookPreset): boolean {
  if (deck.accent !== preset.accent) return false;
  const style = defined(preset.style);
  return (Object.keys(style) as Array<keyof DeckStyle>).every((key) => sameValue(deck.style[key], style[key]));
}

/**
 * A cover title follows the carousel's band colour but keeps its own text colour (white unless chosen), so a light
 * band would leave it unreadable. A cover on the carousel's band whose title no longer reads goes back to white
 * when white reads, else takes the look's text colour. A title colour that still reads is left alone.
 */
function readableCover(deck: Deck, cover: CoverSlide): CoverSlide {
  if (cover.style?.bandColor !== undefined) return cover;
  const reads = (slide: CoverSlide) => {
    const { textColor, bandColor } = coverStyle(deck, slide);
    return contrast(textColor, bandColor) >= TITLE_CONTRAST;
  };
  if (reads(cover)) return cover;
  const style = { ...cover.style };
  delete style.textColor;
  const plain: CoverSlide = { ...cover };
  if (Object.keys(style).length) plain.style = style;
  else delete plain.style;
  return reads(plain) ? plain : { ...cover, style: { ...style, textColor: deck.style.textColor } };
}

/**
 * Gives the carousel a look: its title shadow and every style field of the look. The handle, slide numbers and
 * swipe arrow stay, and so does every slide's own look; only a cover title that the new band would make
 * unreadable changes colour. Returns the same deck when nothing changes, so no Undo step is recorded.
 */
export function applyLook(deck: Deck, preset: LookPreset): Deck {
  const next: Deck = { ...deck, accent: preset.accent, style: { ...deck.style, ...defined(preset.style) } };
  const slides = deck.slides.map((slide) => (slide.kind === "cover" ? readableCover(next, slide) : slide));
  const touched = slides.some((slide, index) => slide !== deck.slides[index]);
  if (!touched && lookMatches(deck, preset)) return deck;
  return touched ? { ...next, slides } : next;
}

/** Where a change of look applies: the slide being edited, that slide and the ticked ones, or the whole carousel. */
export type LookScope = "slide" | "selected" | "all";

function withoutKeys(slide: TextSlide, keys: ReadonlyArray<keyof TextStyle>): TextSlide {
  const own = slide.style;
  if (!own || !keys.some((key) => key in own)) return slide;
  const style = { ...own };
  for (const key of keys) delete style[key];
  const next: TextSlide = { ...slide };
  if (Object.keys(style).length) next.style = style;
  else delete next.style;
  return next;
}

/**
 * Changes the look of the whole carousel: the change becomes the carousel's own and every text slide drops its
 * own value of the same fields, so all of them follow. Other fields a slide set for itself stay. `undefined` in
 * the change only drops the slides' own values. The cover has its own look and is not touched.
 */
export function styleAll(deck: Deck, change: Partial<TextStyle>): Deck {
  const keys = Object.keys(change) as Array<keyof TextStyle>;
  if (!keys.length) return deck;
  return {
    ...deck,
    style: { ...deck.style, ...defined(change) },
    slides: deck.slides.map((slide) => (slide.kind === "text" ? withoutKeys(slide, keys) : slide)),
  };
}

/** Changes the look where the scope says. "selected" is the slide being edited together with the ticked ones. */
export function styleInScope(deck: Deck, scope: LookScope, slideId: string, selected: ReadonlyArray<string>, change: Partial<TextStyle>): Deck {
  if (scope === "all") return styleAll(deck, change);
  return styleSlides(deck, scope === "selected" ? [...new Set([slideId, ...selected])] : [slideId], change);
}

/** How many text slides have a look of their own, which a carousel look does not reach. */
export function ownLookCount(deck: Deck): number {
  return deck.slides.filter((slide) => slide.kind === "text" && slide.style && Object.keys(slide.style).length > 0).length;
}

/** Lets every text slide follow the carousel's look again. Their own size and band place stay. */
export function resetOwnLooks(deck: Deck): Deck {
  if (!deck.slides.some((slide) => slide.kind === "text" && slide.style !== undefined)) return deck;
  return {
    ...deck,
    slides: deck.slides.map((slide) => {
      if (slide.kind !== "text" || slide.style === undefined) return slide;
      const next: TextSlide = { ...slide };
      delete next.style;
      return next;
    }),
  };
}
