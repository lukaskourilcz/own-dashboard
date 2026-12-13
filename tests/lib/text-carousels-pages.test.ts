import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { isOneLetterWord, isPreposition } from "@/lib/text-carousels/czech";
import { createDeck, pasteIntoSlide, resplitDeck, updateSlide } from "@/lib/text-carousels/deck";
import { INLINE_MARKS, parseInline, plainText } from "@/lib/text-carousels/inline";
import { bodyFont, bodyHeight, bodyRoom, contentMax, layoutText, setBody, splitHeight, TEXT_WIDTH, type MeasureFor } from "@/lib/text-carousels/layout";
import { metricsMeasureFor } from "@/lib/text-carousels/metrics";
import { BODY_SIZE_MIN, DeckSchema, DEFAULT_TEXT_STYLE, FORMAT_HEIGHTS, FORMATS, MAX_BODY_CHARS, textStyle, type Deck, type Format, type TextSlide } from "@/lib/text-carousels/model";
import { normalizeStoryText, SLIDE_BREAK } from "@/lib/text-carousels/normalize";
import { cutBody, joinAt, joinBodies, paginateStory, sentences, splitOverflow } from "@/lib/text-carousels/paginate";
import { lineCounters } from "@/lib/text-carousels/typeset";

// Synthetic texts: a hiking story with speech, a trip notice full of dates, sums and titles, and one long
// paragraph about a bakery.
const read = (name: string) => fs.readFileSync(path.join(__dirname, "../fixtures/text-carousels", name), "utf8").trim();
const STORY = read("hike-story.txt");
const NUMBERS = read("trip-numbers.txt");
const BAKERY = read("bakery-paragraph.txt");
const BAKERY_SENTENCES = BAKERY.split(/(?<=\.) /);

const measureFor = metricsMeasureFor;
const textSlides = (deck: Deck) => deck.slides.filter((slide): slide is TextSlide => slide.kind === "text");
const heightOfBody = (body: string, size: number, style = DEFAULT_TEXT_STYLE) => bodyHeight(setBody(body, size, measureFor, style), size, style.lineHeight);

// The sweeps here split hundreds of decks. They take seconds on a busy machine, so they get more than the usual 5 s.
vi.setConfig({ testTimeout: 30_000 });

/** Short lines of speech, each a paragraph: the shape that took longest to split and that runs out of slides first. */
const DIALOGUE = Array.from({ length: 400 }, (_, index) => `„Je to už ${index + 1}. zastávka a pořád nikde nic,“ ${index % 2 ? "řekl Tomáš" : "odpověděla Marta"}.`).join("\n").slice(0, 20_000);

describe("sentence units", () => {
  it.each([
    ["a date", "Dne 13. 12. 2026 jsme odjeli na hory. Potom přišla zima.", ["Dne 13. 12. 2026 jsme odjeli na hory.", "Potom přišla zima."]],
    ["a day and a month", "Záloha se platí do 30. 11. na účet. Zbytek na místě.", ["Záloha se platí do 30. 11. na účet.", "Zbytek na místě."]],
    ["initials and titles", "Výpravu vede Ing. J. Novák z Brna. Půjde i J. K. Tyl a prof. A. Malá.", ["Výpravu vede Ing. J. Novák z Brna.", "Půjde i J. K. Tyl a prof. A. Malá."]],
    ["a composite abbreviation", "Firma Horal a. s. Praha dodala zboží. Firma Les s. r. o. Brno také.", ["Firma Horal a. s. Praha dodala zboží.", "Firma Les s. r. o. Brno také."]],
    ["list numbers", "1. První krok je snadný. 2. Druhý krok je těžší. 3. Třetí krok je poslední.", ["1. První krok je snadný.", "2. Druhý krok je těžší.", "3. Třetí krok je poslední."]],
    ["bold list numbers", "**1.** První krok. **2.** Druhý krok.", ["**1.** První krok.", "**2.** Druhý krok."]],
    ["a ruler's number", "Karel IV. Lucemburský založil univerzitu. Rudolf II. Habsburský sbíral obrazy.", ["Karel IV. Lucemburský založil univerzitu.", "Rudolf II. Habsburský sbíral obrazy."]],
    ["a paragraph and an article", "Podle § 5 odst. 2 řádu se ruší předem. Viz čl. 7 a obr. 3. Konec.", ["Podle § 5 odst. 2 řádu se ruší předem.", "Viz čl. 7 a obr. 3.", "Konec."]],
    ["a page and a year", "Na s. 15 průvodce je mapa. Přijelo víc lidí než v r. 2024. Bylo to hezké.", ["Na s. 15 průvodce je mapa.", "Přijelo víc lidí než v r. 2024.", "Bylo to hezké."]],
    ["a street and a sum", "Bydlí na ul. Karlova 5. Dům stál 5 mil. Kč a víc. Vejde se max. 6 lidí.", ["Bydlí na ul. Karlova 5.", "Dům stál 5 mil. Kč a víc.", "Vejde se max. 6 lidí."]],
  ])("does not end a unit inside %s", (_name, paragraph, units) => {
    expect(sentences(paragraph)).toEqual(units);
  });

  it.each([
    ["Bylo jich 5. Pak přišli další.", ["Bylo jich 5.", "Pak přišli další."]],
    ["Skončili v roce 2026. Novák odešel.", ["Skončili v roce 2026.", "Novák odešel."]],
    ["Bydlí na Praze 5. Petr tam jezdí rád. Přijel 5. Karel přijel 6. Všichni byli spokojeni.", ["Bydlí na Praze 5.", "Petr tam jezdí rád.", "Přijel 5.", "Karel přijel 6.", "Všichni byli spokojeni."]],
    ["Trasa měří 640 m. V 7 hodin vyrážíme. Jede autobus č. 7. Výpravu vede Jana.", ["Trasa měří 640 m.", "V 7 hodin vyrážíme.", "Jede autobus č. 7.", "Výpravu vede Jana."]],
    ["Sraz je v 18:30 hod. Odjezd v 19.00. Koupil chleba, rohlíky atd. Potom šel domů.", ["Sraz je v 18:30 hod.", "Odjezd v 19.00.", "Koupil chleba, rohlíky atd.", "Potom šel domů."]],
    ["Koupil jsem CD. Potom jsem šel domů.", ["Koupil jsem CD.", "Potom jsem šel domů."]],
  ])("keeps two sentences apart: %s", (paragraph, units) => {
    expect(sentences(paragraph)).toEqual(units);
  });

  it.each([
    ["a ruler's name", "Univerzitu založil **Karel IV.** Lucemburský v roce 1348. Další věta."],
    ["an abbreviation before a number", "Vejde se **max.** 6 lidí. Další věta."],
    ["a composite abbreviation", "Firma Horal **a. s.** Praha dodala zboží. Další věta."],
    ["an abbreviation", "Bydlí na **ul.** Karlova 5. Další věta."],
    ["an abbreviation in italics", "Zboží (*např.* Čaj) bylo drahé. Další věta."],
    ["a date", "Sraz byl **13**. 12. 2026 ráno. Další věta."],
    ["an underlined initial", "Vedl nás pan __J.__ Novák z Brna. Další věta."],
  ])("does not end a unit inside formatted text: %s", (_name, paragraph) => {
    // The same paragraphs without the marks gave two units and with them three: the rules read the marks as letters.
    expect(sentences(paragraph)).toEqual([paragraph.replace(" Další věta.", ""), "Další věta."]);
    expect(sentences(plainText(paragraph))).toHaveLength(2);
  });

  it("does not end a unit at a no-break space inside a date or a name", () => {
    // A slide's text can hold a no-break space, typed or left by a one-line paste.
    expect(sentences("Platí to k\u00a01. 1. 2027 a dál. Další věta.")).toEqual(["Platí to k\u00a01. 1. 2027 a dál.", "Další věta."]);
    expect(sentences("Vedl nás pan\u00a0J. Novák z Brna. Další věta.")).toEqual(["Vedl nás pan\u00a0J. Novák z Brna.", "Další věta."]);
    expect(sentences("Firma Horal a.\u00a0s. Praha dodala zboží. Další věta.")).toHaveLength(2);
  });

  it("keeps the unit counts of plain prose and joins the false ends of the trip notice", () => {
    const count = (text: string) => normalizeStoryText(text).flatMap((paragraph) => sentences(paragraph)).length;
    // The notice has 19 sentences. The split by full stops alone gave 25 units: 7 ended inside a date, a name or a
    // reference, and the end after "40 min." was missed.
    expect(count(NUMBERS)).toBe(19);
    expect(count(BAKERY)).toBe(23);
    for (const unit of normalizeStoryText(NUMBERS).flatMap((paragraph) => sentences(paragraph))) {
      expect(unit).not.toMatch(/(?:^|\s)(?:13\.|30\.|J\.|odst\.|r\.|s\.|Ing\.)$/u);
    }
  });

  it("puts no slide break inside a date, a name, a list number or a company name", () => {
    // Before the rule (same sweep with one special sentence at a time, 75 decks each): a slide ended inside the
    // date in 46 decks, inside the name in 41, on a bare list number in 12, after "Karel IV." in 34, after "a. s."
    // in 46.
    const specials = ["Sraz byl 13. 12. 2026 ráno u nádraží.", "Vedl nás Ing. J. Novák z Brna.", "1. První krok je snadný. 2. Druhý krok je těžší.", "Karel IV. Lucemburský založil univerzitu.", "Firma Horal a. s. Praha dodala zboží."];
    const inside = /(?:13\.|12\.|Ing\.|J\.|IV\.|a\. s\.|(?:^|\s)[12]\.)$/u;
    let decks = 0;
    const cuts: string[] = [];
    for (const format of FORMATS) {
      for (let offset = 0; offset <= 24; offset += 4) {
        const list: string[] = [];
        for (let index = 0; index < 26; index += 1) list.push(BAKERY_SENTENCES[(index + offset) % BAKERY_SENTENCES.length], specials[(index + offset) % specials.length]);
        const { deck } = createDeck({ text: list.join(" "), title: "Zkouška", subtitle: "", format }, measureFor);
        decks += 1;
        const slides = textSlides(deck);
        slides.slice(0, -1).forEach((slide, index) => {
          const body = plainText(slide.body).trim();
          if (inside.test(body)) cuts.push(`${format} +${offset} slide ${index + 1}: …${body.slice(-24)}`);
        });
      }
    }
    expect(decks).toBe(21);
    expect(cuts).toEqual([]);
  });
});

