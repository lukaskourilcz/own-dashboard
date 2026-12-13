import { describe, expect, it } from "vitest";
import { detectBackdrop, removeBackdrop } from "@/lib/text-carousels/backdrop";
import type { Pixels } from "@/lib/text-carousels/palette";

type Rgba = [number, number, number, number];

function picture(width: number, height: number, paint: (x: number, y: number) => Rgba): Pixels & { data: Uint8ClampedArray } {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) data.set(paint(x, y), (y * width + x) * 4);
  }
  return { data, width, height };
}

/** The same small noise for the same place, as a JPEG leaves on plain paper. */
const noise = (x: number, y: number) => ((x * 7 + y * 13) % 5) - 2;

/**
 * A product photo drawn by code: a brown book from x 100 to 299 and y 60 to 359 with a cream label inside it and
 * a near-white page strip along its right side (x 300 to 315), on white paper with a soft grey shadow that falls
 * to the right of the strip and below the book.
 */
const BOOK = { left: 100, right: 315, top: 60, bottom: 359 };
function productPhoto() {
  return picture(420, 440, (x, y) => {
    if (y >= BOOK.top && y <= BOOK.bottom) {
      if (x >= 100 && x <= 299) {
        if (x >= 140 && x <= 260 && y >= 100 && y <= 180) return [244, 238, 222, 255];
        return [120, 80, 50, 255];
      }
      if (x >= 300 && x <= 315) return [238, 234, 226, 255];
    }
    // The shadow: darkest right next to the book, fading out over 40 px.
    const away = Math.max(x > BOOK.right ? x - BOOK.right : y > BOOK.bottom && x >= BOOK.left ? 0 : 99, y > BOOK.bottom ? y - BOOK.bottom : y >= BOOK.top ? 0 : 99);
    const dark = away < 40 && x >= BOOK.left + 10 && y >= BOOK.top + 10 ? 45 * (1 - away / 40) : 0;
    const paper = 250 + noise(x, y) - dark;
    return [paper, paper, paper, 255];
  });
}

const pixel = (image: Pixels, x: number, y: number) => Array.from(image.data).slice((y * image.width + x) * 4, (y * image.width + x) * 4 + 4);

describe("detectBackdrop", () => {
  it("finds the plain paper a product photo stands on", () => {
    const backdrop = detectBackdrop(productPhoto());

    expect(backdrop).not.toBeNull();
    expect(backdrop!.share).toBeGreaterThanOrEqual(0.9);
    for (const channel of backdrop!.color) expect(Math.abs(channel - 250)).toBeLessThanOrEqual(2);
  });

  it("leaves a full-bleed cover alone", () => {
    const cover = picture(200, 200, (x, y) => [(x * 3) % 256, (y * 5) % 256, (x + y) % 256, 255]);

    expect(detectBackdrop(cover)).toBeNull();
  });

  it("leaves a cover with a coloured border alone, as that is its design", () => {
    const flat = picture(200, 300, (x, y) => (x > 40 && x < 160 && y > 60 && y < 240 ? [250, 250, 250, 255] : [20, 40, 140, 255]));

    expect(detectBackdrop(flat)).toBeNull();
  });

  it("leaves a picture that is already cut out alone", () => {
    const cut = picture(100, 100, (x, y) => (x > 20 && x < 80 && y > 20 && y < 80 ? [120, 80, 50, 255] : [255, 255, 255, 0]));

    expect(detectBackdrop(cut)).toBeNull();
  });
});

describe("removeBackdrop", () => {
  const photo = productPhoto();
  const cut = removeBackdrop(photo, detectBackdrop(photo)!)!;
  const at = (x: number, y: number) => pixel(cut, x - cut.crop.x, y - cut.crop.y);

  it("crops to the book and its page strip plus a margin", () => {
    // The book is 216 × 300 px, so the margin is 2 % of 300.
    const margin = 6;
    expect(cut.crop).toMatchObject({ x: BOOK.left - margin, y: BOOK.top - margin, height: BOOK.bottom - BOOK.top + 1 + 2 * margin });
    // The strip's outermost column is unmixed like every edge, and as it is near white little of it is left.
    expect(Math.abs(cut.crop.width - (BOOK.right - BOOK.left + 1 + 2 * margin))).toBeLessThanOrEqual(1);
    expect(cut.width).toBe(cut.crop.width);
    expect(cut.height).toBe(cut.crop.height);
    expect(cut.data).toHaveLength(cut.width * cut.height * 4);
  });

  it("makes the paper fully see-through", () => {
    // Above the book's top left corner and left of the book, where no shadow falls.
    expect(at(BOOK.left - 3, BOOK.top - 3)[3]).toBe(0);
    expect(at(BOOK.left - 4, 200)[3]).toBe(0);
    expect(at(200, BOOK.top - 2)[3]).toBe(0);
  });

  it("keeps the near-white page strip and the cream label opaque, in their own colours", () => {
    expect(at(307, 200)).toEqual([238, 234, 226, 255]);
    expect(at(200, 140)).toEqual([244, 238, 222, 255]);
    expect(at(200, 300)).toEqual([120, 80, 50, 255]);
  });

  it("turns the grey shadow into a dark, partly see-through one", () => {
    for (const [x, y] of [[BOOK.right + 2, 200], [200, BOOK.bottom + 2]]) {
      const [red, green, blue, alpha] = at(x, y);
      expect(alpha).toBeGreaterThan(10);
      expect(alpha).toBeLessThan(128);
      expect(Math.max(red, green, blue)).toBeLessThan(60);
    }
  });

  it("leaves no light rim around the brown book", () => {
    // Every partly see-through pixel beside the brown part is darker than the paper was. The page strip's own
    // outer pixels are near white because the strip is, so they are left out here.
    let edges = 0;
    for (let index = 0; index < cut.data.length; index += 4) {
      const alpha = cut.data[index + 3];
      const x = (index / 4) % cut.width + cut.crop.x;
      if (alpha === 0 || alpha === 255 || x >= 300) continue;
      edges += 1;
      expect(Math.max(cut.data[index], cut.data[index + 1], cut.data[index + 2])).toBeLessThan(200);
    }
    expect(edges).toBeGreaterThan(0);
  });

  it("gives up on a picture that is all paper, so it stays as it is", () => {
    const paper = picture(100, 100, (x, y) => [250 + noise(x, y), 250 + noise(x, y), 250 + noise(x, y), 255]);

    expect(removeBackdrop(paper, detectBackdrop(paper)!)).toBeNull();
  });
});
