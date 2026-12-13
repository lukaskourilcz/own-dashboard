import { describe, expect, it } from "vitest";
import { demoCarousel } from "@/lib/demo/text-carousel-demo";
import { DeckSchema, type ClosingSlide, type Deck, type Logo, type Picture, slideText } from "@/lib/text-carousels/model";

/**
 * The closing slide's three texts (owner request, 13 December 2026): a credit line under the covers, a line under
 * the logos, a font size for each text and a shift for each cover. Names and pictures are made up.
 */
const OWNER = "0b9d6c1e-52a7-4c1f-9a3e-7d5f2b8c4e10";
const CAROUSEL = "5d2f8a41-7c36-4e9b-a1d0-3b6c9e7f2a48";
const BOOK: Picture = { path: `${OWNER}/${CAROUSEL}/11111111-1111-4111-8111-111111111111.jpg`, width: 600, height: 900 };
const AUDIOBOOK: Picture = { path: `${OWNER}/${CAROUSEL}/44444444-4444-4444-8444-444444444444.jpg`, width: 900, height: 900 };
const FOUR: Logo[] = [{ name: "Obchod A" }, { name: "Obchod B" }, { name: "Aplikace C" }, { name: "Aplikace D" }];
const CREDIT = "napsala: Eva Vzorová | čte: Adam Vzor";
const AVAILABLE = "Dostupná na všech platformách";

/** A closing slide as a new one is filled in: the credit under the covers and the availability line under the logos. */
function closing(change: Partial<ClosingSlide> = {}): ClosingSlide {
  return {
    id: "9f1d2c3b-4a59-4e68-9d7c-8b6a5f4e3d21",
    kind: "closing",
    heading: "",
    caption: CREDIT,
    footer: AVAILABLE,
    book: BOOK,
    audiobook: AUDIOBOOK,
    logos: FOUR,
    plates: true,
    background: { kind: "generated", style: "glow", palette: [], variant: 0 },
    ...change,
  };
}

/** The same slide as saved before the line under the logos: the availability line under the covers, no footer. */
function legacy(change: Partial<ClosingSlide> = {}): ClosingSlide {
  const slide = closing({ caption: AVAILABLE, ...change });
  delete slide.footer;
  return slide;
}

function deckWith(slide: ClosingSlide, format: Deck["format"]): Deck {
  const deck = demoCarousel().deck;
  return { ...deck, format, slides: [...deck.slides, slide] };
}

describe("the closing slide's new fields in the stored deck", () => {
  const stored = (slide: ClosingSlide) => JSON.parse(JSON.stringify(deckWith(slide, "4:5")));

  it("reads a closing slide saved before them unchanged, with none of them added", () => {
    const parsed = DeckSchema.parse(stored(legacy()));
    expect(parsed).toEqual(stored(legacy()));
    const slide = parsed.slides.at(-1) as ClosingSlide;
    for (const key of ["footer", "headingScale", "captionScale", "footerScale", "bookShift", "audiobookShift"]) expect(key in slide, key).toBe(false);
  });

  it("stores the line under the logos, the font sizes and the shifts", () => {
    const slide = closing({ headingScale: 0.6, captionScale: 1.6, footerScale: 1.05, bookShift: -540, audiobookShift: 540 });
    expect(DeckSchema.parse(stored(slide))).toEqual(stored(slide));
  });

  it("refuses values out of range", () => {
    const broken: Array<[string, Partial<ClosingSlide>]> = [
      ["a footer of 121 characters", { footer: "x".repeat(121) }],
      ["a font size under 60 %", { headingScale: 0.55 }],
      ["a font size over 160 %", { footerScale: 1.65 }],
      ["a shift that is not whole", { bookShift: 10.5 }],
      ["a shift past half the slide", { audiobookShift: 541 }],
    ];
    for (const [name, change] of broken) expect(DeckSchema.safeParse(stored(closing(change))).success, name).toBe(false);
  });
  it("reads the line under the logos last in the slide's accessible name", () => {
    expect(slideText(closing({ heading: "Noční vlak" }))).toBe(`Noční vlak. ${CREDIT}. Obchod A, Obchod B, Aplikace C, Aplikace D. ${AVAILABLE}`);
    expect(slideText(closing({ caption: "", logos: [] }))).toBe(AVAILABLE);
  });
});
