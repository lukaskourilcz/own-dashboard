import { afterEach, describe, expect, it, vi } from "vitest";
import { coverFit, drawSlide, type PhotoImage } from "@/lib/text-carousels/canvas";
import type { DrawOp, GroupOp, HandOp, LeafOp, SlideLayout } from "@/lib/text-carousels/layout";
import type { Photo } from "@/lib/text-carousels/model";
import { named, recordingContext, type Call } from "../helpers/recording-context";

/**
 * How an instant photo is drawn from its ops: the frame's two shadows, its paper, the photo in its window with the
 * frame's own edits and the film look, and the handwritten note. Ops are built by hand, as the layout would make
 * them; the photo paths are made up and the pictures are stand-ins with a size only.
 */

const DIR = "00000000-0000-4000-8000-0000000000aa/00000000-0000-4000-8000-0000000000bb";
const photo = (n: number, more: Partial<Photo> = {}): Photo => ({ kind: "upload", path: `${DIR}/1a57a000-0000-4000-8000-00000000000${n}.jpg`, focus: { x: 0.5, y: 0.5 }, ...more }) as Photo;
const bitmap = (width: number, height: number) => ({ width, height }) as unknown as PhotoImage;
const loaded = (...list: Photo[]) => new Map(list.map((item) => [`upload:${item.kind === "upload" ? item.path : ""}`, bitmap(900, 900)]));

/** A square frame W px wide, in the layout's shape: scale k is slide px per millimetre of a real print. */
const W = 400;
const k = W / 88.5;
const FRAME_H = 107.5 * k;
const WINDOW = { x: 4.75 * k, y: 5 * k, w: 79 * k, h: 79 * k };
const STRIP = { x: 0, y: 84 * k, w: W, h: FRAME_H - 84 * k };

function hand(more: Partial<HandOp> = {}): HandOp {
  return {
    kind: "hand",
    x: W / 2,
    baseline: STRIP.y + 0.47 * STRIP.h + 15,
    angle: 0.5,
    family: "caveat",
    color: "#1f3a93",
    recipe: "pen",
    size: 46,
    width: 230,
    units: [
      { text: "Nástupiště", x: -30, y: 0.4, w: 170, size: 46.5, angle: -0.8, alpha: 0.92, passes: [] },
      { text: "3", x: 100, y: -0.6, w: 22, size: 45.2, angle: 1.1, alpha: 0.9, passes: [] },
    ],
    patches: [{ x: -60, y: -20, radius: 9, alpha: 0.12 }, { x: 40, y: -10, radius: 14, alpha: 0.15 }],
    clip: STRIP,
    ...more,
  };
}

function frame(id: number, x: number, y: number, angle: number, options: { photo?: Photo; film?: boolean; note?: HandOp | null } = {}): GroupOp {
  const ops: LeafOp[] = [
    { kind: "rect", x: 0, y: 0, w: W, h: FRAME_H, color: "#f1ede4", alpha: 1, radius: 0.006 * W, shadows: [
      { color: "rgba(0, 0, 0, 0.42)", blur: 0.075 * W, offsetY: 0.03 * W },
      { color: "rgba(0, 0, 0, 0.38)", blur: 0.012 * W, offsetY: 0.004 * W },
    ] },
    { kind: "gradient", x: 0, y: 0, w: W, h: FRAME_H, radius: 0.006 * W, geometry: { kind: "linear", x0: 0, y0: 0, x1: W, y1: FRAME_H }, stops: [{ offset: 0, color: "#f7f4ee", alpha: 1 }, { offset: 0.55, color: "#f1ede4", alpha: 1 }, { offset: 1, color: "#e6e0d4", alpha: 1 }] },
    { kind: "photoBox", photo: options.photo ?? photo(id), ...WINDOW, placeholder: "#1a1a1a", film: options.film ?? false, recess: { color: "rgba(0, 0, 0, 0.5)", blur: 4, offsetY: 1.2 }, edge: "rgba(0, 0, 0, 0.22)" },
  ];
  if (options.note !== null) ops.push(options.note ?? hand());
  return { kind: "group", id: `instant:1a57a0f0-0000-4000-8000-00000000000${id}`, x, y, angle, w: W, h: FRAME_H, ops };
}