describe("planning the text that is drawn", () => {
  it("keeps a bold paragraph cut across slides inside the split height", () => {
    // Planned at the regular weight, two of the four 4:5 slides came out 716 px tall against the 680 px limit.
    for (const format of FORMATS) {
      const limit = splitHeight(FORMAT_HEIGHTS[format]);
      const { bodies, size } = paginateStory([`**${BAKERY}**`], { size: 36, measureFor, height: limit });
      expect(bodies.length).toBeGreaterThan(2);
      for (const body of bodies) {
        expect(body.startsWith("**") && body.endsWith("**")).toBe(true);
        expect(heightOfBody(body, size)).toBeLessThanOrEqual(limit);
      }
    }
  });

  it("measures the overflow head with its marks closed", () => {
    const { head, tail } = splitOverflow(`==${BAKERY}==`, 36, measureFor, 500);
    expect(head.endsWith("==") && tail.startsWith("==")).toBe(true);
    expect(heightOfBody(head, 36)).toBeLessThanOrEqual(500);
  });

  it("keeps formatting that runs from one sentence over a tall one into another", () => {
    // The run opens in the first sentence and closes in the last. The sentence between them is taller than a slide
    // and is cut: its pieces lost the formatting, and the two marks showed as text.
    const tall = `Potom ${Array.from({ length: 34 }, (_, index) => `jsme šli kolem řeky ${index + 1} a dál`).join(", ")}, až jsme došli domů.`;
    const story = `První věta je krátká. ${tall} Poslední věta je zase krátká.`;
    const styles = (body: string) => parseInline(body).filter((run) => run.text.trim()).map((run) => INLINE_MARKS.filter((mark) => run.style[mark]).join("+"));
    for (const [mark, name] of [["*", "italic"], ["**", "bold"], ["==", "mark"]] as const) {
      const bodies = textSlides(createDeck({ text: `${mark}${story}${mark}`, title: "Noční vlak", subtitle: "" }, measureFor).deck).map((slide) => slide.body);
      expect(bodies).toHaveLength(2);
      expect(bodies.map((body) => plainText(body)).join(" ")).toBe(story);
      expect(bodies.map(styles)).toEqual([[name], [name]]);
      // The overflow of a slide that opens with the tall sentence is cut the same way.
      const rest = story.slice(story.indexOf("Potom"));
      const moved = splitOverflow(`${mark}${rest}${mark}`, 44, measureFor, 300);
      expect([plainText(moved.head), plainText(moved.tail)].join(" ")).toBe(rest);
      expect([moved.head, moved.tail].map(styles)).toEqual([[name], [name]]);
    }
  });
});

/** Slides (all but the last) whose final paragraph opens a Czech quote and does not close it. */
function quoteCuts(slides: TextSlide[]): number {
  const count = (text: string, mark: string) => text.split(mark).length - 1;
  return slides.slice(0, -1).filter((slide) => {
    const last = slide.body.split("\n").pop() ?? "";
    return count(last, "„") > count(last, "“");
  }).length;
}

/** The story cut after its first `count` sentences, paragraphs kept. */
function storyOf(count: number): string {
  const units = STORY.split("\n\n").flatMap((paragraph) => paragraph.split(/(?<=[.!?“]) (?=[\p{Lu}„])/u).map((text, index) => ({ text, starts: index === 0 })));
  return units.slice(0, count).reduce((text, unit, index) => (index === 0 ? unit.text : `${text}${unit.starts ? "\n\n" : " "}${unit.text}`), "");
}

