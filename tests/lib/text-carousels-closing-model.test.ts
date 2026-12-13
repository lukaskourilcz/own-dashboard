import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { OutlineEditor } from "@/components/text-carousels/outline-editor";
import { slideIssues, warningLevel, warningText } from "@/components/text-carousels/slide-issues";
import { TooltipProvider } from "@/components/ui/tooltip";
import { demoCarousel } from "@/lib/demo/text-carousel-demo";
import { textCarousels } from "@/lib/i18n/sections/text-carousels";
import { drawSlide, photoKey } from "@/lib/text-carousels/canvas";
import {
  addLogo,
  appendClosing,
  BUILT_IN_LOGOS,
  closingIndex,
  closingPhotos,
  copyClosing,
  logoIndex,
  moveLogo,
  newClosingSlide,
  newestClosing,
  pinClosingLast,
  shownPhoto,
  slideImages,
  slidesMissingPicture,
} from "@/lib/text-carousels/closing";
import { createDeck, findInDeck, replaceInDeck, replaceInDeckCounted } from "@/lib/text-carousels/deck";
import { layoutSlide, type DrawOp, type SlideLayout, type SlideWarning } from "@/lib/text-carousels/layout";
import { metricsMeasureFor } from "@/lib/text-carousels/metrics";
import {
  DEFAULT_CLOSING_BACKGROUND,
  DeckSchema,
  LOGO_NAME_MAX,
  LogoSchema,
  MAX_LOGOS,
  MAX_SLIDES,
  closingPictures,
  emptyTextSlide,
  newId,
  pictureKey,
  picturePhoto,
  slideText,
  uploadPaths,
  type Carousel,
  type ClosingSlide,
  type Deck,
  type Format,
  type Photo,
  type Picture,
  type Slide,
} from "@/lib/text-carousels/model";
import { replaceStory, textRoom } from "@/lib/text-carousels/replace-story";

/** The closing slide's data, its helpers and the parts of the editor that already know it. Pictures are made-up paths. */
const measureFor = metricsMeasureFor;
const { en, cs } = textCarousels;
const OWNER = "0b9d6c1e-52a7-4c1f-9a3e-7d5f2b8c4e10";
const CAROUSEL = "5d2f8a41-7c36-4e9b-a1d0-3b6c9e7f2a48";
const OTHER_CAROUSEL = "7c4e2a90-1b3d-4f5e-8a6c-2d4f6b8a0c1e";
const file = (name: string, ext = "png", carousel = CAROUSEL) => `${OWNER}/${carousel}/${name}.${ext}`;

const BOOK: Picture = { path: file("11111111-1111-4111-8111-111111111111"), width: 600, height: 900, alpha: true };
const AUDIOBOOK: Picture = { path: file("22222222-2222-4222-8222-222222222222", "jpg"), width: 900, height: 900 };
const LOGO: Picture = { path: file("33333333-3333-4333-8333-333333333333"), width: 400, height: 120, alpha: true };
const PHOTO: Photo = { kind: "upload", path: file("44444444-4444-4444-8444-444444444444", "jpg"), focus: { x: 0.5, y: 0.4 } };

/** A closing slide as the editor adds it: no heading, no covers, no shops, white plates and a glow. */
function blank(caption = ""): ClosingSlide {
  return { id: newId(), kind: "closing", heading: "", caption, book: null, audiobook: null, logos: [], plates: true, background: { kind: "generated", style: "glow", palette: [], variant: 0 } };
}

/** A finished closing slide: a heading, both covers, two shops (one with a logo file) and a mist background. */
function finished(change: Partial<ClosingSlide> = {}): ClosingSlide {
  return {
    ...blank("Dostupná na všech platformách"),
    heading: "Noční vlak",
    book: BOOK,
    audiobook: AUDIOBOOK,
    logos: [{ name: "Obchod A", picture: LOGO }, { name: "Aplikace B" }],
    background: { kind: "generated", style: "mist", palette: ["#2a1f4d", "#c84f8a", "#9fd04b"], variant: 7 },
    ...change,
  };
}

function demoDeck(): Deck {
  return demoCarousel().deck;
}

function withClosing(slide: ClosingSlide = finished(), deck: Deck = demoDeck()): Deck {
  return { ...deck, slides: [...deck.slides, slide] };
}

/** The deck as the database reads it back. */
const stored = (deck: Deck) => JSON.parse(JSON.stringify(deck));

