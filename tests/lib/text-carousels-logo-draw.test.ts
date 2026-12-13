import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { closingDemoCarousel } from "@/lib/demo/text-carousel-closing-demo";
import { AUTO_INK_SCALE, cellColors, deckFaces, drawSlide, logoContrastWarning, readUnderLogo, type PhotoImage } from "@/lib/text-carousels/canvas";
import { contrast, NEAR_BLACK, WHITE } from "@/lib/text-carousels/color";
import { handFace } from "@/lib/text-carousels/fonts";
import type { DrawOp, SlideLayout } from "@/lib/text-carousels/layout";
import type { CoverSlide, Deck, InstantInk, LogoInk, Photo, Picture } from "@/lib/text-carousels/model";
import { named, recordingContext, type Call } from "../helpers/recording-context";

/**
 * How the owner's logo is drawn: one flat colour that keeps its see-through parts, White and Black as asked, and
 * Auto read from what lies under the logo, drawn small at one fixed scale. A stand-in document makes canvases that
 * record what is drawn on them and read back as the colour last filled, as if the ground were flat. The paths and
 * the "VZOR" mark are made up.
 */

const DIR = "00000000-0000-4000-8000-0000000000aa/00000000-0000-4000-8000-0000000000bb";
const MARK: Picture = { path: `${DIR}/1060a000-0000-4000-8000-000000000001.png`, width: 520, height: 150, alpha: true };
const BOX = { x: 416, y: 40, w: 249, h: 57 };

type Made = { width: number; height: number; calls: Call[]; reads: number };
let made: Made[] = [];

/** The colour the canvas shows: the last plain colour filled on it, else transparent black. */
function shown(calls: Call[]): [number, number, number, number] {
  for (let index = calls.length - 1; index >= 0; index -= 1) {
    const call = calls[index];
    const color = call.state.fillStyle;
    if ((call.name === "fillRect" || call.name === "fill") && typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color)) {
      return [Number.parseInt(color.slice(1, 3), 16), Number.parseInt(color.slice(3, 5), 16), Number.parseInt(color.slice(5, 7), 16), 255];
    }
  }
  return [0, 0, 0, 0];
}

