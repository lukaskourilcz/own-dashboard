import { afterEach, describe, expect, it, vi } from "vitest";
import { NOT_IMAGE, prepareLogo } from "@/components/text-carousels/picture-upload";
import { detectFlatBackdrop, knockOutBackdrop, markInk, MARK_BACKDROP_SHARE, trimClear, type MarkCutout, type Pixels } from "@/lib/text-carousels/logo-mark";

/**
 * Taking a logo's flat background away. Every picture is drawn here from shapes: a ring like an O, bars and blocks
 * in flat colours with soft edges, so the test knows which pixel is mark and which is background.
 */

type Rgb = [number, number, number];
type Mark = { color: Rgb; inside: (x: number, y: number) => boolean };

const WHITE: Rgb = [255, 255, 255];
const DARK: Rgb = [32, 32, 32];
const ring = (cx: number, cy: number, inner: number, outer: number) => (x: number, y: number) => {
  const r = Math.hypot(x - cx, y - cy);
  return r >= inner && r <= outer;
};
const box = (x0: number, y0: number, x1: number, y1: number) => (x: number, y: number) => x >= x0 && x < x1 && y >= y0 && y < y1;

/** A small seeded source of noise, the same every run. */
function noise(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
}

/**
 * A flat ground with the marks drawn over it, each pixel covered in proportion to its 4 × 4 samples inside the
 * shape, as a drawn logo's soft edge is. `grain` adds up to ± that much to each channel of the ground.
 */
function picture(width: number, height: number, ground: Rgb, marks: Mark[], grain = 0): Pixels & { data: Uint8ClampedArray } {
  const data = new Uint8ClampedArray(width * height * 4);
  const random = noise(7);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let color: number[] = ground.map((value) => value + (grain ? Math.round((random() * 2 - 1) * grain) : 0));
      for (const mark of marks) {
        let inside = 0;
        for (let sy = 0; sy < 4; sy += 1) for (let sx = 0; sx < 4; sx += 1) if (mark.inside(x + (sx + 0.5) / 4, y + (sy + 0.5) / 4)) inside += 1;
        const cover = inside / 16;
        color = color.map((value, channel) => value * (1 - cover) + mark.color[channel] * cover);
      }
      data.set([...color, 255], (y * width + x) * 4);
    }
  }
  return { data, width, height };
}

/** The cut-out pixel at a place in the original file, as [r, g, b, a]; clear outside the crop. */
function at(cut: MarkCutout, x: number, y: number): number[] {
  const cx = x - cut.crop.x;
  const cy = y - cut.crop.y;
  if (cx < 0 || cy < 0 || cx >= cut.width || cy >= cut.height) return [0, 0, 0, 0];
  return [...cut.data.slice((cy * cut.width + cx) * 4, (cy * cut.width + cx) * 4 + 4)];
}

