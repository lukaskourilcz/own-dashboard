import { DNESKAI_EMPHASIS_PALETTE } from "./dneskai-palette";
import { z } from "zod";

/**
 * The DNESKAi slide contract shared by generation (#116), revisions and approval (#118), rendering (#117)
 * and the review UI (#119). It mirrors the input of `renderDneskaiSlide` in the slide engine (`src/lib/carousel-studio`)
 * (quorum#603): one entry per slide, images referenced by the sha256 of the stored source bytes, never by URL,
 * so an approval binds the exact pictures and crops and a renewed delivery link changes nothing.
 */
export const DNESKAI_SLIDES_VERSION = "dneskai-slides/1";

export const DNESKAI_SLIDE_TYPES = ["cover-photo", "figure", "split", "statement", "sources", "single"] as const;
export const DneskaiSlideTypeSchema = z.enum(DNESKAI_SLIDE_TYPES);
export type DneskaiSlideType = z.infer<typeof DneskaiSlideTypeSchema>;

/**
 * The six DNESKAi kits (quorum `studio/src/dneskai-kits`). A deck names its kit only when it is not `editorial`:
 * a deck without `kit` is drawn in editorial, so every deck saved before kits existed keeps its hash.
 */
export const DNESKAI_KIT_IDS = ["editorial", "bold", "explainer", "magazine", "ticker", "spotlight", "plakat", "videofirst"] as const;
export const DneskaiKitIdSchema = z.enum(DNESKAI_KIT_IDS);
export type DneskaiKitId = z.infer<typeof DneskaiKitIdSchema>;
export const DNESKAI_EDITORIAL_KIT: DneskaiKitId = "editorial";
/**
 * The kits the slide engine (src/lib/carousel-studio) registers and so can draw and fit. Browser-safe, so the Lab can
 * offer exactly these; `tests/lib/carousel-studio-vendor.test.ts` holds it to the vendored registry.
 */
// `videofirst` stays a known id so published history still parses; it is no longer drawn (owner, 9 November 2026).
export const DNESKAI_RENDERABLE_KIT_IDS: readonly DneskaiKitId[] = ["editorial", "bold", "explainer", "magazine", "ticker", "spotlight", "plakat"];
/**
 * Owner decision, 8 November 2026 (replacing Spotlight-only of 6 November; Video-first dropped the same evening, so
 * only two styles remain): every generated DNESKAi post is drawn in one of these styles, picked at random with equal odds and stored in the deck's `kit`, so a re-render keeps it. The
 * Lab offers the same kits for a switch. Decks saved in another kit keep it until the owner switches them; the studio
 * still draws every kit so those decks keep rendering.
 */
export const DNESKAI_GENERATION_KITS: readonly DneskaiKitId[] = ["spotlight", "plakat"];
/** The first generation kit, kept for callers that need one default. */
export const DNESKAI_GENERATION_KIT: DneskaiKitId = "spotlight";
export const DNESKAI_OFFERED_KIT_IDS: readonly DneskaiKitId[] = DNESKAI_GENERATION_KITS;
/**
 * One generation kit for a post, uniformly spread over the kits and stable for the same post: a 32-bit FNV-1a hash of
 * `seed` (the post's title and headlines) picks it, so regenerating the same copy keeps its style and the tests know it.
 */
export function dneskaiGenerationKit(seed: string): DneskaiKitId {
  let hash = 0x811c9dc5;
  for (const char of seed) { hash ^= char.codePointAt(0)!; hash = Math.imul(hash, 0x01000193) >>> 0; }
  return DNESKAI_GENERATION_KITS[hash % DNESKAI_GENERATION_KITS.length]!;
}
/** The kit a deck is drawn in. */
export const dneskaiKitOf = (deck: { kit?: DneskaiKitId } | null | undefined): DneskaiKitId => deck?.kit ?? DNESKAI_EDITORIAL_KIT;

/** Statement slides take `accent | ink`; a single-image post takes `photo | type`. */
export const DneskaiSlideVariantSchema = z.enum(["accent", "ink", "photo", "type"]);

const sha256 = z.string().regex(/^[a-f0-9]{64}$/);
const unit = z.number().min(0).max(1);

/** Same shape as the studio's ImageCrop without its optional assetSha256 (the slide image carries it). */
export const DneskaiImageCropSchema = z.strictObject({
  focal: z.strictObject({ x: unit, y: unit }),
  zoom: z.number().min(1).max(4).optional(),
  fit: z.enum(["cover", "contain"]).optional(),
});
export type DneskaiImageCrop = z.infer<typeof DneskaiImageCropSchema>;

export const DneskaiSlideImageSchema = z.strictObject({
  slot: z.string().regex(/^image-[1-9]$/),
  /** sha256 of the stored source bytes in `marketing_media_assets` (#114). */
  assetSha256: sha256,
  crop: DneskaiImageCropSchema.optional(),
});
export type DneskaiSlideImage = z.infer<typeof DneskaiSlideImageSchema>;

/**
 * The owner's hand placement of a slide's words in the Design Studio (7 November 2026): a frame per field in master
 * pixels (1080 × 1350), drawn by the slide engine's `applyDneskaiBoxes`. Absent: the kit's own layout.
 */
