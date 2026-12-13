import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createDeck } from "@/lib/text-carousels/deck";
import { metricsMeasureFor } from "@/lib/text-carousels/metrics";
import { DeckSchema, MAX_SLIDES, type CoverSlide, type Deck, type Photo, type Slide, type TextSlide } from "@/lib/text-carousels/model";
import { replaceStory } from "@/lib/text-carousels/replace-story";

/** Loading a whole new text into a carousel that exists. The stories are neutral synthetic Czech text. */
const measureFor = metricsMeasureFor;
const SENTENCE = "Vlak zastavil na malé stanici, kde na peróně stál jen výpravčí s lucernou a pes, který štěkal na každého cestujícího.";
const PARAGRAPH = Array.from({ length: 4 }, () => SENTENCE).join(" ");
const OTHER = "Pekárna na rohu otevírala už v pět ráno a vůně chleba se nesla celou ulicí až k nádraží, kde čekali první cestující.";
/** Four paragraphs of five sentences: four slides at 36 px. */
const EVEN_STORY = Array.from({ length: 4 }, () => Array.from({ length: 5 }, () => SENTENCE).join(" ")).join("\n\n");
/** About 18,800 characters: more than 19 slides of the 3:4 format hold at 36 px, so the split steps the size down. */
const LONG_STORY = Array.from({ length: 16 }, () => Array.from({ length: 10 }, () => OTHER).join(" ")).join("\n\n");
/** Twenty-five forced slides: more than a carousel holds at any size. */
const CUT_STORY = Array.from({ length: 25 }, (_, index) => `Část ${index + 1}. ${SENTENCE}`).join("\n\n---\n\n");
const TITLED = `Noční vlak\nPříběh ze zasněžené stanice\n\n${PARAGRAPH}\n\n${PARAGRAPH}\n\n${PARAGRAPH}`;
const CABIN = fs.readFileSync(path.join(__dirname, "../fixtures/text-carousels/paste-cabin.txt"), "utf8");

const UPLOAD: Photo = { kind: "upload", path: "0b9d6c1e-52a7-4c1f-9a3e-7d5f2b8c4e10/5d2f8a41-7c36-4e9b-a1d0-3b6c9e7f2a48/7a1c3e5f-2b4d-4f6a-8c9e-1d3f5a7b9c2e.jpg", focus: { x: 0.5, y: 0.3 }, zoom: 1.4, darken: 0.3 };
const OTHER_UPLOAD: Photo = { ...UPLOAD, path: "0b9d6c1e-52a7-4c1f-9a3e-7d5f2b8c4e10/5d2f8a41-7c36-4e9b-a1d0-3b6c9e7f2a48/1c3e5f7a-4b6d-4e8f-9a1c-3e5f7a9b1d3f.jpg", focus: { x: 0.2, y: 0.8 } };

const textSlides = (deck: Deck) => deck.slides.filter((slide): slide is TextSlide => slide.kind === "text");
const bodies = (deck: Deck) => textSlides(deck).map((slide) => slide.body);
const coverOf = (deck: Deck) => deck.slides.find((slide): slide is CoverSlide => slide.kind === "cover");
/** The deck as the database reads it: parsing it again changes nothing. */
const valid = (deck: Deck) => expect(DeckSchema.parse(JSON.parse(JSON.stringify(deck)))).toEqual(JSON.parse(JSON.stringify(deck)));

/** A carousel the owner has worked on: its own look, photos and caption, and looks of their own on some slides. */
function workedOn(text: string): Deck {
  const made = createDeck({ text, title: "", subtitle: "", format: "3:4", accent: "teal", style: { handle: "@vlak", numbering: true, bandColor: "#203040" } }, measureFor).deck;
  let seen = -1;
  const slides = made.slides.map((slide): Slide => {
    if (slide.kind === "cover") return { ...slide, band: "top", titleSize: 120, style: { textColor: "#f0e0c0" } };
    if (slide.kind !== "text") return slide;
    seen += 1;
    if (seen === 0) return { ...slide, photo: UPLOAD, style: { textColor: "#ffeecc", align: "left" }, band: "top", quote: "Mlha nad kolejemi", size: 30, hidden: true };
    if (seen === 1) return { ...slide, photo: null, band: "bottom" };
    if (seen === 2) return { ...slide, photo: OTHER_UPLOAD, style: { uppercase: true } };
    return slide;
  });
  return { ...made, photo: UPLOAD, library: [UPLOAD, OTHER_UPLOAD], caption: "Noční vlak, díl první. #vlak", slides };
}