describe("the closing slide in the stored deck", () => {
  it("reads a deck saved before the closing slide existed exactly as before", () => {
    const deck = demoDeck();
    expect(DeckSchema.parse(stored(deck))).toEqual(stored(deck));
  });

  it("reads a deck with a closing slide back unchanged", () => {
    const deck = withClosing(finished({ hidden: true, photo: null, plates: false }));
    expect(DeckSchema.parse(stored(deck))).toEqual(stored(deck));
    // Every background kind and style is stored as it is.
    for (const kind of ["generated", "photo", "plain"] as const) {
      for (const style of ["glow", "linear", "mist", "blur", "solid"] as const) {
        const other = withClosing(finished({ background: { kind, style, palette: [], variant: 999 } }));
        expect(DeckSchema.parse(stored(other))).toEqual(stored(other));
      }
    }
  });

  it("refuses a closing slide that breaks a rule, so an old or broken deck is never saved over", () => {
    const broken: Array<[string, (slide: ClosingSlide) => unknown]> = [
      ["an unknown kind", (slide) => ({ ...slide, kind: "end" })],
      ["a heading of 81 characters", (slide) => ({ ...slide, heading: "x".repeat(81) })],
      ["a line of 121 characters", (slide) => ({ ...slide, caption: "x".repeat(121) })],
      ["13 logos", (slide) => ({ ...slide, logos: Array.from({ length: 13 }, (_, index) => ({ name: `Obchod ${index}` })) })],
      ["an empty logo name", (slide) => ({ ...slide, logos: [{ name: "" }] })],
      ["a logo name of spaces", (slide) => ({ ...slide, logos: [{ name: "   " }] })],
      ["a logo name of a zero-width space", (slide) => ({ ...slide, logos: [{ name: "\u200B" }] })],
      ["a logo name of 41 characters", (slide) => ({ ...slide, logos: [{ name: "x".repeat(41) }] })],
      ["a picture outside the carousel folders", (slide) => ({ ...slide, book: { ...BOOK, path: "../covers/book.png" } })],
      ["a GIF picture", (slide) => ({ ...slide, book: { ...BOOK, path: BOOK.path.replace(".png", ".gif") } })],
      ["a picture 0 px wide", (slide) => ({ ...slide, audiobook: { ...AUDIOBOOK, width: 0 } })],
      ["a picture 4,097 px tall", (slide) => ({ ...slide, audiobook: { ...AUDIOBOOK, height: 4097 } })],
      ["a logo file outside the folders", (slide) => ({ ...slide, logos: [{ name: "Obchod A", picture: { ...LOGO, path: "https://example.com/logo.png" } }] })],
      ["no background", (slide) => ({ ...slide, background: undefined })],
      ["an unknown background kind", (slide) => ({ ...slide, background: { ...slide.background, kind: "video" } })],
      ["an unknown background style", (slide) => ({ ...slide, background: { ...slide.background, style: "sparkle" } })],
      ["six palette colours", (slide) => ({ ...slide, background: { ...slide.background, palette: Array.from({ length: 6 }, () => "#123456") } })],
      ["a palette colour by name", (slide) => ({ ...slide, background: { ...slide.background, palette: ["red"] } })],
      ["a negative variant", (slide) => ({ ...slide, background: { ...slide.background, variant: -1 } })],
      ["a variant over 999", (slide) => ({ ...slide, background: { ...slide.background, variant: 1000 } })],
      ["a variant that is not whole", (slide) => ({ ...slide, background: { ...slide.background, variant: 1.5 } })],
      ["no plates choice", (slide) => ({ ...slide, plates: undefined })],
    ];
    for (const [name, breakIt] of broken) {
      const deck = { ...stored(demoDeck()), slides: [...stored(demoDeck()).slides, breakIt(stored(withClosing()).slides.at(-1))] };
      expect(DeckSchema.safeParse(deck).success, name).toBe(false);
    }
  });

  it("keeps covers and logo files from the cleanup that deletes unused uploads", () => {
    const deck = { ...withClosing(finished({ photo: PHOTO })), library: [] };
    expect([...uploadPaths(deck)].sort()).toEqual([BOOK.path, AUDIOBOOK.path, LOGO.path, PHOTO.path].sort());
    expect(closingPictures(finished())).toEqual([BOOK, AUDIOBOOK, LOGO]);
    expect(closingPictures(demoDeck().slides[1])).toEqual([]);
  });

  it("reads the heading, the line and the shops for the slide's accessible name", () => {
    expect(slideText(finished())).toBe("Noční vlak. Dostupná na všech platformách. Obchod A, Aplikace B");
    expect(slideText(finished({ heading: "", logos: [] }))).toBe("Dostupná na všech platformách");
    expect(slideText(blank())).toBe("");
  });

  it("finds a loaded picture under the key the photo cache uses", () => {
    for (const picture of [BOOK, AUDIOBOOK, LOGO]) expect(pictureKey(picture)).toBe(photoKey(picturePhoto(picture)));
    expect(picturePhoto(BOOK)).toEqual({ kind: "upload", path: BOOK.path, focus: { x: 0.5, y: 0.5 } });
  });
});

