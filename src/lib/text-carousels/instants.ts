import {
  DEFAULT_INSTANT_LOOK,
  INSTANT_NOTE_MAX,
  INSTANT_TILT_MAX,
  MAX_INSTANTS,
  newId,
  type CoverSlide,
  type Deck,
  type InstantLook,
  type InstantPhoto,
  type InstantShape,
  type Photo,
} from "./model";

/**
 * Edits of a cover's instant photos (owner request, 13 December 2026). Everything here is pure, and each edit
 * returns the same deck object when nothing changes, so the editor's history gets no empty step. It imports only
 * model.ts.
 */

/** The parts of a frame's photo the owner can set per frame. */
export type InstantPhotoChange = Partial<Pick<Photo, "focus" | "zoom" | "darken" | "blur" | "gray">>;

/** One fan per number of frames, left to right. */
export type Fan = {
  /** Degrees, positive turns clockwise on screen. */
  angle: readonly number[];
  /** Vertical offset of each centre as a share of the square frame's width; negative is higher. */
  dy: readonly number[];
  /** The share of the narrower neighbour's width each frame covers; the first covers nothing. */
  overlap: readonly number[];
  /** The drawing order, back to front, as indices. The frame on top sits higher, clear of its neighbour's note. */
  z: readonly number[];
};

/** The fanned, overlapping arrangement for one, two and three frames. */
export const FAN: Readonly<Record<1 | 2 | 3, Fan>> = {
  1: { angle: [-3], dy: [0], overlap: [0], z: [0] },
  2: { angle: [-5, 4], dy: [-0.16, 0.16], overlap: [0, 0.14], z: [1, 0] },
  3: { angle: [-8, -1, 7], dy: [0.16, -0.17, 0.14], overlap: [0, 0.24, 0.24], z: [0, 2, 1] },
};

/** The fan of `count` frames; a count outside 1 to 3 takes the nearest one. */
export function fanOf(count: number): Fan {
  return FAN[Math.min(MAX_INSTANTS, Math.max(1, Math.round(count))) as 1 | 2 | 3];
}

/** The tilt the fan gives frame `index` of `count`, in degrees; 0 for an index outside the fan. */
export function fanAngle(index: number, count: number): number {
  return fanOf(count).angle[index] ?? 0;
}

/** The angle a frame is drawn at: its own tilt, else the fan's. */
export function instantAngle(instant: Pick<InstantPhoto, "tilt">, index: number, count: number): number {
  return instant.tilt ?? fanAngle(index, count);
}

/** The cover's instant look with the defaults filled in. */
export function instantLookOf(slide: CoverSlide): InstantLook {
  const own = slide.instantLook ?? {};
  return {
    size: own.size ?? DEFAULT_INSTANT_LOOK.size,
    ink: own.ink ?? DEFAULT_INSTANT_LOOK.ink,
    film: own.film ?? DEFAULT_INSTANT_LOOK.film,
  };
}

/** A frame's own copy of a photo: the same file, centred, with no zoom, darken, blur or black and white. */
export function instantCopy(photo: Photo): Photo {
  const focus = { x: 0.5, y: 0.5 };
  return photo.kind === "upload"
    ? { kind: "upload", path: photo.path, focus }
    : { kind: "pexels", id: photo.id, src: photo.src, page: photo.page, photographer: photo.photographer, alt: photo.alt, focus };
}

/** Whether two JSON values are the same; a key holding undefined counts as no key. */
function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = (value: object) => Object.keys(value).filter((key) => (value as Record<string, unknown>)[key] !== undefined).sort();
  const left = keys(a);
  const right = keys(b);
  return left.length === right.length && left.every((key, index) => key === right[index] && same((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]));
}

/** The text cut to at most `max` UTF-16 units, without leaving half of an emoji, which the database refuses. */
function cutWhole(text: string, max: number): string {
  const cut = text.slice(0, max);
  return /[\uD800-\uDBFF]$/u.test(cut) ? cut.slice(0, -1) : cut;
}

/**
 * The deck with one cover changed. `change` gets the cover and returns its new version; the same object means no
 * change, and so does an equal one. A slide that is gone or is not a cover changes nothing.
 */
function changeCover(deck: Deck, slideId: string, change: (slide: CoverSlide) => CoverSlide): Deck {
  const index = deck.slides.findIndex((slide) => slide.id === slideId);
  const slide = deck.slides[index];
  if (!slide || slide.kind !== "cover") return deck;
  const next = change(slide);
  if (next === slide || same(next, slide)) return deck;
  const slides = [...deck.slides];
  slides[index] = next;
  return { ...deck, slides };
}

/** The cover with a new list of frames; an empty list removes the key. */
function withInstants(slide: CoverSlide, instants: InstantPhoto[]): CoverSlide {
  if (instants.length) return { ...slide, instants };
  const next = { ...slide };
  delete next.instants;
  return next;
}

