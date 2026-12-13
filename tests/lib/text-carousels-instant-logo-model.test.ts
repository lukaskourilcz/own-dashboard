import { describe, expect, it } from "vitest";
import { z } from "zod";
import { closingDemoCarousel } from "@/lib/demo/text-carousel-closing-demo";
import { photoKey } from "@/lib/text-carousels/canvas";
import { slideImages, slidesMissingLogo, slidesMissingPicture } from "@/lib/text-carousels/closing";
import { newDeckLogo } from "@/lib/text-carousels/logo";
import {
  DeckSchema,
  INSTANT_NOTE_MAX,
  instantNote,
  instantPhotos,
  parseDeck,
  pictureKey,
  slideText,
  storedVersion,
  uploadPaths,
  withStoredVersion,
  type CoverSlide,
  type Deck,
  type InstantPhoto,
  type Photo,
  type Picture,
} from "@/lib/text-carousels/model";
import { slidesMissingInstant } from "@/lib/text-carousels/photo-edits";

/**
 * The contract of instant photos and the owner's logo in the stored deck: the new keys, their limits, the version
 * rule that keeps an older tab from saving such a deck without them, and the helpers that list what a slide loads.
 * Made-up paths and synthetic content only.
 */

const OWNER = "00000000-0000-4000-8000-0000000000aa";
const CAROUSEL = "00000000-0000-4000-8000-0000000000bb";
const file = (n: number, extension = "jpg") => `${OWNER}/${CAROUSEL}/1a57a000-0000-4000-8000-00000000000${n}.${extension}`;
const upload = (n: number): Photo => ({ kind: "upload", path: file(n), focus: { x: 0.5, y: 0.5 } });
const PEXELS: Photo = { kind: "pexels", id: 4321, src: "https://images.pexels.com/photos/4321/pexels-photo-4321.jpeg", page: "https://www.pexels.com/photo/vlak-4321/", photographer: "", alt: "", focus: { x: 0.5, y: 0.5 } };
const MARK: Picture = { path: file(9, "png"), width: 520, height: 150, alpha: true };
const instant = (n: number, photo: Photo = upload(n), more: Partial<InstantPhoto> = {}): InstantPhoto => ({ id: `1a57a0f0-0000-4000-8000-00000000000${n}`, photo, note: "", ...more });

/** "Noční vlak" with its closing slide: a cover, two text slides and the closing slide. */
const base = (): Deck => closingDemoCarousel().deck;
const withCover = (deck: Deck, change: Partial<CoverSlide>): Deck => ({ ...deck, slides: deck.slides.map((slide, index) => (index === 0 ? ({ ...slide, ...change } as CoverSlide) : slide)) });
const json = (value: unknown) => JSON.parse(JSON.stringify(value)) as Record<string, unknown>;

describe("an old deck", () => {
  it("parses unchanged, with none of the new keys", () => {
    const stored = json(base());
    const parsed = DeckSchema.parse(stored);
    expect(parsed).toEqual(stored);
    expect(json(parsed)).toEqual(stored);
    expect(parsed).not.toHaveProperty("logo");
    for (const slide of parsed.slides) {
      expect(slide).not.toHaveProperty("showLogo");
      expect(slide).not.toHaveProperty("logoInk");
      expect(slide).not.toHaveProperty("instants");
      expect(slide).not.toHaveProperty("instantLook");
    }
  });
});