describe("finding a logo's flat background", () => {
  const cases: Array<[string, Rgb, Mark[]]> = [
    ["white on dark grey", DARK, [{ color: WHITE, inside: ring(50, 30, 12, 20) }]],
    ["black on white", WHITE, [{ color: [0, 0, 0], inside: box(20, 15, 80, 45) }]],
    ["orange on navy", [20, 30, 80], [{ color: [240, 138, 36], inside: ring(50, 30, 10, 22) }]],
    ["two colours on teal", [20, 128, 128], [{ color: [240, 138, 36], inside: ring(35, 30, 0, 18) }, { color: [27, 42, 92], inside: box(58, 18, 90, 42) }]],
  ];

  for (const [name, ground, marks] of cases) {
    it(`finds it for ${name}, in any colour`, () => {
      const found = detectFlatBackdrop(picture(100, 60, ground, marks));
      expect(found?.color).toEqual(ground);
      expect(found!.share).toBeGreaterThanOrEqual(0.95);
    });
  }

  it("finds it when the mark touches all four edges", () => {
    const cross = [{ color: WHITE, inside: box(35, 0, 65, 80) }, { color: WHITE, inside: box(0, 25, 100, 55) }];
    const pixels = picture(100, 80, DARK, cross);
    const found = detectFlatBackdrop(pixels);
    expect(found?.color).toEqual(DARK);
    expect(found!.share).toBeGreaterThanOrEqual(MARK_BACKDROP_SHARE);
    expect(found!.share).toBeLessThan(0.9);
    // The mark's own pixels on the file's edge stay.
    const cut = knockOutBackdrop(pixels, found!)!;
    expect([at(cut, 50, 0), at(cut, 0, 40), at(cut, 99, 40), at(cut, 50, 79)].map((pixel) => pixel[3])).toEqual([255, 255, 255, 255]);
  });

  it("finds none when the border is see-through or not flat", () => {
    const clearEdge = picture(40, 30, DARK, [{ color: WHITE, inside: box(10, 10, 30, 20) }]);
    for (let x = 0; x < 40; x += 1) clearEdge.data[x * 4 + 3] = 200;
    expect(detectFlatBackdrop(clearEdge)).toBeNull();
    const stripes = picture(40, 30, DARK, [{ color: WHITE, inside: (x) => Math.floor(x / 4) % 2 === 0 }]);
    expect(detectFlatBackdrop(stripes)).toBeNull();
    expect(detectFlatBackdrop(picture(6, 6, DARK, []))).toBeNull();
  });
});

