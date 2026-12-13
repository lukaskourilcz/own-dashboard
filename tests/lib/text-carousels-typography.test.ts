import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { isOneLetterWord, isPreposition } from "@/lib/text-carousels/czech";
import { createDeck } from "@/lib/text-carousels/deck";
import { layoutSlide, setBody, TEXT_WIDTH, bodyFont } from "@/lib/text-carousels/layout";
import { metricsMeasureFor } from "@/lib/text-carousels/metrics";
import { coverStyle, DEFAULT_TEXT_STYLE, type Align, type CoverSlide, type TextSlide } from "@/lib/text-carousels/model";
import { normalizeStoryText } from "@/lib/text-carousels/normalize";
import { balanceLines, hyphenParts, tieWords, typeset, type SetLine } from "@/lib/text-carousels/typeset";

// Two synthetic texts: a hiking story with speech, and a trip notice full of dates, sums, units and titles.
const read = (name: string) => fs.readFileSync(path.join(__dirname, "../fixtures/text-carousels", name), "utf8").trim();
const STORY = read("hike-story.txt");
const NUMBERS = read("trip-numbers.txt");
const SIZES = [28, 30, 32, 34, 36, 38, 40, 42, 44];

/** Pairs the Czech rules never part. A split shows as the first part ending one line and the second starting the next. */
const WHOLE = [
  "13. 12.", "100 Kč", "20 %", "80 Kč", "5 km", "12 min", "č. 7", "J. Novák", "MUDr. Eva", "s. r. o.", "tj. stejná", "např. bundu", "−5 °C",
  "1 020 m n. m.", "1 500 Kč", "30. 11.", "2 350,50 Kč", "§ 5", "odst. 2", "tel. 123 456 789", "12,5 km", "640 m", "s. 15", "1 : 50 000", "3 × 200 Kč", "p. Dvořák",
  "5–10 km", "100–150 Kč", "2 mil. Kč", "299 Kč/měsíc", "100,- Kč", "20–30 %", "3 tis. EUR", "1,2 mil. Kč/rok", "4 mil. Kč",
  "1 500–2 000 Kč", "8–10 000", "250 000–300 000 Kč",
];

/** Sentences with a range, a sum in millions, a price per unit and a sum written with a dash, behind several openings. */
const SUMS = [
  "Podle mapy nás dnes čekalo ještě dalších 5–10 km prudkého stoupání do sedla.",
  "Oběd na chatě vyjde podle hospodského kolem 100–150 Kč na osobu a den.",
  "Oprava střechy nádraží nakonec stála přes 2 mil. Kč a trvala rok.",
  "Permanentka na lanovku nás loni stála 299 Kč/měsíc a vyplatila se.",
  "Polévka byla letos o něco dražší, za 100,- Kč, a sleva pro děti dělala 20–30 % ceny.",
  // The unit ends the sentence, closes a quotation or says what the sum is for.
  "Oprava střechy starého nádraží nakonec stála přes 2 mil. Kč. Trvala celý rok a nikdo si nestěžoval.",
  "Nový most přes řeku pod nádražím postavili podle starosty za 3 tis. EUR.",
  "Provoz horské chaty stojí obec každý rok kolem 1,2 mil. Kč/rok a hosté platí jen část.",
  "Hospodský jen pokrčil rameny: „Ta nová lanovka nás stála 4 mil. Kč.“ A pak se dlouho díval z okna.",
  // A range written with groups of thousands.
  "Nocleh na chatě vyjde podle sezony na 1 500–2 000 Kč za osobu a noc.",
  "Na letní slavnost pod hradem přijde každý rok kolem 8–10 000 lidí z celého kraje.",
  "Oprava lávky přes potok má podle obce stát 250 000–300 000 Kč a potrvá do zimy.",
];
const OPENINGS = ["", "Bylo ticho. ", "Vyšli jsme brzy. ", "Ráno bylo chladno. ", "Nikdo nic neříkal. "];

type Stats = { lines: number; oneLetter: number; prepositions: number; orphans: number; stubs: number; loose: number; veryLoose: number; ragged: number; overfull: number; unfilled: number; split: string[] };

function gaps(line: SetLine): number[] {
  const out: number[] = [];
  for (let i = 1; i < line.words.length; i += 1) {
    const gap = line.words[i].x - (line.words[i - 1].x + line.words[i - 1].width);
    if (gap > 0.01) out.push(gap);
  }
  return out;
}

