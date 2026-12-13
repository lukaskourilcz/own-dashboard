import { describe, expect, it } from "vitest";
import { applyLook, LOOK_PRESETS } from "@/lib/text-carousels/looks";
import { coverStyle, DeckSchema, DEFAULT_DECK_STYLE, type CoverSlide, type Deck, type DeckStyle } from "@/lib/text-carousels/model";

/**
 * The cover's band and subtitle box: one colour and one opacity for both, the carousel's unless the cover has
 * its own.
 */

const ID = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;

/** A cover with a title and a subtitle, and one text slide. */
function deckOf(cover: Partial<CoverSlide> = {}, style: Partial<DeckStyle> = {}): Deck {
  return {
    version: 1,
    format: "4:5",
    photo: null,
    library: [],
    accent: "amber",
    style: { ...DEFAULT_DECK_STYLE, ...style },
    bodySize: 36,
    source: "",
    caption: "",
    slides: [
      { id: ID(1), kind: "cover", title: "Chata u jezera", subtitle: "Tři dny bez signálu", ...cover },
      { id: ID(2), kind: "text", body: "Ráno jsme zatopili v kamnech a šli pro vodu ke studánce.", quote: "", size: null, band: "center" },
    ],
  };
}

const coverOf = (deck: Deck) => deck.slides[0] as CoverSlide;

describe("the cover's band opacity", () => {
  it("is the carousel's unless the cover has its own", () => {
    const plain = deckOf();
    expect(coverStyle(plain, coverOf(plain)).bandOpacity).toBe(0.9);
    const faint = deckOf({}, { bandOpacity: 0.4 });
    expect(coverStyle(faint, coverOf(faint)).bandOpacity).toBe(0.4);
    // A cover with other choices of its own still follows the carousel in the opacity.
    const serif = deckOf({ style: { titleFont: "petrona", uppercase: false } }, { bandOpacity: 0.4 });
    expect(coverStyle(serif, coverOf(serif)).bandOpacity).toBe(0.4);
  });

  it("keeps the cover's own value, zero included", () => {
    const own = deckOf({ style: { bandOpacity: 0.55 } });
    expect(coverStyle(own, coverOf(own)).bandOpacity).toBe(0.55);
    const none = deckOf({ style: { bandOpacity: 0 } });
    expect(coverStyle(none, coverOf(none)).bandOpacity).toBe(0);
  });

  it("follows the carousel again once the cover's own value is cleared", () => {
    const cleared = deckOf({ style: { bandOpacity: undefined, titleFont: "anton" } }, { bandOpacity: 0.8 });
    expect(coverStyle(cleared, coverOf(cleared))).toMatchObject({ bandOpacity: 0.8, titleFont: "anton" });
  });

  it("gives a carousel saved without a cover opacity the carousel's value", () => {
    const stored = JSON.parse(JSON.stringify(deckOf({}, { bandOpacity: 0.86 })));
    const deck = DeckSchema.parse(stored);
    expect(coverOf(deck)).not.toHaveProperty("style");
    expect(coverStyle(deck, coverOf(deck)).bandOpacity).toBe(0.86);
  });

  it("matches the text slides in each of the ready-made looks", () => {
    for (const preset of LOOK_PRESETS) {
      const deck = applyLook(deckOf(), preset);
      const look = coverStyle(deck, coverOf(deck));
      expect(look.bandOpacity, preset.id).toBe(deck.style.bandOpacity);
      expect(look.bandColor, preset.id).toBe(deck.style.bandColor);
    }
  });
});
