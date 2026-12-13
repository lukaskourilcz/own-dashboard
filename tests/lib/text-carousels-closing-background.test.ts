import { describe, expect, it } from "vitest";
import { averageColor, bestText, contrast, isLight, luminance, mix, NEAR_BLACK, WHITE } from "@/lib/text-carousels/color";
import { BLURRED_COVER, colorAt, defaultPalette, generatedBackground, type BackgroundFrame, type BackgroundSpec } from "@/lib/text-carousels/closing-background";
import { ACCENT_LAYERS, type DrawOp } from "@/lib/text-carousels/layout";
import { contrast as looksContrast } from "@/lib/text-carousels/looks";
import { BACKGROUND_STYLES, type Picture } from "@/lib/text-carousels/model";

/** The closing slide's generated backgrounds: pure ops from a palette and a variant, and the colours text sits on. */
const FRAME: BackgroundFrame = { width: 1080, height: 1350, focus: { x: 540, y: 560 } };
const SATURATED = ["#2a1f4d", "#c84f8a", "#9fd04b", "#f2a33a", "#3a7bd5"];
const PALE = ["#fafafa", "#e0e0e0"];
const COVER: Picture = { path: "0b9d6c1e-52a7-4c1f-9a3e-7d5f2b8c4e10/5d2f8a41-7c36-4e9b-a1d0-3b6c9e7f2a48/22222222-2222-4222-8222-222222222222.jpg", width: 900, height: 900 };
const spec = (style: BackgroundSpec["style"], palette: string[] = SATURATED, variant = 0): BackgroundSpec => ({ style, palette, variant });
const gradients = (ops: DrawOp[]) => ops.filter((op): op is Extract<DrawOp, { kind: "gradient" }> => op.kind === "gradient");

