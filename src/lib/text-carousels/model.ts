import { z } from "zod";
import { BODY_FONTS, TITLE_FONTS } from "./fonts";
import { plainText } from "./inline";

/**
 * Text carousels of the Design studio (owner request, 13 December 2026): a long story split across slides for
 * Instagram and Threads. A cover slide carries the title and subtitle; a text slide carries formatted body text on a
 * band over a photo and, optionally, a large pull quote; a closing slide, always the last, shows the book and
 * audiobook covers and the shops that sell them. The deck is stored as one JSON document per carousel
 * (`design_carousels.deck`); slides are drawn in the browser, so what the editor shows is what is exported.
 */

export const SLIDE_WIDTH = 1080;
/** Height of the default 4:5 slide. */
export const SLIDE_HEIGHT = 1350;
/** Slide shapes Instagram and Threads show without cropping: portrait 4:5, the taller 3:4 and square. */
export const FORMATS = ["4:5", "3:4", "1:1"] as const;
export type Format = (typeof FORMATS)[number];
export const FORMAT_HEIGHTS: Record<Format, number> = { "4:5": 1350, "3:4": 1440, "1:1": 1080 };
/** Instagram and Threads both take at most 20 pictures in one carousel. */
export const MAX_SLIDES = 20;
export const MAX_SOURCE_CHARS = 20_000;
export const MAX_BODY_CHARS = 2_000;
export const BODY_SIZE_MIN = 22;
export const BODY_SIZE_MAX = 44;
export const BODY_SIZE_DEFAULT = 36;

export const ACCENTS = ["amber", "red", "teal", "violet"] as const;
export type Accent = (typeof ACCENTS)[number];
export const BAND_POSITIONS = ["center", "top", "bottom"] as const;
export type BandPosition = (typeof BAND_POSITIONS)[number];
export const ALIGNS = ["justify", "left", "center", "right"] as const;
export type Align = (typeof ALIGNS)[number];
export const LINE_HEIGHT_MIN = 1.1;
export const LINE_HEIGHT_MAX = 2;
export const TITLE_SIZE_MIN = 72;
export const TITLE_SIZE_MAX = 260;
export const MAX_LIBRARY = 40;
const HEX = z.string().regex(/^#[0-9a-f]{6}$/i);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** `<owner>/<carousel>/<file>.<ext>` inside the private `design-studio-photos` bucket. */
export const UPLOAD_PATH = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|png|webp)$/;
/** The original file of a Pexels photo; size parameters are added when it is drawn. */
export const PEXELS_SRC = /^https:\/\/images\.pexels\.com\/photos\/\d{1,12}\/[A-Za-z0-9._-]{1,160}\.(jpe?g|png)$/;
const PEXELS_PAGE = /^https:\/\/www\.pexels\.com\/[A-Za-z0-9/_%.-]{1,300}$/;

const FocusSchema = z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) });
/** How a photo is drawn: zoomed in around its focus, darkened under a black veil, blurred, or in greys. */
const Adjustments = {
  zoom: z.number().min(1).max(3).optional(),
  darken: z.number().min(0).max(0.85).optional(),
  blur: z.number().min(0).max(24).optional(),
  gray: z.boolean().optional(),
};

export const PhotoSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("upload"), path: z.string().regex(UPLOAD_PATH), focus: FocusSchema, ...Adjustments }),
  z.object({
    kind: z.literal("pexels"),
    id: z.number().int().positive(),
    src: z.string().regex(PEXELS_SRC),
    page: z.string().regex(PEXELS_PAGE),
    photographer: z.string().max(120),
    alt: z.string().max(300),
    focus: FocusSchema,
    ...Adjustments,
  }),
]);
export type Photo = z.infer<typeof PhotoSchema>;

