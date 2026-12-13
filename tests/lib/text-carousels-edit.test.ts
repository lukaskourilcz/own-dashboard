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
  removeFromLibrary,
  removeSlides,
  replaceInDeck,
  shiftSentence,
  splitSlideAt,
  styleSlides,
  updateSlide,
} from "@/lib/text-carousels/deck";
import { plainText } from "@/lib/text-carousels/inline";
import { bodyHeight, bodyRoom, setBody } from "@/lib/text-carousels/layout";
import { metricsMeasureFor } from "@/lib/text-carousels/metrics";
import { DeckSchema, FORMATS, MAX_BODY_CHARS, MAX_LIBRARY, MAX_SLIDES, slidePhoto, textStyle, uploadPaths, type Deck, type Format, type Photo, type TextSlide } from "@/lib/text-carousels/model";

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
    expect(mergeUp(two.deck, two.id as string)).toEqual({ deck: two.deck, id: null, offset: 0 });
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
