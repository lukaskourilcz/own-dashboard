import { describe, expect, it } from "vitest";
import { closingDemoCarousel } from "@/lib/demo/text-carousel-closing-demo";
import { cornerBoxes, layoutSlide, type DrawOp } from "@/lib/text-carousels/layout";
import { metricsMeasureFor } from "@/lib/text-carousels/metrics";
import { FORMATS, type Deck } from "@/lib/text-carousels/model";

/** The boxes of the corner pills and the swipe button, which the logo and the instant photos keep clear of. */

const measureFor = metricsMeasureFor;
const deckWith = (style: Partial<Deck["style"]>, format: Deck["format"] = "4:5"): Deck => {
  const deck = closingDemoCarousel().deck;
  return { ...deck, format, style: { ...deck.style, ...style } };
};
const rounded = (ops: DrawOp[]) => ops.filter((op): op is Extract<DrawOp, { kind: "rect" }> => op.kind === "rect" && op.radius !== undefined).map(({ x, y, w, h }) => ({ x, y, w, h }));

describe("cornerBoxes", () => {
  it("are the boxes the pills and the swipe button are drawn in, in every format", () => {
    for (const format of FORMATS) {
      const deck = deckWith({ handle: "@vzor.studio", numbering: true, swipe: true }, format);
      deck.slides.forEach((slide, index) => {
        const position = { index, total: deck.slides.length };
        const boxes = cornerBoxes(deck, slide, measureFor, position);
        const drawn = [boxes.handle, boxes.number, boxes.swipe].filter((box) => box !== null).map(({ x, y, w, h }) => ({ x, y, w, h }));
        // The pills come last, after everything the slide itself draws.
        expect(rounded(layoutSlide(slide, deck, measureFor, position).ops).slice(-drawn.length), `${format} ${slide.kind}`).toEqual(drawn);
      });
    }
  });

  it("show the handle on every slide, the number on text slides and the swipe button on the cover", () => {
    const deck = deckWith({ handle: "  @vzor  ", numbering: true, swipe: true });
    const kinds = deck.slides.map((slide, index) => {
      const boxes = cornerBoxes(deck, slide, measureFor, { index, total: deck.slides.length });
      return [slide.kind, boxes.handle?.text ?? null, boxes.number?.text ?? null, boxes.swipe !== null];
    });
    expect(kinds).toEqual([
      ["cover", "@vzor", null, true],
      ["text", "@vzor", "2/4", false],
      ["text", "@vzor", "3/4", false],
      ["closing", "@vzor", null, false],
    ]);
  });

  it("stand 40 px from the top and the sides, 52 px tall, and the swipe button in the middle of the right edge", () => {
    const deck = deckWith({ handle: "@vzor", numbering: true, swipe: true });
    const cover = cornerBoxes(deck, deck.slides[0], measureFor);
    const text = cornerBoxes(deck, deck.slides[1], measureFor, { index: 1, total: 4 });
    expect(cover.handle).toMatchObject({ x: 40, y: 40, h: 52 });
    expect(text.number!.x + text.number!.w).toBe(1040);
    expect(text.number).toMatchObject({ y: 40, h: 52 });
    expect(cover.swipe).toEqual({ x: 960, y: 633, w: 84, h: 84 });
    // Without a handle, numbers or the swipe button there are no boxes.
    const plain = deckWith({ handle: " ", numbering: false, swipe: false });
    expect(cornerBoxes(plain, plain.slides[1], measureFor, { index: 1, total: 4 })).toEqual({ handle: null, number: null, swipe: null });
  });
});