describe("knocking the background out", () => {
  it("clears the inside of an O, which a flood from the border never reaches", () => {
    const pixels = picture(60, 60, DARK, [{ color: WHITE, inside: ring(30, 30, 12, 20) }]);
    const cut = knockOutBackdrop(pixels, detectFlatBackdrop(pixels)!)!;
    for (let y = 0; y < 60; y += 1) {
      for (let x = 0; x < 60; x += 1) if (Math.hypot(x + 0.5 - 30, y + 0.5 - 30) < 11) expect(at(cut, x, y)[3]).toBe(0);
    }
    expect(at(cut, 30, 14)[3]).toBe(255);
  });

  it("keeps a deliberate cut in a ring clear and both ends of the ring whole", () => {
    // The ring has a gap from -15 to 15 degrees on its right side.
    const open = (x: number, y: number) => ring(30, 30, 12, 20)(x, y) && Math.abs((Math.atan2(y - 30, x - 30) * 180) / Math.PI) > 15;
    const pixels = picture(60, 60, DARK, [{ color: WHITE, inside: open }]);
    const cut = knockOutBackdrop(pixels, detectFlatBackdrop(pixels)!)!;
    expect(at(cut, 46, 30)[3]).toBe(0);
    const end = (degrees: number) => at(cut, Math.floor(30 + 16 * Math.cos((degrees * Math.PI) / 180)), Math.floor(30 + 16 * Math.sin((degrees * Math.PI) / 180)))[3];
    expect([end(-35), end(35)]).toEqual([255, 255]);
  });

  it("leaves a white mark on black with soft edges and no dark rim", () => {
    const pixels = picture(60, 60, DARK, [{ color: WHITE, inside: ring(30, 30, 12, 20) }]);
    const cut = knockOutBackdrop(pixels, detectFlatBackdrop(pixels)!)!;
    let soft = 0;
    for (let index = 0; index < cut.width * cut.height; index += 1) {
      const [r, g, b, a] = cut.data.slice(index * 4, index * 4 + 4);
      if (a === 0) continue;
      // Every pixel that shows has the mark's colour; only its opacity tells how much of the mark it holds.
      expect(Math.min(r, g, b)).toBeGreaterThanOrEqual(250);
      if (a < 255) soft += 1;
    }
    expect(soft).toBeGreaterThan(40);
  });

  it("gives a pixel that is half mark and half background half its opacity, in the mark's colour", () => {
    // The block ends half way through column 30.
    const pixels = picture(60, 50, DARK, [{ color: WHITE, inside: box(10, 10, 30.5, 40) }]);
    const cut = knockOutBackdrop(pixels, detectFlatBackdrop(pixels)!)!;
    const [r, g, b, a] = at(cut, 30, 25);
    expect([r, g, b]).toEqual([255, 255, 255]);
    expect(Math.abs(a - 128)).toBeLessThanOrEqual(3);
    expect(at(cut, 31, 25)[3]).toBe(0);
  });

  it("gives hairlines the mark's colour at the share they hold, so a logo of thin white lines stays white", () => {
    // Lines 1, 1.5, 2 and 3 px wide, a little sloped, so each one falls between two pixel rows somewhere. None of
    // them has a pixel deep in the mark.
    const line = (y0: number, width: number) => (x: number, y: number) => x >= 10 && x < 230 && Math.abs(y - (y0 + x * 0.014)) <= width / 2;
    const marks = [1, 1.5, 2, 3].map((width, row) => ({ color: WHITE, inside: line(15 + row * 20, width) }));
    const pixels = picture(240, 100, DARK, marks);
    const cut = knockOutBackdrop(pixels, detectFlatBackdrop(pixels)!)!;
    let worst = 0;
    for (let y = 0; y < 100; y += 1) {
      for (let x = 0; x < 240; x += 1) {
        const [r, g, b, a] = at(cut, x, y);
        if (a > 0) expect(Math.min(r, g, b)).toBeGreaterThanOrEqual(250);
        let inside = 0;
        for (let sy = 0; sy < 4; sy += 1) for (let sx = 0; sx < 4; sx += 1) if (marks.some((mark) => mark.inside(x + (sx + 0.5) / 4, y + (sy + 0.5) / 4))) inside += 1;
        worst = Math.max(worst, Math.abs(a - (inside / 16) * 255));
      }
    }
    // A pixel under a tenth covered is close enough to the background to be cleared, so up to 24 levels off.
    expect(worst).toBeLessThanOrEqual(24);
    expect(markInk(cut)).toEqual({ mono: true, ink: "#ffffff" });
  });

  it("keeps a hairline of a second colour in its own colour, beside a thick mark in the first", () => {
    const navy: Rgb = [27, 42, 92];
    const orange: Rgb = [240, 138, 36];
    const hairline = (x: number, y: number) => x >= 10 && x < 230 && Math.abs(y - (15 + x * 0.014)) <= 0.5;
    const pixels = picture(240, 100, WHITE, [{ color: navy, inside: box(20, 40, 220, 90) }, { color: orange, inside: hairline }]);
    const cut = knockOutBackdrop(pixels, detectFlatBackdrop(pixels)!)!;
    let shown = 0;
    for (let y = 10; y < 22; y += 1) {
      for (let x = 0; x < 240; x += 1) {
        const [r, g, b, a] = at(cut, x, y);
        if (a === 0) continue;
        shown += 1;
        expect(Math.hypot(r - orange[0], g - orange[1], b - orange[2])).toBeLessThan(Math.hypot(r - navy[0], g - navy[1], b - navy[2]));
      }
    }
    expect(shown).toBeGreaterThan(220);
  });

  it("clears noise in the background and small specks of dust away from the mark", () => {
    const pixels = picture(100, 60, DARK, [{ color: WHITE, inside: box(20, 15, 60, 45) }], 10);
    // Two specks of 2 × 2 px, far from the mark.
    for (const [x, y] of [[80, 10], [85, 50]]) for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) pixels.data.set([128, 128, 128, 255], ((y + dy) * 100 + x + dx) * 4);
    const cut = knockOutBackdrop(pixels, detectFlatBackdrop(pixels)!)!;
    for (let y = 0; y < 60; y += 1) {
      for (let x = 0; x < 100; x += 1) if (at(cut, x, y)[3] > 0) expect(x >= 19 && x <= 60 && y >= 14 && y <= 45).toBe(true);
    }
    expect(cut.crop).toEqual({ x: 19, y: 14, width: 42, height: 32 });
  });

  it("gives up when nearly the whole file, or nearly none of it, is background", () => {
    const blank = picture(40, 30, DARK, []);
    expect(knockOutBackdrop(blank, { color: DARK, share: 1 })).toBeNull();
    // A 1 px frame of background around a 100 × 100 file is under 4 % of it.
    const full = picture(100, 100, DARK, [{ color: WHITE, inside: box(1, 1, 99, 99) }]);
    expect(knockOutBackdrop(full, { color: DARK, share: 1 })).toBeNull();
  });
});