describe("instant photos in the schema", () => {
  const parses = (change: Partial<CoverSlide>) => parseDeck(json(withCover(base(), change))) !== null;

  it("hold up to three frames on a cover", () => {
    expect(parses({ instants: [instant(1)] })).toBe(true);
    expect(parses({ instants: [instant(1), instant(2), instant(3, PEXELS)] })).toBe(true);
    expect(parses({ instants: [instant(1), instant(2), instant(3), instant(4)] })).toBe(false);
    expect(parses({ instants: [] })).toBe(true);
  });

  it("keep a note of up to 40 characters", () => {
    expect(parses({ instants: [instant(1, upload(1), { note: "n".repeat(INSTANT_NOTE_MAX) })] })).toBe(true);
    expect(parses({ instants: [instant(1, upload(1), { note: "n".repeat(INSTANT_NOTE_MAX + 1) })] })).toBe(false);
  });

  it("take a whole tilt from -12 to 12 degrees", () => {
    expect(parses({ instants: [instant(1, upload(1), { tilt: -12 })] })).toBe(true);
    expect(parses({ instants: [instant(1, upload(1), { tilt: 12 })] })).toBe(true);
    expect(parses({ instants: [instant(1, upload(1), { tilt: 13 })] })).toBe(false);
    expect(parses({ instants: [instant(1, upload(1), { tilt: 1.5 })] })).toBe(false);
  });

  it("know two frame shapes, three inks and three sizes", () => {
    expect(parses({ instants: [instant(1, upload(1), { shape: "wide" })] })).toBe(true);
    expect(parses({ instants: [{ ...instant(1), shape: "round" } as unknown as InstantPhoto] })).toBe(false);
    expect(parses({ instantLook: { ink: "marker-black" } })).toBe(true);
    expect(parses({ instantLook: { ink: "pencil" } as unknown as CoverSlide["instantLook"] })).toBe(false);
    expect(parses({ instantLook: { size: "m", film: true } })).toBe(true);
    expect(parses({ instantLook: { size: "xl" } as unknown as CoverSlide["instantLook"] })).toBe(false);
  });

  it("refuse a frame without a valid id", () => {
    expect(parses({ instants: [{ ...instant(1), id: "frame-1" }] })).toBe(false);
  });
});

describe("the logo in the schema", () => {
  it("round-trips with its picture, colour and three spots", () => {
    const deck = { ...base(), version: 2 as const, logo: newDeckLogo(MARK, true) };
    expect(parseDeck(json(deck))).toEqual(deck);
    expect(parseDeck(json({ ...deck, logo: null }))?.logo).toBeNull();
  });

  it("keeps sizes from 0.05 to 0.2 of the slide width", () => {
    const sized = (size: number) => parseDeck(json({ ...base(), logo: { ...newDeckLogo(MARK, true), cover: { on: true, place: "top-center", size } } }));
    expect(sized(0.05)).not.toBeNull();
    expect(sized(0.2)).not.toBeNull();
    expect(sized(0.04)).toBeNull();
    expect(sized(0.21)).toBeNull();
  });

  it("allows only each kind's own places", () => {
    const logo = newDeckLogo(MARK, true);
    expect(parseDeck(json({ ...base(), logo: { ...logo, cover: { ...logo.cover, place: "above-title" } } }))).not.toBeNull();
    expect(parseDeck(json({ ...base(), logo: { ...logo, cover: { ...logo.cover, place: "bottom-left" } } }))).toBeNull();
    expect(parseDeck(json({ ...base(), logo: { ...logo, text: { ...logo.text, place: "under-shops" } } }))).toBeNull();
    expect(parseDeck(json({ ...base(), logo: { ...logo, closing: { ...logo.closing, place: "top-left" } } }))).not.toBeNull();
  });

  it("keeps a slide's own switch and colour on every kind of slide", () => {
    const deck = base();
    const marked = { ...deck, slides: deck.slides.map((slide, index) => ({ ...slide, showLogo: index % 2 === 0, logoInk: (["white", "black", "auto", "own"] as const)[index] })) } as Deck;
    const parsed = parseDeck(json(marked));
    expect(parsed?.slides.map((slide) => [slide.kind, slide.showLogo, slide.logoInk])).toEqual([
      ["cover", true, "white"],
      ["text", false, "black"],
      ["text", true, "auto"],
      ["closing", false, "own"],
    ]);
    expect(parseDeck(json({ ...deck, slides: [{ ...deck.slides[0], logoInk: "gold" }, ...deck.slides.slice(1)] }))).toBeNull();
  });
});