/** How the text of a text slide looks. The deck holds the defaults; a slide may override any of them. */
export const TextStyleSchema = z.object({
  bodyFont: z.enum(BODY_FONTS),
  align: z.enum(ALIGNS),
  lineHeight: z.number().min(LINE_HEIGHT_MIN).max(LINE_HEIGHT_MAX),
  uppercase: z.boolean(),
  textColor: HEX,
  /** Colour of ==highlighted== words and, when chosen, of the pull quote; null follows the title shadow colour. */
  markColor: HEX.nullable(),
  bandColor: HEX,
  bandOpacity: z.number().min(0).max(1),
  quoteColor: z.enum(["text", "mark"]),
  /** ==Highlighted== words in colour, or dark on a box of the highlight colour (the marker look). */
  markStyle: z.enum(["text", "box"]),
});
export type TextStyle = z.infer<typeof TextStyleSchema>;
export const DEFAULT_TEXT_STYLE: TextStyle = {
  bodyFont: "figtree",
  align: "justify",
  lineHeight: 1.42,
  uppercase: false,
  textColor: "#ffffff",
  markColor: null,
  bandColor: "#1d1b29",
  bandOpacity: 0.9,
  quoteColor: "text",
  markStyle: "text",
};

export const DeckStyleSchema = TextStyleSchema.extend({
  titleFont: z.enum(TITLE_FONTS),
  /** "2/7" in the corner of every slide but the cover. */
  numbering: z.boolean(),
  /** An @handle or a short signature at the bottom of every slide. */
  handle: z.string().max(40),
  /** An arrow on the right edge of the cover that says there is more to swipe. */
  swipe: z.boolean(),
});
export type DeckStyle = z.infer<typeof DeckStyleSchema>;
export const DEFAULT_DECK_STYLE: DeckStyle = { ...DEFAULT_TEXT_STYLE, titleFont: "figtree", numbering: false, handle: "", swipe: false };
/** Instagram cuts captions at 2,200 characters; Threads at 500. */
export const CAPTION_MAX = 2_200;
export const THREADS_CAPTION_MAX = 500;

/** How the cover looks; unset fields follow the deck. */
export const CoverStyleSchema = z.object({
  titleFont: z.enum(TITLE_FONTS),
  textColor: HEX,
  bandColor: HEX,
  bandOpacity: z.number().min(0).max(1),
  /** The title is set in capitals unless this is false. */
  uppercase: z.boolean(),
});
export type CoverStyle = z.infer<typeof CoverStyleSchema>;

const SlideBase = {
  id: z.string().regex(UUID),
  photo: PhotoSchema.nullable().optional(),
  /** Kept in the editor but left out of downloads and sharing. */
  hidden: z.boolean().optional(),
};

export const CoverSlideSchema = z.object({
  ...SlideBase,
  kind: z.literal("cover"),
  title: z.string().max(80),
  subtitle: z.string().max(80),
  /** A fixed title size; unset or null fits the title to the slide. */
  titleSize: z.number().int().min(TITLE_SIZE_MIN).max(TITLE_SIZE_MAX).nullable().optional(),
  /** Where the title band sits; unset is the lower part of the slide. */
  band: z.enum(BAND_POSITIONS).optional(),
  style: CoverStyleSchema.partial().optional(),
});
export const TextSlideSchema = z.object({
  ...SlideBase,
  kind: z.literal("text"),
  body: z.string().max(MAX_BODY_CHARS),
  quote: z.string().max(200),
  /** A fixed body size for this slide; null follows the deck size and shrinks to fit. */
  size: z.number().int().min(BODY_SIZE_MIN).max(BODY_SIZE_MAX).nullable(),
  band: z.enum(BAND_POSITIONS),
  style: TextStyleSchema.partial().optional(),
  /**
   * True when the body starts in the middle of a paragraph that began on the text slide before it. Joining the two
   * slides again (merge, moving overflow, splitting the text again) then takes a space, not a paragraph break. It
   * does not change how the slide is drawn. Decks saved before this field have none and behave as before.
   */
  continues: z.boolean().optional(),
});

export const MAX_LOGOS = 12;
export const CLOSING_HEADING_MAX = 80;
export const CLOSING_CAPTION_MAX = 120;
/** The three texts of the closing slide, top to bottom: over the covers, under them and under the logos. */
export const CLOSING_TEXTS = ["heading", "caption", "footer"] as const;
export type ClosingPart = (typeof CLOSING_TEXTS)[number];
/** A closing text's font size is 0.6 to 1.6 times the size the layout gives it. */
export const CLOSING_SCALE_MIN = 0.6;
export const CLOSING_SCALE_MAX = 1.6;
/**
 * A stored shift is at most the slide's width either way. The layout stops a cover at the side margins, and a
 * narrow cover beside a wide one can travel further than half the slide, so the limit only refuses nonsense.
 */