describe("find and replace on the closing slide", () => {
  it("finds the heading as a title and the line as text, and leaves the shop names alone", () => {
    const closing = finished({ heading: "Vlak do Kosmasu", caption: "Vlak i audiokniha všude", logos: [{ name: "Vlakový obchod" }] });
    const deck = { ...withClosing(closing), slides: [closing] };
    expect(findInDeck(deck, "vlak")).toEqual([{ slideId: closing.id, field: "title", count: 1 }, { slideId: closing.id, field: "body", count: 1 }]);
    const replaced = replaceInDeck(deck, "vlak", "rychlík").slides[0] as ClosingSlide;
    expect([replaced.heading, replaced.caption]).toEqual(["Rychlík do Kosmasu", "Rychlík i audiokniha všude"]);
    expect(replaced.logos).toEqual(closing.logos);
  });

  it("finds and replaces in the line under the logos too, within its 120 characters", () => {
    const closing = finished({ caption: "napsala: Eva Vzorová", footer: "Dostupná na všech platformách" });
    const deck = { ...withClosing(closing), slides: [closing] };
    expect(findInDeck(deck, "všech")).toEqual([{ slideId: closing.id, field: "footer", count: 1 }]);
    const replaced = replaceInDeckCounted(deck, "všech", "mnoha");
    expect((replaced.deck.slides[0] as ClosingSlide).footer).toBe("Dostupná na mnoha platformách");
    expect([replaced.replaced, replaced.skipped]).toEqual([1, 0]);
    const skipped = replaceInDeckCounted(deck, "všech", "b".repeat(120));
    expect((skipped.deck.slides[0] as ClosingSlide).footer).toBe("Dostupná na všech platformách");
    expect([skipped.replaced, skipped.skipped]).toEqual([0, 1]);
    // A slide saved before the line under the logos is left without one.
    const old = finished();
    expect("footer" in (replaceInDeck({ ...demoDeck(), slides: [old] }, "vlak", "rychlík").slides[0] as ClosingSlide)).toBe(false);
  });

  it("keeps the heading and the line within their limits", () => {
    const closing = finished({ heading: "a", caption: "a" });
    // A replacement longer than the field may be leaves the field as it was and counts the match as skipped.
    const counted = replaceInDeckCounted({ ...demoDeck(), slides: [closing] }, "a", "b".repeat(300), true);
    const replaced = counted.deck.slides[0] as ClosingSlide;
    expect([replaced.heading, replaced.caption]).toEqual(["a", "a"]);
    expect([counted.replaced, counted.skipped]).toEqual([0, 2]);
    // One that fits the heading's 80 and the line's 120 characters is made.
    const fits = replaceInDeckCounted({ ...demoDeck(), slides: [closing] }, "a", "b".repeat(100), true);
    const made = fits.deck.slides[0] as ClosingSlide;
    expect([made.heading, made.caption.length, fits.replaced, fits.skipped]).toEqual(["a", 100, 1, 1]);
    expect(DeckSchema.safeParse(stored({ ...demoDeck(), slides: [made] })).success).toBe(true);
  });
});

describe("the outline with a closing slide", () => {
  it("shows the closing slide as a row with its heading, or its first line with text when there is none", () => {
    const render = (slide: ClosingSlide, t: typeof en) => {
      const deck = withClosing(slide);
      const outline = createElement(OutlineEditor, { deck, activeId: deck.slides[0].id, issues: new Map(), onActivate: () => {}, onChangeBody: () => {}, onSplit: () => {}, onMergeUp: () => {}, onRemove: () => {}, t });
      return renderToStaticMarkup(createElement(TooltipProvider, null, outline));
    };
    expect(render(finished(), en)).toContain("Closing · </span><span class=\"font-medium text-foreground\">Noční vlak</span>");
    expect(render(finished({ heading: " " }), cs)).toContain("Závěr · </span><span class=\"font-medium text-foreground\">Dostupná na všech platformách</span>");
    expect(render(blank(), en)).toContain(`Closing · </span><span class="text-foreground-subtle">${en.outline.untitled}</span>`);
    expect(render({ ...blank(), footer: "Available on all platforms" }, en)).toContain("Closing · </span><span class=\"font-medium text-foreground\">Available on all platforms</span>");
  });
});

describe("the closing slide's background so far", () => {
  const ops = (layout: SlideLayout, kind: DrawOp["kind"]) => layout.ops.filter((op) => op.kind === kind);

  it("draws the carousel photo only when the background is the photo", () => {
    const deck = { ...demoDeck(), photo: PHOTO };
    const band = deck.style.bandColor;
    const first = (slide: ClosingSlide, on: Deck = deck) => layoutSlide(slide, withClosing(slide, on), measureFor).ops;
    const showsPhoto = (ops: DrawOp[]) => ops.some((op) => op.kind === "photo" && op.photo?.kind === "upload" && op.photo.path === PHOTO.path);
    const styled = (kind: "generated" | "plain", style: "glow" | "mist" | "blur") => finished({ background: { ...finished().background, kind, style } });
    for (const slide of [blank(), styled("generated", "glow"), styled("generated", "mist"), styled("generated", "blur"), styled("plain", "glow")]) {
      expect(showsPhoto(first(slide)), `${slide.background.kind} ${slide.background.style}`).toBe(false);
    }
    // The band colour alone: the ground in the band colour, or a solid band colour over it.
    const [ground, over] = first(styled("plain", "glow"));
    expect((ground.kind === "photo" && ground.ground === band) || (over?.kind === "rect" && over.color === band && over.alpha === 1)).toBe(true);
    // The photo shows under a veil of the band colour at least 0.8 opaque, and without a photo the veil is solid.
    const photo = finished({ background: { ...finished().background, kind: "photo" } });
    expect(first(photo).slice(0, 2)).toEqual([
      { kind: "photo", photo: PHOTO, ground: "#24222f" },
      { kind: "rect", x: 0, y: 0, w: 1080, h: 1350, color: band, alpha: 0.9 },
    ]);
    expect(first(photo, { ...deck, style: { ...deck.style, bandOpacity: 0.3 } })[1]).toMatchObject({ alpha: 0.8 });
    expect(first(photo, demoDeck())[1]).toMatchObject({ alpha: 1 });
  });

  it("shows the handle but no slide number and no swipe arrow", () => {
    const deck = { ...demoDeck(), style: { ...demoDeck().style, numbering: true, swipe: true, handle: "@nocni.vlak" } };
    const closing = finished();
    const layout = layoutSlide(closing, withClosing(closing, deck), measureFor, { index: 3, total: 4 });
    expect(ops(layout, "arrow")).toEqual([]);
    const texts = ops(layout, "text").map((op) => (op as Extract<DrawOp, { kind: "text" }>).text);
    expect(texts).toContain("@nocni.vlak");
    expect(texts).not.toContain("4/4");
  });
});

