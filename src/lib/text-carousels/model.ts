import { z } from "zod";

/**
 * Text carousels of the Design studio (owner request, 13 December 2026): a long story split across 4:5 slides for
 * Instagram and Threads. A cover slide carries the title and subtitle; every other slide carries justified body text
 * on a dark band over a photo and, optionally, a large pull quote. The deck is stored as one JSON document per
 * carousel (`design_carousels.deck`); slides are drawn in the browser, so what the editor shows is what is exported.
 */

export const SLIDE_WIDTH = 1080;
export const SLIDE_HEIGHT = 1350;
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

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** `<owner>/<carousel>/<file>.<ext>` inside the private `design-studio-photos` bucket. */
export const UPLOAD_PATH = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|png|webp)$/;
/** The original file of a Pexels photo; size parameters are added when it is drawn. */
export const PEXELS_SRC = /^https:\/\/images\.pexels\.com\/photos\/\d{1,12}\/[A-Za-z0-9._-]{1,160}\.(jpe?g|png)$/;
const PEXELS_PAGE = /^https:\/\/www\.pexels\.com\/[A-Za-z0-9/_%.-]{1,300}$/;

const FocusSchema = z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) });

export const PhotoSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("upload"), path: z.string().regex(UPLOAD_PATH), focus: FocusSchema }),
  z.object({
    kind: z.literal("pexels"),
    id: z.number().int().positive(),
    src: z.string().regex(PEXELS_SRC),
    page: z.string().regex(PEXELS_PAGE),
    photographer: z.string().max(120),
    alt: z.string().max(300),
    focus: FocusSchema,
  }),
]);
export type Photo = z.infer<typeof PhotoSchema>;

const SlideBase = { id: z.string().regex(UUID), photo: PhotoSchema.nullable().optional() };

export const CoverSlideSchema = z.object({
  ...SlideBase,
  kind: z.literal("cover"),
  title: z.string().max(80),
  subtitle: z.string().max(80),
});
export const TextSlideSchema = z.object({
  ...SlideBase,
  kind: z.literal("text"),
  body: z.string().max(MAX_BODY_CHARS),
  quote: z.string().max(200),
  /** A fixed body size for this slide; null follows the deck size and shrinks to fit. */
  size: z.number().int().min(BODY_SIZE_MIN).max(BODY_SIZE_MAX).nullable(),
  band: z.enum(BAND_POSITIONS),
});
export const SlideSchema = z.discriminatedUnion("kind", [CoverSlideSchema, TextSlideSchema]);
export type CoverSlide = z.infer<typeof CoverSlideSchema>;
export type TextSlide = z.infer<typeof TextSlideSchema>;
export type Slide = z.infer<typeof SlideSchema>;

export const DeckSchema = z.object({
  version: z.literal(1),
  /** The photo every slide shows unless the slide has its own (`photo` set) or none (`photo: null`). */
  photo: PhotoSchema.nullable(),
  accent: z.enum(ACCENTS),
  bodySize: z.number().int().min(BODY_SIZE_MIN).max(BODY_SIZE_MAX),
  /** The text as pasted, kept so the slides can be split again. */
  source: z.string().max(MAX_SOURCE_CHARS),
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

/** Every uploaded file the deck still uses, so replaced uploads can be removed from storage. */
export function uploadPaths(deck: Deck): Set<string> {
  const paths = new Set<string>();
  const add = (photo: Photo | null | undefined) => { if (photo?.kind === "upload") paths.add(photo.path); };
  add(deck.photo);
  for (const slide of deck.slides) add(slide.photo);
  return paths;
}

/** Plain text of a slide for the canvas's accessible name and the slide list. */
export function slideText(slide: Slide): string {
  const parts = slide.kind === "cover" ? [slide.title, slide.subtitle] : [slide.body, slide.quote];
  // Each part ends a sentence for a screen reader, without doubling punctuation the owner already wrote.
  return parts.map((part) => part.trim()).filter(Boolean).map((part, index, all) => (index < all.length - 1 && !/[.!?…:]$/u.test(part) ? `${part}.` : part)).join(" ");
}

export function parseDeck(value: unknown): Deck | null {
  const parsed = DeckSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}
