import { describe, expect, it } from "vitest";
import { joinWrapped, looksHardWrapped, normalizeStoryText } from "@/lib/text-carousels/normalize";
import { balanceLines, hyphenParts, tieWords, typeset, wrapLines } from "@/lib/text-carousels/typeset";
import { sentences } from "@/lib/text-carousels/paginate";
import { figtreeMeasureFor } from "@/lib/text-carousels/metrics";

// A neutral story laid out the way a page copied from a book arrives: short printed lines, words hyphenated at
// line ends, a compound broken at its own hyphen (repeated on the next line), and blank lines at page breaks that
// fall in the middle of a sentence. Only the blank line after "domů." ends a paragraph.
const BOOK_PASTE = `Ráno jsme vyrazili k jezeru a cesta
vedla přes les, kde ještě ležela mlha. Když
jsme došli k mostu, byl už skoro poledne

a slunce svítilo na vodu. Průvodkyně „vždy-
-připravená-na-všechno“ nám ukázala sta-
rou loďku a vyprávěla o rybářích. Nechá-
vali jsme se unášet jejím vyprávěním

celou cestu zpátky, dokud jsme nedorazili domů.

Večer jsme seděli u ohně a nikdo
nechtěl jít spát.`;

describe("normalizeStoryText", () => {
  it("rejoins a hard-wrapped page into paragraphs", () => {
    const paragraphs = normalizeStoryText(BOOK_PASTE);
    expect(paragraphs).toHaveLength(2);
    expect(paragraphs[0]).toContain("byl už skoro poledne a slunce svítilo");
    expect(paragraphs[0]).toContain("„vždy-připravená-na-všechno“");
    expect(paragraphs[0]).toContain("starou loďku");
    expect(paragraphs[0]).toContain("Nechávali jsme");
    expect(paragraphs[0]).toContain("vyprávěním celou cestu");
    expect(paragraphs[0].endsWith("dokud jsme nedorazili domů.")).toBe(true);
    expect(paragraphs[1]).toBe("Večer jsme seděli u ohně a nikdo nechtěl jít spát.");
  });

  it("keeps the words of the paste in order", () => {
    const words = normalizeStoryText(BOOK_PASTE).join(" ").split(" ");
    expect(words).toContain("vyprávěním");
    expect(words.join(" ")).not.toMatch(/ -|- /);
  });

  it("treats every line of typed text as its own paragraph", () => {
    const typed = "První odstavec je dlouhá věta, která končí tečkou a pokračuje dál, než se zalomí.\nDruhý odstavec stojí hned pod ním.\n\nTřetí je oddělený prázdným řádkem.";
    expect(normalizeStoryText(typed)).toEqual([
      "První odstavec je dlouhá věta, která končí tečkou a pokračuje dál, než se zalomí.",
      "Druhý odstavec stojí hned pod ním.",
      "Třetí je oddělený prázdným řádkem.",
    ]);
  });

  it("drops soft hyphens, tabs and repeated spaces", () => {
    expect(normalizeStoryText("Jedna\u00addva\t tři   čtyři.")).toEqual(["Jednadva tři čtyři."]);
  });

  it.each([
    ["důle-", "žitá věc", "důležitá věc"],
    ["pár-", "-slov“ dál", "pár-slov“ dál"],
    ["Praha-", "Brno", "Praha-Brno"],
    ["konec", "další", "konec další"],
  ])("joins %s + %s", (before, next, joined) => {
    expect(joinWrapped(before, next)).toBe(joined);
  });

  it("tells a page from typed text", () => {
    expect(looksHardWrapped(BOOK_PASTE.split("\n"))).toBe(true);
    expect(looksHardWrapped(["Krátká věta.", "Další věta.", "Třetí věta.", "Čtvrtá věta."])).toBe(false);
  });
});

describe("sentences", () => {
  // Speech is no longer one unit: its sentences are units, and the split charges a slide break inside a quote
  // instead (see "speech" in text-carousels-pages.test.ts), so a long monologue can break at a sentence end.
  it("splits speech into its sentences and does not end a sentence on an opening ellipsis", () => {
    expect(sentences("Řekla: „... dvě stě navíc! Tak co? Máš něco?“ Mám. Jdeme dál.")).toEqual([
      "Řekla: „... dvě stě navíc!",
      "Tak co?",
      "Máš něco?“",
      "Mám.",
      "Jdeme dál.",
    ]);
  });

  it("splits English-style quotes, whose marks do not say which one opens", () => {
    expect(sentences("He said: “Go. Now.” Then he left.")).toEqual(["He said: “Go.", "Now.”", "Then he left."]);
  });

  it("does not split after an abbreviation or a date", () => {
    expect(sentences("Přišel tzv. Velký host. Bylo 14. prosince a sněžilo.")).toEqual(["Přišel tzv. Velký host.", "Bylo 14. prosince a sněžilo."]);
  });
});

