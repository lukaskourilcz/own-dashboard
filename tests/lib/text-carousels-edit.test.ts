import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  addToLibrary,
  adjustPhoto,
  applyPhoto,
  canSplitAt,
  clearPhoto,
  copyFormat,
  createDeck,
  distributePhotos,
  findInDeck,
  inheritPhoto,
  insertTextSlide,
  makeDefaultStyle,
  mergeUp,
  mergeWithNext,
  moveOverflowOnward,
  moveSlideTo,
  pasteIntoSlide,
  removeFromLibrary,
  removeSlides,
  replaceInDeck,
  replaceInDeckCounted,
  resplitDeck,
  shiftSentence,
  splitSlideAt,
  styleSlides,
  updateSlide,
} from "@/lib/text-carousels/deck";
import { parseInline, plainText } from "@/lib/text-carousels/inline";
import { bodyHeight, bodyRoom, setBody, splitHeight } from "@/lib/text-carousels/layout";
import { metricsMeasureFor } from "@/lib/text-carousels/metrics";
import { DeckSchema, FORMAT_HEIGHTS, FORMATS, MAX_BODY_CHARS, MAX_LIBRARY, MAX_SLIDES, slidePhoto, textStyle, uploadPaths, type Deck, type Format, type Photo, type TextSlide } from "@/lib/text-carousels/model";
import { normalizeStoryText } from "@/lib/text-carousels/normalize";

const OWNER = "11111111-1111-4111-8111-111111111111";
const CAROUSEL = "0b7c2a43-5f0e-4b55-9d5a-2f4f8e0f1c11";
const upload = (n: number): Photo => ({ kind: "upload", path: `${OWNER}/${CAROUSEL}/00000000-0000-4000-8000-${String(n).padStart(12, "0")}.jpg`, focus: { x: 0.5, y: 0.5 } });

function story(): Deck {
  const text = ["První odstavec o vlaku.", "Druhý odstavec o lese.", "Třetí odstavec o sněhu.", "Čtvrtý odstavec o nádraží."].join("\n---\n");
  return createDeck({ text, title: "Vlak", subtitle: "Příběh", photo: upload(1) }, metricsMeasureFor).deck;
}

const ids = (deck: Deck) => deck.slides.map((slide) => slide.id);
const texts = (deck: Deck) => deck.slides.filter((slide): slide is TextSlide => slide.kind === "text");

describe("photos on slides", () => {
  it("starts the library with the first photo", () => {
    const deck = story();
    expect(deck.library).toEqual([upload(1)]);
    expect(deck.slides).toHaveLength(5);
  });

  it("puts a photo on every slide, clearing the slides' own choices", () => {
    const deck = applyPhoto(story(), upload(2), [story().slides[1].id]);
    const everywhere = applyPhoto({ ...deck, slides: deck.slides.map((slide, index) => (index === 1 ? { ...slide, photo: upload(3) } : slide)) }, upload(4), "all");
    expect(everywhere.photo).toEqual(upload(4));
    expect(everywhere.slides.every((slide) => slidePhoto(everywhere, slide)?.kind === "upload" && slidePhoto(everywhere, slide) === everywhere.photo)).toBe(true);
    expect(everywhere.library.map((photo) => (photo as Extract<Photo, { kind: "upload" }>).path.slice(-6))).toEqual(["01.jpg", "02.jpg", "04.jpg"]);
  });

  it("puts a photo on chosen slides only", () => {
    const deck = story();
    const [, second, , fourth] = ids(deck);
    const next = applyPhoto(deck, upload(2), [second, fourth]);
    expect(next.slides.map((slide) => (slidePhoto(next, slide) as Extract<Photo, { kind: "upload" }>).path.slice(-6))).toEqual(["01.jpg", "02.jpg", "01.jpg", "02.jpg", "01.jpg"]);
    expect(next.library).toHaveLength(2);
    expect(DeckSchema.parse(next)).toEqual(next);
  });

  it("takes the photo off chosen slides and gives them the carousel photo back", () => {
    const deck = story();
    const [first, second] = ids(deck);
    const bare = clearPhoto(deck, [first, second]);
    expect(slidePhoto(bare, bare.slides[0])).toBeNull();
    expect(slidePhoto(bare, bare.slides[2])).toEqual(upload(1));
    const back = inheritPhoto(bare, [first]);
    expect(slidePhoto(back, back.slides[0])).toEqual(upload(1));
    expect("photo" in back.slides[0]).toBe(false);
  });

  it("removes a photo from the library and from every slide showing it", () => {
    const deck = applyPhoto(story(), upload(2), [story().slides[2].id]);
    const withSecond = applyPhoto(deck, upload(2), [deck.slides[3].id]);
    const removed = removeFromLibrary(withSecond, upload(2));
    expect(removed.library).toEqual([upload(1)]);
    expect(removed.slides.every((slide) => slidePhoto(removed, slide) === removed.photo)).toBe(true);
    expect([...uploadPaths(removed)]).toEqual([(upload(1) as Extract<Photo, { kind: "upload" }>).path]);
  });

  it("deals the library's photos out over the slides in turn", () => {
    const deck = addToLibrary(story(), [upload(2), upload(3), upload(2)]);
    expect(deck.library).toHaveLength(3);
    const dealt = distributePhotos(deck);
    expect(dealt.slides.map((slide) => (slidePhoto(dealt, slide) as Extract<Photo, { kind: "upload" }>).path.slice(-6))).toEqual(["01.jpg", "02.jpg", "03.jpg", "01.jpg", "02.jpg"]);
    const some = distributePhotos(deck, [deck.slides[3].id, deck.slides[4].id]);
    expect((slidePhoto(some, some.slides[3]) as Extract<Photo, { kind: "upload" }>).path.slice(-6)).toBe("01.jpg");
    expect((slidePhoto(some, some.slides[4]) as Extract<Photo, { kind: "upload" }>).path.slice(-6)).toBe("02.jpg");
    expect(some.slides[0].photo).toBeUndefined();
  });

  it("keeps the library at its limit", () => {
    const many = Array.from({ length: MAX_LIBRARY + 5 }, (_, index) => upload(index + 10));
    expect(addToLibrary(story(), many).library).toHaveLength(MAX_LIBRARY);
  });

  it("adjusts a photo on one slide or everywhere it is shown", () => {
    const deck = story();
    const one = adjustPhoto(deck, deck.slides[1].id, { zoom: 1.5, darken: 0.3 }, "slide");
    expect(slidePhoto(one, one.slides[1])).toMatchObject({ zoom: 1.5, darken: 0.3 });
    expect(slidePhoto(one, one.slides[2])?.zoom).toBeUndefined();
    const all = adjustPhoto(one, one.slides[2].id, { gray: true, blur: 6 }, "everywhere");
    expect(all.photo).toMatchObject({ gray: true, blur: 6 });
    expect(slidePhoto(all, all.slides[1])).toMatchObject({ zoom: 1.5, gray: true, blur: 6 });
    expect(all.library[0]).toMatchObject({ gray: true, blur: 6 });
    expect(DeckSchema.parse(all)).toEqual(all);
  });
});

