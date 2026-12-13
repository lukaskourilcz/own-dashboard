import { describe, expect, it } from "vitest";
import { createDeck } from "@/lib/text-carousels/deck";
import { layoutSlide, type DrawOp } from "@/lib/text-carousels/layout";
import { applyLook, CAPTION_FOLD, captionFold, contrast, lookMarkColor, lookMatches, LOOK_IDS, LOOK_PRESETS, ownLookCount, resetOwnLooks, styleAll, styleInScope, type LookId } from "@/lib/text-carousels/looks";
import { metricsMeasureFor } from "@/lib/text-carousels/metrics";
import { ACCENTS, coverStyle, DEFAULT_DECK_STYLE, DeckSchema, DeckStyleSchema, textStyle, type CoverSlide, type Deck, type TextSlide } from "@/lib/text-carousels/model";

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

describe("how far a change of look reaches", () => {
  /** The second text slide has its own font and colour, the third its own alignment. */
  function mixed(): Deck {
    return withSlide(withSlide(story(), 2, { style: { bodyFont: "literata", textColor: "#ffe14d" } }), 3, { style: { align: "center" } });
  }

  it("changes the whole carousel and lets every slide follow", () => {
    const deck = mixed();
    const next = styleAll(deck, { textColor: "#f5efe6", bandOpacity: 0.8 });
    expect(next.style).toMatchObject({ textColor: "#f5efe6", bandOpacity: 0.8, bodyFont: "figtree" });
    expect(texts(next).map((slide) => textStyle(next, slide).textColor)).toEqual(["#f5efe6", "#f5efe6", "#f5efe6", "#f5efe6"]);
    expect(DeckSchema.parse(next)).toEqual(next);
  });

  it("keeps the fields a slide set for itself that the change does not name", () => {
    const deck = mixed();
    const next = styleAll(deck, { textColor: "#f5efe6" });
    expect(texts(next)[1].style).toEqual({ bodyFont: "literata" });
    expect(texts(next)[2].style).toEqual({ align: "center" });
    // Slides the change does not reach are the same objects, so they are not laid out again.
    expect(next.slides[3]).toBe(deck.slides[3]);
    expect(next.slides[1]).toBe(deck.slides[1]);
    expect(next.slides[0]).toBe(deck.slides[0]);
  });

  it("leaves no empty look on a slide whose only own field was changed", () => {
    const next = styleAll(mixed(), { align: "left" });
    expect(texts(next)[2]).not.toHaveProperty("style");
    expect(ownLookCount(next)).toBe(1);
  });

  it("drops the slides' own value without changing the carousel when the change is undefined", () => {
    const deck = mixed();
    const next = styleAll(deck, { textColor: undefined });
    expect(next.style).toEqual(deck.style);
    expect(texts(next)[1].style).toEqual({ bodyFont: "literata" });
    expect(styleAll(deck, {})).toBe(deck);
  });

  it("does not touch the cover's own look", () => {
    const deck = withSlide(mixed(), 0, { style: { textColor: "#f2c48d", bandOpacity: 0.5 } });
    expect(cover(styleAll(deck, { textColor: "#111111", bandOpacity: 1 }))).toBe(cover(deck));
  });

  it("routes a change to this slide, to this slide and the ticked ones, or to the whole carousel", () => {
    const deck = story();
    const [, first, second, third, fourth] = deck.slides.map((slide) => slide.id);
    const own = (next: Deck) => texts(next).map((slide) => slide.style?.align ?? null);

    const one = styleInScope(deck, "slide", second, [third, fourth], { align: "right" });
    expect(own(one)).toEqual([null, "right", null, null]);
    expect(one.style.align).toBe("justify");

    const some = styleInScope(deck, "selected", second, [fourth, deck.slides[0].id], { align: "right" });
    expect(own(some)).toEqual([null, "right", null, "right"]);
    // With nothing ticked, "selected" is just the slide being edited.
    expect(own(styleInScope(deck, "selected", first, [], { align: "right" }))).toEqual(["right", null, null, null]);

    const all = styleInScope(one, "all", second, [third], { align: "left" });
    expect(own(all)).toEqual([null, null, null, null]);
    expect(all.style.align).toBe("left");
  });

  it("counts the slides with their own look and lets them follow the carousel again", () => {
    const deck = withSlide(mixed(), 4, { size: 30, band: "top", style: {} });
    expect(ownLookCount(deck)).toBe(2);
    const reset = resetOwnLooks(deck);
    expect(ownLookCount(reset)).toBe(0);
    expect(texts(reset).every((slide) => !("style" in slide))).toBe(true);
    expect(texts(reset)[3]).toMatchObject({ size: 30, band: "top" });
    expect(reset.slides[1]).toBe(deck.slides[1]);
    expect(resetOwnLooks(reset)).toBe(reset);
    expect(DeckSchema.parse(reset)).toEqual(reset);
  });
});

