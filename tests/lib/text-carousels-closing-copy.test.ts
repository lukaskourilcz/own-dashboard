import { describe, expect, it } from "vitest";
import { makeClosingSlide } from "@/components/text-carousels/closing-actions";
import { demoCarousel } from "@/lib/demo/text-carousel-demo";
import { layoutClosing, type DrawOp } from "@/lib/text-carousels/layout";
import { metricsMeasureFor } from "@/lib/text-carousels/metrics";
import { UPLOAD_PATH, newId, type Carousel, type ClosingSlide, type Photo, type Picture } from "@/lib/text-carousels/model";

/** Adding a closing slide: a copy of the owner's last one, with its pictures uploaded again here. Made-up paths. */
const OWNER = "0b9d6c1e-52a7-4c1f-9a3e-7d5f2b8c4e10";
const HERE = "5d2f8a41-7c36-4e9b-a1d0-3b6c9e7f2a48";
const OTHER = "7c4e2a90-1b3d-4f5e-8a6c-2d4f6b8a0c1e";
const OLDER = "9e1f3a52-6b7c-4d8e-9f0a-1b2c3d4e5f60";
const file = (name: string, ext: string, carousel = OTHER) => `${OWNER}/${carousel}/${name}.${ext}`;

const BOOK: Picture = { path: file("11111111-1111-4111-8111-111111111111", "png"), width: 600, height: 900, alpha: true };
const AUDIOBOOK: Picture = { path: file("22222222-2222-4222-8222-222222222222", "jpg"), width: 900, height: 900 };
const LOGO: Picture = { path: file("33333333-3333-4333-8333-333333333333", "png"), width: 400, height: 120, alpha: true };

function closing(change: Partial<ClosingSlide> = {}): ClosingSlide {
  return {
    id: newId(),
    kind: "closing",
    heading: "Noční vlak",
    caption: "Dostupná na všech platformách",
    book: BOOK,
    audiobook: AUDIOBOOK,
    logos: [{ name: "Obchod A", picture: LOGO }, { name: "Aplikace B" }],
    plates: false,
    background: { kind: "generated", style: "mist", palette: ["#2a1f4d", "#c84f8a"], variant: 3 },
    ...change,
  };
}

function carousel(id: string, updatedAt: string, slide?: ClosingSlide): Carousel {
  const base = demoCarousel();
  return { ...base, id, updatedAt, deck: { ...base.deck, slides: slide ? [...base.deck.slides, slide] : base.deck.slides } };
}

/** A store that holds blobs by path, as the preview does, and counts what goes through it. */
function fakeStore(carousels: Carousel[], broken: ReadonlySet<string> = new Set()) {
  const files = new Map<string, Blob>([
    [BOOK.path, new Blob(["book"], { type: "image/png" })],
    [AUDIOBOOK.path, new Blob(["audiobook"], { type: "image/jpeg" })],
    [LOGO.path, new Blob(["logo"], { type: "image/png" })],
  ]);
  const downloads: string[] = [];
  const uploads: Array<{ carouselId: string; type: string; path: string }> = [];
  let next = 0;
  const store = {
    carousels,
    download: async (path: string) => {
      downloads.push(path);
      const blob = files.get(path);
      if (!blob || broken.has(path)) throw new Error("photo-unavailable");
      return blob;
    },
    upload: async (carouselId: string, blob: Blob): Promise<Photo> => {
      next += 1;
      const path = `${OWNER}/${carouselId}/${String(next).padStart(8, "0")}-0000-4000-8000-000000000000.${blob.type === "image/png" ? "png" : "jpg"}`;
      uploads.push({ carouselId, type: blob.type, path });
      return { kind: "upload", path, focus: { x: 0.5, y: 0.5 } };
    },
  };
  return { store, downloads, uploads };
}