describe("formatting slides", () => {
  it("styles chosen text slides and returns a field to the carousel default", () => {
    const deck = story();
    const [, a, b] = ids(deck);
    const styled = styleSlides(deck, [a, b], { align: "center", textColor: "#ff0000" });
    expect(textStyle(styled, styled.slides[1]).align).toBe("center");
    expect(textStyle(styled, styled.slides[3]).align).toBe("justify");
    const reset = styleSlides(styled, [a], { align: undefined });
    expect(textStyle(reset, reset.slides[1]).align).toBe("justify");
    expect(textStyle(reset, reset.slides[1]).textColor).toBe("#ff0000");
    expect(DeckSchema.parse(reset)).toEqual(reset);
  });

  it("copies a slide's look to other slides of its kind", () => {
    const deck = story();
    const [cover, a, b, c] = ids(deck);
    const styled = { ...styleSlides(deck, [a], { bandColor: "#003366", lineHeight: 1.8 }), slides: styleSlides(deck, [a], { bandColor: "#003366", lineHeight: 1.8 }).slides.map((slide) => (slide.id === a ? { ...slide, size: 40, band: "top" as const } : slide)) };
    const copied = copyFormat(styled, a, [cover, b, c]);
    for (const slide of texts(copied).slice(1, 3)) {
      expect(slide.style).toEqual({ bandColor: "#003366", lineHeight: 1.8 });
      expect(slide.size).toBe(40);
      expect(slide.band).toBe("top");
    }
    expect(copied.slides[0]).toEqual(styled.slides[0]);
  });

  it("makes a slide's look the carousel default", () => {
    const deck = styleSlides(story(), [story().slides[1].id], {});
    const [, a, b] = ids(deck);
    const styled = styleSlides(styleSlides(deck, [a], { bodyFont: "inter", align: "left" }), [b], { align: "right", uppercase: true });
    const made = makeDefaultStyle(styled, a);
    expect(made.style.bodyFont).toBe("inter");
    expect(made.style.align).toBe("left");
    expect(texts(made)[0].style).toBeUndefined();
    expect(texts(made)[1].style).toEqual({ uppercase: true });
    expect(textStyle(made, made.slides[2]).align).toBe("left");
  });
});

describe("slides", () => {
  it("moves a slide to a position and removes several, keeping at least one", () => {
    const deck = story();
    const [cover, a, b] = ids(deck);
    expect(ids(moveSlideTo(deck, b, 0)).slice(0, 3)).toEqual([b, cover, a]);
    expect(ids(moveSlideTo(deck, cover, 99)).at(-1)).toBe(cover);
    expect(ids(removeSlides(deck, new Set([a, b])))).toHaveLength(3);
    expect(removeSlides(deck, new Set(ids(deck))).slides).toHaveLength(1);
  });

  it("splits a slide at the caret, carrying open marks and the slide's look", () => {
    const base = story();
    const id = base.slides[1].id;
    const deck: Deck = { ...base, slides: base.slides.map((slide) => (slide.id === id && slide.kind === "text" ? { ...slide, body: "Začátek **tučného textu, který pokračuje** dál.", style: { align: "left" as const } } : slide)) };
    const body = (deck.slides[1] as TextSlide).body;
    const { deck: split, id: newId } = splitSlideAt(deck, id, body.indexOf("který"));
    expect(newId).not.toBeNull();
    const [first, second] = texts(split);
    expect(first.body).toBe("Začátek **tučného textu,**");
    expect(second.body).toBe("**který pokračuje** dál.");
    expect(second.style).toEqual({ align: "left" });
    expect(split.slides[2].id).toBe(newId);
    expect(splitSlideAt(deck, id, 0).id).toBeNull();
  });

  it("merges a slide with the next one", () => {
    const deck = story();
    const merged = mergeWithNext(deck, deck.slides[1].id);
    expect(merged.slides).toHaveLength(4);
    expect(texts(merged)[0].body).toBe("První odstavec o vlaku.\nDruhý odstavec o lese.");
    expect(mergeWithNext(deck, deck.slides[0].id)).toBe(deck);
  });

  it("finds and replaces text across the slides", () => {
    const deck = story();
    expect(findInDeck(deck, "odstavec").map((match) => match.count)).toEqual([1, 1, 1, 1]);
    expect(findInDeck(deck, "VLAK", true)).toEqual([]);
    expect(findInDeck(deck, "vlak").map((match) => match.field)).toEqual(["title", "body"]);
    const replaced = replaceInDeck(deck, "odstavec", "kus $& textu");
    expect(texts(replaced)[0].body).toBe("První kus $& textu o vlaku.");
    const some = replaceInDeck(deck, "o", "0", false, [deck.slides[1].id]);
    expect(plainText(texts(some)[0].body)).toBe("První 0dstavec 0 vlaku.");
    expect(texts(some)[1].body).toBe("Druhý odstavec o lese.");
  });

  it("keeps the found word's capitals unless the case must match", () => {
    const deck = story();
    const cover = (value: Deck) => value.slides[0] as Extract<Deck["slides"][number], { kind: "cover" }>;
    const swapped = replaceInDeck(deck, "vlak", "rychlík");
    expect(cover(swapped).title).toBe("Rychlík");
    expect(texts(swapped)[0].body).toBe("První odstavec o rychlíku.");
    expect(cover(replaceInDeck({ ...deck, slides: [{ ...cover(deck), title: "VLAK" }, ...deck.slides.slice(1)] }, "vlak", "rychlík")).title).toBe("RYCHLÍK");
    expect(cover(replaceInDeck(deck, "Vlak", "rychlík", true)).title).toBe("rychlík");
  });

  it("leaves a field as it was when the replacement would make it longer than the field holds", () => {
    const deck = story();
    const [first, second] = texts(deck);
    // 1,769 characters with 30 matches: with the longer word the body would hold 2,039.
    const source = Array.from({ length: 30 }, (_, index) => `Vlak ${index + 10} projel údolím a zastavil u malé stanice pod lesem.`).join(" ");
    const title = "Jak jsme jeli vlakem přes hory a doly až k moři a potom zase zpátky domů";
    const quote = `${"Vlak jede dál a dál. ".repeat(9)}Vlak jede.`;
    expect([source.length, title.length, quote.length]).toEqual([1769, 72, 199]);
    const long = updateSlide(updateSlide(updateSlide(deck, first.id, { body: source }), deck.slides[0].id, { title }), second.id, { quote });
    const replaced = replaceInDeck(long, "vlak", "noční rychlík");
    // Before, the three fields came back cut at 2,000, 80 and 200 characters, their ends gone.
    expect(texts(replaced)[0].body).toBe(source);
    expect((replaced.slides[0] as Extract<Deck["slides"][number], { kind: "cover" }>).title).toBe(title);
    expect(texts(replaced)[1].quote).toBe(quote);
    // Fields with room are still replaced, also on a slide where another field was left alone.
    expect(texts(replaced)[0].quote).toBe("");
    const mixed = replaceInDeckCounted(updateSlide(long, second.id, { body: "Druhý odstavec o vlaku." }), "vlak", "noční rychlík");
    expect(bodies(mixed.deck)[1]).toBe("Druhý odstavec o noční rychlíku.");
    expect(texts(mixed.deck)[1].quote).toBe(quote);
    // The counts say what was done: one match replaced, 30 in the body, 10 in the quote and 1 in the title left.
    expect({ replaced: mixed.replaced, skipped: mixed.skipped }).toEqual({ replaced: 1, skipped: 41 });
    expect(replaceInDeckCounted(deck, "odstavec", "kus")).toMatchObject({ replaced: 4, skipped: 0 });
    expect(replaceInDeckCounted(deck, "", "kus")).toEqual({ deck, replaced: 0, skipped: 0 });
    expect(DeckSchema.safeParse(replaced).success).toBe(true);
    // A replacement that fits to the last character is made.
    const exact = updateSlide(deck, first.id, { body: `${"a".repeat(MAX_BODY_CHARS - 5)} vlak` });
    expect(texts(replaceInDeck(exact, "vlak", "trať"))[0].body.endsWith(" trať")).toBe(true);
    expect(texts(replaceInDeck(exact, "vlak", "vlaky"))[0].body.endsWith(" vlak")).toBe(true);
  });
});

