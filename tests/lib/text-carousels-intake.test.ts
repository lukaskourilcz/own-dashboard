import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { SLIDE_BREAK, bodyParagraphs, joinWrapped, normalizeStoryText, storyShape } from "@/lib/text-carousels/normalize";
import { hasFormatting, plainText } from "@/lib/text-carousels/inline";
import { metricsMeasureFor } from "@/lib/text-carousels/metrics";
import { cleanLines, escapeStrayMarks, leadingTitle, markdownInline, plainSpaces, tidyParagraph } from "@/lib/text-carousels/tidy";

// Neutral synthetic Czech texts in the shapes a paste arrives in: typed, copied from a page, an e-mail, a chat,
// a poem, a list, Markdown, an Instagram caption with spacer lines.
const FIXTURES = path.join(__dirname, "../fixtures/text-carousels");
const read = (name: string) => fs.readFileSync(path.join(FIXTURES, name), "utf8").replace(/\n$/, "");
const SHAPES = JSON.parse(fs.readFileSync(path.join(FIXTURES, "paste-shapes.json"), "utf8")) as Record<string, string>;
const shape = (name: string) => {
  if (!(name in SHAPES)) throw new Error(`no shape ${name}`);
  return SHAPES[name];
};

/**
 * Breaks every paragraph at a column the way an e-mail client does: no word is cut. With `afterHyphens` a compound
 * may also break after its own hyphen, as Python's textwrap and most mail clients do.
 */
function wrapAt(text: string, column: number, afterHyphens = false): string {
  return text
    .split("\n")
    .map((paragraph) => {
      const lines: string[] = [];
      let line = "";
      for (const word of paragraph.split(" ")) {
        const pieces = afterHyphens ? word.split(/(?<=\p{L}-)(?=\p{L})/u) : [word];
        pieces.forEach((piece, index) => {
          const glue = index === 0 && line ? " " : "";
          if (line && (line + glue + piece).length > column) {
            lines.push(line);
            line = piece;
          } else line += glue + piece;
        });
      }
      if (line) lines.push(line);
      return lines.join("\n");
    })
    .join("\n");
}

const WIDTHS = Array.from({ length: 61 }, (_, index) => 30 + 2 * index);

const VOWEL = /[aeiouyáéěíóúůý]/iu;

/** Where a word may be divided, the crude way: before a consonant between two vowels, two letters from each end. */
function divisions(word: string): number[] {
  const letters = /^\p{L}+/u.exec(word)?.[0] ?? "";
  const points: number[] = [];
  for (let at = 2; at + 2 <= letters.length; at += 1) {
    if (VOWEL.test(letters[at - 1]) && !VOWEL.test(letters[at]) && VOWEL.test(letters[at + 1])) points.push(at);
  }
  return points;
}

/**
 * Sets every paragraph the way a page is set: a line takes words for as long as `fits` says so, which may measure
 * the line in pixels. With `divide` a word that does not fit is divided at the last place that still fits, and its
 * first part ends the line with a hyphen.
 */
function pageOf(text: string, fits: (line: string) => boolean, divide = false): string {
  return text
    .split("\n")
    .map((paragraph) => {
      const lines: string[] = [];
      let line = "";
      for (const word of paragraph.split(" ")) {
        if (!line || fits(`${line} ${word}`)) {
          line = line ? `${line} ${word}` : word;
          continue;
        }
        const at = divide ? divisions(word).reverse().find((point) => fits(`${line} ${word.slice(0, point)}-`)) : undefined;
        lines.push(at ? `${line} ${word.slice(0, at)}-` : line);
        line = at ? word.slice(at) : word;
      }
      if (line) lines.push(line);
      return lines.join("\n");
    })
    .join("\n");
}

/** Body text of a document: Inter at 16 px, on pages 300 to 850 px wide. */
const inter = metricsMeasureFor({ family: "inter", weight: 400, size: 16 });
const PAGE_WIDTHS = Array.from({ length: 56 }, (_, index) => 300 + 10 * index);

/** Where each paragraph starts, counted in characters without spaces and hyphens. */
function paragraphStarts(paragraphs: string[]): number[] {
  const starts: number[] = [];
  let at = 0;
  for (const paragraph of paragraphs) {
    starts.push(at);
    at += paragraph.replace(/[-\s]/gu, "").length;
  }
  return starts;
}

/** A paragraph break the source does not have, and a break of the source that is gone. */
function breakFaults(got: string[], want: string[]): { invented: boolean; merged: boolean } {
  const [read, source] = [paragraphStarts(got), paragraphStarts(want)];
  return { invented: read.some((at) => !source.includes(at)), merged: source.some((at) => !read.includes(at)) };
}

describe("characters that cannot be seen", () => {
  it("reads every kind of line end as a line break", () => {
    // U+2028, U+2029, a vertical tab and a form feed stand between the five sentences.
    expect(normalizeStoryText(shape("line-separators"))).toEqual([
      "První řádek končí tady.",
      "Druhý řádek začíná tady.",
      "Třetí odstavec.",
      "Čtvrtý po vertikálním tabulátoru.",
      "Pátý po form feedu.",
    ]);
    expect(normalizeStoryText("Jedna.\u0085Dvě.\r\nTři.\rČtyři.")).toEqual(["Jedna.", "Dvě.", "Tři.", "Čtyři."]);
  });

  it("takes a spacer line of an Instagram caption for a blank line", () => {
    expect(normalizeStoryText(shape("ig-spacer-lines"))).toEqual(["První odstavec končí tečkou.", "Druhý odstavec také končí tečkou.", "Třetí odstavec je poslední."]);
    for (const spacer of ["\u2800", "\u3164", "\u200b", "\u200d", "\ufeff", " \u00a0 ", "\u2800\u200b \u2800", "\u115f\u1160\uffa0"]) {
      expect(cleanLines(`Nahoře.\n${spacer}\nDole.`)).toEqual(["Nahoře.", "", "Dole."]);
    }
  });

  it("drops zero-width characters and writes every space as a plain one", () => {
    expect(normalizeStoryText("\ufeffText s tenkou\u2009mezerou, nulovou\u200bmezerou a spojo\u2060vačem\u00a0slov.")).toEqual(["Text s tenkou mezerou, nulovoumezerou a spojovačem slov."]);
    const spaces = [0x09, 0x0b, 0x0c, 0x85, 0xa0, 0x115f, 0x1160, 0x1680, 0x2000, 0x2001, 0x2002, 0x2003, 0x2004, 0x2005, 0x2006, 0x2007, 0x2008, 0x2009, 0x200a, 0x2028, 0x2029, 0x202f, 0x205f, 0x2800, 0x3000, 0x3164, 0xffa0];
    for (const code of spaces) expect(plainSpaces(`a${String.fromCodePoint(code)}b`), `U+${code.toString(16)}`).toBe("a b");
    const invisible = [0xad, 0x34f, 0x61c, 0x180e, 0x200b, 0x200c, 0x200e, 0x200f, 0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2060, 0x2061, 0x2062, 0x2063, 0x2064, 0x2066, 0x2067, 0x2068, 0x2069, 0x206a, 0x206f, 0xfeff];
    for (const code of invisible) expect(plainSpaces(`a${String.fromCodePoint(code)}b`), `U+${code.toString(16)}`).toBe("ab");
  });

  it("keeps emoji whole", () => {
    // A joined family, a skin tone, a heart with its variation selector and a flag.
    const emoji = shape("emoji");
    expect(normalizeStoryText(emoji)).toEqual([emoji]);
    expect(emoji).toContain("\u200d");
    expect(emoji).toContain("\ufe0f");
  });

  it("cleans the text of a slide the same way", () => {
    expect(bodyParagraphs("První\u2009odstavec.\n\u2800\n\nDruhý\u200b odstavec.\u2028Třetí.")).toEqual(["První odstavec.", "Druhý odstavec.", "Třetí."]);
  });
});

// Typed texts with long lines and no full stop at their ends. Every line must stay a paragraph of its own.
const TYPED_LINES: Record<string, string[]> = {
  "verse with long lines": [
    "Když jsem šel včera večer domů po té staré cestě",
    "viděl jsem, jak se nad lesem pomalu stmívá",
    "a v dálce někdo zpíval tu naši starou píseň",
    "kterou jsme zpívali, když jsme byli ještě malí",
    "Dnes už ta cesta vede jinam než tenkrát vedla",
    "a v lese rostou stromy, které jsem tam nesázel",
    "jen ta píseň zůstala stejná jako tehdy bývala",
    "a zpívá ji teď někdo, koho jsem nikdy nepoznal",
  ],
  "sixteen lines of verse": Array.from({ length: 4 }, (_, stanza) => [
    `Nad údolím se ${["dnes", "zítra", "včera", "zas"][stanza]} zvedá bílá ranní mlha`,
    "a z komínů stoupá kouř rovně k nebi",
    "na louce u potoka se pasou krávy",
    "a pastýř hraje na píšťalu starou píseň",
  ]).flat(),
  "a short poem with full stops inside its lines": ["Stojím. Čekám. A nic", "jen vítr. Jen déšť a", "šedé nebe. Pak ticho", "a zase nic. Jen já a", "prázdná ulice. A tma", "která padá. Pomalu a", "tiše. Jako sníh. Jako", "včera. Jako vždycky"],
  "paragraphs typed without full stops": [
    "Dneska jsme byli na výletě u přehrady a bylo to opravdu moc fajn, protože svítilo slunce a voda byla teplá, takže jsme se i vykoupali a pak jsme si dali zmrzlinu ve stánku u parkoviště",
    "Zítra pojedeme na kole do sousední vesnice, kde mají pouť, a děti se už těší na kolotoče a na cukrovou vatu, kterou jim babička slíbila koupit, když budou celý týden hodné a budou pomáhat",
    "V neděli nás čeká oběd u tety a potom procházka kolem rybníka, kde se dají krmit kachny a kde roste spousta ostružin, ze kterých teta dělá ten nejlepší koláč, jaký jsem kdy jedl",
    "A v pondělí zase do práce",
    "Ale ještě předtím si musím vyprat a vyžehlit košile, zalít kytky na balkoně a napsat sousedce, že jí vracíme vrtačku, kterou jsme si půjčili už před měsícem a pořád ji máme v předsíni",
  ],
  "captions that end in an emoji": [
    "Dneska jsme byli na výletě u přehrady a bylo to opravdu moc fajn 😀",
    "Zítra pojedeme na kole do sousední vesnice, kde mají pouť 🎡",
    "V neděli nás čeká oběd u tety a potom procházka kolem rybníka 🦆",
    "A v pondělí zase do práce, ale ještě předtím si musím vyprat 👍🏽",
  ],
  "hooks of one length": [
    "Stál jsem na nástupišti a čekal na vlak, který měl zpoždění",
    "Lidé kolem mě se dívali na hodiny a nikdo nic neříkal",
    "A pak z rozhlasu oznámili, že vlak dnes nepojede vůbec",
    "Nikdo se ani nepohnul a všichni dál čekali na zázrak",
  ],
  "a list of long items without bullets": [
    "Co si vzít na týdenní výlet do hor:",
    "pevné kožené boty s vysokým kotníkem a náhradní tkaničky",
    "nepromokavou bundu s kapucí a teplou flísovou mikinu",
    "láhev s vodou na celý den a termosku s horkým čajem",
    "svačinu na každý den a několik čokoládových tyčinek",
    "podrobnou mapu celé oblasti, kompas a nabitou čelovku",
    "malou lékárničku s náplastmi a obvazem na puchýře",
  ],
  "a chat with long lines": [
    "Petr: Ahoj, kdy zítra vyrážíme na ten výlet k přehradě",
    "Jana: V sedm u nádraží, vlak jede v sedm dvacet z první koleje",
    "Petr: A bereme kola, nebo půjdeme od zastávky pěšky lesem",
    "Jana: Jasně že kola, pojedeme po té nové cyklostezce kolem řeky",
    "Petr: Vezmu svačinu a mapu, ty vezmi pití a deku na sezení",
    "Jana: Dobře, a nezapomeň na pumpičku, minule jsme ji neměli",
  ],
  "a stanza of four long lines": [
    "Když jsem šel včera večer domů po té staré cestě",
    "viděl jsem, jak se nad lesem pomalu stmívá",
    "a v dálce někdo zpíval tu naši starou píseň",
    "kterou jsme zpívali, když jsme byli ještě malí",
  ],
  "a chat in lower case with sentences inside its lines": [
    "ahoj, jak se máš? dlouho jsme se neviděli",
    "jo dobrý, co ty? pořád v té samé práci",
    "ne, už jsem jinde. dělám teď v knihovně",
    "fakt? to je super. a baví tě to tam",
    "jo moc. přijď se někdy podívat na kafe",
    "tak jo, ozvu se příští týden. měj se hezky",
  ],
  "a list of ingredients": [
    "Na těsto budete potřebovat tyto suroviny:",
    "500 g hladké mouky, popř. polohrubé mouky",
    "2 vejce z volného chovu nebo bio kvality",
    "250 ml mléka, příp. vody s trochou smetany",
    "1 lžičku soli a špetku mletého pepře",
    "3 lžíce oleje nebo rozpuštěného másla",
  ],
  "typed paragraphs, one of them unfinished": [
    "Dneska jsme byli na výletě u přehrady a bylo to opravdu moc fajn. Svítilo slunce a voda byla teplá.",
    "Zítra pojedeme na kole do sousední vesnice, kde mají pouť. Děti se už těší na kolotoče a",
    "V neděli nás čeká oběd u tety a potom procházka kolem rybníka, kde se dají krmit kachny.",
    "A v pondělí zase do práce.",
  ],
};

