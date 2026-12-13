import { describe, expect, it } from "vitest";
import { createDeck } from "@/lib/text-carousels/deck";
import { layoutSlide, type DrawOp } from "@/lib/text-carousels/layout";
import { applyLook, contrast, lookMarkColor, lookMatches, LOOK_IDS, LOOK_PRESETS, type LookId } from "@/lib/text-carousels/looks";
import { metricsMeasureFor } from "@/lib/text-carousels/metrics";
import { ACCENTS, coverStyle, DEFAULT_DECK_STYLE, DeckSchema, DeckStyleSchema, type CoverSlide, type Deck, type TextSlide } from "@/lib/text-carousels/model";

const measureFor = metricsMeasureFor;
type TextOp = Extract<DrawOp, { kind: "text" }>;
type RectOp = Extract<DrawOp, { kind: "rect" }>;

/** A cover and four text slides, each from its own paragraph. */
function story(): Deck {
  const text = ["První odstavec o vlaku, který stál v lese.", "Druhý odstavec o ==sněhu== na kolejích.", "Třetí odstavec o prázdném nádraží.", "Čtvrtý odstavec o cestě domů."].join("\n---\n");
  return createDeck({ text, title: "Vlak", subtitle: "Příběh" }, measureFor).deck;
}

const preset = (id: LookId) => LOOK_PRESETS.find((item) => item.id === id)!;
const cover = (deck: Deck) => deck.slides[0] as CoverSlide;
const texts = (deck: Deck) => deck.slides.filter((slide): slide is TextSlide => slide.kind === "text");
const withSlide = (deck: Deck, index: number, change: Partial<TextSlide> | Partial<CoverSlide>): Deck => ({ ...deck, slides: deck.slides.map((slide, at) => (at === index ? ({ ...slide, ...change } as typeof slide) : slide)) });

/** A colour laid over a ground at an opacity, as the band lies over the photo. */
function over(color: string, opacity: number, ground: string): string {
  const mix = (at: number) => Math.round(Number.parseInt(color.slice(at, at + 2), 16) * opacity + Number.parseInt(ground.slice(at, at + 2), 16) * (1 - opacity));
  return `#${[1, 3, 5].map((at) => mix(at).toString(16).padStart(2, "0")).join("")}`;
}

