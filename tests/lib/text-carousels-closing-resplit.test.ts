import { describe, expect, it } from "vitest";
import { newClosingSlide } from "@/lib/text-carousels/closing";
import {
  createDeck,
  duplicateSlide,
  insertTextSlide,
  mergeUp,
  mergeWithNext,
  moveOverflowOnward,
  moveSlideTo,
  pasteIntoSlide,
  resplitDeck,
  shiftSentence,
  splitSlideAt,
  updateSlide,
} from "@/lib/text-carousels/deck";
import { memoMeasureFor } from "@/lib/text-carousels/layout";
import { metricsMeasureFor } from "@/lib/text-carousels/metrics";
import { DeckSchema, MAX_SLIDES, type ClosingSlide, type Deck, type TextSlide } from "@/lib/text-carousels/model";
import { replaceStory } from "@/lib/text-carousels/replace-story";

/**
 * The closing slide through the edits that rebuild or grow the text: Split the text again, Load the text again,
 * pasting, splitting at the caret, joining, moving a sentence and moving overflow on. Each keeps the closing slide
 * last, counts it toward the 20 slides and never treats it as a text slide. The stories are neutral synthetic text.
 */
const measureFor = memoMeasureFor(metricsMeasureFor);
const SENTENCE = "Vlak zastavil na malé stanici, kde na peróně stál jen výpravčí s lucernou a pes, který štěkal na každého cestujícího.";
/** Four paragraphs of five sentences: four text slides at 36 px. */
const STORY = Array.from({ length: 4 }, () => Array.from({ length: 5 }, () => SENTENCE).join(" ")).join("\n\n");

const kinds = (deck: Deck) => deck.slides.map((slide) => slide.kind);
const bodies = (deck: Deck) => deck.slides.flatMap((slide) => (slide.kind === "text" ? [slide.body] : []));
const made = (text = STORY) => createDeck({ text, title: "Noční vlak", subtitle: "" }, measureFor).deck;
const closingOf = (deck: Deck) => deck.slides.find((slide): slide is ClosingSlide => slide.kind === "closing");
/** A deck with a closing slide at its end, as "Add closing slide" leaves it. */
function withClosing(deck: Deck): Deck {
  const closing: ClosingSlide = { ...newClosingSlide("Dostupná na všech platformách"), heading: "Noční vlak" };
  return { ...deck, slides: [...deck.slides, closing] };
}
/** The deck as the database keeps it, read back through the schema. */
const valid = (deck: Deck) => DeckSchema.safeParse(JSON.parse(JSON.stringify(deck))).success;

describe("Split the text again with a closing slide", () => {
  it("keeps the closing slide last and as it was", () => {
    const deck = withClosing(made());
    expect(kinds(deck)).toEqual(["cover", "text", "text", "text", "text", "closing"]);
    const again = resplitDeck(deck, measureFor).deck;
    expect(kinds(again)).toEqual(["cover", "text", "text", "text", "text", "closing"]);
    expect(again.slides[0]).toBe(deck.slides[0]);
    expect(again.slides.at(-1)).toBe(closingOf(deck));
    expect(bodies(again)).toEqual(bodies(deck));
    // With a number of slides the closing slide is not counted as one of them.
    const six = resplitDeck(deck, measureFor, { slides: 6 });
    expect(six.count).toEqual({ asked: 6, outcome: "met" });
    expect(kinds(six.deck)).toEqual(["cover", ...Array.from({ length: 6 }, () => "text"), "closing"]);
  });

  it("counts the closing slide toward the 20 slides", () => {
    // Two text slides whose break lines ask for 24 slides: the cover and the closing slide leave room for 18.
    const parts = (from: number) => Array.from({ length: 12 }, (_, index) => `Část ${from + index}. Vlak zastavil na malé stanici.`).join("\n---\n");
    const base = withClosing(made());
    const deck = { ...base, slides: [base.slides[0], { ...(base.slides[1] as TextSlide), body: parts(1) }, { ...(base.slides[2] as TextSlide), body: parts(13) }, base.slides.at(-1)!] };
    const again = resplitDeck(deck, measureFor);
    expect(again.deck.slides).toHaveLength(MAX_SLIDES);
    expect(kinds(again.deck).filter((kind) => kind === "text")).toHaveLength(MAX_SLIDES - 2);
    expect(kinds(again.deck).at(-1)).toBe("closing");
    expect(again.truncated).toBe(true);
    expect(again.rest.length).toBeGreaterThan(0);
    expect(valid(again.deck)).toBe(true);
  });

  it("keeps a cover that closes the text before the closing slide", () => {
    const deck = withClosing(made());
    const copy = duplicateSlide(deck, deck.slides[0].id);
    // Dragged to the end, the copied cover lands just before the closing slide.
    const ending = updateSlide(moveSlideTo(copy.deck, copy.id as string, 99), copy.id as string, { title: "Konec" });
    expect(kinds(ending)).toEqual(["cover", "text", "text", "text", "text", "cover", "closing"]);
    const again = resplitDeck(ending, measureFor).deck;
    expect(kinds(again)).toEqual(["cover", "text", "text", "text", "text", "cover", "closing"]);
    expect(again.slides.at(-2)).toBe(ending.slides.at(-2));
    expect(again.slides.at(-1)).toBe(ending.slides.at(-1));
  });

  it("keeps the opening cover first when an empty slide stands before it", () => {
    const deck = withClosing(made());
    const added = insertTextSlide(deck, deck.slides[0].id, "");
    const front = moveSlideTo(added.deck, added.id as string, 0);
    expect(kinds(front)).toEqual(["text", "cover", "text", "text", "text", "text", "closing"]);
    const again = resplitDeck(front, measureFor).deck;
    expect(kinds(again)).toEqual(["cover", "text", "text", "text", "text", "closing"]);
    expect(again.slides[0]).toBe(deck.slides[0]);
  });

  it("leaves a cover and a closing slide without text as they are", () => {
    const deck = withClosing(made());
    const bare = { ...deck, slides: [deck.slides[0], deck.slides.at(-1)!] };
    // There is no text to split, so no text slide comes out.
    expect(kinds(resplitDeck(bare, measureFor).deck)).toEqual(["cover", "closing"]);
    const alone = { ...deck, slides: [deck.slides.at(-1)!] };
    expect(kinds(resplitDeck(alone, measureFor).deck)).toEqual(["closing"]);
  });

  it("puts a closing slide that does not stand last back at the end", () => {
    const deck = withClosing(made());
    const closing = deck.slides.at(-1)!;
    const misplaced = { ...deck, slides: [deck.slides[0], closing, ...deck.slides.slice(1, -1)] };
    expect(kinds(resplitDeck(misplaced, measureFor).deck)).toEqual(["cover", "text", "text", "text", "text", "closing"]);
  });

  it("keeps the asked text size beside a closing slide", () => {
    const deck = withClosing(made());
    const two = resplitDeck(deck, measureFor, { slides: 2 }).deck;
    expect(two.bodySize).toBe(34);
    expect(two.askedSize).toBe(36);
    expect(kinds(two)).toEqual(["cover", "text", "text", "closing"]);
    const back = resplitDeck(two, measureFor).deck;
    expect(back.bodySize).toBe(36);
    expect("askedSize" in back).toBe(false);
    expect(kinds(back).at(-1)).toBe("closing");
  });
});

