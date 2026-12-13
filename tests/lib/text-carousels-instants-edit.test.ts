import { describe, expect, it } from "vitest";
import { closingDemoCarousel } from "@/lib/demo/text-carousel-closing-demo";
import { copyClosing } from "@/lib/text-carousels/closing";
import { adjustPhoto, copyFormat, duplicateSlide, findInDeck, insertTextSlide, removeFromLibrary, replaceInDeckCounted, resplitDeck, splitSlideAt } from "@/lib/text-carousels/deck";
import {
  addInstants,
  FAN,
  fanAngle,
  instantAngle,
  instantCopy,
  instantLookOf,
  moveInstant,
  removeInstant,
  replaceInstantPhoto,
  setInstantLook,
  updateInstant,
} from "@/lib/text-carousels/instants";
import { newDeckLogo } from "@/lib/text-carousels/logo";
import { applyLook, LOOK_PRESETS } from "@/lib/text-carousels/looks";
import { metricsMeasureFor } from "@/lib/text-carousels/metrics";
import { DEFAULT_INSTANT_LOOK, parseDeck, type ClosingSlide, type CoverSlide, type Deck, type InstantPhoto, type Photo, type Picture, type TextSlide } from "@/lib/text-carousels/model";
import { replaceStory } from "@/lib/text-carousels/replace-story";

/**
 * Editing a cover's instant photos, and every other edit of the deck leaving them, the instant look, the logo and
 * a slide's own logo settings where they belong. Synthetic content and made-up paths only.
 */

const FOLDER = "00000000-0000-4000-8000-0000000000aa/00000000-0000-4000-8000-0000000000bb";
const upload = (n: number, more: Partial<Photo> = {}): Photo => ({ kind: "upload", path: `${FOLDER}/1a57a000-0000-4000-8000-00000000000${n}.jpg`, focus: { x: 0.5, y: 0.5 }, ...more }) as Photo;
const PEXELS: Photo = { kind: "pexels", id: 4321, src: "https://images.pexels.com/photos/4321/pexels-photo-4321.jpeg", page: "https://www.pexels.com/photo/vlak-4321/", photographer: "Fotograf", alt: "Vlak", focus: { x: 0.2, y: 0.9 }, zoom: 2, darken: 0.4, blur: 6, gray: true };
const MARK: Picture = { path: `${FOLDER}/1060a000-0000-4000-8000-000000000001.png`, width: 520, height: 150, alpha: true };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const frame = (n: number, more: Partial<InstantPhoto> = {}): InstantPhoto => ({ id: `1a57a0f0-0000-4000-8000-00000000000${n}`, photo: upload(n), note: "", ...more });

const base = (): Deck => closingDemoCarousel().deck;
const COVER = base().slides[0].id;
const coverOf = (deck: Deck) => deck.slides[0] as CoverSlide;
const withCover = (deck: Deck, change: Partial<CoverSlide>): Deck => ({ ...deck, slides: deck.slides.map((slide, index) => (index === 0 ? ({ ...slide, ...change } as CoverSlide) : slide)) });
const framed = (count = 2, change: Partial<CoverSlide> = {}) => withCover(base(), { instants: Array.from({ length: count }, (_, index) => frame(index + 1)), ...change });
const valid = (deck: Deck) => expect(parseDeck(JSON.parse(JSON.stringify(deck)))).not.toBeNull();

describe("the fan", () => {
  it("tilts one, two and three frames as measured", () => {
    expect(FAN[1]).toEqual({ angle: [-3], dy: [0], overlap: [0], z: [0] });
    expect(FAN[2]).toEqual({ angle: [-5, 4], dy: [-0.16, 0.16], overlap: [0, 0.14], z: [1, 0] });
    expect(FAN[3]).toEqual({ angle: [-8, -1, 7], dy: [0.16, -0.17, 0.14], overlap: [0, 0.24, 0.24], z: [0, 2, 1] });
    expect([0, 1, 2].map((index) => fanAngle(index, 3))).toEqual([-8, -1, 7]);
    expect(fanAngle(1, 2)).toBe(4);
    expect(fanAngle(5, 2)).toBe(0);
  });

  it("puts the frame on top higher than its neighbours, clear of their notes", () => {
    for (const fan of [FAN[2], FAN[3]]) {
      const top = fan.z[fan.z.length - 1];
      expect(Math.min(...fan.dy)).toBe(fan.dy[top]);
    }
  });

  it("is followed while a frame has no tilt of its own", () => {
    expect(instantAngle({}, 0, 2)).toBe(-5);
    expect(instantAngle({ tilt: 9 }, 0, 2)).toBe(9);
    expect(instantAngle({ tilt: 0 }, 0, 2)).toBe(0);
  });
});

