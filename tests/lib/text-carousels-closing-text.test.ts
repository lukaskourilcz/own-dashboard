import { describe, expect, it } from "vitest";
import { warningText } from "@/components/text-carousels/slide-issues";
import { bondAfter } from "@/lib/text-carousels/czech";
import { demoCarousel } from "@/lib/demo/text-carousel-demo";
import { textCarousels } from "@/lib/i18n/sections/text-carousels";
import { CLOSING, layoutClosing, type DrawOp, type SlideLayout } from "@/lib/text-carousels/layout";
import { metricsMeasureFor } from "@/lib/text-carousels/metrics";
import { CLOSING_COVERS, DeckSchema, type ClosingCover, type ClosingPart, type ClosingSlide, type Deck, type Format, type Logo, type Picture, slideText } from "@/lib/text-carousels/model";

/**
 * The closing slide's three texts (owner request, 13 December 2026): a credit line under the covers, a line under
 * the logos, a font size for each text and a shift for each cover. Names and pictures are made up.
 */
const measureFor = metricsMeasureFor;
const FORMATS = ["4:5", "3:4", "1:1"] as const;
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

function deckWith(slide: ClosingSlide, format: Format): Deck {
  const deck = demoCarousel().deck;
  return { ...deck, format, slides: [...deck.slides, slide] };
}

const lay = (slide: ClosingSlide, format: Format = "4:5") => layoutClosing(slide, deckWith(slide, format), measureFor);
type TextOp = Extract<DrawOp, { kind: "text" }>;
type ImageOp = Extract<DrawOp, { kind: "image" }>;
const upper = (text: string) => text.toLocaleUpperCase("cs");
/** The drawn lines of one text, found by its words in capitals. Czech bonds join some words with a no-break space. */
const linesOf = (layout: SlideLayout, text: string) => layout.ops.filter((op): op is TextOp => op.kind === "text" && upper(text).includes(op.text.replace(/\s/gu, " ")));
const plates = (layout: SlideLayout) => layout.ops.filter((op): op is Extract<DrawOp, { kind: "rect" }> => op.kind === "rect" && op.color === "#ffffff");
const cover = (layout: SlideLayout, part: ClosingCover) => layout.ops.find((op): op is ImageOp => op.kind === "image" && op.picture.path === (part === "book" ? BOOK : AUDIOBOOK).path)!;
/** Top and bottom of a drawn line, from its baseline: the line box is centred on the capitals. */
const top = (op: TextOp) => op.y - 0.7 * op.font.size;
const bottom = (op: TextOp) => op.y + 0.2 * op.font.size;

describe("the closing slide's new fields in the stored deck", () => {
  const stored = (slide: ClosingSlide) => JSON.parse(JSON.stringify(deckWith(slide, "4:5")));

  it("reads a closing slide saved before them unchanged, with none of them added", () => {
    const parsed = DeckSchema.parse(stored(legacy()));
    expect(parsed).toEqual(stored(legacy()));
    const slide = parsed.slides.at(-1) as ClosingSlide;
    for (const key of ["footer", "headingScale", "captionScale", "footerScale", "bookShift", "audiobookShift"]) expect(key in slide, key).toBe(false);
  });

  it("stores the line under the logos, the font sizes and the shifts", () => {
    const slide = closing({ headingScale: 0.6, captionScale: 1.6, footerScale: 1.05, bookShift: -1080, audiobookShift: 1080 });
    expect(DeckSchema.parse(stored(slide))).toEqual(stored(slide));
  });

  it("refuses values out of range", () => {
    const broken: Array<[string, Partial<ClosingSlide>]> = [
      ["a footer of 121 characters", { footer: "x".repeat(121) }],
      ["a font size under 60 %", { headingScale: 0.55 }],
      ["a font size over 160 %", { footerScale: 1.65 }],
      ["a shift that is not whole", { bookShift: 10.5 }],
      ["a shift past the slide's width", { audiobookShift: 1081 }],
      ["a shift past the slide's width to the left", { bookShift: -1081 }],
    ];
    for (const [name, change] of broken) expect(DeckSchema.safeParse(stored(closing(change))).success, name).toBe(false);
  });
  it("reads the line under the logos last in the slide's accessible name", () => {
    expect(slideText(closing({ heading: "Noční vlak" }))).toBe(`Noční vlak. ${CREDIT}. Obchod A, Obchod B, Aplikace C, Aplikace D. ${AVAILABLE}`);
    expect(slideText(closing({ caption: "", logos: [] }))).toBe(AVAILABLE);
  });
});