describe("Load the text again with a closing slide", () => {
  it("keeps the asked size and the closing slide last", () => {
    const deck = withClosing(made());
    const result = replaceStory(deck, { text: STORY, title: "Noční vlak", subtitle: "", slides: 2 }, measureFor);
    expect(kinds(result.deck)).toEqual(["cover", "text", "text", "closing"]);
    expect(result.deck.askedSize).toBe(36);
    expect(result.deck.slides.at(-1)).toBe(closingOf(deck));
  });
});

describe("pasting, splitting and joining beside a closing slide", () => {
  /** The last text slide, the one right before the closing slide. */
  const lastText = (deck: Deck) => deck.slides.at(-2) as TextSlide;

  it("puts the slides a long paste flows onto before the closing slide", () => {
    const deck = withClosing(made());
    const slide = lastText(deck);
    const result = pasteIntoSlide(deck, slide.id, slide.body.length, slide.body.length, `\n\n${STORY}`, measureFor);
    expect(result.added).toBeGreaterThan(0);
    expect(kinds(result.deck).at(-1)).toBe("closing");
    expect(kinds(result.deck).filter((kind) => kind === "closing")).toHaveLength(1);
    expect(result.deck.slides.at(-1)).toBe(closingOf(deck));
  });

  it("counts the closing slide when a paste fills the carousel", () => {
    const deck = withClosing(made());
    const slide = lastText(deck);
    const long = Array.from({ length: 30 }, () => STORY).join("\n\n");
    const result = pasteIntoSlide(deck, slide.id, slide.body.length, slide.body.length, `\n\n${long}`, measureFor);
    expect(result.truncated).toBe(true);
    expect(result.deck.slides).toHaveLength(MAX_SLIDES);
    expect(kinds(result.deck).at(-1)).toBe("closing");
    expect(valid(result.deck)).toBe(true);
  });

  it("splits the last text slide at the caret before the closing slide", () => {
    const deck = withClosing(made());
    const slide = lastText(deck);
    const split = splitSlideAt(deck, slide.id, slide.body.indexOf(". ") + 2);
    expect(split.id).not.toBeNull();
    expect(kinds(split.deck).slice(-3)).toEqual(["text", "text", "closing"]);
  });

  it("never joins a text slide with the closing slide", () => {
    const deck = withClosing(made());
    const closing = closingOf(deck)!;
    expect(mergeUp(deck, closing.id)).toEqual({ deck, id: null, offset: 0 });
    expect(mergeWithNext(deck, lastText(deck).id)).toBe(deck);
    expect(mergeWithNext(deck, closing.id)).toBe(deck);
  });

  it("pushes a sentence onto a new slide before the closing slide and pulls none from it", () => {
    const deck = withClosing(made());
    const slide = lastText(deck);
    const pushed = shiftSentence(deck, slide.id, "push", measureFor);
    expect(pushed.moved).toBe(true);
    expect(kinds(pushed.deck).slice(-3)).toEqual(["text", "text", "closing"]);
    expect(shiftSentence(deck, slide.id, "pull", measureFor)).toEqual({ deck, moved: false, fits: true });
    expect(shiftSentence(deck, closingOf(deck)!.id, "push", measureFor).moved).toBe(false);
  });

  it("moves overflow onto new slides before the closing slide", () => {
    const deck = withClosing(made());
    const slide = lastText(deck);
    const crowded = updateSlide(deck, slide.id, { body: `${slide.body}\n\n${slide.body}\n\n${slide.body}` });
    const onward = moveOverflowOnward(crowded, measureFor, slide.id);
    expect(onward.moved).toBeGreaterThan(0);
    expect(kinds(onward.deck).at(-1)).toBe("closing");
    expect(kinds(onward.deck).filter((kind) => kind === "closing")).toHaveLength(1);
  });
});
