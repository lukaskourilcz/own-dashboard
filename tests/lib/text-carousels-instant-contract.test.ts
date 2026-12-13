import { describe, expect, it } from "vitest";
import { closingDemoCarousel } from "@/lib/demo/text-carousel-closing-demo";
import { fnv, INKS, mulberry32, NOTE, RECIPES, signed } from "@/lib/text-carousels/handwriting";
import { arrowBox, coverStack, INSTANT_FRAMES, INSTANT_PLACE, instantAt } from "@/lib/text-carousels/instant-layout";
import { layoutSlide, type DrawOp } from "@/lib/text-carousels/layout";
import { metricsMeasureFor } from "@/lib/text-carousels/metrics";
import { BAND_POSITIONS, DEFAULT_INSTANT_LOOK, FORMATS, INSTANT_INKS, slideHeight, type CoverSlide, type Deck } from "@/lib/text-carousels/model";

/** The fixed numbers instant photos are laid out and handwritten with, and the cover stack's place for the band. */

describe("the frame", () => {
  it("has the measured proportions of a print", () => {
    const heightOf = (shape: keyof typeof INSTANT_FRAMES) => INSTANT_FRAMES[shape].height / INSTANT_FRAMES[shape].width;
    const stripOf = (shape: keyof typeof INSTANT_FRAMES) => {
      const frame = INSTANT_FRAMES[shape];
      return (frame.height - frame.top - frame.pictureH) / frame.width;
    };
    expect(heightOf("square")).toBeCloseTo(1.215, 3);
    expect(heightOf("wide")).toBeCloseTo(0.796, 3);
    expect(stripOf("square")).toBeCloseTo(0.2655, 4);
    expect(stripOf("wide")).toBeCloseTo(0.176, 3);
    // The picture sits in the middle of the frame's width.
    for (const frame of Object.values(INSTANT_FRAMES)) expect(2 * frame.side + frame.pictureW).toBeCloseTo(frame.width, 6);
  });

  it("keeps clear of the pills and the swipe button", () => {
    expect(INSTANT_PLACE.top).toBe(120);
    expect(arrowBox(1350)).toEqual({ x0: 944, x1: 1060, y0: 617, y1: 733 });
  });
});

describe("handwriting", () => {
  it("writes each ink in its face, colour and stroke", () => {
    expect(Object.keys(INKS).sort()).toEqual([...INSTANT_INKS].sort());
    expect(INKS["ballpoint-blue"]).toEqual({ family: "caveat", color: "#1f3a93", recipe: "pen", floor: 30 });
    expect(INKS["ballpoint-black"]).toEqual({ family: "caveat", color: "#23232b", recipe: "pen", floor: 30 });
    expect(INKS["marker-black"]).toEqual({ family: "caveat-brush", color: "#141416", recipe: "marker", floor: 26 });
    expect(RECIPES.pen.unit).toBe("word");
    expect(RECIPES.marker.unit).toBe("glyph");
    expect(NOTE.oneMax).toBeGreaterThan(NOTE.oneMin);
  });

  it("hashes with FNV-1a over UTF-16 units", () => {
    expect(fnv("")).toBe(0x811c9dc5);
    expect(fnv("a")).toBe(0xe40c292c);
    expect(fnv("foobar")).toBe(0xbf9cf968);
    // An "é" written as one character and as e with an accent are different text.
    expect(fnv("\u00E9")).not.toBe(fnv("e\u0301"));
  });

  it("draws the same numbers from the same seed, each from 0 up to 1", () => {
    const first = mulberry32(fnv("1a57a0f0-0000-4000-8000-000000000001|line|0"));
    const second = mulberry32(fnv("1a57a0f0-0000-4000-8000-000000000001|line|0"));
    const numbers = Array.from({ length: 1000 }, () => first());
    expect(Array.from({ length: 1000 }, () => second())).toEqual(numbers);
    expect(numbers.every((value) => value >= 0 && value < 1)).toBe(true);
    expect(new Set(numbers).size).toBe(1000);
    expect(mulberry32(1)()).toBe(0.6270739405881613);
    const random = mulberry32(7);
    expect(Array.from({ length: 1000 }, () => signed(random)).every((value) => value >= -1 && value < 1)).toBe(true);
  });
});

describe("the cover stack", () => {
  const measureFor = metricsMeasureFor;

  it("puts the band where the cover has it today when there are no photos and no logo", () => {
    for (const format of FORMATS) {
      for (const band of BAND_POSITIONS) {
        const base = closingDemoCarousel().deck;
        const deck: Deck = { ...base, format, slides: base.slides.map((slide) => (slide.kind === "cover" ? { ...slide, band } : slide)) };
        const cover = deck.slides[0] as CoverSlide;
        const layout = layoutSlide(cover, deck, measureFor);
        const shape = layout.ops.find((op): op is Extract<DrawOp, { kind: "shape" }> => op.kind === "shape")!;
        const block = shape.rects.reduce((sum, rect) => sum + rect.h, 0);
        const stack = coverStack({ height: slideHeight(deck), format, place: band, empty: false, block, swipe: deck.style.swipe, slideId: cover.id, instants: [], look: DEFAULT_INSTANT_LOOK, logo: null }, measureFor);
        expect(stack.bandTop, `${format} ${band}`).toBeCloseTo(shape.rects[0].y, 6);
        expect(stack.ops).toEqual([]);
        expect(stack.warnings).toEqual([]);
      }
    }
  });

  it("finds no instant photo where none is drawn", () => {
    const deck = closingDemoCarousel().deck;
    expect(instantAt(layoutSlide(deck.slides[0], deck, measureFor).ops, 540, 400)).toBeNull();
    expect(instantAt(layoutSlide(deck.slides[1], deck, measureFor).ops, 540, 400)).toBeNull();
  });
});