function measureText(text: string, align: Align): Stats {
  const stats: Stats = { lines: 0, oneLetter: 0, prepositions: 0, orphans: 0, stubs: 0, loose: 0, veryLoose: 0, ragged: 0, overfull: 0, unfilled: 0, split: [] };
  for (const size of SIZES) {
    const space = metricsMeasureFor(bodyFont(size, "figtree"))(" ");
    const set = setBody(normalizeStoryText(text).join("\n"), size, metricsMeasureFor, { ...DEFAULT_TEXT_STYLE, align });
    for (const paragraph of set.paragraphs) {
      const flat = paragraph.map((line) => line.words.map((word) => word.text).join(" ")).join("⏎");
      for (const phrase of WHOLE) {
        const parts = phrase.split(" ");
        for (let cut = 1; cut < parts.length; cut += 1) {
          if (flat.includes(`${parts.slice(0, cut).join(" ")}⏎${parts.slice(cut).join(" ")}`)) stats.split.push(`${phrase} @${size}`);
        }
      }
      paragraph.forEach((line, index) => {
        stats.lines += 1;
        const last = index === paragraph.length - 1;
        const end = line.words[line.words.length - 1];
        const right = end.x + end.width;
        if (right > TEXT_WIDTH + 0.5) stats.overfull += 1;
        if (!last) {
          if (isOneLetterWord(end.text)) stats.oneLetter += 1;
          else if (isPreposition(end.text)) stats.prepositions += 1;
          if (align === "justify") {
            if (!line.justified) stats.ragged += 1;
            else if (Math.abs(right - TEXT_WIDTH) > 0.5) stats.unfilled += 1;
            if (Math.max(0, ...gaps(line)) > 2 * space) stats.loose += 1;
            if (Math.max(0, ...gaps(line)) > 3 * space) stats.veryLoose += 1;
          }
        } else if (paragraph.length > 1) {
          if (line.words.length === 1) stats.orphans += 1;
          else if (right - line.words[0].x < 0.2 * TEXT_WIDTH) stats.stubs += 1;
        }
      });
    }
  }
  return stats;
}