describe("instantLookOf and instantCopy", () => {
  it("fills in the default look: large, blue ballpoint, no film", () => {
    expect(instantLookOf(coverOf(base()))).toEqual({ size: "l", ink: "ballpoint-blue", film: false });
    expect(instantLookOf({ ...coverOf(base()), instantLook: { ink: "marker-black" } })).toEqual({ ...DEFAULT_INSTANT_LOOK, ink: "marker-black" });
  });

  it("copies a photo centred and without zoom, darken, blur or black and white", () => {
    expect(instantCopy(PEXELS)).toEqual({ kind: "pexels", id: 4321, src: PEXELS.src, page: PEXELS.page, photographer: "Fotograf", alt: "Vlak", focus: { x: 0.5, y: 0.5 } });
    expect(instantCopy(upload(1, { focus: { x: 0, y: 1 }, zoom: 3, gray: true }))).toEqual(upload(1));
  });
});

describe("addInstants", () => {
  it("adds copies with new ids and empty notes, up to three", () => {
    const { deck, added } = addInstants(base(), COVER, [PEXELS, upload(1)]);
    expect(added).toBe(2);
    const instants = coverOf(deck).instants!;
    expect(instants.map((instant) => instant.photo)).toEqual([instantCopy(PEXELS), upload(1)]);
    expect(instants.every((instant) => UUID.test(instant.id) && instant.note === "")).toBe(true);
    expect(new Set(instants.map((instant) => instant.id)).size).toBe(2);
    valid(deck);

    const more = addInstants(deck, COVER, [upload(2), upload(3), upload(4)]);
    expect(more.added).toBe(1);
    expect(coverOf(more.deck).instants).toHaveLength(3);
    // A full cover takes nothing and gives the same deck back.
    expect(addInstants(more.deck, COVER, [upload(5)])).toEqual({ deck: more.deck, added: 0 });
  });

  it("uses the ids it is given, so running twice gives the same frames", () => {
    const ids = ["1a57a0f0-0000-4000-8000-0000000000a1", "1a57a0f0-0000-4000-8000-0000000000a2"];
    const first = addInstants(base(), COVER, [upload(1), upload(2)], ids);
    const second = addInstants(base(), COVER, [upload(1), upload(2)], ids);
    expect(coverOf(first.deck).instants!.map((instant) => instant.id)).toEqual(ids);
    expect(first.deck).toEqual(second.deck);
  });

  it("leaves the library, other slides and a missing or non-cover slide alone", () => {
    const deck = { ...base(), library: [upload(7)] };
    const { deck: next } = addInstants(deck, COVER, [upload(1)]);
    expect(next.library).toBe(deck.library);
    expect(next.slides.slice(1)).toEqual(deck.slides.slice(1));
    expect(addInstants(deck, deck.slides[1].id, [upload(1)])).toEqual({ deck, added: 0 });
    expect(addInstants(deck, "gone", [upload(1)])).toEqual({ deck, added: 0 });
    expect(addInstants(deck, COVER, [])).toEqual({ deck, added: 0 });
  });
});

