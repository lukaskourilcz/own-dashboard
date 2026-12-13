import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { faceCharacters, handFacePath, handMetricsSource } from "../../scripts/text-carousel-hand-metrics";
import { allFaces, HAND_FONTS, handFace } from "@/lib/text-carousels/fonts";
import { figtreeMeasureFor, metricsMeasureFor } from "@/lib/text-carousels/metrics";

/**
 * The hand faces of the notes on instant photos: unmodified copies of the google/fonts files with their licences,
 * every character a note needs, and metrics generated from the files themselves.
 */

const FONTS = join(process.cwd(), "public/design-studio/fonts/text-carousels");
const sha256 = (path: string) => createHash("sha256").update(readFileSync(path)).digest("hex");
const text = (...codes: number[]) => String.fromCodePoint(...codes);

const FACES = [
  { family: "caveat", sha256: "0bdb6b660482d31531b3945849fba5916b3ef8695da7024a9e6b9ee3c4157988", size: 403_648, copyright: "Copyright 2014 The Caveat Project Authors" },
  { family: "caveat-brush", sha256: "e565bd7bffd895ca64f8d1cb77c816b9b38d9c010246386a07c9648592f6f282", size: 295_568, copyright: "Copyright 2015 Google Inc. All Rights Reserved." },
] as const;

/** Czech letters with a mark, small; their capitals are worked out from them. */
const CZECH = text(0xe1, 0x10d, 0x10f, 0xe9, 0x11b, 0xed, 0x148, 0xf3, 0x159, 0x161, 0x165, 0xfa, 0x16f, 0xfd, 0x17e);
/** Every character a note must be drawn with in both faces. */
const REQUIRED = [
  "abcdefghijklmnopqrstuvwxyz",
  "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
  "0123456789",
  CZECH,
  CZECH.toLocaleUpperCase("cs"),
  // Czech and English quotes, the dash, the ellipsis, the bullet and the no-break space.
  text(0x201e, 0x201c, 0x201a, 0x2018, 0x2019, 0x201d, 0x2013, 0x2026, 0x2022, 0xa0),
  ".,;:!?'\"()-/&@#%+=*",
].join("");

describe("the hand faces", () => {
  it("are byte copies of the google/fonts files", () => {
    for (const face of FACES) {
      const path = join(FONTS, `${face.family}-400.ttf`);
      expect(path).toBe(handFacePath(face.family, 400));
      expect(readFileSync(path).length).toBe(face.size);
      expect(sha256(path), face.family).toBe(face.sha256);
    }
  });

  it("come with their SIL Open Font Licence, which reserves no font name", () => {
    for (const face of FACES) {
      const path = join(FONTS, `${face.family}-OFL.txt`);
      expect(existsSync(path), path).toBe(true);
      const licence = readFileSync(path, "utf8");
      const first = licence.split(/\r?\n/)[0];
      expect(first.startsWith(face.copyright), face.family).toBe(true);
      expect(first).not.toMatch(/Reserved Font Name/i);
      expect(licence).toContain("SIL Open Font License, Version 1.1");
    }
  });

  it("carry every character a note needs", () => {
    expect(REQUIRED.length).toBeGreaterThan(110);
    for (const face of FACES) {
      const characters = faceCharacters(handFacePath(face.family, 400));
      const missing = [...REQUIRED].filter((character) => !characters.has(character.codePointAt(0)!));
      expect(missing, face.family).toEqual([]);
    }
  });

  it("have metrics generated from the files, committed as generated", () => {
    const committed = readFileSync(join(process.cwd(), "src/lib/text-carousels/hand-metrics.generated.ts"));
    expect(Buffer.from(handMetricsSource(), "utf8").equals(committed)).toBe(true);
    // Only printable ASCII in the file: every other character is an escape.
    expect([...committed].every((byte) => byte === 0x0a || (byte >= 0x20 && byte <= 0x7e))).toBe(true);
  });

  it("measure as their own faces", () => {
    const word = "Nástupiště";
    const caveat = metricsMeasureFor({ family: "caveat", weight: 400, size: 40 })(word);
    const brush = metricsMeasureFor({ family: "caveat-brush", weight: 400, size: 40 })(word);
    const figtree = figtreeMeasureFor({ weight: 600, size: 40 })(word);
    expect(caveat).toBeGreaterThan(0);
    expect(brush).toBeGreaterThan(0);
    expect(caveat).not.toBeCloseTo(figtree, 0);
    expect(brush).not.toBeCloseTo(caveat, 0);
  });

  it("stay out of the font pickers and the face list of the carousel engine", () => {
    const urls = allFaces().map((face) => face.url);
    for (const family of HAND_FONTS) {
      expect(handFace(family)).toEqual({ family, weight: 400, url: `/design-studio/fonts/text-carousels/${family}-400.ttf` });
      expect(urls).not.toContain(handFace(family).url);
    }
    expect(allFaces().some((face) => (HAND_FONTS as ReadonlyArray<string>).includes(face.family))).toBe(false);
  });
});