describe("Czech typesetting of a whole story", () => {
  const texts = { STORY, NUMBERS };

  for (const [name, text] of Object.entries(texts)) {
    for (const align of ["justify", "left", "center"] as Align[]) {
      it(`${name} ${align}: keeps the Czech line-end rules at every size`, () => {
        const stats = measureText(text, align);
        // Never: a one-letter preposition or conjunction at a line end, a number parted from its unit, a date,
        // a title or an abbreviation cut in two.
        expect(stats.oneLetter).toBe(0);
        expect(stats.split).toEqual([]);
        // No word alone and no stub on the last line of a paragraph.
        expect(stats.orphans).toBe(0);
        expect(stats.stubs).toBe(0);
        expect(stats.overfull).toBe(0);
        if (align === "justify") {
          // Justified text trades: a preposition ends a line only where the other choice is a far looser line.
          expect(stats.prepositions / stats.lines).toBeLessThan(0.005);
          expect(stats.unfilled).toBe(0);
          expect(stats.ragged).toBeLessThanOrEqual(1);
          expect(stats.loose / stats.lines).toBeLessThan(0.25);
          expect(stats.veryLoose / stats.lines).toBeLessThan(0.04);
        } else {
          expect(stats.prepositions).toBe(0);
        }
      });
    }
  }

  it("keeps a range, a sum and a price per unit with their unit", () => {
    const text = OPENINGS.flatMap((opening) => SUMS.map((sentence) => opening + sentence)).join("\n\n");
    expect(measureText(text, "justify").split).toEqual([]);
    expect(measureText(text, "left").split).toEqual([]);
  });

  it("does not hold the preposition s to the number before it", () => {
    // Read as seconds, "2019 s" was a tie: with "v roce" and "kamarády" four words made one block and the line
    // before it was too loose to justify.
    const sentences = [
      "Poprvé jsme tu trasu šli na podzim v roce 2019 s kamarády z vysoké školy a tehdy pršelo celý den.",
      "Na start jsme dorazili až v 6 s batohy plnými jídla a s mapou, kterou nikdo neuměl číst.",
      "Z chaty jsme vyšli ve 20:15 s čelovkami na hlavě a s termoskou horkého čaje.",
      "Naposledy jsme tu byli na jaře 2021 s dětmi a tehdy ležel na hřebeni ještě sníh.",
    ];
    const first = setBody(`Vyšli jsme brzy. ${sentences[0]}`, 31, metricsMeasureFor, DEFAULT_TEXT_STYLE).paragraphs[0];
    expect(first[0].justified).toBe(true);
    // The four sentences behind five openings at nine sizes: 180 paragraphs, 396 lines.
    const stats = measureText(OPENINGS.flatMap((opening) => sentences.map((sentence) => opening + sentence)).join("\n\n"), "justify");
    // Before: 16 lines too loose to justify, 30 very loose ones, 84 loose ones and 4 that ended in a preposition.
    expect(stats.ragged).toBe(0);
    expect(stats.veryLoose).toBeLessThanOrEqual(16);
    expect(stats.loose).toBeLessThanOrEqual(68);
    expect(stats.prepositions).toBe(0);
    // The price: 6 paragraphs end in a line of one word, 3 before.
    expect(stats.orphans).toBeLessThanOrEqual(6);
  });

  it("keeps the s of seconds with its number at the end of a paragraph", () => {
    // Read as the preposition, a bare "s" that ends a paragraph could be left alone on the last line.
    const sentences = [
      "Poslední úsek do sedla jsme běželi a stovku pod vrcholem jsme zvládli za 12 s",
      "Lanovka nás vyvezla nahoru rychleji, než jsme čekali, a dveře se zavřely za 9 s",
      "Voda v kotlíku se na vařiči začala vařit už po 30 s",
    ];
    const lastLine = (text: string, size: number, align: Align = "justify") => setBody(text, size, metricsMeasureFor, { ...DEFAULT_TEXT_STYLE, align }).paragraphs[0].at(-1)?.words.map((word) => word.text) ?? [];
    expect(lastLine(sentences[0], 28)).not.toEqual(["s"]);
    // The three sentences behind five openings at every size from 22 to 44, justified and flush left: 690 settings,
    // 8 of which left the s alone.
    const parted: string[] = [];
    for (const sentence of sentences) {
      for (const opening of OPENINGS) {
        for (let size = 22; size <= 44; size += 1) {
          for (const align of ["justify", "left"] as Align[]) {
            if (lastLine(opening + sentence, size, align)[0] === "s") parted.push(`${sentence.slice(-6)} @${size} ${align}`);
          }
        }
      }
    }
    expect(parted).toEqual([]);
    // Only the end of the paragraph says seconds. Inside it the s is still the preposition and may start a line.
    const inside = setBody("Vyšli jsme brzy. Poprvé jsme tu trasu šli na podzim v roce 2019 s kamarády z vysoké školy a tehdy pršelo celý den.", 31, metricsMeasureFor, DEFAULT_TEXT_STYLE).paragraphs[0];
    expect(inside[1].words[0].text).toBe("s");
  });

  it("lets a line end after the letter of plán A", () => {
    // Tied like the conjunction, the A could only start a line and took "selhal" with it.
    const sentences = [
      "Když začalo pršet, bylo jasné, že plán A selhal a musíme vymyslet něco jiného.",
      "Na rozcestí se ukázalo, že skupina A šla po hřebeni a skupina B údolím podél řeky.",
      "Nakonec zvítězila varianta A před všemi ostatními, protože byla nejkratší a vedla lesem.",
      "Na mapě byl vyznačen bod A u nádraží a bod B až za poslední chatou na hřebeni.",
    ];
    const first = setBody(`Vyšli jsme brzy. ${sentences[0]}`, 35, metricsMeasureFor, DEFAULT_TEXT_STYLE).paragraphs[0];
    expect(first[0].words.at(-1)?.text).toBe("A");
    // The four sentences behind five openings at nine sizes: 180 paragraphs, 385 lines.
    const paragraphs = OPENINGS.flatMap((opening) => sentences.map((sentence) => opening + sentence));
    const ends = SIZES.flatMap((size) => paragraphs.flatMap((paragraph) => setBody(paragraph, size, metricsMeasureFor, DEFAULT_TEXT_STYLE).paragraphs[0].slice(0, -1).map((line) => line.words.at(-1)?.text ?? "")));
    // Only the letter ends a line (21 lines), never the small words a, u and v of the same sentences.
    expect([...new Set(ends.filter(isOneLetterWord))]).toEqual(["A"]);
    // Nothing gets looser for it. Before: 13 very loose lines, 3 too loose to justify, 2 last lines of one word.
    const stats = measureText(paragraphs.join("\n\n"), "justify");
    expect(stats.loose).toBeLessThanOrEqual(78);
    expect(stats.veryLoose).toBeLessThanOrEqual(11);
    expect(stats.ragged).toBeLessThanOrEqual(2);
    expect(stats.orphans).toBeLessThanOrEqual(1);
  });

  it("stretches the space of a tie like any other space of a justified line", () => {
    const set = setBody(STORY.split("\n")[0], 36, metricsMeasureFor, { ...DEFAULT_TEXT_STYLE, align: "justify" });
    const line = set.paragraphs[0].find((candidate) => candidate.justified && candidate.words.some((word, index) => index < candidate.words.length - 1 && isOneLetterWord(word.text)));
    expect(line).toBeDefined();
    const all = gaps(line!);
    expect(all.length).toBe(line!.words.length - 1);
    expect(Math.max(...all) - Math.min(...all)).toBeLessThan(0.01);
  });

  it("breaks an address at its own signs instead of running off the slide", () => {
    const body = "Více najdete na https://example.com/velmi/dlouha/adresa/ktera/se/nevejde/na/jeden/radek/slidu a to je vše.";
    const set = setBody(body, 36, metricsMeasureFor, DEFAULT_TEXT_STYLE);
    expect(set.tooWide).toEqual([]);
    for (const line of set.paragraphs[0]) {
      const end = line.words[line.words.length - 1];
      expect(end.x + end.width).toBeLessThanOrEqual(TEXT_WIDTH + 0.5);
    }
    const text = set.paragraphs[0].map((line) => line.words.map((word) => word.text).join(" ")).join(" ");
    // Nothing is added at the break: put together again, the address is as typed.
    expect(text.replace(/(?<=[/._-]) /g, "")).toContain("https://example.com/velmi/dlouha/adresa/ktera/se/nevejde/na/jeden/radek/slidu");
  });

  it("leaves no -li to start a line, in capitals either", () => {
    expect(hyphenParts("nepřijedeme-li")).toEqual(["nepřijedeme-li"]);
    expect(hyphenParts("NEPŘIJEDEME-LI")).toEqual(["NEPŘIJEDEME-LI"]);
    expect(hyphenParts("NEPŘIJEDEME-LI,")).toEqual(["NEPŘIJEDEME-LI,"]);
    // A compound in capitals still breaks, also before a part that only starts with LI.
    expect(hyphenParts("ČESKO-LITEVSKÝ")).toEqual(["ČESKO-", "LITEVSKÝ"]);
    // The slide's capitals are put on before the word is cut, so the body text met the rule in capitals.
    const firsts: string[] = [];
    for (const size of SIZES) {
      for (const opening of OPENINGS) {
        const set = setBody(`${opening}Řekl nám, že nepřijedeme-li do večera, nebude už na nás nikdo čekat.`, size, metricsMeasureFor, { ...DEFAULT_TEXT_STYLE, uppercase: true });
        firsts.push(...set.paragraphs[0].map((line) => line.words[0].text));
      }
    }
    expect(firsts.filter((word) => word.startsWith("-"))).toEqual([]);
  });

  it("leaves room for the repeated hyphen in front of a piece cut to the width of the line", () => {
    // The part after the hyphen is wider than the line and is cut to fit it. The first piece starts its line behind
    // the repeated hyphen, which has to fit too.
    const past: string[] = [];
    for (const size of [22, 24, 26, ...SIZES]) {
      for (const opening of OPENINGS) {
        for (const align of ["justify", "left"] as Align[]) {
          const laugh = `ha-h${"a".repeat(140)}`;
          const set = setBody(`${opening}Řekl jen ${laugh} a odešel.`, size, metricsMeasureFor, { ...DEFAULT_TEXT_STYLE, align });
          const lines = set.paragraphs[0];
          for (const line of lines) {
            const end = line.words[line.words.length - 1];
            if (end.x + end.width > TEXT_WIDTH + 0.01) past.push(`@${size} ${align} ${(end.x + end.width - TEXT_WIDTH).toFixed(2)}`);
          }
          // Nothing is lost: without the repeated hyphens the pieces give the word back. It is reported as too wide.
          const text = lines.map((line) => line.words.map((word) => word.text).join("")).join("").replace(/ha--h/, "ha-h");
          expect(text).toContain(laugh);
          expect(set.tooWide).toEqual([laugh]);
        }
      }
    }
    expect(past).toEqual([]);
  });

  it("never cuts a run of emoji between the two halves of one emoji", () => {
    // An emoji is two code units. A measure that counts units, as a browser does at the smallest sizes when the
    // half is narrower than the whole, puts the cut inside one of them. A lone half is drawn as an empty box.
    const halves = (text: string) => {
      const first = text.charCodeAt(0);
      const last = text.charCodeAt(text.length - 1);
      return (first >= 0xdc00 && first <= 0xdfff) || (last >= 0xd800 && last <= 0xdbff);
    };
    for (const width of [215, 225, 15]) {
      const run = "😀".repeat(30);
      const set = typeset([`Smích ${run} a konec.`], (text) => text.length * 10, width, { align: "left" });
      const words = set.paragraphs[0].flatMap((line) => line.words.map((word) => word.text));
      expect(words.filter(halves)).toEqual([]);
      expect(words.join("")).toBe(`Smích${run}akonec.`);
    }
  });

  it("leaves an address with a hyphen whole and adds no hyphen to it", () => {
    // A web or e-mail address is no compound: a hyphen repeated on the next line would be read as part of it.
    const samples = [
      ["Fotky z celé cesty jsou na www.nase-hory.example/fotky/letni-prechod a přidáme další.", "www.nase-hory.example/fotky/letni-prechod"],
      ["Napsat nám můžete kdykoli na adresu redakce@prechod-hrebene.example a odpovíme.", "redakce@prechod-hrebene.example"],
    ];
    const added: string[] = [];
    const cut: string[] = [];
    let flushLeft = 0;
    for (const [sentence, address] of samples) {
      for (const opening of OPENINGS) {
        for (const size of [22, 24, 26, ...SIZES]) {
          const fits = metricsMeasureFor(bodyFont(size, "figtree"))(address) <= TEXT_WIDTH;
          for (const align of ["justify", "left"] as Align[]) {
            const set = setBody(opening + sentence, size, metricsMeasureFor, { ...DEFAULT_TEXT_STYLE, align });
            const words = set.paragraphs[0].flatMap((line) => line.words.map((word) => word.text));
            if (words.some((word) => word.startsWith("-"))) added.push(`${address} @${size} ${align}`);
            // An address that fits the line is one piece; a wider one breaks at its own signs and is not reported.
            if (fits !== words.includes(address) || set.tooWide.length) cut.push(`${address} @${size} ${align}`);
            if (align === "justify") flushLeft += set.paragraphs[0].slice(0, -1).filter((line) => !line.justified).length;
          }
        }
      }
    }
    expect(added).toEqual([]);
    expect(cut).toEqual([]);
    // The price of a whole address: more lines next to it are too loose to justify and are set flush left.
    // 87 lines in these 120 justified settings, 44 while the address still broke after its hyphen.
    expect(flushLeft).toBeLessThanOrEqual(87);
    // A compound of plain words still breaks after its hyphen and repeats it on the next line.
    const compound = setBody("Byla to opravdu nezapomenutelně-dlouhá-a-klikatá-horská-cesta, po které jsme šli.", 36, metricsMeasureFor, DEFAULT_TEXT_STYLE);
    expect(compound.paragraphs[0].some((line) => line.words[0].text.startsWith("-"))).toBe(true);
  });
});

