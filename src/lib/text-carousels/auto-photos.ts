import { addToLibrary, applyPhoto } from "./deck";
import { keywordsForSlide } from "./keywords";
import { slidePhoto, type Deck, type Photo, type Slide } from "./model";
import { pexelsPhoto, type PexelsResult, type PexelsSearch } from "./pexels";

/**
 * Smart photo assignment & refresh helpers for Design Studio carousels:
 * - Distributes user-uploaded photos across slides first.
 * - For slides without an uploaded photo, extracts contextual keywords from that slide's text,
 *   queries the connected stock photo library (Pexels), deduplicates across slides, and falls back
 *   to Fal AI Seedream 4.5 / Gemini when stock yields nothing.
 * - Supports one-click per-slide photo refresh (`findBetterSlidePhoto`) that always picks a fresh image.
 */

export interface PhotoFinderDeps {
  search: (query: string, page: number) => Promise<PexelsSearch>;
  generatePhoto?: (carouselId: string, query: string) => Promise<Photo | null>;
  carouselId: string;
}

function photoSignature(photo: Photo | null): string | null {
  if (!photo) return null;
  return photo.kind === "upload" ? `upload:${photo.path}` : `pexels:${photo.src}`;
}

function collectUsedSignatures(deck: Deck): Set<string> {
  const used = new Set<string>();
  const add = (photo: Photo | null | undefined) => {
    const sig = photoSignature(photo ?? null);
    if (sig) used.add(sig);
  };
  add(deck.photo);
  for (const item of deck.library) add(item);
  for (const slide of deck.slides) {
    if (slide.photo !== undefined) add(slide.photo);
  }
  return used;
}

/**
 * Assigns uploaded photos to the first N slides and fills any remaining slides automatically
 * from stock libraries (using per-slide extracted keywords) with Fal AI fallback.
 */
export async function fillCarouselPhotos(
  deck: Deck,
  uploadedPhotos: readonly Photo[],
  manualQuery: string,
  deps: PhotoFinderDeps,
): Promise<{ deck: Deck; missingCount: number }> {
  const contentSlides = deck.slides.filter((slide) => slide.kind !== "closing");
  let nextDeck = uploadedPhotos.length > 0 ? addToLibrary(deck, [...uploadedPhotos]) : deck;

  // 1. Place user's uploaded photos on slides 0..uploadedPhotos.length-1
  const assignedIds = new Set<string>();
  for (let i = 0; i < Math.min(uploadedPhotos.length, contentSlides.length); i += 1) {
    const slide = contentSlides[i]!;
    const photo = uploadedPhotos[i]!;
    if (i === 0 && !nextDeck.photo) {
      nextDeck = applyPhoto(nextDeck, photo, "all");
    }
    nextDeck = applyPhoto(nextDeck, photo, [slide.id]);
    assignedIds.add(slide.id);
  }

  // 2. For any remaining slides without an uploaded photo, search by slide keywords (with Fal fallback)
  const used = collectUsedSignatures(nextDeck);
  const queryCache = new Map<string, PexelsResult[]>();
  let missingCount = 0;

  for (const slide of contentSlides) {
    if (assignedIds.has(slide.id)) continue;
    const query = manualQuery.trim() || keywordsForSlide(slide, nextDeck);

    let candidates = queryCache.get(query);
    if (!candidates) {
      try {
        const res = await deps.search(query, 1);
        candidates = res.photos;
      } catch {
        candidates = [];
      }
      queryCache.set(query, candidates);
    }

    let picked: Photo | null = null;
    for (const item of candidates) {
      const candidate = pexelsPhoto(item);
      const sig = photoSignature(candidate);
      if (sig && !used.has(sig)) {
        picked = candidate;
        used.add(sig);
        break;
      }
    }

    // Fallback to Fal AI / Gemini when stock returned no unused photo
    if (!picked && deps.generatePhoto) {
      const generated = await deps.generatePhoto(deps.carouselId, query).catch(() => null);
      if (generated) {
        picked = generated;
        const sig = photoSignature(generated);
        if (sig) used.add(sig);
      }
    }

    if (picked) {
      if (!nextDeck.photo) nextDeck = applyPhoto(nextDeck, picked, "all");
      nextDeck = applyPhoto(nextDeck, picked, [slide.id]);
    } else {
      missingCount += 1;
    }
  }

  return { deck: nextDeck, missingCount };
}

/**
 * Finds a fresh, unused photo for a single slide based on keywords extracted from its text.
 * Tries stock pages 1..3 first (skipping already-used images), then falls back to Fal AI.
 */
export async function findBetterSlidePhoto(
  deck: Deck,
  slide: Slide,
  deps: PhotoFinderDeps,
  startPage = 1,
): Promise<{ photo: Photo; query: string } | null> {
  const query = keywordsForSlide(slide, deck);
  const used = collectUsedSignatures(deck);
  const currentSig = photoSignature(slidePhoto(deck, slide));
  if (currentSig) used.add(currentSig);

  for (let page = startPage; page < startPage + 3; page += 1) {
    let res: PexelsSearch;
    try {
      res = await deps.search(query, page);
    } catch {
      break;
    }
    for (const item of res.photos) {
      const candidate = pexelsPhoto(item);
      const sig = photoSignature(candidate);
      if (sig && !used.has(sig)) {
        return { photo: candidate, query };
      }
    }
    if (!res.hasMore) break;
  }

  if (deps.generatePhoto) {
    const generated = await deps.generatePhoto(deps.carouselId, query).catch(() => null);
    if (generated) return { photo: generated, query };
  }

  return null;
}