/**
 * Adds frames to a cover, after the ones it has, while there is room (MAX_INSTANTS). Each frame gets a copy of
 * its photo (`instantCopy`), an empty note and a new id: `ids[i]` when given, so a caller that runs twice under
 * React's StrictMode adds the same frames, else a new UUID. `added` says how many went on; the library is left
 * alone.
 */
export function addInstants(deck: Deck, slideId: string, photos: ReadonlyArray<Photo>, ids?: ReadonlyArray<string>): { deck: Deck; added: number } {
  let added = 0;
  const next = changeCover(deck, slideId, (slide) => {
    const instants = slide.instants ?? [];
    const room = Math.max(0, MAX_INSTANTS - instants.length);
    const fresh = photos.slice(0, room).map((photo, index): InstantPhoto => ({ id: ids?.[index] ?? newId(), photo: instantCopy(photo), note: "" }));
    added = fresh.length;
    return fresh.length ? { ...slide, instants: [...instants, ...fresh] } : slide;
  });
  return { deck: next, added: next === deck ? 0 : added };
}

/** What `updateInstant` may change in one frame. `tilt: null` returns the frame to the fan. */
export type InstantChange = { note?: string; shape?: InstantShape; tilt?: number | null; photo?: InstantPhotoChange };

/**
 * Changes one frame. The note is kept as typed and cut to INSTANT_NOTE_MAX UTF-16 units. The square frame is
 * stored as no key. A tilt is rounded to whole degrees and held within ±INSTANT_TILT_MAX; null removes it, and a
 * tilt that is not a number changes nothing. In `photo` an undefined value removes that adjustment.
 */
export function updateInstant(deck: Deck, slideId: string, id: string, change: InstantChange): Deck {
  return changeCover(deck, slideId, (slide) => {
    const instants = slide.instants ?? [];
    const index = instants.findIndex((instant) => instant.id === id);
    if (index < 0) return slide;
    const next: InstantPhoto = { ...instants[index] };
    if (change.note !== undefined) next.note = cutWhole(change.note, INSTANT_NOTE_MAX);
    if (change.shape !== undefined) {
      if (change.shape === "square") delete next.shape;
      else next.shape = change.shape;
    }
    if (change.tilt === null) delete next.tilt;
    else if (change.tilt !== undefined && Number.isFinite(change.tilt)) next.tilt = Math.min(INSTANT_TILT_MAX, Math.max(-INSTANT_TILT_MAX, Math.round(change.tilt))) || 0;
    if (change.photo) {
      const photo = { ...next.photo } as Record<string, unknown>;
      for (const [key, value] of Object.entries(change.photo)) {
        if (value === undefined) delete photo[key];
        else photo[key] = key === "focus" ? { ...(value as Photo["focus"]) } : value;
      }
      next.photo = photo as Photo;
    }
    const list = [...instants];
    list[index] = next;
    return { ...slide, instants: list };
  });
}

/** Moves one frame left (-1) or right (1). Nothing changes at either end. */
export function moveInstant(deck: Deck, slideId: string, id: string, by: -1 | 1): Deck {
  return changeCover(deck, slideId, (slide) => {
    const instants = slide.instants ?? [];
    const index = instants.findIndex((instant) => instant.id === id);
    const target = index + by;
    if (index < 0 || target < 0 || target >= instants.length) return slide;
    const list = [...instants];
    [list[index], list[target]] = [list[target], list[index]];
    return { ...slide, instants: list };
  });
}

/** Takes one frame off the cover. The last one going removes the `instants` key; the instant look stays. */
export function removeInstant(deck: Deck, slideId: string, id: string): Deck {
  return changeCover(deck, slideId, (slide) => {
    const instants = slide.instants ?? [];
    if (!instants.some((instant) => instant.id === id)) return slide;
    return withInstants(slide, instants.filter((instant) => instant.id !== id));
  });
}

/** Puts another photo in a frame, as a fresh copy (`instantCopy`). The frame keeps its id, shape, note and tilt. */
export function replaceInstantPhoto(deck: Deck, slideId: string, id: string, photo: Photo): Deck {
  return changeCover(deck, slideId, (slide) => {
    const instants = slide.instants ?? [];
    const index = instants.findIndex((instant) => instant.id === id);
    if (index < 0) return slide;
    const list = [...instants];
    list[index] = { ...instants[index], photo: instantCopy(photo) };
    return { ...slide, instants: list };
  });
}

/**
 * Changes the look of all frames of a cover. A value is stored as given; an undefined value removes the key, and
 * the last key going removes `instantLook`, so the cover follows DEFAULT_INSTANT_LOOK again.
 */
export function setInstantLook(deck: Deck, slideId: string, change: Partial<InstantLook>): Deck {
  return changeCover(deck, slideId, (slide) => {
    const look: Record<string, unknown> = { ...slide.instantLook, ...change };
    for (const key of Object.keys(look)) if (look[key] === undefined) delete look[key];
    const next = { ...slide };
    if (Object.keys(look).length) next.instantLook = look as Partial<InstantLook>;
    else delete next.instantLook;
    return next;
  });
}
