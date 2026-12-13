import { describe, expect, it } from "vitest";
import { MAX_PALETTE, PaletteSchema } from "@/lib/text-carousels/model";
import { extractPalette, type Pixels } from "@/lib/text-carousels/palette";

/** A picture drawn by code: every pixel gets the colour `paint` gives for its place. */
function picture(width: number, height: number, paint: (x: number, y: number) => [number, number, number, number]): Pixels {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) data.set(paint(x, y), (y * width + x) * 4);
  }
  return { data, width, height };
}

const channels = (hex: string) => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
const near = (hex: string, rgb: [number, number, number], within = 12) => channels(hex).every((value, index) => Math.abs(value - rgb[index]) <= within);

describe("extractPalette", () => {
  it("gives the colours of a picture, the most used first", () => {
    // Three quarters deep blue, one quarter orange.
    const pixels = picture(80, 80, (x) => (x < 60 ? [20, 40, 120, 255] : [240, 140, 30, 255]));
    const palette = extractPalette(pixels);

    expect(near(palette[0], [20, 40, 120])).toBe(true);
    expect(palette.some((color) => near(color, [240, 140, 30]))).toBe(true);
    expect(palette.length).toBeGreaterThanOrEqual(3);
    expect(palette.length).toBeLessThanOrEqual(MAX_PALETTE);
    expect(PaletteSchema.safeParse(palette).success).toBe(true);
    expect(palette.every((color) => /^#[0-9a-f]{6}$/.test(color))).toBe(true);
  });

  it("skips see-through pixels, such as a removed backdrop", () => {
    // A brown book in the middle of a transparent picture; the transparent pixels are white.
    const pixels = picture(100, 100, (x, y) => (x > 30 && x < 70 && y > 20 && y < 80 ? [140, 100, 70, 255] : [255, 255, 255, 0]));
    const palette = extractPalette(pixels);

    expect(near(palette[0], [140, 100, 70])).toBe(true);
    expect(palette.some((color) => near(color, [255, 255, 255], 30))).toBe(false);
  });

  it("gives nothing for a picture with no opaque pixel, so the carousel's colours stand in", () => {
    expect(extractPalette(picture(10, 10, () => [0, 0, 0, 0]))).toEqual([]);
    expect(extractPalette({ data: new Uint8ClampedArray(0), width: 0, height: 0 })).toEqual([]);
    expect(extractPalette([])).toEqual([]);
  });

  it("adds shades of a one-colour picture, so every style has three colours to work with", () => {
    const palette = extractPalette(picture(20, 20, () => [200, 40, 60, 255]));

    expect(palette).toHaveLength(3);
    expect(palette[0]).toBe("#c8283c");
    // One shade darker and one lighter than the colour itself.
    const brightness = (hex: string) => channels(hex).reduce((sum, value) => sum + value, 0);
    expect(brightness(palette[1])).toBeLessThan(brightness(palette[0]));
    expect(brightness(palette[2])).toBeGreaterThan(brightness(palette[0]));
  });

  it("keeps a small vivid colour beside large ones", () => {
    // A green ground with a soft gradient, a black outline band and a magenta patch of 6 %.
    const pixels = picture(100, 100, (x, y) => {
      if (x >= 80 && y >= 70) return [230, 30, 160, 255];
      if (y < 8) return [10, 10, 10, 255];
      return [140 + Math.round(x / 5), 200, 60, 255];
    });
    const palette = extractPalette(pixels);

    expect(palette.some((color) => near(color, [230, 30, 160], 20))).toBe(true);
    expect(palette.some((color) => near(color, [10, 10, 10], 20))).toBe(true);
  });

  it("reads both covers together and gives the same palette for the same pictures", () => {
    const book = picture(60, 90, () => [150, 110, 80, 255]);
    const audiobook = picture(90, 90, () => [40, 160, 220, 255]);
    const palette = extractPalette([book, audiobook]);

    expect(palette.some((color) => near(color, [150, 110, 80]))).toBe(true);
    expect(palette.some((color) => near(color, [40, 160, 220]))).toBe(true);
    expect(extractPalette([book, audiobook])).toEqual(palette);
  });

  it("reads a large picture on a coarse grid and honours a smaller count", () => {
    const pixels = picture(1200, 1600, (x, y) => [Math.round((x / 1200) * 255), Math.round((y / 1600) * 255), 128, 255]);

    expect(extractPalette(pixels)).toHaveLength(MAX_PALETTE);
    expect(extractPalette(pixels, 2)).toHaveLength(2);
  });
});