describe("the stored version", () => {
  it("is 1 or 2 and nothing else", () => {
    expect(parseDeck(json({ ...base(), version: 1 }))).not.toBeNull();
    expect(parseDeck(json({ ...base(), version: 2 }))).not.toBeNull();
    expect(parseDeck(json({ ...base(), version: 3 }))).toBeNull();
  });

  it("is 2 while the deck holds the logo, a frame or a setting of either, else 1", () => {
    const deck = base();
    expect(storedVersion(deck)).toBe(1);
    expect(storedVersion({ ...deck, logo: null })).toBe(1);
    expect(storedVersion(withCover(deck, { instants: [] }))).toBe(1);
    expect(storedVersion({ ...deck, logo: newDeckLogo(MARK, true) })).toBe(2);
    expect(storedVersion(withCover(deck, { instants: [instant(1)] }))).toBe(2);
    // A leftover look or a slide's own logo setting counts too: an older tab would drop it.
    expect(storedVersion(withCover(deck, { instantLook: { film: true } }))).toBe(2);
    expect(storedVersion({ ...deck, slides: deck.slides.map((slide, index) => (index === 2 ? { ...slide, showLogo: true } : slide)) })).toBe(2);
    expect(storedVersion({ ...deck, slides: deck.slides.map((slide, index) => (index === 3 ? { ...slide, logoInk: "black" as const } : slide)) })).toBe(2);
  });

  it("is written by withStoredVersion, which keeps a deck that has it already", () => {
    const deck = base();
    expect(withStoredVersion(deck)).toBe(deck);
    const logo = { ...deck, logo: newDeckLogo(MARK, false) };
    const stamped = withStoredVersion(logo);
    expect(stamped).not.toBe(logo);
    expect(stamped).toEqual({ ...logo, version: 2 });
    expect(logo.version).toBe(1);
    expect(withStoredVersion(stamped)).toBe(stamped);
    // Taking the logo away again writes version 1.
    expect(withStoredVersion({ ...stamped, logo: null }).version).toBe(1);
  });

  it("keeps an older tab, which knows only version 1, from reading a deck with the new keys", () => {
    const older = DeckSchema.extend({ version: z.literal(1) });
    const stamped = json(withStoredVersion(withCover({ ...base(), logo: newDeckLogo(MARK, true) }, { instants: [instant(1)] })));
    expect(older.safeParse(stamped).success).toBe(false);
    expect(older.safeParse(json(base())).success).toBe(true);
  });
});

describe("uploadPaths", () => {
  it("keeps the files of the frames and of the logo, not Pexels photos", () => {
    const deck = { ...withCover(base(), { instants: [instant(1), instant(2, PEXELS), instant(3)] }), logo: newDeckLogo(MARK, true) };
    const paths = uploadPaths(deck);
    expect(paths.has(file(1))).toBe(true);
    expect(paths.has(file(3))).toBe(true);
    expect(paths.has(MARK.path)).toBe(true);
    expect([...paths].some((path) => path.includes("pexels"))).toBe(false);
    // Without them, they are not kept.
    expect(uploadPaths(base()).has(file(1))).toBe(false);
    expect(uploadPaths(base()).has(MARK.path)).toBe(false);
  });
});