describe("caption fold", () => {
  const sentence = "Vlak stál v lese a nikdo z cestujících nevěděl proč.";

  it("shows a short caption whole", () => {
    expect(captionFold(sentence)).toEqual({ head: sentence, rest: "" });
    const exact = "a".repeat(CAPTION_FOLD - 6) + " konec";
    expect(Array.from(exact)).toHaveLength(CAPTION_FOLD);
    expect(captionFold(exact)).toEqual({ head: exact, rest: "" });
  });

  it("has nothing to show for an empty caption", () => {
    expect(captionFold("")).toEqual({ head: "", rest: "" });
    expect(captionFold("  \n\n ")).toEqual({ head: "", rest: "" });
  });

  it("cuts a long caption between words at about 125 characters", () => {
    const caption = Array.from({ length: 6 }, () => sentence).join(" ");
    const { head, rest } = captionFold(caption);
    expect(head.length).toBeLessThanOrEqual(CAPTION_FOLD);
    expect(head.length).toBeGreaterThan(CAPTION_FOLD - 40);
    expect(`${head} ${rest}`).toBe(caption);
    // A word that starts before the fold and ends after it moves to the hidden part whole.
    const start = "c".repeat(CAPTION_FOLD - 5);
    expect(captionFold(`${start} cestujících nevěděl proč.`)).toEqual({ head: start, rest: "cestujících nevěděl proč." });
  });

  it("cuts exactly at the fold when a word ends there", () => {
    const first = "b".repeat(CAPTION_FOLD);
    expect(captionFold(`${first} a dál text pokračuje`)).toEqual({ head: first, rest: "a dál text pokračuje" });
  });

  it("stops at the first line break when it comes before the fold", () => {
    const caption = `První řádek zve dál.\n\n${sentence}\n#vlak #les`;
    expect(captionFold(caption)).toEqual({ head: "První řádek zve dál.", rest: `${sentence}\n#vlak #les` });
    expect(captionFold("\n\n  Úvod. \r\nDruhý řádek.")).toEqual({ head: "Úvod.", rest: "Druhý řádek." });
  });

  it("keeps the line breaks of the hidden part when the first line is cut too", () => {
    const line = Array.from({ length: 4 }, () => sentence).join(" ");
    const { head, rest } = captionFold(`${line}\n\n#vlak`);
    expect(line.startsWith(head)).toBe(true);
    expect(rest.endsWith("nevěděl proč.\n\n#vlak")).toBe(true);
    expect(`${head} ${rest}`).toBe(`${line}\n\n#vlak`);
  });

  it("cuts inside a word only when no gap is near the fold, and never inside a character", () => {
    const address = `https://example.com/${"x".repeat(200)}`;
    const cut = captionFold(address);
    expect(Array.from(cut.head)).toHaveLength(CAPTION_FOLD);
    expect(cut.head + cut.rest).toBe(address);
    expect(Array.from(captionFold(`Odkaz ${address}`).head)).toHaveLength(CAPTION_FOLD);
    const faces = "😀".repeat(CAPTION_FOLD + 5);
    expect(captionFold(faces)).toEqual({ head: "😀".repeat(CAPTION_FOLD), rest: "😀".repeat(5) });
  });
});
