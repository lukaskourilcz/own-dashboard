import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createDeck, duplicateSlide, insertTextSlide, mergeWithNext, moveOverflow, moveSlide, moveSlideTo, removeSlide, removeSlides, resplitDeck, splitSlideAt, updateSlide } from "@/lib/text-carousels/deck";
import { bodyHeight, CONTENT_MAX, layoutSlide, setBody, SPLIT_HEIGHT, TEXT_BAND, TEXT_WIDTH, type DrawOp } from "@/lib/text-carousels/layout";
import { figtreeMeasureFor } from "@/lib/text-carousels/metrics";
import { DeckSchema, FORMATS, MAX_BODY_CHARS, MAX_SLIDES, parseDeck, PhotoSchema, SLIDE_HEIGHT, SLIDE_WIDTH, slidePhoto, slideText, uploadPaths, type Deck, type Format, type TextSlide } from "@/lib/text-carousels/model";
import { normalizeStoryText } from "@/lib/text-carousels/normalize";
import { paginateStory, sentences, splitOverflow } from "@/lib/text-carousels/paginate";
import { pexelsPhoto } from "@/lib/text-carousels/pexels";

const measureFor = figtreeMeasureFor;

const SENTENCE = "Vlak zastavil na malé stanici, kde na peróně stál jen výpravčí s lucernou a pes, který štěkal na každého cestujícího.";
/** About 4,000 characters in four paragraphs of whole sentences. */
const LONG_STORY = Array.from({ length: 4 }, (_, paragraph) => Array.from({ length: 9 }, (_, index) => `${paragraph + 1}.${index + 1}: ${SENTENCE}`).join(" ")).join("\n\n");

function textSlides(deck: Deck): TextSlide[] {
  return deck.slides.filter((slide): slide is TextSlide => slide.kind === "text");
}

describe("paginateStory", () => {
  const paragraphs = normalizeStoryText(LONG_STORY);

  it("fits every slide and loses no word", () => {
    const { bodies, size, truncated } = paginateStory(paragraphs, { size: 34, measureFor });
    expect(truncated).toBe(false);
    expect(size).toBe(34);
    expect(bodies.length).toBeGreaterThan(2);
    for (const body of bodies) expect(bodyHeight(setBody(body, size, measureFor), size)).toBeLessThanOrEqual(CONTENT_MAX);
    expect(bodies.join(" ").replace(/\s+/g, " ")).toBe(paragraphs.join(" "));
  });

  it("breaks only between sentences when sentences are short", () => {
    const { bodies } = paginateStory(paragraphs, { size: 34, measureFor });
    for (const body of bodies) expect(body.trimEnd()).toMatch(/[.!?…]$/);
  });

  it("is deterministic", () => {
    expect(paginateStory(paragraphs, { size: 34, measureFor })).toEqual(paginateStory(paragraphs, { size: 34, measureFor }));
  });

  it("cuts a sentence taller than a slide between words", () => {
    const giant = Array.from({ length: 400 }, (_, index) => `slovo${index}`).join(" ");
    const { bodies } = paginateStory([giant], { size: 34, measureFor });
    expect(bodies.length).toBeGreaterThan(1);
    expect(bodies.join(" ")).toBe(giant);
  });

  it("shrinks the text before it runs out of slides, then cuts the rest", () => {
    const wide = paginateStory(paragraphs, { size: 34, measureFor });
    const shrunk = paginateStory(paragraphs, { size: 34, measureFor, maxSlides: wide.bodies.length - 1 });
    expect(shrunk.truncated).toBe(false);
    expect(shrunk.size).toBeLessThan(34);
    expect(shrunk.bodies.length).toBeLessThan(wide.bodies.length);
    const cut = paginateStory(paragraphs, { size: 34, measureFor, maxSlides: 1 });
    expect(cut).toMatchObject({ truncated: true, size: 22 });
    expect(cut.bodies).toHaveLength(1);
  });

  it("splits the longest allowed story quickly", () => {
    const longest = normalizeStoryText(Array.from({ length: 5 }, () => LONG_STORY).join("\n\n").slice(0, 20_000));
    const started = performance.now();
    const result = paginateStory(longest, { size: 34, measureFor });
    expect(result.bodies.length).toBeLessThanOrEqual(19);
    expect(performance.now() - started).toBeLessThan(3_000);
  });
});