describe("typeset", () => {
  const measure = figtreeMeasureFor({ weight: 600, size: 34 });
  const width = 936;
  const story = normalizeStoryText(BOOK_PASTE);

  it("ties one-letter words to the next word and a dash to the word before", () => {
    expect(tieWords("šli jsme k vodě a z ní – domů")).toEqual(["šli", "jsme", "k vodě", "a z ní –", "domů"]);
  });

  it("splits a compound only after its own hyphens", () => {
    expect(hyphenParts("vždy-připravená-na-všechno")).toEqual(["vždy-", "připravená-", "na-", "všechno"]);
    expect(hyphenParts("slovo")).toEqual(["slovo"]);
  });

  it("fills every justified line to the measure and never exceeds it", () => {
    const set = typeset(story, measure, width);
    for (const paragraph of set.paragraphs) {
      paragraph.forEach((line, index) => {
        const lastWord = line.words.at(-1);
        expect(lastWord).toBeDefined();
        const end = (lastWord?.x ?? 0) + measure(lastWord?.text ?? "");
        expect(end).toBeLessThanOrEqual(width + 0.01);
        if (index < paragraph.length - 1) {
          expect(line.justified).toBe(true);
          expect(end).toBeCloseTo(width, 5);
        }
      });
    }
    expect(set.tooWide).toEqual([]);
  });

  it("loses no word and keeps their order", () => {
    const set = typeset(story, measure, width);
    // Parts of a compound touch each other on a line; one broken across lines repeats its hyphen on the next.
    const text = set.paragraphs.map((lines) => lines.map((line) => line.words.reduce((out, word, index) => {
      if (index === 0) return word.text;
      const previous = line.words[index - 1];
      return out + (word.x - (previous.x + measure(previous.text)) < 0.5 ? "" : " ") + word.text;
    }, "")).reduce((out, line) => (out.endsWith("-") && line.startsWith("-") ? out + line.slice(1) : out ? `${out} ${line}` : line), "")).join(" ");
    expect(text.replace(/\u00a0/g, " ")).toBe(story.join(" "));
  });

  it("breaks a compound wider than the line after a hyphen and repeats the hyphen", () => {
    const narrow = 300;
    const set = typeset(["Byla to „vždy-připravená-na-všechno-a-pořád-usměvavá“ průvodkyně."], measure, narrow);
    const lines = set.paragraphs[0].map((line) => line.words.map((word) => word.text).join(" "));
    expect(lines.some((line) => /-$/.test(line))).toBe(true);
    expect(lines.some((line) => line.startsWith("-"))).toBe(true);
  });

  it("breaks a long compound that fits rather than leave a word alone on a line", () => {
    const paragraph = "Petr přikývne, Jana přikývne, všichni ostatní hosté přikývnou a paní „příliš-zaneprázdněná-než-aby-si-s-námi-zahrála-jednu-hru“ se otočí k oknu a dál mlčí.";
    const set = typeset([paragraph], figtreeMeasureFor({ weight: 600, size: 36 }), width);
    const lines = set.paragraphs[0];
    for (const line of lines.slice(0, -1)) expect(line.words.length).toBeGreaterThan(1);
    expect(lines.some((line) => line.words[0].text.startsWith("-"))).toBe(true);
  });

  it("sets a line too loose to justify flush left", () => {
    const set = typeset(["Ano ne"], measure, width);
    expect(set.paragraphs[0][0].justified).toBe(false);
    const loose = typeset(["Krátce. Nejneobhospodařovávatelnějšími nejneobhospodařovávatelnějšími"], measure, 700);
    for (const line of loose.paragraphs[0]) if (line.justified) expect(line.words.length).toBeGreaterThan(1);
  });

  it("reports a single word that cannot fit", () => {
    expect(typeset(["Nejneobhospodařovávatelnějšími"], measure, 200).tooWide).toEqual(["Nejneobhospodařovávatelnějšími"]);
  });
});

describe("wrapLines and balanceLines", () => {
  const measure = figtreeMeasureFor({ weight: 900, size: 120 });
  it("wraps a title into lines no wider than the measure", () => {
    const lines = wrapLines("VEČER U JEZERA A DLOUHÁ CESTA", measure, 900);
    expect(lines.length).toBeGreaterThan(1);
    for (const line of lines) expect(measure(line)).toBeLessThanOrEqual(900);
  });

  it("leaves no preposition or conjunction at the end of a title line", () => {
    const title = "CESTA DO HOR A ZASE ZPÁTKY DOMŮ";
    // A width at which a plain greedy wrap would end the first line in "DO".
    const width = measure("CESTA DO") + 1;
    for (const lines of [wrapLines(title, measure, width), balanceLines(title, measure, width)]) {
      expect(lines.join(" ").replace(/\u00a0/g, " ")).toBe(title);
      for (const line of lines.slice(0, -1)) expect(line).not.toMatch(/(?:^|[ \u00a0])(?:DO|A)$/u);
    }
    expect(tieWords("5 KM OD MĚSTA", measure, 2000)).toEqual(["5\u00a0KM", "OD\u00a0MĚSTA"]);
    // A pair wider than the line cannot stay together.
    expect(tieWords("PŘES STARÝ MOST", measure, measure("PŘES STARÝ") - 1)).toEqual(["PŘES", "STARÝ", "MOST"]);
  });

  it("balances the lines without adding one", () => {
    const greedy = wrapLines("VEČER U JEZERA A DLOUHÁ CESTA", measure, 900);
    const balanced = balanceLines("VEČER U JEZERA A DLOUHÁ CESTA", measure, 900);
    expect(balanced).toHaveLength(greedy.length);
    const spread = (lines: string[]) => Math.max(...lines.map(measure)) - Math.min(...lines.map(measure));
    expect(spread(balanced)).toBeLessThanOrEqual(spread(greedy));
  });
});