/** The room a cover title has: the slide less its side padding and the reach of the title shadow. */
const COVER_WIDTH = 1080 - 2 * 64 - 0.09 * 240;
const { deck: DECK } = createDeck({ text: "Úvodní věta.", title: "Titul", subtitle: "" }, metricsMeasureFor);
const upper = (text: string) => text.toLocaleUpperCase("cs");

/** Drawn lines of text (of one colour when given), with plain spaces for the ties, and what the slide warns about. */
function drawnLines(slide: CoverSlide | TextSlide, color?: string) {
  const layout = layoutSlide(slide, { ...DECK, slides: slide.kind === "cover" ? [slide, DECK.slides[1]] : [DECK.slides[0], slide] }, metricsMeasureFor);
  const ops = layout.ops.flatMap((op) => (op.kind === "text" && (color === undefined || op.color === color) ? [op] : []));
  const measure = metricsMeasureFor(ops[0].font);
  return { lines: ops.map((op) => op.text.replace(/\u00a0/g, " ")), widths: ops.map((op) => measure(op.text)), font: ops[0].font, size: ops[0].font.size, measure, warnings: layout.warnings };
}

/** The title of a cover as drawn. Its front layer is the only text in the cover's text colour: no subtitle, no handle. */
function coverTitle(title: string, extra: Partial<CoverSlide> = {}) {
  const slide: CoverSlide = { ...(DECK.slides[0] as CoverSlide), title, ...extra };
  return drawnLines(slide, coverStyle(DECK, slide).textColor);
}