describe("splitOverflow", () => {
  it("keeps the sentences that fit and returns the rest", () => {
    const body = Array.from({ length: 20 }, (_, index) => `${index + 1}. ${SENTENCE}`).join(" ");
    const { head, tail } = splitOverflow(body, 34, measureFor, CONTENT_MAX);
    expect(head.length).toBeGreaterThan(0);
    expect(tail.length).toBeGreaterThan(0);
    expect(bodyHeight(setBody(head, 34, measureFor), 34)).toBeLessThanOrEqual(CONTENT_MAX);
    expect(`${head} ${tail}`).toBe(body);
  });
});

describe("decks", () => {
  const { deck } = createDeck({ text: LONG_STORY, title: "Noční vlak", subtitle: "Příběh z cesty" }, measureFor);

  it("creates a valid deck with a cover and text slides", () => {
    expect(DeckSchema.safeParse(deck).success).toBe(true);
    expect(deck.slides[0]).toMatchObject({ kind: "cover", title: "Noční vlak", subtitle: "Příběh z cesty" });
    expect(textSlides(deck).length).toBe(deck.slides.length - 1);
    expect(parseDeck(JSON.parse(JSON.stringify(deck)))).toEqual(deck);
  });

  it("reads a slide as sentences without doubling the owner's punctuation", () => {
    expect(slideText({ ...deck.slides[0], kind: "cover", title: "Konec.", subtitle: "Příběh" })).toBe("Konec. Příběh");
    expect(slideText({ ...deck.slides[0], kind: "cover", title: "Noční vlak", subtitle: "Příběh" })).toBe("Noční vlak. Příběh");
  });

  it("leaves room for the photo above and below the text when it splits a story", () => {
    for (const slide of textSlides(deck)) expect(bodyHeight(setBody(slide.body, deck.bodySize, measureFor), deck.bodySize)).toBeLessThanOrEqual(SPLIT_HEIGHT);
    const again = resplitDeck(deck, measureFor).deck;
    for (const slide of textSlides(again)) expect(bodyHeight(setBody(slide.body, again.bodySize, measureFor), again.bodySize)).toBeLessThanOrEqual(SPLIT_HEIGHT);
  });

  it("edits, inserts, duplicates, moves and removes slides", () => {
    const first = textSlides(deck)[0];
    const edited = updateSlide(deck, first.id, { body: "Nový text." });
    expect(textSlides(edited)[0].body).toBe("Nový text.");
    const inserted = insertTextSlide(edited, first.id, "Vložený.");
    expect(inserted.deck.slides[2]).toMatchObject({ kind: "text", body: "Vložený." });
    const copied = duplicateSlide(inserted.deck, first.id);
    expect(copied.deck.slides).toHaveLength(inserted.deck.slides.length + 1);
    expect(copied.id).not.toBe(first.id);
    const moved = moveSlide(copied.deck, first.id, -1);
    expect(moved.slides[0].id).toBe(first.id);
    expect(moveSlide(moved, first.id, -1)).toBe(moved);
    const removed = removeSlide(moved, first.id);
    expect(removed.slides.some((slide) => slide.id === first.id)).toBe(false);
  });

  it("never grows past the carousel limit or below one slide", () => {
    let full = deck;
    while (full.slides.length < MAX_SLIDES) full = insertTextSlide(full, full.slides[0].id).deck;
    expect(insertTextSlide(full, full.slides[0].id).id).toBeNull();
    expect(duplicateSlide(full, full.slides[0].id).id).toBeNull();
    const single: Deck = { ...deck, slides: [deck.slides[0]] };
    expect(removeSlide(single, deck.slides[0].id)).toBe(single);
  });

  it("moves overflowing text to the next slide", () => {
    const [first, second] = textSlides(deck);
    const crowded = updateSlide(deck, first.id, { body: `${first.body} ${second.body}` });
    const fixed = moveOverflow(crowded, first.id, measureFor);
    const [head, next] = textSlides(fixed);
    expect(bodyHeight(setBody(head.body, deck.bodySize, measureFor), deck.bodySize)).toBeLessThanOrEqual(CONTENT_MAX);
    expect(next.body.startsWith(second.body.slice(0, 20)) || next.body.includes(second.body.slice(0, 20))).toBe(true);
    expect(moveOverflow(deck, textSlides(deck)[0].id, measureFor)).toBe(deck);
  });

  it("splits the text again and drops quotes and per-slide photos", () => {
    const first = textSlides(deck)[0];
    const marked = updateSlide(deck, first.id, { quote: "Citát", photo: null });
    const { deck: again } = resplitDeck(marked, measureFor);
    expect(again.slides[0].kind).toBe("cover");
    expect(textSlides(again).every((slide) => slide.quote === "" && slide.photo === undefined)).toBe(true);
    expect(textSlides(again).map((slide) => slide.body).join(" ").replace(/\s+/g, " ")).toBe(textSlides(deck).map((slide) => slide.body).join(" ").replace(/\s+/g, " "));
  });
});

