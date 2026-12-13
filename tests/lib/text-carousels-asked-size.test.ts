import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createDeck, duplicateSlide, moveSlideTo, removeSlide, resplitDeck, updateSlide } from "@/lib/text-carousels/deck";
import { memoMeasureFor } from "@/lib/text-carousels/layout";
import { figtreeMeasureFor, metricsMeasureFor } from "@/lib/text-carousels/metrics";
import { BODY_SIZE_MAX, BODY_SIZE_MIN, DeckSchema, parseDeck, slidePhoto, type Deck, type TextSlide } from "@/lib/text-carousels/model";

/**
 * The text size the owner asked for, which the deck keeps while a split has set the text smaller. Below it, three
 * defects of a new split and of a new carousel, each with the test that failed before its fix. The stories are
 * neutral synthetic Czech text.
 */
const measureFor = memoMeasureFor(metricsMeasureFor);
/** The hike story: five slides at 36 px on its own, two only at 30 px, and three on its own at 30 px. */
const HIKE = fs.readFileSync(path.join(__dirname, "../fixtures/text-carousels/hike-story.txt"), "utf8").trim();
const SENTENCE = "Vlak zastavil na malé stanici, kde na peróně stál jen výpravčí s lucernou a pes, který štěkal na každého cestujícího.";

const textSlides = (deck: Deck) => deck.slides.filter((slide): slide is TextSlide => slide.kind === "text");
const bodies = (deck: Deck) => textSlides(deck).map((slide) => slide.body);
const kinds = (deck: Deck) => deck.slides.map((slide) => slide.kind);
/** The deck as a carousel opened again holds it: through JSON and the schema. */
const reopened = (deck: Deck) => parseDeck(JSON.parse(JSON.stringify(deck))) as Deck;
const make = (slides?: number, size?: number) => createDeck({ text: HIKE, title: "Výlet", subtitle: "", slides, size }, measureFor).deck;

describe("the asked text size in a deck", () => {
  it("is checked by the schema and travels with a saved deck", () => {
    const shrunk: Deck = { ...make(), bodySize: 30, askedSize: 36 };
    expect(DeckSchema.safeParse(shrunk).success).toBe(true);
    expect(reopened(shrunk)).toEqual(shrunk);
    expect(reopened(shrunk).askedSize).toBe(36);
    for (const bad of [BODY_SIZE_MIN - 1, BODY_SIZE_MAX + 1, 30.5, "36", null]) expect(parseDeck({ ...shrunk, askedSize: bad })).toBeNull();
    for (const good of [BODY_SIZE_MIN, BODY_SIZE_MAX]) expect(parseDeck({ ...shrunk, askedSize: good })?.askedSize).toBe(good);
  });

  it("is not in a deck saved before it, which reads as it was", () => {
    const stored = JSON.parse(JSON.stringify(make())) as Record<string, unknown>;
    expect("askedSize" in stored).toBe(false);
    const old = parseDeck(stored) as Deck;
    expect(old).toEqual(stored);
    expect("askedSize" in old).toBe(false);
  });
});