/** The pull quote of a text slide without body text, as drawn. */
function pullQuote(quote: string) {
  return drawnLines({ ...(DECK.slides[1] as TextSlide), body: "", quote });
}

/** A source of numbers that gives the same run every time. */
function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

const TITLE_WORDS = [
  "výlet", "hory", "údolí", "noc", "hřeben", "ticho", "cesta", "chata", "sníh", "stezka", "řeka", "vlak", "les", "ráno", "mlha", "pekárna", "nádraží", "rozhodnutí", "kapradiny",
  "šli", "spali", "mlčeli", "zůstali", "první", "krátká", "dlouhá", "poslední", "kapitola", "rok", "díl",
];
const TITLE_SMALL = ["na", "do", "přes", "bez", "mezi", "nad", "pro", "k", "s", "v", "u", "z", "a", "i", "když", "nebo", "ale", "za"];
const TITLE_NUMBERS = ["5 km", "500 lidí", "3 dny", "15 let", "100 Kč", "12 kilometrů", "7 dní", "20 %", "2 hodiny", "40 minut", "8 km"];

/** Titles of two to eight neutral words. Two in three hold a number with its unit or with what it counts. */
function sampleTitles(count: number, seed: number): string[] {
  const next = seeded(seed);
  const pick = (list: string[]) => list[Math.floor(next() * list.length)];
  return Array.from({ length: count }, () => {
    const length = 2 + Math.floor(next() * 3);
    const numberAt = next() < 2 / 3 ? Math.floor(next() * length) : -1;
    const parts = Array.from({ length }, (_, index) => {
      if (index === numberAt) return pick(TITLE_NUMBERS);
      return index < length - 1 && next() < 0.3 ? `${pick(TITLE_SMALL)} ${pick(TITLE_WORDS)}` : pick(TITLE_WORDS);
    });
    const text = parts.join(" ");
    return text.charAt(0).toLocaleUpperCase("cs") + text.slice(1);
  });
}

