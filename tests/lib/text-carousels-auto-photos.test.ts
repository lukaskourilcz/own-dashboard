import { describe, expect, it, vi } from "vitest";
import { fillCarouselPhotos, findBetterSlidePhoto } from "@/lib/text-carousels/auto-photos";
import { DEFAULT_DECK_STYLE, slidePhoto, type Deck, type Photo } from "@/lib/text-carousels/model";
import type { PexelsResult } from "@/lib/text-carousels/pexels";

const CAROUSEL_ID = "00000000-0000-4000-8000-000000000099";
const UPLOAD_1: Photo = {
  kind: "upload",
  path: "00000000-0000-4000-8000-000000000001/00000000-0000-4000-8000-000000000099/00000000-0000-4000-8000-000000000011.jpg",
  focus: { x: 0.5, y: 0.5 },
};
const FAL_GENERATED: Photo = {
  kind: "upload",
  path: "00000000-0000-4000-8000-000000000001/00000000-0000-4000-8000-000000000099/00000000-0000-4000-8000-000000000022.jpg",
  focus: { x: 0.5, y: 0.5 },
};

const pexelsItem = (id: number): PexelsResult => ({
  id,
  src: `https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg`,
  thumb: `https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg?w=420`,
  page: `https://www.pexels.com/photo/item-${id}/`,
  photographer: `Author ${id}`,
  alt: `Photo ${id}`,
  width: 1200,
  height: 1500,
  color: "#222222",
});

const DECK: Deck = {
  version: 1,
  format: "4:5",
  accent: "amber",
  bodySize: 36,
  style: DEFAULT_DECK_STYLE,
  photo: null,
  library: [],
  source: "Story",
  caption: "",
  slides: [
    { id: "00000000-0000-4000-8000-000000000001", kind: "cover", title: "Káva a knihy", subtitle: "" },
    { id: "00000000-0000-4000-8000-000000000002", kind: "text", body: "Ranní káva v kavárně", quote: "", size: null, band: "center" },
    { id: "00000000-0000-4000-8000-000000000003", kind: "text", body: "Kvantová astronomie v temném vesmíru", quote: "", size: null, band: "center" },
  ],
};

describe("auto-photos (multi-upload + stock/Fal fallback + per-slide refresh)", () => {
  it("uses uploaded photos first, fills missing slides from stock by slide keywords, and falls back to Fal AI", async () => {
    const search = vi.fn(async (query: string) => {
      if (query.includes("coffee")) return { photos: [pexelsItem(101)], hasMore: false };
      return { photos: [], hasMore: false };
    });
    const generatePhoto = vi.fn(async () => FAL_GENERATED);

    const { deck, missingCount } = await fillCarouselPhotos(DECK, [UPLOAD_1], "", {
      search,
      generatePhoto,
      carouselId: CAROUSEL_ID,
    });

    expect(missingCount).toBe(0);
    // Slide 0 got the user's upload
    expect(slidePhoto(deck, deck.slides[0]!)).toEqual(UPLOAD_1);
    // Slide 1 got Pexels photo from coffee keywords
    expect(slidePhoto(deck, deck.slides[1]!)).toMatchObject({ kind: "pexels", id: 101 });
    // Slide 2 had no Pexels results, so it fell back to Fal AI
    expect(slidePhoto(deck, deck.slides[2]!)).toEqual(FAL_GENERATED);
    expect(generatePhoto).toHaveBeenCalledTimes(1);
  });

  it("refreshes a single slide with an unused stock photo matching that slide's text", async () => {
    const existing: Photo = {
      kind: "pexels",
      id: 101,
      src: pexelsItem(101).src,
      page: pexelsItem(101).page,
      photographer: "Author 101",
      alt: "Photo 101",
      focus: { x: 0.5, y: 0.5 },
    };
    const deckWithOne: Deck = { ...DECK, photo: existing, library: [existing] };
    const search = vi.fn(async () => ({ photos: [pexelsItem(101), pexelsItem(202)], hasMore: false }));

    const found = await findBetterSlidePhoto(deckWithOne, deckWithOne.slides[1]!, {
      search,
      carouselId: CAROUSEL_ID,
    });

    expect(found).not.toBeNull();
    expect(found!.query).toBe("coffee cafe aesthetic");
    expect(found!.photo).toMatchObject({ kind: "pexels", id: 202 });
  });
});