describe("updateInstant", () => {
  const id = frame(1).id;
  const first = (deck: Deck) => coverOf(deck).instants![0];

  it("cuts a note at 40 characters and keeps it as typed", () => {
    const deck = updateInstant(framed(), COVER, id, { note: "  Nástupiště 3  " });
    expect(first(deck).note).toBe("  Nástupiště 3  ");
    expect(first(updateInstant(framed(), COVER, id, { note: "x".repeat(50) })).note).toHaveLength(40);
    // Half of an emoji is not left at the cut.
    const note = first(updateInstant(framed(), COVER, id, { note: `${"x".repeat(39)}🚂` })).note;
    expect(note).toBe("x".repeat(39));
    valid(updateInstant(framed(), COVER, id, { note: "x".repeat(50) }));
  });

  it("stores the square frame as no key", () => {
    const wide = updateInstant(framed(), COVER, id, { shape: "wide" });
    expect(first(wide).shape).toBe("wide");
    const square = updateInstant(wide, COVER, id, { shape: "square" });
    expect(first(square)).not.toHaveProperty("shape");
    expect(updateInstant(framed(), COVER, id, { shape: "square" })).toEqual(framed());
  });

  it("rounds and holds a tilt, and null returns the frame to the fan", () => {
    expect(first(updateInstant(framed(), COVER, id, { tilt: 4.6 })).tilt).toBe(5);
    expect(first(updateInstant(framed(), COVER, id, { tilt: -30 })).tilt).toBe(-12);
    expect(first(updateInstant(framed(), COVER, id, { tilt: 30 })).tilt).toBe(12);
    expect(Object.is(first(updateInstant(framed(), COVER, id, { tilt: -0.2 })).tilt, 0)).toBe(true);
    const tilted = updateInstant(framed(), COVER, id, { tilt: 7 });
    expect(first(updateInstant(tilted, COVER, id, { tilt: null }))).not.toHaveProperty("tilt");
    const deck = framed();
    expect(updateInstant(deck, COVER, id, { tilt: Number.NaN })).toBe(deck);
  });

  it("adjusts only this frame's photo; undefined removes an adjustment", () => {
    const deck = updateInstant(framed(), COVER, id, { photo: { focus: { x: 0.1, y: 0.8 }, zoom: 2, darken: 0.3, blur: 4, gray: true } });
    expect(first(deck).photo).toEqual({ ...upload(1), focus: { x: 0.1, y: 0.8 }, zoom: 2, darken: 0.3, blur: 4, gray: true });
    expect(coverOf(deck).instants![1]).toEqual(frame(2));
    const plain = updateInstant(deck, COVER, id, { photo: { zoom: undefined, gray: undefined } });
    expect(first(plain).photo).toEqual({ ...upload(1), focus: { x: 0.1, y: 0.8 }, darken: 0.3, blur: 4 });
    valid(plain);
  });

  it("gives the same deck back when nothing changes", () => {
    const deck = framed();
    expect(updateInstant(deck, COVER, id, { note: "" })).toBe(deck);
    expect(updateInstant(deck, COVER, id, { tilt: null })).toBe(deck);
    expect(updateInstant(deck, COVER, id, { photo: { focus: { x: 0.5, y: 0.5 } } })).toBe(deck);
    expect(updateInstant(deck, COVER, id, { photo: { zoom: undefined } })).toBe(deck);
    expect(updateInstant(deck, COVER, "gone", { note: "x" })).toBe(deck);
    expect(updateInstant(deck, deck.slides[1].id, id, { note: "x" })).toBe(deck);
  });
});