describe("makeClosingSlide", () => {
  it("starts a new slide with the given line under the logos when no carousel has a closing slide", async () => {
    const { store, downloads, uploads } = fakeStore([carousel(OTHER, "2026-12-13T10:00:00.000Z"), carousel(HERE, "2026-12-13T09:00:00.000Z")]);
    const made = await makeClosingSlide(store, HERE, "Available on all platforms");

    expect(made.copied).toBe(false);
    expect(made.failed).toBe(0);
    expect(made.uploads).toEqual([]);
    expect(made.slide).toMatchObject({ kind: "closing", heading: "", caption: "", footer: "Available on all platforms", book: null, audiobook: null, logos: [], plates: true });
    expect(made.slide.background).toEqual({ kind: "generated", style: "glow", palette: [], variant: 0 });
    expect(downloads).toEqual([]);
    expect(uploads).toEqual([]);
  });

  it("copies the newest closing slide of another carousel and uploads its pictures into this carousel's folder", async () => {
    const source = closing({ hidden: true, photo: null });
    const older = closing({ heading: "Starší" });
    const { store, downloads, uploads } = fakeStore([
      carousel(HERE, "2026-12-13T11:00:00.000Z", closing({ heading: "Tenhle" })),
      carousel(OTHER, "2026-12-13T10:00:00.000Z", source),
      carousel(OLDER, "2026-12-13T09:00:00.000Z", older),
    ]);
    const made = await makeClosingSlide(store, HERE, "Available on all platforms");

    expect(made.copied).toBe(true);
    expect(made.failed).toBe(0);
    expect(new Set(downloads)).toEqual(new Set([BOOK.path, AUDIOBOOK.path, LOGO.path]));
    expect(uploads.every((upload) => upload.carouselId === HERE)).toBe(true);
    // A PNG goes up as a PNG.
    expect(uploads.map((upload) => upload.type).sort()).toEqual(["image/jpeg", "image/png", "image/png"]);
    const slide = made.slide;
    expect(slide.id).not.toBe(source.id);
    expect(slide.heading).toBe("Noční vlak");
    expect([slide.caption, slide.footer]).toEqual(["", "Dostupná na všech platformách"]);
    expect(slide.plates).toBe(false);
    expect(slide.background).toEqual(source.background);
    expect(slide.hidden).toBeUndefined();
    expect(slide.photo).toBeNull();
    for (const picture of [slide.book, slide.audiobook, slide.logos[0].picture]) {
      expect(picture?.path.startsWith(`${OWNER}/${HERE}/`)).toBe(true);
      expect(UPLOAD_PATH.test(picture!.path)).toBe(true);
    }
    expect(slide.book).toMatchObject({ width: 600, height: 900, alpha: true });
    expect(slide.logos[1]).toEqual({ name: "Aplikace B" });
    expect(made.uploads.map((photo) => (photo.kind === "upload" ? photo.path : ""))).toEqual(uploads.map((upload) => upload.path));
  });

  it("carries the line under the logos, the font sizes and the shifts", async () => {
    const source = closing({ caption: "napsala: Eva Vzorová | čte: Adam Vzor", footer: "Dostupná na všech platformách", headingScale: 1.2, captionScale: 0.8, footerScale: 1.45, bookShift: 30, audiobookShift: -60 });
    const { store } = fakeStore([carousel(OTHER, "2026-12-13T10:00:00.000Z", source)]);
    const made = await makeClosingSlide(store, HERE, "Available on all platforms");

    expect(made.slide).toMatchObject({ caption: source.caption, footer: source.footer, headingScale: 1.2, captionScale: 0.8, footerScale: 1.45, bookShift: 30, audiobookShift: -60 });
  });

  it("starts a copy of a slide saved before the line under the logos with its line under the logos", async () => {
    const legacy = closing({ captionScale: 1.2 });
    const before = structuredClone(legacy);
    const { store } = fakeStore([carousel(OTHER, "2026-12-13T10:00:00.000Z", legacy)]);
    const copy = (await makeClosingSlide(store, HERE, "Available on all platforms")).slide;

    expect(copy).toMatchObject({ caption: "", footer: "Dostupná na všech platformách", footerScale: 1.2 });
    for (const key of ["captionScale", "headingScale", "bookShift", "audiobookShift"]) expect(key in copy, key).toBe(false);
    // The stored slide stays as it was.
    expect(legacy).toEqual(before);
    // The line keeps the size it was drawn at, now under the logos.
    const size = (slide: ClosingSlide) => {
      const deck = { ...demoCarousel().deck, slides: [...demoCarousel().deck.slides, slide] };
      const ops = layoutClosing(slide, deck, metricsMeasureFor).ops;
      return ops.find((op): op is Extract<DrawOp, { kind: "text" }> => op.kind === "text" && op.text.startsWith("DOSTUPN"))!.font.size;
    };
    expect(size(copy)).toBe(size(legacy));
  });

  it("leaves out a picture that could not be copied and counts it", async () => {
    const { store, uploads } = fakeStore([carousel(OTHER, "2026-12-13T10:00:00.000Z", closing())], new Set([AUDIOBOOK.path]));
    const made = await makeClosingSlide(store, HERE, "Available on all platforms");

    expect(made.copied).toBe(true);
    expect(made.failed).toBe(1);
    expect(made.slide.audiobook).toBeNull();
    expect(made.slide.book?.path.startsWith(`${OWNER}/${HERE}/`)).toBe(true);
    expect(made.uploads).toHaveLength(2);
    expect(uploads).toHaveLength(2);
  });

  it("copies a file used twice only once", async () => {
    const shared = closing({ logos: [{ name: "Obchod A", picture: LOGO }, { name: "Obchod B", picture: LOGO }] });
    const { store, uploads } = fakeStore([carousel(OTHER, "2026-12-13T10:00:00.000Z", shared)]);
    const made = await makeClosingSlide(store, HERE, "x");

    expect(uploads).toHaveLength(3);
    expect(made.slide.logos[0].picture?.path).toBe(made.slide.logos[1].picture?.path);
  });
});