export const COVER_SHIFT_MAX = SLIDE_WIDTH;
export const LOGO_NAME_MAX = 40;
/**
 * Characters that take no room on a slide: soft hyphen, zero-width space, joiners, direction marks, word joiner and
 * byte order mark. Global, so use it only to remove them.
 */
export const INVISIBLE_CHARACTERS = /[\u00AD\u200B-\u200F\u2060\uFEFF]/gu;
/** The longer side of a stored cover or logo can be at most this many pixels. */
export const PICTURE_SIDE_MAX = 4096;
/** The two covers of the closing slide. */
export const CLOSING_COVERS = ["book", "audiobook"] as const;
export type ClosingCover = (typeof CLOSING_COVERS)[number];

/** A picture the closing slide shows whole and never crops: a cover or a logo. Width and height are the stored file's. */
export const PictureSchema = z.object({
  path: z.string().regex(UPLOAD_PATH),
  width: z.number().int().min(1).max(PICTURE_SIDE_MAX),
  height: z.number().int().min(1).max(PICTURE_SIDE_MAX),
  /**
   * True for a PNG with see-through parts, such as a book cut out of its plain backdrop. Such a picture is drawn
   * once, with a shadow that follows its shape, and without rounded corners or an edge line.
   */
  alpha: z.boolean().optional(),
});
export type Picture = z.infer<typeof PictureSchema>;

/** A shop or app on the closing slide: its name, and the logo file the owner uploaded, if any. */
export const LogoSchema = z.object({
  /** At least one character that shows: not a space and not one of INVISIBLE_CHARACTERS. */
  name: z.string().max(LOGO_NAME_MAX).regex(/[^\s\u00AD\u200B-\u200F\u2060\uFEFF]/u),
  picture: PictureSchema.optional(),
});
export type Logo = z.infer<typeof LogoSchema>;

/**
 * Where the closing slide's background comes from: drawn from a palette ("generated"), the slide's photo under a
 * veil of the band colour ("photo"), or the band colour alone ("plain").
 */
export const BACKGROUND_KINDS = ["generated", "photo", "plain"] as const;
export type BackgroundKind = (typeof BACKGROUND_KINDS)[number];
/**
 * How a generated background is drawn: a glow behind the covers, a linear gradient, soft blobs of colour, the
 * cover blurred over the whole slide, or one colour.
 */
export const BACKGROUND_STYLES = ["glow", "linear", "mist", "blur", "solid"] as const;
export type BackgroundStyle = (typeof BACKGROUND_STYLES)[number];
export const MAX_PALETTE = 5;
/** "Other colours" steps the variant up to this number and then starts again at 0. */
export const BACKGROUND_VARIANT_MAX = 999;

/** Colours taken from the covers, most used first. */
export const PaletteSchema = z.array(HEX).max(MAX_PALETTE);
export type Palette = z.infer<typeof PaletteSchema>;

/**
 * The closing slide's background. Style, palette and variant stay stored while the photo or the band colour is
 * chosen, so going back to a generated background brings the same one back.
 */
export const ClosingBackgroundSchema = z.object({
  kind: z.enum(BACKGROUND_KINDS),
  style: z.enum(BACKGROUND_STYLES),
  /**
   * Taken in the browser from the covers when one is set, so the layout stays pure and a download draws what the
   * preview shows. Empty while there is no cover: the carousel's band colour and accent stand in.
   */
  palette: PaletteSchema,
  /** Another angle, order or place of the colours, for the same palette. */
  variant: z.number().int().min(0).max(BACKGROUND_VARIANT_MAX),
});
export type ClosingBackground = z.infer<typeof ClosingBackgroundSchema>;
/** A new closing slide's background: a glow, in the carousel's colours until a cover gives its own. */
export const DEFAULT_CLOSING_BACKGROUND: Readonly<ClosingBackground> = { kind: "generated", style: "glow", palette: [], variant: 0 };