describe("a new split keeps the carousel whole and in order", () => {
  const paragraph = (from: number, count: number) => Array.from({ length: count }, (_, index) => `Vlak ${from + index} projel údolím a zastavil u malé stanice pod lesem.`).join(" ");
  const deck = createDeck({ text: [paragraph(1, 8), paragraph(20, 8)].join("\n\n"), title: "Noční vlak", subtitle: "" }, measureFor).deck;
  const copy = duplicateSlide(deck, deck.slides[0].id);
  const copyId = copy.id as string;

  it("keeps a closing cover after the text", () => {
    const closing = updateSlide(moveSlideTo(copy.deck, copyId, 99), copyId, { title: "Konec" });
    expect(kinds(closing)).toEqual(["cover", "text", "text", "cover"]);
    const again = resplitDeck(closing, measureFor).deck;
    expect(kinds(again)).toEqual(["cover", "text", "text", "cover"]);
    expect(again.slides[0]).toBe(closing.slides[0]);
    expect(again.slides[3]).toBe(closing.slides[3]);
    expect(bodies(again)).toEqual(bodies(closing));
    // With a number of slides too, and the covers are not counted.
    const three = resplitDeck(closing, measureFor, { slides: 3 });
    expect(three.count).toEqual({ asked: 3, outcome: "met" });
    expect(kinds(three.deck)).toEqual(["cover", "text", "text", "text", "cover"]);
  });

  it("puts a cover that stood between text slides after the text", () => {
    const between = moveSlideTo(copy.deck, copyId, 2);
    expect(kinds(between)).toEqual(["cover", "text", "cover", "text"]);
    const again = resplitDeck(between, measureFor).deck;
    expect(kinds(again)).toEqual(["cover", "text", "text", "cover"]);
    expect(again.slides[3]).toBe(between.slides[2]);
  });

  it("keeps the covers that open the carousel in front", () => {
    expect(kinds(copy.deck)).toEqual(["cover", "cover", "text", "text"]);
    expect(kinds(resplitDeck(copy.deck, measureFor).deck)).toEqual(["cover", "cover", "text", "text"]);
    // A carousel that opens with text keeps its cover at the end.
    const last = moveSlideTo(deck, deck.slides[0].id, 99);
    expect(kinds(resplitDeck(last, measureFor).deck)).toEqual(["text", "text", "cover"]);
  });

  it("leaves one empty slide when there is no cover and no text", () => {
    const made = createDeck({ text: "Text.", title: "Noční vlak", subtitle: "" }, measureFor).deck;
    const bare = updateSlide(removeSlide(made, made.slides[0].id), made.slides[1].id, { body: "" });
    expect(kinds(bare)).toEqual(["text"]);
    const again = resplitDeck(bare, measureFor).deck;
    expect(again.slides).toHaveLength(1);
    expect(again.slides[0]).toMatchObject({ kind: "text", body: "" });
    expect(DeckSchema.safeParse(again).success).toBe(true);
    // The editor reads the first slide's photo on its next render.
    expect(() => slidePhoto(again, again.slides[0])).not.toThrow();
    // Two empty text slides and no cover are one empty slide too.
    const two: Deck = { ...bare, slides: [bare.slides[0], { ...bare.slides[0], id: "7b1e4c52-0a3d-4f86-9c1b-2d5e8f7a6b90" }] };
    expect(resplitDeck(two, measureFor, { slides: 4 }).deck.slides).toHaveLength(1);
    // A carousel that still has its cover keeps just that.
    const coverOnly: Deck = { ...made, slides: made.slides.slice(0, 1) };
    expect(resplitDeck(coverOnly, measureFor).deck.slides).toEqual(coverOnly.slides);
  });
});

describe("a subtitle line that goes back into the story", () => {
  const LONG = Array.from({ length: 4 }, () => SENTENCE).join(" ");
  const firstLine = (deck: Deck) => bodies(deck)[0].split("\n")[0];

  it("keeps its end mark and its formatting when the owner typed his own subtitle", () => {
    const made = createDeck({ text: `Noční vlak\nPříběh, který se *opravdu* stal!\n\n${LONG}`, title: "", subtitle: "Vlastní" }, figtreeMeasureFor);
    expect(made.deck.slides[0]).toMatchObject({ kind: "cover", title: "Noční vlak", subtitle: "Vlastní" });
    expect(made.detectedSubtitle).toBeNull();
    expect(firstLine(made.deck)).toBe("Příběh, který se *opravdu* stal!");
  });

  it("goes back as it was pasted under an underlined title too", () => {
    const made = createDeck({ text: `Noční vlak\n==========\nPříběh, který se *opravdu* stal!\n\n${LONG}`, title: "", subtitle: "Vlastní" }, figtreeMeasureFor);
    expect(made.deck.slides[0]).toMatchObject({ kind: "cover", title: "Noční vlak", subtitle: "Vlastní" });
    expect(firstLine(made.deck)).toBe("Příběh, který se *opravdu* stal!");
  });

  it("goes back as the heading it was pasted as", () => {
    const made = createDeck({ text: `Noční vlak\n## Příběh jedné cesty\n\n${LONG}`, title: "", subtitle: "Vlastní" }, figtreeMeasureFor);
    expect(made.deck.slides[0]).toMatchObject({ kind: "cover", title: "Noční vlak", subtitle: "Vlastní" });
    // A heading is a bold line in the story.
    expect(firstLine(made.deck)).toBe("**Příběh jedné cesty**");
  });

  it("still goes to the cover as plain text when no subtitle is typed", () => {
    const made = createDeck({ text: `Noční vlak\nPříběh, který se *opravdu* stal!\n\n${LONG}`, title: "", subtitle: "" }, figtreeMeasureFor);
    expect(made.deck.slides[0]).toMatchObject({ kind: "cover", title: "Noční vlak", subtitle: "Příběh, který se opravdu stal" });
    expect(made.detectedSubtitle).toBe("Příběh, který se opravdu stal");
    expect(bodies(made.deck).join("\n")).not.toContain("opravdu");
  });
});