describe("photos", () => {
  const owner = "11111111-1111-4111-8111-111111111111";
  const carousel = "0b5c1f6a-6d0e-4c55-9d8e-2a0f3b1c4d5e";
  const file = "7f1e2d3c-4b5a-4987-8a6b-5c4d3e2f1a0b";
  const upload = { kind: "upload" as const, path: `${owner}/${carousel}/${file}.jpg`, focus: { x: 0.5, y: 0.5 } };

  it("accepts only owner-folder uploads and Pexels originals", () => {
    expect(PhotoSchema.safeParse(upload).success).toBe(true);
    expect(PhotoSchema.safeParse({ ...upload, path: `../${file}.jpg` }).success).toBe(false);
    const pexels = { kind: "pexels", id: 1871508, src: "https://images.pexels.com/photos/1871508/pexels-photo-1871508.jpeg", page: "https://www.pexels.com/photo/cards-1871508/", photographer: "Jane", alt: "Cards", focus: { x: 0.5, y: 0.4 } };
    expect(PhotoSchema.safeParse(pexels).success).toBe(true);
    expect(PhotoSchema.safeParse({ ...pexels, src: "https://evil.example/photos/1/x.jpeg" }).success).toBe(false);
    expect(PhotoSchema.safeParse({ ...pexels, src: `${pexels.src}?w=1` }).success).toBe(false);
    const fromSearch = pexelsPhoto({ ...pexels, thumb: `${pexels.src}?w=420`, width: 3000, height: 4000, color: "#222222" });
    expect(PhotoSchema.parse(fromSearch)).toEqual({ ...pexels, focus: { x: 0.5, y: 0.5 } });
  });

  it("uses the deck photo unless a slide has its own or none", () => {
    const { deck } = createDeck({ text: SENTENCE, title: "T", subtitle: "", photo: upload }, measureFor);
    const [cover, text] = deck.slides;
    expect(slidePhoto(deck, cover)).toEqual(upload);
    const none = updateSlide(deck, text.id, { photo: null });
    expect(slidePhoto(none, none.slides[1])).toBeNull();
    expect([...uploadPaths(none)]).toEqual([upload.path]);
  });
});