describe("look presets", () => {
  it("offers six to eight looks with their own names, the carousel default first", () => {
    expect(LOOK_PRESETS.length).toBeGreaterThanOrEqual(6);
    expect(LOOK_PRESETS.length).toBeLessThanOrEqual(8);
    expect(LOOK_PRESETS.map((item) => item.id)).toEqual([...LOOK_IDS]);
    const [first] = LOOK_PRESETS;
    const deck = story();
    expect({ ...DEFAULT_DECK_STYLE, ...first.style }).toEqual(DEFAULT_DECK_STYLE);
    expect(lookMatches(deck, first)).toBe(true);
    // The default look on a new carousel changes nothing, so it records no Undo step.
    expect(applyLook(deck, first)).toBe(deck);
  });

  it("uses only values a saved carousel may hold", () => {
    const fields = Object.keys(LOOK_PRESETS[0].style).sort();
    for (const item of LOOK_PRESETS) {
      expect(ACCENTS).toContain(item.accent);
      expect(DeckStyleSchema.partial().strict().parse(item.style), item.id).toEqual(item.style);
      // Every look sets the same fields, and none of them is the handle, the slide numbers or the swipe arrow.
      expect(Object.keys(item.style).sort(), item.id).toEqual(fields);
      expect(item.style).not.toHaveProperty("handle");
      expect(item.style).not.toHaveProperty("numbering");
      expect(item.style).not.toHaveProperty("swipe");
      const applied = applyLook(story(), item);
      expect(DeckSchema.parse(applied), item.id).toEqual(applied);
    }
  });

  it("keeps the text and the highlighted words readable on the band, whatever photo lies under it", () => {
    for (const item of LOOK_PRESETS) {
      const { textColor, bandColor, bandOpacity, markStyle } = { ...DEFAULT_DECK_STYLE, ...item.style };
      expect(bandOpacity, item.id).toBeGreaterThanOrEqual(0.8);
      expect(contrast(textColor, bandColor), item.id).toBeGreaterThanOrEqual(7);
      // The photo showing through the band at its worst: white under a dark band, black under a light one.
      const worst = over(bandColor, bandOpacity, contrast(bandColor, "#ffffff") > contrast(bandColor, "#000000") ? "#ffffff" : "#000000");
      expect(contrast(textColor, worst), item.id).toBeGreaterThanOrEqual(4.5);
      const mark = lookMarkColor(item);
      // Marker boxes are opaque and carry words in the band colour; coloured words sit on the band itself.
      expect(markStyle === "box" ? contrast(bandColor, mark) : contrast(mark, worst), item.id).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("tells the looks apart: a carousel matches exactly the look it was given", () => {
    for (const item of LOOK_PRESETS) {
      const applied = applyLook(story(), item);
      expect(LOOK_PRESETS.filter((other) => lookMatches(applied, other)).map((other) => other.id)).toEqual([item.id]);
    }
  });

  it("matches a look whatever the case of the colours, and not once a field differs", () => {
    const paper = applyLook(story(), preset("paper"));
    expect(lookMatches({ ...paper, style: { ...paper.style, bandColor: "#F5EFE6" } }, preset("paper"))).toBe(true);
    expect(lookMatches({ ...paper, style: { ...paper.style, lineHeight: 1.52 } }, preset("paper"))).toBe(false);
    expect(lookMatches({ ...paper, accent: "teal" }, preset("paper"))).toBe(false);
    // The handle and the slide numbers are not part of a look.
    expect(lookMatches({ ...paper, style: { ...paper.style, handle: "@pribehy", numbering: true } }, preset("paper"))).toBe(true);
  });
});

describe("applying a look", () => {
  it("sets the title shadow and the style, and keeps the handle, the numbers, the text and the photos", () => {
    const deck = { ...story(), style: { ...story().style, handle: "@pribehy", numbering: true, swipe: true } };
    const applied = applyLook(deck, preset("forest"));
    expect(applied.accent).toBe("teal");
    expect(applied.style).toMatchObject({ bodyFont: "space-grotesk", titleFont: "barlow-condensed", bandColor: "#114c46", textColor: "#f5efe6", handle: "@pribehy", numbering: true, swipe: true });
    expect(applied.slides).toBe(deck.slides);
    expect(applied.bodySize).toBe(deck.bodySize);
    expect(applyLook(applied, preset("forest"))).toBe(applied);
  });

  it("leaves a slide's own look alone", () => {
    const base = story();
    const deck = withSlide(base, 2, { style: { textColor: "#ffe14d", align: "center" } });
    const applied = applyLook(deck, preset("editorial"));
    expect(texts(applied)[1].style).toEqual({ textColor: "#ffe14d", align: "center" });
    expect(applied.slides[2]).toBe(deck.slides[2]);
  });

  it("draws the slides in the new look", () => {
    const applied = applyLook(story(), preset("paper"));
    const { ops } = layoutSlide(applied.slides[2], applied, measureFor);
    const band = ops.find((op): op is RectOp => op.kind === "rect")!;
    const words = ops.filter((op): op is TextOp => op.kind === "text");
    expect(band).toMatchObject({ color: "#f5efe6", alpha: 0.94 });
    expect(words[0]).toMatchObject({ color: "#111111", font: { family: "literata", weight: 400 } });
    expect(words.find((op) => op.text.includes("sněhu"))?.color).toBe("#6e1d1a");
  });

  it("turns a white cover title dark on a light band, and white again on a dark one", () => {
    const deck = story();
    const paper = applyLook(deck, preset("paper"));
    const look = coverStyle(paper, cover(paper));
    expect(look).toMatchObject({ textColor: "#111111", bandColor: "#f5efe6", titleFont: "literata" });
    expect(contrast(look.textColor, look.bandColor)).toBeGreaterThan(7);
    // Back on the default look the cover follows the carousel again, with nothing of its own left behind.
    expect(applyLook(paper, preset("classic"))).toEqual(deck);
    expect(cover(applyLook(paper, preset("classic")))).not.toHaveProperty("style");
  });

  it("keeps a cover's own title colour while it reads, and a cover with its own band as it is", () => {
    const amber = withSlide(story(), 0, { style: { textColor: "#f2c48d", uppercase: false } });
    expect(cover(applyLook(amber, preset("night")))).toBe(cover(amber));
    // On the white band of the clean look amber no longer reads; white would not either, so the look's text colour is used.
    expect(cover(applyLook(amber, preset("clean"))).style).toEqual({ uppercase: false, textColor: "#111111" });
    const ownBand = withSlide(story(), 0, { style: { bandColor: "#000000" } });
    expect(cover(applyLook(ownBand, preset("paper")))).toBe(cover(ownBand));
  });
});
