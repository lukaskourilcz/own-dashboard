import { describe, expect, it } from "vitest";
import { detectBackdrop, ONE_PIECE, removeBackdrop } from "@/lib/text-carousels/backdrop";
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
 * to the right of the strip and below the book. `bleed` tints the paper within 6 px left of and below the book
 * towards its brown, as light the cover throws back does. `tint` makes the paper warmer from left to right.
 */
const BOOK = { left: 100, right: 315, top: 60, bottom: 359 };
const BROWN: Rgba = [120, 80, 50, 255];
function productPhoto({ strip = [238, 234, 226, 255] as Rgba, bleed = false, tint = [0, 0, 0] } = {}) {
  return picture(420, 440, (x, y) => {
    if (y >= BOOK.top && y <= BOOK.bottom) {
      if (x >= 100 && x <= 299) {
        if (x >= 140 && x <= 260 && y >= 100 && y <= 180) return [244, 238, 222, 255];
        return BROWN;
      }
      if (x >= 300 && x <= 315) return strip;
    }
    // The shadow: darkest right next to the book, fading out over 40 px.
    const away = Math.max(x > BOOK.right ? x - BOOK.right : y > BOOK.bottom && x >= BOOK.left ? 0 : 99, y > BOOK.bottom ? y - BOOK.bottom : y >= BOOK.top ? 0 : 99);
    const dark = away < 40 && x >= BOOK.left + 10 && y >= BOOK.top + 10 ? 45 * (1 - away / 40) : 0;
    const paper = 250 + noise(x, y) - dark;
    const color = [0, 1, 2].map((channel) => paper - (tint[channel] * x) / 419);
    const near = Math.max(x < BOOK.left && y >= BOOK.top && y <= BOOK.bottom + 6 ? BOOK.left - 1 - x : 99, y > BOOK.bottom && x >= BOOK.left - 6 && x <= 299 ? y - BOOK.bottom - 1 : 99);
    const mix = bleed && near < 6 ? 0.12 * (1 - near / 6) : 0;
    return [...color.map((value, channel) => value - mix * (value - BROWN[channel])), 255] as Rgba;
  });
}

/** A photo a little out of focus: every channel blurred with a Gaussian of 0.7 px. */
function soften(image: Pixels & { data: Uint8ClampedArray }) {
  const weights = [-2, -1, 0, 1, 2].map((offset) => Math.exp(-(offset * offset) / (2 * 0.7 * 0.7)));
  const pass = (source: Uint8ClampedArray, dx: number, dy: number) => {
    const out = new Uint8ClampedArray(source.length);
    for (let y = 0; y < image.height; y += 1) {
      for (let x = 0; x < image.width; x += 1) {
        for (let channel = 0; channel < 4; channel += 1) {
          let sum = 0;
          let total = 0;
          weights.forEach((weight, at) => {
            const nx = Math.min(image.width - 1, Math.max(0, x + (at - 2) * dx));
            const ny = Math.min(image.height - 1, Math.max(0, y + (at - 2) * dy));
            sum += weight * source[(ny * image.width + nx) * 4 + channel];
            total += weight;
          });
          out[(y * image.width + x) * 4 + channel] = Math.round(sum / total);
        }
      }
    }
    return out;
  };
  return { ...image, data: pass(pass(image.data, 1, 0), 0, 1) };
}

/** Every pixel of a cut with its place in the picture it was cut from. */
function cutPixels(cut: NonNullable<ReturnType<typeof removeBackdrop>>) {
  const all: Array<{ x: number; y: number; rgba: number[] }> = [];
  for (let y = 0; y < cut.height; y += 1) {
    for (let x = 0; x < cut.width; x += 1) all.push({ x: x + cut.crop.x, y: y + cut.crop.y, rgba: Array.from(cut.data.slice((y * cut.width + x) * 4, (y * cut.width + x) * 4 + 4)) });
  }
  return all;
}

/** The mean opacity of the page strip's inside, from 0 to 255. */
function stripAlpha(cut: NonNullable<ReturnType<typeof removeBackdrop>>) {
  const inside = cutPixels(cut).filter(({ x, y }) => x >= 302 && x <= 313 && y >= 80 && y <= 340);
  return inside.reduce((sum, { rgba }) => sum + rgba[3], 0) / inside.length;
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

  it("finds the book in one piece", () => {
    expect(cut.whole).toBeGreaterThanOrEqual(ONE_PIECE);
  });

  it("tells flat artwork on a white ground from a photographed book", () => {
    // A cover file, not a photo: two dark title bars and a red circle on a flat white ground.
    const flat = picture(300, 450, (x, y) => {
      if ((y >= 60 && y < 100 && x >= 40 && x < 260) || (y >= 350 && y < 380 && x >= 70 && x < 230)) return [30, 30, 40, 255];
      if ((x - 150) ** 2 + (y - 225) ** 2 < 75 ** 2) return [200, 40, 40, 255];
      return [250, 250, 250, 255];
    });
    const shapes = removeBackdrop(flat, detectBackdrop(flat)!)!;

    expect(shapes).not.toBeNull();
    expect(shapes.whole).toBeLessThan(0.7);
  });

  it("gives up on a picture that is all paper, so it stays as it is", () => {
    const paper = picture(100, 100, (x, y) => [250 + noise(x, y), 250 + noise(x, y), 250 + noise(x, y), 255]);

    expect(removeBackdrop(paper, detectBackdrop(paper)!)).toBeNull();
  });
});

