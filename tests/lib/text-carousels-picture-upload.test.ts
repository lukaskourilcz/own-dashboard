import { describe, expect, it } from "vitest";
import { hasAlpha, outputType, samplePixels, scaledSize, svgBox } from "@/components/text-carousels/picture-upload";

describe("picture upload helpers", () => {
  it("shrinks a picture to the longest side allowed and never enlarges a bitmap", () => {
    expect(scaledSize(2000, 2547, 1800)).toEqual({ width: 1413, height: 1800 });
    expect(scaledSize(3000, 1000, 1000)).toEqual({ width: 1000, height: 333 });
    expect(scaledSize(600, 900, 1800)).toEqual({ width: 600, height: 900 });
    // An SVG is drawn at the full size, so it is enlarged on purpose.
    expect(scaledSize(24, 24, 1000, true)).toEqual({ width: 1000, height: 1000 });
    expect(scaledSize(0, 0, 1000)).toEqual({ width: 1, height: 1 });
  });

  it("stores a picture with see-through parts as PNG and any other as JPEG", () => {
    expect(outputType(true)).toBe("image/png");
    expect(outputType(false)).toBe("image/jpeg");
    expect(hasAlpha(new Uint8ClampedArray([1, 2, 3, 255, 4, 5, 6, 255]))).toBe(false);
    expect(hasAlpha(new Uint8ClampedArray([1, 2, 3, 255, 4, 5, 6, 254]))).toBe(true);
  });

  it("reads an SVG's size from its width and height, or from its viewBox when they are missing", () => {
    // A logo file with only a viewBox, as icon sets ship them.
    expect(svgBox({ viewBox: "0 0 24 24" })).toEqual({ ratio: 1, viewBox: "0 0 24 24" });
    expect(svgBox({ width: null, height: null, viewBox: "0,0,400,120" })).toEqual({ ratio: 400 / 120, viewBox: "0 0 400 120" });
    expect(svgBox({ width: "200px", height: "50", viewBox: null })).toEqual({ ratio: 4, viewBox: "0 0 200 50" });
    expect(svgBox({ width: "3in", height: "1in" })?.ratio).toBe(3);
    // Mixed or relative units fall back to the viewBox.
    expect(svgBox({ width: "100%", height: "100%", viewBox: "0 0 300 100" })?.ratio).toBe(3);
    expect(svgBox({ width: "2em", height: "40px", viewBox: "0 0 10 20" })?.ratio).toBe(0.5);
  });

  it("refuses an SVG that tells no size", () => {
    expect(svgBox({})).toBeNull();
    expect(svgBox({ width: "100%", height: "100%" })).toBeNull();
    expect(svgBox({ viewBox: "0 0 0 10" })).toBeNull();
    expect(svgBox({ viewBox: "nonsense" })).toBeNull();
    expect(svgBox({ width: "-5", height: "10" })).toBeNull();
  });

  it("keeps a small copy for the palette", () => {
    const width = 300;
    const height = 150;
    const data = new Uint8ClampedArray(width * height * 4);
    for (let index = 0; index < width * height; index += 1) data.set(index % width < 150 ? [255, 0, 0, 255] : [0, 0, 255, 128], index * 4);
    const sample = samplePixels({ data, width, height });

    expect(sample.width).toBe(64);
    expect(sample.height).toBe(32);
    expect(Array.from(sample.data.slice(0, 4))).toEqual([255, 0, 0, 255]);
    expect(Array.from(sample.data.slice((63) * 4, 64 * 4))).toEqual([0, 0, 255, 128]);
  });
});