describe("moveInstant, removeInstant and replaceInstantPhoto", () => {
  it("moves a frame left or right and does nothing at the ends", () => {
    const deck = framed(3);
    const ids = (value: Deck) => coverOf(value).instants!.map((instant) => instant.id.slice(-1));
    expect(ids(moveInstant(deck, COVER, frame(1).id, 1))).toEqual(["2", "1", "3"]);
    expect(ids(moveInstant(deck, COVER, frame(3).id, -1))).toEqual(["1", "3", "2"]);
    expect(moveInstant(deck, COVER, frame(1).id, -1)).toBe(deck);
    expect(moveInstant(deck, COVER, frame(3).id, 1)).toBe(deck);
    expect(moveInstant(deck, COVER, "gone", 1)).toBe(deck);
  });

  it("removes a frame, the last one with its key, and keeps the instant look", () => {
    const deck = framed(2, { instantLook: { ink: "marker-black" } });
    const one = removeInstant(deck, COVER, frame(1).id);
    expect(coverOf(one).instants).toEqual([frame(2)]);
    const none = removeInstant(one, COVER, frame(2).id);
    expect(coverOf(none)).not.toHaveProperty("instants");
    expect(coverOf(none).instantLook).toEqual({ ink: "marker-black" });
    expect(removeInstant(none, COVER, frame(2).id)).toBe(none);
  });

  it("replaces a frame's photo with a fresh copy and keeps its id, shape, note and tilt", () => {
    const deck = framed(2, { instants: [frame(1, { shape: "wide", note: "Cesta domů", tilt: -4, photo: upload(1, { zoom: 2 }) }), frame(2)] });
    const next = replaceInstantPhoto(deck, COVER, frame(1).id, PEXELS);
    expect(coverOf(next).instants![0]).toEqual({ id: frame(1).id, shape: "wide", note: "Cesta domů", tilt: -4, photo: instantCopy(PEXELS) });
    const plain = framed();
    expect(replaceInstantPhoto(plain, COVER, frame(1).id, upload(1, { zoom: 3 }))).toBe(plain);
  });
});

describe("setInstantLook", () => {
  it("stores what is given and removes what is undefined, the last key with instantLook", () => {
    const deck = framed();
    const marker = setInstantLook(deck, COVER, { ink: "marker-black", film: true });
    expect(coverOf(marker).instantLook).toEqual({ ink: "marker-black", film: true });
    const less = setInstantLook(marker, COVER, { film: undefined });
    expect(coverOf(less).instantLook).toEqual({ ink: "marker-black" });
    expect(coverOf(setInstantLook(less, COVER, { ink: undefined }))).not.toHaveProperty("instantLook");
    expect(setInstantLook(marker, COVER, { ink: "marker-black" })).toBe(marker);
    expect(setInstantLook(deck, COVER, { size: undefined })).toBe(deck);
  });
});