describe("making and placing the closing slide", () => {
  it("loads the covers and logo files under the keys the canvas looks for", () => {
    expect(closingPhotos(finished()).map(photoKey)).toEqual([BOOK, AUDIOBOOK, LOGO].map(pictureKey));
    expect(closingPhotos(demoDeck().slides[1])).toEqual([]);
  });

  it("starts with the line under the logos, white plates and a glow in the carousel's colours", () => {
    const slide = newClosingSlide(en.closing.defaultCaption);
    expect(slide).toMatchObject({ kind: "closing", heading: "", caption: "", footer: "Available on all platforms", book: null, audiobook: null, logos: [], plates: true });
    expect(slide.background).toEqual({ kind: "generated", style: "glow", palette: [], variant: 0 });
    expect(slide.photo).toBeUndefined();
    expect(slide.hidden).toBeUndefined();
    expect(newClosingSlide(cs.closing.defaultCaption).footer).toBe("Dostupná na všech platformách");
    expect({ ...newClosingSlide("Řádek"), id: "x" }).toEqual({ ...blank(), footer: "Řádek", id: "x" });
    // Two new slides never share a palette, and the default stays empty.
    const other = newClosingSlide("");
    other.background.palette.push("#000000");
    expect(slide.background.palette).toEqual([]);
    expect(DEFAULT_CLOSING_BACKGROUND.palette).toEqual([]);
    expect(newClosingSlide("x".repeat(200)).footer).toHaveLength(120);
    expect(DeckSchema.safeParse(stored(withClosing(slide))).success).toBe(true);
  });

  it("moves closing slides to the end and leaves a deck that needs no move alone", () => {
    const [cover, first, second] = demoDeck().slides;
    const closing = finished();
    expect(pinClosingLast([closing, cover, first, second])).toEqual([cover, first, second, closing]);
    expect(pinClosingLast([cover, closing, first, second])).toEqual([cover, first, second, closing]);
    const settled = [cover, first, second, closing];
    expect(pinClosingLast(settled)).toBe(settled);
    const without = [cover, first, second];
    expect(pinClosingLast(without)).toBe(without);
    expect(closingIndex(settled)).toBe(3);
    expect(closingIndex(without)).toBe(-1);
  });

  it("adds the closing slide at the end, but never to a full carousel or a second time", () => {
    const deck = demoDeck();
    const closing = finished();
    const added = appendClosing(deck, closing);
    expect(added.slides.map((slide) => slide.id)).toEqual([...deck.slides.map((slide) => slide.id), closing.id]);
    expect(appendClosing(added, finished())).toBe(added);
    const full: Deck = { ...deck, slides: [...deck.slides, ...Array.from({ length: MAX_SLIDES - deck.slides.length }, () => emptyTextSlide("Text"))] };
    expect(appendClosing(full, closing)).toBe(full);
  });

  it("copies a closing slide into another carousel with only the pictures uploaded there", () => {
    const source = finished({ hidden: true, photo: PHOTO });
    const copiedBook = file("55555555-5555-4555-8555-555555555555", "png", OTHER_CAROUSEL);
    const copiedLogo = file("66666666-6666-4666-8666-666666666666", "png", OTHER_CAROUSEL);
    const copy = copyClosing(source, new Map([[BOOK.path, copiedBook], [LOGO.path, copiedLogo]]));
    expect(copy.id).not.toBe(source.id);
    expect(copy.book).toEqual({ ...BOOK, path: copiedBook });
    // The audiobook could not be copied, so the copy has none rather than one in the other carousel's folder.
    expect(copy.audiobook).toBeNull();
    expect(copy.logos).toEqual([{ name: "Obchod A", picture: { ...LOGO, path: copiedLogo } }, { name: "Aplikace B" }]);
    expect([copy.heading, copy.caption, copy.plates]).toEqual([source.heading, source.caption, source.plates]);
    expect(copy.background).toEqual(source.background);
    expect(copy.background.palette).not.toBe(source.background.palette);
    // Its own photo belongs to the other carousel, and a hidden source still gives a shown copy.
    expect(copy.photo).toBeUndefined();
    expect(copy.hidden).toBeUndefined();
    expect(copyClosing(finished({ photo: null }), new Map()).photo).toBeNull();
    const none = copyClosing(source, new Map());
    expect([none.book, none.audiobook, none.logos]).toEqual([null, null, [{ name: "Obchod A" }, { name: "Aplikace B" }]]);
    expect(closingPictures(copy).every((picture) => picture.path.includes(OTHER_CAROUSEL))).toBe(true);
  });

  it("starts from the closing slide of the newest other carousel", () => {
    const carousel = (id: string, deck: Deck): Carousel => ({ id, title: "Noční vlak", deck, updatedAt: "2026-12-13T09:00:00.000Z" });
    const mine = finished({ heading: "Tenhle karusel" });
    const newer = finished({ heading: "Novější" });
    const older = finished({ heading: "Starší" });
    // Newest first, as the store lists them.
    const list = [carousel(CAROUSEL, withClosing(mine)), carousel("a0000000-0000-4000-8000-000000000001", demoDeck()), carousel(OTHER_CAROUSEL, withClosing(newer)), carousel("a0000000-0000-4000-8000-000000000002", withClosing(older))];
    expect(newestClosing(list, CAROUSEL)).toBe(newer);
    expect(newestClosing(list.slice(0, 2), CAROUSEL)).toBeNull();
    expect(newestClosing([], CAROUSEL)).toBeNull();
  });

  it("knows which slides still wait for a cover or logo file", () => {
    const closing = finished();
    const slides: Slide[] = [...demoDeck().slides, closing];
    const loaded = new Set([BOOK, AUDIOBOOK].map(pictureKey));
    expect(slidesMissingPicture(slides, loaded)).toEqual([closing]);
    loaded.add(pictureKey(LOGO));
    expect(slidesMissingPicture(slides, loaded)).toEqual([]);
    expect(slidesMissingPicture([newClosingSlide("")], new Set())).toEqual([]);
  });

  it("waits for the photo of a closing slide only when its background is the photo", () => {
    const deck = { ...demoDeck(), photo: PHOTO };
    const generated = finished();
    expect(shownPhoto(deck, generated)).toBeNull();
    expect(slideImages(deck, generated)).toEqual(closingPhotos(generated));
    const photo = finished({ background: { ...generated.background, kind: "photo" } });
    expect(shownPhoto(deck, photo)).toEqual(PHOTO);
    expect(slideImages(deck, photo)).toEqual([PHOTO, ...closingPhotos(photo)]);
    expect(shownPhoto(deck, finished({ background: { ...generated.background, kind: "plain" } }))).toBeNull();
    expect(slideImages(deck, deck.slides[1])).toEqual([PHOTO]);
    expect(slideImages(demoDeck(), deck.slides[1])).toEqual([]);
  });

  it("adds shops by name once, up to twelve, and moves them", () => {
    const one = addLogo([], "  Obchod   A ");
    expect(one).toEqual({ logos: [{ name: "Obchod A" }], refused: null });
    expect(addLogo(one.logos, "obchod a").refused).toBe("duplicate");
    expect(addLogo(one.logos, "   ").refused).toBe("empty");
    expect(addLogo([], "x".repeat(60)).logos[0].name).toHaveLength(LOGO_NAME_MAX);
    const full = Array.from({ length: MAX_LOGOS }, (_, index) => ({ name: `Obchod ${index}` }));
    expect(addLogo(full, "Další").refused).toBe("full");
    expect(addLogo(full, "Další").logos).toEqual(full);
    expect(logoIndex(full, " OBCHOD  3 ")).toBe(3);
    expect(logoIndex(full, "Jiný")).toBe(-1);
    const logos = [{ name: "A" }, { name: "B" }, { name: "C" }];
    expect(moveLogo(logos, 1, -1).map((logo) => logo.name)).toEqual(["B", "A", "C"]);
    expect(moveLogo(logos, 1, 1).map((logo) => logo.name)).toEqual(["A", "C", "B"]);
    expect(moveLogo(logos, 0, -1)).toBe(logos);
    expect(moveLogo(logos, 2, 1)).toBe(logos);
    // The built-in shops are names only, each short enough and listed once.
    expect(new Set(BUILT_IN_LOGOS.map((name) => name.toLowerCase())).size).toBe(BUILT_IN_LOGOS.length);
    expect(BUILT_IN_LOGOS.every((name) => name.length <= LOGO_NAME_MAX)).toBe(true);
  });

  it("never cuts a shop name inside an emoji and refuses a name that shows nothing", () => {
    // A cut through an emoji leaves half of it, which the database refuses to store.
    expect(addLogo([], "a".repeat(39) + "\uD83D\uDE00").logos[0].name).toBe("a".repeat(39));
    expect(addLogo([], "a".repeat(38) + "\uD83D\uDE00").logos[0].name).toBe("a".repeat(38) + "\uD83D\uDE00");
    // Soft hyphens, zero-width spaces and joiners, direction marks, word joiners and byte order marks take no room.
    for (const invisible of ["\u200B", "\u00AD", "\u2060\uFEFF", " \u200C\u200D\u200E\u200F "]) {
      expect(addLogo([], invisible).refused, JSON.stringify(invisible)).toBe("empty");
      expect(LogoSchema.safeParse({ name: invisible }).success, JSON.stringify(invisible)).toBe(false);
    }
    expect(addLogo([], "Kos\u200Bmas\u00AD").logos[0].name).toBe("Kosmas");
    expect(addLogo([{ name: "Kosmas" }], "\u2060Kosmas\u200B").refused).toBe("duplicate");
    expect(addLogo([], "\u200B".repeat(30) + "Obchod A" + "x".repeat(40)).logos[0].name).toBe("Obchod A" + "x".repeat(32));
  });
});

