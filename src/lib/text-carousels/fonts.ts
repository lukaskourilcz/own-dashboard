/**
 * Typefaces of the text carousels. Every face is a copy of a font the carousel engine already ships under
 * `templates/carousel-studio/fonts/` (SIL OFL 1.1, licences next to the copies), so `FONT_METRICS` knows its widths
 * and all of them carry the full Czech alphabet. A face is loaded in the browser only when a carousel uses it.
 *
 * The hand faces of the instant photo notes are the exception: Caveat and Caveat Brush come from google/fonts
 * (SIL OFL 1.1), sit only under `public/design-studio/fonts/text-carousels/` and have their own metrics, so the
 * DNESKAi renderer, which reads `FONT_METRICS`, never sees them. They are never offered in the font pickers.
 */

export const BODY_FONTS = ["figtree", "inter", "archivo", "outfit", "space-grotesk", "literata", "source-serif-4"] as const;
export type BodyFont = (typeof BODY_FONTS)[number];
export const TITLE_FONTS = ["figtree", "archivo", "outfit", "anton", "barlow-condensed", "petrona", "literata"] as const;
export type TitleFont = (typeof TITLE_FONTS)[number];
/** The faces a note on an instant photo is written in: Caveat for a ballpoint, Caveat Brush for a marker. */
export const HAND_FONTS = ["caveat", "caveat-brush"] as const;
export type HandFont = (typeof HAND_FONTS)[number];
export type FontFamily = BodyFont | TitleFont | HandFont;

type Face = { family: FontFamily; weight: number; url: string };

const FIGTREE = "/design-studio/fonts";
const OTHERS = "/design-studio/fonts/text-carousels";
const file = (family: FontFamily, weight: number) => `${family === "figtree" ? FIGTREE : OTHERS}/${family}-${weight}.ttf`;

/** Regular and bold weight of each body face, as drawn in slide text. */
export const BODY_WEIGHTS: Record<BodyFont, { regular: number; bold: number }> = {
  figtree: { regular: 600, bold: 800 },
  inter: { regular: 400, bold: 700 },
  archivo: { regular: 600, bold: 800 },
  outfit: { regular: 600, bold: 800 },
  "space-grotesk": { regular: 400, bold: 700 },
  literata: { regular: 400, bold: 700 },
  "source-serif-4": { regular: 400, bold: 700 },
};

/** The weight of each title face; Anton has a single, very heavy weight. */
export const TITLE_WEIGHTS: Record<TitleFont, number> = {
  figtree: 900,
  archivo: 900,
  outfit: 900,
  anton: 400,
  "barlow-condensed": 900,
  petrona: 900,
  literata: 700,
};

/** Display names, the same in both languages. */
export const FONT_NAMES: Record<FontFamily, string> = {
  figtree: "Figtree",
  inter: "Inter",
  archivo: "Archivo",
  outfit: "Outfit",
  "space-grotesk": "Space Grotesk",
  literata: "Literata",
  "source-serif-4": "Source Serif",
  anton: "Anton",
  "barlow-condensed": "Barlow Condensed",
  petrona: "Petrona",
  caveat: "Caveat",
  "caveat-brush": "Caveat Brush",
};

/** The pull quote and the subtitle box use the heaviest weight of the body face. */
export const HEAVY_WEIGHTS: Record<BodyFont, number> = {
  figtree: 900,
  inter: 700,
  archivo: 900,
  outfit: 900,
  "space-grotesk": 700,
  literata: 700,
  "source-serif-4": 700,
};

export function faceOf(family: FontFamily, weight: number): Face {
  return { family, weight, url: file(family, weight) };
}

/** The one weight a hand face is drawn in, 400: `/design-studio/fonts/text-carousels/<family>-400.ttf`. */
export function handFace(family: HandFont): Face {
  return faceOf(family, 400);
}

/** Every face a carousel with these fonts can draw. */
export function facesFor(body: BodyFont, title: TitleFont): Face[] {
  const weights = new Map<FontFamily, Set<number>>();
  const add = (family: FontFamily, weight: number) => {
    const set = weights.get(family) ?? new Set<number>();
    set.add(weight);
    weights.set(family, set);
  };
  add(body, BODY_WEIGHTS[body].regular);
  add(body, BODY_WEIGHTS[body].bold);
  add(body, HEAVY_WEIGHTS[body]);
  add(title, TITLE_WEIGHTS[title]);
  // The slide number and the handle are set in the body face's bold weight.
  return [...weights].flatMap(([family, set]) => [...set].map((weight) => faceOf(family, weight)));
}

/** Every face file of the body and title fonts, for the asset test. The hand faces are not among them. */
export function allFaces(): Face[] {
  const seen = new Map<string, Face>();
  for (const body of BODY_FONTS) for (const title of TITLE_FONTS) for (const face of facesFor(body, title)) seen.set(face.url, face);
  return [...seen.values()];
}

/** The CSS family name the studio registers a face under, so it never clashes with the app's own fonts. */
export function cssFamily(family: FontFamily): string {
  return `ODS Carousel ${FONT_NAMES[family]}`;
}