describe("other edits of the deck", () => {
  const settings = { showLogo: true, logoInk: "black" as const };
  const full = () => ({ ...framed(2, { instantLook: { size: "m" as const }, ...settings }), logo: newDeckLogo(MARK, true) });
  const textOf = (deck: Deck, index: number) => deck.slides[index] as TextSlide;

  it("duplicateSlide copies the frames, the look and the logo settings", () => {
    const deck = full();
    const { deck: next, id } = duplicateSlide(deck, COVER);
    const copy = next.slides.find((slide) => slide.id === id) as CoverSlide;
    expect(copy).toMatchObject({ instants: coverOf(deck).instants, instantLook: { size: "m" }, ...settings });
    expect(next.logo).toBe(deck.logo);
  });

  it("copyFormat copies the instant look and the logo settings, never the photos", () => {
    const deck = full();
    const plainCover: CoverSlide = { ...coverOf(base()), id: "0a1b2c3d-4e5f-4a6b-8c7d-000000000099", instants: [frame(3)], logoInk: "white" };
    const two = { ...deck, slides: [deck.slides[0], plainCover, ...deck.slides.slice(1)] };
    const copied = copyFormat(two, COVER, [plainCover.id]).slides[1] as CoverSlide;
    expect(copied.instants).toEqual([frame(3)]);
    expect(copied.instantLook).toEqual({ size: "m" });
    expect(copied.instantLook).not.toBe(coverOf(deck).instantLook);
    expect(copied).toMatchObject(settings);
    // A source without them takes them away.
    const back = copyFormat({ ...two, slides: [coverOf(base()), copied] }, COVER, [copied.id]).slides[1] as CoverSlide;
    expect(back).not.toHaveProperty("showLogo");
    expect(back).not.toHaveProperty("logoInk");
    expect(back).not.toHaveProperty("instantLook");
    expect(back.instants).toEqual([frame(3)]);
    // Between text slides the logo settings go too.
    const texts = { ...deck, slides: deck.slides.map((slide, index) => (index === 1 ? { ...slide, ...settings } : slide)) };
    expect(copyFormat(texts, texts.slides[1].id, [texts.slides[2].id]).slides[2]).toMatchObject(settings);
  });

  it("a split gives the new text slide the slide's logo settings", () => {
    const deck = { ...base(), slides: base().slides.map((slide, index) => (index === 1 ? { ...slide, ...settings } : slide)) };
    const slide = textOf(deck, 1);
    const { deck: next, id } = splitSlideAt(deck, slide.id, slide.body.indexOf("Po půl hodině"));
    expect(next.slides.find((item) => item.id === id)).toMatchObject(settings);
  });

  it("insertTextSlide and resplitDeck give new text slides no logo settings, and keep the frames and the logo", () => {
    const deck = { ...full(), slides: full().slides.map((slide, index) => (index === 1 ? { ...slide, ...settings } : slide)) };
    const inserted = insertTextSlide(deck, deck.slides[1].id);
    const fresh = inserted.deck.slides.find((slide) => slide.id === inserted.id)!;
    expect(fresh).not.toHaveProperty("showLogo");
    expect(fresh).not.toHaveProperty("logoInk");
    const resplit = resplitDeck(deck, metricsMeasureFor).deck;
    expect(resplit.logo).toBe(deck.logo);
    expect(resplit.slides[0]).toBe(deck.slides[0]);
    for (const slide of resplit.slides.filter((item) => item.kind === "text")) {
      expect(slide).not.toHaveProperty("showLogo");
      expect(slide).not.toHaveProperty("logoInk");
    }
  });

  it("applyLook keeps the frames, the instant look and the logo", () => {
    const deck = full();
    for (const preset of LOOK_PRESETS) {
      const next = applyLook(deck, preset);
      expect(coverOf(next).instants, preset.id).toEqual(coverOf(deck).instants);
      expect(coverOf(next).instantLook, preset.id).toEqual({ size: "m" });
      expect(coverOf(next), preset.id).toMatchObject(settings);
      expect(next.logo, preset.id).toBe(deck.logo);
    }
  });

  it("replaceStory keeps the frames, the logo and a text slide's logo settings", () => {
    const deck = { ...full(), slides: full().slides.map((slide, index) => (index === 1 ? { ...slide, ...settings } : slide)) };
    const cover = coverOf(deck);
    const next = replaceStory(deck, { text: "Ráno jsme došli na stanici.\n\nVlak už stál u nástupiště.", title: cover.title, subtitle: cover.subtitle }, metricsMeasureFor).deck;
    expect(coverOf(next).instants).toEqual(cover.instants);
    expect(coverOf(next).instantLook).toEqual({ size: "m" });
    expect(next.logo).toBe(deck.logo);
    expect(next.slides[1]).toMatchObject({ id: deck.slides[1].id, ...settings });
  });

  it("copyClosing keeps the closing slide's own logo settings", () => {
    const source = { ...(base().slides[3] as ClosingSlide), ...settings };
    expect(copyClosing(source, new Map())).toMatchObject(settings);
    expect(copyClosing(base().slides[3] as ClosingSlide, new Map())).not.toHaveProperty("showLogo");
  });

  it("Find and replace leave the notes alone", () => {
    const deck = framed(1, { instants: [frame(1, { note: "Nástupiště 3" })] });
    expect(findInDeck(deck, "Nástupiště")).toEqual([]);
    const replaced = replaceInDeckCounted(deck, "Nástupiště", "Peron");
    expect(replaced.replaced).toBe(0);
    expect(coverOf(replaced.deck).instants![0].note).toBe("Nástupiště 3");
  });

  it("removeFromLibrary and adjustPhoto leave the frames' own copies alone", () => {
    const deck = { ...framed(1), photo: upload(1), library: [upload(1)] };
    expect(coverOf(removeFromLibrary(deck, upload(1))).instants).toEqual([frame(1)]);
    const adjusted = adjustPhoto(deck, COVER, { zoom: 2 }, "everywhere");
    expect(adjusted.photo).toMatchObject({ zoom: 2 });
    expect(coverOf(adjusted).instants).toEqual([frame(1)]);
  });
});
