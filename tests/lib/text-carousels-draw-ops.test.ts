import { afterEach, describe, expect, it, vi } from "vitest";
import { drawSlide, inkedCopy, logoContrastWarning, readUnderLogo, type PhotoImage } from "@/lib/text-carousels/canvas";
import type { DrawOp, LeafOp, SlideLayout } from "@/lib/text-carousels/layout";
import { named, recordingContext, type Call } from "../helpers/recording-context";

/**
 * How drawSlide replays ops one by one: each op in its own state, a group in its own turned box, and a photo box
 * as an undeveloped print while its photo is not loaded. Ops are built by hand; the photo path is made up.
 */

const GROUND: DrawOp = { kind: "photo", photo: null, ground: "#24222f" };
const layoutOf = (...ops: DrawOp[]): SlideLayout => ({ width: 1080, height: 1350, ops: [GROUND, ...ops], warnings: [] });
const PILL: DrawOp = { kind: "text", text: "@vzor", x: 120, y: 75, font: { family: "figtree", weight: 800, size: 28 }, color: "#ffffff", align: "center" };
const PHOTO = { kind: "upload" as const, path: "00000000-0000-4000-8000-0000000000aa/00000000-0000-4000-8000-0000000000bb/1a57a000-0000-4000-8000-000000000001.jpg", focus: { x: 0.5, y: 0.5 } };
const BOX: LeafOp = { kind: "photoBox", photo: PHOTO, x: 21, y: 23, w: 350, h: 350, placeholder: "#1a1a1a", film: false, recess: null, edge: null };
const FRAME = (ops: LeafOp[], angle = -5): DrawOp => ({ kind: "group", id: "instant:1a57a0f0-0000-4000-8000-000000000001", x: 400, y: 500, angle, w: 392, h: 476, ops });

/** The transform a call was made in, rounded so a turn's sine and cosine compare. */
const at = (call: Call) => call.state.transform.map((value) => Math.round(value * 1e6) / 1e6);

describe("drawing ops one by one", () => {
  it("draws each op at full opacity and leaves nothing behind for the next one", () => {
    const { context, calls } = recordingContext({ filter: true });
    drawSlide(context, layoutOf(
      { kind: "rect", x: 0, y: 0, w: 1080, h: 300, color: "#000000", alpha: 0.4 },
      FRAME([{ kind: "rect", x: 0, y: 0, w: 392, h: 476, color: "#f1ede4", alpha: 1, radius: 2 }, BOX]),
      PILL,
    ), new Map(), 0.5);
    const [text] = named(calls, "fillText");
    expect(text.state).toMatchObject({ globalAlpha: 1, globalCompositeOperation: "source-over", filter: "none", shadowBlur: 0, clipped: false });
    expect(text.state.transform).toEqual([0.5, 0, 0, 0.5, 0, 0]);
    // Every save has its restore, so the context ends as it started.
    expect(named(calls, "save")).toHaveLength(named(calls, "restore").length);
  });

  it("turns a group around its centre and draws its children in its own box", () => {
    const { context, calls } = recordingContext();
    drawSlide(context, layoutOf(FRAME([{ kind: "rect", x: 0, y: 0, w: 392, h: 476, color: "#f1ede4", alpha: 1 }])), new Map());
    expect(named(calls, "translate", "rotate").map((call) => [call.name, ...call.args])).toEqual([
      ["translate", 400, 500],
      ["rotate", (-5 * Math.PI) / 180],
      ["translate", -196, -238],
    ]);
    const paper = named(calls, "fillRect")[1];
    expect(paper.args).toEqual([0, 0, 392, 476]);
    // The box's own top left corner is the frame's corner on the slide, turned by -5 degrees around the centre.
    const turn = (-5 * Math.PI) / 180;
    const corner = [400 - 196 * Math.cos(turn) + 238 * Math.sin(turn), 500 - 196 * Math.sin(turn) - 238 * Math.cos(turn)];
    expect(at(paper)).toEqual([Math.cos(turn), Math.sin(turn), -Math.sin(turn), Math.cos(turn), ...corner].map((value) => Math.round(value * 1e6) / 1e6));
  });

  it("fills a photo box in its placeholder colour, clipped to the box, while the photo is not loaded", () => {
    const { context, calls } = recordingContext();
    drawSlide(context, layoutOf(FRAME([BOX], 0), PILL), new Map());
    const fill = named(calls, "fillRect").find((call) => call.state.fillStyle === "#1a1a1a");
    expect(fill?.args).toEqual([21, 23, 350, 350]);
    expect(fill?.state.clipped).toBe(true);
    expect(named(calls, "drawImage")).toEqual([]);
    expect(named(calls, "fillText")[0].state.clipped).toBe(false);
  });

  it("draws nothing for a photo box without width or height", () => {
    const { context, calls } = recordingContext();
    expect(() => drawSlide(context, layoutOf({ ...BOX, w: 0 }, { ...BOX, h: -4 }), new Map())).not.toThrow();
    expect(named(calls, "fillRect", "fill", "clip", "drawImage").map((call) => call.name)).toEqual(["fillRect"]);
  });

  it("accepts every op kind the layout knows, and no other", () => {
    const hand: LeafOp = { kind: "hand", x: 196, baseline: 430, angle: 0.4, family: "caveat", color: "#1f3a93", recipe: "pen", size: 40, width: 180, units: [], patches: [], clip: { x: 0, y: 396, w: 392, h: 80 } };
    const { context } = recordingContext();
    expect(() => drawSlide(context, layoutOf(FRAME([BOX, hand]), { kind: "grain", seed: 1, alpha: 0.04 }), new Map())).not.toThrow();
    // @ts-expect-error A kind the layout does not know is not an op.
    const unknown: DrawOp = { kind: "sticker", x: 0, y: 0 };
    expect(unknown.kind).toBe("sticker");
  });
});