describe("closing slide warnings", () => {
  const closingWarnings: SlideWarning[] = [
    { kind: "covers-missing" },
    { kind: "cover-missing", cover: "book" },
    { kind: "cover-missing", cover: "audiobook" },
    { kind: "too-long", part: "heading" },
    { kind: "too-long", part: "caption" },
    { kind: "too-long", part: "logos" },
    { kind: "soft", cover: "book", height: 556 },
    { kind: "soft", cover: "audiobook", height: 445 },
  ];

  it("says what is wrong in both languages", () => {
    expect(closingWarnings.map((warning) => warningText(warning, en.editor))).toEqual([
      "Add the book cover, the audiobook cover or both.",
      "There is no book cover, so only the audiobook is shown.",
      "There is no audiobook cover, so only the book is shown.",
      "The heading does not fit on two lines. Shorten it.",
      "The line under the covers does not fit on two lines. Shorten it.",
      "The logos do not fit on three rows. Remove some.",
      "The book cover is small and may look blurry. Upload one at least 556 px tall.",
      "The audiobook cover is small and may look blurry. Upload one at least 445 px tall.",
    ]);
    expect(closingWarnings.map((warning) => warningText(warning, cs.editor))).toEqual([
      "Přidej obálku knihy, audioknihy nebo obě.",
      "Chybí obálka knihy, takže je vidět jen audiokniha.",
      "Chybí obálka audioknihy, takže je vidět jen kniha.",
      "Nadpis se nevejde na dva řádky. Zkrať ho.",
      "Text pod obálkami se nevejde na dva řádky. Zkrať ho.",
      "Loga se nevejdou do tří řádků. Některá odeber.",
      "Obálka knihy je malá a může být rozmazaná. Nahraj ji aspoň 556 px vysokou.",
      "Obálka audioknihy je malá a může být rozmazaná. Nahraj ji aspoň 445 px vysokou.",
    ]);
    // The warnings of text slides read as before.
    expect(warningText({ kind: "too-wide", words: ["a", "b"] }, en.editor)).toBe("Too long for one line: a, b");
  });

  it("stops a closing slide without covers or with text that does not fit, and only notes the rest", () => {
    expect(closingWarnings.map(warningLevel)).toEqual(["error", "info", "info", "error", "error", "error", "info", "info"]);
    expect([{ kind: "empty" }, { kind: "overflow" }, { kind: "shrunk", size: 30 }, { kind: "too-wide", words: ["x"] }].map((warning) => warningLevel(warning as SlideWarning))).toEqual(["error", "error", "info", "info"]);
  });

  it("lists a shown closing slide without covers as an error and skips a hidden one", () => {
    const closing = blank(cs.closing.defaultCaption);
    const issues = slideIssues(withClosing(closing), measureFor, cs).filter((issue) => issue.slideId === closing.id);
    expect(issues).toEqual([{ slideId: closing.id, level: "error", kind: "covers-missing", text: cs.editor.closingWarnings.coversMissing }]);
    expect(slideIssues(withClosing({ ...closing, hidden: true }), measureFor, cs).some((issue) => issue.slideId === closing.id)).toBe(false);
  });
});