const TextScale = z.number().min(CLOSING_SCALE_MIN).max(CLOSING_SCALE_MAX).optional();
const CoverShift = z.number().int().min(-COVER_SHIFT_MAX).max(COVER_SHIFT_MAX).optional();

/**
 * The last slide (owner request, 13 December 2026): the book cover and the audiobook cover, a line under them, the
 * shops and apps that sell them and a line under those. It stays last in the carousel.
 */
export const ClosingSlideSchema = z.object({
  ...SlideBase,
  kind: z.literal("closing"),
  heading: z.string().max(CLOSING_HEADING_MAX),
  /** The line under the covers, such as who wrote the book and who reads it. */
  caption: z.string().max(CLOSING_CAPTION_MAX),
  /**
   * The line under the logos, such as "Available on all platforms". A slide saved before it has none: its line
   * under the covers then keeps the size it was drawn at.
   */
  footer: z.string().max(CLOSING_CAPTION_MAX).optional(),
  /** Font size of each text times the layout's own; unset is 1. */
  headingScale: TextScale,
  captionScale: TextScale,
  footerScale: TextScale,
  book: PictureSchema.nullable(),
  audiobook: PictureSchema.nullable(),
  /** How far each cover moves right (or left, below 0) in slide pixels; unset is 0. A missing cover ignores it. */
  bookShift: CoverShift,
  audiobookShift: CoverShift,
  logos: z.array(LogoSchema).max(MAX_LOGOS),
  /** Logos sit on white plates; off for white logos made for a dark ground. */
  plates: z.boolean(),
  background: ClosingBackgroundSchema,
});

export const SlideSchema = z.discriminatedUnion("kind", [CoverSlideSchema, TextSlideSchema, ClosingSlideSchema]);
export type CoverSlide = z.infer<typeof CoverSlideSchema>;
export type TextSlide = z.infer<typeof TextSlideSchema>;
export type ClosingSlide = z.infer<typeof ClosingSlideSchema>;
export type Slide = z.infer<typeof SlideSchema>;

export const DeckSchema = z.object({
  version: z.literal(1),
  format: z.enum(FORMATS).default("4:5"),
  /** The photo every slide shows unless the slide has its own (`photo` set) or none (`photo: null`). */
  photo: PhotoSchema.nullable(),
  /** Photos uploaded or picked for this carousel, ready to put on any slide. */
  library: z.array(PhotoSchema).max(MAX_LIBRARY).default([]),
  accent: z.enum(ACCENTS),
  style: DeckStyleSchema.default(DEFAULT_DECK_STYLE),
  bodySize: z.number().int().min(BODY_SIZE_MIN).max(BODY_SIZE_MAX),
  /**
   * The text size the owner asked for, kept only while a split has set the text smaller than that: for a low
   * number of slides, or for a story too long for the slide limit. The next split asks for it again, and a size
   * set by hand takes it away. Decks saved before this field have none and split at `bodySize`, as before.
   */
  askedSize: z.number().int().min(BODY_SIZE_MIN).max(BODY_SIZE_MAX).optional(),
  /** The text as pasted, kept so the slides can be split again. */
  source: z.string().max(MAX_SOURCE_CHARS),
  /** The post's caption, written next to the slides and saved with the downloads. */
  caption: z.string().max(CAPTION_MAX).default(""),
  slides: z.array(SlideSchema).min(1).max(MAX_SLIDES),
});
export type Deck = z.infer<typeof DeckSchema>;

export type Carousel = { id: string; title: string; deck: Deck; updatedAt: string };

export function newId(): string {
  return globalThis.crypto.randomUUID();
}

export function emptyTextSlide(body = ""): TextSlide {
  return { id: newId(), kind: "text", body, quote: "", size: null, band: "center" };
}

export function coverSlide(title: string, subtitle: string): CoverSlide {
  return { id: newId(), kind: "cover", title, subtitle };
}

/** The photo a slide shows: its own, none, or the deck's. */
export function slidePhoto(deck: Deck, slide: Slide): Photo | null {
  return slide.photo === undefined ? deck.photo : slide.photo;
}

