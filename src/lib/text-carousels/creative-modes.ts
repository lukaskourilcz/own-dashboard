import {
  DEFAULT_DECK_STYLE,
  type Accent,
  type BandPosition,
  type CreativeMode,
  type Deck,
  type DeckStyle,
} from "./model";

/**
 * Three distinct creative carousel design modes for Design Studio:
 * 1. `photo-story`       — Simple full-bleed photo-first Instagram carousel (airy scrim, bold condensed display type).
 * 2. `editorial-collage` — Rich annotated editorial/scrapbook carousel (warm paper card, dark ink, red accent highlights & strokes).
 * 3. `studio-bold`       — High-contrast studio magazine deck (dark band, Anton display, yellow marker highlights).
 */

export interface CreativeModeSpec {
  id: CreativeMode;
  accent: Accent;
  defaultBand: BandPosition;
  /** Preview swatch colours used in the UI mode picker. */
  swatches: { bg: string; card: string; text: string; accent: string };
  style: Partial<DeckStyle>;
}

export const CREATIVE_MODE_SPECS: Readonly<Record<CreativeMode, CreativeModeSpec>> = {
  "photo-story": {
    id: "photo-story",
    accent: "amber",
    defaultBand: "bottom",
    swatches: { bg: "#1a1f2e", card: "rgba(0,0,0,0.42)", text: "#ffffff", accent: "#ffe14d" },
    style: {
      ...DEFAULT_DECK_STYLE,
      titleFont: "barlow-condensed",
      bodyFont: "figtree",
      align: "center",
      lineHeight: 1.38,
      uppercase: false,
      textColor: "#ffffff",
      markColor: "#ffe14d",
      bandColor: "#000000",
      bandOpacity: 0.42,
      quoteColor: "mark",
      markStyle: "text",
      numbering: false,
      swipe: true,
    },
  },
  "editorial-collage": {
    id: "editorial-collage",
    accent: "red",
    defaultBand: "bottom",
    swatches: { bg: "#f3ece1", card: "#faf7f2", text: "#111111", accent: "#dc2626" },
    style: {
      ...DEFAULT_DECK_STYLE,
      titleFont: "petrona",
      bodyFont: "literata",
      align: "left",
      lineHeight: 1.48,
      uppercase: false,
      textColor: "#111111",
      markColor: "#dc2626",
      bandColor: "#faf7f2",
      bandOpacity: 0.96,
      quoteColor: "mark",
      markStyle: "box",
      numbering: true,
      swipe: true,
    },
  },
  "studio-bold": {
    id: "studio-bold",
    accent: "amber",
    defaultBand: "center",
    swatches: { bg: "#0d0f14", card: "#141720", text: "#ffffff", accent: "#ffe14d" },
    style: {
      ...DEFAULT_DECK_STYLE,
      titleFont: "anton",
      bodyFont: "space-grotesk",
      align: "left",
      lineHeight: 1.36,
      uppercase: false,
      textColor: "#ffffff",
      markColor: "#ffe14d",
      bandColor: "#111318",
      bandOpacity: 0.92,
      quoteColor: "mark",
      markStyle: "box",
      numbering: true,
      swipe: true,
    },
  },
};

export const CREATIVE_MODE_LIST: readonly CreativeModeSpec[] = [
  CREATIVE_MODE_SPECS["photo-story"],
  CREATIVE_MODE_SPECS["editorial-collage"],
  CREATIVE_MODE_SPECS["studio-bold"],
];

/**
 * Applies a creative design mode to a deck, preserving handle, text, and photos while updating
 * typography, palette, band opacity/placement, and creative flourishes.
 */
export function applyCreativeMode(deck: Deck, mode: CreativeMode): Deck {
  const spec = CREATIVE_MODE_SPECS[mode];
  const nextStyle: DeckStyle = {
    ...deck.style,
    ...spec.style,
    // Always preserve the user's own handle
    handle: deck.style.handle,
  };
  return {
    ...deck,
    creativeMode: mode,
    accent: spec.accent,
    style: nextStyle,
    slides: deck.slides.map((slide) => {
      if (slide.kind === "text") {
        const { style: _own, ...rest } = slide;
        void _own;
        return { ...rest, band: spec.defaultBand };
      }
      if (slide.kind === "cover" && slide.style) {
        // Drop cover band override so the new creative mode's palette applies cleanly
        const nextCoverStyle = { ...slide.style };
        delete nextCoverStyle.bandColor;
        delete nextCoverStyle.bandOpacity;
        delete nextCoverStyle.textColor;
        delete nextCoverStyle.titleFont;
        const nextCover = { ...slide };
        if (Object.keys(nextCoverStyle).length > 0) nextCover.style = nextCoverStyle;
        else delete nextCover.style;
        return nextCover;
      }
      return slide;
    }),
  };
}