describe("the closing slide's order", () => {
  it("draws the heading, the covers, the credit, the logos and the line under them, top to bottom", () => {
    for (const format of FORMATS) {
      const layout = lay(closing({ heading: "Noční vlak" }), format);
      const [heading] = linesOf(layout, "Noční vlak");
      const credit = linesOf(layout, CREDIT);
      const footer = linesOf(layout, AVAILABLE);
      const covers = [cover(layout, "book"), cover(layout, "audiobook")];
      const coverBottom = Math.max(...covers.map((op) => op.y + op.h));
      const rows = plates(layout);
      expect(credit.length, format).toBeGreaterThan(0);
      expect(footer.length, format).toBeGreaterThan(0);
      expect(bottom(heading), format).toBeLessThan(Math.min(...covers.map((op) => op.y)));
      expect(top(credit[0]), format).toBeGreaterThan(coverBottom);
      expect(bottom(credit.at(-1)!), format).toBeLessThan(Math.min(...rows.map((plate) => plate.y)));
      expect(top(footer[0]), format).toBeGreaterThan(Math.max(...rows.map((plate) => plate.y + plate.h)));
      expect(bottom(footer.at(-1)!), format).toBeLessThanOrEqual(CLOSING.formats[format].bottom + 1);
      // The gap above the line under the logos comes from the format.
      const lastRow = Math.max(...rows.map((plate) => plate.y + plate.h));
      const box = footer[0].font.size * CLOSING.captionLineHeight;
      expect(Math.round(footer[0].y - box / 2 - 0.35 * footer[0].font.size - lastRow), format).toBe(CLOSING.formats[format].footer.gap);
      expect(layout.warnings, format).toEqual([]);
    }
  });

  it("draws the credit smaller than the line under the logos, in the same face and capitals", () => {
    for (const format of FORMATS) {
      const layout = lay(closing(), format);
      const [credit] = linesOf(layout, CREDIT);
      const [footer] = linesOf(layout, AVAILABLE);
      expect(credit.font.size, format).toBeLessThan(footer.font.size);
      expect(footer.font.size, format).toBe(CLOSING.formats[format].footer.max);
      expect({ ...credit.font, size: 0 }, format).toEqual({ ...footer.font, size: 0 });
      expect(footer.text.replace(/\s/gu, " "), format).toBe(upper(AVAILABLE));
      // The credit's sizes are about 0.8 of the footer's and never under 22 px.
      const { caption, footer: sizes } = CLOSING.formats[format];
      expect(caption.max / sizes.max, format).toBeGreaterThan(0.75);
      expect(caption.max / sizes.max, format).toBeLessThan(0.85);
      expect(caption.min, format).toBeGreaterThanOrEqual(22);
    }
  });

  it("gives an empty line no room, so the covers grow", () => {
    for (const format of FORMATS) {
      const none = lay(closing({ footer: "" }), format);
      expect(lay(closing({ footer: "   " }), format), format).toEqual(none);
      expect(lay(closing({ footer: "\u200B" }), format), format).toEqual(none);
      // The covers take the room: larger, or lower on the slide when their width holds them.
      const middle = (layout: SlideLayout) => cover(layout, "book").y + cover(layout, "book").h / 2;
      expect(middle(none), format).toBeGreaterThan(middle(lay(closing(), format)));
      // With no credit and no logos, the line under the logos keeps the covers' gap below them.
      const alone = lay(closing({ caption: "", logos: [] }), format);
      const [footer] = linesOf(alone, AVAILABLE);
      const box = footer.font.size * CLOSING.captionLineHeight;
      expect(Math.round(footer.y - box / 2 - 0.35 * footer.font.size - (cover(alone, "book").y + cover(alone, "book").h)), format).toBe(CLOSING.formats[format].caption.gap);
    }
  });

  it("keeps a slide saved before the line under the logos as it was: its line stays under the covers at its old size", () => {
    for (const format of FORMATS) {
      const layout = lay(legacy(), format);
      const [line] = linesOf(layout, AVAILABLE);
      expect(line.font.size, format).toBe(CLOSING.formats[format].footer.max);
      expect(bottom(line), format).toBeLessThan(Math.min(...plates(layout).map((plate) => plate.y)));
      expect(layout.ops.filter((op) => op.kind === "text" && op.font.size === line.font.size && op.text !== line.text), format).toEqual([]);
    }
  });
});

