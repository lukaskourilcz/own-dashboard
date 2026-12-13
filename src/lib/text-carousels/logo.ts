import { LOGO_SIZE_MAX, LOGO_SIZE_MIN, LOGO_SIZE_STEP, SLIDE_WIDTH, type Carousel, type Deck, type DeckLogo, type LogoInk, type LogoKind, type LogoPlace, type Picture, type Slide } from "./model";

/**
 * The owner's logo (owner request, 13 December 2026): one picture per carousel, with a switch, a place and a size
 * for each kind of slide, a colour for the carousel and an optional switch and colour per slide. Everything here
 * is pure. It imports only model.ts, so layout.ts, closing.ts and the editor can all import it without a cycle.
 */

/** Row height caps and the width cap, in slide px. layout.ts owns everything else about placement. */
export const LOGO_BOX = { cap: { cover: 144, row: 52, bottom: 40, under: 96 }, widthMax: 432 } as const;

/**
 * The logo's box for one kind of slide, before it gives way to anything: width and height in whole slide px, the
 * place the owner chose, the picture's width over its height, and `minH`, the height at the smallest size, which
 * is the floor when the logo gives way to the instant photos. `minH` is never above `h`.
 */
export type DeckLogoBox = { w: number; h: number; place: LogoPlace; ratio: number; minH: number };

/**
 * A new logo with the defaults: shown on the cover at top centre and on the closing slide under the shops, hidden
 * on text slides. A one-colour mark starts on Auto, a multi-colour mark in its own colours.
 */
export function newDeckLogo(picture: Picture, mono: boolean): DeckLogo {
  return {
    picture,
    mono,
    ink: mono ? "auto" : "own",
    cover: { on: true, place: "top-center", size: 0.11 },
    text: { on: false, place: "bottom-center", size: 0.07 },
    closing: { on: true, place: "under-shops", size: 0.09 },
  };
}

/** Whether the slide shows the logo: its own switch, else the carousel's switch for its kind. False without a logo. */
export function showsLogo(deck: Deck, slide: Slide): boolean {
  if (!deck.logo) return false;
  return slide.showLogo ?? deck.logo[slide.kind].on;
}

/** The colour the logo takes on this slide: the slide's own, else the carousel's. Auto while there is no logo. */
export function slideLogoInk(deck: Deck, slide: Slide): LogoInk {
  return slide.logoInk ?? deck.logo?.ink ?? "auto";
}

/** The height cap of a place: a pill-high row at the top, a lower strip at the bottom of text slides. */
function heightCap(kind: LogoKind, place: LogoPlace): number {
  if (kind === "cover") return LOGO_BOX.cap.cover;
  if (place === "under-shops") return LOGO_BOX.cap.under;
  if (place.startsWith("bottom-")) return LOGO_BOX.cap.bottom;
  return LOGO_BOX.cap.row;
}

/**
 * The logo's box on one kind of slide. `size` is an optical size: the side of a square with the logo's area, as a
 * share of the slide width, so a wide wordmark and a square emblem at one size look equally heavy. With r the
 * picture's width over its height, the box is 1080 × size × √r wide and that over r tall, then held under the
 * height cap of its place and the width cap. A box held by a cap keeps the picture's shape: the side that was not
 * capped is worked out from the rounded capped side.
 */
export function deckLogoBox(logo: DeckLogo, kind: LogoKind): DeckLogoBox {
  const spot = logo[kind];
  const ratio = logo.picture.width / logo.picture.height;
  const root = Math.sqrt(ratio);
  const cap = heightCap(kind, spot.place);
  let w = SLIDE_WIDTH * spot.size * root;
  let h = w / ratio;
  if (h > cap) {
    h = cap;
    w = Math.round(h * ratio);
  }
  if (w > LOGO_BOX.widthMax) {
    w = LOGO_BOX.widthMax;
    h = Math.round(w / ratio);
  }
  // A very thin picture would round one side to 0 px, so each side keeps at least 1 px.
  const box = { w: Math.max(1, Math.round(w)), h: Math.max(1, Math.round(h)) };
  const minH = Math.ceil((SLIDE_WIDTH * LOGO_SIZE_MIN) / root);
  return { ...box, place: spot.place, ratio, minH: Math.max(1, Math.min(box.h, minH)) };
}

/**
 * The largest size that still changes the logo's box on one kind of slide, so the size slider ends there. Past it
 * the height cap of its place or the width cap holds the box. It is the first slider step whose whole pixel box is
 * the box at LOGO_SIZE_MAX, so every step up to it draws the logo larger and the last one draws it at its cap.
 */
export function largestLogoSize(logo: DeckLogo, kind: LogoKind): number {
  const box = (size: number) => deckLogoBox({ ...logo, [kind]: { ...logo[kind], size } }, kind);
  const biggest = box(LOGO_SIZE_MAX);
  const steps = Math.round((LOGO_SIZE_MAX - LOGO_SIZE_MIN) / LOGO_SIZE_STEP);
  for (let step = 0; step < steps; step += 1) {
    const size = Number((LOGO_SIZE_MIN + step * LOGO_SIZE_STEP).toFixed(3));
    const at = box(size);
    if (at.w === biggest.w && at.h === biggest.h) return size;
  }
  return LOGO_SIZE_MAX;
}

/** The newest carousel other than `exceptId` that has a logo, to copy it from. `carousels` is newest first. */
export function newestLogo(carousels: ReadonlyArray<Carousel>, exceptId: string): Carousel | null {
  return carousels.find((carousel) => carousel.id !== exceptId && Boolean(carousel.deck.logo)) ?? null;
}

/**
 * The logo with another picture, keeping its places, sizes and colour. A picture of another kind of mark (one
 * colour against several) takes that kind's default colour: Auto for one colour, its own colours for several.
 */
export function withLogoPicture(logo: DeckLogo, picture: Picture, mono: boolean): DeckLogo {
  return { ...logo, picture, mono, ink: mono === logo.mono ? logo.ink : mono ? "auto" : "own" };
}
