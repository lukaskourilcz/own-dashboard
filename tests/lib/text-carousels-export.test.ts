import { describe, expect, it } from "vitest";
import { checkDeck } from "@/components/text-carousels/export-dialog";
import { textCarousels } from "@/lib/i18n/sections/text-carousels";
import { metricsMeasureFor } from "@/lib/text-carousels/metrics";
import { DEFAULT_DECK_STYLE, type Deck, type Slide } from "@/lib/text-carousels/model";

const t = textCarousels.en;
const BODY = "Vlak zastavil na malé stanici a na peróně stál jen výpravčí s lucernou.";
const ID = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;

/** A cover and four text slides; the third slide is hidden and the last one is empty. */
function deck(change: Partial<Deck> = {}): Deck {
  const text = (n: number, body: string, more: Partial<Slide> = {}): Slide => ({ id: ID(n), kind: "text", body, quote: "", size: null, band: "center", ...more } as Slide);
  return {
    version: 1,
    format: "4:5",
    photo: null,
    library: [],
    accent: "amber",
    style: DEFAULT_DECK_STYLE,
    bodySize: 34,
    source: "",
    caption: "",
    slides: [{ id: ID(1), kind: "cover", title: "Noční vlak", subtitle: "" }, text(2, BODY), text(3, BODY, { hidden: true }), text(4, BODY), text(5, "")],
    ...change,
  };
}

const ready = { measureFor: metricsMeasureFor, fontsReady: () => true };
const visible = (value: Deck) => value.slides.filter((slide) => !slide.hidden);

describe("checkDeck", () => {
  it("numbers a slide as the strip does, hidden slides counted", () => {
    const value = deck();
    const issues = checkDeck(value, visible(value), ready, t);
    // The empty slide is the fifth thumbnail and the fourth picture of the download.
    expect(issues).toEqual([{ level: "error", text: `Slide 5: ${t.editor.warnings.empty}`, slideId: ID(5) }]);
  });
});
