import { describe, expect, it } from "vitest";
import { createDeck, resplitDeck } from "@/lib/text-carousels/deck";
import { figtreeMeasureFor } from "@/lib/text-carousels/metrics";
import type { Deck, TextSlide } from "@/lib/text-carousels/model";

const measureFor = figtreeMeasureFor;
const SENTENCE = "Vlak zastavil na malé stanici, kde na peróně stál jen výpravčí s lucernou a pes, který štěkal na každého cestujícího.";
const PARAGRAPH = Array.from({ length: 4 }, () => SENTENCE).join(" ");
/** The paragraph as a mail client or a PDF hands it over: a line break after about 60 characters. */
const WRAPPED = PARAGRAPH.replace(/(.{1,60})(\s|$)/g, "$1\n").trim();

function bodies(deck: Deck): string[] {
  return deck.slides.filter((slide): slide is TextSlide => slide.kind === "text").map((slide) => slide.body);
}

function cover(deck: Deck): [string, string] {
  const first = deck.slides[0];
  return first.kind === "cover" ? [first.title, first.subtitle] : ["", ""];
}

describe("a new carousel from a pasted story", () => {
  const titled = `Noční vlak\nPříběh ze zasněžené stanice\n\n${PARAGRAPH}\n\n${PARAGRAPH}`;

  it("puts a short second line on the cover as the subtitle and keeps it out of the story", () => {
    const made = createDeck({ text: titled, title: "", subtitle: "" }, measureFor);
    expect(cover(made.deck)).toEqual(["Noční vlak", "Příběh ze zasněžené stanice"]);
    expect(made.detectedTitle).toBe("Noční vlak");
    expect(made.detectedSubtitle).toBe("Příběh ze zasněžené stanice");
    expect(made.paragraphs).toBe(2);
    expect(bodies(made.deck).join("\n")).not.toContain("Příběh ze zasněžené stanice");
  });

  it("leaves that line in the story when the owner typed a subtitle of his own", () => {
    const made = createDeck({ text: titled, title: "", subtitle: "Vlastní" }, measureFor);
    expect(cover(made.deck)).toEqual(["Noční vlak", "Vlastní"]);
    expect(made.detectedSubtitle).toBeNull();
    expect(bodies(made.deck)[0].startsWith("Příběh ze zasněžené stanice\n")).toBe(true);
  });

  it("loses no line when the owner typed the title", () => {
    const made = createDeck({ text: titled, title: "Jiný", subtitle: "" }, measureFor);
    expect(cover(made.deck)).toEqual(["Jiný", ""]);
    expect(made.detectedTitle).toBeNull();
    expect(bodies(made.deck)[0].startsWith("Noční vlak\nPříběh ze zasněžené stanice\n")).toBe(true);
  });

  it("joins the lines of a wrapped paste and says so", () => {
    const made = createDeck({ text: `${WRAPPED}\n\n${WRAPPED}`, title: "", subtitle: "" }, measureFor);
    expect(made.wrapped).toBe(true);
    expect(made.paragraphs).toBe(2);
    expect(bodies(made.deck).join("\n").replace(/\s+/g, " ")).toBe(`${PARAGRAPH} ${PARAGRAPH}`);
    for (const body of bodies(made.deck)) expect(body.split("\n").every((line) => line.length > 60)).toBe(true);
  });

  it("keeps every line as a paragraph when asked to", () => {
    const made = createDeck({ text: `${WRAPPED}\n\n${WRAPPED}`, title: "", subtitle: "", lineBreaks: "keep" }, measureFor);
    expect(made.wrapped).toBe(false);
    expect(made.paragraphs).toBe(WRAPPED.split("\n").length * 2);
  });

  it("joins typed lines into one paragraph when asked to, and keeps them apart by default", () => {
    const poem = "První řádek básně\nDruhý řádek básně\nTřetí řádek básně";
    expect(createDeck({ text: poem, title: "", subtitle: "" }, measureFor).paragraphs).toBe(3);
    const joined = createDeck({ text: poem, title: "", subtitle: "", lineBreaks: "join" }, measureFor);
    expect(joined.paragraphs).toBe(1);
    expect(bodies(joined.deck)).toEqual(["První řádek básně Druhý řádek básně Třetí řádek básně"]);
  });
});

describe("headings of a pasted story", () => {
  const story = `# Cesta k jezeru\n\n${PARAGRAPH}\n\n## Druhý den\n\n${PARAGRAPH} ${PARAGRAPH}\n\n## Návrat\n\n${SENTENCE}`;
  const made = createDeck({ text: story, title: "", subtitle: "" }, measureFor);
  const headings = (deck: Deck) => bodies(deck).flatMap((body, slide) => body.split("\n").flatMap((line, at) => (/^\*\*[^*]+\*\*$/.test(line) ? [{ slide, at, line }] : [])));

  it("takes the first heading as the cover title and starts a slide at each of the others", () => {
    expect(cover(made.deck)[0]).toBe("Cesta k jezeru");
    expect(headings(made.deck).map((heading) => [heading.line, heading.at])).toEqual([["**Druhý den**", 0], ["**Návrat**", 0]]);
  });

  it("never leaves a heading as the last line of a slide", () => {
    for (const body of bodies(made.deck)) expect(body.split("\n").pop()).not.toMatch(/^\*\*[^*]+\*\*$/);
  });

  it("keeps the headings at slide starts when the text is split again at another size and back", () => {
    const smaller = resplitDeck({ ...made.deck, bodySize: 30 }, measureFor);
    expect(headings(smaller.deck).map((heading) => heading.at)).toEqual([0, 0]);
    const back = resplitDeck({ ...smaller.deck, bodySize: made.deck.bodySize }, measureFor);
    expect(bodies(back.deck)).toEqual(bodies(made.deck));
  });

  it("does not start a slide at a bold line the owner wrote in the middle of a slide", () => {
    const deck = createDeck({ text: `${SENTENCE}\n\n${SENTENCE}`, title: "Vlak", subtitle: "" }, measureFor).deck;
    const [first] = deck.slides.filter((slide): slide is TextSlide => slide.kind === "text");
    const edited: Deck = { ...deck, slides: deck.slides.map((slide) => (slide.id === first.id ? { ...first, body: `${SENTENCE}\n**Ticho.**\n${SENTENCE}` } : slide)) };
    expect(bodies(resplitDeck(edited, measureFor).deck)).toEqual([`${SENTENCE}\n**Ticho.**\n${SENTENCE}`]);
  });
});