/** Sentences about trains, numbered so that a lost or doubled one shows. */
const sentence = (index: number) => `Vlak ${index} projel údolím a zastavil u malé stanice pod lesem.`;
const paragraph = (from: number, count: number) => Array.from({ length: count }, (_, index) => sentence(from + index)).join(" ");
/** Three paragraphs of 14, 9 and 17 sentences, about 2,400 characters: some slides start inside a paragraph. */
const LONG = [paragraph(1, 14), paragraph(15, 9), paragraph(24, 17)].join("\n\n");
const make = (text: string, format: Format = "4:5") => createDeck({ text, title: "Vlak", subtitle: "", format }, metricsMeasureFor).deck;
const bodies = (deck: Deck) => texts(deck).map((slide) => slide.body);
const flags = (deck: Deck) => texts(deck).map((slide) => slide.continues === true);
/** The whole text of a deck on one line, a slide that continues a paragraph read as one with the slide before. */
const wholeText = (deck: Deck) => bodies(deck).join(" ").replace(/\s+/g, " ");
/** Characters other than spaces and the ones marks are written with: what a new split leaves in place. */
const counted = (text: string) => text.replace(/[\s*_~=]/g, "").length;
const heightOf = (deck: Deck, slide: TextSlide) => {
  const size = slide.size ?? deck.bodySize;
  const style = textStyle(deck, slide);
  return bodyHeight(setBody(slide.body, size, metricsMeasureFor, style), size, style.lineHeight);
};
const holdsAll = (deck: Deck) => texts(deck).every((slide) => heightOf(deck, slide) <= bodyRoom(slide, deck, metricsMeasureFor));

describe("splitting at the caret", () => {
  it("says why a slide cannot be split", () => {
    const deck = story();
    const [first] = texts(deck);
    expect(canSplitAt(deck, first.id, 6)).toBe("ok");
    expect(canSplitAt(deck, first.id, 0)).toBe("edge");
    expect(canSplitAt(deck, first.id, first.body.length)).toBe("edge");
    expect(canSplitAt(deck, deck.slides[0].id, 3)).toBe("edge");
    expect(canSplitAt(deck, "missing", 3)).toBe("edge");
    expect(splitSlideAt(deck, first.id, 0)).toEqual({ deck, id: null, reason: "edge" });
    const split = splitSlideAt(deck, first.id, 6);
    expect(split.id).not.toBeNull();
    expect(split.reason).toBeUndefined();
    let full = deck;
    while (full.slides.length < MAX_SLIDES) full = insertTextSlide(full, first.id, "Text.").deck;
    expect(canSplitAt(full, first.id, 6)).toBe("full");
    expect(splitSlideAt(full, first.id, 6)).toEqual({ deck: full, id: null, reason: "full" });
  });

  it("gives the same answer before the split as the split itself, at every caret", () => {
    const deck = make("  První věta o vlaku. Druhá věta o lese.\n\nTřetí věta o sněhu.  ");
    const [slide] = texts(deck);
    const padded = updateSlide(deck, slide.id, { body: `  ${slide.body}  ` });
    const counts = { ok: 0, edge: 0 };
    for (let offset = 0; offset <= slide.body.length + 4; offset += 1) {
      const check = canSplitAt(padded, slide.id, offset);
      const result = splitSlideAt(padded, slide.id, offset);
      expect(result.id === null).toBe(check !== "ok");
      expect(result.reason).toBe(check === "ok" ? undefined : check);
      if (check === "ok") counts.ok += 1;
      else if (check === "edge") counts.edge += 1;
    }
    // The body with two spaces at each end: carets in the spaces and at the very ends have nothing to split.
    expect(counts).toEqual({ ok: slide.body.length - 1, edge: 6 });
  });

  it("splits in front of a mark when the caret stands between its two characters", () => {
    const deck = make("Ráno bylo **velmi chladné** a šli jsme.");
    const [slide] = texts(deck);
    // Before: "Ráno bylo ***" and "***velmi chladné** a šli jsme.", stars shown on both slides.
    const opening = splitSlideAt(deck, slide.id, slide.body.indexOf("**") + 1);
    expect(bodies(opening.deck)).toEqual(["Ráno bylo", "**velmi chladné** a šli jsme."]);
    expect(bodies(mergeUp(opening.deck, opening.id as string).deck)).toEqual([slide.body]);
    // Before: "Ráno bylo **velmi chladné*" and "* a šli jsme."
    const closing = splitSlideAt(deck, slide.id, slide.body.indexOf("** a") + 1);
    expect(bodies(closing.deck)[0]).toBe("Ráno bylo **velmi chladné**");
    expect(bodies(closing.deck).map((body) => plainText(body))).toEqual(["Ráno bylo velmi chladné", " a šli jsme."]);
    expect(bodies(closing.deck)).toEqual(bodies(splitSlideAt(deck, slide.id, slide.body.indexOf("** a")).deck));
    // A caret between a backslash and the star it escapes: before, "Cena je 5 \" and "* 3 korun a dost."
    const escaped = make("Cena je 5 \\* 3 korun a dost.");
    const [priced] = texts(escaped);
    const cut = splitSlideAt(escaped, priced.id, priced.body.indexOf("\\*") + 1);
    expect(bodies(cut.deck)).toEqual(["Cena je 5", "\\* 3 korun a dost."]);
    expect(bodies(mergeUp(cut.deck, cut.id as string).deck)).toEqual([priced.body]);
    // The check before the split moves the caret the same way: inside the marks a body opens with there is no text before it.
    const led = make("**Tučný začátek** a dál.");
    expect(canSplitAt(led, texts(led)[0].id, 1)).toBe("edge");
    expect(splitSlideAt(led, texts(led)[0].id, 1)).toEqual({ deck: led, id: null, reason: "edge" });
  });

  it("splits cleanly at every caret of a text full of marks", () => {
    const body = "Ráno bylo **velmi chladné** *a jasné*, tak jsme __vyrazili **hned po snídani** a šli__ ~~pomalu~~ ==k řece==, cena 5 \\* 3.";
    const deck = make(body);
    const [slide] = texts(deck);
    expect(slide.body).toBe(body);
    // Spaces are left out: a split inside a word and the join after it put one there.
    const letters = (text: string) => plainText(text).replace(/\s+/g, "");
    const stats = { splits: 0, sameText: 0, rejoined: 0 };
    for (let offset = 0; offset <= body.length; offset += 1) {
      const split = splitSlideAt(deck, slide.id, offset);
      if (!split.id) continue;
      stats.splits += 1;
      // What a reader sees on the two slides is the text as it was: no mark shows and no letter is gone.
      if (bodies(split.deck).map(letters).join("") === letters(body)) stats.sameText += 1;
      if (letters(bodies(mergeUp(split.deck, split.id).deck)[0]) === letters(body)) stats.rejoined += 1;
    }
    // Measured: 119 of 121 carets, 108 before. The two left are the carets right after the star that opens the
    // italics and right before the one that closes them: the star added at the cut meets it and the two read as bold.
    expect(stats).toEqual({ splits: 121, sameText: 119, rejoined: 119 });
  });
});

