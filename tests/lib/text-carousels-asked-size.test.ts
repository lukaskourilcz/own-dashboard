import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { historyReducer } from "@/components/text-carousels/use-deck-history";
import { textCarousels } from "@/lib/i18n/sections/text-carousels";
import { askedSizeOf, createDeck, duplicateSlide, hasTextToSplit, insertTextSlide, moveSlideTo, removeSlide, resizeText, resplitDeck, updateSlide } from "@/lib/text-carousels/deck";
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
/** About 14,000 characters: 18 slides, and those only at 34 px. */
const LONG_STORY = Array.from({ length: 12 }, () => Array.from({ length: 10 }, () => SENTENCE).join(" ")).join("\n\n");

const textSlides = (deck: Deck) => deck.slides.filter((slide): slide is TextSlide => slide.kind === "text");
const bodies = (deck: Deck) => textSlides(deck).map((slide) => slide.body);
const kinds = (deck: Deck) => deck.slides.map((slide) => slide.kind);
/** The deck as a carousel opened again holds it: through JSON and the schema. */
const reopened = (deck: Deck) => parseDeck(JSON.parse(JSON.stringify(deck))) as Deck;
const make = (slides?: number, size?: number) => createDeck({ text: HIKE, title: "Výlet", subtitle: "", slides, size }, measureFor).deck;