describe("layout", () => {
  const { deck } = createDeck({ text: LONG_STORY, title: "Noční vlak", subtitle: "Příběh z cesty" }, measureFor);
  // A band is a rectangle on a text slide and a shape of rectangles on the cover.
  const inside = (op: DrawOp) => (op.kind === "rect" ? [op] : op.kind === "shape" ? op.rects : []).every((box) => box.x >= 0 && box.y >= 0 && box.x + box.w <= SLIDE_WIDTH + 0.01 && box.y + box.h <= SLIDE_HEIGHT + 0.01);

  it("draws the photo first and keeps bands on the slide", () => {
    for (const slide of deck.slides) {
      const { ops, warnings } = layoutSlide(slide, deck, measureFor);
      expect(ops[0].kind).toBe("photo");
      expect(ops.every(inside)).toBe(true);
      expect(warnings.filter((warning) => warning.kind === "overflow")).toEqual([]);
    }
  });

  it("sets the cover title in capitals with three shadow layers behind it", () => {
    const { ops } = layoutSlide(deck.slides[0], deck, measureFor);
    const title = ops.filter((op): op is Extract<DrawOp, { kind: "text" }> => op.kind === "text" && op.font.weight === 900);
    expect(new Set(title.map((op) => op.text))).toEqual(new Set(["NOČNÍ VLAK"]));
    expect(title).toHaveLength(4);
    expect(title.at(-1)?.color).toBe("#ffffff");
    expect(ops.some((op) => op.kind === "text" && op.text === "PŘÍBĚH Z CESTY")).toBe(true);
  });

  it("keeps body words inside the text column", () => {
    const slide = textSlides(deck)[0];
    const measure = measureFor({ weight: 600, size: deck.bodySize });
    for (const op of layoutSlide(slide, deck, measureFor).ops) {
      if (op.kind !== "text") continue;
      expect(op.x).toBeGreaterThanOrEqual(TEXT_BAND.padX - 0.01);
      expect(op.x + measure(op.text)).toBeLessThanOrEqual(TEXT_BAND.padX + TEXT_WIDTH + 0.5);
    }
  });

  it("shrinks text that does not fit and warns when it still overflows at a fixed size", () => {
    const slide = textSlides(deck)[0];
    const crowded = updateSlide(deck, slide.id, { body: `${slide.body} ${slide.body}` });
    const auto = layoutSlide(crowded.slides[1], crowded, measureFor);
    expect(auto.warnings.some((warning) => warning.kind === "shrunk")).toBe(true);
    const fixed = updateSlide(deck, slide.id, { body: `${slide.body} ${slide.body} ${slide.body}`, size: 44 });
    expect(layoutSlide(fixed.slides[1], fixed, measureFor).warnings.some((warning) => warning.kind === "overflow")).toBe(true);
  });

  it("places the band at the top, centre or bottom and adds the pull quote below the text", () => {
    const slide = textSlides(deck).at(-1) as TextSlide;
    const band = (position: TextSlide["band"]) => {
      const next = updateSlide(deck, slide.id, { band: position, quote: "To byl konec cesty." });
      const { ops } = layoutSlide(next.slides.find((item) => item.id === slide.id) as TextSlide, next, measureFor);
      return { rect: ops.find((op) => op.kind === "rect") as Extract<DrawOp, { kind: "rect" }>, ops };
    };
    expect(band("top").rect.y).toBe(TEXT_BAND.marginY);
    expect(band("bottom").rect.y + band("bottom").rect.h).toBeCloseTo(SLIDE_HEIGHT - TEXT_BAND.marginY, 5);
    const { ops } = band("center");
    const quote = ops.filter((op) => op.kind === "text" && op.font.weight === 900);
    expect(quote.length).toBeGreaterThan(0);
    const lastBody = ops.filter((op) => op.kind === "text" && op.font.weight === 600).at(-1);
    expect((quote[0] as { y: number }).y).toBeGreaterThan((lastBody as { y: number }).y);
  });

  it("marks an empty slide", () => {
    const slide = textSlides(deck)[0];
    const empty = updateSlide(deck, slide.id, { body: "  ", quote: "" });
    expect(layoutSlide(empty.slides[1], empty, measureFor).warnings).toEqual([{ kind: "empty" }]);
  });
});