describe("joining into the slide before", () => {
  it("joins a slide into the one before it and says where the caret goes", () => {
    const deck = story();
    const [first, second] = texts(deck);
    const merged = mergeUp(deck, second.id);
    expect(merged.id).toBe(first.id);
    expect(merged.deck.slides).toHaveLength(4);
    const body = texts(merged.deck)[0].body;
    expect(body).toBe(`${first.body}\n${second.body}`);
    expect(body.slice(merged.offset)).toBe(second.body);
    expect(merged.deck).toEqual(mergeWithNext(deck, first.id));
    expect(mergeUp(deck, first.id)).toEqual({ deck, id: null, offset: 0 });
    expect(mergeUp(deck, deck.slides[0].id)).toEqual({ deck, id: null, offset: 0 });
    expect(mergeUp(deck, "missing")).toEqual({ deck, id: null, offset: 0 });
  });

  it("puts the caret where a cut paragraph was cut, whatever formatting was open there", () => {
    const body = "Ráno bylo **velmi chladné** *a jasné*, tak jsme __vyrazili **hned po snídani** a šli__ ~~pomalu~~ ==k řece==.";
    const deck = make(body);
    const [slide] = texts(deck);
    let joins = 0;
    for (let offset = 0; offset < body.length; offset += 1) {
      if (body[offset] !== " ") continue;
      const split = splitSlideAt(deck, slide.id, offset);
      const merged = mergeUp(split.deck, split.id as string);
      expect(merged.id).toBe(slide.id);
      expect(bodies(merged.deck)).toEqual([body]);
      expect(merged.offset).toBe(offset + 1);
      joins += 1;
    }
    expect(joins).toBe(16);
  });

  it("does not join two slides that are too long for one body", () => {
    const deck = make("Krátký text.");
    const [slide] = texts(deck);
    const long = paragraph(1, 20);
    const two = insertTextSlide(updateSlide(deck, slide.id, { body: long }), slide.id, long);
    expect(long.length * 2).toBeGreaterThan(MAX_BODY_CHARS);
    expect(mergeUp(two.deck, two.id as string)).toEqual({ deck: two.deck, id: null, offset: 0, reason: "long" });
  });

  it("does not join two slides that both have a pull quote, so neither quote is lost", () => {
    const deck = story();
    const [first, second] = texts(deck);
    const quoted = updateSlide(updateSlide(deck, first.id, { quote: "Citát první" }), second.id, { quote: "Citát druhý" });
    // Before, the joined slide kept the first quote and the second one was nowhere in the carousel.
    expect(mergeUp(quoted, second.id)).toEqual({ deck: quoted, id: null, offset: 0, reason: "quotes" });
    expect(mergeWithNext(quoted, first.id)).toBe(quoted);
    // An empty slide that holds only a quote is not swallowed by the quoted slide above it.
    const added = insertTextSlide(quoted, first.id, "");
    const only = updateSlide(added.deck, added.id as string, { quote: "Jen velký citát" });
    expect(mergeUp(only, added.id as string)).toEqual({ deck: only, id: null, offset: 0, reason: "quotes" });
    // The last sentence of a quoted slide is not pulled up either: the slide would go, and its quote with it.
    expect(shiftSentence(quoted, first.id, "pull")).toEqual({ deck: quoted, moved: false, fits: true });
    // One quote between the two moves to the joined slide, from either side; spaces alone are no quote.
    const lower = mergeUp(updateSlide(quoted, first.id, { quote: "  " }), second.id);
    expect(lower.id).toBe(first.id);
    expect(texts(lower.deck)[0]).toMatchObject({ body: `${first.body}\n${second.body}`, quote: "Citát druhý" });
    const upper = mergeUp(updateSlide(quoted, second.id, { quote: "" }), second.id);
    expect(texts(upper.deck)[0].quote).toBe("Citát první");
    expect(upper.reason).toBeUndefined();
  });
});

describe("moving overflow onward", () => {
  /** A deck whose slides are all full to the brim: split at the usual size, then set in larger text. */
  const brimful = () => {
    const deck = make(Array.from({ length: 4 }, (_, index) => paragraph(index * 30 + 1, 30)).join("\n\n"));
    return { ...deck, bodySize: 44 };
  };

  it("leaves a deck alone when every slide holds its text", () => {
    const deck = make(LONG);
    expect(moveOverflowOnward(deck, metricsMeasureFor)).toEqual({ deck, moved: 0, truncated: false });
    expect(moveOverflowOnward(deck, metricsMeasureFor).deck).toBe(deck);
  });

  it("passes text on from slide to slide until every slide holds its text", () => {
    const deck = brimful();
    const [first] = texts(deck);
    // One more paragraph on the first slide: one step would only push the trouble to the second slide.
    const crowded = updateSlide(deck, first.id, { body: `${paragraph(900, 4)}\n${first.body}` });
    expect(holdsAll(crowded)).toBe(false);
    const { deck: fixed, moved, truncated } = moveOverflowOnward(crowded, metricsMeasureFor);
    expect(truncated).toBe(false);
    expect(moved).toBeGreaterThan(3);
    expect(holdsAll(fixed)).toBe(true);
    expect(wholeText(fixed)).toBe(wholeText(crowded));
    expect(texts(fixed).length).toBeGreaterThanOrEqual(texts(crowded).length);
    expect(texts(fixed).every((slide) => slide.body.length <= MAX_BODY_CHARS)).toBe(true);
    expect(DeckSchema.safeParse(fixed).success).toBe(true);
    expect(moveOverflowOnward(fixed, metricsMeasureFor)).toEqual({ deck: fixed, moved: 0, truncated: false });
  });

  it("starts at the slide it is given", () => {
    const deck = brimful();
    const [first, second] = texts(deck);
    const crowded = updateSlide(updateSlide(deck, first.id, { body: `${paragraph(900, 4)}\n${first.body}` }), second.id, { body: `${paragraph(950, 4)}\n${second.body}` });
    const { deck: fixed, moved } = moveOverflowOnward(crowded, metricsMeasureFor, second.id);
    expect(moved).toBeGreaterThan(0);
    expect(texts(fixed)[0].body).toBe(texts(crowded)[0].body);
    expect(wholeText(fixed)).toBe(wholeText(crowded));
    expect(holdsAll({ ...fixed, slides: fixed.slides.filter((slide) => slide.id !== first.id) })).toBe(true);
  });

  it("says so when the carousel is full and loses no text", () => {
    let deck = make(LONG);
    const [first] = texts(deck);
    while (deck.slides.length < MAX_SLIDES) deck = insertTextSlide(deck, deck.slides[deck.slides.length - 1].id, "Krátký text.").deck;
    const last = texts(deck)[texts(deck).length - 1];
    const crowded = updateSlide(deck, last.id, { body: paragraph(1, 28) });
    expect(holdsAll(crowded)).toBe(false);
    const { deck: stuck, moved, truncated } = moveOverflowOnward(crowded, metricsMeasureFor);
    expect({ moved, truncated }).toEqual({ moved: 0, truncated: true });
    expect(stuck).toBe(crowded);
    // Overflow further up still moves on, into the slides that have room.
    const early = updateSlide(deck, first.id, { body: `${texts(deck)[0].body} ${paragraph(900, 12)}` });
    const result = moveOverflowOnward(early, metricsMeasureFor);
    expect(result.truncated).toBe(false);
    expect(result.deck.slides).toHaveLength(MAX_SLIDES);
    expect(wholeText(result.deck)).toBe(wholeText(early));
    expect(holdsAll(result.deck)).toBe(true);
  });
});