describe("loading the whole text again", () => {
  it("splits the same story pasted again as a new carousel would, without repeating the cover lines", () => {
    const made = createDeck({ text: TITLED, title: "", subtitle: "" }, measureFor);
    const deck = made.deck;
    const cover = coverOf(deck)!;
    expect([cover.title, cover.subtitle]).toEqual(["Noční vlak", "Příběh ze zasněžené stanice"]);

    // The dialog opens with the cover's title and subtitle in its fields.
    const again = replaceStory(deck, { text: TITLED, title: cover.title, subtitle: cover.subtitle }, measureFor);
    expect(bodies(again.deck)).toEqual(bodies(deck));
    expect(bodies(again.deck)[0].startsWith(SENTENCE)).toBe(true);
    expect(bodies(again.deck).join("\n")).not.toContain("Noční vlak");
    expect(bodies(again.deck).join("\n")).not.toContain("Příběh ze zasněžené stanice");
    expect(again.detectedTitle).toBeNull();
    expect(again.otherTitle).toBeNull();
    expect(coverOf(again.deck)).toEqual(cover);
    valid(again.deck);

    // Case, spacing, marks and the end punctuation do not make the line another one.
    const marked = `# NOČNÍ  VLAK!\n**příběh ze zasněžené stanice.**\n\n${PARAGRAPH}\n\n${PARAGRAPH}\n\n${PARAGRAPH}`;
    expect(bodies(replaceStory(deck, { text: marked, title: cover.title, subtitle: cover.subtitle }, measureFor).deck)).toEqual(bodies(deck));
    const underlined = `Noční vlak\n==========\n\n${PARAGRAPH}\n\n${PARAGRAPH}\n\n${PARAGRAPH}`;
    expect(bodies(replaceStory(deck, { text: underlined, title: cover.title, subtitle: "" }, measureFor).deck)).toEqual(bodies(deck));

    // With the title field emptied, the first line is read as a new carousel reads it.
    const detected = replaceStory(deck, { text: TITLED, title: "", subtitle: "" }, measureFor);
    expect(bodies(detected.deck)).toEqual(bodies(deck));
    expect(detected.detectedTitle).toBe("Noční vlak");
    expect(detected.detectedSubtitle).toBe("Příběh ze zasněžené stanice");
    expect(coverOf(detected.deck)).toMatchObject({ title: "Noční vlak", subtitle: "Příběh ze zasněžené stanice" });
    // A subtitle left in its field is not put into the story a second time either.
    const kept = replaceStory(deck, { text: TITLED, title: "", subtitle: cover.subtitle }, measureFor);
    expect(bodies(kept.deck)).toEqual(bodies(deck));
    expect(kept.detectedSubtitle).toBeNull();
  });

  it("keeps a first line that is another title in the story and names it", () => {
    const deck = createDeck({ text: TITLED, title: "", subtitle: "" }, measureFor).deck;
    const text = `Ranní vlak\n\n${PARAGRAPH}\n\n${PARAGRAPH}`;
    const result = replaceStory(deck, { text, title: "Noční vlak", subtitle: "" }, measureFor);
    expect(result.otherTitle).toBe("Ranní vlak");
    expect(bodies(result.deck)[0].startsWith("Ranní vlak\n")).toBe(true);
    expect(coverOf(result.deck)!.title).toBe("Noční vlak");
  });

  it("meets a chosen number of slides", () => {
    const deck = workedOn(TITLED);
    const result = replaceStory(deck, { text: EVEN_STORY, title: "Noční vlak", subtitle: "", slides: 6 }, measureFor);
    expect(result.count).toEqual({ asked: 6, outcome: "met" });
    expect(textSlides(result.deck)).toHaveLength(6);
    expect(result.size).toBe(36);
    expect(result.deck.bodySize).toBe(36);
    valid(result.deck);
    const automatic = replaceStory(deck, { text: EVEN_STORY, title: "Noční vlak", subtitle: "" }, measureFor);
    expect(automatic.count).toBeUndefined();
    expect(textSlides(automatic.deck)).toHaveLength(4);
  });

  it("keeps photos, looks and band places by position, with fewer slides than before", () => {
    const deck = workedOn(EVEN_STORY);
    const before = textSlides(deck);
    expect(before).toHaveLength(4);
    const result = replaceStory(deck, { text: PARAGRAPH, title: "", subtitle: "" }, measureFor);
    const after = textSlides(result.deck);
    expect(after).toHaveLength(1);
    // The first text slide keeps its id, photo with its framing, look and band; its quote, size and hidden state go.
    expect(after[0]).toEqual({ id: before[0].id, kind: "text", body: PARAGRAPH, quote: "", size: null, band: "top", style: { textColor: "#ffeecc", align: "left" }, photo: UPLOAD });
    expect(result.deck.slides.map((slide) => slide.id)).toEqual([deck.slides[0].id, before[0].id]);
    valid(result.deck);
  });

  it("keeps photos, looks and band places by position, with more slides than before", () => {
    const deck = workedOn(EVEN_STORY);
    const before = textSlides(deck);
    const result = replaceStory(deck, { text: EVEN_STORY, title: "", subtitle: "", slides: 7 }, measureFor);
    const after = textSlides(result.deck);
    expect(after).toHaveLength(7);
    expect(after.slice(0, 4).map((slide) => slide.id)).toEqual(before.map((slide) => slide.id));
    expect(after[1]).toMatchObject({ photo: null, band: "bottom" });
    expect(after[1].style).toBeUndefined();
    expect(after[2]).toMatchObject({ photo: OTHER_UPLOAD, band: "center", style: { uppercase: true } });
    expect("photo" in after[3]).toBe(false);
    // Added slides are new ones and show the carousel's photo and look.
    for (const slide of after.slice(4)) {
      expect(before.some((old) => old.id === slide.id)).toBe(false);
      expect(slide).toMatchObject({ quote: "", size: null, band: "center" });
      expect("photo" in slide || "style" in slide || "hidden" in slide).toBe(false);
    }
    for (const slide of after) expect(slide.quote).toBe("");
    expect(after.every((slide) => slide.hidden === undefined && slide.size === null)).toBe(true);
    valid(result.deck);
  });

  it("leaves the carousel's look, photos and caption untouched and keeps the new text as its source", () => {
    const deck = workedOn(EVEN_STORY);
    const result = replaceStory(deck, { text: CABIN, title: "", subtitle: "" }, measureFor);
    expect(result.deck).toMatchObject({ version: 1, format: deck.format, accent: deck.accent, photo: deck.photo, caption: deck.caption });
    expect(result.deck.style).toBe(deck.style);
    expect(result.deck.library).toBe(deck.library);
    expect(result.deck.source).toBe(CABIN);
    // The cover keeps its own look and takes the title read from the first line.
    expect(coverOf(result.deck)).toEqual({ ...coverOf(deck), title: "Noc na horské chatě", subtitle: "" });
    expect(result.detectedTitle).toBe("Noc na horské chatě");
    valid(result.deck);
  });

  it("keeps a cover that stood after the text at the end", () => {
    const made = workedOn(EVEN_STORY);
    const deck = { ...made, slides: [...made.slides.slice(1), made.slides[0]] };
    const result = replaceStory(deck, { text: LONG_STORY, title: "Ranní pekárna", subtitle: "Jak voní chleba" }, measureFor);
    const last = result.deck.slides[result.deck.slides.length - 1];
    expect(last).toEqual({ ...made.slides[0], title: "Ranní pekárna", subtitle: "Jak voní chleba" });
    expect(result.deck.slides.slice(0, -1).every((slide) => slide.kind === "text")).toBe(true);
    expect(result.deck.slides.length).toBeLessThanOrEqual(MAX_SLIDES);
    valid(result.deck);
  });

  it("leaves a carousel without a cover without one and takes no line for a title", () => {
    const made = workedOn(EVEN_STORY);
    const deck = { ...made, slides: made.slides.filter((slide) => slide.kind === "text") };
    const result = replaceStory(deck, { text: TITLED, title: "Ignored", subtitle: "Ignored" }, measureFor);
    expect(result.deck.slides.every((slide) => slide.kind === "text")).toBe(true);
    expect(bodies(result.deck)[0].startsWith("Noční vlak\nPříběh ze zasněžené stanice\n")).toBe(true);
    expect(result.detectedTitle).toBeNull();
    expect(result.otherTitle).toBeNull();
    valid(result.deck);
  });

  it("holds the text to the room left beside two kept slides", () => {
    const made = workedOn(EVEN_STORY);
    const deck = { ...made, slides: [...made.slides, { ...made.slides[0], id: "8c1e3a5f-7b9d-4f2a-b4c6-d8e0f2a4b6c8" }] };
    const alone = replaceStory(made, { text: CUT_STORY, title: "", subtitle: "" }, measureFor);
    expect(textSlides(alone.deck)).toHaveLength(MAX_SLIDES - 1);
    expect(alone.truncated).toBe(true);
    const result = replaceStory(deck, { text: CUT_STORY, title: "", subtitle: "" }, measureFor);
    expect(textSlides(result.deck)).toHaveLength(MAX_SLIDES - 2);
    expect(result.deck.slides).toHaveLength(MAX_SLIDES);
    expect(result.deck.slides[0].kind).toBe("cover");
    expect(result.deck.slides[MAX_SLIDES - 1].id).toBe("8c1e3a5f-7b9d-4f2a-b4c6-d8e0f2a4b6c8");
    // What the last text slide held beside one kept slide is cut off beside two.
    expect(result.truncated).toBe(true);
    expect(result.rest[0]).toBe(`Část 19. ${SENTENCE}`);
    expect(bodies(result.deck)).toEqual(bodies(alone.deck).slice(0, MAX_SLIDES - 2));
    valid(result.deck);
    // A chosen number is held to the room too.
    const chosen = replaceStory(deck, { text: LONG_STORY, title: "", subtitle: "", slides: 19 }, measureFor);
    expect(chosen.count).toEqual({ asked: MAX_SLIDES - 2, outcome: "met" });
    expect(chosen.deck.slides).toHaveLength(MAX_SLIDES);
    valid(chosen.deck);
  });

  it("splits at the size asked for and says when the text had to be smaller", () => {
    const deck = workedOn(EVEN_STORY);
    const smaller = replaceStory(deck, { text: EVEN_STORY, title: "", subtitle: "" }, measureFor, { size: 30 });
    expect([smaller.size, smaller.asked, smaller.deck.bodySize]).toEqual([30, 30, 30]);
    const long = replaceStory(deck, { text: LONG_STORY, title: "", subtitle: "" }, measureFor);
    expect(long.asked).toBe(36);
    expect(long.size).toBeLessThan(36);
    expect(long.deck.bodySize).toBe(long.size);
  });

  it("asks for the size the owner asked for before, not the smaller one a low number of slides set", () => {
    // The carousel as a split into few slides leaves it: text at 30 px, 36 px remembered as the size asked for.
    const shrunk: Deck = { ...workedOn(EVEN_STORY), bodySize: 30, askedSize: 36 };
    const back = replaceStory(shrunk, { text: EVEN_STORY, title: "", subtitle: "" }, measureFor);
    expect([back.asked, back.size, back.deck.bodySize, back.deck.askedSize]).toEqual([36, 36, 36, undefined]);
    valid(back.deck);
    // A text that still needs smaller text keeps 36 px remembered for the next split.
    const long = replaceStory(shrunk, { text: LONG_STORY, title: "", subtitle: "" }, measureFor);
    expect(long.size).toBeLessThan(36);
    expect([long.asked, long.deck.askedSize]).toEqual([36, 36]);
    valid(long.deck);
    // A carousel whose text was never set smaller than asked gains no field.
    expect(replaceStory(workedOn(EVEN_STORY), { text: EVEN_STORY, title: "", subtitle: "" }, measureFor).deck).not.toHaveProperty("askedSize");
  });

  it("leaves the carousel as it is when the text is empty", () => {
    const deck = workedOn(EVEN_STORY);
    expect(replaceStory(deck, { text: " \n\n ", title: "", subtitle: "" }, measureFor).deck).toBe(deck);
  });

  it("leaves the carousel as it is when the text holds no slide text, with a cover and without one", () => {
    const deck = workedOn(EVEN_STORY);
    const bare = { ...deck, slides: textSlides(deck) };
    // A slide break, a scene break, a lone dash and spacer characters (braille blank, zero width space) only.
    const spacer = String.fromCodePoint(0x2800);
    for (const text of ["---", "* * *", "—", `${spacer}\n${spacer}`, String.fromCodePoint(0x200b)]) {
      expect(replaceStory(deck, { text, title: "Noční vlak", subtitle: "" }, measureFor).deck).toBe(deck);
      expect(replaceStory(bare, { text, title: "", subtitle: "" }, measureFor).deck).toBe(bare);
    }
  });
});