describe("a font size for each text", () => {
  const sized = (part: ClosingPart, scale: number | undefined, format: Format) => {
    const text = { heading: "Vlak", caption: "Eva", footer: "Vše" }[part];
    const layout = lay(closing({ heading: "", caption: "", footer: "", [part]: text, [`${part}Scale`]: scale }), format);
    return linesOf(layout, text)[0].font.size;
  };

  it("draws each text larger or smaller by its own size in every format", () => {
    for (const format of FORMATS) {
      for (const part of ["heading", "caption", "footer"] as const) {
        const table = CLOSING.formats[format][part];
        const label = `${format} ${part}`;
        expect(sized(part, undefined, format), label).toBe(table.max);
        expect(sized(part, 1, format), label).toBe(table.max);
        expect(sized(part, 0.6, format), label).toBe(Math.round(table.max * 0.6));
        expect(sized(part, 1.6, format), label).toBe(Math.round(table.max * 1.6));
        expect(sized(part, 1.25, format), label).toBeGreaterThan(table.max);
      }
    }
  });

  it("changes only the text it belongs to", () => {
    const base = lay(closing({ heading: "Noční vlak" }));
    const larger = lay(closing({ heading: "Noční vlak", captionScale: 1.4 }));
    expect(linesOf(larger, CREDIT)[0].font.size).toBeGreaterThan(linesOf(base, CREDIT)[0].font.size);
    expect(linesOf(larger, AVAILABLE)[0].font.size).toBe(linesOf(base, AVAILABLE)[0].font.size);
    expect(linesOf(larger, "Noční vlak")[0].font.size).toBe(linesOf(base, "Noční vlak")[0].font.size);
  });

  it("still shrinks a long line to the width, and warns when two lines cannot hold it", () => {
    const long = "Dostupná ve všech knihkupectvích a aplikacích";
    for (const format of FORMATS) {
      const layout = lay(closing({ footer: long, footerScale: 1.6 }), format);
      const lines = linesOf(layout, long);
      expect(lines[0].font.size, format).toBeLessThan(Math.round(CLOSING.formats[format].footer.max * 1.6));
      for (const line of lines) expect(measureFor(line.font)(line.text), format).toBeLessThanOrEqual(CLOSING.width);
      expect(layout.warnings, format).toEqual([]);
    }
    const tooLong = lay(closing({ footer: "Dostupná v knihkupectvích, v aplikacích pro poslech, ve čtečkách i v knihovnách po celé zemi", footerScale: 1.6 }));
    expect(tooLong.warnings).toEqual([{ kind: "too-long", part: "footer" }]);
    const credit = "napsala: Eva Vzorová, Jana Vzorová a Petra Vzorová | čte: Adam Vzor, Karel Vzor a Jan Vzor";
    expect(lay(closing({ caption: credit, captionScale: 1.6 })).warnings).toEqual([{ kind: "too-long", part: "caption" }]);
  });

  it("keeps the separator of a credit line at the end of the upper line when it takes two", () => {
    for (const format of FORMATS) {
      const lines = linesOf(lay(closing({ captionScale: 1.6 }), format), CREDIT).map((op) => op.text.replace(/\s/gu, " "));
      expect(lines, format).toEqual(["NAPSALA: EVA VZOROVÁ |", "ČTE: ADAM VZOR"]);
    }
    // The Czech line rules hold a spaced separator to the word before it, as they do a spaced dash.
    expect([bondAfter("Vzorová", "|"), bondAfter("|", "čte:")]).toEqual(["tie", "free"]);
  });

  it("names the line under the logos in the warning, in both languages", () => {
    const warning = { kind: "too-long", part: "footer" } as const;
    expect(warningText(warning, textCarousels.en.editor)).toBe("The line under the logos does not fit on two lines. Shorten it.");
    expect(warningText(warning, textCarousels.cs.editor)).toBe("Text pod logy se nevejde na dva řádky. Zkrať ho.");
  });
});