describe("moving a sentence to the next slide and back", () => {
  const two = () => make("První věta o vlaku. Druhá věta o lese. Třetí věta o sněhu.\n---\nČtvrtá věta o nádraží. Pátá věta o moři.");

  it("pushes the last sentence on and pulls it back", () => {
    const deck = two();
    const [a] = texts(deck);
    const pushed = shiftSentence(deck, a.id, "push");
    expect(pushed).toMatchObject({ moved: true, fits: true });
    expect(bodies(pushed.deck)).toEqual(["První věta o vlaku. Druhá věta o lese.", "Třetí věta o sněhu.\nČtvrtá věta o nádraží. Pátá věta o moři."]);
    expect(flags(pushed.deck)).toEqual([false, true]);
    const pulled = shiftSentence(pushed.deck, a.id, "pull");
    expect(pulled.moved).toBe(true);
    expect(bodies(pulled.deck)).toEqual(bodies(deck));
    expect(flags(pulled.deck)).toEqual([false, false]);
  });

  it("pulls a whole paragraph as a paragraph and a cut one as its continuation", () => {
    const deck = two();
    const [a] = texts(deck);
    const pulled = shiftSentence(deck, a.id, "pull");
    expect(bodies(pulled.deck)).toEqual(["První věta o vlaku. Druhá věta o lese. Třetí věta o sněhu.\nČtvrtá věta o nádraží.", "Pátá věta o moři."]);
    expect(flags(pulled.deck)).toEqual([false, true]);
    // The next slide now continues the paragraph, so its sentence joins it after a space, and the slide goes.
    const again = shiftSentence(pulled.deck, a.id, "pull");
    expect(bodies(again.deck)).toEqual(["První věta o vlaku. Druhá věta o lese. Třetí věta o sněhu.\nČtvrtá věta o nádraží. Pátá věta o moři."]);
    expect(again.deck.slides).toHaveLength(2);
    expect(shiftSentence(again.deck, a.id, "pull")).toEqual({ deck: again.deck, moved: false, fits: true });
  });

  it("adds a slide with the same look when the last slide pushes a sentence", () => {
    const deck = two();
    const [, b] = texts(deck);
    const styled = updateSlide(deck, b.id, { style: { align: "left" as const }, size: 30, band: "top" as const });
    const pushed = shiftSentence(styled, b.id, "push");
    expect(bodies(pushed.deck)).toEqual([bodies(deck)[0], "Čtvrtá věta o nádraží.", "Pátá věta o moři."]);
    expect(texts(pushed.deck)[2]).toMatchObject({ style: { align: "left" }, size: 30, band: "top", continues: true });
    expect(pushed.deck.slides).toHaveLength(4);
    // A slide with one sentence keeps it.
    const single = texts(pushed.deck)[2];
    expect(shiftSentence(pushed.deck, single.id, "push")).toEqual({ deck: pushed.deck, moved: false, fits: true });
    expect(shiftSentence(pushed.deck, single.id, "pull")).toEqual({ deck: pushed.deck, moved: false, fits: true });
    expect(shiftSentence(deck, deck.slides[0].id, "push").moved).toBe(false);
  });

  it("closes formatting on the one slide and opens it again on the other", () => {
    const body = "Ráno bylo **chladno. Potom vyšlo slunce** a bylo teplo.";
    const deck = make(body);
    const [slide] = texts(deck);
    const pushed = shiftSentence(deck, slide.id, "push");
    expect(bodies(pushed.deck)).toEqual(["Ráno bylo **chladno.**", "**Potom vyšlo slunce** a bylo teplo."]);
    expect(bodies(shiftSentence(pushed.deck, slide.id, "pull").deck)).toEqual([body]);
  });

  it("gives every slide of a story its sentence back", () => {
    const counts = { slides: 0, pushes: 0, same: 0 };
    const longer = [paragraph(1, 23), paragraph(24, 31), paragraph(55, 12), paragraph(67, 40)].join("\n\n");
    for (const format of FORMATS) {
      for (const deck of [make(LONG, format), make(longer, format)]) {
        for (const slide of texts(deck).slice(0, -1)) {
          counts.slides += 1;
          const pushed = shiftSentence(deck, slide.id, "push");
          if (!pushed.moved) continue;
          counts.pushes += 1;
          expect(wholeText(pushed.deck)).toBe(wholeText(deck));
          const back = shiftSentence(pushed.deck, slide.id, "pull");
          if (JSON.stringify(bodies(back.deck)) === JSON.stringify(bodies(deck)) && JSON.stringify(flags(back.deck)) === JSON.stringify(flags(deck))) counts.same += 1;
        }
      }
    }
    // 33 slides in six decks: every one gave its last sentence away and got the same text and flags back.
    expect(counts.slides).toBeGreaterThan(25);
    expect(counts).toMatchObject({ pushes: counts.slides, same: counts.slides });
  });

  it("tells when the slide that took the sentence no longer holds its text", () => {
    const deck = { ...make(LONG), bodySize: 44 };
    const [first] = texts(deck);
    let current = deck;
    let pulls = 0;
    for (let guard = 0; guard < 40; guard += 1) {
      const pulled = shiftSentence(current, first.id, "pull", metricsMeasureFor);
      if (!pulled.moved) break;
      current = pulled.deck;
      pulls += 1;
      const slide = texts(current)[0];
      expect(pulled.fits).toBe(heightOf(current, slide) <= bodyRoom(slide, current, metricsMeasureFor));
      if (!pulled.fits) break;
    }
    expect(pulls).toBeGreaterThan(1);
    expect(holdsAll(current)).toBe(false);
    expect(wholeText(current)).toBe(wholeText(deck));
  });
});