describe("the boxes for missing covers", () => {
  it("reports the missing covers and gives boxes where they go in every format", () => {
    const heights: Record<Format, number> = { "4:5": 1350, "3:4": 1440, "1:1": 1080 };
    for (const format of ["4:5", "3:4", "1:1"] as const) {
      const deck = { ...withClosing(blank()), format };
      const layout = layoutSlide(deck.slides.at(-1)!, deck, measureFor);
      expect(layout.height, format).toBe(heights[format]);
      expect(layout.warnings, format).toEqual([{ kind: "covers-missing" }]);
      const [book, audiobook] = layout.slots ?? [];
      expect([book?.part, audiobook?.part], format).toEqual(["book", "audiobook"]);
      // A 2:3 book and a square audiobook 0.8 as tall, standing side by side on one line, centred on the slide.
      expect(book.w / book.h, format).toBeCloseTo(2 / 3, 2);
      expect(audiobook.w, format).toBe(audiobook.h);
      expect(Math.abs(audiobook.h - 0.8 * book.h), format).toBeLessThanOrEqual(1);
      expect(Math.abs(book.y + book.h - (audiobook.y + audiobook.h)), format).toBeLessThanOrEqual(1);
      expect(book.x + book.w, format).toBeLessThan(audiobook.x);
      expect(Math.abs(book.x - (1080 - audiobook.x - audiobook.w)), format).toBeLessThanOrEqual(1);
      for (const slot of [book, audiobook]) {
        // Clear of the side margins, of the handle pill at the top (40 + 52) and of the bottom edge.
        expect(slot.x, format).toBeGreaterThanOrEqual(72);
        expect(slot.x + slot.w, format).toBeLessThanOrEqual(1008);
        expect(slot.y, format).toBeGreaterThanOrEqual(92);
        expect(slot.y + slot.h, format).toBeLessThanOrEqual(layout.height - 64);
        expect(slot.radius, format).toBeGreaterThan(0);
      }
      // Boxes are never drawn: they cannot reach a download.
      for (const slot of layout.slots ?? []) expect(layout.ops.some((op) => "x" in op && "y" in op && op.x === slot.x && op.y === slot.y), format).toBe(false);
    }
  });

  it("names the one missing cover and draws no boxes once a cover is there", () => {
    const deck = demoDeck();
    const one = (slide: ClosingSlide) => layoutSlide(slide, withClosing(slide, deck), measureFor);
    expect(one(finished({ book: null })).warnings).toEqual([{ kind: "cover-missing", cover: "book" }]);
    expect(one(finished({ audiobook: null })).warnings).toEqual([{ kind: "cover-missing", cover: "audiobook" }]);
    expect(one(finished({ audiobook: null })).slots).toBeUndefined();
    expect(one(finished()).warnings).toEqual([]);
  });

  it("marks the boxes for a light background so they are drawn dark", () => {
    const light = { ...demoDeck(), style: { ...demoDeck().style, bandColor: "#f5efe6" } };
    // A plain background is the band colour alone, so the boxes follow the band. What a generated background
    // with no palette draws under them is the engine's choice, so it is not fixed here.
    const closing = blank();
    closing.background = { ...closing.background, kind: "plain" };
    expect(layoutSlide(closing, withClosing(closing, light), measureFor).slots?.every((slot) => slot.light)).toBe(true);
    expect(layoutSlide(closing, withClosing(closing), measureFor).slots?.every((slot) => !slot.light)).toBe(true);
    const pale = finished({ book: null, audiobook: null, background: { kind: "generated", style: "glow", palette: ["#fafafa", "#e0e0e0"], variant: 0 } });
    expect(layoutSlide(pale, withClosing(pale), measureFor).slots?.every((slot) => slot.light)).toBe(true);
  });
});