describe("instantPhotos, instantNote and slideText", () => {
  it("lists a cover's frame photos in order and none for other slides", () => {
    const deck = withCover(base(), { instants: [instant(2), instant(1, PEXELS)] });
    expect(instantPhotos(deck.slides[0])).toEqual([upload(2), PEXELS]);
    expect(deck.slides.slice(1).map(instantPhotos)).toEqual([[], [], []]);
    expect(instantPhotos(base().slides[0])).toEqual([]);
  });

  it("draws a note in NFC without invisible characters, with single spaces and trimmed", () => {
    const decomposed = "Na\u0301stupis\u030Cte\u030C 3";
    expect(instantNote(decomposed)).toBe("Nástupiště 3");
    expect(instantNote(decomposed)).toBe(instantNote("Nástupiště 3"));
    expect(instantNote("  Ces\u00ADta\u200B do\uFEFFmů  ")).toBe("Cesta domů");
    expect(instantNote("Cesta \n\t  domů")).toBe("Cesta domů");
    expect(instantNote("Cesta\u00A0domů")).toBe("Cesta domů");
    expect(instantNote(" \u200B ")).toBe("");
  });

  it("keeps the joiner of an emoji sequence, so a family stays one picture", () => {
    const family = String.fromCodePoint(0x1f468, 0x200d, 0x1f469, 0x200d, 0x1f467);
    expect(instantNote(`${family} doma`)).toBe(`${family} doma`);
    expect(instantNote(`\u200C${family}\u200E`)).toBe(family);
  });

  it("ends a cover's text with its notes, empty ones left out", () => {
    const deck = withCover(base(), { instants: [instant(1, upload(1), { note: "Nástupiště 3" }), instant(2, upload(2), { note: " \u200B" }), instant(3, upload(3), { note: "Cesta  domů!" })] });
    expect(slideText(deck.slides[0])).toBe("Noční vlak. Příběh ze zasněžené stanice. Nástupiště 3. Cesta domů!");
    expect(slideText(base().slides[0])).toBe("Noční vlak. Příběh ze zasněžené stanice");
  });
});

describe("what a slide loads", () => {
  const deck = (): Deck => ({ ...withCover(base(), { instants: [instant(1), instant(2, PEXELS)] }), logo: newDeckLogo(MARK, true) });
  const keys = (photos: Photo[]) => photos.map(photoKey);

  it("holds the frames always and the logo only where the slide shows it", () => {
    const value = deck();
    const [cover, text, , closing] = value.slides;
    // The logo is on the cover and the closing slide by default, not on text slides.
    expect(keys(slideImages(value, cover))).toEqual([photoKey(upload(1)), photoKey(PEXELS), pictureKey(MARK)]);
    expect(keys(slideImages(value, text))).toEqual([]);
    expect(keys(slideImages(value, closing)).at(-1)).toBe(pictureKey(MARK));
    // A slide's own switch wins over the carousel's.
    expect(keys(slideImages(value, { ...text, showLogo: true }))).toEqual([pictureKey(MARK)]);
    expect(keys(slideImages(value, { ...cover, showLogo: false }))).toEqual([photoKey(upload(1)), photoKey(PEXELS)]);
    // Without a logo, nothing changes for a deck without frames.
    expect(slideImages(base(), base().slides[0])).toEqual([]);
  });

  it("finds the slides whose frame photo is not loaded", () => {
    const value = deck();
    expect(slidesMissingInstant(value.slides, new Set())).toEqual([value.slides[0]]);
    expect(slidesMissingInstant(value.slides, new Set([photoKey(upload(1))]))).toEqual([value.slides[0]]);
    expect(slidesMissingInstant(value.slides, new Set([photoKey(upload(1)), photoKey(PEXELS)]))).toEqual([]);
    // The closing slide's own pictures are another question.
    expect(slidesMissingPicture([value.slides[0]], new Set())).toEqual([]);
  });

  it("finds the slides that show the logo while it is not loaded", () => {
    const value = deck();
    expect(slidesMissingLogo(value, value.slides, new Set())).toEqual([value.slides[0], value.slides[3]]);
    expect(slidesMissingLogo(value, value.slides, new Set([pictureKey(MARK)]))).toEqual([]);
    expect(slidesMissingLogo(base(), base().slides, new Set())).toEqual([]);
    const hidden = { ...value, logo: { ...value.logo!, cover: { ...value.logo!.cover, on: false } } };
    expect(slidesMissingLogo(hidden, hidden.slides, new Set())).toEqual([value.slides[3]]);
  });
});