describe("a paragraph that runs over several slides", () => {
  const read = (name: string) => fs.readFileSync(path.join(__dirname, "../fixtures/text-carousels", name), "utf8").trim();
  const STORY = read("hike-story.txt");
  const BAKERY = read("bakery-paragraph.txt");
  /** Seven paragraphs of the story and the bakery paragraph: eight in all. */
  const BOTH = `${STORY}\n\n${BAKERY}`;
  /** The first 13 sentences of the bakery paragraph: one paragraph of 1,458 characters, short enough for one body. */
  const SHORT = BAKERY.split(/(?<=\.) /).slice(0, 13).join(" ");
  /** Sentences that have nothing in common with the two stories. */
  const STRANGERS = normalizeStoryText(read("trip-numbers.txt")).flatMap(sentences);
  const make = (text: string, format: Format = "4:5") => createDeck({ text, title: "Zkouška", subtitle: "", format }, measureFor).deck;
  const bodies = (deck: Deck) => textSlides(deck).map((slide) => slide.body);
  const flags = (deck: Deck) => textSlides(deck).map((slide) => slide.continues === true);
  /** Paragraphs of the deck's text, a slide that continues a paragraph read as one with the slide before it. */
  const paragraphCount = (deck: Deck) => textSlides(deck).reduce((sum, slide) => sum + slide.body.split("\n").length - (slide.continues ? 1 : 0), 0);
  const mergeAll = (deck: Deck) => {
    let merged = deck;
    for (let left = textSlides(deck).length; left > 1; left -= 1) merged = mergeWithNext(merged, textSlides(merged)[0].id);
    return merged;
  };

  it("marks the slides that start inside a paragraph, and only those", () => {
    const paragraphs = normalizeStoryText(BOTH);
    for (const format of FORMATS) {
      const deck = make(BOTH, format);
      for (const slide of textSlides(deck)) {
        const startsParagraph = paragraphs.some((paragraph) => paragraph.startsWith(slide.body.split("\n")[0]));
        expect(slide.continues).toBe(startsParagraph ? undefined : true);
      }
      expect(flags(deck).filter(Boolean).length).toBeGreaterThan(2);
      expect(paragraphCount(deck)).toBe(8);
      expect(DeckSchema.safeParse(deck).success).toBe(true);
      expect(parseDeck(JSON.parse(JSON.stringify(deck)))).toEqual(deck);
    }
  });

  it("still reads a deck saved without the flag, and joins its slides as paragraphs", () => {
    const deck = make(SHORT);
    const old: Deck = { ...deck, slides: deck.slides.map((slide) => (slide.kind === "text" ? { id: slide.id, kind: slide.kind, body: slide.body, quote: slide.quote, size: slide.size, band: slide.band } : slide)) };
    expect(parseDeck(JSON.parse(JSON.stringify(old)))).toEqual(old);
    expect(bodies(mergeAll(old))).toEqual([bodies(old).join("\n")]);
  });

  it("gives a one-paragraph story back when its slides are merged, and the same slides when it is split again", () => {
    // Before, the merged body had a paragraph break at every old slide end: 2, 2 and 3 paragraphs in the three formats.
    for (const format of FORMATS) {
      const deck = make(SHORT, format);
      expect(textSlides(deck).length).toBeGreaterThan(1);
      const merged = mergeAll(deck);
      expect(bodies(merged)).toEqual([SHORT]);
      const again = resplitDeck(merged, measureFor).deck;
      expect(bodies(again)).toEqual(bodies(deck));
      expect(flags(again)).toEqual(flags(deck));
      expect(paragraphCount(again)).toBe(1);
      expect(bodies(resplitDeck(deck, measureFor).deck)).toEqual(bodies(deck));
    }
  });

  it("keeps a story's paragraphs when the size changes and the text is split again", () => {
    // Before, every slide end became a paragraph end for good: 8 paragraphs were 16 to 18 after 28 px and back.
    for (const format of FORMATS) {
      const deck = make(BOTH, format);
      const small = resplitDeck({ ...deck, bodySize: 28 }, measureFor).deck;
      expect(textSlides(small).length).toBeLessThan(textSlides(deck).length);
      expect(paragraphCount(small)).toBe(8);
      const back = resplitDeck({ ...small, bodySize: 36 }, measureFor).deck;
      expect(bodies(back)).toEqual(bodies(deck));
      expect(paragraphCount(back)).toBe(8);
    }
  });

  it("makes cut formatting one run again", () => {
    const deck = make(`**${SHORT}**`);
    expect(textSlides(deck).length).toBeGreaterThan(1);
    expect(bodies(deck).every((body) => body.startsWith("**") && body.endsWith("**"))).toBe(true);
    expect(bodies(mergeAll(deck))).toEqual([`**${SHORT}**`]);
    expect(bodies(resplitDeck(deck, measureFor).deck)).toEqual(bodies(deck));
  });

  it("gives the paragraph back after a split at any space, whatever formatting is open there", () => {
    const body = "Ráno bylo **velmi chladné** *a jasné*, tak jsme __vyrazili **hned po snídani** a šli__ ~~pomalu~~ ==k řece==, kde *stál* **starý** *mlýn* a za ním **dlouhá *lipová* alej**.";
    const deck = make(body);
    const [slide] = textSlides(deck);
    expect(slide.body).toBe(body);
    let splits = 0;
    for (let offset = 0; offset < body.length; offset += 1) {
      if (body[offset] !== " ") continue;
      const split = splitSlideAt(deck, slide.id, offset);
      expect(flags(split.deck)).toEqual([false, true]);
      expect(bodies(mergeWithNext(split.deck, slide.id))).toEqual([body]);
      splits += 1;
    }
    expect(splits).toBe(26);
    // Bold that ends at the cut and italics that start after it are two runs, and stay two.
    const between = splitSlideAt(deck, slide.id, body.indexOf(" *a jasné*"));
    expect(bodies(between.deck)).toEqual(["Ráno bylo **velmi chladné**", body.slice(body.indexOf("*a jasné*"))]);
    // Bold cut in the middle is closed on one slide and opened on the next.
    const inside = splitSlideAt(deck, slide.id, body.indexOf(" chladné"));
    expect(bodies(inside.deck)[0]).toBe("Ráno bylo **velmi**");
    expect(bodies(inside.deck)[1].startsWith("**chladné** *a jasné*")).toBe(true);
  });

  it("marks a slide split inside a paragraph and not one split between paragraphs", () => {
    const deck = make("První odstavec má dvě věty. Tady je ta druhá.\n\nDruhý odstavec má jednu.");
    const [slide] = textSlides(deck);
    const inside = splitSlideAt(deck, slide.id, slide.body.indexOf(" Tady"));
    expect(flags(inside.deck)).toEqual([false, true]);
    expect(bodies(mergeWithNext(inside.deck, slide.id))).toEqual([slide.body]);
    const between = splitSlideAt(deck, slide.id, slide.body.indexOf("\n"));
    expect(flags(between.deck)).toEqual([false, false]);
    expect(bodies(mergeWithNext(between.deck, slide.id))).toEqual([slide.body]);
    // The slide that followed still continues the text that is now on the new slide.
    const three = make(BAKERY);
    const head = textSlides(three)[0];
    const parted = splitSlideAt(three, head.id, head.body.indexOf(" ", 200));
    expect(flags(parted.deck)).toEqual([false, true, ...flags(three).slice(1)]);
    expect(bodies(parted.deck).join(" ")).toBe(BAKERY);
  });

  it("keeps the flag through edits of the paragraph and drops it when the paragraph is replaced", () => {
    const counts = { pairs: 0, sameParagraph: 0, kept: 0, otherParagraph: 0, dropped: 0 };
    for (const format of FORMATS) {
      const deck = make(BOTH, format);
      const slides = textSlides(deck);
      slides.forEach((slide, index) => {
        if (!slide.continues) return;
        counts.pairs += 1;
        const flagAfter = (id: string, body: string) => textSlides(updateSlide(deck, id, { body })).find((item) => item.id === slide.id)?.continues === true;
        const tally = (id: string, same: string[], other: string[]) => {
          for (const body of same) {
            counts.sameParagraph += 1;
            if (flagAfter(id, body)) counts.kept += 1;
          }
          for (const body of other) {
            counts.otherParagraph += 1;
            if (!flagAfter(id, body)) counts.dropped += 1;
          }
        };
        const fixed = (line: string) => `${line.slice(0, line.length >> 1)}x${line.slice((line.length >> 1) + 1)}`;

        // The slide's own first paragraph.
        const [first, ...below] = slide.body.split("\n");
        const rest = below.map((line) => `\n${line}`).join("");
        const words = first.split(" ");
        tally(
          slide.id,
          [
            `Potom ${first}${rest}`,
            `${first} A ještě něco.${rest}`,
            `${words.slice(1).join(" ")}${rest}`,
            `${words.slice(0, -1).join(" ")}${rest}`,
            `${fixed(first)}${rest}`,
            `\n${slide.body}\n`,
            `${first}${rest.replace("\n", " ")}`,
            // The paragraph divided in two at every word.
            ...words.slice(1).map((_, at) => `${words.slice(0, at + 1).join(" ")}\n${words.slice(at + 1).join(" ")}${rest}`),
          ],
          ["", "  \n ", below.length ? below.join("\n") : "Nový text.", ...STRANGERS.map((sentence) => `${sentence}\n${slide.body}`), ...STRANGERS.map((sentence) => `${sentence}${rest}`)],
        );

        // The last paragraph of the slide before it.
        const before = slides[index - 1];
        const above = before.body.split("\n");
        const last = above.pop() ?? "";
        const lead = above.map((line) => `${line}\n`).join("");
        const lastWords = last.split(" ");
        tally(
          before.id,
          [
            `${lead}${last} a ještě`,
            `${lead}Potom ${last}`,
            `${lead}${lastWords.slice(1).join(" ")}`,
            `${lead}${lastWords.slice(0, -1).join(" ")}`,
            `${lead}${fixed(last)}`,
            `${before.body}\n`,
            // The paragraph divided in two at every word.
            ...lastWords.slice(1).map((_, at) => `${lead}${lastWords.slice(0, at + 1).join(" ")}\n${lastWords.slice(at + 1).join(" ")}`),
          ],
          ["", above.length ? above.join("\n") : "Nový text.", ...STRANGERS.map((sentence) => `${before.body}\n${sentence}`), ...STRANGERS.map((sentence) => `${lead}${sentence}`)],
        );
      });
    }
    // 18 cut paragraphs in the three decks. Every edit of the paragraph kept the flag and every new paragraph dropped it.
    expect(counts).toEqual({ pairs: 18, sameParagraph: 3015, kept: 3015, otherParagraph: 1458, dropped: 1458 });
  });

  it("drops the flag when a new paragraph is typed over the old one, whatever letter it starts with", () => {
    const counts = { pairs: 0, typedOver: 0, dropped: 0 };
    /** The flag of `watched` after `typed` was typed over the whole text of slide `id`, one key at a time. */
    const flagAfterTyping = (deck: Deck, id: string, watched: string, typed: string) => {
      let current = deck;
      for (let length = 1; length <= typed.length; length += 1) current = updateSlide(current, id, { body: typed.slice(0, length) });
      return textSlides(current).find((item) => item.id === watched)?.continues === true;
    };
    for (const format of FORMATS) {
      const deck = make(BOTH, format);
      const slides = textSlides(deck);
      slides.forEach((slide, index) => {
        if (!slide.continues) return;
        counts.pairs += 1;
        const before = slides[index - 1];
        const last = before.body.split("\n").pop() ?? "";
        // A new text that starts with the letter the old paragraph started with, and one that starts with another.
        // Before, the first key left one character that passed for the old paragraph, so the flag stayed.
        const other = (letter: string) => (letter === "O" ? "U" : "O");
        for (const [id, letter] of [[slide.id, slide.body[0]], [slide.id, other(slide.body[0])], [before.id, last[0]], [before.id, other(last[0])]]) {
          counts.typedOver += 1;
          if (!flagAfterTyping(deck, id, slide.id, `${letter}podál stál starý kufr.`)) counts.dropped += 1;
        }
      });
    }
    // 18 cut paragraphs, each typed over four times. Before, the 36 texts that started with the old letter kept the flag.
    expect(counts).toEqual({ pairs: 18, typedOver: 72, dropped: 72 });
    // The new text is then a paragraph of its own: a join puts it on its own line, not after a space.
    const deck = make(SHORT);
    const [first, second] = textSlides(deck);
    expect(second.continues).toBe(true);
    const typed = `${second.body[0]}edle stál starý kufr.`;
    let current = deck;
    for (let length = 1; length <= typed.length; length += 1) current = updateSlide(current, second.id, { body: typed.slice(0, length) });
    expect(bodies(mergeWithNext(current, first.id))[0]).toBe(`${first.body}\n${typed}`);
    // One or two letters cut off the paragraph by a line break are still that paragraph.
    const cut = (at: number) => updateSlide(deck, second.id, { body: `${second.body.slice(0, at)}\n${second.body.slice(at)}` });
    expect([1, 2, 3].map((at) => textSlides(cut(at))[1].continues === true)).toEqual([true, true, true]);
  });

  it("drops the flag when the slide before is no longer the one that holds the start of the paragraph", () => {
    const deck = make(BAKERY);
    const [a, b, , d] = textSlides(deck);
    expect(flags(deck)).toEqual([false, true, true, true]);
    expect(flags(moveSlide(deck, b.id, 1))).toEqual([false, false, false, false]);
    expect(flags(moveSlideTo(deck, d.id, 1))).toEqual([false, false, true, true]);
    expect(flags(removeSlide(deck, b.id))).toEqual([false, false, true]);
    expect(flags(removeSlides(deck, new Set([a.id])))).toEqual([false, true, true]);
    expect(flags(insertTextSlide(deck, a.id).deck)).toEqual([false, false, false, true, true]);
    expect(flags(duplicateSlide(deck, b.id).deck)).toEqual([false, true, false, false, true]);
    // An edit that leaves the text alone, and one that sets the flag by hand.
    expect(flags(updateSlide(deck, b.id, { quote: "Citát" }))).toEqual(flags(deck));
    expect(flags(updateSlide(deck, b.id, { body: "Nový text.", continues: true }))).toEqual([false, true, false, true]);
    expect(flags(updateSlide(deck, b.id, { body: "Nový text." }))).toEqual([false, false, false, true]);
  });

  it("moves overflow in front of a slide that continues it as one paragraph", () => {
    // Before, the moved text and the next slide's text were two paragraphs: a break in the middle of a sentence.
    const deck = make(BAKERY);
    const [first] = textSlides(deck);
    const crowded = mergeWithNext(deck, first.id);
    expect(textSlides(crowded)).toHaveLength(3);
    const moved = moveOverflow({ ...crowded, bodySize: 44 }, first.id, measureFor);
    expect(textSlides(moved)).toHaveLength(3);
    expect(textSlides(moved)[0].body.length).toBeLessThan(textSlides(crowded)[0].body.length);
    expect(bodies(moved).join(" ")).toBe(BAKERY);
    expect(flags(moved)).toEqual([false, true, true]);
  });

  it("marks a new slide made of overflow by where the cut fell", () => {
    const one = (text: string) => {
      const deck = make("Krátký text.");
      const [slide] = textSlides(deck);
      return moveOverflow({ ...updateSlide(deck, slide.id, { body: text }), bodySize: 44 }, slide.id, measureFor);
    };
    const inside = one(SHORT);
    expect(textSlides(inside)).toHaveLength(2);
    expect(flags(inside)).toEqual([false, true]);
    expect(bodies(inside).join(" ")).toBe(SHORT);
    const sentencesOfShort = SHORT.split(/(?<=\.) /);
    // Six sentences fill the slide at 44 px, so the cut falls at the paragraph end.
    const paragraphs = [sentencesOfShort.slice(0, 6).join(" "), sentencesOfShort.slice(6).join(" ")];
    const between = one(paragraphs.join("\n"));
    expect(bodies(between)).toEqual(paragraphs);
    expect(flags(between)).toEqual([false, false]);
  });

  it("never makes a body longer than a slide may hold", () => {
    const long = (count: number) => BAKERY.split(/(?<=\.) /).slice(0, count).join(" ");
    const deck = make("Krátký text.");
    const [slide] = textSlides(deck);
    const two = insertTextSlide(updateSlide(deck, slide.id, { body: long(13) }), slide.id, long(13));
    expect(long(13).length * 2).toBeGreaterThan(MAX_BODY_CHARS);
    expect(mergeWithNext(two.deck, slide.id)).toBe(two.deck);
    // Overflow that the next slide cannot take goes to a slide of its own.
    const moved = moveOverflow({ ...two.deck, bodySize: 44 }, slide.id, measureFor);
    expect(textSlides(moved)).toHaveLength(3);
    expect(bodies(moved)[2]).toBe(long(13));
    expect(`${bodies(moved)[0]} ${bodies(moved)[1]}`).toBe(long(13));
    expect(bodies(moved).every((body) => body.length <= MAX_BODY_CHARS)).toBe(true);
    expect(DeckSchema.safeParse(moved).success).toBe(true);
  });
});
