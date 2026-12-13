import { describe, expect, it } from "vitest";
import { drawSlide } from "@/lib/text-carousels/canvas";
import { layoutSlide, type DrawOp, type SlideLayout } from "@/lib/text-carousels/layout";
import { applyLook, contrast, LOOK_PRESETS } from "@/lib/text-carousels/looks";
import { metricsMeasureFor } from "@/lib/text-carousels/metrics";
import { BAND_POSITIONS, coverStyle, DeckSchema, DEFAULT_DECK_STYLE, FORMATS, SLIDE_WIDTH, slideHeight, type CoverSlide, type Deck, type DeckStyle } from "@/lib/text-carousels/model";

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
const measureFor = metricsMeasureFor;
type ShapeOp = Extract<DrawOp, { kind: "shape" }>;
type TextOp = Extract<DrawOp, { kind: "text" }>;
const shapes = (ops: DrawOp[]) => ops.filter((op): op is ShapeOp => op.kind === "shape");
const rectOps = (ops: DrawOp[]) => ops.filter((op) => op.kind === "rect");
const textOps = (ops: DrawOp[]) => ops.filter((op): op is TextOp => op.kind === "text");
const coverOps = (deck: Deck) => layoutSlide(deck.slides[0], deck, measureFor).ops;
const SUBTITLE = "TŘI DNY BEZ SIGNÁLU";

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

