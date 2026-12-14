import { Font } from "@react-pdf/renderer";
import type { CvMeasurer } from "@/lib/cv-layout/layout";
import type { CvFace } from "@/lib/cv-layout/template";

/**
 * The CV's fonts for react-pdf, and the measurer the layout breaks lines with.
 *
 * Roboto 300, 400 and 700 and Fira Sans SemiBold (SIL OFL 1.1) come from github.com/google/fonts at commit
 * 97b86ff6f36da243cc5de16185f9e82eebec2970 (14 December 2026): `ofl/roboto/Roboto[wdth,wght].ttf`, cut into static
 * instances with fonttools 4.60.2 (`varLib.instancer wght=<w> wdth=100 --static --update-name-table`), and
 * `ofl/firasans/FiraSans-SemiBold.ttf` unchanged. Sources, hashes and licences sit next to the files in
 * `public/cv/fonts/` (SOURCES.txt). react-pdf cannot pick an instance of a variable font, so the instances are static.
 *
 * The measurer reads react-pdf's own loaded fontkit fonts, so the layout and the drawing measure with one font
 * parser. `@react-pdf/renderer` is pinned exactly, and a test checks known widths, so an upgrade that changes the
 * font internals fails loudly instead of moving lines.
 */

export const CV_FONT_FILES: Record<CvFace, string> = {
  "roboto-300": "roboto-300.ttf",
  "roboto-400": "roboto-400.ttf",
  "roboto-700": "roboto-700.ttf",
  "fira-600": "fira-sans-600.ttf",
};

/** react-pdf family and weight of each face. */
export const CV_FONT_FACES: Record<CvFace, { fontFamily: string; fontWeight: number }> = {
  "roboto-300": { fontFamily: "CvRoboto", fontWeight: 300 },
  "roboto-400": { fontFamily: "CvRoboto", fontWeight: 400 },
  "roboto-700": { fontFamily: "CvRoboto", fontWeight: 700 },
  "fira-600": { fontFamily: "CvFira", fontWeight: 600 },
};

const FACES = Object.keys(CV_FONT_FILES) as CvFace[];
let registered = false;

/**
 * Registers the four faces once per module. `resolve` gives what react-pdf loads: a same-origin URL in the browser
 * (`/cv/fonts/<file>`), an absolute path in tests.
 */
export function registerCvFonts(resolve: (file: string) => string = (file) => `/cv/fonts/${file}`): void {
  if (registered) return;
  registered = true;
  Font.register({
    family: "CvRoboto",
    fonts: (["roboto-300", "roboto-400", "roboto-700"] as const).map((face) => ({ src: resolve(CV_FONT_FILES[face]), fontWeight: CV_FONT_FACES[face].fontWeight })),
  });
  Font.register({ family: "CvFira", fonts: [{ src: resolve(CV_FONT_FILES["fira-600"]), fontWeight: 600 }] });
  // Google Docs never hyphenates; react-pdf hyphenates English words by default.
  Font.registerHyphenationCallback((word) => [word]);
}

let loading: Promise<void> | null = null;

/** Loads every face; the measurer needs them before the first layout. A failed load can be tried again. */
export function loadCvFonts(): Promise<void> {
  loading ??= Promise.all(FACES.map((face) => Font.load(CV_FONT_FACES[face]))).then(() => undefined).catch((error: unknown) => {
    loading = null;
    throw error;
  });
  return loading;
}

/** The part of a fontkit font the measurer uses. */
type MeasuredFont = {
  unitsPerEm: number;
  ascent: number;
  layout(text: string): { advanceWidth: number; glyphs: unknown[] };
  hasGlyphForCodePoint(codePoint: number): boolean;
};

function fontOf(face: CvFace): MeasuredFont {
  const data = (Font.getFont(CV_FONT_FACES[face]) as { data: unknown }).data as MeasuredFont | null;
  if (!data) throw new Error(`cv-font-not-loaded:${face}`);
  return data;
}

/** Widths as react-pdf draws them: shaped advance plus `letterSpacing` after every glyph. */
export function createCvMeasurer(): CvMeasurer {
  const fonts = Object.fromEntries(FACES.map((face) => [face, fontOf(face)])) as Record<CvFace, MeasuredFont>;
  return {
    width(face, sizePt, letterSpacingEm, text) {
      if (!text) return 0;
      const font = fonts[face];
      const run = font.layout(text);
      return (run.advanceWidth / font.unitsPerEm) * sizePt + run.glyphs.length * letterSpacingEm * sizePt;
    },
    ascent: (face) => fonts[face].ascent / fonts[face].unitsPerEm,
    hasGlyph: (face, codePoint) => fonts[face].hasGlyphForCodePoint(codePoint),
  };
}
