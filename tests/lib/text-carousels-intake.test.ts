import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { bodyParagraphs, joinWrapped, normalizeStoryText, storyShape } from "@/lib/text-carousels/normalize";
import { cleanLines, plainSpaces } from "@/lib/text-carousels/tidy";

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
  ])("joins %s + %s", (before, next, keepHyphen, joined) => {
    expect(joinWrapped(before, next, { keepHyphen })).toBe(joined);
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
