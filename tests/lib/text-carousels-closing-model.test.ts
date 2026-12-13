import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { OutlineEditor } from "@/components/text-carousels/outline-editor";
import { TooltipProvider } from "@/components/ui/tooltip";
import { demoCarousel } from "@/lib/demo/text-carousel-demo";
import { textCarousels } from "@/lib/i18n/sections/text-carousels";
import { photoKey } from "@/lib/text-carousels/canvas";
import { findInDeck, replaceInDeck } from "@/lib/text-carousels/deck";
import { layoutSlide, type DrawOp, type SlideLayout } from "@/lib/text-carousels/layout";
import { metricsMeasureFor } from "@/lib/text-carousels/metrics";
import {
  DeckSchema,
  closingPictures,
  newId,
  pictureKey,
  picturePhoto,
  slideText,
  uploadPaths,
  type ClosingSlide,
  type Deck,
  type Photo,
  type Picture,
} from "@/lib/text-carousels/model";

/** The closing slide's data, its helpers and the parts of the editor that already know it. Pictures are made-up paths. */
const measureFor = metricsMeasureFor;
const { en, cs } = textCarousels;
const OWNER = "0b9d6c1e-52a7-4c1f-9a3e-7d5f2b8c4e10";
const CAROUSEL = "5d2f8a41-7c36-4e9b-a1d0-3b6c9e7f2a48";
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

  it("keeps the heading and the line within their limits", () => {
    const closing = finished({ heading: "a", caption: "a" });
    const replaced = replaceInDeck({ ...demoDeck(), slides: [closing] }, "a", "b".repeat(300), true).slides[0] as ClosingSlide;
    expect([replaced.heading.length, replaced.caption.length]).toEqual([80, 120]);
    expect(DeckSchema.safeParse(stored({ ...demoDeck(), slides: [replaced] })).success).toBe(true);
  });
});

describe("the outline with a closing slide", () => {
  it("shows the closing slide as a row with its heading, or its line when there is none", () => {
    const render = (slide: ClosingSlide, t: typeof en) => {
      const deck = withClosing(slide);
      const outline = createElement(OutlineEditor, { deck, activeId: deck.slides[0].id, issues: new Map(), onActivate: () => {}, onChangeBody: () => {}, onSplit: () => {}, onMergeUp: () => {}, onRemove: () => {}, t });
      return renderToStaticMarkup(createElement(TooltipProvider, null, outline));
    };
    expect(render(finished(), en)).toContain("Closing · </span><span class=\"font-medium text-foreground\">Noční vlak</span>");
    expect(render(finished({ heading: " " }), cs)).toContain("Závěr · </span><span class=\"font-medium text-foreground\">Dostupná na všech platformách</span>");
    expect(render(blank(), en)).toContain(`Closing · </span><span class="text-foreground-subtle">${en.outline.untitled}</span>`);
  });
});

describe("the closing slide's background so far", () => {
  const ops = (layout: SlideLayout, kind: DrawOp["kind"]) => layout.ops.filter((op) => op.kind === kind);

  it("draws each kind of background", () => {
    const deck = { ...demoDeck(), photo: PHOTO };
    const band = deck.style.bandColor;
    const first = (slide: ClosingSlide, on: Deck = deck) => layoutSlide(slide, withClosing(slide, on), measureFor).ops;
    // A generated background is its darkest palette colour so far, and the band colour while there is no palette.
    expect(first(finished())[0]).toEqual({ kind: "photo", photo: null, ground: "#2a1f4d" });
    expect(first(blank())[0]).toEqual({ kind: "photo", photo: null, ground: band });
    expect(first(finished({ background: { ...finished().background, kind: "plain" } }))[0]).toEqual({ kind: "photo", photo: null, ground: band });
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
    expect(ops(layout, "text").map((op) => (op as Extract<DrawOp, { kind: "text" }>).text)).toEqual(["@nocni.vlak"]);
  });
});