type Call = { name: string; args: unknown[]; alpha: unknown; fill: unknown };

/**
 * A 2D context that draws nothing and writes down every call, with gradients that remember their colours. Like a
 * browser, a gradient throws on a colour it cannot read or an offset outside 0 to 1.
 */
function recordingContext(): { context: CanvasRenderingContext2D; calls: Call[] } {
  const calls: Call[] = [];
  const state: Record<string, unknown> = {};
  const gradient = (name: string) => (...args: unknown[]) => {
    calls.push({ name, args, alpha: state.globalAlpha, fill: state.fillStyle });
    const stops: unknown[] = [];
    const addColorStop = (offset: number, color: string) => {
      if (!(offset >= 0 && offset <= 1)) throw new RangeError(`offset ${offset}`);
      if (!/^rgba\(\d{1,3}, \d{1,3}, \d{1,3}, \d+(\.\d+)?\)$/.test(color)) throw new SyntaxError(`colour ${color}`);
      stops.push([offset, color]);
    };
    return { kind: name, args, stops, addColorStop };
  };
  state.createLinearGradient = gradient("createLinearGradient");
  state.createRadialGradient = gradient("createRadialGradient");
  const context = new Proxy(state, {
    get: (target, name: string) => (name in target ? target[name] : (...args: unknown[]) => { calls.push({ name, args, alpha: target.globalAlpha, fill: target.fillStyle }); }),
    set: (target, name: string, value: unknown) => {
      target[name] = value;
      return true;
    },
  });
  return { context: context as unknown as CanvasRenderingContext2D, calls };
}

const GROUND: DrawOp = { kind: "photo", photo: null, ground: "#24222f" };
const layoutOf = (...ops: DrawOp[]): SlideLayout => ({ width: 1080, height: 1350, ops: [GROUND, ...ops], warnings: [] });