/** Every picture a closing slide shows: covers first, then logo files. Other slides have none. */
export function closingPictures(slide: Slide): Picture[] {
  if (slide.kind !== "closing") return [];
  return [slide.book, slide.audiobook, ...slide.logos.map((logo) => logo.picture)].filter((picture): picture is Picture => Boolean(picture));
}

/** A picture in the shape the photo cache loads: an upload, never cropped or adjusted. */
export function picturePhoto(picture: Picture): Photo {
  return { kind: "upload", path: picture.path, focus: { x: 0.5, y: 0.5 } };
}

/**
 * The key a loaded picture is found by, the same as `photoKey(picturePhoto(picture))` in canvas.ts. It lives here
 * so closing.ts and canvas.ts do not import each other.
 */
export function pictureKey(picture: Picture): string {
  return `upload:${picture.path}`;
}

/** Every uploaded file the deck still uses, so replaced uploads can be removed from storage. */
export function uploadPaths(deck: Deck): Set<string> {
  const paths = new Set<string>();
  const add = (photo: Photo | null | undefined) => { if (photo?.kind === "upload") paths.add(photo.path); };
  add(deck.photo);
  for (const photo of deck.library) add(photo);
  for (const slide of deck.slides) {
    add(slide.photo);
    // Covers and logo files are uploads too: without them here, closing the editor would delete them.
    for (const picture of closingPictures(slide)) paths.add(picture.path);
  }
  return paths;
}

/** Plain text of a slide for the canvas's accessible name and the slide list. */
export function slideText(slide: Slide): string {
  const parts =
    slide.kind === "cover"
      ? [slide.title, slide.subtitle]
      : slide.kind === "closing"
        ? [slide.heading, slide.caption, slide.logos.map((logo) => logo.name.trim()).join(", "), slide.footer ?? ""]
        : [plainText(slide.body), plainText(slide.quote)];
  // Each part ends a sentence for a screen reader, without doubling punctuation the owner already wrote.
  return parts.map((part) => part.trim()).filter(Boolean).map((part, index, all) => (index < all.length - 1 && !/[.!?…:]$/u.test(part) ? `${part}.` : part)).join(" ");
}

export function slideHeight(deck: Pick<Deck, "format">): number {
  return FORMAT_HEIGHTS[deck.format];
}

/** The text style of a text slide: the deck's, with the slide's own choices on top. */
export function textStyle(deck: Deck, slide?: Slide): TextStyle {
  const base: TextStyle = {
    bodyFont: deck.style.bodyFont,
    align: deck.style.align,
    lineHeight: deck.style.lineHeight,
    uppercase: deck.style.uppercase,
    textColor: deck.style.textColor,
    markColor: deck.style.markColor,
    bandColor: deck.style.bandColor,
    bandOpacity: deck.style.bandOpacity,
    quoteColor: deck.style.quoteColor,
    markStyle: deck.style.markStyle,
  };
  return slide?.kind === "text" && slide.style ? { ...base, ...definedOnly(slide.style) } : base;
}

/**
 * The cover's look: its own choices, else the deck's title face and band, capitals unless turned off. The band
 * takes the deck's colour and opacity, so the cover and the text slides match until the cover gets its own.
 */
export function coverStyle(deck: Deck, slide: CoverSlide): CoverStyle {
  return { titleFont: deck.style.titleFont, textColor: "#ffffff", bandColor: deck.style.bandColor, bandOpacity: deck.style.bandOpacity, uppercase: true, ...definedOnly(slide.style ?? {}) };
}

function definedOnly<T extends object>(value: Partial<T>): Partial<T> {
  return Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined)) as Partial<T>;
}

/** Same photo file, whatever its crop or adjustments. */
export function samePhoto(a: Photo | null | undefined, b: Photo | null | undefined): boolean {
  if (!a || !b) return false;
  return a.kind === "upload" ? b.kind === "upload" && a.path === b.path : b.kind === "pexels" && a.src === b.src;
}

/** The message of a save refused because the stored carousel is no longer the version the editor started from. */
export const CHANGED_ELSEWHERE = "carousel-changed-elsewhere";

export function parseDeck(value: unknown): Deck | null {
  const parsed = DeckSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}
