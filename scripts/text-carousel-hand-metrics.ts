/**
 * Writes `src/lib/text-carousels/hand-metrics.generated.ts`: the advance widths of the two hand faces the notes on
 * instant photos are written in, Caveat and Caveat Brush, read straight from their font files.
 *
 *   npm run fonts:hand-metrics
 *
 * The faces sit only under `public/design-studio/fonts/text-carousels/` and stay out of `FONT_METRICS`, which the
 * DNESKAi renderer reads. Every character outside printable ASCII is written as a \u escape, so no invisible or
 * look-alike character ends up in the source. The test `text-carousels-hand-fonts.test.ts` checks that this
 * output equals the committed file byte for byte.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const FONTS = join(ROOT, "public/design-studio/fonts/text-carousels");
const TARGET = join(ROOT, "src/lib/text-carousels/hand-metrics.generated.ts");

/** The hand faces, each in its one weight. */
export const HAND_FACES = [
  { family: "caveat", weight: 400 },
  { family: "caveat-brush", weight: 400 },
] as const;

/** The path of a hand face's file. */
export function handFacePath(family: string, weight: number): string {
  return join(FONTS, `${family}-${weight}.ttf`);
}

/** The characters a width is written for: printable ASCII, Latin-1 and Latin Extended-A, and the usual typography. */
const LOOKED_AT: number[] = [
  ...range(0x20, 0x7e),
  ...range(0xa0, 0x17f),
  0x2bc, 0x2013, 0x2014, 0x2018, 0x2019, 0x201a, 0x201c, 0x201d, 0x201e, 0x2022, 0x2026, 0x20ac,
];

function range(from: number, to: number): number[] {
  return Array.from({ length: to - from + 1 }, (_, index) => from + index);
}

type Font = { unitsPerEm: number; cmap: Map<number, number>; advance: (glyph: number) => number; capHeight: number; xHeight: number; names: Map<number, string> };

/** The parts of a TrueType file the metrics need: units per em, the character map, advances, heights and names. */
function parseFont(path: string): Font {
  const bytes = readFileSync(path);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tables = new Map<string, number>();
  const count = view.getUint16(4);
  for (let index = 0; index < count; index += 1) {
    const record = 12 + index * 16;
    const tag = String.fromCharCode(view.getUint8(record), view.getUint8(record + 1), view.getUint8(record + 2), view.getUint8(record + 3));
    tables.set(tag, view.getUint32(record + 8));
  }
  const table = (tag: string): number => {
    const offset = tables.get(tag);
    if (offset === undefined) throw new Error(`${path} has no ${tag} table`);
    return offset;
  };

  const unitsPerEm = view.getUint16(table("head") + 18);
  const metrics = view.getUint16(table("hhea") + 34);
  const hmtx = table("hmtx");
  const advance = (glyph: number) => view.getUint16(hmtx + Math.min(glyph, metrics - 1) * 4);

  // Format 4 from platform 3 encoding 1 covers the basic plane; format 12 from encoding 10, when present, all of it.
  const cmap = new Map<number, number>();
  const start = table("cmap");
  const subtables = view.getUint16(start + 2);
  const found = new Map<string, number>();
  for (let index = 0; index < subtables; index += 1) {
    const record = start + 4 + index * 8;
    const offset = start + view.getUint32(record + 4);
    found.set(`${view.getUint16(record)}/${view.getUint16(record + 2)}/${view.getUint16(offset)}`, offset);
  }
  const basic = found.get("3/1/4");
  if (basic === undefined) throw new Error(`${path} has no Windows Unicode character map`);
  const segments = view.getUint16(basic + 6) / 2;
  const ends = basic + 14;
  const starts = ends + segments * 2 + 2;
  const deltas = starts + segments * 2;
  const ranges = deltas + segments * 2;
  for (let segment = 0; segment < segments; segment += 1) {
    const last = view.getUint16(ends + segment * 2);
    const first = view.getUint16(starts + segment * 2);
    const delta = view.getInt16(deltas + segment * 2);
    const rangeOffset = view.getUint16(ranges + segment * 2);
    for (let code = first; code <= last && code !== 0xffff; code += 1) {
      let glyph: number;
      if (rangeOffset === 0) glyph = (code + delta) & 0xffff;
      else {
        glyph = view.getUint16(ranges + segment * 2 + rangeOffset + (code - first) * 2);
        if (glyph !== 0) glyph = (glyph + delta) & 0xffff;
      }
      if (glyph !== 0) cmap.set(code, glyph);
    }
  }
  const full = found.get("3/10/12");
  if (full !== undefined) {
    const groups = view.getUint32(full + 12);
    for (let group = 0; group < groups; group += 1) {
      const record = full + 16 + group * 12;
      const first = view.getUint32(record);
      const last = view.getUint32(record + 4);
      const glyph = view.getUint32(record + 8);
      for (let code = first; code <= last; code += 1) if (glyph + code - first !== 0) cmap.set(code, glyph + code - first);
    }
  }

  const os2 = table("OS/2");
  const modern = view.getUint16(os2) >= 2;
  const xHeight = modern ? view.getInt16(os2 + 86) : 0;
  const capHeight = modern ? view.getInt16(os2 + 88) : 0;

  // Windows names in UTF-16, US English first.
  const names = new Map<number, string>();
  const name = table("name");
  const records = view.getUint16(name + 2);
  const strings = name + view.getUint16(name + 4);
  for (const english of [true, false]) {
    for (let index = 0; index < records; index += 1) {
      const record = name + 6 + index * 12;
      if (view.getUint16(record) !== 3 || (english && view.getUint16(record + 4) !== 0x409)) continue;
      const id = view.getUint16(record + 6);
      if (names.has(id)) continue;
      const length = view.getUint16(record + 8);
      const offset = strings + view.getUint16(record + 10);
      let text = "";
      for (let at = 0; at < length; at += 2) text += String.fromCharCode(view.getUint16(offset + at));
      names.set(id, text);
    }
  }
  return { unitsPerEm, cmap, advance, capHeight, xHeight, names };
}

