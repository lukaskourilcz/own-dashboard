import { describe, expect, it } from "vitest";
import { createDeck, duplicateSlide, insertTextSlide, moveOverflow, moveSlide, removeSlide, resplitDeck, updateSlide } from "@/lib/text-carousels/deck";
import { bodyHeight, CONTENT_MAX, layoutSlide, setBody, SPLIT_HEIGHT, TEXT_BAND, TEXT_WIDTH, type DrawOp } from "@/lib/text-carousels/layout";
import { figtreeMeasureFor } from "@/lib/text-carousels/metrics";
import { DeckSchema, MAX_SLIDES, parseDeck, PhotoSchema, SLIDE_HEIGHT, SLIDE_WIDTH, slidePhoto, slideText, uploadPaths, type Deck, type TextSlide } from "@/lib/text-carousels/model";
import { normalizeStoryText } from "@/lib/text-carousels/normalize";
import { paginateStory, splitOverflow } from "@/lib/text-carousels/paginate";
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
  const inside = (op: DrawOp) => op.kind !== "rect" || (op.x >= 0 && op.y >= 0 && op.x + op.w <= SLIDE_WIDTH + 0.01 && op.y + op.h <= SLIDE_HEIGHT + 0.01);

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