/** How many groups of words that belong on one line (joined by no-break spaces) the lines cut in two. */
function cutGroups(groups: string[], lines: string[]): number {
  const ends = new Set<number>();
  let words = 0;
  for (const line of lines) {
    words += line.split(" ").length;
    ends.add(words);
  }
  let cut = 0;
  let at = 0;
  for (const group of groups) {
    const size = group.split("\u00a0").length;
    for (let inner = 1; inner < size; inner += 1) if (ends.has(at + inner)) cut += 1;
    at += size;
  }
  return cut;
}

describe("titles and pull quotes set in capitals", () => {
  it("keeps a number with its unit and with what it counts", () => {
    // The bonds are read from the words as typed: in capitals "100 KČ" and "7 DNÍ" tell the rules nothing.
    expect(coverTitle("Výlet za 100 Kč pro dva").lines).toEqual(["VÝLET ZA 100 KČ", "PRO DVA"]);
    expect(coverTitle("Jak přežít 7 dní v lese").lines).toEqual(["JAK PŘEŽÍT", "7 DNÍ V LESE"]);
    expect(pullQuote("Posledních 12 kilometrů jsme mlčeli").lines).toEqual(["POSLEDNÍCH 12 KILOMETRŮ", "JSME MLČELI"]);
    // A title the owner typed in capitals keeps its unit too.
    expect(coverTitle("VÝLET ZA 100 KČ PRO DVA").lines).toEqual(["VÝLET ZA 100 KČ", "PRO DVA"]);
  });

  it("does not take the preposition V after kapitola or rok for a Roman numeral", () => {
    // Read from capitals, "KAPITOLA V" was a chapter number and held the next word too: one line of three words.
    const chapter = coverTitle("Kapitola v nedozírných dálkách", { titleSize: 96 });
    expect(chapter.lines).toEqual(["KAPITOLA", "V NEDOZÍRNÝCH", "DÁLKÁCH"]);
    expect(Math.max(...chapter.widths)).toBeLessThanOrEqual(COVER_WIDTH);
    expect(chapter.warnings).toEqual([]);
    const year = coverTitle("Nový rok v zasněžených horách", { titleSize: 100 });
    expect(Math.max(...year.widths)).toBeLessThanOrEqual(COVER_WIDTH);
    expect(year.warnings).toEqual([]);
  });

  it("keeps a preposition or a conjunction with its word when the lines are evened out", () => {
    // Each pair fits the line. Evening the lines out used to build the pairs again at every narrower trial width.
    expect(pullQuote("Vyšli jsme mezi kapradinami").lines).toEqual(["VYŠLI JSME", "MEZI KAPRADINAMI"]);
    expect(pullQuote("Zůstaň stát před rozhodnutím").lines).toEqual(["ZŮSTAŇ STÁT", "PŘED ROZHODNUTÍM"]);
    expect(pullQuote("Mlčel jsem, ale poslouchal").lines).toEqual(["MLČEL JSEM,", "ALE POSLOUCHAL"]);
    expect(coverTitle("Výlet do neznáma", { titleSize: 120, style: { uppercase: false } }).lines).toEqual(["Výlet", "do neznáma"]);
    const measure = metricsMeasureFor({ family: "figtree", weight: 900, size: 64 });
    expect(balanceLines("VYŠLI JSME MEZI KAPRADINAMI", measure, TEXT_WIDTH).map((line) => line.replace(/\u00a0/g, " "))).toEqual(["VYŠLI JSME", "MEZI KAPRADINAMI"]);
  });

  it("sets a title smaller before a preposition leaves its number and unit", () => {
    const face = metricsMeasureFor({ family: "figtree", weight: 900, size: 120 });
    const measure = (text: string) => face(upper(text));
    // One pixel short of the three words: "PŘES 100" fits and is held, and the unit stays tied to its number. The
    // group is wider than the line, so the title is tried at a smaller size.
    expect(tieWords("Přes 100 km pěšky", measure, measure("Přes 100 km") - 1)).toEqual(["Přes\u00a0100\u00a0km", "pěšky"]);
    // A pair that does not fit the line is not held.
    expect(tieWords("Přes 100 km pěšky", measure, measure("Přes 100") - 1)).toEqual(["Přes", "100\u00a0km", "pěšky"]);
    // Let go as soon as the three words did not fit the line, the preposition ended the upper line of a larger title:
    // VÝLET DO / 1 500 KČ at 188.
    const sum = coverTitle("Výlet do 1 500 Kč");
    expect(sum.lines).toEqual(["VÝLET", "DO 1 500 KČ"]);
    expect(sum.size).toBe(152);
    expect(sum.warnings).toEqual([]);
    expect(coverTitle("Oběd pod 100 Kč").lines).toEqual(["OBĚD", "POD 100 KČ"]);
    expect(coverTitle("Víkend za 2 000 Kč").lines).toEqual(["VÍKEND", "ZA 2 000 KČ"]);
    expect(coverTitle("Výstup na 1 603 m n. m.").lines).toEqual(["VÝSTUP", "NA 1 603 M N. M."]);
    // Without capitals too.
    expect(coverTitle("Výlet do 1 500 Kč", { style: { uppercase: false } }).lines).toEqual(["Výlet", "do 1 500 Kč"]);
    expect(coverTitle("Oběd pod 100 Kč", { style: { uppercase: false } }).lines).toEqual(["Oběd", "pod 100 Kč"]);
    // At a size set by hand nothing can be set smaller: the preposition is let go and the slide does not warn.
    const fixed = coverTitle("Výlet do 1 500 Kč", { titleSize: 188 });
    expect(fixed.lines).toEqual(["VÝLET DO", "1 500 KČ"]);
    expect(fixed.warnings).toEqual([]);
  });

  it("parts a preposition from its number and unit only where two lines by sense fit at no size", () => {
    // 300 seeded titles shaped "words, preposition, number, unit, word", each set with and without capitals.
    const next = seeded(20261214);
    const pick = (list: string[]) => list[Math.floor(next() * list.length)];
    const prepositions = ["do", "na", "pod", "za", "přes", "od", "bez"];
    const sums = ["100 Kč", "1 500 Kč", "2 000 Kč", "12 km", "1 603 m n. m.", "40 min", "20 %"];
    const stats = { lost: 0, ties: 0, wide: 0, parted: 0, needless: 0, warnings: 0 };
    for (let count = 0; count < 300; count += 1) {
      const words = Array.from({ length: 1 + Math.floor(next() * 2) }, () => pick(TITLE_WORDS));
      const text = [...words, pick(prepositions), pick(sums), ...(next() < 0.4 ? [pick(TITLE_WORDS)] : [])].join(" ");
      const title = text.charAt(0).toLocaleUpperCase("cs") + text.slice(1);
      for (const uppercase of [true, false]) {
        const shown = (value: string) => (uppercase ? upper(value) : value);
        const cover = coverTitle(title, { style: { uppercase } });
        if (cover.lines.join(" ") !== shown(title)) stats.lost += 1;
        if (cutGroups(tieWords(title), cover.lines)) stats.ties += 1;
        if (cover.warnings.length) stats.warnings += 1;
        else if (Math.max(...cover.widths) > COVER_WIDTH) stats.wide += 1;
        // Counted on the drawn lines, not with tieWords, which is the code under test.
        if (cover.lines.slice(0, -1).some((line) => isPreposition(line.split(" ").at(-1) ?? ""))) {
          stats.parted += 1;
          const smallest = metricsMeasureFor({ ...cover.font, size: 96 });
          const bySense = balanceLines(title, (value) => smallest(shown(value)), COVER_WIDTH);
          if (bySense.length <= 2 && bySense.every((line) => smallest(shown(line)) <= COVER_WIDTH)) stats.needless += 1;
        }
      }
    }
    expect([stats.lost, stats.ties, stats.wide]).toEqual([0, 0, 0]);
    // Let go whenever the three words did not fit, the preposition ended a line in 156 of these 600 covers, in 106 of
    // them needlessly. Now in 50, each because two lines by sense fit at no size. No cover gained a warning for it.
    expect(stats.needless).toBe(0);
    expect(stats.parted).toBeLessThanOrEqual(50);
    expect(stats.warnings).toBeLessThanOrEqual(32);
  });

  it("keeps the s of seconds with its number at the end of a title", () => {
    // Only the last word is read so: inside the title the s after a whole number is still the preposition.
    expect(tieWords("Stovka za 12 s")).toEqual(["Stovka", "za", "12\u00a0s"]);
    expect(tieWords("Na hřeben 2019 s dětmi")).toEqual(["Na", "hřeben", "2019", "s\u00a0dětmi"]);
    // At a size set by hand the s stood alone on a third line: DVA KILOMETRY / SJEZDU POD 59 / S.
    const title = coverTitle("Dva kilometry sjezdu pod 59 s", { titleSize: 112 });
    expect(title.lines).toEqual(["DVA KILOMETRY", "SJEZDU", "POD 59 S"]);
    expect(title.warnings).toEqual([]);
  });

  it("gives up breaking by sense before it takes a third line and warns", () => {
    // With "ZA 3 DNY" held whole this title needs three lines at the smallest size. Two lines without a warning win.
    const title = coverTitle("Jak jsme za 3 dny přešli hory");
    expect(title.lines).toEqual(["JAK JSME ZA 3", "DNY PŘEŠLI HORY"]);
    expect(title.size).toBe(104);
    expect(title.warnings).toEqual([]);
    // The ties hold even then: the preposition ends the line, the number keeps its unit.
    const tied = coverTitle("Jak jsme přes 40 km nesli vodu");
    expect(tied.lines).toEqual(["JAK JSME PŘES", "40 KM NESLI VODU"]);
    expect(tied.warnings).toEqual([]);
    // A tie is never given up: this title takes its third line and warns.
    const sum = coverTitle("Jak jsme za 100 Kč přejeli hory");
    expect(sum.lines).toEqual(["JAK JSME", "ZA 100 KČ", "PŘEJELI HORY"]);
    expect(sum.warnings).toEqual([{ kind: "overflow" }]);
  });

  it("holds the bonds over 600 seeded titles, set as a cover and as a pull quote", () => {
    const stats = { coverLost: 0, coverTies: 0, coverPairs: 0, coverNeedless: 0, coverWarnings: 0, coverWide: 0, quoteLost: 0, quoteTies: 0, quotePairs: 0, quoteWarnings: 0, quoteWide: 0 };
    for (const title of sampleTitles(600, 20261213)) {
      const cover = coverTitle(title);
      if (cover.lines.join(" ") !== upper(title)) stats.coverLost += 1;
      // A tie parted (5 | km), and a pair that fits a line at this size parted (do | lesa, 3 | dny).
      if (cutGroups(tieWords(title), cover.lines)) stats.coverTies += 1;
      if (cutGroups(tieWords(title, (text) => cover.measure(upper(text)), COVER_WIDTH), cover.lines)) {
        stats.coverPairs += 1;
        // Such a pair is given up only when two lines broken by sense fit at no size, the smallest (96) included.
        const smallest = metricsMeasureFor({ ...cover.font, size: 96 });
        const bySense = balanceLines(title, (text) => smallest(upper(text)), COVER_WIDTH);
        if (bySense.length <= 2 && bySense.every((line) => smallest(upper(line)) <= COVER_WIDTH)) stats.coverNeedless += 1;
      }
      if (cover.warnings.length) stats.coverWarnings += 1;
      else if (Math.max(...cover.widths) > COVER_WIDTH) stats.coverWide += 1;
      const quote = pullQuote(title);
      if (quote.lines.join(" ") !== upper(title)) stats.quoteLost += 1;
      if (cutGroups(tieWords(title), quote.lines)) stats.quoteTies += 1;
      if (cutGroups(tieWords(title, (text) => quote.measure(upper(text)), TEXT_WIDTH), quote.lines)) stats.quotePairs += 1;
      if (quote.warnings.length) stats.quoteWarnings += 1;
      else if (Math.max(...quote.widths) > TEXT_WIDTH) stats.quoteWide += 1;
    }
    // Nothing is lost, no tie parts and no line runs past its measure without a warning. Read from capitals,
    // 8 covers and 3 quotes of these 600 parted a number from its unit.
    expect([stats.coverLost, stats.quoteLost]).toEqual([0, 0]);
    expect([stats.coverTies, stats.quoteTies]).toEqual([0, 0]);
    expect([stats.coverWide, stats.quoteWide]).toEqual([0, 0]);
    // A pair that fits a line parts only where it saves a cover from a third line: 19 covers, never needlessly.
    // Before, 73 covers and 22 quotes parted such a pair.
    expect(stats.coverPairs).toBeLessThanOrEqual(19);
    expect([stats.coverNeedless, stats.quotePairs]).toEqual([0, 0]);
    // Covers that take a third line and warn: 81 before, 62 now.
    expect(stats.coverWarnings).toBeLessThanOrEqual(62);
    expect(stats.quoteWarnings).toBe(0);
  }, 30_000);
});
