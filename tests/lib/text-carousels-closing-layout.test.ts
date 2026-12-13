import { describe, expect, it } from "vitest";
import { drawSlide, type PhotoImage } from "@/lib/text-carousels/canvas";
import type { DrawOp, SlideLayout } from "@/lib/text-carousels/layout";
import { pictureKey, type Picture } from "@/lib/text-carousels/model";

/** The closing slide's layout in every format and state, and how its pictures are drawn. Pictures are made-up paths. */
const OWNER = "0b9d6c1e-52a7-4c1f-9a3e-7d5f2b8c4e10";
const CAROUSEL = "5d2f8a41-7c36-4e9b-a1d0-3b6c9e7f2a48";
const file = (name: string, ext = "png") => `${OWNER}/${CAROUSEL}/${name}.${ext}`;

const BOOK: Picture = { path: file("11111111-1111-4111-8111-111111111111", "jpg"), width: 600, height: 900 };
const CUTOUT: Picture = { path: file("22222222-2222-4222-8222-222222222222"), width: 640, height: 900, alpha: true };

type Shadow = { color: unknown; blur: unknown; offsetX: unknown; offsetY: unknown };
type Drawn = { name: string; args: unknown[]; alpha: unknown; fill: unknown; stroke: unknown; lineWidth: unknown; shadow: Shadow; clipped: boolean };

/**
 * A 2D context that draws nothing and writes down every call with the state at that moment: opacity, fill and
 * stroke, the shadow and whether a clip is set. Unlike a plain recorder it keeps a save and restore stack, so a
 * shadow set between save and restore is gone afterwards, as in a browser.
 */
function stackContext(): { context: CanvasRenderingContext2D; calls: Drawn[] } {
  const calls: Drawn[] = [];
  const fresh = { globalAlpha: 1, fillStyle: "#000000", strokeStyle: "#000000", lineWidth: 1, shadowColor: "rgba(0, 0, 0, 0)", shadowBlur: 0, shadowOffsetX: 0, shadowOffsetY: 0, clipped: false };
  let state: Record<string, unknown> = { ...fresh };
  const stack: Array<Record<string, unknown>> = [];
  const own: Record<string, unknown> = {
    save: () => stack.push({ ...state }),
    restore: () => {
      state = stack.pop() ?? state;
    },
    clip: () => {
      state.clipped = true;
      calls.push(record("clip", []));
    },
  };
  const record = (name: string, args: unknown[]): Drawn => ({
    name,
    args,
    alpha: state.globalAlpha,
    fill: state.fillStyle,
    stroke: state.strokeStyle,
    lineWidth: state.lineWidth,
    shadow: { color: state.shadowColor, blur: state.shadowBlur, offsetX: state.shadowOffsetX, offsetY: state.shadowOffsetY },
    clipped: state.clipped === true,
  });
  const context = new Proxy(own, {
    get: (_target, name: string) => (name in own ? own[name] : name in state ? state[name] : (...args: unknown[]) => { calls.push(record(name, args)); }),
    set: (_target, name: string, value: unknown) => {
      state[name] = value;
      return true;
    },
  });
  return { context: context as unknown as CanvasRenderingContext2D, calls };
}

/** No shadow is set: transparent colour, or no blur and no offset. */
const unshadowed = (shadow: Shadow) => shadow.color === "rgba(0, 0, 0, 0)" || shadow.color === "transparent" || (shadow.blur === 0 && shadow.offsetY === 0);

const GROUND: DrawOp = { kind: "photo", photo: null, ground: "#24222f" };
const layoutOf = (...ops: DrawOp[]): SlideLayout => ({ width: 1080, height: 1350, ops: [GROUND, ...ops], warnings: [] });
const AFTER: DrawOp = { kind: "text", text: "Dostupná na všech platformách", x: 540, y: 900, font: { family: "figtree", weight: 800, size: 44 }, color: "#ffffff", align: "center" };
const bitmap = (picture: Picture) => ({ width: picture.width, height: picture.height }) as unknown as PhotoImage;
const loaded = (...pictures: Picture[]) => new Map(pictures.map((picture) => [pictureKey(picture), bitmap(picture)]));