describe("the asked text size in a deck", () => {
  it("is stored only while a split has set the text smaller than asked", () => {
    const five = make();
    expect(textSlides(five)).toHaveLength(5);
    expect(five.bodySize).toBe(36);
    expect("askedSize" in five).toBe(false);

    const two = make(2);
    expect(textSlides(two)).toHaveLength(2);
    expect(two.bodySize).toBe(30);
    expect(two.askedSize).toBe(36);

    // The owner asked for 30 px himself: nothing was made smaller.
    const small = make(undefined, 30);
    expect(textSlides(small)).toHaveLength(3);
    expect(small.bodySize).toBe(30);
    expect("askedSize" in small).toBe(false);
  });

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

describe("splitting the text again after a number made it smaller", () => {
  const five = make();
  const two = resplitDeck(five, measureFor, { slides: 2 }).deck;

  it("names the asked size on the deck the smaller split made", () => {
    expect(textSlides(two)).toHaveLength(2);
    expect(two.bodySize).toBe(30);
    expect(two.askedSize).toBe(36);
    expect(DeckSchema.safeParse(two).success).toBe(true);
  });

  it("goes back to the asked size and the same slides when five are asked for again", () => {
    const back = resplitDeck(two, measureFor, { slides: 5 }).deck;
    expect(back.bodySize).toBe(36);
    expect("askedSize" in back).toBe(false);
    expect(bodies(back)).toEqual(bodies(five));
    expect(DeckSchema.safeParse(back).success).toBe(true);
  });

  it("does so in a carousel that was saved and opened again", () => {
    const stored = reopened(two);
    const back = resplitDeck(stored, measureFor, { slides: 5 }).deck;
    expect(back.bodySize).toBe(36);
    expect("askedSize" in back).toBe(false);
    expect(bodies(back)).toEqual(bodies(five));
    // The automatic split asks for 36 px too and gives the five slides the story takes at that size.
    const auto = resplitDeck(stored, measureFor).deck;
    expect(auto.bodySize).toBe(36);
    expect(bodies(auto)).toEqual(bodies(five));
  });

  it("does so after Undo and a further split", () => {
    const split = (slides: number) => ({ type: "change" as const, update: (deck: Deck) => resplitDeck(deck, measureFor, { slides }).deck, key: null, at: 0 });
    let state = historyReducer({ past: [], present: five, future: [], key: null, at: 0 }, split(2));
    state = historyReducer(state, split(5));
    expect(state.present.bodySize).toBe(36);
    expect("askedSize" in state.present).toBe(false);
    // Undo brings back the two slides at 30 px, and with them the size the owner asked for.
    state = historyReducer(state, { type: "undo" });
    expect(textSlides(state.present)).toHaveLength(2);
    expect(state.present.bodySize).toBe(30);
    expect(state.present.askedSize).toBe(36);
    state = historyReducer(state, split(5));
    expect(state.present.bodySize).toBe(36);
    expect("askedSize" in state.present).toBe(false);
    expect(bodies(state.present)).toEqual(bodies(five));
  });

  it("takes a carousel made with a low number back to the asked size on an automatic split", () => {
    const made = reopened(make(2));
    const auto = resplitDeck(made, measureFor);
    expect("count" in auto).toBe(false);
    expect(auto.deck.bodySize).toBe(36);
    expect("askedSize" in auto.deck).toBe(false);
    expect(bodies(auto.deck)).toEqual(bodies(five));
  });

  it("keeps asking for that size while the number still needs smaller text", () => {
    const same = resplitDeck(two, measureFor, { slides: 2 }).deck;
    expect(same.bodySize).toBe(30);
    expect(same.askedSize).toBe(36);
    expect(bodies(same)).toEqual(bodies(two));
    // One slide cannot hold the story, so it stays on two at 30 px.
    const one = resplitDeck(same, measureFor, { slides: 1 });
    expect(one.count).toEqual({ asked: 1, outcome: "more" });
    expect(one.deck.bodySize).toBe(30);
    expect(one.deck.askedSize).toBe(36);
  });

  it("splits a carousel saved before the field at the size it is stored with", () => {
    // What production holds today: a carousel made with a low number has small text and no asked size.
    const stored = JSON.parse(JSON.stringify(two)) as Record<string, unknown>;
    delete stored.askedSize;
    const old = parseDeck(stored) as Deck;
    const auto = resplitDeck(old, measureFor).deck;
    expect(textSlides(auto)).toHaveLength(3);
    expect(auto.bodySize).toBe(30);
    expect("askedSize" in auto).toBe(false);
    const more = resplitDeck(old, measureFor, { slides: 5 }).deck;
    expect(textSlides(more)).toHaveLength(5);
    expect(more.bodySize).toBe(30);
    expect("askedSize" in more).toBe(false);
  });

  it("takes a size set by hand for the asked size", () => {
    const set = resizeText(two, 33);
    expect(set.bodySize).toBe(33);
    expect("askedSize" in set).toBe(false);
    expect(set.slides).toBe(two.slides);
    expect(DeckSchema.safeParse(set).success).toBe(true);
    // The next split keeps the 33 px, with a number and without one.
    const again = resplitDeck(set, measureFor, { slides: 5 }).deck;
    expect(textSlides(again)).toHaveLength(5);
    expect(again.bodySize).toBe(33);
    expect("askedSize" in again).toBe(false);
    const auto = resplitDeck(set, measureFor).deck;
    expect(textSlides(auto)).toHaveLength(4);
    expect(auto.bodySize).toBe(33);
    // A deck with no asked size only gets the new size.
    expect(resizeText(five, 34)).toEqual({ ...five, bodySize: 34 });
  });

  it("never asks for a size below the one the text has", () => {
    // A field left behind by a size change that did not clear it.
    const stale: Deck = { ...five, bodySize: 40, askedSize: 36 };
    const again = resplitDeck(stale, measureFor).deck;
    expect(again.bodySize).toBe(40);
    expect("askedSize" in again).toBe(false);
  });

  it("lets a story that had to shrink grow again once it is shorter", () => {
    const long = createDeck({ text: LONG_STORY, title: "", subtitle: "" }, measureFor);
    expect(long.truncated).toBe(false);
    expect(textSlides(long.deck)).toHaveLength(18);
    expect(long.deck.bodySize).toBe(34);
    expect(long.deck.askedSize).toBe(36);
    // The whole story still needs 34 px.
    const same = resplitDeck(long.deck, measureFor).deck;
    expect(same.bodySize).toBe(34);
    expect(same.askedSize).toBe(36);
    expect(bodies(same)).toEqual(bodies(long.deck));
    // With the second half deleted the rest fits at the 36 px the owner asked for.
    const half: Deck = { ...long.deck, slides: long.deck.slides.slice(0, 9) };
    const grown = resplitDeck(half, measureFor).deck;
    expect(textSlides(grown)).toHaveLength(10);
    expect(grown.bodySize).toBe(36);
    expect("askedSize" in grown).toBe(false);
  });
});

describe("what the studio says about the asked size", () => {
  const { en, cs } = textCarousels;

  it("knows which size a new split asks for", () => {
    const five = make();
    expect(askedSizeOf(five)).toBe(36);
    expect(askedSizeOf(make(2))).toBe(36);
    expect(askedSizeOf(resizeText(make(2), 33))).toBe(33);
    // A field at or below the size the text has is not asked for.
    expect(askedSizeOf({ ...five, bodySize: 40, askedSize: 36 })).toBe(40);
  });

  it("names both sizes in the question before a split, in both languages", () => {
    expect(en.editor.resplitAsked(30, 36)).toBe("The text is 30 px because an earlier split made it smaller. This split tries 36 px again.");
    expect(cs.editor.resplitAsked(30, 36)).toBe("Text má 30 px, protože ho dřívější rozdělení zmenšilo. Tohle rozdělení zkusí znovu 36 px.");
    // No dashes in what the owner reads.
    for (const text of [en.editor.resplitAsked(30, 36), cs.editor.resplitAsked(30, 36)]) expect(text).not.toMatch(/[\u2013\u2014]/);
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

  it("keeps the opening cover in front when a text slide with nothing to split stands before it", () => {
    const hike = make();
    const cover = hike.slides[0];
    const added = insertTextSlide(hike, cover.id, "");
    const emptyId = added.id as string;
    const front = moveSlideTo(added.deck, emptyId, 0);
    expect(kinds(front)).toEqual(["text", "cover", "text", "text", "text", "text", "text"]);
    // An empty slide, one with only break lines and one with only a pull quote are all gone after the split.
    for (const change of [{ body: "" }, { body: "---" }, { body: " --- \n---" }, { body: "", quote: "Ticho před bouřkou." }]) {
      const again = resplitDeck(updateSlide(front, emptyId, change), measureFor).deck;
      expect(kinds(again)).toEqual(["cover", "text", "text", "text", "text", "text"]);
      expect(again.slides[0]).toBe(cover);
      expect(bodies(again)).toEqual(bodies(hike));
    }
    // A second cover behind such a slide and in front of all the text opens the carousel too.
    const second = insertTextSlide(duplicateSlide(hike, cover.id).deck, cover.id, "").deck;
    expect(kinds(second).slice(0, 4)).toEqual(["cover", "text", "cover", "text"]);
    expect(kinds(resplitDeck(second, measureFor).deck)).toEqual(["cover", "cover", "text", "text", "text", "text", "text"]);
    // A slide with text in front of the cover is still the start of the story: the cover closes the carousel.
    const story = resplitDeck(updateSlide(front, emptyId, { body: "Ráno jsme vyšli z chaty." }), measureFor).deck;
    expect(story.slides[0]).toMatchObject({ kind: "text" });
    expect(story.slides[story.slides.length - 1]).toBe(cover);
  });

  it("knows which slides hold text a split keeps, as the editor asks before it offers a split", () => {
    const made = createDeck({ text: "Text.", title: "Noční vlak", subtitle: "" }, measureFor).deck;
    const given = (change: { body: string; quote?: string }) => updateSlide(made, made.slides[1].id, change);
    const splitInto = (deck: Deck) => textSlides(resplitDeck(deck, measureFor).deck).length;
    // Blank lines, break lines and a pull quote are not text: the split gives no text slide.
    for (const change of [{ body: "" }, { body: " \n " }, { body: "---" }, { body: " --- " }, { body: "---\n\n---" }, { body: "", quote: "Ticho před bouřkou." }]) {
      expect(hasTextToSplit(given(change).slides[1])).toBe(false);
      expect(splitInto(given(change))).toBe(0);
    }
    // Any other line is text, also beside a break line and when it only looks like one.
    for (const body of ["Text.", "---\nText.", "Text.\n---", "----", "- - -"]) {
      expect(hasTextToSplit(given({ body }).slides[1])).toBe(true);
      expect(splitInto(given({ body }))).toBe(1);
    }
    expect(hasTextToSplit(made.slides[0])).toBe(false);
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