describe("colour helpers", () => {
  it("measures contrast as WCAG does, the same from looks.ts", () => {
    expect(contrast("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrast("#777777", "#777777")).toBe(1);
    expect(looksContrast).toBe(contrast);
    expect(luminance("#ffffff")).toBeCloseTo(1, 6);
    expect(isLight("#f5efe6")).toBe(true);
    expect(isLight("#1d1b29")).toBe(false);
  });

  it("mixes, averages and picks the text colour that reads everywhere under a block", () => {
    expect(mix("#000000", "#ffffff", 0.5)).toBe("#808080");
    expect(mix("#102030", "#102030", 0.3)).toBe("#102030");
    expect(averageColor(["#000000", "#ffffff"])).toBe("#808080");
    // White reads on the dark half and not on the light one; near-black reads on both.
    expect(bestText([WHITE, NEAR_BLACK], ["#202020", "#f0f0f0"]).color).toBe(NEAR_BLACK);
    // The first candidate wins a tie, so a look's own colour is kept.
    expect(bestText(["#ffffff", WHITE], ["#000000"]).color).toBe("#ffffff");
  });
});

describe("every generated style", () => {
  it("starts with a ground and draws only gradients the canvas can read", () => {
    for (const palette of [SATURATED, PALE, ["#123456"], []]) {
      for (const style of BACKGROUND_STYLES) {
        for (const variant of [0, 1, 5, 6, 7, 13, 998]) {
          const { ops } = generatedBackground(spec(style, palette, variant), FRAME, COVER);
          const name = `${style} ${palette.join(",")} ${variant}`;
          expect(ops[0].kind, name).toBe("photo");
          expect(ops.slice(1).every((op) => op.kind === "gradient"), name).toBe(true);
          for (const op of gradients(ops)) {
            expect(op.stops.length, name).toBeGreaterThanOrEqual(2);
            for (const stop of op.stops) {
              expect(stop.color, name).toMatch(/^#[0-9a-f]{6}$/);
              expect(stop.offset >= 0 && stop.offset <= 1 && stop.alpha >= 0 && stop.alpha <= 1, name).toBe(true);
            }
            expect([op.x, op.y, op.w, op.h], name).toEqual([0, 0, 1080, 1350]);
          }
        }
      }
    }
  });

  it("draws the same background for the same palette and variant, and another for another variant", () => {
    for (const style of BACKGROUND_STYLES) {
      expect(generatedBackground(spec(style, SATURATED, 4), FRAME, COVER).ops, style).toEqual(generatedBackground(spec(style, [...SATURATED], 4), FRAME, COVER).ops);
    }
    for (const style of ["glow", "linear", "mist"] as const) {
      expect(generatedBackground(spec(style, SATURATED, 1), FRAME, COVER).ops, style).not.toEqual(generatedBackground(spec(style, SATURATED, 2), FRAME, COVER).ops);
    }
  });

  it("ignores colours it cannot read and still draws from the rest", () => {
    const { ops } = generatedBackground(spec("solid", ["red", "#ABCDEF", "#fff"]), FRAME, null);
    expect(ops).toEqual([{ kind: "photo", photo: null, ground: "#abcdef" }]);
    expect(generatedBackground(spec("solid", []), FRAME, null).ops[0]).toMatchObject({ kind: "photo", ground: "#1d1b29" });
  });
});

describe("the glow", () => {
  it("glows behind the covers from a lighter colour to the darkest one at the far corner", () => {
    const { ops } = generatedBackground(spec("glow"), FRAME, null);
    expect(ops[0]).toEqual({ kind: "photo", photo: null, ground: "#2a1f4d" });
    const [glow] = gradients(ops);
    expect(glow.geometry).toMatchObject({ kind: "radial", x0: 540, y0: 560, r0: 0, x1: 540, y1: 560 });
    const corner = Math.hypot(540, 1350 - 560);
    expect(glow.geometry.kind === "radial" && glow.geometry.r1).toBeCloseTo(corner * 0.95, 6);
    expect(glow.stops.at(-1)?.color).toBe("#2a1f4d");
    expect(luminance(glow.stops[0].color)).toBeGreaterThan(luminance("#2a1f4d"));
  });

  it("tones a bright middle down so white text reads on it without a scrim", () => {
    for (let variant = 0; variant < 12; variant += 1) {
      const [glow] = gradients(generatedBackground(spec("glow", SATURATED, variant), FRAME, null).ops);
      for (const stop of glow.stops) expect(contrast(WHITE, stop.color), `variant ${variant}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("glows from the lightest colour of a light palette, so near-black text reads", () => {
    const [glow] = gradients(generatedBackground(spec("glow", PALE), FRAME, null).ops);
    expect(glow.stops[0].color).toBe("#fafafa");
    expect(glow.stops.at(-1)?.color).toBe("#e0e0e0");
    expect(glow.stops.every((stop) => isLight(stop.color))).toBe(true);
  });

  it("steps through the lighter colours with the variant", () => {
    const middles = new Set(Array.from({ length: 4 }, (_, variant) => gradients(generatedBackground(spec("glow", SATURATED, variant), FRAME, null).ops)[0].stops[0].color));
    expect(middles.size).toBe(4);
  });
});

describe("the linear gradient", () => {
  it("runs corner to corner in two or three palette colours, turned and reversed by the variant", () => {
    const first = gradients(generatedBackground(spec("linear"), FRAME, null).ops)[0];
    // Variant 0 runs from top to bottom: the darkest colour on top, the lightest at the bottom.
    expect(first.geometry).toEqual({ kind: "linear", x0: 540, y0: 0, x1: 540, y1: 1350 });
    expect(first.stops.map((stop) => stop.color)).toEqual(["#2a1f4d", "#3a7bd5", "#9fd04b"]);
    const turned = gradients(generatedBackground(spec("linear", SATURATED, 3), FRAME, null).ops)[0];
    expect(turned.geometry).not.toEqual(first.geometry);
    const reversed = gradients(generatedBackground(spec("linear", SATURATED, 7), FRAME, null).ops)[0];
    expect(reversed.geometry).toEqual(first.geometry);
    expect(reversed.stops.map((stop) => stop.color)).toEqual(["#9fd04b", "#3a7bd5", "#2a1f4d"]);
    expect(gradients(generatedBackground(spec("linear", PALE), FRAME, null).ops)[0].stops.map((stop) => stop.color)).toEqual(["#e0e0e0", "#fafafa"]);
    expect(gradients(generatedBackground(spec("linear", ["#123456"]), FRAME, null).ops)[0].stops).toHaveLength(2);
  });
});

describe("the mist", () => {
  it("puts three or four soft blobs of the lighter colours near the sides over a darker base", () => {
    const { ops } = generatedBackground(spec("mist"), FRAME, null);
    expect(luminance((ops[0] as Extract<DrawOp, { kind: "photo" }>).ground)).toBeLessThan(luminance("#2a1f4d"));
    const blobs = gradients(ops);
    expect(blobs).toHaveLength(4);
    for (const blob of blobs) {
      expect(blob.geometry.kind).toBe("radial");
      expect(blob.stops.at(-1)?.alpha).toBe(0);
      expect(["#c84f8a", "#9fd04b", "#f2a33a", "#3a7bd5"]).toContain(blob.stops[0].color);
      // Never in the middle of the slide, where the heading, the line and the logos are.
      if (blob.geometry.kind === "radial") expect(Math.abs(blob.geometry.x0 - 540)).toBeGreaterThan(300);
    }
    expect(gradients(generatedBackground(spec("mist", ["#2a1f4d", "#c84f8a", "#9fd04b"]), FRAME, null).ops)).toHaveLength(3);
  });

  it("moves the blobs with the variant", () => {
    const places = (variant: number) => gradients(generatedBackground(spec("mist", SATURATED, variant), FRAME, null).ops).map((op) => op.geometry);
    expect(places(1)).not.toEqual(places(2));
    expect(places(3)).toEqual(places(3));
  });
});

describe("the blurred cover and one colour", () => {
  it("blurs and darkens the cover over the whole slide, so white text reads on any colour of it", () => {
    const background = generatedBackground(spec("blur"), FRAME, COVER);
    expect(background.ops).toEqual([{ kind: "photo", photo: { kind: "upload", path: COVER.path, focus: { x: 0.5, y: 0.5 }, blur: BLURRED_COVER.blur, darken: BLURRED_COVER.darken, zoom: BLURRED_COVER.zoom }, ground: mix("#2a1f4d", "#000000", BLURRED_COVER.darken) }]);
    const under = background.under({ x: 0, y: 0, w: 1080, h: 100 });
    expect(under).toContain(mix(WHITE, "#000000", BLURRED_COVER.darken));
    expect(bestText([WHITE, NEAR_BLACK], under)).toEqual({ color: WHITE, contrast: expect.any(Number) });
    expect(bestText([WHITE], under).contrast).toBeGreaterThanOrEqual(4.5);
  });

  it("draws the glow when there is no cover to blur", () => {
    expect(generatedBackground(spec("blur"), FRAME, null).ops).toEqual(generatedBackground(spec("glow"), FRAME, null).ops);
  });

  it("fills the slide with the darkest colour for one colour", () => {
    expect(generatedBackground(spec("solid"), FRAME, COVER).ops).toEqual([{ kind: "photo", photo: null, ground: "#2a1f4d" }]);
  });
});

describe("the scrim", () => {
  it("takes the palette's darkest colour, darker only when no text colour would read on it", () => {
    expect(generatedBackground(spec("mist"), FRAME, null).scrim).toBe("#2a1f4d");
    expect(generatedBackground(spec("glow", PALE), FRAME, null).scrim).toBe("#e0e0e0");
    // A mid grey reads below 4.5 : 1 under white and near-black alike.
    const grey = generatedBackground(spec("mist", ["#787878", "#9a9a9a"]), FRAME, null).scrim;
    expect(luminance(grey)).toBeLessThan(luminance("#787878"));
    expect(contrast(WHITE, grey)).toBeGreaterThanOrEqual(5);
    expect(generatedBackground(spec("blur", ["#787878"]), FRAME, COVER).scrim).toBe(grey);
  });
});

describe("the colours before a cover gives its own", () => {
  it("builds a dark palette from a dark band and the accent, the band the darkest", () => {
    const palette = defaultPalette("#1d1b29", ACCENT_LAYERS.amber);
    expect(palette).toHaveLength(3);
    expect(palette[0]).toBe("#1d1b29");
    expect(palette.every((color) => luminance(color) >= luminance("#1d1b29"))).toBe(true);
    expect(palette.every((color) => /^#[0-9a-f]{6}$/.test(color))).toBe(true);
    expect(new Set(palette).size).toBe(3);
  });

  it("keeps a light band light", () => {
    for (const band of ["#f5efe6", "#ffffff"]) {
      const palette = defaultPalette(band, ACCENT_LAYERS.red);
      expect(palette.every(isLight), band).toBe(true);
      const { ops } = generatedBackground(spec("glow", palette), FRAME, null);
      expect(isLight(colorAt(ops, 540, 200)), band).toBe(true);
    }
  });
});

describe("the colour a point is painted", () => {
  it("is the ground without gradients and follows a gradient over it", () => {
    expect(colorAt([{ kind: "photo", photo: null, ground: "#123456" }], 10, 10)).toBe("#123456");
    const line: DrawOp[] = [
      { kind: "photo", photo: null, ground: "#000000" },
      { kind: "gradient", x: 0, y: 0, w: 1080, h: 1350, geometry: { kind: "linear", x0: 0, y0: 0, x1: 0, y1: 1000 }, stops: [{ offset: 0, color: "#000000", alpha: 1 }, { offset: 1, color: "#ffffff", alpha: 1 }] },
    ];
    expect(colorAt(line, 300, 500)).toBe("#808080");
    expect(colorAt(line, 300, 1200)).toBe("#ffffff");
    const blob: DrawOp[] = [
      { kind: "photo", photo: null, ground: "#000000" },
      { kind: "gradient", x: 0, y: 0, w: 1080, h: 1350, geometry: { kind: "radial", x0: 100, y0: 100, r0: 0, x1: 100, y1: 100, r1: 200 }, stops: [{ offset: 0, color: "#ffffff", alpha: 1 }, { offset: 1, color: "#ffffff", alpha: 0 }] },
    ];
    expect(colorAt(blob, 100, 100)).toBe("#ffffff");
    expect(colorAt(blob, 200, 100)).toBe("#808080");
    expect(colorAt(blob, 900, 900)).toBe("#000000");
  });

  it("samples a box at its edges and inside it", () => {
    const { under, ops } = generatedBackground(spec("linear", ["#000000", "#ffffff"]), FRAME, null);
    const samples = under({ x: 100, y: 0, w: 600, h: 1350 });
    expect(samples).toContain(colorAt(ops, 100, 0));
    expect(samples).toContain(colorAt(ops, 700, 1350));
    expect(samples.length).toBeGreaterThanOrEqual(9);
  });
});