beforeEach(() => {
  made = [];
  vi.stubGlobal("document", {
    createElement: (name: string) => {
      expect(name).toBe("canvas");
      const { context, calls } = recordingContext();
      const canvas: Made & { getContext: () => CanvasRenderingContext2D } = { width: 0, height: 0, calls, reads: 0, getContext: () => context };
      (context as unknown as { getImageData: (x: number, y: number, w: number, h: number) => { data: Uint8ClampedArray } }).getImageData = (_x, _y, w, h) => {
        canvas.reads += 1;
        const data = new Uint8ClampedArray(w * h * 4);
        const color = shown(calls);
        for (let at = 0; at < data.length; at += 4) data.set(color, at);
        return { data };
      };
      made.push(canvas);
      return canvas;
    },
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

/** A fresh stand-in picture each time, so no inked copy is kept from another test. */
const mark = () => ({ width: 520, height: 150 }) as unknown as PhotoImage;
const ground = (color: string, photo: Photo | null = null): DrawOp => ({ kind: "photo", photo, ground: color });

function slide(under: DrawOp[], mode: LogoInk, picture: Picture = MARK): SlideLayout {
  const ink = mode === "own" ? undefined : mode === "white" ? WHITE : mode === "black" ? NEAR_BLACK : "auto";
  const logo: DrawOp = { kind: "image", picture, ...BOX, radius: 0, shadow: null, edge: null, placeholder: ink && ink !== "auto" ? ink : WHITE, ...(ink ? { ink } : {}) };
  const pill: DrawOp = { kind: "text", text: "@vzor", x: 120, y: 75, font: { family: "figtree", weight: 800, size: 28 }, color: "#ffffff", align: "center" };
  const ops = [...under, logo, pill];
  return { width: 1080, height: 1350, ops, warnings: [], logo: { at: under.length, ...BOX, mode } };
}

/** The colour the logo was drawn in on the slide: the fill of the inked copy it drew. */
function drawnInk(calls: Call[]): unknown {
  const [image] = named(calls, "drawImage");
  const copy = made.find((canvas) => canvas === image.args[0]);
  return copy ? named(copy.calls, "fillRect")[0].state.fillStyle : "own";
}

describe("a logo in one flat colour", () => {
  it("is a copy of the picture filled with the ink only where the picture is, so its background stays clear", () => {
    const { context, calls } = recordingContext();
    drawSlide(context, slide([ground("#24222f")], "white"), new Map([[`upload:${MARK.path}`, mark()]]), 1);
    const [image] = named(calls, "drawImage");
    expect(image.args.slice(1)).toEqual([BOX.x, BOX.y, BOX.w, BOX.h]);
    const copy = made.find((canvas) => canvas === image.args[0])!;
    expect(copy).toMatchObject({ width: 520, height: 150 });
    const drawn = copy.calls.filter((call) => call.name !== "save" && call.name !== "restore");
    // Nothing is filled before the picture: a fill there would show as a box around the logo.
    expect(drawn.map((call) => [call.name, call.state.globalCompositeOperation, call.state.fillStyle])).toEqual([["drawImage", "source-over", "#000000"], ["fillRect", "source-in", WHITE]]);
    // On the slide itself the logo is the only picture drawn, and no box is filled behind it.
    expect(named(calls, "fill", "fillRect").map((call) => call.args)).toEqual([[0, 0, 1080, 1350]]);
  });

  it("switches from White to Black and back by its ink alone", () => {
    const image = mark();
    const pictures = new Map([[`upload:${MARK.path}`, image]]);
    const draw = (mode: LogoInk) => {
      const { context, calls } = recordingContext();
      drawSlide(context, slide([ground("#24222f")], mode), pictures, 1);
      const [drawn] = named(calls, "drawImage");
      return { ink: drawnInk(calls), copy: drawn.args[0], box: drawn.args.slice(1) };
    };
    const white = draw("white");
    const black = draw("black");
    const again = draw("white");
    expect([white.ink, black.ink, again.ink]).toEqual([WHITE, NEAR_BLACK, WHITE]);
    expect(black.box).toEqual(white.box);
    // The white copy is made once and kept for the picture.
    expect(again.copy).toBe(white.copy);
  });

  it("keeps its own colours when it has no ink, and a picture that kept its background is never inked", () => {
    const pictures = new Map([[`upload:${MARK.path}`, mark()]]);
    const own = recordingContext();
    drawSlide(own.context, slide([ground("#24222f")], "own"), pictures, 1);
    expect(named(own.calls, "drawImage")[0].args[0]).toBe(pictures.get(`upload:${MARK.path}`));
    const kept = recordingContext();
    const opaque = { ...MARK, alpha: false };
    drawSlide(kept.context, slide([ground("#24222f")], "white", opaque), new Map([[`upload:${MARK.path}`, mark()]]), 1);
    expect(made).toHaveLength(0);
  });
});

describe("Auto", () => {
  it("draws near-black over a light ground and white over a dark one", () => {
    const pictures = new Map([[`upload:${MARK.path}`, mark()]]);
    const inkOn = (color: string) => {
      const { context, calls } = recordingContext();
      drawSlide(context, slide([ground(color)], "auto"), pictures, 1);
      return drawnInk(calls);
    };
    expect(inkOn("#ffffff")).toBe(NEAR_BLACK);
    expect(inkOn("#111111")).toBe(WHITE);
  });

  it("reads the slide drawn small at one scale, so a preview and a download pick the same colour", () => {
    const layout = slide([ground("#f3ead9")], "auto");
    const pictures = new Map([[`upload:${MARK.path}`, mark()]]);
    const inks = [0.18, 1].map((scale) => {
      const { context, calls } = recordingContext();
      drawSlide(context, layout, pictures, scale);
      return drawnInk(calls);
    });
    expect(inks).toEqual([NEAR_BLACK, NEAR_BLACK]);
    const readers = made.filter((canvas) => canvas.reads > 0);
    expect(readers).toHaveLength(1);
    expect(readers[0]).toMatchObject({ width: Math.ceil(1080 * AUTO_INK_SCALE), height: Math.ceil(1350 * AUTO_INK_SCALE) });
    // What lies under the logo is drawn without the logo and without the pill after it.
    expect(named(readers[0].calls, "setTransform")[0].args).toEqual([AUTO_INK_SCALE, 0, 0, AUTO_INK_SCALE, 0, 0]);
    expect(named(readers[0].calls, "drawImage", "fillText")).toEqual([]);
  });

  it("reads again only when what lies under the logo changes or a photo there arrives", () => {
    const photo: Photo = { kind: "upload", path: `${DIR}/1a57a000-0000-4000-8000-000000000001.jpg`, focus: { x: 0.5, y: 0.5 } };
    const layout = slide([ground("#2b3a4f", photo)], "auto");
    const readers = () => made.filter((canvas) => canvas.reads > 0).length;
    expect(readUnderLogo(layout, new Map())?.auto).toBe("white");
    expect(readers()).toBe(1);
    // The same content in a new layout object is not read again.
    expect(readUnderLogo(structuredClone(layout), new Map())?.auto).toBe("white");
    expect(readers()).toBe(1);
    readUnderLogo(layout, new Map([[`upload:${photo.path}`, { width: 900, height: 1200 } as unknown as PhotoImage]]));
    expect(readers()).toBe(2);
    readUnderLogo(slide([ground("#2b3a4f", photo), { kind: "rect", x: 0, y: 0, w: 1080, h: 200, color: "#000000", alpha: 0.4 }], "auto"), new Map());
    expect(readers()).toBe(3);
  });

  it("gives the worst contrast of white and near-black over the logo's cells", () => {
    // On this mid grey near-black reads a little better: 4.40 against 4.29.
    expect(readUnderLogo(slide([ground("#7a7a7a")], "auto"), new Map())).toEqual({ auto: "black", white: contrast(WHITE, "#7a7a7a"), black: contrast(NEAR_BLACK, "#7a7a7a") });
    expect(readUnderLogo(slide([ground("#6a6a6a")], "auto"), new Map())?.auto).toBe("white");
  });

  it("reads nothing on a slide without a logo, or where no canvas can be made", () => {
    const plain: SlideLayout = { width: 1080, height: 1350, ops: [ground("#123456")], warnings: [] };
    expect(readUnderLogo(plain, new Map())).toBeNull();
    vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: () => null }) });
    expect(readUnderLogo(slide([ground("#123457")], "auto"), new Map())).toBeNull();
    vi.unstubAllGlobals();
    expect(readUnderLogo(slide([ground("#123458")], "auto"), new Map())).toBeNull();
    // Auto then draws the placeholder: without a canvas there is no inked copy either.
    const { context, calls } = recordingContext();
    drawSlide(context, slide([ground("#123459")], "auto"), new Map([[`upload:${MARK.path}`, mark()]]), 1);
    expect(named(calls, "drawImage")).toEqual([]);
    expect(named(calls, "fill")[0].state).toMatchObject({ globalAlpha: 0.12, fillStyle: WHITE });
  });
});

