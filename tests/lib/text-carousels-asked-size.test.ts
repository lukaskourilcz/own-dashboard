import { describe, expect, it } from "vitest";
import { createDeck } from "@/lib/text-carousels/deck";
import { figtreeMeasureFor } from "@/lib/text-carousels/metrics";
import type { Deck, TextSlide } from "@/lib/text-carousels/model";

/**
 * Defects of a new carousel and of a new split, each with the test that failed before its fix. The stories are
 * neutral synthetic Czech text.
 */
const SENTENCE = "Vlak zastavil na malé stanici, kde na peróně stál jen výpravčí s lucernou a pes, který štěkal na každého cestujícího.";

const textSlides = (deck: Deck) => deck.slides.filter((slide): slide is TextSlide => slide.kind === "text");
const bodies = (deck: Deck) => textSlides(deck).map((slide) => slide.body);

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