describe("trimClear", () => {
  it("crops a see-through file to what shows, plus 1 px", () => {
    const data = new Uint8ClampedArray(100 * 60 * 4);
    for (let y = 20; y < 30; y += 1) for (let x = 30; x < 50; x += 1) data.set([255, 255, 255, 255], (y * 100 + x) * 4);
    const cut = trimClear({ data, width: 100, height: 60 })!;
    expect(cut.crop).toEqual({ x: 29, y: 19, width: 22, height: 12 });
    expect([cut.width, cut.height]).toEqual([22, 12]);
    expect(at(cut, 30, 20)).toEqual([255, 255, 255, 255]);
    expect(at(cut, 29, 19)[3]).toBe(0);
    expect(trimClear({ data: new Uint8ClampedArray(100 * 60 * 4), width: 100, height: 60 })).toBeNull();
  });
});

describe("markInk", () => {
  it("calls a mark in one colour mono and names its colour", () => {
    const pixels = picture(60, 60, DARK, [{ color: WHITE, inside: ring(30, 30, 12, 20) }]);
    const cut = knockOutBackdrop(pixels, detectFlatBackdrop(pixels)!)!;
    expect(markInk(cut)).toEqual({ mono: true, ink: "#ffffff" });
  });

  it("calls a mark in two colours, half each, not mono", () => {
    const data = new Uint8ClampedArray(40 * 20 * 4);
    for (let index = 0; index < 40 * 20; index += 1) data.set(index % 40 < 20 ? [240, 138, 36, 255] : [27, 42, 92, 255], index * 4);
    expect(markInk({ data, width: 40, height: 20 }).mono).toBe(false);
    expect(markInk({ data: new Uint8ClampedArray(16), width: 2, height: 2 })).toEqual({ mono: false, ink: "#000000" });
  });

  /**
   * A 200 × 200 plate in one colour with see-through rounded corners. `marks` of its solid pixels, as a share, are
   * then set to `second`, in bars 4 px wide and 40 px tall, as letters on a badge are.
   */
  function plate(color: Rgb, marks: number, second: Rgb): Pixels {
    const size = 200;
    const corner = 24;
    const data = new Uint8ClampedArray(size * size * 4);
    let solid = 0;
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const cx = Math.min(Math.max(x + 0.5, corner), size - corner);
        const cy = Math.min(Math.max(y + 0.5, corner), size - corner);
        if (Math.hypot(x + 0.5 - cx, y + 0.5 - cy) > corner) continue;
        data.set([...color, 255], (y * size + x) * 4);
        solid += 1;
      }
    }
    let left = Math.round(marks * solid);
    for (let x = 20; left > 0; x += 8) {
      for (let dx = 0; dx < 4 && left > 0; dx += 1) {
        for (let y = 80; y < 120 && left > 0; y += 1) {
          data.set([...second, 255], (y * size + x + dx) * 4);
          left -= 1;
        }
      }
    }
    return { data, width: size, height: size };
  }

  it("calls a plate with a little text in a second colour not mono, so it keeps its own colours", () => {
    // Measured on a 512 px plate drawn with real letters: 70 px text is 2.4 % of it, 40 px text 0.8 %.
    for (const marks of [0.008, 0.024, 0.05]) {
      expect(markInk(plate([29, 78, 216], marks, WHITE))).toEqual({ mono: false, ink: "#1d4ed8" });
      expect(markInk(plate([20, 33, 61], marks, [252, 163, 17])).mono).toBe(false);
    }
  });

  it("keeps a noisy mark mono when only a few pixels stray, as JPEG leaves them at the edges", () => {
    // A white mark cut from a JPEG: every channel off by up to 16, and 0.2 % of the pixels grey, which is more than
    // the 0.15 % measured on a real JPEG at quality 70.
    const data = new Uint8ClampedArray(100 * 50 * 4);
    const random = noise(3);
    for (let index = 0; index < 100 * 50; index += 1) data.set([0, 1, 2].map(() => 255 - Math.round(random() * 16)).concat(255), index * 4);
    for (let index = 0; index < 10; index += 1) data.set([128, 128, 128, 255], (index * 487 + 13) * 4);
    expect(markInk({ data, width: 100, height: 50 }).mono).toBe(true);
  });
});