describe("drawing a cover", () => {
  const cover: DrawOp = { kind: "image", picture: BOOK, x: 108, y: 275, w: 371, h: 556, radius: 12, shadow: { color: "rgba(0,0,0,0.5)", blur: 40, offsetY: 16 }, edge: null, placeholder: "#ffffff" };

  it("draws an opaque cover once, clipped to its rounded box, over the shadow its box casts", () => {
    const { context, calls } = stackContext();
    drawSlide(context, layoutOf(cover, AFTER), loaded(BOOK), 2);
    const images = calls.filter((call) => call.name === "drawImage");
    expect(images).toHaveLength(1);
    expect(images[0].args.slice(1)).toEqual([108, 275, 371, 556]);
    expect(images[0].clipped).toBe(true);
    expect(unshadowed(images[0].shadow)).toBe(true);
    // The shadow comes from the box alone, scaled to the device pixels, and is filled before the picture.
    const casts = calls.filter((call) => call.name === "fill");
    expect(casts).toHaveLength(1);
    expect(casts[0].shadow).toEqual({ color: "rgba(0,0,0,0.5)", blur: 80, offsetX: 0, offsetY: 32 });
    expect(calls.indexOf(casts[0])).toBeLessThan(calls.indexOf(images[0]));
    expect(calls.filter((call) => call.name === "roundRect").map((call) => call.args)).toEqual([[108, 275, 371, 556, 12], [108, 275, 371, 556, 12]]);
    // Nothing drawn after the cover gets its shadow or its clip.
    const text = calls.find((call) => call.name === "fillText")!;
    expect(unshadowed(text.shadow)).toBe(true);
    expect(text.clipped).toBe(false);
    expect(calls.some((call) => call.name === "stroke")).toBe(false);
  });

  it("draws the edge line just inside the box when the layout asks for one", () => {
    const { context, calls } = stackContext();
    drawSlide(context, layoutOf({ ...cover, edge: "rgba(0,0,0,0.12)" }), loaded(BOOK));
    const strokes = calls.filter((call) => call.name === "stroke");
    expect(strokes).toHaveLength(1);
    expect(strokes[0]).toMatchObject({ stroke: "rgba(0,0,0,0.12)", lineWidth: 2, clipped: false });
    expect(unshadowed(strokes[0].shadow)).toBe(true);
    expect(calls.filter((call) => call.name === "roundRect").at(-1)?.args).toEqual([109, 276, 369, 554, 11]);
  });

  it("draws a see-through cover exactly once, with a shadow that follows its shape and no box", () => {
    const { context, calls } = stackContext();
    const cutout: DrawOp = { ...cover, picture: CUTOUT, w: 395, radius: 0, edge: null };
    drawSlide(context, layoutOf(cutout, AFTER), loaded(CUTOUT), 1);
    const images = calls.filter((call) => call.name === "drawImage");
    expect(images).toHaveLength(1);
    expect(images[0].args.slice(1)).toEqual([108, 275, 395, 556]);
    expect(images[0].shadow).toEqual({ color: "rgba(0,0,0,0.5)", blur: 40, offsetX: 0, offsetY: 16 });
    expect(images[0].clipped).toBe(false);
    expect(calls.some((call) => ["fill", "stroke", "clip", "roundRect"].includes(call.name))).toBe(false);
    expect(unshadowed(calls.find((call) => call.name === "fillText")!.shadow)).toBe(true);
  });

  it("draws a logo file without a shadow, a clip or an edge", () => {
    const { context, calls } = stackContext();
    const logo: Picture = { path: file("33333333-3333-4333-8333-333333333333"), width: 400, height: 120, alpha: true };
    drawSlide(context, layoutOf({ kind: "image", picture: logo, x: 300, y: 1000, w: 168, h: 50, radius: 0, shadow: null, edge: null, placeholder: "#111111" }), loaded(logo));
    const images = calls.filter((call) => call.name === "drawImage");
    expect(images.map((call) => call.args.slice(1))).toEqual([[300, 1000, 168, 50]]);
    expect(unshadowed(images[0].shadow)).toBe(true);
  });

  it("fills only the faint placeholder while the picture is not loaded", () => {
    const { context, calls } = stackContext();
    drawSlide(context, layoutOf(cover, AFTER), new Map(), 2);
    expect(calls.some((call) => call.name === "drawImage")).toBe(false);
    const fills = calls.filter((call) => call.name === "fill");
    expect(fills).toHaveLength(1);
    expect(fills[0]).toMatchObject({ alpha: 0.12, fill: "#ffffff" });
    expect(unshadowed(fills[0].shadow)).toBe(true);
  });
});