describe("cellColors", () => {
  it("averages each cell of a 4 × 2 grid, row by row", () => {
    const width = 8;
    const height = 2;
    const data = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) data.set(y === 0 ? [x * 30, 0, 0, 255] : [0, 0, 200, 255], (y * width + x) * 4);
    }
    expect(cellColors(data, width, height)).toEqual(["#0f0000", "#4b0000", "#870000", "#c30000", "#0000c8", "#0000c8", "#0000c8", "#0000c8"]);
    // A box smaller than the grid reads its pixels again in each cell.
    expect(cellColors(new Uint8ClampedArray(4).fill(255), 1, 1)).toEqual(Array.from({ length: 8 }, () => "#ffffff"));
  });
});

describe("the logo contrast warning", () => {
  const LIGHT = "#f5efe6";

  it("warns about white on a light ground, and not about black there", () => {
    const warning = logoContrastWarning(slide([ground(LIGHT)], "white"), new Map());
    expect(warning).toEqual({ kind: "logo-contrast", ink: "white", ratio: Math.floor(contrast(WHITE, LIGHT) * 10) / 10 });
    expect(warning && warning.kind === "logo-contrast" ? warning.ratio : 3).toBeLessThan(3);
    expect(logoContrastWarning(slide([ground(LIGHT)], "black"), new Map())).toBeNull();
    // Auto picks near-black there, so it has nothing to warn about.
    expect(logoContrastWarning(slide([ground(LIGHT)], "auto"), new Map())).toBeNull();
  });

  it("checks the colour the slide draws, and never own colours or a logo that kept its background", () => {
    expect(logoContrastWarning(slide([ground("#101010")], "black"), new Map())).toMatchObject({ kind: "logo-contrast", ink: "black" });
    expect(logoContrastWarning(slide([ground("#101010")], "own"), new Map())).toBeNull();
    expect(logoContrastWarning(slide([ground(LIGHT)], "white", { ...MARK, alpha: false }), new Map())).toBeNull();
  });

  it("never shows 3.0 for a contrast just under 3", () => {
    // White on #959595 is about 2.995:1, which rounds to 3.0.
    const gray = "#959595";
    expect(contrast(WHITE, gray)).toBeLessThan(3);
    expect(contrast(WHITE, gray)).toBeGreaterThan(2.99);
    expect(logoContrastWarning(slide([ground(gray)], "white"), new Map())).toEqual({ kind: "logo-contrast", ink: "white", ratio: 2.9 });
  });
});

describe("faces a deck loads", () => {
  const withInstants = (ink?: InstantInk): Deck => {
    const deck = closingDemoCarousel().deck;
    const photo: Photo = { kind: "upload", path: `${DIR}/1a57a000-0000-4000-8000-000000000001.jpg`, focus: { x: 0.5, y: 0.5 } };
    const cover = { ...deck.slides[0], instants: [{ id: "1a57a0f0-0000-4000-8000-000000000001", photo, note: "" }], ...(ink ? { instantLook: { ink } } : {}) } as CoverSlide;
    return { ...deck, slides: [cover, ...deck.slides.slice(1)] };
  };
  const hand = (deck: Deck) => deckFaces(deck).filter((face) => face.family === "caveat" || face.family === "caveat-brush");

  it("load no hand face without instant photos", () => {
    expect(hand(closingDemoCarousel().deck)).toEqual([]);
    const empty = withInstants();
    expect(hand({ ...empty, slides: [{ ...(empty.slides[0] as CoverSlide), instants: [] }, ...empty.slides.slice(1)] })).toEqual([]);
  });

  it("load Caveat for a ballpoint, from the first photo on, and Caveat Brush for the marker", () => {
    expect(hand(withInstants())).toEqual([handFace("caveat")]);
    expect(hand(withInstants("ballpoint-black"))).toEqual([handFace("caveat")]);
    expect(hand(withInstants("marker-black"))).toEqual([handFace("caveat-brush")]);
  });
});