/** Every code point the face maps to a glyph other than 0. */
export function faceCharacters(path: string): Set<number> {
  return new Set(parseFont(path).cmap.keys());
}

/** A string literal with every character outside printable ASCII, and every quote and backslash, escaped. */
function literal(text: string): string {
  let out = "";
  for (const character of text) {
    const code = character.codePointAt(0) ?? 0;
    if (character === '"' || character === "\\") out += `\\${character}`;
    else if (code >= 0x20 && code <= 0x7e) out += character;
    else out += `\\u${code.toString(16).padStart(4, "0")}`;
  }
  return `"${out}"`;
}

function entry(family: string, weight: number): string {
  const font = parseFont(handFacePath(family, weight));
  const thousandths = (value: number) => Math.round((value * 1000) / font.unitsPerEm);
  const width = (code: number) => thousandths(font.advance(font.cmap.get(code) ?? 0));
  const covered = LOOKED_AT.filter((code) => font.cmap.has(code)).sort((a, b) => a - b);
  const groups = new Map<number, string>();
  for (const code of covered) groups.set(width(code), (groups.get(width(code)) ?? "") + String.fromCodePoint(code));
  const mean = (codes: number[]) => Math.round(codes.reduce((sum, code) => sum + width(code), 0) / codes.length);
  const letters = covered.filter((code) => /\p{L}/u.test(String.fromCodePoint(code)));
  const lower = range(0x61, 0x7a).filter((code) => font.cmap.has(code));
  const familyName = font.names.get(1) ?? family;
  const lines = [
    `  ${literal(`${family}-${weight}`)}: {`,
    `    familyName: ${literal(familyName)},`,
    `    rasterFamily: ${literal(font.names.get(16) ?? familyName)},`,
    `    weight: ${weight},`,
    `    file: ${literal(`text-carousels/${family}-${weight}.ttf`)},`,
    `    average: ${mean(letters)},`,
    `    fallback: ${mean(lower)},`,
    `    capHeight: ${thousandths(font.capHeight)},`,
    `    xHeight: ${thousandths(font.xHeight)},`,
    "    widths: {",
    ...[...groups].sort((a, b) => a[0] - b[0]).map(([advance, characters]) => `      ${literal(String(advance))}: ${literal(characters)},`),
    "    },",
    "  },",
  ];
  return lines.join("\n");
}

/** The whole text of `hand-metrics.generated.ts`. */
export function handMetricsSource(): string {
  return [
    "/* Generated by `npm run fonts:hand-metrics` (scripts/text-carousel-hand-metrics.ts). Do not edit by hand. */",
    'import type { FaceMetrics } from "@/lib/carousel-studio/font-metrics.generated";',
    "",
    "/**",
    " * The hand faces of the notes on instant photos, in the shape of `FONT_METRICS`. `widths` maps an advance in",
    " * thousandths of an em to every character that has it; characters outside printable ASCII are \\u escapes.",
    " */",
    "export const HAND_METRICS: Readonly<Record<string, FaceMetrics>> = {",
    ...HAND_FACES.map((face) => entry(face.family, face.weight)),
    "};",
    "",
  ].join("\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) writeFileSync(TARGET, handMetricsSource());
