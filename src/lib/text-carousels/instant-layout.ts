import type { DrawOp, LogoSlot, MeasureFor, SlideWarning } from "./layout";
import type { DeckLogoBox } from "./logo";
import type { BandPosition, CoverLogoPlace, Format, InstantLook, InstantPhoto } from "./model";

/**
 * Where a cover's instant photos and its logo go, and how the band gives them room. Pure: it returns numbers and
 * draw ops in slide pixels. It imports only types from the layout, which calls it.
 */

/** Measured prints, in millimetres: the frame, the picture in it and the frame's side and top edges. */
export const INSTANT_FRAMES = {
  square: { width: 88.5, height: 107.5, side: 4.75, top: 5, pictureW: 79, pictureH: 79 },
  wide: { width: 108, height: 86, side: 4.5, top: 5, pictureW: 99, pictureH: 62 },
} as const;

export const INSTANT_PLACE = {
  /** The highest frame corner: the handle pill ends at 92. */
  top: 120,
  /** Under a top-row logo; 92 + 28 = 120, the same top as with no logo. */
  rowGap: 28,
  /** Between any frame corner and the band, the subtitle box or a logo above the title. */
  gap: 32,
  /** Under the frames when the cover has no title and no subtitle. */
  emptyBottom: 72,
  /** Where frames may stand from left to right. A 1:1 slide shows as 3:4 in the profile grid. */
  safeX: { "4:5": [72, 1008], "3:4": [72, 1008], "1:1": [136, 944] },
  /** The widest square frame per count at size l. */
  caps: { 1: 500, 2: 420, 3: 350 },
  sizes: { s: 0.72, m: 0.86, l: 1 },
  /** The narrowest frame before the logo gives way, the centre band moves, or the slide warns. */
  small: 240,
  /** Narrower than this, the frames are left out. */
  floor: 120,
} as const;

/** The swipe button grown by 16 px; no frame may touch it. */
export const arrowBox = (H: number) => ({ x0: 944, x1: 1060, y0: H / 2 - 58, y1: H / 2 + 58 });

export type CoverStackInput = {
  height: number;
  format: Format;
  place: BandPosition;
  /** No title and no subtitle. */
  empty: boolean;
  /** The band's height plus the subtitle box's. */
  block: number;
  swipe: boolean;
  slideId: string;
  instants: InstantPhoto[];
  look: InstantLook;
  logo: (DeckLogoBox & { place: CoverLogoPlace }) | null;
};

/** Where the band starts, where the logo goes, the frames as group ops in drawing order and the warnings. */
export type CoverStack = { bandTop: number; logoSlot?: LogoSlot; ops: DrawOp[]; warnings: SlideWarning[] };

/** Where the band starts today, with no frames and no logo: under the pills, centred, or above the bottom margin. */
const BAND = { top: 122, share: 0.6, bottomMargin: 64 };

/**
 * Decides where the band, the frames and the logo go. Not laid out yet: the band stays where it is today and no
 * frame is drawn.
 */
export function coverStack(input: CoverStackInput, measureFor: MeasureFor): CoverStack {
  void measureFor;
  const { height, place, block } = input;
  const bandTop = place === "top" ? BAND.top : place === "center" ? (height - block) / 2 : Math.min(BAND.share * height, height - BAND.bottomMargin - block);
  return { bandTop, ops: [], warnings: [] };
}

/** The id of the instant photo whose frame is drawn on top at a point of the slide, or null. Not found yet. */
export function instantAt(ops: DrawOp[], x: number, y: number): string | null {
  void [ops, x, y];
  return null;
}