describe("pasting into a slide", () => {
  const paste = (deck: Deck, id: string, start: number, end: number, text: string) => pasteIntoSlide(deck, id, start, end, text, metricsMeasureFor);
  /** The text from the start of the slide that was pasted into up to the caret, and from the caret on. */
  const aroundCaret = (deck: Deck, firstId: string, caret: { slideId: string; offset: number }) => {
    const list = texts(deck);
    const from = list.findIndex((slide) => slide.id === firstId);
    const at = list.findIndex((slide) => slide.id === caret.slideId);
    const upTo = [...list.slice(from, at).map((slide) => slide.body), list[at].body.slice(0, caret.offset)].join(" ");
    return { upTo, after: [list[at].body.slice(caret.offset), ...list.slice(at + 1).map((slide) => slide.body)].join(" ") };
  };
  /** The paragraphs of text slides in order, a slide that continues a paragraph read as one with the slide before it. */
  const paragraphsOf = (slides: Array<Pick<TextSlide, "body" | "continues">>) => {
    const paragraphs: string[] = [];
    for (const slide of slides) {
      const lines = slide.body.split("\n").map((line) => line.trim()).filter(Boolean);
      if (slide.continues && paragraphs.length && lines.length) paragraphs[paragraphs.length - 1] += ` ${lines.shift()}`;
      paragraphs.push(...lines);
    }
    return paragraphs.map((line) => line.replace(/\s+/g, " "));
  };

  it("keeps a short paste on the slide and puts the caret after it", () => {
    const deck = story();
    const [slide] = texts(deck);
    const at = slide.body.indexOf("o vlaku");
    const result = paste(deck, slide.id, at, at, "krátký a tichý ");
    expect(result).toMatchObject({ added: 0, truncated: false, caret: { slideId: slide.id, offset: at + "krátký a tichý ".length } });
    expect(texts(result.deck)[0].body).toBe("První odstavec krátký a tichý o vlaku.");
    expect(result.deck.slides).toHaveLength(deck.slides.length);
    // A selection is replaced.
    const swapped = paste(deck, slide.id, 0, "První".length, "Poslední");
    expect(texts(swapped.deck)[0].body).toBe("Poslední odstavec o vlaku.");
    expect(swapped.caret.offset).toBe("Poslední".length);
    // The space the clipboard carried at its edge joins the words, and is not doubled where one stands already.
    const spaced = paste(deck, slide.id, "První".length, "První".length, " dlouhý ");
    expect(texts(spaced.deck)[0].body).toBe("První dlouhý odstavec o vlaku.");
    expect(spaced.caret.offset).toBe("První dlouhý".length);
    expect(paste(deck, slide.id, 3, 3, "  \n ")).toEqual({ deck, added: 0, truncated: false, caret: { slideId: slide.id, offset: 3 } });
    expect(paste(deck, deck.slides[0].id, 0, 0, "Text.").deck).toBe(deck);
  });

  it("cleans the pasted text the way a new story is cleaned", () => {
    const deck = story();
    const [slide] = texts(deck);
    const raw = "Vlak   přijel v 5 hodin...\n\n\nPotom   odjel.";
    const result = paste(deck, slide.id, slide.body.length, slide.body.length, `\n${raw}`);
    expect(texts(result.deck)[0].body).toBe(`${slide.body}\n${normalizeStoryText(raw).join("\n")}`);
    expect(result.added).toBe(0);
  });

  it("spreads a long paste over new slides that look like this one", () => {
    const deck = story();
    const [slide, following] = texts(deck);
    const styled = updateSlide(deck, slide.id, { style: { align: "left" as const }, band: "top" as const });
    const at = slide.body.indexOf(" o vlaku");
    const result = paste(styled, slide.id, at, at, ` a dlouhý příběh. ${LONG}`);
    expect(result.truncated).toBe(false);
    expect(result.added).toBeGreaterThanOrEqual(3);
    expect(result.deck.slides).toHaveLength(styled.slides.length + result.added);
    const list = texts(result.deck);
    const mine = list.slice(0, result.added + 1);
    expect(mine[0].id).toBe(slide.id);
    expect(list[result.added + 1].id).toBe(following.id);
    expect(mine.every((item) => item.band === "top" && item.style?.align === "left")).toBe(true);
    expect(mine.map((item) => item.body).join(" ").replace(/\s+/g, " ")).toBe(`První odstavec a dlouhý příběh. ${LONG.replace(/\s+/g, " ")} o vlaku.`);
    const limit = splitHeight(FORMAT_HEIGHTS["4:5"]);
    expect(mine.every((item) => heightOf(result.deck, item) <= limit)).toBe(true);
    expect(DeckSchema.safeParse(result.deck).success).toBe(true);
    // The caret stands after the pasted text: before the words that followed the caret.
    const { upTo, after } = aroundCaret(result.deck, slide.id, result.caret);
    expect(counted(upTo)).toBe(counted(`První odstavec a dlouhý příběh. ${LONG}`));
    expect(after.trim().startsWith("o vlaku.")).toBe(true);
  });

  it("starts a new slide at a forced break in the pasted text", () => {
    const deck = story();
    const [slide] = texts(deck);
    const result = paste(deck, slide.id, slide.body.length, slide.body.length, "\nDruhá část.\n---\nTřetí část.");
    expect(result).toMatchObject({ added: 1, truncated: false });
    expect(bodies(result.deck).slice(0, 2)).toEqual([`${slide.body}\nDruhá část.`, "Třetí část."]);
    expect(result.caret).toEqual({ slideId: texts(result.deck)[1].id, offset: "Třetí část.".length });
  });

  it("puts the caret right after a paste that brought headings or forced breaks", () => {
    const deck = make("Začátek příběhu o vlaku. Konec příběhu o lese.");
    const [slide] = texts(deck);
    const at = slide.body.indexOf(" Konec");
    /** The text from the caret to the end of its slide. */
    const afterCaret = (text: string) => {
      const result = paste(deck, slide.id, at, at, text);
      return { added: result.added, after: texts(result.deck).find((item) => item.id === result.caret.slideId)?.body.slice(result.caret.offset) };
    };
    // Before, the three dashes of every break were counted as text: the caret stood 3, 3 and 6 characters too far.
    expect(afterCaret(" Nový odstavec o řece.\n\n# Druhá část")).toEqual({ added: 1, after: " Konec příběhu o lese." });
    expect(afterCaret(" Nový odstavec o řece.\n---\nDruhá část.")).toEqual({ added: 1, after: " Konec příběhu o lese." });
    expect(afterCaret(" Nový odstavec o řece.\n---\nDruhá část.\n---\nTřetí část.")).toEqual({ added: 2, after: " Konec příběhu o lese." });
  });

  it("puts the caret after an emoji, an escaped mark and the closing marks of a paste that flows on", () => {
    const deck = make("Začátek příběhu o vlaku. Konec příběhu o lese.");
    const [slide] = texts(deck);
    const at = slide.body.indexOf(" Konec");
    const afterCaret = (text: string) => {
      const result = paste(deck, slide.id, at, at, text);
      expect(result.added).toBeGreaterThan(0);
      return texts(result.deck).find((item) => item.id === result.caret.slideId)?.body.slice(result.caret.offset);
    };
    // Before, the caret stood between the two halves of the emoji.
    expect(afterCaret(` ${paragraph(1, 40)} Bylo to krásné ráno \u{1F642}`)).toBe(" Konec příběhu o lese.");
    // Before, three emoji put it three characters short: "a tic|hé."
    expect(afterCaret(` ${paragraph(1, 40)} Ráno \u{1F642} bylo \u{1F682} krásné \u{1F332} a tiché.`)).toBe(" Konec příběhu o lese.");
    // Before, it stood in front of the closing stars, and between a backslash and the star it escapes.
    expect(afterCaret(` ${paragraph(1, 40)} A pak **přišla zima.**`)).toBe(" Konec příběhu o lese.");
    expect(afterCaret(` ${paragraph(1, 40)} A pak řekl: „Je nás 5 lidí.“\\*\\*`)).toBe(" Konec příběhu o lese.");
  });

  it("puts the caret right after pastes of every kind, short and long, at three places of a slide", () => {
    const deck = make("Začátek příběhu o vlaku. Konec příběhu o lese.");
    const [slide] = texts(deck);
    const places = [slide.body.indexOf(" "), slide.body.indexOf(" Konec"), slide.body.lastIndexOf(" ")];
    const leads = ["", `${paragraph(1, 40)} `, `${paragraph(1, 12)}\n\n`];
    const ends = [
      "Nový odstavec o řece.\n\n# Druhá část",
      "Nový odstavec o řece.\n---\nDruhá část.",
      "Nový odstavec o řece.\n---\nDruhá část.\n---\nTřetí část.",
      "Bylo to krásné ráno \u{1F642}",
      "Ráno \u{1F642} bylo \u{1F682} krásné \u{1F332} a tiché.",
      "A pak **přišla zima.**",
      "A pak řekl: „Je nás 5 lidí.“\\*\\*",
      "Vzali jsme:\n- chleba\n- čaj",
      "Obyčejná věta na konec.",
    ];
    const stats = { pastes: 0, flowed: 0, caretRight: 0 };
    for (const at of places) {
      for (const lead of leads) {
        for (const end of ends) {
          const result = paste(deck, slide.id, at, at, ` ${lead}${end}`);
          stats.pastes += 1;
          if (result.added > 0) stats.flowed += 1;
          // The caret is right when the text that followed it before the paste follows it now.
          const { after } = aroundCaret(result.deck, slide.id, result.caret);
          if (after.startsWith(slide.body.slice(at))) stats.caretRight += 1;
        }
      }
    }
    // Measured: 81 pastes, 45 of them flowed on, the caret right in every one. Before, it was right in 42: in the
    // 36 that stayed on the slide and in 6 of the 45 that flowed on.
    expect(stats).toEqual({ pastes: 81, flowed: 45, caretRight: 81 });
    // About a second alone; the whole suite runs many files at once.
  }, 30_000);

  it("keeps formatting paired when paragraphs land inside a formatted run", () => {
    const deck = make("Ráno bylo **velmi chladné a jasné** a šli jsme.");
    const [slide] = texts(deck);
    const at = slide.body.indexOf(" chladné");
    const result = paste(deck, slide.id, at, at, " tiché.\nVlak přijel včas.\nBylo");
    const [body] = bodies(result.deck);
    expect(body).toBe("Ráno bylo **velmi tiché.**\nVlak přijel včas.\n**Bylo chladné a jasné** a šli jsme.");
    for (const line of body.split("\n")) expect(parseInline(line).map((run) => run.text).join("")).not.toContain("*");
    // One paragraph pasted into the run stays in it.
    expect(bodies(paste(deck, slide.id, at, at, " tiché a").deck)).toEqual(["Ráno bylo **velmi tiché a chladné a jasné** a šli jsme."]);
  });

  it("carries the text and the caret over the split wherever the paste lands", () => {
    const stats = { pastes: 0, kept: 0, caretRight: 0, tooTall: 0, invalid: 0, added: 0 };
    const pasted = [paragraph(100, 6), paragraph(200, 6)].join("\n\n");
    for (const format of FORMATS) {
      const deck = make(LONG, format);
      const limit = splitHeight(FORMAT_HEIGHTS[format]);
      const slide = texts(deck)[1];
      for (let offset = 0; offset <= slide.body.length; offset += 1) {
        if (offset > 0 && offset < slide.body.length && slide.body[offset] !== " ") continue;
        const result = paste(deck, slide.id, offset, offset, `${offset ? " " : ""}${pasted}${offset < slide.body.length ? " " : ""}`);
        stats.pastes += 1;
        stats.added += result.added;
        const upToCaret = `${slide.body.slice(0, offset)} ${pasted}`;
        const mine = texts(result.deck).slice(1, 2 + result.added);
        if (counted(mine.map((item) => item.body).join(" ")) === counted(`${upToCaret} ${slide.body.slice(offset)}`) && wholeText(result.deck).includes(sentence(205))) stats.kept += 1;
        if (counted(aroundCaret(result.deck, slide.id, result.caret).upTo) === counted(upToCaret)) stats.caretRight += 1;
        if (mine.some((item) => heightOf(result.deck, item) > limit)) stats.tooTall += 1;
        if (!DeckSchema.safeParse(result.deck).success || result.truncated) stats.invalid += 1;
      }
    }
    // Measured: 363 pastes that added 492 slides, the text whole and the caret right in every one.
    expect(stats.pastes).toBeGreaterThan(250);
    expect(stats).toMatchObject({ kept: stats.pastes, caretRight: stats.pastes, tooTall: 0, invalid: 0 });
    expect(stats.added).toBeGreaterThanOrEqual(stats.pastes);
    // About two seconds alone; the whole suite runs many files at once, where five seconds are not enough.
  }, 30_000);

  it("keeps the slide's own text and as much of the paste as fits when the carousel is full", () => {
    let deck = make(LONG);
    while (deck.slides.length < MAX_SLIDES - 1) deck = insertTextSlide(deck, deck.slides[deck.slides.length - 1].id, "Krátký text.").deck;
    const slide = texts(deck)[0];
    const at = slide.body.indexOf(" ", 60);
    const story = Array.from({ length: 6 }, (_, index) => paragraph(500 + index * 10, 10)).join("\n\n");
    const result = paste(deck, slide.id, at, at, ` ${story} `);
    expect(result.truncated).toBe(true);
    expect(result.added).toBe(1);
    expect(result.deck.slides).toHaveLength(MAX_SLIDES);
    const mine = texts(result.deck).slice(0, 2).map((item) => item.body).join(" ").replace(/\s+/g, " ");
    // The text before the caret, whole sentences of the paste from its start, then the text after the caret.
    expect(mine.startsWith(`${slide.body.slice(0, at)} ${sentence(500)}`)).toBe(true);
    expect(mine.endsWith(slide.body.slice(at).replace(/\s+/g, " "))).toBe(true);
    const kept = mine.slice(at + 1, mine.length - slide.body.slice(at).length);
    expect(story.replace(/\s+/g, " ").startsWith(kept)).toBe(true);
    expect(kept).toMatch(/pod lesem\.$/u);
    expect(kept.length).toBeGreaterThan(600);
    expect(holdsAll(result.deck)).toBe(true);
    expect(DeckSchema.safeParse(result.deck).success).toBe(true);
    const { upTo, after } = aroundCaret(result.deck, slide.id, result.caret);
    expect(counted(upTo)).toBe(counted(`${slide.body.slice(0, at)}${kept}`));
    expect(counted(after)).toBe(counted(texts(result.deck).slice(0, 2).map((item) => item.body).join("")) - counted(upTo) + counted(texts(result.deck).slice(2).map((item) => item.body).join("")));
    // With no slide to add and no room on this one, nothing is pasted and nothing is lost.
    const full = insertTextSlide(deck, deck.slides[deck.slides.length - 1].id, "Krátký text.").deck;
    const crowded = updateSlide(full, slide.id, { body: paragraph(1, 24) });
    const none = paste(crowded, slide.id, 10, 10, story);
    expect(none).toEqual({ deck: crowded, added: 0, truncated: true, caret: { slideId: slide.id, offset: 10 } });
  });

  it("leaves no line of dashes behind when a paste is cut off right at a forced break", () => {
    let deck = make("Začátek příběhu o vlaku. Konec příběhu o lese.");
    while (deck.slides.length < MAX_SLIDES - 1) deck = insertTextSlide(deck, deck.slides[deck.slides.length - 1].id, "Krátký text.").deck;
    const [slide] = texts(deck);
    const at = slide.body.indexOf(" Konec");
    const stats = { pastes: 0, cut: 0, dashes: 0, caretRight: 0 };
    // 20, 21 and 22 sentences before the break fill the one slide that can be added, so the paste ends at the break.
    for (const before of [10, 20, 21, 22]) {
      for (const breakLine of ["---", "# Druhá část"]) {
        const result = paste(deck, slide.id, at, at, ` ${paragraph(1, before)}\n${breakLine}\n${paragraph(100, 40)}`);
        const mine = texts(result.deck).slice(0, 1 + result.added).map((item) => item.body);
        stats.pastes += 1;
        if (result.truncated) stats.cut += 1;
        // Before, the slide's own text followed three dashes on one line: "--- Konec příběhu o lese."
        if (mine.join("\n").includes("---")) stats.dashes += 1;
        if (aroundCaret(result.deck, slide.id, result.caret).after.startsWith(" Konec příběhu o lese.")) stats.caretRight += 1;
        expect(result.deck.slides).toHaveLength(MAX_SLIDES);
        expect(mine.join(" ").endsWith(" Konec příběhu o lese.")).toBe(true);
        expect(mine.join(" ")).toContain(sentence(before < 21 ? before : 20));
        expect(DeckSchema.safeParse(result.deck).success).toBe(true);
      }
    }
    // Measured: all 8 pastes are cut off, none leaves dashes and the caret is right in each. Before, 6 left dashes.
    expect(stats).toEqual({ pastes: 8, cut: 8, dashes: 0, caretRight: 8 });
  }, 30_000);

  it("keeps a paragraph one paragraph when a paste into its middle flows on to new slides", () => {
    // Twelve sentences in one paragraph, on two slides at 44 px in a square.
    const deck = createDeck({ text: paragraph(1, 12), title: "Vlak", subtitle: "", size: 44, format: "1:1" }, metricsMeasureFor).deck;
    expect(flags(deck)).toEqual([false, true]);
    const [first, second] = texts(deck);
    const more = ` A k tomu ještě ${paragraph(200, 6)}`;
    const inFirst = first.body.lastIndexOf(" Vlak");
    const a = paste(deck, first.id, inFirst, inFirst, more);
    expect(a.added).toBe(2);
    expect(flags(a.deck)).toEqual([false, true, true, true]);
    const inSecond = second.body.indexOf(" ", 30);
    const b = paste(deck, second.id, inSecond, inSecond, more);
    expect(b.added).toBe(2);
    expect(flags(b.deck)).toEqual([false, true, true, true]);
    // A new split gives the one paragraph back: one slide starts a paragraph and no body holds a line break.
    for (const result of [a, b]) {
      const again = resplitDeck(result.deck, metricsMeasureFor).deck;
      expect(flags(again).filter((flag) => !flag)).toHaveLength(1);
      expect(bodies(again).some((body) => body.includes("\n"))).toBe(false);
      expect(wholeText(again)).toBe(wholeText(result.deck));
    }
    // The same at every space of both slides.
    const sweep = { pastes: 0, flowed: 0, oneParagraph: 0 };
    for (const slide of [first, second]) {
      for (let offset = 1; offset < slide.body.length; offset += 1) {
        if (slide.body[offset] !== " ") continue;
        const result = paste(deck, slide.id, offset, offset, more);
        sweep.pastes += 1;
        if (result.added > 0) sweep.flowed += 1;
        if (flags(result.deck).filter((flag) => !flag).length === 1) sweep.oneParagraph += 1;
      }
    }
    // Measured: 130 pastes and every one flowed on. Before, 34 of them left the paragraph in two.
    expect(sweep).toEqual({ pastes: 130, flowed: 130, oneParagraph: 130 });
    // About three seconds alone; the whole suite runs many files at once.
  }, 30_000);

  it("keeps a paragraph one paragraph when several paragraphs are pasted into it", () => {
    const hike = fs.readFileSync(path.join(__dirname, "../fixtures/text-carousels/hike-story.txt"), "utf8").trim();
    const pasted = " Cestou jsme potkali starou paní s košíkem hub. Povídala nám o lese a o tom, kde rostou hřiby.\n\nPotom jsme šli dál po pěšině podél potoka. Voda byla studená a čistá a u břehu stál starý mlýn s rozbitým kolem. Mlynář tam už dávno nebydlí, ale někdo se o zahradu pořád stará. Na plotě viselo prádlo a z komína se kouřilo. Chvíli jsme stáli a dívali se, jak se kolo pomalu otáčí. Pak jsme přešli lávku a vydali se dál do kopce, kde cesta mizela mezi smrky a kde už bylo slyšet vodopád.";
    /** The paragraphs the paste should leave: the old ones with the pasted text put in at the caret. */
    const spliced = (list: TextSlide[], id: string, at: number) => paragraphsOf(list.map((item) => (item.id === id ? { ...item, body: `${item.body.slice(0, at)}${pasted}${item.body.slice(at)}` } : item)));
    const deck = createDeck({ text: hike, title: "Noční vlak", subtitle: "", size: 44, format: "1:1" }, metricsMeasureFor).deck;
    const list = texts(deck);
    // The first slide whose last paragraph runs on to the next slide, and that next slide.
    const follower = list.find((item) => item.continues) as TextSlide;
    const slide = list[list.indexOf(follower) - 1];
    // Past the middle of the slide, so less than half of its paragraph is kept after the pasted text.
    const at = slide.body.indexOf(" se Tomáš.");
    expect(at).toBeGreaterThan(slide.body.length / 2);
    const result = paste(deck, slide.id, at, at, pasted);
    expect(result.added).toBeGreaterThan(0);
    // Before, the next slide lost its flag here: the end of the paragraph it continues read as a new paragraph.
    expect(texts(result.deck).find((item) => item.id === follower.id)?.continues).toBe(true);
    expect(paragraphsOf(texts(result.deck))).toEqual(spliced(list, slide.id, at));
    // The same at every fourth space of every slide, in the three formats.
    const sweep = { pastes: 0, flowed: 0, spliced: 0, flagLost: 0 };
    for (const format of FORMATS) {
      const made = createDeck({ text: hike, title: "Noční vlak", subtitle: "", size: 44, format }, metricsMeasureFor).deck;
      const before = texts(made);
      for (const item of before) {
        let spaces = 0;
        for (let offset = 1; offset < item.body.length - 1; offset += 1) {
          if (item.body[offset] !== " ") continue;
          spaces += 1;
          if (spaces % 4 !== 1) continue;
          const after = paste(made, item.id, offset, offset, pasted);
          sweep.pastes += 1;
          if (after.added > 0) sweep.flowed += 1;
          if (JSON.stringify(paragraphsOf(texts(after.deck))) === JSON.stringify(spliced(before, item.id, offset))) sweep.spliced += 1;
          const now = new Map(texts(after.deck).map((kept) => [kept.id, kept.continues === true]));
          if (before.some((kept) => kept.continues && !now.get(kept.id))) sweep.flagLost += 1;
        }
      }
    }
    // Measured: 376 pastes, every one flowed on and left the old paragraphs with the pasted text put in. Before, 72
    // of them took the flag from a slide that had it.
    expect(sweep.pastes).toBeGreaterThan(300);
    expect(sweep.flowed).toBeGreaterThan(300);
    expect(sweep).toMatchObject({ spliced: sweep.pastes, flagLost: 0 });
    // About a second alone; the whole suite runs many files at once.
  }, 30_000);

  it("drops the flags that a paste makes untrue and keeps the others", () => {
    const deck = make(paragraph(1, 30));
    expect(flags(deck).slice(0, 3)).toEqual([false, true, true]);
    const [first, second] = texts(deck);
    // Words pasted inside the paragraph: the slide still continues it and the next one still continues this one.
    const inside = paste(deck, second.id, second.body.indexOf(" ", 40), second.body.indexOf(" ", 40), " opravdu");
    expect(flags(inside.deck)).toEqual(flags(deck));
    // A new paragraph pasted at the end of a slide: the next slide no longer continues its last paragraph.
    const atEnd = paste(deck, first.id, first.body.length, first.body.length, "\nNový odstavec o lese.");
    expect(flags(atEnd.deck).slice(0, 3)).toEqual([false, false, true]);
    // A new paragraph pasted at the start of a continuing slide: it no longer starts inside a paragraph.
    const atStart = paste(deck, second.id, 0, 0, "Nový odstavec o lese.\n");
    expect(flags(atStart.deck).slice(0, 3)).toEqual([false, false, true]);
  });

  it("reads a paste at the very start or the very end of a slide by the paragraph it leaves there", () => {
    const deck = make(paragraph(1, 30));
    expect(flags(deck).slice(0, 3)).toEqual([false, true, true]);
    const [, second, third] = texts(deck);
    const two = "První nový odstavec o lese.\nDruhý nový odstavec o řece a o mlýně, který stojí pod kopcem u staré lávky.";
    /** The flags of the pasted slide and of the slide after it, after a paste over `start` to `end` of a body. */
    const flagsAfter = (from: Deck, start: number, end: number, text: string) => {
      const list = texts(paste(from, second.id, start, end, text).deck);
      return [second.id, third.id].map((id) => list.find((item) => item.id === id)?.continues === true);
    };
    const length = second.body.length;
    // Paragraphs pasted after the first word and before the last one: the slide still starts with its old paragraph
    // and the next slide still continues the end of it. Before, the first paste took the slide's flag and the second
    // the next slide's.
    const firstSpace = second.body.indexOf(" ");
    const lastSpace = second.body.lastIndexOf(" ");
    expect(flagsAfter(deck, firstSpace, firstSpace, ` ${two} `)).toEqual([true, true]);
    expect(flagsAfter(deck, lastSpace, lastSpace, ` ${two} `)).toEqual([true, true]);
    // The same paragraphs in place of everything between the first word and the last. Before, both flags were lost.
    expect(flagsAfter(deck, firstSpace, lastSpace, ` ${two} `)).toEqual([true, true]);
    // At the very start they take the slide's flag, at the very end the next slide's, in place of the whole text both.
    expect(flagsAfter(deck, 0, 0, `${two}\n`)).toEqual([false, true]);
    expect(flagsAfter(deck, length, length, `\n${two}`)).toEqual([true, false]);
    expect(flagsAfter(deck, 0, length, two)).toEqual([false, false]);
    // Words added to the paragraph at either end leave it the paragraph it was.
    expect(flagsAfter(deck, 0, 0, "Opravdu ")).toEqual([true, true]);
    expect(flagsAfter(deck, length, length, " A pak už nic.")).toEqual([true, true]);
    // Marks alone are no text kept. A paragraph pasted right inside the marks the body opens or ends with is a
    // paragraph pasted at that edge, and words pasted there are words added to the old paragraph.
    const marked = second.body.replace(/^(\S+ \S+)/u, "**$1**").replace(/(pod lesem\.)$/u, "**$1**");
    const bold: Deck = { ...deck, slides: deck.slides.map((item) => (item.id === second.id ? { ...item, body: marked } : item)) };
    expect(flags(bold).slice(0, 3)).toEqual([false, true, true]);
    expect(marked).toMatch(/^\*\*Vlak \d+\*\* .* \*\*pod lesem\.\*\*$/u);
    const inside = marked.length - 2;
    expect(flagsAfter(bold, 2, 2, "Nový odstavec o lese.\n")).toEqual([false, true]);
    expect(flagsAfter(bold, inside, inside, "\nNový odstavec o lese.")).toEqual([true, false]);
    expect(flagsAfter(bold, 2, 2, "Opravdu ")).toEqual([true, true]);
    expect(flagsAfter(bold, inside, inside, " opravdu")).toEqual([true, true]);
  });
});