const GROUND: DrawOp = { kind: "photo", photo: null, ground: "#24222f" };
const BAND: DrawOp = { kind: "shape", rects: [{ x: 0, y: 810, w: 1080, h: 323 }], color: "#1d1b29", alpha: 0.72 };
const TITLE: DrawOp = { kind: "text", text: "Noční vlak", x: 540, y: 1000, font: { family: "figtree", weight: 900, size: 144 }, color: "#ffffff", align: "center" };
const PILL: DrawOp[] = [
  { kind: "rect", x: 40, y: 40, w: 180, h: 52, color: "#1d1b29", alpha: 0.82, radius: 26 },
  { kind: "text", text: "@vzor", x: 130, y: 75, font: { family: "figtree", weight: 800, size: 28 }, color: "#ffffff", align: "center" },
];
const layoutOf = (...ops: DrawOp[]): SlideLayout => ({ width: 1080, height: 1350, ops: [GROUND, ...ops], warnings: [] });

/** Index of the first call that matches. */
const first = (calls: Call[], test: (call: Call) => boolean) => calls.findIndex(test);
const same = (a: unknown[], b: number[]) => a.length === b.length && a.every((value, index) => Math.abs(Number(value) - b[index]) < 1e-9);
/** Numbers rounded to a millionth, with -0 as 0, so float noise does not fail a comparison. */
const tidy = (values: unknown[]) => values.map((value) => Math.round(Number(value) * 1e6) / 1e6 + 0);
const tidyBox = (box: { x: number; y: number; w: number; h: number }) => {
  const [x, y, w, h] = tidy([box.x, box.y, box.w, box.h]);
  return { x, y, w, h };
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("drawing a cover with instant photos", () => {
  it("draws the band, the title, the frames back to front, then the corner pill", () => {
    const { context, calls } = recordingContext();
    drawSlide(context, layoutOf(BAND, TITLE, frame(2, 700, 450, 4), frame(1, 380, 420, -5), ...PILL), new Map(), 0.5);
    const band = first(calls, (call) => call.name === "fill" && call.state.fillStyle === "#1d1b29");
    const title = first(calls, (call) => call.name === "fillText" && call.args[0] === "Noční vlak");
    const turns = named(calls, "rotate").map((call) => Math.round(((call.args[0] as number) * 180) / Math.PI * 1e6) / 1e6);
    const back = first(calls, (call) => call.name === "translate" && same(call.args, [700, 450]));
    const front = first(calls, (call) => call.name === "translate" && same(call.args, [380, 420]));
    const pill = first(calls, (call) => call.name === "roundRect" && same(call.args, [40, 40, 180, 52, 26]));
    expect([band, title, back, front, pill].every((index) => index >= 0)).toBe(true);
    expect(band).toBeLessThan(title);
    expect(title).toBeLessThan(back);
    expect(back).toBeLessThan(front);
    expect(front).toBeLessThan(pill);
    // Each frame turns once by its angle; a note's own line and words turn inside it.
    expect(turns.filter((angle) => angle === 4 || angle === -5)).toEqual([4, -5]);
  });

  it("casts the frame's two shadows from its own box, scaled, then lays the paper inside a rounded clip", () => {
    const { context, calls } = recordingContext();
    drawSlide(context, layoutOf(frame(1, 380, 420, -5, { note: null })), new Map(), 0.5);
    const shadows = named(calls, "fill").filter((call) => call.state.shadowBlur > 0);
    expect(shadows.map((call) => [call.state.shadowColor, call.state.shadowBlur, call.state.shadowOffsetX, call.state.shadowOffsetY, call.state.fillStyle])).toEqual([
      ["rgba(0, 0, 0, 0.42)", 0.075 * W * 0.5, 0, 0.03 * W * 0.5, "#f1ede4"],
      ["rgba(0, 0, 0, 0.38)", 0.012 * W * 0.5, 0, 0.004 * W * 0.5, "#f1ede4"],
    ]);
    // The plain fill of the paper comes after both shadows and casts none.
    const paper = named(calls, "fill").filter((call) => call.state.fillStyle === "#f1ede4");
    expect(paper).toHaveLength(3);
    expect(paper[2].state.shadowBlur).toBe(0);
    const light = named(calls, "fillRect").find((call) => typeof call.state.fillStyle === "object");
    expect(light?.args).toEqual([0, 0, W, FRAME_H]);
    expect(light?.state).toMatchObject({ clipped: true, shadowBlur: 0 });
    expect(named(calls, "roundRect").map((call) => call.args)).toEqual([0, 1, 2, 3].map(() => [0, 0, W, FRAME_H, 0.006 * W]));
  });

  it("fills the window in the placeholder colour and draws the photo over it once it is loaded", () => {
    const empty = recordingContext();
    drawSlide(empty.context, layoutOf(frame(1, 380, 420, 0, { note: null })), new Map(), 1);
    expect(named(empty.calls, "drawImage")).toEqual([]);
    const placeholder = named(empty.calls, "fillRect").find((call) => call.state.fillStyle === "#1a1a1a");
    expect(placeholder?.args).toEqual([WINDOW.x, WINDOW.y, WINDOW.w, WINDOW.h]);
    expect(placeholder?.state.clipped).toBe(true);

    const full = recordingContext();
    drawSlide(full.context, layoutOf(frame(1, 380, 420, 0, { note: null })), loaded(photo(1)), 1);
    const images = named(full.calls, "drawImage");
    expect(images).toHaveLength(1);
    // A square picture fills the square window exactly.
    expect(images[0].args.slice(1)).toEqual([WINDOW.x, WINDOW.y, WINDOW.w, WINDOW.h]);
    expect(images[0].state.clipped).toBe(true);
  });

  it("puts a faint recess along the window's edge and a hairline on it, never past the window", () => {
    const { context, calls } = recordingContext();
    drawSlide(context, layoutOf(frame(1, 380, 420, 0, { note: null })), loaded(photo(1)), 0.5);
    const ring = named(calls, "stroke")[0];
    expect(ring.state).toMatchObject({ strokeStyle: "#000000", lineWidth: 16, shadowColor: "rgba(0, 0, 0, 0.5)", shadowBlur: 2, shadowOffsetY: 0.6, clipped: true });
    const edge = named(calls, "stroke")[1];
    expect(edge.state).toMatchObject({ strokeStyle: "rgba(0, 0, 0, 0.22)", lineWidth: 1, shadowBlur: 0, clipped: false });
    const rects = named(calls, "rect").map((call) => call.args);
    expect(rects).toContainEqual([WINDOW.x - 8, WINDOW.y - 8, WINDOW.w + 16, WINDOW.h + 16]);
    expect(rects).toContainEqual([WINDOW.x + 0.5, WINDOW.y + 0.5, WINDOW.w - 1, WINDOW.h - 1]);
  });

  it("gives the film look in blend modes only, inside the window, and nothing when it is off", () => {
    const modes = (film: boolean) => {
      const { context, calls } = recordingContext({ filter: true });
      drawSlide(context, layoutOf(frame(1, 380, 420, 0, { film, note: null })), loaded(photo(1)), 1);
      return named(calls, "fillRect").filter((call) => call.state.globalCompositeOperation !== "source-over" || typeof call.state.fillStyle === "object");
    };
    const on = modes(true);
    expect(on.map((call) => [call.state.globalCompositeOperation, typeof call.state.fillStyle === "object" ? "gradient" : call.state.fillStyle, call.state.globalAlpha])).toEqual([
      ["source-over", "gradient", 1],
      ["multiply", "#fff1dc", 1],
      ["screen", "#1e1a22", 1],
      ["saturation", "#808080", 0.14],
      ["source-over", "gradient", 1],
    ]);
    expect(on.slice(1).every((call) => call.state.clipped && same(call.args, [WINDOW.x, WINDOW.y, WINDOW.w, WINDOW.h]))).toBe(true);
    expect(on.some((call) => call.state.filter !== "none")).toBe(false);
    // Only the paper's light is a gradient without the film.
    expect(modes(false).map((call) => call.state.globalCompositeOperation)).toEqual(["source-over"]);
  });

  it("applies the frame's own blur, black and white and darkening inside the window only", () => {
    const edited = photo(1, { blur: 6, gray: true, darken: 0.3 });
    const filtered = recordingContext({ filter: true });
    drawSlide(filtered.context, layoutOf(frame(1, 380, 420, 0, { photo: edited, note: null })), loaded(edited), 0.5);
    const [image] = named(filtered.calls, "drawImage");
    expect(image.state.filter).toBe("blur(3px) grayscale(1)");
    expect(image.state.clipped).toBe(true);
    // The photo is drawn 2 × blur larger on every side, so its blurred edge does not fade inside the window.
    expect(image.args.slice(1)).toEqual([WINDOW.x - 12, WINDOW.y - 12, WINDOW.w + 24, WINDOW.h + 24]);
    const veil = named(filtered.calls, "fillRect").find((call) => call.state.fillStyle === "#000000");
    expect(veil?.args).toEqual([WINDOW.x, WINDOW.y, WINDOW.w, WINDOW.h]);
    expect(veil?.state).toMatchObject({ globalAlpha: 0.3, filter: "none", clipped: true });

    // Safari has no canvas filter: black and white is a saturation fill over the window instead.
    const safari = recordingContext();
    drawSlide(safari.context, layoutOf(frame(1, 380, 420, 0, { photo: edited, note: null })), loaded(edited), 0.5);
    const gray = named(safari.calls, "fillRect").find((call) => call.state.globalCompositeOperation === "saturation");
    expect(gray?.args).toEqual([WINDOW.x, WINDOW.y, WINDOW.w, WINDOW.h]);
    expect(gray?.state.clipped).toBe(true);
  });

  it("leaves nothing behind for the corner pill drawn after the frames", () => {
    const { context, calls } = recordingContext({ filter: true });
    const edited = photo(1, { blur: 6, gray: true, darken: 0.3 });
    drawSlide(context, layoutOf(frame(1, 380, 420, -5, { photo: edited, film: true }), frame(2, 700, 450, 4, { film: true }), ...PILL), loaded(edited, photo(2)), 0.5);
    const pill = named(calls, "fillText").find((call) => call.args[0] === "@vzor");
    expect(pill?.state).toMatchObject({ globalCompositeOperation: "source-over", globalAlpha: 1, shadowBlur: 0, filter: "none", clipped: false });
    expect(pill?.state.transform).toEqual([0.5, 0, 0, 0.5, 0, 0]);
    expect(named(calls, "save")).toHaveLength(named(calls, "restore").length);
  });
});

describe("drawing a handwritten note", () => {
  it("writes each unit straight onto the paper in multiply where no canvas can be made", () => {
    const { context, calls } = recordingContext();
    drawSlide(context, layoutOf(frame(1, 380, 420, 0)), new Map(), 1);
    const words = named(calls, "fillText");
    expect(words.map((call) => call.args)).toEqual([["Nástupiště", -85, 0], ["3", -11, 0]]);
    for (const word of words) {
      expect(word.state.globalCompositeOperation).toBe("multiply");
      expect(word.state.font).toContain('"ODS Carousel Caveat"');
      expect(word.state.fillStyle).toBe("#1f3a93");
      expect(word.state.clipped).toBe(true);
    }
    expect(words.map((call) => call.state.globalAlpha)).toEqual([0.92, 0.9]);
    expect(words[0].state.font).toBe('400 46.5px "ODS Carousel Caveat", sans-serif');
    // Without a layer there are no pale spots: they would lighten the paper too.
    expect(named(calls, "createRadialGradient")).toEqual([]);
  });

  it("gives a marker letter its two faint extra passes", () => {
    const { context, calls } = recordingContext();
    const marker = hand({ family: "caveat-brush", recipe: "marker", color: "#141416", patches: [], units: [{ text: "N", x: 0, y: 0, w: 20, size: 40, angle: 0, alpha: 1, passes: [{ dx: 0.2, dy: -0.1 }, { dx: -0.3, dy: 0.2 }] }] });
    drawSlide(context, layoutOf(frame(1, 380, 420, 0, { note: marker })), new Map(), 1);
    expect(named(calls, "fillText").map((call) => [call.args, call.state.globalAlpha])).toEqual([[["N", -10, 0], 1], [["N", -9.8, -0.1], 0.35], [["N", -10.3, 0.2], 0.35]]);
  });

  it("writes on a see-through layer with pale spots, then lays the layer on the paper in multiply", () => {
    const layers: Array<{ width: number; height: number; calls: Call[] }> = [];
    vi.stubGlobal("document", {
      createElement: () => {
        const { context, calls } = recordingContext();
        const canvas = { width: 0, height: 0, calls, getContext: () => context };
        layers.push(canvas);
        return canvas;
      },
    });
    const { context, calls } = recordingContext();
    const note = hand();
    drawSlide(context, layoutOf(frame(1, 380, 420, -5, { note, photo: photo(9) })), new Map(), 0.5);
    expect(layers).toHaveLength(1);
    const pad = Math.ceil(0.9 * note.size);
    const width = Math.ceil(note.width + 2 * pad);
    const height = Math.ceil(2.2 * note.size);
    expect(layers[0]).toMatchObject({ width: Math.ceil(width * 0.5), height: Math.ceil(height * 0.5) });
    const onLayer = layers[0].calls;
    expect(named(onLayer, "scale").map((call) => call.args)).toEqual([[0.5, 0.5]]);
    expect(named(onLayer, "fillText").map((call) => call.state.globalCompositeOperation)).toEqual(["multiply", "multiply"]);
    // Each spot lightens only the ink already drawn.
    const spots = named(onLayer, "fillRect");
    expect(spots).toHaveLength(2);
    expect(spots.every((call) => call.state.globalCompositeOperation === "source-atop")).toBe(true);
    expect(named(onLayer, "createRadialGradient").map((call) => call.args)).toEqual([
      [width / 2 - 60, 0.62 * height - 20, 0, width / 2 - 60, 0.62 * height - 20, 9],
      [width / 2 + 40, 0.62 * height - 10, 0, width / 2 + 40, 0.62 * height - 10, 14],
    ]);
    expect((spots[0].state.fillStyle as { stops: unknown[] }).stops).toEqual([[0, "rgba(255, 255, 255, 0.12)"], [1, "rgba(255, 255, 255, 0)"]]);
    // On the paper: one picture of the layer, in multiply, inside the strip, at the line's place and slope.
    const laid = named(calls, "drawImage");
    expect(laid).toHaveLength(1);
    expect(laid[0].args.slice(1)).toEqual([-width / 2, -0.62 * height, Math.ceil(width * 0.5) / 0.5, Math.ceil(height * 0.5) / 0.5]);
    expect(laid[0].state).toMatchObject({ globalCompositeOperation: "multiply", clipped: true });
    expect(named(calls, "translate").map((call) => call.args)).toContainEqual([note.x, note.baseline]);
    expect(named(calls, "fillText")).toEqual([]);
  });

  it("makes each note line's layer once per scale and lays the same layer again when the slide is redrawn", () => {
    const layers: unknown[] = [];
    vi.stubGlobal("document", {
      createElement: () => {
        const canvas = { width: 0, height: 0, getContext: () => recordingContext().context };
        layers.push(canvas);
        return canvas;
      },
    });
    // Three frames, each with a note of two lines, as the editor redraws them on every slider move.
    const frames = [1, 2, 3].map((id) => {
      const group = frame(id, 200 + 300 * (id - 1), 420, id - 2);
      group.ops.push(hand({ baseline: STRIP.y + 0.47 * STRIP.h + 60 }));
      return group;
    });
    const layout = layoutOf(...frames);
    const { context, calls } = recordingContext();
    for (let round = 0; round < 10; round += 1) drawSlide(context, layout, new Map(), 0.5);
    expect(layers).toHaveLength(6);
    const laid = named(calls, "drawImage");
    expect(laid).toHaveLength(60);
    expect(new Set(laid.map((call) => call.args[0])).size).toBe(6);
    // A thumbnail of the same slide at another scale gets layers of its own, once.
    drawSlide(context, layout, new Map(), 0.2);
    drawSlide(context, layout, new Map(), 0.2);
    expect(layers).toHaveLength(12);
    // A slide laid out again, as after an edit, gets new layers.
    drawSlide(context, layoutOf(...frames.map((group) => ({ ...group, ops: group.ops.map((op) => ({ ...op })) }))), new Map(), 0.5);
    expect(layers).toHaveLength(18);
  });

  it("draws nothing for a note without units", () => {
    const { context, calls } = recordingContext();
    drawSlide(context, layoutOf(frame(1, 380, 420, 0, { note: hand({ units: [], patches: [] }) })), new Map(), 1);
    expect(named(calls, "fillText", "drawImage")).toEqual([]);
  });
});

describe("a photo over an area", () => {
  it("covers the area, zoomed around its focus", () => {
    // A wide picture in a square: its height fills the square and its sides are cut.
    expect(tidyBox(coverFit(2000, 1000, 500, 500, { x: 0.5, y: 0.5 }))).toEqual({ x: -250, y: 0, w: 1000, h: 500 });
    expect(tidyBox(coverFit(2000, 1000, 500, 500, { x: 0, y: 0.5 }))).toEqual({ x: 0, y: 0, w: 1000, h: 500 });
    expect(tidyBox(coverFit(2000, 1000, 500, 500, { x: 1, y: 0.5 }))).toEqual({ x: -500, y: 0, w: 1000, h: 500 });
    expect(tidyBox(coverFit(2000, 1000, 500, 500, { x: 0.5, y: 0.5 }, 2))).toEqual({ x: -750, y: -250, w: 2000, h: 1000 });
    expect(tidyBox(coverFit(1000, 3000, 1080, 1350, { x: 0.5, y: 1 }))).toEqual({ x: 0, y: 1350 - 3240, w: 1080, h: 3240 });
  });

  it("draws the slide's own photo where it always was, clipped to the slide", () => {
    const own = photo(1, { blur: 10, darken: 0.4 });
    const { context, calls } = recordingContext({ filter: true });
    drawSlide(context, layoutOf({ kind: "photo", photo: own, ground: "#24222f" }), new Map([[`upload:${own.kind === "upload" ? own.path : ""}`, bitmap(2000, 3000)]]), 0.5);
    const [image] = named(calls, "drawImage");
    // The same place as before: 20 px of bleed for a blur of 10, focus in the middle.
    expect(tidy(image.args.slice(1))).toEqual([-20, -165, 1120, 1680]);
    expect(image.state.filter).toBe("blur(5px)");
    expect(named(calls, "rect").map((call) => call.args)).toEqual([[0, 0, 1080, 1350]]);
    const veil = named(calls, "fillRect").find((call) => call.state.globalAlpha === 0.4);
    expect(veil?.args).toEqual([0, 0, 1080, 1350]);
  });
});

describe("ops that cannot be drawn", () => {
  it("draw nothing for an empty box and a negative radius, and do not throw", () => {
    const { context, calls } = recordingContext();
    const radial: DrawOp = { kind: "gradient", x: 0, y: 0, w: 400, h: 400, geometry: { kind: "radial", x0: 200, y0: 200, r0: -10, x1: 200, y1: 200, r1: -1 }, stops: [{ offset: 0, color: "#ffffff", alpha: 1 }, { offset: 1, color: "#000000", alpha: 0 }] };
    expect(() => drawSlide(context, layoutOf(
      radial,
      { ...radial, w: 0 },
      { kind: "photoBox", photo: photo(1), x: 10, y: 10, w: 0, h: 100, placeholder: "#1a1a1a", film: true, recess: null, edge: "#000000" },
    ), new Map(), 1)).not.toThrow();
    expect(named(calls, "createRadialGradient").map((call) => call.args)).toEqual([[200, 200, 0, 200, 200, 0]]);
    expect(named(calls, "stroke", "clip")).toEqual([]);
  });

  it("draw a cover with a frame, a note and a logo on a context whose methods give nothing back", () => {
    // As the download tests stub the canvas: every method returns undefined, so no gradient and no pixels.
    const blank = () => new Proxy({}, { get: () => () => undefined, set: () => true }) as unknown as CanvasRenderingContext2D;
    vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: blank }) });
    const logo: DrawOp = { kind: "image", picture: { path: `${DIR}/1060a000-0000-4000-8000-000000000001.png`, width: 520, height: 150, alpha: true }, x: 416, y: 40, w: 249, h: 57, radius: 0, shadow: null, edge: null, placeholder: "#ffffff", ink: "auto" };
    const ops = [GROUND, BAND, TITLE, frame(1, 380, 420, -5, { film: true }), logo, ...PILL];
    const layout: SlideLayout = { width: 1080, height: 1350, ops, warnings: [], logo: { at: 4, x: 416, y: 40, w: 249, h: 57, mode: "auto" } };
    const pictures = new Map([...loaded(photo(1)), [`upload:${DIR}/1060a000-0000-4000-8000-000000000001.png`, bitmap(520, 150)]]);
    expect(() => drawSlide(blank(), layout, pictures, 0.5)).not.toThrow();
    // A document whose canvases have no context, as happy-dom's: the note is written straight onto the paper. The
    // slide is laid out anew, since a note line keeps the layer it was first drawn on.
    vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: () => null }) });
    const { context, calls } = recordingContext();
    const again: SlideLayout = { ...layout, ops: [GROUND, BAND, TITLE, frame(1, 380, 420, -5, { film: true }), logo, ...PILL] };
    expect(() => drawSlide(context, again, pictures, 0.5)).not.toThrow();
    expect(named(calls, "fillText").filter((call) => call.state.globalCompositeOperation === "multiply")).toHaveLength(2);
  });
});