describe("inkedCopy", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  /** A document whose canvases record what is drawn on them. */
  const canvases = () => {
    const made: Array<{ width: number; height: number; calls: Call[] }> = [];
    vi.stubGlobal("document", {
      createElement: (name: string) => {
        expect(name).toBe("canvas");
        const { context, calls } = recordingContext();
        const canvas = { width: 0, height: 0, calls, getContext: () => context };
        made.push(canvas);
        return canvas;
      },
    });
    return made;
  };
  const mark = () => ({ width: 520, height: 150 }) as unknown as PhotoImage;

  it("draws the picture, then fills its shape with the ink, so see-through parts stay clear", () => {
    const made = canvases();
    const copy = inkedCopy(mark(), "#ffffff");
    expect(made).toHaveLength(1);
    expect(copy).toBe(made[0]);
    expect(made[0]).toMatchObject({ width: 520, height: 150 });
    const drawn = made[0].calls.filter((call) => call.name !== "save" && call.name !== "restore");
    expect(drawn.map((call) => [call.name, call.state.globalCompositeOperation])).toEqual([["drawImage", "source-over"], ["fillRect", "source-in"]]);
    expect(drawn[1].args).toEqual([0, 0, 520, 150]);
    expect(drawn[1].state.fillStyle).toBe("#ffffff");
  });

  it("keeps one copy per picture and ink", () => {
    const made = canvases();
    const image = mark();
    const white = inkedCopy(image, "#ffffff");
    expect(inkedCopy(image, "#ffffff")).toBe(white);
    const black = inkedCopy(image, "#111111");
    expect(black).not.toBe(white);
    expect(inkedCopy(mark(), "#ffffff")).not.toBe(white);
    expect(made).toHaveLength(3);
  });

  it("gives null where no canvas can be made", () => {
    expect(inkedCopy(mark(), "#ffffff")).toBeNull();
    vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: () => null }) });
    expect(inkedCopy(mark(), "#ffffff")).toBeNull();
  });
});

describe("what lies under the logo", () => {
  it("is not read on a slide without a logo", () => {
    expect(readUnderLogo(layoutOf(PILL), new Map())).toBeNull();
    expect(logoContrastWarning(layoutOf(PILL), new Map())).toBeNull();
  });
});