describe("the cover's band and subtitle box", () => {
  it("are one shape of two rectangles at the cover's opacity, under all the text", () => {
    const deck = deckOf();
    const ops = coverOps(deck);
    const look = coverStyle(deck, coverOf(deck));
    expect(shapes(ops)).toHaveLength(1);
    // Nothing else lies behind the text: no rectangle of its own for the box.
    expect(rectOps(ops)).toEqual([]);
    expect(ops[0].kind).toBe("photo");
    expect(ops[1].kind).toBe("shape");

    const [shape] = shapes(ops);
    expect(shape).toMatchObject({ color: look.bandColor, alpha: look.bandOpacity });
    expect(shape.rects).toHaveLength(2);
    const [band, box] = shape.rects;
    // The band runs across the slide; the box hangs under it at the right edge and is narrower.
    expect(band).toMatchObject({ x: 0, w: SLIDE_WIDTH });
    expect(box.y).toBe(band.y + band.h);
    expect(box.x + box.w).toBeCloseTo(SLIDE_WIDTH, 6);
    expect(box.w).toBeLessThan(SLIDE_WIDTH);
    expect(box.h).toBeGreaterThan(0);
  });

  it("take the same opacity as the band of a text slide by default", () => {
    const deck = deckOf();
    const [shape] = shapes(coverOps(deck));
    const [textBand] = rectOps(layoutSlide(deck.slides[1], deck, measureFor).ops);
    expect(shape.alpha).toBe(0.9);
    expect(textBand).toMatchObject({ alpha: shape.alpha, color: shape.color });

    const faint = deckOf({}, { bandOpacity: 0.6, bandColor: "#114c46" });
    expect(shapes(coverOps(faint))[0]).toMatchObject({ alpha: 0.6, color: "#114c46" });
  });

  it("take the cover's own opacity and colour over the carousel's", () => {
    const deck = deckOf({ style: { bandOpacity: 0.55, bandColor: "#000000" } });
    const all = shapes(coverOps(deck));
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ alpha: 0.55, color: "#000000" });
    expect(all[0].rects).toHaveLength(2);
    // The text slide keeps the carousel's band.
    expect(rectOps(layoutSlide(deck.slides[1], deck, measureFor).ops)[0]).toMatchObject({ alpha: 0.9, color: "#1d1b29" });
  });

  it("are not drawn at all at opacity 0, and the text stays", () => {
    const deck = deckOf({ style: { bandOpacity: 0 } });
    const ops = coverOps(deck);
    expect(shapes(ops)).toEqual([]);
    expect(rectOps(ops)).toEqual([]);
    const words = textOps(ops).map((op) => op.text);
    expect(words.at(-1)).toBe(SUBTITLE);
    expect(words.slice(0, -1).join(" ")).toContain("JEZERA");
  });

  it("draw the box alone for a subtitle without a title", () => {
    const deck = deckOf({ title: "  ", style: { bandOpacity: 0.5 } });
    const ops = coverOps(deck);
    expect(shapes(ops)).toHaveLength(1);
    expect(rectOps(ops)).toEqual([]);
    const [shape] = shapes(ops);
    expect(shape.alpha).toBe(0.5);
    expect(shape.rects).toHaveLength(1);
    const [box] = shape.rects;
    expect(box.x + box.w).toBeCloseTo(SLIDE_WIDTH, 6);
    expect(box.w).toBeLessThan(SLIDE_WIDTH);
    // The subtitle sits in the middle of its box.
    const [subtitle] = textOps(ops);
    expect(subtitle).toMatchObject({ text: SUBTITLE, align: "center" });
    expect(subtitle.x).toBeCloseTo(box.x + box.w / 2, 6);
    expect(subtitle.y).toBeGreaterThan(box.y);
    expect(subtitle.y).toBeLessThan(box.y + box.h);
  });

  it("draw the band alone for a title without a subtitle", () => {
    const deck = deckOf({ subtitle: "" });
    const [shape] = shapes(coverOps(deck));
    expect(shape.rects).toHaveLength(1);
    expect(shape.rects[0]).toMatchObject({ x: 0, w: SLIDE_WIDTH });
    expect(shape.alpha).toBe(0.9);
  });

  it("give the subtitle a soft shadow on a faint box, exactly where the text of a text slide gets one", () => {
    const subtitleShadow = (opacity: number) => {
      const deck = deckOf({ style: { bandOpacity: opacity } });
      return textOps(coverOps(deck)).find((op) => op.text === SUBTITLE)!.shadow === true;
    };
    const bodyShadow = (opacity: number) => {
      const deck = deckOf({}, { bandOpacity: opacity });
      return textOps(layoutSlide(deck.slides[1], deck, measureFor).ops).every((op) => op.shadow === true);
    };
    expect(subtitleShadow(0)).toBe(true);
    expect(subtitleShadow(0.2)).toBe(true);
    expect(subtitleShadow(0.5)).toBe(false);
    expect(subtitleShadow(0.9)).toBe(false);
    // The same threshold as on text slides, to the hundredth.
    for (let percent = 0; percent <= 100; percent += 1) expect(subtitleShadow(percent / 100), `${percent} %`).toBe(bodyShadow(percent / 100));
    // A subtitle without a title gets it too.
    const alone = deckOf({ title: "", style: { bandOpacity: 0.2 } });
    expect(textOps(coverOps(alone))[0].shadow).toBe(true);
  });

  it("keep the box attached under the band at the top, in the centre and at the bottom, in every format", () => {
    for (const format of FORMATS) {
      for (const place of BAND_POSITIONS) {
        const deck = { ...deckOf({ band: place }), format };
        const height = slideHeight(deck);
        const ops = coverOps(deck);
        const [shape] = shapes(ops);
        const [band, box] = shape.rects;
        const at = `${format} ${place}`;
        expect(box.y, at).toBe(band.y + band.h);
        expect(box.x + box.w, at).toBeCloseTo(SLIDE_WIDTH, 6);
        // Both stay on the slide.
        expect(band.y, at).toBeGreaterThanOrEqual(0);
        expect(box.x, at).toBeGreaterThanOrEqual(0);
        expect(box.y + box.h, at).toBeLessThanOrEqual(height);
        // The subtitle is set inside its box.
        const subtitle = textOps(ops).find((op) => op.text === SUBTITLE)!;
        expect(subtitle.x, at).toBeCloseTo(box.x + box.w / 2, 6);
        expect(subtitle.y, at).toBeGreaterThan(box.y);
        expect(subtitle.y, at).toBeLessThan(box.y + box.h);
      }
    }
    const top = (place: CoverSlide["band"]) => shapes(coverOps(deckOf({ band: place })))[0].rects[0].y;
    expect(top("top")).toBeLessThan(top("center"));
    expect(top("center")).toBeLessThan(top("bottom"));
    // With no place chosen the band sits in the lower part of the slide, as with "bottom".
    expect(top(undefined)).toBe(top("bottom"));
  });

  it("never make the box wider than the slide", () => {
    const deck = deckOf({ subtitle: "Dlouhý podtitulek o cestě vlakem přes hory až k moři a zase zpátky domů" });
    const [, box] = shapes(coverOps(deck))[0].rects;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.w).toBeCloseTo(SLIDE_WIDTH, 6);
  });

  it("keep the title and the subtitle readable in each ready-made look, whatever photo lies under them", () => {
    /** A colour laid over a ground at an opacity, as the band lies over the photo. */
    const over = (color: string, opacity: number, ground: string) => {
      const mix = (from: number) => Math.round(Number.parseInt(color.slice(from, from + 2), 16) * opacity + Number.parseInt(ground.slice(from, from + 2), 16) * (1 - opacity));
      return `#${[1, 3, 5].map((from) => mix(from).toString(16).padStart(2, "0")).join("")}`;
    };
    for (const preset of LOOK_PRESETS) {
      const deck = applyLook(deckOf(), preset);
      const ops = coverOps(deck);
      const [shape] = shapes(ops);
      expect(shape, preset.id).toMatchObject({ color: deck.style.bandColor, alpha: deck.style.bandOpacity });
      expect(shape.rects, preset.id).toHaveLength(2);
      const subtitle = textOps(ops).find((op) => op.text === SUBTITLE)!;
      // The photo showing through at its worst: white under a dark band, black under a light one.
      const worst = over(shape.color, shape.alpha, contrast(shape.color, "#ffffff") > contrast(shape.color, "#000000") ? "#ffffff" : "#000000");
      expect(contrast(subtitle.color, worst), preset.id).toBeGreaterThanOrEqual(4.5);
      expect(subtitle.shadow, preset.id).toBeUndefined();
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

describe("drawing the cover", () => {
  it("fills the band and the subtitle box with one path and nothing else behind the text", () => {
    const deck = deckOf({ style: { bandOpacity: 0.72 } });
    const layout = layoutSlide(deck.slides[0], deck, measureFor);
    const [shape] = shapes(layout.ops);
    const { context, calls } = recordingContext();
    drawSlide(context, layout, new Map(), 0.38);

    expect(named(calls, "fillRect").map((call) => call.args)).toEqual([[0, 0, layout.width, layout.height]]);
    expect(named(calls, "beginPath")).toHaveLength(1);
    expect(named(calls, "rect").map((call) => call.args)).toEqual(shape.rects.map((rect) => [rect.x, rect.y, rect.w, rect.h]));
    expect(named(calls, "fill")).toEqual([{ name: "fill", args: [], alpha: 0.72, fill: "#1d1b29" }]);
    // The shape is filled before any text is drawn, and the text is solid.
    const order = calls.map((call) => call.name);
    expect(order.indexOf("fill")).toBeLessThan(order.indexOf("fillText"));
    expect(named(calls, "fillText").every((call) => call.alpha === 1)).toBe(true);
  });
});

describe("the corner pills", () => {
  const pills = (ops: DrawOp[]) => ops.filter((op): op is Extract<DrawOp, { kind: "rect" }> => op.kind === "rect" && op.radius !== undefined);
  const withCorners: Partial<DeckStyle> = { handle: "@chata", numbering: true, swipe: true };
  const opsOf = (deck: Deck, index: number) => layoutSlide(deck.slides[index], deck, measureFor, { index, total: deck.slides.length }).ops;

  it("take the band colour and opacity of their slide, so a slide shows one dark", () => {
    const deck = deckOf({}, withCorners);
    // The cover holds the handle and the swipe arrow, the text slide the handle and its number.
    expect(pills(opsOf(deck, 0)).map((pill) => [pill.color, pill.alpha])).toEqual([["#1d1b29", 0.9], ["#1d1b29", 0.9]]);
    expect(pills(opsOf(deck, 1)).map((pill) => [pill.color, pill.alpha])).toEqual([["#1d1b29", 0.9], ["#1d1b29", 0.9]]);
    expect(shapes(opsOf(deck, 0))[0].alpha).toBe(0.9);
  });

  it("follow a cover with its own band and a text slide with its own", () => {
    const deck = deckOf({ style: { bandColor: "#000000", bandOpacity: 0.5, textColor: "#f5efe6" } }, withCorners);
    const own: Deck = { ...deck, slides: [deck.slides[0], { ...deck.slides[1], style: { bandColor: "#ffffff", bandOpacity: 0.94, textColor: "#111111" } }] as Deck["slides"] };
    expect(pills(opsOf(own, 0)).map((pill) => [pill.color, pill.alpha])).toEqual([["#000000", 0.5], ["#000000", 0.5]]);
    expect(pills(opsOf(own, 1)).map((pill) => [pill.color, pill.alpha])).toEqual([["#ffffff", 0.94], ["#ffffff", 0.94]]);
    // The words on a pill and the arrow take the slide's text colour, as the band's own text does.
    expect(textOps(opsOf(own, 0)).find((op) => op.text === "@chata")?.color).toBe("#f5efe6");
    expect(opsOf(own, 0).find((op) => op.kind === "arrow")).toMatchObject({ color: "#f5efe6" });
    expect(textOps(opsOf(own, 1)).filter((op) => op.text === "@chata" || op.text === "2/2").map((op) => op.color)).toEqual(["#111111", "#111111"]);
  });

  it("keep an opacity of their own under a band too faint to carry text", () => {
    for (const bandOpacity of [0, 0.2, 0.34]) {
      const deck = deckOf({}, { ...withCorners, bandOpacity });
      expect(pills(opsOf(deck, 0)).map((pill) => pill.alpha)).toEqual([0.82, 0.82]);
      expect(pills(opsOf(deck, 1)).map((pill) => pill.alpha)).toEqual([0.82, 0.82]);
    }
    const deck = deckOf({}, { ...withCorners, bandOpacity: 0.35 });
    expect(pills(opsOf(deck, 0)).map((pill) => pill.alpha)).toEqual([0.35, 0.35]);
  });
});