describe("removeBackdrop on photos that are not tidy", () => {
  const cutOf = (image: Pixels) => removeBackdrop(image, detectBackdrop(image)!)!;

  it("keeps a page strip that is almost as white as the paper", () => {
    const cut = cutOf(productPhoto({ strip: [244, 242, 236, 255] }));

    expect(pixel(cut, 307 - cut.crop.x, 200 - cut.crop.y)).toEqual([244, 242, 236, 255]);
    expect(stripAlpha(cut)).toBeGreaterThan(250);
  });

  it("keeps the page strip of a photo a little out of focus", () => {
    for (const strip of [[238, 234, 226, 255], [244, 242, 236, 255]] as Rgba[]) {
      const cut = cutOf(soften(productPhoto({ strip })));

      expect(stripAlpha(cut)).toBeGreaterThan(250);
      expect(pixel(cut, BOOK.left - 4 - cut.crop.x, 200 - cut.crop.y)[3]).toBe(0);
    }
  });

  it("leaves no light rim where the book tints the paper beside it", () => {
    const cut = cutOf(productPhoto({ bleed: true }));
    // Left of the book and below its brown part nothing opaque is left, and nothing lighter than the brown.
    const beside = cutPixels(cut).filter(({ x, y }) => (x < BOOK.left && y >= BOOK.top && y <= BOOK.bottom) || (y > BOOK.bottom && x >= BOOK.left && x < 300));

    expect(beside.length).toBeGreaterThan(0);
    for (const { rgba } of beside) {
      if (rgba[3] === 0) continue;
      expect(rgba[3]).toBeLessThan(128);
      expect(Math.max(rgba[0], rgba[1], rgba[2])).toBeLessThan(200);
    }
  });

  it("takes away paper that is lit warmer on one side", () => {
    const cut = cutOf(productPhoto({ tint: [0, 10, 24] }));

    // The page strip is as warm as the paper there, so it may go with it; the paper on both sides must go.
    expect(cut.crop).toMatchObject({ x: 94, y: 54, height: 312 });
    expect(cut.crop.width).toBeLessThanOrEqual(229);
    for (const { x, y, rgba } of cutPixels(cut)) {
      if (x < BOOK.left - 2 || y < BOOK.top - 2) expect(rgba[3]).toBe(0);
    }
  });

  it("takes a noisy black backdrop away completely and crops to the book", () => {
    // A red book on black cloth. The cloth's noise reaches from 6 to 22, as a JPEG leaves it: on so dark a
    // backdrop a pixel of 6 is more than half as dark again as the cloth.
    const grain = (x: number, y: number) => (((Math.imul(x, 73856093) ^ Math.imul(y, 19349663)) >>> 0) % 9) - 4 + Math.round(4 * Math.sin(x / 5) * Math.cos(y / 7));
    const photo = picture(420, 440, (x, y) => {
      if (x >= 100 && x <= 299 && y >= 60 && y <= 359) return x >= 140 && x <= 260 && y >= 100 && y <= 180 ? [244, 238, 222, 255] : [150, 40, 40, 255];
      const cloth = 14 + grain(x, y);
      return [cloth, cloth, cloth, 255];
    });
    const cut = cutOf(photo);

    expect(detectBackdrop(photo)!.color).toEqual([14, 14, 14]);
    // The book is 200 × 300 px, so the margin is 6 px; its outermost pixels may go to the edge.
    expect(Math.abs(cut.crop.x - 94)).toBeLessThanOrEqual(2);
    expect(Math.abs(cut.crop.y - 54)).toBeLessThanOrEqual(2);
    expect(Math.abs(cut.crop.width - 212)).toBeLessThanOrEqual(4);
    expect(Math.abs(cut.crop.height - 312)).toBeLessThanOrEqual(4);
    expect(pixel(cut, 200 - cut.crop.x, 300 - cut.crop.y)).toEqual([150, 40, 40, 255]);
    for (const { x, y, rgba } of cutPixels(cut)) {
      if (x < 98 || x > 301 || y < 58 || y > 361) expect(rgba[3]).toBe(0);
    }
  });
});