describe("drawing the closing slide's ops", () => {
  it("draws a faint placeholder for a picture and never the picture's box itself", () => {
    const { context, calls } = recordingContext();
    drawSlide(context, layoutOf({ kind: "image", picture: BOOK, x: 108, y: 275, w: 371, h: 556, radius: 12, shadow: null, edge: null, placeholder: "#ffffff" }), new Map(), 2);
    const fills = calls.filter((call) => call.name === "fill");
    expect(fills).toEqual([{ name: "fill", args: [], alpha: 0.12, fill: "#ffffff" }]);
    expect(calls.some((call) => call.name === "drawImage")).toBe(false);
    expect(calls.find((call) => call.name === "roundRect")?.args).toEqual([108, 275, 371, 556, 12]);
  });

  it("fills a box with a linear or a radial gradient of see-through colours", () => {
    const { context, calls } = recordingContext();
    drawSlide(context, layoutOf(
      { kind: "gradient", x: 0, y: 0, w: 1080, h: 1350, geometry: { kind: "linear", x0: 0, y0: 0, x1: 1080, y1: 1350 }, stops: [{ offset: 0, color: "#2a1f4d", alpha: 1 }, { offset: 1.2, color: "#c84f8a", alpha: 0.5 }] },
      { kind: "gradient", x: 0, y: 0, w: 1080, h: 1350, geometry: { kind: "radial", x0: 540, y0: 600, r0: 0, x1: 540, y1: 600, r1: 700 }, stops: [{ offset: 0, color: "#9fd04b", alpha: 0.6 }, { offset: 1, color: "#9fd04b", alpha: 0 }] },
    ), new Map());
    const fills = calls.filter((call) => call.name === "fillRect").slice(1);
    expect(fills.map((call) => call.args)).toEqual([[0, 0, 1080, 1350], [0, 0, 1080, 1350]]);
    expect(fills.map((call) => (call.fill as { kind: string; args: unknown[]; stops: unknown[] }))).toEqual([
      { kind: "createLinearGradient", args: [0, 0, 1080, 1350], stops: [[0, "rgba(42, 31, 77, 1)"], [1, "rgba(200, 79, 138, 0.5)"]], addColorStop: expect.any(Function) },
      { kind: "createRadialGradient", args: [540, 600, 0, 540, 600, 700], stops: [[0, "rgba(159, 208, 75, 0.6)"], [1, "rgba(159, 208, 75, 0)"]], addColorStop: expect.any(Function) },
    ]);
    expect(calls.some((call) => call.name === "fillText")).toBe(false);
  });

  it("skips a gradient colour it cannot read and still draws the rest of the slide", () => {
    const { context, calls } = recordingContext();
    const bad = [
      { offset: 0, color: "#fff", alpha: 1 },
      { offset: 0, color: "rgba(1, 2, 3, 1)", alpha: 1 },
      { offset: 0, color: "#ffffff", alpha: Number.NaN },
      { offset: Number.NaN, color: "#ffffff", alpha: 1 },
    ];
    const text: DrawOp = { kind: "text", text: "Noční vlak", x: 540, y: 600, font: { family: "inter", weight: 700, size: 40 }, color: "#ffffff", align: "center" };
    const draw = () => drawSlide(context, layoutOf(
      { kind: "gradient", x: 0, y: 0, w: 1080, h: 1350, geometry: { kind: "linear", x0: 0, y0: 0, x1: 0, y1: 1350 }, stops: [...bad, { offset: 1, color: "#2A1F4D", alpha: 1.5 }] },
      text,
    ), new Map());
    expect(draw).not.toThrow();
    const fill = calls.filter((call) => call.name === "fillRect")[1]?.fill as { stops: unknown[] };
    expect(fill.stops).toEqual([[1, "rgba(42, 31, 77, 1)"]]);
    expect(calls.some((call) => call.name === "fillText")).toBe(true);
    // With no colour left the gradient is not made and its box is not filled; only the ground is.
    const empty = recordingContext();
    drawSlide(empty.context, layoutOf({ kind: "gradient", x: 0, y: 0, w: 1080, h: 1350, geometry: { kind: "linear", x0: 0, y0: 0, x1: 0, y1: 1350 }, stops: bad }), new Map());
    expect(empty.calls.filter((call) => call.name === "fillRect")).toHaveLength(1);
    expect(empty.calls.some((call) => call.name === "createLinearGradient")).toBe(false);
  });

  it("never draws grain as text", () => {
    const { context, calls } = recordingContext();
    drawSlide(context, layoutOf({ kind: "grain", seed: 7, alpha: 0.04 }), new Map());
    expect(calls.some((call) => call.name === "fillText")).toBe(false);
  });
});

describe("loading the text again with a closing slide", () => {
  const STORY = Array.from({ length: 4 }, () => "Vlak zastavil na malé stanici, kde na peróně stál jen výpravčí s lucernou a pes, který štěkal na každého cestujícího. ".repeat(5).trim()).join("\n\n");
  const FORCED = Array.from({ length: 25 }, (_, index) => `Část ${index + 1}. Vlak zastavil na malé stanici.`).join("\n\n---\n\n");

  it("keeps the closing slide last", () => {
    const deck = withClosing(finished(), createDeck({ text: STORY, title: "Noční vlak", subtitle: "" }, measureFor).deck);
    const result = replaceStory(deck, { text: STORY, title: "Noční vlak", subtitle: "" }, measureFor).deck;
    expect(result.slides.map((slide) => slide.kind)).toEqual(["cover", ...Array.from({ length: result.slides.length - 2 }, () => "text"), "closing"]);
    expect(result.slides.at(-1)).toBe(deck.slides.at(-1));
  });

  it("puts the new text before the closing slide in a carousel that had no text slide", () => {
    const made = createDeck({ text: STORY, title: "Noční vlak", subtitle: "" }, measureFor).deck;
    const closing = finished();
    const coverOnly = { ...made, slides: [made.slides[0], closing] };
    const kinds = (deck: Deck) => deck.slides.map((slide) => slide.kind);
    const again = replaceStory(coverOnly, { text: STORY, title: "Noční vlak", subtitle: "" }, measureFor).deck;
    expect(kinds(again)[0]).toBe("cover");
    expect(kinds(again).at(-1)).toBe("closing");
    expect(kinds(again).filter((kind) => kind === "text").length).toBeGreaterThan(0);
    const closingOnly = replaceStory({ ...made, slides: [closing] }, { text: STORY, title: "", subtitle: "" }, measureFor).deck;
    expect(kinds(closingOnly).at(-1)).toBe("closing");
    expect(kinds(closingOnly).slice(0, -1).every((kind) => kind === "text")).toBe(true);
  });

  it("counts the closing slide toward the 20 slides", () => {
    const made = createDeck({ text: STORY, title: "Noční vlak", subtitle: "" }, measureFor).deck;
    expect(textRoom(made)).toBe(19);
    expect(textRoom(withClosing(finished(), made))).toBe(18);
    expect(textRoom({ ...made, slides: [finished()] })).toBe(19);
    const full = replaceStory(withClosing(finished(), made), { text: FORCED, title: "Noční vlak", subtitle: "" }, measureFor);
    expect(full.deck.slides).toHaveLength(MAX_SLIDES);
    expect(full.deck.slides.at(-1)?.kind).toBe("closing");
    expect(full.truncated).toBe(true);
    expect(DeckSchema.safeParse(stored(full.deck)).success).toBe(true);
  });
});
