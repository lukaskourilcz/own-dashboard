import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createDeck } from "@/lib/text-carousels/deck";
import { plainText } from "@/lib/text-carousels/inline";
import { bodyHeight, setBody, splitHeight } from "@/lib/text-carousels/layout";
import { metricsMeasureFor } from "@/lib/text-carousels/metrics";
import { DEFAULT_TEXT_STYLE, FORMAT_HEIGHTS, FORMATS, type Deck, type TextSlide } from "@/lib/text-carousels/model";
import { normalizeStoryText } from "@/lib/text-carousels/normalize";
import { paginateStory, sentences, splitOverflow } from "@/lib/text-carousels/paginate";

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
});

// Keeps the fixture in use until the tests of the split itself arrive.
void STORY;
