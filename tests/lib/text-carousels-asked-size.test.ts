import { describe, expect, it } from "vitest";
import { createDeck, duplicateSlide, moveSlideTo, resplitDeck, updateSlide } from "@/lib/text-carousels/deck";
import { memoMeasureFor } from "@/lib/text-carousels/layout";
import { figtreeMeasureFor, metricsMeasureFor } from "@/lib/text-carousels/metrics";
import type { Deck, TextSlide } from "@/lib/text-carousels/model";

/**
 * Defects of a new carousel and of a new split, each with the test that failed before its fix. The stories are
 * neutral synthetic Czech text.
 */
const measureFor = memoMeasureFor(metricsMeasureFor);
const SENTENCE = "Vlak zastavil na malé stanici, kde na peróně stál jen výpravčí s lucernou a pes, který štěkal na každého cestujícího.";

const textSlides = (deck: Deck) => deck.slides.filter((slide): slide is TextSlide => slide.kind === "text");
const bodies = (deck: Deck) => textSlides(deck).map((slide) => slide.body);
const kinds = (deck: Deck) => deck.slides.map((slide) => slide.kind);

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