describe("moving a cover left or right", () => {
  const stored = (slide: ClosingSlide) => JSON.parse(JSON.stringify(deckWith(slide, "4:5")));

  it("moves each cover by its shift and says how far it can go", () => {
    for (const format of FORMATS) {
      const base = lay(closing(), format);
      const moved = lay(closing({ bookShift: 20, audiobookShift: -40 }), format);
      expect(cover(moved, "book").x, format).toBe(cover(base, "book").x + 20);
      expect(cover(moved, "audiobook").x, format).toBe(cover(base, "audiobook").x - 40);
      expect([cover(moved, "book").y, cover(moved, "audiobook").y], format).toEqual([cover(base, "book").y, cover(base, "audiobook").y]);
      for (const part of ["book", "audiobook"] as const) {
        const op = cover(base, part);
        expect(base.shifts?.[part], `${format} ${part}`).toEqual({ min: CLOSING.left - op.x, max: CLOSING.left + CLOSING.width - op.x - op.w });
      }
      // The range does not depend on the shift, so a slider keeps its ends while it moves.
      expect(moved.shifts, format).toEqual(base.shifts);
    }
  });

  it("stops a cover at either side margin", () => {
    for (const format of FORMATS) {
      const left = lay(closing({ bookShift: -540, audiobookShift: -540 }), format);
      expect(cover(left, "book").x, format).toBe(CLOSING.left);
      expect(cover(left, "audiobook").x, format).toBe(CLOSING.left);
      const right = lay(closing({ bookShift: 540, audiobookShift: 540 }), format);
      for (const part of ["book", "audiobook"] as const) expect(cover(right, part).x + cover(right, part).w, `${format} ${part}`).toBe(CLOSING.left + CLOSING.width);
    }
  });

  it("clamps a shift that no longer fits after a change of format", () => {
    const wide = lay(closing({ bookShift: 0 }), "4:5").shifts!.book!.max;
    const square = lay(closing({ bookShift: wide }), "1:1");
    expect(cover(square, "book").x + cover(square, "book").w).toBeLessThanOrEqual(CLOSING.left + CLOSING.width);
    expect(square.shifts!.book!.max).toBeLessThan(wide);
  });

  it("lets covers overlap with the audiobook drawn on top", () => {
    const layout = lay(closing({ bookShift: 200, audiobookShift: -100 }));
    const book = cover(layout, "book");
    const audiobook = cover(layout, "audiobook");
    expect(book.x + book.w).toBeGreaterThan(audiobook.x);
    expect(layout.ops.indexOf(book)).toBeLessThan(layout.ops.indexOf(audiobook));
  });

  it("stores every shift the slider offers, whatever the covers' shapes", () => {
    const picture = (id: string, width: number, height: number): Picture => ({ path: `${OWNER}/${CAROUSEL}/${id}.png`, width, height });
    const narrow = picture("66666666-6666-4666-8666-666666666666", 366, 666);
    const tall = picture("77777777-7777-4777-8777-777777777777", 600, 900);
    const landscape = picture("88888888-8888-4888-8888-888888888888", 1200, 1000);
    const square = picture("99999999-9999-4999-8999-999999999999", 800, 800);
    const wide = picture("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", 1600, 900);
    const fourThree = picture("bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", 1200, 900);
    const pairs: Array<[Picture | null, Picture | null]> = [[narrow, square], [tall, wide], [tall, fourThree], [landscape, square], [narrow, wide], [narrow, null], [null, wide]];
    for (const format of FORMATS) {
      for (const [book, audiobook] of pairs) {
        const slide = closing({ book, audiobook, footerScale: 1.1 });
        const shifts = lay(slide, format).shifts!;
        for (const part of CLOSING_COVERS) {
          const range = shifts[part];
          if (!range) continue;
          for (const end of [range.min, range.max]) {
            const label = `${format} ${book?.width}x${book?.height} ${audiobook?.width}x${audiobook?.height} ${part} ${end}`;
            expect(DeckSchema.safeParse(stored(closing({ book, audiobook, [`${part}Shift`]: end }))).success, label).toBe(true);
          }
        }
      }
    }
  });

  it("keeps the shift of a missing cover without using it", () => {
    for (const format of FORMATS) {
      const alone = lay(closing({ audiobook: null }), format);
      const kept = lay(closing({ audiobook: null, audiobookShift: 300 }), format);
      expect(kept, format).toEqual(alone);
      expect(Object.keys(kept.shifts ?? {}), format).toEqual(["book"]);
      // With no cover at all the boxes stay where the covers go, and there is nothing to move.
      const empty = lay(closing({ book: null, audiobook: null, bookShift: -200, audiobookShift: 200 }), format);
      expect(empty.slots, format).toEqual(lay(closing({ book: null, audiobook: null }), format).slots);
      expect(empty.shifts, format).toBeUndefined();
    }
  });
});