describe("speech", () => {
  it("keeps speech of normal length on one slide", () => {
    let decks = 0;
    let cuts = 0;
    for (const format of FORMATS) {
      for (let count = 12; count <= 41; count += 4) {
        const { deck } = createDeck({ text: storyOf(count), title: "Zkouška", subtitle: "", format }, measureFor);
        decks += 1;
        cuts += quoteCuts(textSlides(deck));
      }
    }
    expect(decks).toBe(24);
    expect(cuts).toBe(0);
  });

  it("breaks a long monologue at a sentence end", () => {
    // As one unit the monologue was cut between words: "…kde ji ucítil i listonoš na kole a s úsměvem" ⏎ "zpomalil."
    const monologue = `Pekař se usmál a řekl: „${BAKERY_SENTENCES.slice(0, 9).join(" ")}“ Potom odešel.`;
    for (const format of FORMATS) {
      const slides = textSlides(createDeck({ text: monologue, title: "Zkouška", subtitle: "", format }, measureFor).deck);
      expect(slides.length).toBeGreaterThan(1);
      for (const slide of slides) expect(plainText(slide.body).trim()).toMatch(/[.!?…]“?$/u);
    }
  });

  it("does not glue the rest of a paragraph to a quote closed the English way", () => {
    // 93 decks before: 10 slides ended in the middle of a sentence, 3 of them in a one-letter word.
    const words = `„Tak pojďte dál,” řekl pekař. ${BAKERY}`.split(" ");
    let decks = 0;
    const cuts: string[] = [];
    for (const format of FORMATS) {
      for (let offset = 0; offset <= 30; offset += 3) {
        const slides = textSlides(createDeck({ text: words.slice(offset).join(" "), title: "Zkouška", subtitle: "", format }, measureFor).deck);
        decks += 1;
        for (const slide of slides.slice(0, -1)) if (!/[.!?…]["“”]*$/u.test(plainText(slide.body).trim())) cuts.push(`${format} +${offset}: …${slide.body.slice(-24)}`);
      }
    }
    expect(decks).toBe(33);
    expect(cuts).toEqual([]);
  });

  it("keeps a two-sentence quotation whole wherever it falls in a paragraph", () => {
    const speech = "„Tak pojďte dál a sedněte si ke kamnům. Venku je dnes opravdu zima,“ řekl pekař.";
    let cuts = 0;
    for (let at = 1; at < BAKERY_SENTENCES.length; at += 2) {
      const text = [...BAKERY_SENTENCES.slice(0, at), speech, ...BAKERY_SENTENCES.slice(at)].join(" ");
      cuts += quoteCuts(textSlides(createDeck({ text, title: "Zkouška", subtitle: "" }, measureFor).deck));
    }
    expect(cuts).toBe(0);
  });

  it("breaks inside speech when nothing else fits", () => {
    const paragraph = "„První věta řeči je tady a je dost dlouhá. Druhá věta řeči je tady a je také dlouhá.“ Vyprávění pokračuje dál.";
    // One line fits a slide, so every sentence gets its own.
    const { bodies } = paginateStory([paragraph], { size: 36, measureFor, height: 60 });
    expect(bodies).toEqual(["„První věta řeči je tady a je dost dlouhá.", "Druhá věta řeči je tady a je také dlouhá.“", "Vyprávění pokračuje dál."]);
  });
});

describe("a sentence taller than a slide", () => {
  // The bakery paragraph with every full stop turned into a comma: 2,600 characters with no sentence end.
  const RUN_ON = BAKERY.replace(/\. /g, ", ").replace(/\.$/, "").split(" ");
  const lastWord = (body: string) => (plainText(body).trim().split(/\s+/).pop() ?? "").replace(/^[„“"'«(\[]+/u, "").replace(/[“”"'»)\],;:]+$/u, "");

  it("cuts run-on text at clause ends into even slides that end in no preposition", () => {
    // Before, on the same 93 decks (403 slides): 42 slides ended in a one-letter word and 34 in a preposition of two
    // or three letters, 59 of the 310 cuts fell at a comma, and the last slide was under half full in 67 decks.
    const stats = { decks: 0, slides: 0, cuts: 0, oneLetter: 0, preposition: 0, atClause: 0, tooTall: 0, lastUnderHalf: 0, emptiest: 1 };
    for (const format of FORMATS) {
      const limit = splitHeight(FORMAT_HEIGHTS[format]);
      for (let offset = 0; offset <= 30; offset += 1) {
        const { deck } = createDeck({ text: RUN_ON.slice(offset).join(" "), title: "Zkouška", subtitle: "", format }, measureFor);
        const slides = textSlides(deck);
        const fills = slides.map((slide) => heightOfBody(slide.body, deck.bodySize) / limit);
        stats.decks += 1;
        stats.slides += slides.length;
        stats.tooTall += fills.filter((fill) => fill > 1).length;
        stats.emptiest = Math.min(stats.emptiest, ...fills);
        if (fills[fills.length - 1] < 0.5) stats.lastUnderHalf += 1;
        for (const slide of slides.slice(0, -1)) {
          const word = lastWord(slide.body);
          stats.cuts += 1;
          if (isOneLetterWord(word)) stats.oneLetter += 1;
          else if (isPreposition(word)) stats.preposition += 1;
          if (/[,;:]$/u.test(plainText(slide.body).trim())) stats.atClause += 1;
        }
        expect(textSlides(deck).map((slide) => plainText(slide.body)).join(" ")).toBe(RUN_ON.slice(offset).join(" "));
      }
    }
    expect(stats).toMatchObject({ decks: 93, slides: 403, cuts: 310, oneLetter: 0, preposition: 0, atClause: 310, tooTall: 0, lastUnderHalf: 0 });
    expect(stats.emptiest).toBeGreaterThan(0.7);
  });

  it("keeps a number with its unit and a preposition with its noun when there is no comma to cut at", () => {
    const phrase = "šli jsme 5 km do kopce a potom 12 km z kopce k řece u města";
    const text = Array.from({ length: 60 }, () => phrase).join(" ");
    for (const height of [300, 420, 540, 680]) {
      const { bodies } = paginateStory([text], { size: 36, measureFor, height });
      expect(bodies.length).toBeGreaterThan(1);
      expect(bodies.join(" ")).toBe(text);
      for (const body of bodies.slice(0, -1)) {
        expect(body).not.toMatch(/(?:^| )(?:\d+|do|z|k|u|a)$/u);
        expect(heightOfBody(body, 36)).toBeLessThanOrEqual(height);
      }
    }
  });

  it("moves the overflow of one long sentence from a clause end", () => {
    const { head, tail } = splitOverflow(RUN_ON.join(" "), 36, measureFor, 500);
    expect(`${head} ${tail}`).toBe(RUN_ON.join(" "));
    expect(head).toMatch(/,$/u);
    expect(heightOfBody(head, 36)).toBeLessThanOrEqual(500);
    // The head is filled, not halved: one more clause would not fit.
    expect(heightOfBody(head, 36)).toBeGreaterThan(500 * 0.8);
  });

  it("does not cut a formatted date in one long sentence", () => {
    // The run-on text with no comma to cut at and a date after every ninth word, its day in bold. The rules read
    // the day as "13**.", tied nothing to it and took its full stop for a clause end: all 385 cuts fell after it.
    const words = RUN_ON.map((word) => word.replace(/,$/u, ""));
    const stats = { splits: 0, cuts: 0, insideDate: 0 };
    for (const format of FORMATS) {
      for (const size of [28, 36, 44]) {
        for (let offset = 0; offset < 9; offset += 1) {
          const text = `${words.map((word, index) => (index % 9 === offset ? `${word} **13**. 12. 2026` : word)).join(" ")}.`;
          const { bodies } = paginateStory([text], { size, measureFor, height: splitHeight(FORMAT_HEIGHTS[format]) });
          stats.splits += 1;
          stats.cuts += bodies.length - 1;
          stats.insideDate += bodies.slice(0, -1).filter((body) => /(?:13\.|12\.)$/u.test(plainText(body))).length;
          expect(bodies.map((body) => plainText(body)).join(" ")).toBe(plainText(text));
        }
      }
    }
    expect(stats).toEqual({ splits: 81, cuts: 379, insideDate: 0 });
  });

  it("gives a word that cannot be cut a slide of its own", () => {
    const { bodies } = paginateStory(["Nejneobhospodařovávatelnějšími"], { size: 36, measureFor, height: 20 });
    expect(bodies).toEqual(["Nejneobhospodařovávatelnějšími"]);
  });
});

describe("text with no place to break within what a slide holds", () => {
  // A body holds 2,000 characters. A link, a row of letters and numbers that the Czech rules tie to each other
  // have no place to break in more than that, and went to a slide whole: a carousel that could not be saved.
  const LINK = `https://example.com/cesta?${Array.from({ length: 150 }, (_, index) => `parametr${index}=hodnota${index}`).join("&")}`;
  const TEXTS = {
    link: `Odkaz najdeš tady: ${LINK} a to je vše.`,
    letters: `Slovo ${"a".repeat(2_001)} je dlouhé.`,
    path: `Odkaz https://example.com/${"cesta/".repeat(340)} konec.`,
    numbers: `Naměřené hodnoty: ${"12 15 18 21 24 27 30 ".repeat(100).trim()}.`,
    "bold numbers": `Tučná čísla: **${"12 15 18 21 24 27 30 ".repeat(120).trim()}** konec.`,
    "bold letters": `Tučně: **${"b".repeat(2_600)}** a dál.`,
    // The stars behind backslashes sit where the row would be cut: a cut between a backslash and its star would
    // turn both into something else.
    "escaped stars": `Hvězdičky ${"a".repeat(1_975)}${"\\*".repeat(8)}${"b".repeat(300)} konec.`,
    // A row of signs as a paste leaves it: a backslash before each one. All of it is marks and backslashes.
    "escaped signs": `Rovnítka ${"\\=".repeat(1_200)} konec.`,
    emoji: `Smajlíci ${"\u{1F600}".repeat(1_200)} konec.`,
  };
  const letters = (texts: string[]) => texts.map((text) => plainText(text)).join("").replace(/\s/g, "");

  it.each(Object.entries(TEXTS))("splits a story with such %s into a carousel that can be saved", (_, text) => {
    for (const format of FORMATS) {
      const made = createDeck({ text, title: "Noční vlak", subtitle: "", format }, measureFor);
      const bodies = textSlides(made.deck).map((slide) => slide.body);
      expect(Math.max(...bodies.map((body) => body.length))).toBeLessThanOrEqual(MAX_BODY_CHARS);
      expect(DeckSchema.safeParse(made.deck).success).toBe(true);
      // Every character is on a slide or handed back, and no formatting mark or backslash came out as text.
      expect(letters([...bodies, ...made.rest])).toBe(letters([text]));
      // No emoji is cut in half and no slide starts or ends with a space.
      expect(bodies.every((body) => !/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(body) && body === body.trim())).toBe(true);
    }
  });

  it("cuts tied numbers between two of them, never inside one", () => {
    // Cutting every 1,982 characters instead, wherever that falls, cut a number in two here and left a slide that
    // starts with a space. Over 60 seeded stories it parted 15 more words than this does.
    for (const text of [TEXTS.numbers, TEXTS["bold numbers"]]) {
      const made = createDeck({ text, title: "Noční vlak", subtitle: "" }, measureFor);
      const bodies = textSlides(made.deck).map((slide) => slide.body);
      expect(bodies.length).toBeGreaterThan(1);
      expect(bodies.map((body) => plainText(body)).join(" ").split(/\s+/)).toEqual(plainText(text).split(" "));
    }
  });

  it("cuts a single long word once for every body it fills, and nothing else", () => {
    const made = createDeck({ text: TEXTS.letters, title: "Noční vlak", subtitle: "" }, measureFor);
    expect(textSlides(made.deck).map((slide) => slide.body)).toEqual(["Slovo", "a".repeat(1_982), `${"a".repeat(19)} je dlouhé.`]);
  });

  it("keeps the carousel valid when such text is pasted into a slide and when the carousel is split again", () => {
    const small = createDeck({ text: "Krátký text o vlaku.", title: "Noční vlak", subtitle: "" }, measureFor).deck;
    for (const text of Object.values(TEXTS)) {
      const pasted = pasteIntoSlide(small, small.slides[1].id, 20, 20, `\n${text}\nDalší věta.`, measureFor);
      expect(DeckSchema.safeParse(pasted.deck).success).toBe(true);
      expect(letters(textSlides(pasted.deck).map((slide) => slide.body))).toBe(letters(["Krátký text o vlaku.", text, "Další věta."]));
      const again = resplitDeck(pasted.deck, measureFor);
      expect(DeckSchema.safeParse(again.deck).success).toBe(true);
      expect(letters([...textSlides(again.deck).map((slide) => slide.body), ...again.rest])).toBe(letters(["Krátký text o vlaku.", text, "Další věta."]));
    }
  });

  it("splits a story that is one row of 20,000 letters without delay", () => {
    const started = performance.now();
    const made = createDeck({ text: "x".repeat(20_000), title: "Noční vlak", subtitle: "" }, measureFor);
    // Measured: 33 ms on a busy machine.
    expect(performance.now() - started).toBeLessThan(2_000);
    expect(DeckSchema.safeParse(made.deck).success).toBe(true);
    expect(textSlides(made.deck).map((slide) => slide.body.length)).toEqual([...Array.from({ length: 10 }, () => 1_982), 180]);
  });

  /** Every letter of a text with the styles it is drawn in. */
  const styled = (text: string) => parseInline(text).flatMap((run) => [...run.text].filter((char) => char.trim()).map((char) => char + INLINE_MARKS.map((mark) => (run.style[mark] ? "1" : "0")).join(""))).join("");

  it("cuts a pasted row of signs between two of them, never between a backslash and its sign", () => {
    // A paste puts a backslash before every sign of such a row. The cut stepped back over every mark and backslash
    // before it, so each part of the row was one character and a slide could end between a backslash and its sign:
    // 90 of these 216 carousels drew something other than the paste, and making them took 45 s.
    const changed: string[] = [];
    let decks = 0;
    for (const format of FORMATS) {
      for (const size of [22, 36, 44]) {
        for (const sign of ["=", "*", "_", "~"]) {
          for (const lead of ["", "x"]) {
            for (const count of [1_500, 1_977, 2_400]) {
              const text = `Řada ${lead}${sign.repeat(count)} konec řady. Další věta.`;
              const made = createDeck({ text, title: "Noční vlak", subtitle: "", format, size }, measureFor);
              const bodies = textSlides(made.deck).map((slide) => slide.body);
              decks += 1;
              expect(DeckSchema.safeParse(made.deck).success).toBe(true);
              // What is drawn is what was pasted: every sign once, and no backslash.
              if ([...bodies, ...made.rest].map((body) => plainText(body)).join("").replace(/\s/g, "") !== text.replace(/\s/g, "")) changed.push(`${format} ${size} px, ${count} of ${lead}${sign}`);
            }
          }
        }
      }
    }
    expect(decks).toBe(216);
    expect(changed).toEqual([]);
  });

  it("splits a story with a row of 12,000 pasted signs without delay", () => {
    const started = performance.now();
    const made = createDeck({ text: `Čára ${"=".repeat(12_000)} konec.`, title: "Noční vlak", subtitle: "" }, measureFor);
    // Measured: 14 ms on a busy machine. Cut one character at a time, the row took 9 s.
    expect(performance.now() - started).toBeLessThan(2_000);
    expect(DeckSchema.safeParse(made.deck).success).toBe(true);
    // With its backslashes the row is 24,000 characters long: twelve full bodies and a rest.
    expect(textSlides(made.deck).map((slide) => slide.body.length)).toEqual([4, ...Array.from({ length: 12 }, () => 1_982), 223]);
  });

  it("cuts a row of signs typed in a slide between two marks", () => {
    // Typed, two signs are one mark and two backslashes one backslash. A cut inside a pair changed what is drawn,
    // in 20 of these 105 rows.
    const changed: string[] = [];
    for (const sign of ["=", "*", "_", "~", "\\"]) {
      for (let count = 1_990; count <= 2_010; count += 1) {
        const text = `Řada ${sign.repeat(count)} konec.`;
        const { bodies } = paginateStory([text], { size: 36, measureFor, height: splitHeight(FORMAT_HEIGHTS["4:5"]) });
        expect(Math.max(...bodies.map((body) => body.length))).toBeLessThanOrEqual(MAX_BODY_CHARS);
        if (bodies.map(styled).join("") !== styled(text)) changed.push(`${count} of ${sign}`);
      }
    }
    expect(changed).toEqual([]);
  });

  it("cuts a long word before the marks that stand at the cut", () => {
    // Parts of one long word in up to five styles, with the cut falling on every character of the marks between
    // them. A cut inside the marks parts a mark in two or leaves marks that format nothing at the end of a slide.
    // A cut that stepped back 8 characters at most did that in 13 of these 258 words.
    const WORDS = {
      "three styles": `**__==${"b".repeat(40)}==__****__==${"c".repeat(600)}==__**`,
      "five styles": `**__~~==*${"b".repeat(40)}*==~~__****__~~==*${"c".repeat(600)}*==~~__**`,
      "stars behind backslashes, then bold": `${"\\*".repeat(6)}**${"c".repeat(600)}**`,
    };
    const changed: string[] = [];
    for (const [name, word] of Object.entries(WORDS)) {
      for (let before = 1_900; before <= 1_985; before += 1) {
        const text = `Slovo ${"a".repeat(before)}${word} konec.`;
        const { bodies } = paginateStory([text], { size: 36, measureFor, height: splitHeight(FORMAT_HEIGHTS["4:5"]) });
        const whole = bodies.map(styled).join("") === styled(text);
        if (!whole || bodies.some((body) => /(?:\*\*\*\*|____|~~~~|====)$/u.test(body))) changed.push(`${name}, ${before} letters before`);
      }
    }
    expect(changed).toEqual([]);
  });
});

describe("even slides", () => {
  const fillsOf = (deck: Deck) => textSlides(deck).map((slide) => heightOfBody(slide.body, deck.bodySize) / splitHeight(FORMAT_HEIGHTS[deck.format]));

  it("spreads the text over the slides instead of leaving the remainder on the last one", () => {
    // The story and the bakery paragraph cut after 6 to 67 sentences, in three formats: 186 decks, 169 of them with
    // more than one slide. Filling every slide to the brim left the last one under half full in 73 decks; its mean
    // fill was 0.60 and the gap between the fullest and the emptiest slide of a deck 0.36 of the limit.
    const units = `${STORY}\n\n${BAKERY}`.split("\n\n").flatMap((paragraph) => paragraph.split(/(?<=[.!?“]) (?=[\p{Lu}„])/u).map((text, index) => ({ text, starts: index === 0 })));
    const stats = { decks: 0, multi: 0, slides: 0, lastUnderHalf: 0, tooTall: 0, quoteCuts: 0, lastFill: 0, spread: 0 };
    for (const format of FORMATS) {
      for (let count = 6; count <= units.length; count += 1) {
        const text = units.slice(0, count).reduce((out, unit, index) => (index === 0 ? unit.text : `${out}${unit.starts ? "\n\n" : " "}${unit.text}`), "");
        const { deck } = createDeck({ text, title: "Zkouška", subtitle: "", format }, measureFor);
        const fills = fillsOf(deck);
        stats.decks += 1;
        stats.slides += fills.length;
        stats.tooTall += fills.filter((fill) => fill > 1).length;
        if (fills.length < 2) continue;
        stats.multi += 1;
        stats.quoteCuts += quoteCuts(textSlides(deck));
        stats.lastFill += fills[fills.length - 1];
        stats.spread += Math.max(...fills) - Math.min(...fills);
        if (fills[fills.length - 1] < 0.5) stats.lastUnderHalf += 1;
      }
    }
    // The slide count is the one the first pass found: evening the slides out adds none.
    expect(stats).toMatchObject({ decks: 186, multi: 169, slides: 856, tooTall: 0, quoteCuts: 0 });
    // Measured: 1 deck (two slides sharing 1.03 slides of text), mean last fill 0.84, mean gap 0.14.
    expect(stats.lastUnderHalf).toBeLessThanOrEqual(3);
    expect(stats.lastFill / stats.multi).toBeGreaterThan(0.8);
    expect(stats.spread / stats.multi).toBeLessThan(0.18);
  });

  it("evens out the story in every format", () => {
    // 4:5 before: 636, 636, 585, 636 and 256 px of text on the five slides.
    for (const format of FORMATS) {
      const fills = fillsOf(createDeck({ text: STORY, title: "Zkouška", subtitle: "", format }, measureFor).deck);
      expect(fills[fills.length - 1]).toBeGreaterThan(0.55);
      expect(Math.max(...fills)).toBeLessThanOrEqual(1);
    }
    const heights = textSlides(createDeck({ text: STORY, title: "Zkouška", subtitle: "" }, measureFor).deck).map((slide) => Math.round(heightOfBody(slide.body, 36)));
    expect(heights).toHaveLength(5);
    expect(Math.max(...heights) - Math.min(...heights)).toBeLessThanOrEqual(60);
  });

  it("still starts a slide at a forced break and evens out each part on its own", () => {
    const first = BAKERY_SENTENCES.slice(0, 3).join(" ");
    const { bodies } = paginateStory(normalizeStoryText(`${first}\n---\n${BAKERY}`), { size: 36, measureFor, height: splitHeight(FORMAT_HEIGHTS["4:5"]) });
    expect(bodies[0]).toBe(first);
    expect(bodies[1].startsWith(BAKERY_SENTENCES[0])).toBe(true);
    expect(bodies.slice(1).join(" ")).toBe(BAKERY);
    const rest = bodies.slice(1).map((body) => heightOfBody(body, 36));
    expect(Math.max(...rest) - Math.min(...rest)).toBeLessThanOrEqual(110);
  });

  it("does not carry one line of a cut paragraph to the top of the next slide", () => {
    let alone = 0;
    for (let count = 20; count <= 41; count += 3) {
      const text = storyOf(count);
      const paragraphs = normalizeStoryText(text);
      const slides = textSlides(createDeck({ text, title: "Zkouška", subtitle: "" }, measureFor).deck);
      slides.slice(1).forEach((slide) => {
        const [top] = slide.body.split("\n");
        const continues = !paragraphs.some((paragraph) => paragraph.startsWith(top));
        if (continues && setBody(top, 36, measureFor).lines === 1 && slide.body.includes("\n")) alone += 1;
      });
    }
    expect(alone).toBe(0);
  });
});

describe("a heading and the text under it", () => {
  // One sentence of 317 characters: at 40 px on a square slide it fits under a heading, with nothing to spare for
  // the paragraph after it.
  const LONG = "Vlak stál na nádraží a nikdo nevystupoval, jen průvodčí chodil po peronu a díval se na hodiny, které ukazovaly půl čtvrté ráno, a z komína staré výtopny stoupal tenký proužek kouře, který se ztrácel v mlze nad kolejemi, zatímco v čekárně dřímal muž s kufrem na klíně a čekal na spoj, který měl přijet už před hodinou.";
  const HEADING = "**Druhá kapitola**";
  const TAIL = "Potom se rozednilo. Vlak konečně přijel.";
  const bodiesOf = (sentence: string, format: Format, size: number, tail: string) => {
    const text = `Úvodní odstavec příběhu o noční cestě.\n\n## Druhá kapitola\n\n${sentence}${tail ? `\n\n${tail}` : ""}`;
    const { deck } = createDeck({ text, title: "Noční vlak", subtitle: "", size, format }, measureFor);
    return { bodies: textSlides(deck).map((slide) => slide.body), size: deck.bodySize };
  };

  it("keeps a heading on the slide of the sentence that fits under it", () => {
    // Heading and sentence on one slide and sentence and last paragraph on one slide are equally even, and the
    // heading was the one left alone.
    expect(bodiesOf(LONG, "1:1", 40, TAIL).bodies).toEqual(["Úvodní odstavec příběhu o noční cestě.", `${HEADING}\n${LONG}`, TAIL]);
  });

  it("cuts a sentence that fits a slide but not the room under its heading", () => {
    // The sentence under the heading grows a word at a time, with and without a paragraph after it. Before, the
    // heading stood alone on 406 of these 2,916 decks. The price: on 198 of them a sentence that fits a slide by
    // itself is cut in two so that its start stays with the heading. The decks have 7,717 slides, 130 fewer.
    const words = `${LONG} ${LONG} ${LONG}`.replace(/\./g, ",").split(" ");
    const stats = { decks: 0, alone: 0, tooTall: 0, changed: 0, shrunk: 0, slides: 0, cutThoughItFits: 0 };
    for (const format of FORMATS) {
      const limit = splitHeight(FORMAT_HEIGHTS[format]);
      for (const size of [36, 40, 44]) {
        for (const tail of [TAIL, ""]) {
          for (let count = 10; count <= words.length; count += 1) {
            const sentence = `${words.slice(0, count).join(" ").replace(/,$/, "")}.`;
            const made = bodiesOf(sentence, format, size, tail);
            stats.decks += 1;
            stats.slides += made.bodies.length;
            if (made.size !== size) stats.shrunk += 1;
            if (made.bodies.includes(HEADING)) stats.alone += 1;
            if (made.bodies.some((body) => heightOfBody(body, made.size) > limit)) stats.tooTall += 1;
            if (made.bodies.join(" ").replace(/\s+/g, " ") !== `Úvodní odstavec příběhu o noční cestě. ${HEADING} ${sentence}${tail ? ` ${tail}` : ""}`) stats.changed += 1;
            if (!made.bodies.some((body) => body.includes(sentence)) && heightOfBody(sentence, made.size) <= limit) stats.cutThoughItFits += 1;
          }
        }
      }
    }
    expect(stats).toEqual({ decks: 2_916, alone: 0, tooTall: 0, changed: 0, shrunk: 0, slides: 7_717, cutThoughItFits: 198 });
  });

  it("gives the heading no slide of its own when more slides are asked for than the text has sentences", () => {
    const paragraphs = [HEADING, "První věta o vlaku. Druhá věta o lese. Třetí věta o sněhu."];
    const held = (slides: number) => paginateStory(paragraphs, { size: 36, measureFor, slides });
    expect(held(3)).toMatchObject({ bodies: [`${HEADING}\nPrvní věta o vlaku.`, "Druhá věta o lese.", "Třetí věta o sněhu."], count: { asked: 3, outcome: "met" } });
    expect(held(4)).toMatchObject({ bodies: held(3).bodies, count: { asked: 4, outcome: "fewer" } });
  });

  it("leaves a heading that fills more than half of a slide, and a bold paragraph of two sentences, as they were", () => {
    // Half a slide is too little room to cut the next sentence into: such a heading may stand alone.
    const tall = `**${BAKERY_SENTENCES.slice(0, 3).join(" ").replace(/\./g, ",")}**`;
    const height = splitHeight(FORMAT_HEIGHTS["1:1"]);
    expect(heightOfBody(tall, 44)).toBeGreaterThan(height / 2);
    const split = paginateStory([tall, LONG, TAIL], { size: 44, measureFor, height });
    expect(split.bodies).toEqual([tall, `${LONG}\n${TAIL}`]);
    const bold = "**První věta o vlaku. Druhá věta o lese.**";
    expect(paginateStory([bold, "Třetí věta o sněhu."], { size: 36, measureFor, slides: 3 }).bodies).toEqual(["**První věta o vlaku.**", "**Druhá věta o lese.**", "Třetí věta o sněhu."]);
  });
});

describe("slides that continue a paragraph", () => {
  it("says which bodies start inside a paragraph", () => {
    const paragraphs = normalizeStoryText(`${STORY}\n\n${BAKERY}`);
    for (const format of FORMATS) {
      const { bodies, continues } = paginateStory(paragraphs, { size: 36, measureFor, height: splitHeight(FORMAT_HEIGHTS[format]) });
      expect(continues).toHaveLength(bodies.length);
      bodies.forEach((body, index) => expect(continues[index]).toBe(!paragraphs.some((paragraph) => paragraph.startsWith(body.split("\n")[0]))));
      expect(continues.filter(Boolean).length).toBeGreaterThan(2);
    }
  });

  it("never marks the slide after a forced break, and keeps the list as long as the bodies when the story is cut", () => {
    const first = BAKERY_SENTENCES.slice(0, 3).join(" ");
    const height = splitHeight(FORMAT_HEIGHTS["4:5"]);
    const forced = paginateStory(normalizeStoryText(`${first}\n---\n${BAKERY}`), { size: 36, measureFor, height });
    expect(forced.continues.slice(0, 3)).toEqual([false, false, true]);
    const cut = paginateStory(normalizeStoryText(`${BAKERY}\n\n${BAKERY}\n\n${BAKERY}`), { size: 36, measureFor, height, maxSlides: 2 });
    expect(cut).toMatchObject({ truncated: true, size: 22, continues: [false, true] });
    expect(cut.bodies).toHaveLength(2);
    // A sentence taller than a slide: every piece after the first continues it.
    const pieces = paginateStory([BAKERY.replace(/\. /g, ", ")], { size: 36, measureFor, height });
    expect(pieces.continues).toEqual([false, ...pieces.bodies.slice(1).map(() => true)]);
  });

  it("says whether moved overflow starts inside a paragraph", () => {
    const inside = splitOverflow(BAKERY, 36, measureFor, 500);
    expect(inside.continues).toBe(true);
    expect(`${inside.head} ${inside.tail}`).toBe(BAKERY);
    const [one, two] = [BAKERY_SENTENCES.slice(0, 5).join(" "), BAKERY_SENTENCES.slice(5, 12).join(" ")];
    const between = splitOverflow(`${one}\n${two}`, 36, measureFor, heightOfBody(one, 36));
    expect(between).toEqual({ head: one, tail: two, continues: false });
    expect(splitOverflow(one, 36, measureFor, 2_000)).toEqual({ head: one, tail: "", continues: false });
  });
});

describe("speed", () => {
  // Eight copies of the story and the bakery paragraph in turn: 20,000 characters in 32 paragraphs.
  const LONGEST = Array.from({ length: 8 }, (_, index) => (index % 2 ? BAKERY : STORY)).join("\n\n").slice(0, 20_000);

  it("splits the longest story a carousel takes in well under a second", () => {
    // Before: 2.4 to 2.9 s for the prose and 3.3 to 5.9 s for the dialogue, per format. Now about 0.1 s.
    for (const text of [LONGEST, DIALOGUE]) {
      const paragraphs = normalizeStoryText(text);
      for (const format of FORMATS) {
        const started = performance.now();
        const { bodies } = paginateStory(paragraphs, { size: 36, measureFor, height: splitHeight(FORMAT_HEIGHTS[format]) });
        expect(performance.now() - started).toBeLessThan(1_500);
        expect(bodies.length).toBeGreaterThan(10);
        expect(bodies.length).toBeLessThanOrEqual(19);
      }
    }
  });

  it("gives the same slides as setting every candidate slide whole", () => {
    // Formatting inside sentences, which the one pass over a cut paragraph reads, and formatting that runs over a
    // sentence end, which it leaves to the slower way.
    const inside = BAKERY_SENTENCES.slice(0, 14).map((sentence, index) => (index % 3 ? sentence : sentence.replace(/^(\S+ \S+)/u, "**$1**").replace(/(\S+)\.$/u, "*$1*."))).join(" ");
    const across = `Ráno bylo __chladno. ${BAKERY_SENTENCES.slice(0, 9).join(" ")} Potom **vyšlo__ slunce.** ${BAKERY_SENTENCES.slice(9, 12).join(" ")} Konec.`;
    // The last two need a smaller size than asked: sizes that cannot fit are skipped, with the same result.
    const cases: Array<[string, Format, number?]> = [
      [STORY, "4:5"], [STORY, "3:4"], [STORY, "1:1"], [NUMBERS, "4:5"], [BAKERY, "1:1"], [`**${BAKERY}**`, "4:5"], [BAKERY.replace(/\. /g, ", "), "3:4"],
      [inside, "1:1"], [across, "1:1"],
      [`${STORY}\n---\n${NUMBERS}`, "4:5"], [STORY, "4:5", 3], [`${STORY}\n\n${BAKERY}`, "1:1", 5],
    ];
    for (const [text, format, maxSlides] of cases) {
      const paragraphs = normalizeStoryText(text);
      const options = { size: 36, measureFor, height: splitHeight(FORMAT_HEIGHTS[format]), maxSlides };
      const fast = paginateStory(paragraphs, options);
      expect(fast).toEqual(paginateStory(paragraphs, { ...options, cache: false }));
      if (maxSlides) expect(fast.size).toBeLessThan(36);
    }
    // A paragraph as a slide may hold it, with doubled spaces and a no-break space, is not read in one pass either.
    const typed = [BAKERY_SENTENCES.slice(0, 12).join("  ").replace(" ", "\u00a0")];
    const options = { size: 36, measureFor, height: splitHeight(FORMAT_HEIGHTS["1:1"]) };
    expect(paginateStory(typed, options)).toEqual(paginateStory(typed, { ...options, cache: false }));
  }, 30_000);

  // A dense paste with no blank line in it: one paragraph of 340 sentences, 19,951 characters.
  const DENSE = Array.from({ length: 340 }, (_, index) => `Vlak číslo ${index + 1} stál na nádraží a nikdo z něj nevystupoval.`).join(" ");
  const FIXTURES = ["bakery-paragraph", "hike-story", "paste-bakery", "paste-cabin", "paste-chat", "paste-chat-punctuated", "paste-list", "paste-markdown", "paste-poem", "trip-numbers"].map((name) => read(`${name}.txt`));

  it("counts the lines of a paragraph that grows a sentence at a time as setting it whole does", () => {
    // Every paragraph of every fixture by its sentences, and sentences with what the line breaker treats on its
    // own: seconds at the end, a compound, an address, a tie and formatting.
    const special = ["Závod doběhl za 12 s", "a potom ještě jednou za 9,58 s.", "Jel tudy rychlík Praha-Brno-Bratislava-Budapešť.", "Na ceduli stálo https://example.org/jizdni-rad/zimni/noc/vlak.", "Chata leží **1 020 m n. m.** a je *malá*.", "Přijel 13. 12. 2026 v 7 hodin."];
    const paragraphs = [...FIXTURES.flatMap((text) => normalizeStoryText(text)).filter((paragraph) => paragraph !== SLIDE_BREAK).map((paragraph) => sentences(paragraph)), special];
    const styles = [DEFAULT_TEXT_STYLE, { ...DEFAULT_TEXT_STYLE, align: "left" as const, uppercase: true, bodyFont: "literata" as const }];
    const stats = { beginnings: 0, different: 0 };
    for (const style of styles) {
      for (const size of [22, 30, 36, 44]) {
        const start = lineCounters(measureFor(bodyFont(size, style.bodyFont)), TEXT_WIDTH, { align: style.align, uppercase: style.uppercase, measureStyle: (run) => measureFor(bodyFont(size, style.bodyFont, run)) });
        for (const parts of paragraphs) {
          const add = start();
          parts.forEach((part, index) => {
            stats.beginnings += 1;
            if (add(part) !== setBody(parts.slice(0, index + 1).join(" "), size, measureFor, style).lines) stats.different += 1;
          });
        }
      }
    }
    expect(stats).toEqual({ beginnings: 1_528, different: 0 });
    // Counts of one maker share the parts they have set: "jel dál." after "Vlak" is not "dál." after "Vlak jel".
    // A line of 60 holds one of these words, so the lines are the words.
    const narrow = lineCounters((text) => text.length * 10, 60);
    const [one, two] = [narrow(), narrow()];
    expect([one("Vlak"), one("jel dál."), two("Vlak jel"), two("dál.")]).toEqual([1, 3, 2, 3]);
  });

  it("splits every fixture as it did when each cut paragraph was set by itself", () => {
    // Each fixture as pasted and as one paragraph, where every slide cuts it, and the two longest stories, in the
    // three formats, with and without a number of slides. "texts" is the way the split measured before.
    const pasted = [...FIXTURES, LONGEST, DIALOGUE].map((text) => normalizeStoryText(text));
    const joined = FIXTURES.map((text) => [normalizeStoryText(text).filter((paragraph) => paragraph !== SLIDE_BREAK && !paragraph.includes("*")).join(" ")]);
    let splits = 0;
    for (const paragraphs of [...pasted, ...joined]) {
      for (const format of FORMATS) {
        for (const slides of [undefined, 3, 8]) {
          const options = { size: 36, measureFor, height: splitHeight(FORMAT_HEIGHTS[format]), maxHeight: contentMax(FORMAT_HEIGHTS[format]), slides };
          expect(paginateStory(paragraphs, options)).toEqual(paginateStory(paragraphs, { ...options, cache: "texts" }));
          splits += 1;
        }
      }
    }
    expect(splits).toBe(198);
  });

  it("splits one long paragraph several times faster, into the same slides", () => {
    // Every candidate slide inside a paragraph was set from scratch: 13,211 settings of 8.26 million characters for
    // this story, 414 times its length. Measured: 1,339 ms before and 104 ms now, 13 times faster. With a blank
    // line after every 43rd sentence 552 and 54 ms; 800 sentences of four words in one paragraph 3,493 and 116 ms.
    const options = { size: 36, measureFor, height: splitHeight(FORMAT_HEIGHTS["4:5"]), maxHeight: contentMax(FORMAT_HEIGHTS["4:5"]) };
    const timed = (cache: true | "texts") => {
      const started = performance.now();
      const split = paginateStory([DENSE], { ...options, cache });
      return { split, took: performance.now() - started };
    };
    timed(true);
    const before = timed("texts");
    const now = [timed(true), timed(true)];
    expect(now[0].split).toEqual(before.split);
    expect(now[0].split).toMatchObject({ size: 28, truncated: false });
    expect(now[0].split.bodies).toHaveLength(16);
    expect(Math.min(...now.map((run) => run.took)) * 3).toBeLessThan(before.took);
  }, 60_000);
});

describe("a story too long for the smallest text", () => {
  const letters = (text: string) => plainText(text).replace(/\s/g, "");

  it("fills the slides further before it cuts anything off", () => {
    // The dialogue cut to 8,000 up to 20,000 characters, in three formats: 39 decks. Before, slides never took more
    // than the split height: 14 decks lost text, 29,820 characters in all. Measured now: 2 decks, 2,323 characters.
    const stats = { decks: 0, truncated: 0, lost: 0, invalid: 0, tooTall: 0, grown: 0 };
    for (const format of FORMATS) {
      const [usual, most] = [splitHeight(FORMAT_HEIGHTS[format]), contentMax(FORMAT_HEIGHTS[format])];
      for (let length = 8_000; length <= 20_000; length += 1_000) {
        const text = DIALOGUE.slice(0, length).replace(/\s+\S*$/, "");
        const { deck, truncated, rest } = createDeck({ text, title: "Zkouška", subtitle: "", format }, measureFor);
        const slides = textSlides(deck);
        const tallest = Math.max(...slides.map((slide) => heightOfBody(slide.body, deck.bodySize)));
        const lost = letters(text).length - slides.reduce((sum, slide) => sum + letters(slide.body).length, 0);
        stats.decks += 1;
        stats.lost += lost;
        if (truncated) stats.truncated += 1;
        if (!DeckSchema.safeParse(deck).success) stats.invalid += 1;
        if (tallest > most) stats.tooTall += 1;
        if (tallest > usual) stats.grown += 1;
        // Slides grow only at the smallest size, and what is cut off is handed back.
        if (deck.bodySize > 22) expect(tallest).toBeLessThanOrEqual(usual);
        expect(truncated).toBe(lost > 0);
        expect(letters(rest.join(" ")).length).toBe(lost);
      }
    }
    expect(stats).toMatchObject({ decks: 39, invalid: 0, tooTall: 0 });
    expect(stats.truncated).toBeLessThanOrEqual(3);
    expect(stats.lost).toBeLessThan(3_000);
    expect(stats.grown).toBeGreaterThanOrEqual(10);
  }, 30_000);

  it("grows only as far as the story needs", () => {
    const paragraphs = normalizeStoryText(DIALOGUE);
    const [usual, most] = [splitHeight(FORMAT_HEIGHTS["4:5"]), contentMax(FORMAT_HEIGHTS["4:5"])];
    const fixed = paginateStory(paragraphs, { size: 36, measureFor, height: usual });
    expect(fixed).toMatchObject({ truncated: true, size: 22 });
    expect(fixed.rest.length).toBeGreaterThan(20);
    const grown = paginateStory(paragraphs, { size: 36, measureFor, height: usual, maxHeight: most });
    expect(grown).toMatchObject({ truncated: false, size: 22, rest: [] });
    expect(grown.bodies.length).toBeLessThanOrEqual(19);
    const tallest = Math.max(...grown.bodies.map((body) => heightOfBody(body, 22)));
    expect(tallest).toBeGreaterThan(usual);
    // Two steps of four were enough, so the slides stop well short of the most a slide may hold.
    expect(tallest).toBeLessThanOrEqual(Math.round(usual + (most - usual) / 2));
    expect(grown.bodies.join("\n")).toBe(paragraphs.join("\n"));
  });

  it("hands back what was cut off, so nothing is lost", () => {
    const paragraphs = normalizeStoryText(DIALOGUE);
    const [usual, most] = [splitHeight(FORMAT_HEIGHTS["1:1"]), contentMax(FORMAT_HEIGHTS["1:1"])];
    const { bodies, rest, truncated } = paginateStory(paragraphs, { size: 36, measureFor, height: usual, maxHeight: most });
    expect(truncated).toBe(true);
    expect(bodies).toHaveLength(19);
    expect(rest.length).toBeGreaterThan(5);
    expect([...bodies.flatMap((body) => body.split("\n")), ...rest]).toEqual(paragraphs);
    const { rest: fromDeck, truncated: deckCut } = createDeck({ text: DIALOGUE, title: "Zkouška", subtitle: "", format: "1:1" }, measureFor);
    expect(deckCut).toBe(true);
    expect(fromDeck).toEqual(rest);
    expect(createDeck({ text: STORY, title: "Zkouška", subtitle: "" }, measureFor).rest).toEqual([]);
  });

  it("joins a cut paragraph in the rest and keeps the forced breaks", () => {
    const height = splitHeight(FORMAT_HEIGHTS["4:5"]);
    const whole = paginateStory([BAKERY, SLIDE_BREAK, BAKERY, SLIDE_BREAK, BAKERY], { size: 22, measureFor, height, maxSlides: 2 });
    expect(whole.bodies.join(" ")).toBe(BAKERY);
    expect(whole.rest).toEqual([BAKERY, SLIDE_BREAK, BAKERY]);
    // Cut in the middle of a bold paragraph: the rest is one bold paragraph, not a piece per slide.
    const bold = `**${BAKERY}**`;
    const cut = paginateStory([bold, bold], { size: 36, measureFor, height, maxSlides: 1 });
    expect(cut.truncated).toBe(true);
    expect(cut.rest).toHaveLength(2);
    expect(cut.rest[1]).toBe(bold);
    expect(cut.rest[0].startsWith("**") && cut.rest[0].endsWith("**")).toBe(true);
    expect(plainText(`${cut.bodies[0]} ${cut.rest[0]}`)).toBe(BAKERY);
    expect(cut.rest[0].slice(2, -2)).not.toContain("**");
  });

  it("keeps the text size when the story has more forced parts than a carousel has slides", () => {
    // Twenty parts never fit nineteen slides, whatever the size, and the text was shrunk to 22 px for nothing.
    const parts = Array.from({ length: 20 }, (_, index) => `Část ${index + 1} je krátká a vejde se na jeden snímek.`);
    const made = createDeck({ text: parts.join("\n\n---\n\n"), title: "Noční vlak", subtitle: "", size: 36 }, measureFor);
    expect(made).toMatchObject({ truncated: true, rest: [parts[19]] });
    expect(textSlides(made.deck).map((slide) => slide.body)).toEqual(parts.slice(0, 19));
    expect(made.deck.bodySize).toBe(36);
    // Twenty headings and a thread of twenty parts come out the same way.
    const chapters = Array.from({ length: 20 }, (_, index) => `## Kapitola ${index + 1}\n\nText kapitoly ${index + 1} je krátký.`).join("\n\n");
    expect(createDeck({ text: chapters, title: "Noční vlak", subtitle: "", size: 36 }, measureFor)).toMatchObject({ deck: { bodySize: 36 }, truncated: true, rest: ["**Kapitola 20**", "Text kapitoly 20 je krátký."] });
    const thread = Array.from({ length: 20 }, (_, index) => `${index + 1}/ Část ${index + 1} vlákna je krátká.`).join("\n\n");
    expect(createDeck({ text: thread, title: "Noční vlak", subtitle: "", size: 36 }, measureFor)).toMatchObject({ deck: { bodySize: 36 }, truncated: true, rest: ["Část 20 vlákna je krátká."] });
  });

  it("shrinks the text of such a story only as far as that keeps more of it", () => {
    // The third part is 920 px tall at 36 px, more than the 680 px of a slide. At 36 px it takes two slides and
    // part 19 is cut off with part 20. At 30 px it takes one, and only part 20 goes: as much as stayed at 22 px.
    const parts = Array.from({ length: 20 }, (_, index) => `Část ${index + 1} je krátká a vejde se na jeden snímek.`);
    parts[2] = BAKERY_SENTENCES.slice(0, 8).join(" ");
    expect(heightOfBody(parts[2], 36)).toBeGreaterThan(splitHeight(FORMAT_HEIGHTS["4:5"]));
    const text = parts.join("\n\n---\n\n");
    const made = createDeck({ text, title: "Noční vlak", subtitle: "", size: 36 }, measureFor);
    expect(made).toMatchObject({ deck: { bodySize: 30 }, truncated: true, rest: [parts[19]] });
    expect(textSlides(made.deck).map((slide) => slide.body)).toEqual(parts.slice(0, 19));
    // The slides are not filled further than they need to be either.
    expect(Math.max(...textSlides(made.deck).map((slide) => heightOfBody(slide.body, 30)))).toBeLessThanOrEqual(splitHeight(FORMAT_HEIGHTS["4:5"]));
    const paragraphs = normalizeStoryText(text);
    const height = splitHeight(FORMAT_HEIGHTS["4:5"]);
    expect(paginateStory(paragraphs, { measureFor, height, size: 36, minSize: 36 }).rest).toEqual([parts[18], SLIDE_BREAK, parts[19]]);
    expect(paginateStory(paragraphs, { measureFor, height, maxHeight: contentMax(FORMAT_HEIGHTS["4:5"]), size: 22 }).rest).toEqual([parts[19]]);
  });

  it("never plans a body longer than a slide may hold", () => {
    // At 22 px a slide filled to the top would take about 2,500 characters. A body holds 2,000.
    const most = contentMax(FORMAT_HEIGHTS["4:5"]);
    const paragraphs = normalizeStoryText(Array.from({ length: 4 }, () => BAKERY).join("\n\n"));
    for (const story of [paragraphs, [paragraphs.join(" ")], [paragraphs.join(" ").replace(/\. /g, ", ")]]) {
      const { bodies } = paginateStory(story, { size: 22, measureFor, height: most, maxSlides: 19 });
      expect(bodies.join(" ").replace(/\s+/g, " ")).toBe(story.join(" "));
      expect(Math.max(...bodies.map((body) => body.length))).toBeLessThanOrEqual(MAX_BODY_CHARS);
      expect(Math.max(...bodies.map((body) => heightOfBody(body, 22)))).toBeLessThanOrEqual(most);
      // The limit on length is what ends the slides here: none of them is full by height.
      expect(Math.max(...bodies.map((body) => heightOfBody(body, 22)))).toBeLessThan(most * 0.9);
    }
  });
});

describe("cutting and joining bodies", () => {
  const body = "První věta o vlaku. Druhá věta o lese.\nTřetí věta o sněhu. Čtvrtá věta o moři.";

  it("cuts a body after a number of sentences, counted from either end", () => {
    expect(cutBody(body, 1)).toEqual({ head: "První věta o vlaku.", tail: "Druhá věta o lese.\nTřetí věta o sněhu. Čtvrtá věta o moři.", continues: true, sentences: 4 });
    expect(cutBody(body, 2)).toEqual({ head: "První věta o vlaku. Druhá věta o lese.", tail: "Třetí věta o sněhu. Čtvrtá věta o moři.", continues: false, sentences: 4 });
    expect(cutBody(body, -1)).toMatchObject({ head: "První věta o vlaku. Druhá věta o lese.\nTřetí věta o sněhu.", tail: "Čtvrtá věta o moři.", continues: true });
    expect(cutBody(body, 0)).toMatchObject({ head: "", tail: body, continues: false });
    expect(cutBody(body, 9)).toMatchObject({ head: body, tail: "", continues: false });
    expect(cutBody(body, -9)).toMatchObject({ head: "", tail: body, continues: false });
    expect(cutBody(" \n ", 1)).toEqual({ head: "", tail: "", continues: false, sentences: 0 });
    expect(cutBody("Ráno bylo **chladno. Potom vyšlo slunce** a bylo teplo.", 1)).toMatchObject({ head: "Ráno bylo **chladno.**", tail: "**Potom vyšlo slunce** a bylo teplo." });
  });

  it("joins two bodies and says where the second one starts", () => {
    expect(joinAt("První.", "Druhá.", false)).toEqual({ body: "První.\nDruhá.", at: 7 });
    expect(joinAt("První. ", " Druhá.", true)).toEqual({ body: "První. Druhá.", at: 7 });
    expect(joinAt("Ráno bylo **chladno.**", "**Potom vyšlo slunce** a bylo teplo.", true)).toEqual({ body: "Ráno bylo **chladno. Potom vyšlo slunce** a bylo teplo.", at: 21 });
    // Bold that ends and italics that start at the join are two runs and stay two.
    expect(joinAt("Ráno bylo **chladno.**", "*Potom* vyšlo slunce.", true)).toEqual({ body: "Ráno bylo **chladno.** *Potom* vyšlo slunce.", at: 23 });
    expect(joinAt("", "Druhá.", true)).toEqual({ body: "Druhá.", at: 0 });
    expect(joinAt("První.", "  ", true)).toEqual({ body: "První.", at: 6 });
    // A forced break is never joined into a paragraph.
    expect(joinAt("První.\n---", "Druhá.", true)).toEqual({ body: "První.\n---\nDruhá.", at: 11 });
    expect(joinBodies("První.", "Druhá.", true)).toBe("První. Druhá.");
  });

  it("gives a body back when it is cut after any sentence and joined again", () => {
    const stories = [BAKERY, `**${BAKERY}**`, `Ráno bylo __chladno. ${BAKERY_SENTENCES.slice(0, 6).join(" ")} Potom **vyšlo__ slunce.** Konec.`, normalizeStoryText(STORY).join("\n")];
    let cuts = 0;
    for (const story of stories) {
      const { sentences: count } = cutBody(story, 0);
      for (let keep = 1; keep < count; keep += 1) {
        const { head, tail, continues } = cutBody(story, keep);
        const { body: joined, at } = joinAt(head, tail, continues);
        expect(joined).toBe(story);
        // The second part starts at `at`: the same letters as the tail, whatever marks the join took away.
        expect(joined.slice(at).replace(/[*_~=]/g, "")).toBe(tail.replace(/[*_~=]/g, ""));
        cuts += 1;
      }
    }
    expect(cuts).toBeGreaterThan(80);
  });

  it("does not double the star of italics that close at the start of the next sentence", () => {
    // Italics typed into a slide so that the closing star stands in front of the next sentence. Opening the italics
    // again in front of that star made "**", which was drawn as two stars.
    const typed = "Řekl *to potichu. *Pak odešel.";
    const styles = (text: string) => parseInline(text).flatMap((run) => [...run.text].filter((char) => char.trim()).map((char) => `${char}${run.style.italic ? "i" : ""}${run.style.bold ? "b" : ""}`)).join(" ");
    const cut = cutBody(typed, 1);
    expect(cut).toMatchObject({ head: "Řekl *to potichu.*", tail: "Pak odešel.", continues: true });
    expect(styles(joinBodies(cut.head, cut.tail, cut.continues))).toBe(styles(typed));
    // Two sentences of a line each on slides one line tall: the overflow and the split cut between them.
    const longer = "Řekl *to potichu a díval se z okna. *Pak odešel domů a už se nikdy nevrátil.";
    const halves = ["Řekl *to potichu a díval se z okna.*", "Pak odešel domů a už se nikdy nevrátil."];
    expect(heightOfBody(longer, 36)).toBeGreaterThan(60);
    expect(splitOverflow(longer, 36, measureFor, 60)).toMatchObject({ head: halves[0], tail: halves[1] });
    expect(paginateStory([longer], { size: 36, measureFor, height: 60 }).bodies).toEqual(halves);
    // Bold that goes on over the cut is opened again, the italics are not.
    const both = "Řekl **tučně *a potichu. *Pak odešel.** Konec.";
    expect(cutBody(both, 1)).toMatchObject({ head: "Řekl **tučně *a potichu.***", tail: "**Pak odešel.** Konec." });
    expect(styles(joinBodies(cutBody(both, 1).head, cutBody(both, 1).tail, true))).toBe(styles(both));
    // Bold that opens where the italics go on is another matter: both are open on the next slide.
    expect(plainText(cutBody("Řekl *to potichu. **Pak** odešel.* Konec.", 1).tail)).toBe("Pak odešel. Konec.");
  });
});

describe("the smallest size", () => {
  const height = splitHeight(FORMAT_HEIGHTS["4:5"]);

  it("shrinks no further than it is told to", () => {
    const paragraphs = normalizeStoryText(BAKERY);
    const free = paginateStory(paragraphs, { size: 36, measureFor, height, maxSlides: 2 });
    expect(free.truncated).toBe(false);
    expect(free.size).toBeLessThan(36);
    const held = paginateStory(paragraphs, { size: 36, minSize: 36, measureFor, height, maxSlides: 2 });
    expect(held).toMatchObject({ size: 36, truncated: true });
    expect(held.bodies).toHaveLength(2);
    expect(`${held.bodies.join(" ")} ${held.rest.join(" ")}`).toBe(BAKERY);
    // A smallest size above the asked one changes nothing: the asked size is the only one tried.
    expect(paginateStory(paragraphs, { size: 30, minSize: 40, measureFor, height, maxSlides: 2 }).size).toBe(30);
  });

  it("tries the smallest size also when the steps from an odd size would pass it by", () => {
    // Before, sizes went 23, 21: 22 px was never tried and the story was cut although it fits there.
    const slidesAt = (paragraphs: string[], size: number) => paginateStory(paragraphs, { size, minSize: size, measureFor, height, maxSlides: 99 }).bodies.length;
    let found = 0;
    for (let count = 8; count <= BAKERY_SENTENCES.length && found < 3; count += 1) {
      const paragraphs = [BAKERY_SENTENCES.slice(0, count).join(" ")];
      const [at23, at22] = [slidesAt(paragraphs, 23), slidesAt(paragraphs, 22)];
      if (at22 >= at23) continue;
      found += 1;
      expect(paginateStory(paragraphs, { size: 23, measureFor, height, maxSlides: at22 })).toMatchObject({ size: 22, truncated: false, rest: [] });
    }
    expect(found).toBeGreaterThan(0);
  });
});

describe("shrinking a slide's text to fit", () => {
  /** The size the text ends at when it shrinks a px at a time, as it did before: the first size that fits. */
  const stepwise = (slide: TextSlide, deck: Deck, measure: MeasureFor) => {
    const style = textStyle(deck, slide);
    const room = bodyRoom(slide, deck, measure);
    const heightAt = (size: number) => bodyHeight(setBody(slide.body, size, measure, style), size, style.lineHeight);
    let size = deck.bodySize;
    while (heightAt(size) > room && size > BODY_SIZE_MIN) size -= 1;
    return { size, overflow: heightAt(size) > room };
  };
  /** Bodies of every length: the bakery paragraph and the story, cut after each sentence or paragraph. */
  const bodiesToTry = [
    ...BAKERY_SENTENCES.map((_, index) => BAKERY_SENTENCES.slice(0, index + 1).join(" ")).filter((body) => body.length <= MAX_BODY_CHARS && body.length > 400),
    ...normalizeStoryText(STORY).map((_, index, all) => all.slice(0, index + 1).join("\n")).filter((body) => body.length <= MAX_BODY_CHARS && body.length > 400),
  ];

  it("ends at the same size as shrinking a px at a time", () => {
    const stats = { slides: 0, shrunk: 0, overflowing: 0, different: 0 };
    for (const format of FORMATS) {
      for (const bodySize of [44, 37, 30]) {
        const base = { ...createDeck({ text: "Krátký text.", title: "Zkouška", subtitle: "", format }, measureFor).deck, bodySize };
        const [slide] = textSlides(base);
        for (const body of bodiesToTry) {
          for (const quote of ["", "Chléb se peče v noci."]) {
            const deck = updateSlide(base, slide.id, { body, quote });
            const [edited] = textSlides(deck);
            const expected = stepwise(edited, deck, measureFor);
            const { warnings } = layoutText(edited, deck, measureFor);
            const size = warnings.flatMap((warning) => (warning.kind === "shrunk" ? [warning.size] : []))[0] ?? bodySize;
            stats.slides += 1;
            if (expected.size < bodySize) stats.shrunk += 1;
            if (expected.overflow) stats.overflowing += 1;
            if (size !== expected.size || warnings.some((warning) => warning.kind === "overflow") !== expected.overflow) stats.different += 1;
          }
        }
      }
    }
    // Measured: 324 slides, 214 of them shrunk, 6 too full even at the smallest size, none different.
    expect(stats.slides).toBeGreaterThan(250);
    expect(stats.shrunk).toBeGreaterThan(150);
    expect(stats.overflowing).toBeGreaterThan(0);
    expect(stats.different).toBe(0);
  });

  it("is never taller at a smaller size", () => {
    // Halving is only right when this holds: once the text fits at a size, it fits at every smaller one.
    let taller = 0;
    let pairs = 0;
    for (const body of bodiesToTry) {
      let above = Number.POSITIVE_INFINITY;
      for (let size = 44; size >= BODY_SIZE_MIN; size -= 1) {
        const height = heightOfBody(body, size);
        if (height > above) taller += 1;
        above = height;
        pairs += 1;
      }
    }
    expect(pairs).toBeGreaterThan(300);
    expect(taller).toBe(0);
  });

  it("sets the text far fewer times", () => {
    const counting = () => {
      let calls = 0;
      const measure: MeasureFor = (font) => {
        const width = measureFor(font);
        return (text) => {
          calls += 1;
          return width(text);
        };
      };
      return { measure, calls: () => calls };
    };
    const base = { ...createDeck({ text: "Krátký text.", title: "Zkouška", subtitle: "" }, measureFor).deck, bodySize: 44 };
    const [slide] = textSlides(base);
    const deck = updateSlide(base, slide.id, { body: BAKERY_SENTENCES.slice(0, 15).join(" ") });
    const [edited] = textSlides(deck);
    const before = counting();
    const { size } = stepwise(edited, deck, before.measure);
    expect(size).toBeLessThan(34);
    const now = counting();
    expect(layoutText(edited, deck, now.measure).warnings).toContainEqual({ kind: "shrunk", size });
    // A px at a time set the text at every size on the way down. Halving sets it about five times.
    expect(now.calls()).toBeLessThan(before.calls() / 2);
  });
});