describe("prepareLogo", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  /**
   * A browser stood in for: a decoded file is a bitmap that carries its pixels, a canvas keeps the last pixels drawn
   * or put on it and reads them back, and a canvas encodes to an empty blob of the type asked for.
   */
  function browser(pixels: Pixels & { data: Uint8ClampedArray }) {
    const blobs: string[] = [];
    vi.stubGlobal("createImageBitmap", async (file: Blob) => {
      if (file.type === "text/plain") throw new Error("not a picture");
      return { width: pixels.width, height: pixels.height, pixels, close: () => undefined };
    });
    vi.stubGlobal("ImageData", class {
      constructor(public data: Uint8ClampedArray, public width: number, public height: number) {}
    });
    vi.stubGlobal("document", {
      createElement: () => {
        let shown: Uint8ClampedArray = new Uint8ClampedArray(0);
        const context = {
          imageSmoothingQuality: "low",
          drawImage: (source: { pixels: Pixels & { data: Uint8ClampedArray } }) => {
            shown = source.pixels.data;
          },
          putImageData: (image: { data: Uint8ClampedArray }) => {
            shown = image.data;
          },
          getImageData: () => ({ data: shown }),
        };
        return {
          width: 0,
          height: 0,
          getContext: () => context,
          toBlob: (done: (blob: Blob) => void, type: string) => {
            blobs.push(type);
            done(new Blob([], { type }));
          },
        };
      },
    });
    return blobs;
  }

  it("cuts a mark out of a flat background and keeps the file as it is too, both as PNG", async () => {
    const blobs = browser(picture(60, 60, DARK, [{ color: WHITE, inside: ring(30, 30, 12, 20) }]));
    const logo = await prepareLogo(new Blob([], { type: "image/jpeg" }));
    expect(logo.status).toBe("removed");
    expect(logo.original).toMatchObject({ width: 60, height: 60, alpha: false, mono: false });
    expect(logo.cut).toMatchObject({ width: 42, height: 42, alpha: true, mono: true });
    expect([logo.original.blob.type, logo.cut?.blob.type]).toEqual(["image/png", "image/png"]);
    expect(blobs).toEqual(["image/png", "image/png"]);
  });

  it("only crops a file that is see-through already", async () => {
    const data = new Uint8ClampedArray(100 * 60 * 4);
    for (let y = 20; y < 30; y += 1) for (let x = 30; x < 50; x += 1) data.set([255, 255, 255, 255], (y * 100 + x) * 4);
    browser({ data, width: 100, height: 60 });
    const logo = await prepareLogo(new Blob([], { type: "image/png" }));
    expect(logo.status).toBe("clear");
    expect(logo.cut).toBeNull();
    expect(logo.original).toMatchObject({ width: 22, height: 12, alpha: true, mono: true });
    expect(logo.original.blob.type).toBe("image/png");
  });

  it("keeps the background of a file that has no flat one", async () => {
    browser(picture(40, 30, DARK, [{ color: WHITE, inside: (x) => Math.floor(x / 4) % 2 === 0 }]));
    const logo = await prepareLogo(new Blob([], { type: "image/png" }));
    expect(logo.status).toBe("kept");
    expect(logo.cut).toBeNull();
    expect(logo.original).toMatchObject({ width: 40, height: 30, alpha: false });
    expect(logo.original.blob.type).toBe("image/png");
  });

  it("fails with NOT_IMAGE for a file that is not a picture", async () => {
    browser(picture(40, 30, DARK, []));
    await expect(prepareLogo(new Blob(["VZOR"], { type: "text/plain" }))).rejects.toThrow(NOT_IMAGE);
  });
});
