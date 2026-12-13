import { describe, expect, it } from "vitest";
import { drawSlide } from "@/lib/text-carousels/canvas";
import type { DrawOp, SlideLayout } from "@/lib/text-carousels/layout";
import { applyLook, LOOK_PRESETS } from "@/lib/text-carousels/looks";
import { coverStyle, DeckSchema, DEFAULT_DECK_STYLE, type CoverSlide, type Deck, type DeckStyle } from "@/lib/text-carousels/model";

/**
 * The cover's band and subtitle box: one colour and one opacity for both, the carousel's unless the cover has
 * its own.
 */

const ID = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;

/** A cover with a title and a subtitle, and one text slide. */
function deckOf(cover: Partial<CoverSlide> = {}, style: Partial<DeckStyle> = {}): Deck {
  return {
    version: 1,
    format: "4:5",
    photo: null,
    library: [],
    accent: "amber",
    style: { ...DEFAULT_DECK_STYLE, ...style },
    bodySize: 36,
    source: "",
    caption: "",
    slides: [
      { id: ID(1), kind: "cover", title: "Chata u jezera", subtitle: "Tři dny bez signálu", ...cover },
      { id: ID(2), kind: "text", body: "Ráno jsme zatopili v kamnech a šli pro vodu ke studánce.", quote: "", size: null, band: "center" },
    ],
  };
}

const coverOf = (deck: Deck) => deck.slides[0] as CoverSlide;

describe("the cover's band opacity", () => {
  it("is the carousel's unless the cover has its own", () => {
    const plain = deckOf();
    expect(coverStyle(plain, coverOf(plain)).bandOpacity).toBe(0.9);
    const faint = deckOf({}, { bandOpacity: 0.4 });
    expect(coverStyle(faint, coverOf(faint)).bandOpacity).toBe(0.4);
    // A cover with other choices of its own still follows the carousel in the opacity.
    const serif = deckOf({ style: { titleFont: "petrona", uppercase: false } }, { bandOpacity: 0.4 });
    expect(coverStyle(serif, coverOf(serif)).bandOpacity).toBe(0.4);
  });

  it("keeps the cover's own value, zero included", () => {
    const own = deckOf({ style: { bandOpacity: 0.55 } });
    expect(coverStyle(own, coverOf(own)).bandOpacity).toBe(0.55);
    const none = deckOf({ style: { bandOpacity: 0 } });
    expect(coverStyle(none, coverOf(none)).bandOpacity).toBe(0);
  });

  it("follows the carousel again once the cover's own value is cleared", () => {
    const cleared = deckOf({ style: { bandOpacity: undefined, titleFont: "anton" } }, { bandOpacity: 0.8 });
    expect(coverStyle(cleared, coverOf(cleared))).toMatchObject({ bandOpacity: 0.8, titleFont: "anton" });
  });

  it("gives a carousel saved without a cover opacity the carousel's value", () => {
    const stored = JSON.parse(JSON.stringify(deckOf({}, { bandOpacity: 0.86 })));
    const deck = DeckSchema.parse(stored);
    expect(coverOf(deck)).not.toHaveProperty("style");
    expect(coverStyle(deck, coverOf(deck)).bandOpacity).toBe(0.86);
  });

  it("matches the text slides in each of the ready-made looks", () => {
    for (const preset of LOOK_PRESETS) {
      const deck = applyLook(deckOf(), preset);
      const look = coverStyle(deck, coverOf(deck));
      expect(look.bandOpacity, preset.id).toBe(deck.style.bandOpacity);
      expect(look.bandColor, preset.id).toBe(deck.style.bandColor);
    }
  });
});

type Call = { name: string; args: unknown[]; alpha: unknown; fill: unknown };

/** A 2D context that draws nothing and writes down every call, with the alpha and the fill colour set at that moment. */
function recordingContext(): { context: CanvasRenderingContext2D; calls: Call[] } {
  const calls: Call[] = [];
  const state: Record<string, unknown> = {};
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
const named = (calls: Call[], ...names: string[]) => calls.filter((call) => names.includes(call.name));

describe("drawing a shape", () => {
  const band = { x: 0, y: 810, w: 1080, h: 323.2 };
  const box = { x: 460, y: 1133.2, w: 620, h: 98 };

  it("fills all its rectangles once, as one path, in its colour and at its opacity", () => {
    const { context, calls } = recordingContext();
    drawSlide(context, layoutOf({ kind: "shape", rects: [band, box], color: "#1d1b29", alpha: 0.6 }), new Map(), 0.38);

    // The slide's ground is the only rectangle filled on its own.
    expect(named(calls, "fillRect").map((call) => call.args)).toEqual([[0, 0, 1080, 1350]]);
    expect(named(calls, "beginPath", "rect", "fill").map((call) => [call.name, ...call.args])).toEqual([
      ["beginPath"],
      ["rect", band.x, band.y, band.w, band.h],
      ["rect", box.x, box.y, box.w, box.h],
      ["fill"],
    ]);
    const [fill] = named(calls, "fill");
    expect(fill).toMatchObject({ alpha: 0.6, fill: "#1d1b29" });
  });

  it("starts a new path for each shape and leaves its opacity behind", () => {
    const { context, calls } = recordingContext();
    drawSlide(context, layoutOf(
      { kind: "shape", rects: [band], color: "#000000", alpha: 0.5 },
      { kind: "shape", rects: [box], color: "#f5efe6", alpha: 0.94 },
      { kind: "text", text: "CHATA", x: 540, y: 900, font: { family: "figtree", weight: 900, size: 120 }, color: "#ffffff", align: "center" },
    ), new Map());

    expect(named(calls, "beginPath")).toHaveLength(2);
    expect(named(calls, "fill").map((call) => [call.alpha, call.fill])).toEqual([[0.5, "#000000"], [0.94, "#f5efe6"]]);
    // The text after a see-through shape is drawn solid.
    expect(named(calls, "fillText")).toEqual([{ name: "fillText", args: ["CHATA", 540, 900], alpha: 1, fill: "#ffffff" }]);
  });

  it("still draws plain and rounded rectangles, text and the arrow as before", () => {
    const { context, calls } = recordingContext();
    drawSlide(context, layoutOf(
      { kind: "rect", x: 0, y: 200, w: 1080, h: 400, color: "#1d1b29", alpha: 0.9 },
      { kind: "rect", x: 40, y: 40, w: 180, h: 52, color: "#1d1b29", alpha: 0.82, radius: 26 },
      { kind: "text", text: "Ráno u jezera", x: 72, y: 300, font: { family: "figtree", weight: 600, size: 36 }, color: "#ffffff", align: "left", shadow: true },
      { kind: "arrow", x: 1002, y: 675, size: 35, color: "#ffffff" },
    ), new Map());

    expect(named(calls, "fillRect").map((call) => [call.args, call.alpha, call.fill])).toEqual([
      [[0, 0, 1080, 1350], 1, "#24222f"],
      [[0, 200, 1080, 400], 0.9, "#1d1b29"],
    ]);
    expect(named(calls, "roundRect").map((call) => call.args)).toEqual([[40, 40, 180, 52, 26]]);
    expect(named(calls, "rect")).toEqual([]);
    expect(named(calls, "fillText").map((call) => call.args)).toEqual([["Ráno u jezera", 72, 300]]);
    expect(named(calls, "stroke")).toHaveLength(1);
  });
});