describe("telling a wrapped paste from typed lines", () => {
  // The hiking story (7 paragraphs with speech), the bakery (one paragraph), the cabin (a title line and three
  // paragraphs) and the trip notice (one paragraph of dates, sums and abbreviations).
  const TEXTS: Record<string, string> = { story: read("hike-story.txt"), bakery: read("paste-bakery.txt"), cabin: read("paste-cabin.txt"), numbers: read("trip-numbers.txt") };

  it.each(Object.keys(TEXTS))("rejoins the %s wrapped at 30 to 150 columns with blank lines between its paragraphs", (name) => {
    const want = TEXTS[name].split("\n\n");
    const wrong = WIDTHS.filter((column) => {
      const got = storyShape(wrapAt(TEXTS[name], column));
      return !got.wrapped || JSON.stringify(got.paragraphs) !== JSON.stringify(want);
    });
    expect(wrong).toEqual([]);
  });

  it("rejoins a wrap without blank lines unless the last line of a paragraph fills the column", () => {
    // Without a blank line a paragraph ends only where its last line stops short. When the first word of the next
    // paragraph would not have fitted either, nothing tells the two apart, and they come out as one paragraph.
    const merged: Record<string, number[]> = {};
    for (const [name, text] of Object.entries(TEXTS)) {
      const want = text.split("\n\n");
      merged[name] = WIDTHS.filter((column) => {
        const got = storyShape(wrapAt(text, column).replace(/\n\n/g, "\n"));
        expect(got.wrapped, `${name} at ${column}`).toBe(true);
        // No word is lost and no paragraph is cut: the only fault is two paragraphs in one.
        expect(got.paragraphs.join(" "), `${name} at ${column}`).toBe(want.join(" "));
        expect(got.paragraphs.every((paragraph) => want.some((whole) => paragraph.startsWith(whole.slice(0, 40)))), `${name} at ${column}`).toBe(true);
        return got.paragraphs.length !== want.length;
      });
    }
    expect(merged).toEqual({
      story: [30, 34, 36, 38, 40, 46, 48, 50, 52, 60, 64, 72, 80, 82, 94, 96, 98, 106, 108, 110, 114, 118],
      bakery: [],
      cabin: [30, 44, 46, 52, 54, 68, 70, 86, 88, 90, 100, 102],
      numbers: [],
    });
  });

  it.each(Object.keys(TYPED_LINES))("keeps %s apart", (name) => {
    const lines = TYPED_LINES[name];
    expect(storyShape(lines.join("\n"))).toEqual({ paragraphs: lines, wrapped: false, lines: lines.length });
    // Stanzas and blocks parted by a blank line stay apart too.
    const half = Math.ceil(lines.length / 2);
    expect(normalizeStoryText([...lines.slice(0, half), "", ...lines.slice(half)].join("\n"))).toEqual(lines);
  });

  it("keeps every run of three or more of these lines apart, with or without a mark after the last one", () => {
    // A stanza, a part of a chat or a few items of a list are typed lines too, and their writer may close them with
    // a full stop or a question mark. Before a wrap had to show a sentence that ends ahead of the last line or a
    // line cut after a preposition, 45 of the 210 runs came out glued as typed and 44 with either mark.
    let runs = 0;
    const glued: string[] = [];
    for (const mark of ["", ".", "?"]) {
      for (const [name, lines] of Object.entries(TYPED_LINES)) {
        for (let size = 3; size <= lines.length; size += 1) {
          for (let from = 0; from + size <= lines.length; from += 1) {
            const part = lines.slice(from, from + size);
            if (!/[.!?…]$/u.test(part[size - 1])) part[size - 1] += mark;
            runs += 1;
            if (JSON.stringify(storyShape(part.join("\n"))) !== JSON.stringify({ paragraphs: part, wrapped: false, lines: size })) glued.push(`${name}${mark}: ${size} lines from ${from + 1}`);
          }
        }
      }
    }
    expect({ runs, glued }).toEqual({ runs: 630, glued: [] });
  });

  it("keeps a stanza, a chat and a list apart when one of their lines ends in a mark", () => {
    const apart = (lines: string[]) => expect(storyShape(lines.join("\n")), lines[lines.length - 1]).toEqual({ paragraphs: lines, wrapped: false, lines: lines.length });
    const closed = (lines: string[], at: number, mark: string) => lines.map((line, index) => (index === at ? line + mark : line));
    // A full stop after the last word of a stanza and of a list.
    apart(closed(TYPED_LINES["a stanza of four long lines"], 3, "."));
    apart(closed(TYPED_LINES["a list of ingredients"], 5, "."));
    // A question in the middle of a chat: the next line starts in lower case, so no new sentence follows it.
    apart(closed(TYPED_LINES["a chat in lower case with sentences inside its lines"], 3, "?"));
    apart(closed(closed(TYPED_LINES["a chat in lower case with sentences inside its lines"], 3, "?"), 5, "."));
  });

  it("takes typed lines for a wrap when a sentence ends inside one of them before a capital", () => {
    // The limit of the rule. A name after a full stop reads like the start of a sentence that a column carried on,
    // and so does a line that ends a sentence before a line that starts with a capital.
    const chat = TYPED_LINES["a chat in lower case with sentences inside its lines"];
    const named = chat.map((line) => line.replace("dělám teď v knihovně", "Petr mi našel knihovnu"));
    expect(storyShape(named.join("\n"))).toMatchObject({ wrapped: true, lines: 6 });
    const stanza = [...TYPED_LINES["a stanza of four long lines"].slice(0, 3), "kterou jsme zpívali, když jsme byli ještě malí.", "Dnes už ta cesta vede jinam než tenkrát vedla"];
    expect(storyShape(stanza.join("\n"))).toMatchObject({ wrapped: true, lines: 5 });
  });

  /** How many of the texts, set at each size to four lines or more, do not come back as one joined paragraph. */
  const unjoined = (texts: Iterable<string>, sizes: number[], fits: (size: number) => (line: string) => boolean) => {
    const count = { pastes: 0, unjoined: 0, tenLinesOrMore: 0 };
    for (const text of texts) {
      for (const size of sizes) {
        const page = pageOf(text, fits(size));
        const lines = page.split("\n").length;
        if (lines < 4) continue;
        count.pastes += 1;
        const got = storyShape(page);
        if (got.wrapped && got.paragraphs.length === 1) continue;
        count.unjoined += 1;
        count.tenLinesOrMore += Number(lines >= 10);
      }
    }
    return count;
  };
  const COLUMNS = Array.from({ length: 51 }, (_, index) => 40 + 2 * index);
  const byColumn = (column: number) => (line: string) => line.length <= column;
  const byWidth = (width: number) => (line: string) => inter(line) <= width;

  it("joins wrapped excerpts the same with and without a full stop at their end", () => {
    // The first 250 to 700 characters of every paragraph of the sample texts, cut at a word, wrapped to four lines
    // or more. Each holds a sentence that ends inside a line, so the mark after its last word decides nothing. What
    // stays unjoined is too short to show a column. While the mark after the last line counted and a sentence
    // inside a line did not, 217 of the 1620 and 417 of the 2085 without a mark stayed unjoined.
    const excerpts = new Set<string>();
    for (const text of Object.values(TEXTS)) {
      for (const paragraph of text.split("\n\n")) {
        for (let length = 250; length <= 700 && length <= paragraph.length; length += 50) excerpts.add(paragraph.slice(0, paragraph.lastIndexOf(" ", length)).replace(/[.!?…,;:“]+$/u, ""));
      }
    }
    const closed = [...excerpts].map((excerpt) => `${excerpt}.`);
    expect(excerpts.size).toBe(42);
    expect(unjoined(excerpts, COLUMNS, byColumn)).toEqual({ pastes: 1620, unjoined: 40, tenLinesOrMore: 0 });
    expect(unjoined(closed, COLUMNS, byColumn)).toEqual({ pastes: 1625, unjoined: 40, tenLinesOrMore: 0 });
    expect(unjoined(excerpts, PAGE_WIDTHS, byWidth)).toEqual({ pastes: 2085, unjoined: 206, tenLinesOrMore: 11 });
    expect(unjoined(closed, PAGE_WIDTHS, byWidth)).toEqual({ pastes: 2088, unjoined: 203, tenLinesOrMore: 11 });
    // About three seconds alone; the whole suite runs many files at once, where five seconds are not enough.
  }, 30_000);

  it("leaves 188 of 1376 single wrapped sentences unjoined", () => {
    // The price of keeping typed lines apart. One long sentence holds no sentence end ahead of its last line, as a
    // stanza does not, so it is joined only when a line stops after a preposition or a conjunction. The sentences
    // are two or three neighbours of the sample texts, without speech and numbers, made one with ", a". While the
    // mark after the last line counted, 76 of the 1376 and 117 of the 2011 stayed unjoined. The owner picks "join"
    // in the dialog.
    const sentences = new Set<string>();
    for (const text of Object.values(TEXTS)) {
      for (const paragraph of text.split("\n\n")) {
        const parts = paragraph.split(/(?<=[.!?…])\s+(?=\p{Lu})/u).filter((part) => !/[„“"–]|\d\./u.test(part));
        for (const size of [2, 3]) {
          for (let from = 0; from + size <= parts.length; from += 1) {
            const clauses = parts.slice(from, from + size).map((part, index) => (index ? part[0].toLowerCase() + part.slice(1) : part).replace(/[.!?…]+$/u, ""));
            if (!clauses.some((clause) => /[.!?…]\s/u.test(clause))) sentences.add(`${clauses.join(", a ")}.`);
          }
        }
      }
    }
    expect(sentences.size).toBe(78);
    expect(unjoined(sentences, COLUMNS, byColumn)).toMatchObject({ pastes: 1376, unjoined: 188 });
    expect(unjoined(sentences, PAGE_WIDTHS, byWidth)).toMatchObject({ pastes: 2011, unjoined: 261 });
    // About a second alone; the whole suite runs many files at once, where five seconds are not enough.
  }, 30_000);

  it("gives a poem, a chat and a list one paragraph per line", () => {
    for (const name of ["paste-poem.txt", "paste-chat.txt", "paste-chat-punctuated.txt", "paste-list.txt"]) {
      const lines = read(name).split("\n").filter(Boolean);
      expect(storyShape(read(name)), name).toEqual({ paragraphs: lines, wrapped: false, lines: lines.length });
    }
    for (const name of ["poem-4-lines", "poem-3-lines", "typed-dialogue-short"]) expect(normalizeStoryText(shape(name)), name).toEqual(shape(name).split("\n"));
    expect(normalizeStoryText(shape("short-punchy-lines"))).toEqual(["Nikdy jsem nevěřil na náhody", "Až do toho dne", "Stál jsem na nástupišti a čekal na vlak, který měl zpoždění.", "A pak přišla ona"]);
    expect(normalizeStoryText(shape("message-signoff"))).toEqual(["Ahoj Jano,", "posílám fotky z výletu", "Bylo to moc fajn", "Měj se", "Petr"]);
  });

  it("keeps a title line and headings of a wrapped paste out of the paragraphs around them", () => {
    const cabin = normalizeStoryText(shape("title-then-wrapped"));
    expect(cabin).toEqual(read("paste-cabin.txt").split("\n\n"));
    const headings = normalizeStoryText(shape("wrapped-heading-inside"));
    expect(headings).toHaveLength(4);
    expect([headings[0], headings[2]]).toEqual(["Jak to začalo", "Co bylo potom"]);
    expect(headings[1].startsWith("Bylo ráno a nad městem ležela mlha")).toBe(true);
    expect(headings[3].endsWith("vystoupil a šel pěšky k řece.")).toBe(true);
  });

  it("rejoins short wrapped paragraphs and a wrapped paragraph next to a typed one", () => {
    expect(normalizeStoryText(shape("email-short-paras-wrapped"))).toEqual([
      "Dobrý den, posílám shrnutí dnešní schůzky, jak jsme se domluvili v pondělí.",
      "Sejdeme se znovu příští týden ve stejném čase a na stejném místě.",
      "Prosím o potvrzení účasti do pátku, ať můžeme zamluvit místnost.",
      "Děkuji a přeji hezký zbytek dne.",
    ]);
    expect(normalizeStoryText(shape("mixed-wrapped-and-typed"))).toEqual(read("hike-story.txt").split("\n\n").slice(0, 2));
  });

  it("starts a paragraph after a blank line even when it opens in lower case or with a mark", () => {
    const paragraphs = normalizeStoryText(shape("wrapped-para-starts-lower"));
    expect(paragraphs.map((paragraph) => paragraph.slice(0, 16))).toEqual(["První odstavec j", "iPhone zazvonil ", "**Tučný začátek*"]);
  });

  it("does not take a sentence that ends in an emoji for an unfinished line", () => {
    const lines = ["Ráno jsme vyšli z chaty a šli lesem k jezeru 😀", "Cesta byla dlouhá, ale stála za to ❤\ufe0f", "Večer jsme seděli u ohně a zpívali až do noci 🔥", "A ráno zase zpátky do města a do práce 🚆"];
    expect(storyShape(lines.join("\n")).wrapped).toBe(false);
  });

  // A mail about a trip: a greeting, three paragraphs, a sign-off.
  const GREETING = "Ahoj Petře,";
  const MAIL = [
    "posílám ti slíbený plán výletu na příští sobotu. Sejdeme se v osm ráno na nádraží a pojedeme vlakem do Turnova, odkud vede česko-německá stezka až na hřeben. Cesta je dlouhá asi dvanáct kilometrů a vede kolem starého lomu a dál lesem.",
    "Vezmi si pevné boty, pláštěnku a svačinu, v sedle je jen malý stánek s limonádou. Zpátky pojedeme autobusem v pět odpoledne, takže budeme doma na večeři.",
    "Kdyby pršelo, sejdeme se místo toho v kavárně u nádraží a domluvíme jiný termín, nejlépe hned na další sobotu, kdy má být podle předpovědi hezky.",
  ];

  it("reads a mail with a greeting and a sign-off as a mail", () => {
    // The greeting and the sign-off are lines the writer ended. They say nothing about the column: the compound
    // broken after its hyphen keeps it, and a last line that stops short of the column ends its paragraph.
    const mail = [
      GREETING,
      "posílám ti slíbený plán výletu na příští sobotu. Sejdeme se v osm",
      "ráno na nádraží a pojedeme vlakem do Turnova, odkud vede česko-",
      "německá stezka až na hřeben. Cesta je dlouhá asi dvanáct kilometrů",
      "a vede kolem starého lomu a dál lesem.",
      "",
      "Vezmi si pevné boty, pláštěnku a svačinu, v sedle je jen malý",
      "stánek s limonádou. Zpátky pojedeme autobusem v pět odpoledne,",
      "takže budeme doma na večeři.",
      "",
      "Měj se hezky,",
      "Jana",
    ];
    expect(normalizeStoryText(mail.join("\n"))).toEqual([GREETING, MAIL[0], MAIL[1], "Měj se hezky,", "Jana"]);
    // The same mail without blank lines, its first paragraph one sentence longer.
    const dense = [
      GREETING,
      "posílám plán. Posílám ti slíbený plán výletu na příští",
      "sobotu. Sejdeme se v osm ráno na nádraží a pojedeme",
      "vlakem do Turnova, odkud vede červená značka až na",
      "hřeben. Cesta je dlouhá asi dvanáct kilometrů a vede",
      "kolem starého lomu a dál lesem.",
      "Vezmi si pevné boty, pláštěnku a svačinu, v sedle je",
      "jen malý stánek s limonádou. Zpátky pojedeme autobusem",
      "v pět odpoledne, takže budeme doma na večeři.",
      "Kdyby pršelo, sejdeme se místo toho v kavárně u",
      "nádraží a domluvíme jiný termín, nejlépe hned na další",
      "sobotu, kdy má být podle předpovědi hezky.",
    ];
    expect(normalizeStoryText(dense.join("\n"))).toEqual([
      GREETING,
      "posílám plán. Posílám ti slíbený plán výletu na příští sobotu. Sejdeme se v osm ráno na nádraží a pojedeme vlakem do Turnova, odkud vede červená značka až na hřeben. Cesta je dlouhá asi dvanáct kilometrů a vede kolem starého lomu a dál lesem.",
      MAIL[1],
      MAIL[2],
    ]);
  });

  it("reads a mail wrapped at 44 to 100 columns the same with a greeting or a sign-off as without one", () => {
    const columns = Array.from({ length: 57 }, (_, index) => 44 + index);
    const plain = MAIL.map((paragraph) => paragraph.replace("česko-německá stezka", "červená značka"));
    const right = (lines: (column: number) => string[], want: string[]) => columns.filter((column) => JSON.stringify(normalizeStoryText(lines(column).join("\n"))) === JSON.stringify(want)).length;
    // With blank lines between the paragraphs, the compound breaks after its hyphen at eight of the columns.
    const broken = columns.filter((column) => wrapAt(MAIL[0], column, true).includes("česko-\n"));
    expect(broken).toHaveLength(8);
    for (const column of broken) {
      const mail = [GREETING, wrapAt(MAIL[0], column, true), "", wrapAt(MAIL[1], column, true), "", "Měj se hezky,", "Jana"];
      expect(normalizeStoryText(mail.join("\n")), `at ${column}`).toEqual([GREETING, MAIL[0], MAIL[1], "Měj se hezky,", "Jana"]);
    }
    // Without blank lines two paragraphs come out as one where a last line fills the column: at 6 columns of 57,
    // with the greeting and without it. A sign-off in lower case costs 7 more, as it did before.
    const capital = [plain[0].replace(/^p/u, "P"), plain[1], plain[2]];
    expect(right((column) => capital.map((paragraph) => wrapAt(paragraph, column)), capital)).toBe(51);
    expect(right((column) => [GREETING, ...plain.map((paragraph) => wrapAt(paragraph, column))], [GREETING, ...plain])).toBe(51);
    const signed = [capital[0], capital[1], "s pozdravem", "jana"];
    expect(right((column) => [wrapAt(capital[0], column), wrapAt(capital[1], column), "s pozdravem", "jana"], signed)).toBe(44);
  });
});

describe("a page set in a proportional face", () => {
  const TEXTS: Record<string, string> = { story: read("hike-story.txt"), bakery: read("paste-bakery.txt"), cabin: read("paste-cabin.txt"), numbers: read("trip-numbers.txt") };

  it("does not start a paragraph after a line that ends a sentence a few letters short", () => {
    // Six lines of one paragraph. The third ends a sentence and is six characters shorter than the longest.
    const page = [
      "Pekárna na rohu náměstí otevírala každý den v šest ráno a první zákazníci stáli u",
      "dveří už o čtvrt hodiny dřív. Pekař vstával ve tři, zatopil v peci a do velké mísy",
      "nasypal mouku, sůl a kvásek, který dostal od svého otce a ten zase od svého.",
      "Těsto nechal kynout pod plátnem a mezitím si u okna vypil hrnek kávy a díval se",
      "na prázdnou ulici. V zimě bylo za oknem ještě dlouho tma a ve světle lampy se",
      "třpytil sníh, v létě už svítalo a z kaštanu u kašny se ozývali kosi.",
    ];
    expect(storyShape(page.join("\n"))).toEqual({ paragraphs: [page.join(" ")], wrapped: true, lines: 6 });
  });

  it("invents a paragraph break on 4 of 224 pages", () => {
    // Lines of a page differ in length, so a line that ends a sentence may stop short of the others without ending
    // its paragraph. Measured before the page rule read these pastes: a break was invented on 18 pages.
    const invented: string[] = [];
    const merged: string[] = [];
    for (const [name, text] of Object.entries(TEXTS)) {
      const want = text.split("\n\n");
      for (const width of PAGE_WIDTHS) {
        const got = normalizeStoryText(pageOf(text, (line) => inter(line) <= width));
        expect(got.join(" "), `${name} at ${width}`).toBe(want.join(" "));
        const faults = breakFaults(got, want);
        if (faults.invented) invented.push(`${name} ${width}`);
        if (faults.merged) merged.push(`${name} ${width}`);
      }
    }
    // What is left: short pastes whose few breaks in mid-sentence all sit at one count of characters, as in an
    // e-mail, and the cabin story at 730 px, where two such breaks are too few to show a wrap at all.
    expect({ invented, merged }).toEqual({ invented: ["cabin 550", "cabin 560", "cabin 730", "numbers 850"], merged: [] });
  });

  it("merges two paragraphs on 79 of 224 pages that have no blank lines", () => {
    // The price of the page rule. Without a blank line a paragraph of a page ends only where its last line stops
    // well short, and a last line that fills three quarters of the page does not. Before, 68 pages merged two
    // paragraphs and 18 invented a break.
    let invented = 0;
    let merged = 0;
    for (const [name, text] of Object.entries(TEXTS)) {
      const want = text.split("\n\n");
      for (const width of PAGE_WIDTHS) {
        const got = normalizeStoryText(pageOf(text, (line) => inter(line) <= width).replace(/\n\n/g, "\n"));
        expect(got.join(" "), `${name} at ${width}`).toBe(want.join(" "));
        const faults = breakFaults(got, want);
        invented += Number(faults.invented);
        merged += Number(faults.merged);
      }
    }
    expect({ invented, merged }).toEqual({ invented: 4, merged: 79 });
  });
});

describe("hyphens at the ends of wrapped lines", () => {
  it("keeps the hyphen of a compound that an e-mail wrap broke", () => {
    // One paragraph with česko-německý, černo-bílý, Bude-li, sci-fi, Praha-Brno and more, wrapped at 40 to 80.
    const text = shape("compounds");
    let broken = 0;
    let beforeLowerCase = 0;
    for (let column = 40; column <= 80; column += 2) {
      const lines = wrapAt(text, column, true).split("\n");
      lines.forEach((line, index) => {
        if (!/\p{L}-$/u.test(line)) return;
        broken += 1;
        if (/^\p{Ll}/u.test(lines[index + 1])) beforeLowerCase += 1;
      });
      expect(normalizeStoryText(lines.join("\n")), `at ${column}`).toEqual([text]);
    }
    // The sweep breaks this many lines after a hyphen. The rule for typeset pages would drop each one that stands
    // before a lower-case letter.
    expect({ broken, beforeLowerCase }).toEqual({ broken: 17, beforeLowerCase: 15 });
  });

  it("drops the hyphen of a word that a typeset page divided", () => {
    const [paragraph, ...rest] = normalizeStoryText(shape("pdf-hyphenated"));
    expect(rest).toEqual([]);
    expect(paragraph).toBe(
      "Ráno jsme vyšli z chaty ještě za tmy a v údolí se držela hustá mlha. Cesta vedla podél potoka a po chvíli se stočila k lesu, kde jsme u staré lávky potkali hajného se psem. Bude-li čas, půjdeme česko-německou stezkou až k hranici.",
    );
  });

  it("drops the hyphens of words that a page in a fixed column divided", () => {
    // Every line ends at 38 columns, as in an e-mail, but two words are divided and no line holds a compound.
    const page = [
      "Venku začalo sněžit. Vločky padaly po-",
      "malu a tiše a za chvíli nebylo vidět",
      "ani na plot. Nikomu se nechtělo spát,",
      "a tak jsme hráli karty a poslouchali,",
      "jak v komíně hučí vítr. Ráno bylo všu-",
      "de bílo a ticho a ke studánce vedly",
      "jen stopy zajíce.",
    ];
    expect(normalizeStoryText(page.join("\n"))).toEqual([
      "Venku začalo sněžit. Vločky padaly pomalu a tiše a za chvíli nebylo vidět ani na plot. Nikomu se nechtělo spát, a tak jsme hráli karty a poslouchali, jak v komíně hučí vítr. Ráno bylo všude bílo a ticho a ke studánce vedly jen stopy zajíce.",
    ]);
    // One divided word on a page of uneven lines.
    const uneven = ["Venku začalo sněžit. Vločky padaly po-", "malu a tiše a za chvíli nebylo vidět ani na", "plot. Nikomu se nechtělo spát, a tak jsme", "hráli karty a poslouchali, jak v komíně hučí", "vítr."];
    expect(normalizeStoryText(uneven.join("\n"))[0]).toContain("padaly pomalu a tiše");
  });

  it("leaves a stray hyphen only where a page divided a single word", () => {
    // The four sample texts set with divided words: at 40 to 140 columns and in Inter 16 px at 300 to 850 px.
    const TEXTS = [read("hike-story.txt"), read("paste-bakery.txt"), read("paste-cabin.txt"), read("trip-numbers.txt")];
    const sweep = (sizes: number[], fits: (size: number) => (line: string) => boolean) => {
      const count = { pages: 0, divided: 0, kept: 0 };
      for (const text of TEXTS) {
        for (const size of sizes) {
          const page = pageOf(text, fits(size), true);
          const divided = page.match(/\p{L}-\n/gu)?.length ?? 0;
          const got = normalizeStoryText(page).join(" ");
          count.pages += 1;
          count.divided += Number(divided > 0);
          if (got === text.split("\n\n").join(" ")) continue;
          // The only fault is the hyphen of the one divided word. Nothing tells it from the one compound of an e-mail.
          count.kept += 1;
          expect(divided, `${text.slice(0, 12)} at ${size}`).toBe(1);
          expect(got.replace(/(?<=\p{L})-(?=\p{L})/gu, ""), `${text.slice(0, 12)} at ${size}`).toBe(text.split("\n\n").join(" "));
        }
      }
      return count;
    };
    const columns = Array.from({ length: 51 }, (_, index) => 40 + 2 * index);
    // Before divided words were counted, every one of the 176 pages kept its hyphens.
    expect(sweep(columns, (column) => (line) => line.length <= column)).toEqual({ pages: 204, divided: 176, kept: 43 });
    // A page of uneven lines keeps the hyphen only when it is short enough to pass for an e-mail.
    expect(sweep(PAGE_WIDTHS, (width) => (line) => inter(line) <= width)).toEqual({ pages: 224, divided: 205, kept: 14 });
    // Half a second alone; the whole suite runs many files at once, where five seconds may not be enough.
  }, 30_000);

  it("keeps the hyphen of the only compound of an e-mail, and loses two when both break", () => {
    const words = read("paste-bakery.txt").split(" ");
    const sweep = (compounds: (at: number) => Array<[number, string]>) => {
      const count = { wraps: 0, broken: 0, wrong: 0 };
      for (let at = 10; at + 35 < words.length; at += 10) {
        const text = words.flatMap((word, index) => [...compounds(at).flatMap(([place, compound]) => (place === index ? [compound] : [])), word]).join(" ");
        for (let column = 40; column <= 120; column += 2) {
          const wrapped = wrapAt(text, column, true);
          count.wraps += 1;
          if (!/\p{L}-\n/u.test(wrapped)) continue;
          count.broken += 1;
          if (JSON.stringify(normalizeStoryText(wrapped)) !== JSON.stringify([text])) count.wrong += 1;
        }
      }
      return count;
    };
    // One compound at every tenth word of the bakery story, wrapped at every second column from 40 to 120.
    expect(sweep((at) => [[at, "česko-německý"]])).toEqual({ wraps: 1804, broken: 184, wrong: 0 });
    // The price of reading divided words: an e-mail with two compounds that both break after their hyphen reads
    // as a page and loses both hyphens. That is every wrong wrap here.
    expect(sweep((at) => [[at, "česko-německý"], [at + 35, "černo-bílý"]])).toEqual({ wraps: 1804, broken: 279, wrong: 15 });
    // About a second alone; the whole suite runs many files at once, where five seconds are not enough.
  }, 30_000);

  it.each([
    ["důle-", "žitá věc", undefined, "důležitá věc"],
    ["černo-", "bílý film", true, "černo-bílý film"],
    ["sci-", "fi komedie", true, "sci-fi komedie"],
    // The conditional "li" keeps its hyphen after a verb form; "mys-li" is a divided word.
    ["Bude-", "li čas", undefined, "Bude-li čas"],
    ["a není-", "li to tak,", undefined, "a není-li to tak,"],
    ["mys-", "li si to", undefined, "mysli si to"],
    ["by-", "li tam", undefined, "byli tam"],
    ["česko-", "-německou stezkou", undefined, "česko-německou stezkou"],
    ["Praha-", "Brno", undefined, "Praha-Brno"],
    // A hyphen that stands for the rest of a word: "dvou- a třípokojové". It stays and a space follows it.
    ["V nabídce jsou dvou-", "a třípokojové byty", undefined, "V nabídce jsou dvou- a třípokojové byty"],
    ["V nabídce jsou dvou-", "a třípokojové byty", true, "V nabídce jsou dvou- a třípokojové byty"],
    ["jedno-", "nebo dvoulůžkový pokoj", undefined, "jedno- nebo dvoulůžkový pokoj"],
    ["dvou-", "až třídenní výlet", true, "dvou- až třídenní výlet"],
    // "či" may be the rest of a divided word.
    ["klí-", "či od chaty", undefined, "klíči od chaty"],
  ])("joins %s + %s", (before, next, keepHyphen, joined) => {
    expect(joinWrapped(before, next, { keepHyphen })).toBe(joined);
  });

  it("keeps a suspended hyphen that an e-mail left at a line end", () => {
    const mail = ["V novém domě u řeky se letos prodávají hlavně dvou-", "a třípokojové byty s balkonem, ze kterého je vidět na", "starý most a na věž kostela. Menší byty jsou už dávno", "pryč a na ty větší se čeká až do příštího jara."];
    expect(normalizeStoryText(mail.join("\n"))).toEqual([
      "V novém domě u řeky se letos prodávají hlavně dvou- a třípokojové byty s balkonem, ze kterého je vidět na starý most a na věž kostela. Menší byty jsou už dávno pryč a na ty větší se čeká až do příštího jara.",
    ]);
  });
});

describe("the owner's choice of what a line break means", () => {
  const poem = read("paste-poem.txt");
  const page = "Ráno jsme vyrazili k jezeru a cesta\nvedla přes les, kde ještě ležela mlha.\n\nVečer jsme seděli u ohně a nikdo\nnechtěl jít spát.";

  it("joins every single line break on request and still parts paragraphs at blank lines", () => {
    expect(storyShape(poem, { lineBreaks: "join" })).toEqual({
      paragraphs: [
        "Nad řekou se zvedá pára a v rákosí spí vítr labutě plují k jezu kde se voda láme",
        "Na břehu stojí vrba s větvemi až k hladině pod ní sedí rybář a čeká na svůj den",
        "Slunce stoupá nad les a v trávě schne rosa z dálky zvoní zvony je ráno, začíná den",
      ],
      wrapped: true,
      lines: 12,
    });
    // Four lines are too few to see a column in, so "auto" leaves them apart.
    expect(normalizeStoryText(page)).toHaveLength(4);
    expect(normalizeStoryText(page, { lineBreaks: "join" })).toEqual(["Ráno jsme vyrazili k jezeru a cesta vedla přes les, kde ještě ležela mlha.", "Večer jsme seděli u ohně a nikdo nechtěl jít spát."]);
  });

  it("keeps every line a paragraph on request", () => {
    const wrapped = wrapAt(read("paste-bakery.txt"), 70);
    const lines = wrapped.split("\n");
    expect(storyShape(wrapped).paragraphs).toHaveLength(1);
    expect(storyShape(wrapped, { lineBreaks: "keep" })).toEqual({ paragraphs: lines, wrapped: false, lines: lines.length });
  });

  it("says what it detected", () => {
    const wrapped = wrapAt(read("hike-story.txt"), 72);
    expect(storyShape(wrapped)).toMatchObject({ wrapped: true, lines: wrapped.split("\n").filter(Boolean).length });
    expect(storyShape(wrapped).paragraphs).toHaveLength(7);
    expect(storyShape(read("hike-story.txt"))).toMatchObject({ wrapped: false, lines: 7 });
    expect(storyShape("")).toEqual({ paragraphs: [], wrapped: false, lines: 0 });
  });
});

// Pastes whose lines say what they are: headings, rules, slide labels, lists, the parts of a thread.
const MARKED = {
  thread: "1/ Dnes vám povím, jak jsme hledali cestu na hřeben.\n\n2/ Mapa ukazovala dvě pěšiny a obě vypadaly stejně.\nVybrali jsme tu levou.\n\n3/ Po hodině jsme stáli na vrcholu a dívali se do údolí.",
  threadWithTotal: "1/3\nPrvní část o cestě vlakem do hor.\n\n2/3\nDruhá část o výstupu na hřeben.\n\n3/3\nTřetí část o návratu domů.",
  fractions: "1/2 kg hladké mouky\n2/3 hrnku mléka\n3/4 lžičky soli",
  slideLabels: "Slide 1: Proč chodit do hor\nProtože je tam ticho.\n\nSlide 2\nA vzduch voní po jehličí.\n\nSnímek č. 3 – Co si vzít\nPevné boty a mapu.",
  rules: "První část.\n\n* * *\n\nDruhá část.\n• • •\nTřetí část.\n—\nČtvrtá část.\n\n3/7\n\nPátá část.\n===\n---\nŠestá část.\n---",
  capitals: "JAK TO ZAČALO\n\nBylo ráno a nad městem ležela mlha, která se pomalu zvedala nad střechy.\n\nCO BYLO POTOM\n\nMuž nastoupil do tramvaje a sedl si k oknu.\n\nKONEC",
  shouting: "POZOR NA MEDVĚDY\n\nV LESE JE JICH HODNĚ\n\nNECHOĎTE TAM SAMI",
  boldLines: "**Proč na tom záleží**\n\nProtože hory nepočkají a počasí se mění každou hodinu.\n\n**Co s sebou**:\n- mapu\n- čelovku\n\n**To je všechno.**\n\n**Petr**",
  headingChain: "# Jak upéct chleba\n## Co budete **potřebovat**\nMouku, vodu a sůl.\n# Postup\nSmíchat a péct.",
  code: "Spusťte tento příkaz:\n\n```bash\nnpm install\nnpm run dev\n```\n\nA je hotovo.",
  quote: "> Dobrý chléb potřebuje hlavně čas\n> a trpělivost.\n>\n> - první bod\n> - druhý bod",
  footnote: "Akce platí do neděle a sleva se nesčítá s jinými slevami.\n\n* Platí do vyprodání zásob.",
  starList: "* první odrážka\n* druhá odrážka\n\nText pod seznamem.",
  speech: "– Ahoj, řekl Petr.\n– Ahoj, odpověděla Jana.\n– Kam jdeš?\n– Domů.",
  table: "| Surovina | Množství |\n| --- | --- |\n| mouka | 500 g |\n| voda | 350 ml |",
  numbered: "Postup:\n1) Smíchejte mouku se solí.\n2) Přidejte vodu.\n3) Pečte 40 minut.",
  signs: "Výhody a nevýhody:\n+ nízká cena\n- krátká záruka",
  links: "Více najdete v [našem návodu](https://example.com/navod) nebo na https://example.com/chleba. Kůrka má být `křupavá` a _vláčná_.\\\nDalší řádek.",
  // An e-mail wrapped at 70 columns with a list in it. The first item runs over two lines.
  wrappedList:
    "Na cestu si vezměte tyto věci, bez kterých se v horách neobejdete a\nkteré se vám budou hodit i v údolí:\n- pevné boty a teplé ponožky, které jste už někdy měli na sobě a\n  které vás neodřou\n- nepromokavou bundu\n- láhev s vodou\nVšechno ostatní najdete na chatě, kde je i malý obchod s potravinami a\ns mapami okolí. Otevřeno je každý den od osmi do šesti a v neděli\njen dopoledne.",
  // A wrapped paragraph whose lines happen to start with a date, a list number and a hyphen.
  wrappedDates:
    "Na hory jsme odjeli s celou rodinou a s oběma psy až v sobotu\n13. prosince ráno, protože v pátek ještě sněžilo a silnice byly\n- jak říkal soused - plné ledu. Domů jsme se vrátili za týden\n2. ledna a byli jsme rádi, že jsme vůbec dojeli, protože cestou\nzpátky znovu začalo sněžit.",
};

describe("reading what a line is", () => {
  it("turns a Markdown text into headings, list items and plain paragraphs", () => {
    expect(normalizeStoryText(read("paste-markdown.txt"))).toEqual([
      "**Jak upéct chleba doma**",
      "**Co budete potřebovat**",
      "• 500 g hladké mouky",
      "• 10 g soli",
      "• 350 ml vlažné vody",
      "• lžíci kvásku",
      SLIDE_BREAK,
      "**Postup**",
      "1. Smíchejte mouku se solí a přidejte vodu s kváskem.",
      "2. Těsto nechte **dvanáct hodin** kynout pod utěrkou.",
      "3. Troubu rozpalte na 240 °C a pečte *čtyřicet minut*.",
      "Dobrý chléb potřebuje hlavně čas a trpělivost.",
      "Více najdete v našem návodu nebo na https://example.com/chleba. Kůrka má být křupavá a střída vláčná.",
      SLIDE_BREAK,
      "Poznámka: mouku můžete nahradit *celozrnnou*, ale přidejte trochu vody navíc.",
      "• první odrážka s hvězdičkou",
      "• druhá odrážka s hvězdičkou",
      "• koupit mouku",
      "• nakrmit kvásek",
      "Surovina – Množství",
      "mouka – 500 g",
      "Text s ~~přeškrtnutím~~, se ==zvýrazněním== a s <b>HTML značkou</b> a entitou&nbsp;mezery.",
    ]);
  });

  it("starts a slide at a rule, a page counter and a slide label, and drops the label", () => {
    const parts = ["První část.", "Druhá část.", "Třetí část.", "Čtvrtá část.", "Pátá část.", "Šestá část."];
    expect(normalizeStoryText(MARKED.rules)).toEqual(parts.flatMap((part, index) => (index ? [SLIDE_BREAK, part] : [part])));
    expect(normalizeStoryText(MARKED.slideLabels)).toEqual(["Proč chodit do hor", "Protože je tam ticho.", SLIDE_BREAK, "A vzduch voní po jehličí.", SLIDE_BREAK, "Co si vzít", "Pevné boty a mapu."]);
    expect(normalizeStoryText(shape("hr-stars-typed"))).toHaveLength(3);
    expect(normalizeStoryText(shape("i-dash3-in-wrapped"))).toEqual([
      "První část vypráví o cestě tam a je dost dlouhá na to, aby se počítala jako zalomený text, který někdo zkopíroval z e-mailu nebo z dokumentu a který má krátké řádky.",
      SLIDE_BREAK,
      "Druhá část vypráví o pobytu a je také dost dlouhá na to, aby se počítala jako zalomený text z e-mailu.",
    ]);
    // A sentence that only starts like a label keeps its words.
    expect(normalizeStoryText("Snímek 5 byl rozmazaný a šestý taky.\nSlide 10 ukazuje graf prodejů.")).toEqual(["Snímek 5 byl rozmazaný a šestý taky.", "Slide 10 ukazuje graf prodejů."]);
    // So does a range of slides and a slide named by its ordinal.
    expect(normalizeStoryText("Slide 12-15 ukazuje grafy prodejů.")).toEqual(["Slide 12-15 ukazuje grafy prodejů."]);
    expect(normalizeStoryText("První věta.\nSnímek 5. byl nejlepší ze všech.")).toEqual(["První věta.", "Snímek 5. byl nejlepší ze všech."]);
    // A label may have a title in lower case or one that starts with a number.
    expect(normalizeStoryText("Slide 3 - úvod do tématu\nText.")).toEqual(["úvod do tématu", "Text."]);
    expect(normalizeStoryText("Úvod.\nSlide 3 – 5 tipů na výlet\nText.")).toEqual(["Úvod.", SLIDE_BREAK, "5 tipů na výlet", "Text."]);
    // After a full stop too: an ordinal sentence ends like a sentence, the title of a label does not.
    expect(normalizeStoryText("Slide 1. úvod do tématu\nText prvního slidu.\nSlide 2. proč to děláme\nText druhého slidu.")).toEqual(["úvod do tématu", "Text prvního slidu.", SLIDE_BREAK, "proč to děláme", "Text druhého slidu."]);
  });

  it("starts a slide at each part of a numbered thread and drops the counters", () => {
    expect(normalizeStoryText(MARKED.thread)).toEqual([
      "Dnes vám povím, jak jsme hledali cestu na hřeben.",
      SLIDE_BREAK,
      "Mapa ukazovala dvě pěšiny a obě vypadaly stejně.",
      "Vybrali jsme tu levou.",
      SLIDE_BREAK,
      "Po hodině jsme stáli na vrcholu a dívali se do údolí.",
    ]);
    expect(normalizeStoryText(MARKED.threadWithTotal)).toEqual(["První část o cestě vlakem do hor.", SLIDE_BREAK, "Druhá část o výstupu na hřeben.", SLIDE_BREAK, "Třetí část o návratu domů."]);
    // Fractions that happen to count 1, 2, 3 are no thread: their totals differ.
    expect(normalizeStoryText(MARKED.fractions)).toEqual(MARKED.fractions.split("\n"));
  });

  it("writes a heading in bold on a slide of its own start", () => {
    expect(normalizeStoryText(MARKED.capitals)).toEqual([
      "**JAK TO ZAČALO**",
      "Bylo ráno a nad městem ležela mlha, která se pomalu zvedala nad střechy.",
      SLIDE_BREAK,
      "**CO BYLO POTOM**",
      "Muž nastoupil do tramvaje a sedl si k oknu.",
      // Nothing follows the last line in capitals, so it is no heading.
      "KONEC",
    ]);
    // A text written in capitals throughout has no headings.
    expect(normalizeStoryText(MARKED.shouting)).toEqual(["POZOR NA MEDVĚDY", "V LESE JE JICH HODNĚ", "NECHOĎTE TAM SAMI"]);
    expect(normalizeStoryText(MARKED.boldLines)).toEqual([
      "**Proč na tom záleží**",
      "Protože hory nepočkají a počasí se mění každou hodinu.",
      SLIDE_BREAK,
      "**Co s sebou:**",
      "• mapu",
      "• čelovku",
      // A bold sentence and a bold last line stay what they are.
      "**To je všechno.**",
      "**Petr**",
    ]);
    // A "#" on the last word of a heading is text. Hashes that close a heading stand behind a space and go.
    expect(normalizeStoryText("# Kurz C#\n\nText pod nadpisem.")).toEqual(["**Kurz C#**", "Text pod nadpisem."]);
    expect(normalizeStoryText("## C# a F#\nText pod nadpisem.")).toEqual(["**C# a F#**", "Text pod nadpisem."]);
    expect(normalizeStoryText("# Nadpis #\n\nText.\n\n## Druhý nadpis ##\nText.")).toEqual(["**Nadpis**", "Text.", SLIDE_BREAK, "**Druhý nadpis**", "Text."]);
    // Two headings in a row share a slide, and bold inside a heading goes.
    expect(normalizeStoryText(MARKED.headingChain)).toEqual(["**Jak upéct chleba**", "**Co budete potřebovat**", "Mouku, vodu a sůl.", SLIDE_BREAK, "**Postup**", "Smíchat a péct."]);
  });

  it("reads a line underlined with a row of = or - as a heading", () => {
    // Markdown's second way to write a heading. The row is at least as long as the line above it.
    for (const row of ["=============", "-------------", "================"]) {
      expect(normalizeStoryText(`Úvodní odstavec končí tady.\n\nCo bylo potom\n${row}\n\nMuž nastoupil do tramvaje a sedl si k oknu.`), row).toEqual([
        "Úvodní odstavec končí tady.",
        SLIDE_BREAK,
        "**Co bylo potom**",
        "Muž nastoupil do tramvaje a sedl si k oknu.",
      ]);
    }
    expect(normalizeStoryText("Noční vlak\n==========\nVlak zastavil na malé stanici.")).toEqual(["**Noční vlak**", "Vlak zastavil na malé stanici."]);
    // Three hyphens are the slide break, whatever stands above them.
    expect(normalizeStoryText("Nikdy jsem nevěřil na náhody\n---\nAž do toho dne")).toEqual(["Nikdy jsem nevěřil na náhody", SLIDE_BREAK, "Až do toho dne"]);
    // A row under a sentence, under the last line of a paragraph or shorter than its line is the owner's own rule.
    expect(normalizeStoryText("Pátá část.\n==========\nŠestá část.")).toEqual(["Pátá část.", SLIDE_BREAK, "Šestá část."]);
    expect(normalizeStoryText("Šli jsme dál\nCo bylo potom\n=============\nMuž nastoupil.")).toEqual(["Šli jsme dál", "Co bylo potom", SLIDE_BREAK, "Muž nastoupil."]);
    expect(normalizeStoryText("Co bylo potom, když se setmělo\n=====\nMuž nastoupil.")).toEqual(["Co bylo potom, když se setmělo", SLIDE_BREAK, "Muž nastoupil."]);
  });

  it("keeps list items apart and tells them from speech, a footnote and a date", () => {
    expect(normalizeStoryText(MARKED.starList)).toEqual(["• první odrážka", "• druhá odrážka", "Text pod seznamem."]);
    expect(normalizeStoryText(MARKED.numbered)).toEqual(["Postup:", "1. Smíchejte mouku se solí.", "2. Přidejte vodu.", "3. Pečte 40 minut."]);
    expect(normalizeStoryText(MARKED.speech)).toEqual(MARKED.speech.split("\n"));
    expect(normalizeStoryText(MARKED.footnote)[0]).toBe("Akce platí do neděle a sleva se nesčítá s jinými slevami.");
    expect(normalizeStoryText(MARKED.footnote)[1]).toMatch(/^\\?\* Platí do vyprodání zásob\.$/u);
    expect(normalizeStoryText("- 5 °C bylo ráno na horách.\n13. 12. 2026 jsme odjeli.\n5. května jsme se vrátili.")).toEqual(["- 5 °C bylo ráno na horách.", "13. 12. 2026 jsme odjeli.", "5. května jsme se vrátili."]);
  });

  it("keeps a plus and a minus sign that tell the items of a list apart", () => {
    // One bullet for both would hide which item is the gain and which the loss.
    expect(normalizeStoryText(MARKED.signs)).toEqual(["Výhody a nevýhody:", "+ nízká cena", "- krátká záruka"]);
    expect(normalizeStoryText("Rozpočet výletu:\n+ 2000 Kč záloha\n- 500 Kč jízdenky\n- 300 Kč svačina")).toEqual(["Rozpočet výletu:", "+ 2000 Kč záloha", "- 500 Kč jízdenky", "- 300 Kč svačina"]);
    // The two groups may stand apart.
    const groups = ["+ blízko nádraží", "+ tichá ulice", "- malá kuchyň", "- čtvrté patro bez výtahu"];
    expect(normalizeStoryText(groups.join("\n"))).toEqual(groups);
    expect(normalizeStoryText([...groups.slice(0, 2), "", ...groups.slice(2)].join("\n"))).toEqual(groups);
    // A list with one marker gets its bullets, and so does a star next to a hyphen.
    expect(normalizeStoryText("Seznam:\n- mouka\n- sůl")).toEqual(["Seznam:", "• mouka", "• sůl"]);
    expect(normalizeStoryText("+ mouka\n+ sůl\n\nText pod seznamem.\n\n- voda\n- kvásek")).toEqual(["• mouka", "• sůl", "Text pod seznamem.", "• voda", "• kvásek"]);
    expect(normalizeStoryText("* mouka\n* sůl\n- voda\n- [x] kvásek")).toEqual(["• mouka", "• sůl", "• voda", "• kvásek"]);
    // A nested list that changes its marker with the level names no gains and losses: its items stand at two depths.
    expect(normalizeStoryText("Nákup:\n- ovoce\n  + jablka\n  + hrušky\n- zelenina\n  + mrkev")).toEqual(["Nákup:", "• ovoce", "• jablka", "• hrušky", "• zelenina", "• mrkev"]);
    expect(normalizeStoryText("+ ovoce\n\t- jablka\n+ zelenina")).toEqual(["• ovoce", "• jablka", "• zelenina"]);
    // Signs at one depth stay, also when the whole list is indented or quoted.
    expect(normalizeStoryText("Výhody a nevýhody:\n  + nízká cena\n  - krátká záruka")).toEqual(["Výhody a nevýhody:", "+ nízká cena", "- krátká záruka"]);
    expect(normalizeStoryText("> + nízká cena\n> - krátká záruka")).toEqual(["+ nízká cena", "- krátká záruka"]);
  });

  it("drops the marks of a quotation, a table and a code block and keeps their lines", () => {
    expect(normalizeStoryText(MARKED.quote)).toEqual(["Dobrý chléb potřebuje hlavně čas", "a trpělivost.", "• první bod", "• druhý bod"]);
    // A ">" right before a digit is "more than" and stays. With a space after it, or before a word, it quotes.
    expect(normalizeStoryText(">90 % účastníků došlo až na vrchol.")).toEqual([">90 % účastníků došlo až na vrchol."]);
    expect(normalizeStoryText("> 90 % účastníků došlo až na vrchol.\n>Citát bez mezery.\n>> Citát v citátu.")).toEqual(["90 % účastníků došlo až na vrchol.", "Citát bez mezery.", "Citát v citátu."]);
    // Inside a quoted block every ">" is a quotation mark, also right before a digit.
    expect(normalizeStoryText(">Ahoj Petře,\n>12 lidí přijde v sobotu\n>a zbytek až v neděli.")).toEqual(["Ahoj Petře,", "12 lidí přijde v sobotu", "a zbytek až v neděli."]);
    expect(normalizeStoryText(">Výsledky závodu:\n>12 bodů má Petr\n>10 bodů má Jana\n>8 bodů má Karel")).toEqual(["Výsledky závodu:", "12 bodů má Petr", "10 bodů má Jana", "8 bodů má Karel"]);
    // Lines of "more than" with no quoted line in their run keep their signs.
    const shares = ["Čísla z průzkumu:", ">90 % účastníků došlo až na vrchol.", ">50 % z nich šlo pěšky.", "Zbytek jel lanovkou."];
    expect(normalizeStoryText(shares.join("\n"))).toEqual(shares);
    expect(normalizeStoryText(MARKED.table)).toEqual(["Surovina – Množství", "mouka – 500 g", "voda – 350 ml"]);
    expect(normalizeStoryText(MARKED.code)).toEqual(["Spusťte tento příkaz:", "npm install", "npm run dev", "A je hotovo."]);
    // The lines of a code block stay apart even when every line break is joined.
    expect(normalizeStoryText(MARKED.code, { lineBreaks: "join" })).toEqual(["Spusťte tento příkaz:", "npm install", "npm run dev", "A je hotovo."]);
    expect(normalizeStoryText(MARKED.links)).toEqual(["Více najdete v našem návodu nebo na https://example.com/chleba. Kůrka má být křupavá a *vláčná*.", "Další řádek."]);
  });

  it("keeps a line that starts with code ticks or tildes and goes on as text", () => {
    // A fence is a row of ticks with no tick after it. Ticks around a word at the start of a line are code marks.
    expect(normalizeStoryText("```npm install``` spustí instalaci.\nPak pokračujte dál.")).toEqual(["npm install spustí instalaci.", "Pak pokračujte dál."]);
    expect(normalizeStoryText("~~~ konec první části ~~~\nDalší text.").map(plainText)).toEqual(["~~~ konec první části ~~~", "Další text."]);
    // The fences themselves still go, with a language, with a space before it and with four ticks.
    for (const fence of ["```", "```js", "``` bash", "~~~python", "````", "~~~~"]) {
      expect(normalizeStoryText(`Spusťte:\n\n${fence}\nnpm install\n${fence.slice(0, 3)}\n\nHotovo.`), fence).toEqual(["Spusťte:", "npm install", "Hotovo."]);
    }
  });

  it("drops the whole address of a link, brackets in it included", () => {
    expect(normalizeStoryText("Viz [heslo](https://example.com/wiki/Chata_(stavba)) v encyklopedii.")).toEqual(["Viz heslo v encyklopedii."]);
    expect(normalizeStoryText("Mapa ![mapa](https://example.com/mapa_(1).png) a dvě hesla: [chata](https://example.com/Chata_(stavba)) a [hřeben](https://example.com/Hreben_(hory)).")).toEqual(["Mapa a dvě hesla: chata a hřeben."]);
    // A bracket after the link and a bracket after square brackets are the writer's own.
    expect(normalizeStoryText("Viz [heslo](https://example.com/a) (a poznámka) nebo [v závorce] (a další).")).toEqual(["Viz heslo (a poznámka) nebo [v závorce] (a další)."]);
  });

  it("finds the list inside a wrapped paste", () => {
    expect(storyShape(MARKED.wrappedList)).toEqual({
      paragraphs: [
        "Na cestu si vezměte tyto věci, bez kterých se v horách neobejdete a které se vám budou hodit i v údolí:",
        "• pevné boty a teplé ponožky, které jste už někdy měli na sobě a které vás neodřou",
        "• nepromokavou bundu",
        "• láhev s vodou",
        "Všechno ostatní najdete na chatě, kde je i malý obchod s potravinami a s mapami okolí. Otevřeno je každý den od osmi do šesti a v neděli jen dopoledne.",
      ],
      wrapped: true,
      lines: 9,
    });
    expect(normalizeStoryText(shape("wrapped-colon-list"))).toEqual([
      "Na cestu si vezměte tyto věci, bez kterých se v horách neobejdete a které se vám budou hodit i v údolí:",
      "• pevné boty a teplé ponožky – nepromokavou bundu – láhev s vodou",
      "Všechno ostatní najdete na chatě, kde je i malý obchod s potravinami a s mapami okolí.",
    ]);
  });

  it("leaves a wrapped line in its sentence when it only starts like a list item", () => {
    const [paragraph, ...rest] = normalizeStoryText(MARKED.wrappedDates);
    expect(rest).toEqual([]);
    expect(paragraph).toBe(
      "Na hory jsme odjeli s celou rodinou a s oběma psy až v sobotu 13. prosince ráno, protože v pátek ještě sněžilo a silnice byly – jak říkal soused – plné ledu. Domů jsme se vrátili za týden 2. ledna a byli jsme rádi, že jsme vůbec dojeli, protože cestou zpátky znovu začalo sněžit.",
    );
    // Wrapped at every width, the story never gains a list item or a heading.
    const story = read("hike-story.txt");
    const marked = WIDTHS.filter((column) => normalizeStoryText(wrapAt(story, column)).some((line) => /^(?:•|\d+\. |\*\*)/u.test(line)));
    expect(marked).toEqual([]);
  });
});

describe("reading a result a second time", () => {
  // "Split the text again" runs the text of the slides through the same code. Nothing may change then.
  const samples: Record<string, string> = { ...SHAPES, ...MARKED };
  for (const name of ["hike-story", "trip-numbers", "paste-bakery", "paste-cabin", "paste-poem", "paste-chat", "paste-chat-punctuated", "paste-list", "paste-markdown"]) {
    samples[name] = read(`${name}.txt`);
    for (const column of [40, 72, 100]) {
      samples[`${name} at ${column}`] = wrapAt(samples[name], column);
      samples[`${name} at ${column}, dense`] = wrapAt(samples[name], column).replace(/\n\n/g, "\n");
    }
  }
  for (const [name, lines] of Object.entries(TYPED_LINES)) samples[name] = lines.join("\n");

  it.each(["auto", "join", "keep"] as const)("changes nothing, whatever the first reading was (%s)", (lineBreaks) => {
    const changed: string[] = [];
    for (const [name, text] of Object.entries(samples)) {
      const first = normalizeStoryText(text, { lineBreaks });
      // The paragraphs of the slides come back one per line, or with blank lines between them.
      const kept = normalizeStoryText(first.join("\n"), { lineBreaks: "keep" });
      const parted = normalizeStoryText(first.join("\n\n"));
      if (JSON.stringify(kept) !== JSON.stringify(first) || JSON.stringify(parted) !== JSON.stringify(first)) changed.push(name);
    }
    expect(Object.keys(samples).length).toBeGreaterThan(110);
    expect(changed).toEqual([]);
  });
});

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

/** How often each mark is left for the editor to read, counted the way the editor reads them. */
function openMarks(text: string): Record<string, number> {
  const counts: Record<string, number> = { "**": 0, __: 0, "~~": 0, "==": 0, "*": 0 };
  for (let index = 0; index < text.length; ) {
    const token = Object.keys(counts).find((mark) => text.startsWith(mark, index));
    if (text[index] === "\\" && "*_~=\\".includes(text[index + 1] ?? " ")) index += 2;
    else if (token) {
      counts[token] += 1;
      index += token.length;
    } else index += 1;
  }
  return counts;
}

describe("marks that format nothing", () => {
  // What was pasted, and how it is written so that the editor draws every character of it.
  const STRAY: Array<[string, string]> = [
    ["Byl to z*traceně dlouhý den a s*kra těžký.", String.raw`Byl to z\*traceně dlouhý den a s\*kra těžký.`],
    ["Spočítej 5 * 3 a potom 2 * 2 a výsledky sečti.", String.raw`Spočítej 5 \* 3 a potom 2 \* 2 a výsledky sečti.`],
    ["Je to 5*3*2 a 2**3.", String.raw`Je to 5\*3\*2 a 2\*\*3.`],
    ["Dobrou noc :* a zítra zase :* ahoj.", String.raw`Dobrou noc :\* a zítra zase :\* ahoj.`],
    ["Když a == b a také c == d, je to v pořádku.", String.raw`Když a \=\= b a také c \=\= d, je to v pořádku.`],
    ["Platí a === b.", String.raw`Platí a \=\=\= b.`],
    ["Soubor __init__ a pak __main__ jsou důležité.", String.raw`Soubor \_\_init\_\_ a pak \_\_main\_\_ jsou důležité.`],
    ["Soubor muj__soubor a podpis ______.", String.raw`Soubor muj\_\_soubor a podpis \_\_\_\_\_\_.`],
    ["Hotel měl ***** a snídani v ceně.", String.raw`Hotel měl \*\*\*\*\* a snídani v ceně.`],
    ["Cena je 100 Kč* a platí jen dnes. *Bez DPH.", String.raw`Cena je 100 Kč\* a platí jen dnes. \*Bez DPH.`],
    ["Akce platí do neděle*. Sleva se nesčítá**. *Do vyprodání zásob. **Neplatí pro e-shop.", String.raw`Akce platí do neděle\*. Sleva se nesčítá\*\*. \*Do vyprodání zásob. \*\*Neplatí pro e-shop.`],
    ["* Platí do vyprodání zásob.", String.raw`\* Platí do vyprodání zásob.`],
    ["První část * * * druhá část.", String.raw`První část \* \* \* druhá část.`],
    ["Karel Novák (* 1950) a Jan (*1960).", String.raw`Karel Novák (\* 1950) a Jan (\*1960).`],
    ["Váha ~~ 5 kg a vlnovky ~~~.", String.raw`Váha \~\~ 5 kg a vlnovky \~\~\~.`],
    ["Tři hvězdy ***tady a nic.", String.raw`Tři hvězdy \*\*\*tady a nic.`],
  ];

  it.each(STRAY)("draws every character of %s", (pasted, written) => {
    expect(escapeStrayMarks(pasted)).toBe(written);
    // The reader sees the paste as it was, and nothing in it is bold, italic, underlined, struck or marked.
    expect(plainText(written)).toBe(pasted);
    expect(hasFormatting(written)).toBe(false);
  });

  it.each([
    "**Tučně** a *kurzíva*, __podtržení__, ~~škrt~~ a ==zvýraznění==.",
    "„*Ahoj*,“ řekl a (*tiše*) dodal: *„Pojď.“* A pak **„hlasitě“**!",
    "To je ne**uvěřitelné** a **ne**pochopitelné.",
    "To je ***velmi důležité*** místo.",
    "Proměnná snake_case, jiná_proměnná_tři a a_b.",
    "Cena je ~~200~~ 150 Kč a váha ~5 kg, x = y.",
    "Šli jsme s **tučným** slovem a *v* kurzívě.",
  ])("leaves the marks of %s alone", (text) => {
    expect(escapeStrayMarks(text)).toBe(text);
  });

  it("tells formatting from stray marks in one paragraph", () => {
    expect(escapeStrayMarks("**Tučné** a 5 * 3 a *kurzíva* a sleva*.")).toBe(String.raw`**Tučné** a 5 \* 3 a *kurzíva* a sleva\*.`);
    // Of two opening marks the one nearer to the closing mark is meant.
    expect(escapeStrayMarks("*Bez DPH a *jen dnes* platí.")).toBe(String.raw`\*Bez DPH a *jen dnes* platí.`);
    // Three stars are bold and italic together or nothing.
    expect(escapeStrayMarks("***tohle** ne")).toBe(String.raw`\*\*\*tohle\*\* ne`);
  });

  it("keeps a backslash of the text in sight", () => {
    const shrug = String.raw`No a co ¯\_(ツ)_/¯ nevadí.`;
    expect(escapeStrayMarks(shrug)).toBe(String.raw`No a co ¯\\_(ツ)_/¯ nevadí.`);
    expect(plainText(escapeStrayMarks(shrug))).toBe(shrug);
    const path = String.raw`Soubor C:\Users\jan\poznamky.txt a síť \\server\sdilene.`;
    expect(plainText(escapeStrayMarks(path))).toBe(String.raw`Soubor C:\Users\jan\poznamky.txt a síť \server\sdilene.`);
    // What is already written with a backslash stays: a second reading must change nothing.
    for (const written of [String.raw`5 \* 3`, String.raw`\_\_init\_\_`, String.raw`a \=\= b`, String.raw`¯\\_(ツ)_/¯`]) expect(escapeStrayMarks(written)).toBe(written);
    // Not solved: "\*" is how the editor and Markdown write a plain star, so the backslash of this path is taken
    // for that and is not drawn. The star itself stays a star.
    expect(escapeStrayMarks(String.raw`C:\*.txt`)).toBe(String.raw`C:\*.txt`);
    expect(plainText(String.raw`C:\*.txt`)).toBe("C:*.txt");
  });

  it("is applied to a paste and not to what the owner typed into a slide", () => {
    expect(normalizeStoryText(shape("censored"))).toEqual([String.raw`Byl to z\*traceně dlouhý den a s\*kra těžký.`]);
    expect(normalizeStoryText(shape("five-stars"))).toEqual([String.raw`Hotel měl \*\*\*\*\* a snídani v ceně.`]);
    expect(normalizeStoryText(shape("tilde"))).toEqual(["Cena je ~~200~~ 150 Kč a váha ~5 kg."]);
    expect(normalizeStoryText("# Cena* a 5 * 3\nText pod nadpisem.")).toEqual([String.raw`**Cena\* a 5 \* 3**`, "Text pod nadpisem."]);
    expect(bodyParagraphs(shape("censored"))).toEqual([shape("censored")]);
    for (const name of ["censored", "footnote-star", "multiply", "dunder", "double-equals", "kiss-emoticon", "five-stars", "two-footnotes"]) {
      const [paragraph] = normalizeStoryText(shape(name));
      expect(plainText(paragraph), name).toBe(shape(name));
      expect(hasFormatting(paragraph), name).toBe(false);
    }
  });

  it("keeps the underscore of an emoticon, alone or twice in a paragraph", () => {
    // Two of them in one paragraph used to read as the two ends of italics.
    for (const text of ["Dneska nic -_- a zítra taky nic -_- no.", "To je super ^_^ a taky ^_^ fakt.", "Nevyšlo to ;_; a zase ;_; nic.", "Fakt >_< a zase >_< no.", "Jedno -_- stačí."]) {
      const [paragraph] = normalizeStoryText(text);
      expect(paragraph, text).toBe(text);
      expect(plainText(paragraph), text).toBe(text);
      expect(hasFormatting(paragraph), text).toBe(false);
    }
    // Underscores around a word, a quotation, a bracket, a call, bold or an emoji at the end are still italics.
    expect(normalizeStoryText("Slovo _kurzíva_ slovo, _„citát“_, (_poznámka_), _ahoj!_ a _a_ nebo _b_.")).toEqual(["Slovo *kurzíva* slovo, *„citát“*, (*poznámka*), *ahoj!* a *a* nebo *b*."]);
    expect(normalizeStoryText("_**tučně**_ a _ahoj 😀_ a _srdce ❤\ufe0f_ a _1990_.")).toEqual(["***tučně*** a *ahoj 😀* a *srdce ❤\ufe0f* a *1990*."]);
  });

  it("reads underscores at the two ends of a word as italics, whatever stands between them", () => {
    // The text may end in a flag, a skin tone, a keycap or a per cent sign.
    expect(normalizeStoryText("Pozdrav _ahoj z hor 🇨🇿_ přišel, _díky 👍🏽_ a sleva _až 50 %_.")).toEqual(["Pozdrav *ahoj z hor 🇨🇿* přišel, *díky 👍🏽* a sleva *až 50 %*."]);
    expect(normalizeStoryText("Krok _číslo 1\ufe0f\u20e3_ je snadný.")).toEqual(["Krok *číslo 1\ufe0f\u20e3* je snadný."]);
    // It may start with a hash, an at sign, an ellipsis or an emoji.
    expect(normalizeStoryText("Štítek _#dnesvlakem_ a _@example_ v popisku.")).toEqual(["Štítek *#dnesvlakem* a *@example* v popisku."]);
    expect(normalizeStoryText("Pak řekl _…a co dál?_ a mlčel. Začátek _😀 ahoj_ a konec.")).toEqual(["Pak řekl *…a co dál?* a mlčel. Začátek *😀 ahoj* a konec."]);
    // English quotation marks hold italics as the Czech ones do.
    expect(markdownInline("“_Night train_” and \"_once more_\".")).toBe("“*Night train*” and \"*once more*\".");
    // The mouth of an emoticon has an eye on both sides and stays, also twice in a paragraph.
    for (const face of ["+_+", "@_@", "=_=", "._.", "'_'", "(-_-)", "(_ _)", "(>_<)"]) {
      const text = `Dneska nic ${face} a zítra taky nic ${face} no.`;
      expect(markdownInline(text), face).toBe(text);
      expect(plainText(normalizeStoryText(text)[0]), face).toBe(text);
    }
    // An underscore inside a name, a file name or a handle is no mark.
    const names = "Proměnná snake_case, soubor foto_1920x1080.jpg a účet @_example_ zůstávají.";
    expect(normalizeStoryText(names)).toEqual([names]);
  });

  it("holds on 20 000 random strings: stable, nothing lost, every mark left has a partner", () => {
    const next = seeded(7);
    const alphabet = ["*", "*", "*", "_", "_", "~", "=", "\\", " ", " ", " ", "a", "b", "č", "1", "2", ".", ",", "(", ")", "„", "“", ":"];
    let escaped = 0;
    for (let run = 0; run < 20000; run += 1) {
      const text = Array.from({ length: 1 + Math.floor(next() * 24) }, () => alphabet[Math.floor(next() * alphabet.length)]).join("");
      const once = escapeStrayMarks(text);
      if (once !== text) escaped += 1;
      expect(escapeStrayMarks(once), text).toBe(once);
      expect(Object.values(openMarks(once)).filter((count) => count % 2), text).toEqual([]);
      // Without a backslash in the paste, the reader sees every character of it but the marks that pair up.
      if (!text.includes("\\")) expect(plainText(once).replace(/[*_~=]/g, ""), text).toBe(text.replace(/[*_~=]/g, ""));
    }
    // Seven in ten of these strings hold a stray mark or a backslash to double.
    expect(escaped).toBe(14084);
  });
});

describe("reading random text a second time", () => {
  // Pieces of everything the cleanup looks at, thrown together. The result is nonsense; it only has to stand.
  const PIECES = ["Ahoj", "a", "v", "s.r.o.", "5km", "100Kč", "50%", "50 %", "-5 °C", "13.12.2026", "01.02.2007", "1920x1080", "3x", "Ph.D.", "18.30", "2.5.3", ",,dole''", "”", "„", "“", "'", '"', "(", ")", " ,", " .", "...", "…", " … ", "--", " - ", "—", "1990 - 2000", "slovo—slovo", "mohl…bych", "a.s.", "t.č.", "př.n.l.", "https://example.com/a.b", "jan@example.com", " :", "x :", "( a )", "„ a “", '5"', "5'", "’", "x", "X", "\n", "\n\n", "- ", "* ", "1. ", "# ", "> ", "**", "*", "__", "==", "~~", "\\", "z*t", "| a | b |", "---", "Slide 2:", "2/5", "1/ ", "2/ ", "KONEC", "NADPIS", ":", ";", "!", "?", ".", ","];
  const CHARS = Array.from("***__~=\\   abč12.,()„“:\n\n-–—#>|/\"'ABx…;!?%°kmsro05  []`+•");

  it.each(["auto", "join", "keep"] as const)("changes nothing on 6000 random pastes (%s)", (lineBreaks) => {
    const next = seeded(11);
    const pick = (list: string[]) => list[Math.floor(next() * list.length)];
    const changed: string[] = [];
    for (let run = 0; run < 6000; run += 1) {
      const text = run % 2 ? Array.from({ length: 1 + Math.floor(next() * 40) }, () => pick(CHARS)).join("") : Array.from({ length: 1 + Math.floor(next() * 12) }, () => pick(PIECES)).join(run % 4 ? " " : "");
      const first = normalizeStoryText(text, { lineBreaks });
      const kept = normalizeStoryText(first.join("\n"), { lineBreaks: "keep" });
      const parted = normalizeStoryText(first.join("\n\n"));
      if (JSON.stringify(kept) !== JSON.stringify(first) || JSON.stringify(parted) !== JSON.stringify(first)) changed.push(text);
      const tidy = tidyParagraph(text);
      if (tidyParagraph(tidy) !== tidy || markdownInline(markdownInline(text)) !== markdownInline(text)) changed.push(text);
    }
    expect(changed).toEqual([]);
  });
});

describe("a paste with every kind of dirt in it", () => {
  it("comes out in Czech typography with no word changed", () => {
    const paragraphs = normalizeStoryText(shape("dirty"));
    expect(paragraphs.filter((_, index) => index !== 6)).toEqual([
      "Šli jsme – jako každý rok – na houby. A našli jsme jich hodně, opravdu hodně!",
      "Babička řekla: „To je ale úroda…“ a dodala: 'no teda'.",
      "Odsazený odstavec s tabulátorem a s měkkýmdělením uvnitř slova.",
      "Text s pevnou mezerou, s úzkou mezerou, s tenkou mezerou, s nulovoumezerou, s číslicovou mezerou a s BOM znakem i s wordjoinerem.",
      "Rok 1990–2000, cesta Praha–Brno, slovo česko-německý, bude-li čas, pomlčka – dlouhá a dvojitá – taky, a 5 – 3 = 2.",
      "Tři tečky… i tři tečky… a ještě čtyři… a mezera před… výpustkou.",
      "Apostrof v rock’n’roll a don’t, palce 5\" a stopy 6', uvozovky „dole“ a »francouzské«.",
      "Datum 13. 12. 2026, čas 18.30, cena 100,-Kč a 20% sleva, 5 km, tel.: +420 123 456 789.",
    ]);
    // The emoji line keeps its joiners and its variation selector.
    expect(Array.from(paragraphs[6]).map((char) => char.codePointAt(0))).toEqual(expect.arrayContaining([0x200d, 0xfe0f, 0x1f3fd]));
    expect(normalizeStoryText(shape("spaces-before-punct"))).toEqual(["Šli jsme ven, ale pršelo. Tak jsme se vrátili! A co teď? Nic."]);
    expect(normalizeStoryText(shape("english-closing-quote"))[0].startsWith("„Ahoj,“ řekl Petr.")).toBe(true);
  });
});

describe("the title above a paste", () => {
  const cabin = read("paste-cabin.txt");
  const [title, ...story] = cabin.split("\n\n");

  it("is found above the cabin story at every wrap width, with and without blank lines", () => {
    const missed = WIDTHS.filter((column) => leadingTitle(wrapAt(cabin, column))?.title !== title);
    // Without a blank line the title is the short line above a line twice its length: from 38 columns on.
    const missedDense = WIDTHS.filter((column) => leadingTitle(wrapAt(cabin, column).replace(/\n\n/g, "\n"))?.title !== title);
    expect({ missed, missedDense }).toEqual({ missed: [], missedDense: [30, 32, 34, 36] });
    // What is left reads as the three paragraphs of the story.
    const wrong = WIDTHS.filter((column) => JSON.stringify(normalizeStoryText(leadingTitle(wrapAt(cabin, column))?.rest ?? "")) !== JSON.stringify(story));
    expect(wrong).toEqual([]);
  });

  it("is not taken from a story, a poem, a chat, a list or a run of opening lines", () => {
    for (const name of ["hike-story", "trip-numbers", "paste-bakery", "paste-poem", "paste-chat", "paste-chat-punctuated", "paste-list"]) expect(leadingTitle(read(`${name}.txt`)), name).toBeNull();
    for (const name of ["short-punchy-lines", "message-signoff", "typed-dialogue-short", "poem-4-lines", "poem-3-lines", "email-short-paras-wrapped", "wrapped-colon-list", "ig-spacer-lines"]) expect(leadingTitle(shape(name)), name).toBeNull();
    for (const [name, lines] of Object.entries(TYPED_LINES)) expect(leadingTitle(lines.join("\n")), name).toBeNull();
    for (const name of ["thread", "threadWithTotal", "slideLabels", "rules", "starList", "speech", "table", "numbered", "quote"] as const) expect(leadingTitle(MARKED[name]), name).toBeNull();
  });

  it("is the heading of a Markdown text and of a wrapped page", () => {
    expect(leadingTitle(read("paste-markdown.txt"))?.title).toBe("Jak upéct chleba doma");
    expect(leadingTitle(shape("title-then-wrapped"))?.title).toBe("Noc na horské chatě");
    expect(leadingTitle(shape("wrapped-heading-inside"))?.title).toBe("Jak to začalo");
    expect(leadingTitle(MARKED.capitals)?.title).toBe("JAK TO ZAČALO");
    expect(leadingTitle(`# Kurz C#\n\n${read("bakery-paragraph.txt")}`)?.title).toBe("Kurz C#");
    // An underlined first line is a heading too, with or without a blank line after its row.
    const body = "Vlak zastavil na malé stanici, kde na peróně stál jen výpravčí s lucernou a pes, který štěkal na každého cestujícího.";
    expect(leadingTitle(`Noční vlak\n==========\n\n${body}`)).toEqual({ title: "Noční vlak", rest: body });
    expect(leadingTitle(`Noční vlak\n----------\n${body}`)).toEqual({ title: "Noční vlak", rest: body });
    expect(leadingTitle(`Noční vlak\n==========\nPříběh jedné cesty\n\n${body}`)).toEqual({ title: "Noční vlak", subtitle: "Příběh jedné cesty", rest: body });
  });
});