export const DneskaiBoxSchema = z.strictObject({
  x: z.number().int().min(0).max(1080), y: z.number().int().min(0).max(1350), w: z.number().int().min(80).max(1080),
  size: z.number().int().min(16).max(200), align: z.enum(['left', 'center', 'right']),
});
export type DneskaiBox = z.infer<typeof DneskaiBoxSchema>;
export const DNESKAI_EDITABLE_FIELDS = ['headline', 'body', 'kicker'] as const;
export type DneskaiEditableField = (typeof DNESKAI_EDITABLE_FIELDS)[number];
export const DneskaiSlideLayoutSchema = z.strictObject({ headline: DneskaiBoxSchema.optional(), body: DneskaiBoxSchema.optional(), kicker: DneskaiBoxSchema.optional() });
export type DneskaiSlideLayout = z.infer<typeof DneskaiSlideLayoutSchema>;

export const DneskaiSlideSchema = z.strictObject({
  type: DneskaiSlideTypeSchema,
  variant: DneskaiSlideVariantSchema.optional(),
  headline: z.string().max(200),
  body: z.string().max(700).optional(),
  kicker: z.string().max(80).optional(),
  credit: z.string().max(120).optional(),
  /** A series post's cover: its label and running number ("Slovník AI #3", 8 November 2026). Code writes it, never the model. */
  series: z.string().min(1).max(60).optional(),
  sources: z.array(z.string().min(1).max(240)).max(4).optional(),
  images: z.array(DneskaiSlideImageSchema).max(4),
  alt: z.string().min(1).max(1000),
  layout: DneskaiSlideLayoutSchema.optional(),
}).superRefine((slide, context) => {
  const slots = slide.images.map((image) => image.slot);
  if (new Set(slots).size !== slots.length) context.addIssue({ code: "custom", message: "image slots must be distinct", path: ["images"] });
  if (slide.type !== "sources" && !slide.headline.trim()) context.addIssue({ code: "custom", message: "headline required", path: ["headline"] });
  if (slide.type === "sources" && !(slide.sources?.length)) context.addIssue({ code: "custom", message: "sources slide needs sources", path: ["sources"] });
  if (slide.variant && slide.type === "statement" && !["accent", "ink"].includes(slide.variant)) context.addIssue({ code: "custom", message: "statement variant must be accent or ink", path: ["variant"] });
  if (slide.variant && slide.type === "single" && !["photo", "type"].includes(slide.variant)) context.addIssue({ code: "custom", message: "single variant must be photo or type", path: ["variant"] });
  if (slide.variant && !["statement", "single"].includes(slide.type)) context.addIssue({ code: "custom", message: "only statement and single slides take a variant", path: ["variant"] });
  if (slide.series !== undefined && slide.type !== "cover-photo") context.addIssue({ code: "custom", message: "only a cover carries a series line", path: ["series"] });
});
export type DneskaiSlide = z.infer<typeof DneskaiSlideSchema>;

const DNESKAI_EMPHASIS_HEX_VALUES = DNESKAI_EMPHASIS_PALETTE.map((entry) => entry.hex) as [typeof DNESKAI_EMPHASIS_PALETTE[number]["hex"], ...typeof DNESKAI_EMPHASIS_PALETTE[number]["hex"][]];
export const DneskaiEmphasisSchema = z.enum(DNESKAI_EMPHASIS_HEX_VALUES);
export const DneskaiDeckSchema = z.strictObject({
  schemaVersion: z.literal(DNESKAI_SLIDES_VERSION),
  format: z.enum(["carousel", "single-image"]),
  /** Absent means editorial; editorial is never written, so one deck has one hash. */
  kit: DneskaiKitIdSchema.exclude(["editorial"]).optional(),
  /** The post's key-word colour from `DNESKAI_EMPHASIS_PALETTE` (owner request, 8 November 2026); absent: the kit's own. */
  emphasis: DneskaiEmphasisSchema.optional(),
  /** The post's Threads topic as people write the name (owner, 8 November 2026): `FioBanka`, `OpenAI`. */
  topic: z.string().regex(/^[\p{L}\p{N}_]{1,50}$/u).optional(),
  /** The post's own Threads text (`marketing-copy/9`, 2 December 2026); absent: Threads takes the caption's first paragraph. */
  threads: z.string().min(1).max(500).optional(),
  slides: z.array(DneskaiSlideSchema).min(1).max(10),
}).superRefine((deck, context) => {
  if (deck.format === "single-image" && (deck.slides.length !== 1 || deck.slides[0]?.type !== "single")) {
    context.addIssue({ code: "custom", message: "a single-image post is exactly one single slide", path: ["slides"] });
  }
  if (deck.format === "carousel") {
    if (deck.slides.length < 2) context.addIssue({ code: "custom", message: "a carousel needs at least two slides", path: ["slides"] });
    if (deck.slides.some((slide) => slide.type === "single")) context.addIssue({ code: "custom", message: "single slides belong to single-image posts", path: ["slides"] });
  }
});
export type DneskaiDeck = z.infer<typeof DneskaiDeckSchema>;

/** Every distinct source asset a deck draws, in first-use order. */
export function dneskaiDeckAssetHashes(deck: DneskaiDeck): string[] {
  return [...new Set(deck.slides.flatMap((slide) => slide.images.map((image) => image.assetSha256)))];
}
