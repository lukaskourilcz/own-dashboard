import { describe, expect, it } from "vitest";
import { bondAfter, isOneLetterWord } from "@/lib/text-carousels/czech";
import { boldLineHeading, classifyLine, isThread, leadingTitle, markdownInline, plainSpaces, threadPart, tidyParagraph } from "@/lib/text-carousels/tidy";

describe("Czech bonds between words", () => {
  it("ties one-letter prepositions and conjunctions to the next word", () => {
    for (const word of ["k", "s", "v", "z", "o", "u", "a", "i", "V", "A", "„V", "(s"]) expect(bondAfter(word, "lese")).toBe("tie");
    expect(isOneLetterWord("„A")).toBe(true);
    expect(bondAfter("a,", "pak")).toBe("free");
    expect(bondAfter("já", "jsem")).toBe("free");
  });

  it("keeps longer prepositions with their word as strongly as it can", () => {
    for (const word of ["do", "na", "od", "po", "ve", "ze", "ke", "za", "pro", "při", "nad", "pod", "bez", "před", "přes", "mezi", "kromě", "podle", "Na", "PŘED"]) {
      expect(bondAfter(word, "domu")).toBe("strong");
    }
    expect(bondAfter("mimo", "město")).toBe("weak");
    expect(bondAfter("vedle", "domu")).toBe("weak");
    // A preposition that closes a clause holds nothing.
    expect(bondAfter("pro,", "a")).toBe("free");
    expect(bondAfter("proti.", "Pak")).toBe("free");
  });

  it("tells the preposition se from the reflexive", () => {
    expect(bondAfter("se", "sestrou")).toBe("strong");
    expect(bondAfter("se", "mnou")).toBe("strong");
    expect(bondAfter("se", "všemi")).toBe("strong");
    expect(bondAfter("se", "vrátil")).toBe("free");
    expect(bondAfter("se", "podíval")).toBe("free");
  });

  it("keeps numbers with their units, signs and groups", () => {
    expect(bondAfter("5", "km")).toBe("tie");
    expect(bondAfter("20", "%")).toBe("tie");
    expect(bondAfter("100", "Kč,")).toBe("tie");
    expect(bondAfter("18", "hod.")).toBe("tie");
    expect(bondAfter("1,5", "l")).toBe("tie");
    expect(bondAfter("10", "000")).toBe("tie");
    expect(bondAfter("§", "5")).toBe("tie");
    expect(bondAfter("č.", "12")).toBe("tie");
    expect(bondAfter("20", "let")).toBe("strong");
    expect(bondAfter("500", "lidí")).toBe("strong");
    expect(bondAfter("2026,", "kdy")).toBe("free");
    expect(bondAfter("2026", "Praha")).toBe("free");
    expect(bondAfter("100", "Kč*")).toBe("tie");
    expect(bondAfter("+420", "800")).toBe("tie");
    expect(bondAfter("1", ":")).toBe("tie");
    expect(bondAfter(":", "50")).toBe("tie");
    expect(bondAfter("3", "×")).toBe("tie");
    expect(bondAfter("×", "200")).toBe("tie");
    expect(bondAfter("m", "n.")).toBe("tie");
    expect(bondAfter("h", "40", { previous: "2" })).toBe("strong");
  });

  it("lets a number go when the next word is not what it counts", () => {
    // od 8 do 16, v roce 2026 jsme, ve 20.15 a pak, do 11. na účet
    expect(bondAfter("8", "do")).toBe("free");
    expect(bondAfter("2026", "v")).toBe("free");
    expect(bondAfter("2026", "jsme")).toBe("free");
    expect(bondAfter("9:00", "do")).toBe("free");
    expect(bondAfter("20.15", "a")).toBe("free");
    expect(bondAfter("5", "se")).toBe("free");
    expect(bondAfter("11.", "na")).toBe("free");
    expect(bondAfter("2026", "lidí")).toBe("weak");
  });

  it("keeps a name with its number and a code whole", () => {
    expect(bondAfter("Karel", "IV.")).toBe("strong");
    expect(bondAfter("strana", "2")).toBe("strong");
    expect(bondAfter("roce", "1953")).toBe("strong");
    expect(bondAfter("Praha", "5", { previous: "do" })).toBe("strong");
    // A capitalised word that opens a sentence is not a name with a number.
    expect(bondAfter("Bylo", "5")).toBe("free");
    expect(bondAfter("ČSN", "01")).toBe("strong");
    expect(bondAfter("FF", "UK")).toBe("weak");
    expect(bondAfter("prosince", "2026")).toBe("weak");
  });

  it("keeps a date whole", () => {
    expect(bondAfter("13.", "12.")).toBe("tie");
    expect(bondAfter("12.", "2026")).toBe("tie");
    expect(bondAfter("13.", "prosince")).toBe("tie");
    expect(bondAfter("2.", "kapitola")).toBe("strong");
    // The year that ends a sentence does not hold the number that starts the next one.
    expect(bondAfter("2026.", "15")).toBe("free");
  });

  it("keeps titles, initials and abbreviations with what they introduce", () => {
    expect(bondAfter("Ing.", "Novák")).toBe("tie");
    expect(bondAfter("MUDr.", "Jana")).toBe("tie");
    expect(bondAfter("J.", "Novák")).toBe("tie");
    expect(bondAfter("J.", "K.")).toBe("tie");
    expect(bondAfter("tj.", "včera")).toBe("tie");
    expect(bondAfter("např.", "takhle")).toBe("tie");
    expect(bondAfter("tzv.", "zázrak")).toBe("tie");
    expect(bondAfter("s.", "r.")).toBe("tie");
    expect(bondAfter("r.", "o.")).toBe("tie");
    expect(bondAfter("a.", "s.,")).toBe("tie");
    expect(bondAfter("Novák,", "Ph.D.")).toBe("strong");
  });

  it("keeps a free-standing dash and ellipsis with the word before them", () => {
    expect(bondAfter("slovo", "–")).toBe("tie");
    expect(bondAfter("slovo", "—")).toBe("tie");
    expect(bondAfter("slovo", "…")).toBe("tie");
    // A dash inside a sentence stays up; a dash that opens speech goes with what is said.
    expect(bondAfter("–", "pak", { previous: "slovo" })).toBe("free");
    expect(bondAfter("–", "Ahoj", { previous: "řekl." })).toBe("tie");
    expect(bondAfter("–", "Ahoj")).toBe("tie");
  });
});

describe("tidying pasted text", () => {
  it("writes Czech quotation marks", () => {
    expect(tidyParagraph('Řekl: "Pojď domů." A šel.')).toBe("Řekl: „Pojď domů.“ A šel.");
    expect(tidyParagraph("Řekl: “Pojď domů.” A šel.")).toBe("Řekl: „Pojď domů.“ A šel.");
    expect(tidyParagraph("Řekl: „Pojď domů.“ A šel.")).toBe("Řekl: „Pojď domů.“ A šel.");
    expect(tidyParagraph('("Ano," řekla.)')).toBe("(„Ano,“ řekla.)");
  });

  it("writes an ellipsis and an en dash between spaces", () => {
    expect(tidyParagraph("Čekal... a nic. . . .")).toBe("Čekal… a nic…");
    expect(tidyParagraph("Praha - město věží -- a mostů")).toBe("Praha – město věží – a mostů");
    expect(tidyParagraph("Praha — město")).toBe("Praha – město");
    // A hyphen inside a compound stays.
    expect(tidyParagraph("česko-slovenský, Frýdek-Místek")).toBe("česko-slovenský, Frýdek-Místek");
  });

  it("fixes the spaces around punctuation", () => {
    expect(tidyParagraph("Přišel , viděl ; odešel . Opravdu ?")).toBe("Přišel, viděl; odešel. Opravdu?");
    expect(tidyParagraph("Přišel,viděl.Odešel")).toBe("Přišel, viděl. Odešel");
    expect(tidyParagraph("Dvojité  mezery   mizí.")).toBe("Dvojité mezery mizí.");
    // Decimal numbers, times and addresses stay as they are.
    expect(tidyParagraph("1,5 litru v 18.30 na www.Seznam.cz a jan@Example.com")).toBe("1,5 litru v 18.30 na www.Seznam.cz a jan@Example.com");
  });

  it("spaces dates and writes the multiplication sign", () => {
    expect(tidyParagraph("Dne 13.12.2026 to bylo 3x lepší, rozlišení 1920x1080.")).toBe("Dne 13. 12. 2026 to bylo 3× lepší, rozlišení 1920×1080.");
    expect(tidyParagraph("verze 1.2.3 a 0x10")).toBe("verze 1.2.3 a 0x10");
  });

  it("drops characters that take no room", () => {
    expect(plainSpaces("a\u200bb\u00a0c\u2009d\ufeff")).toBe("ab c d");
    expect(tidyParagraph("slo\u00advo\u200b a\u00a0druhé")).toBe("slovo a druhé");
    // The joiner inside an emoji stays.
    expect(plainSpaces("👨\u200d👩\u200d👧")).toBe("👨\u200d👩\u200d👧");
  });

  it("keeps the editor's own marks", () => {
    expect(tidyParagraph("**Tučně** a *kurzíva*, __podtržení__ a ==zvýraznění==.")).toBe("**Tučně** a *kurzíva*, __podtržení__ a ==zvýraznění==.");
  });

  it("turns Markdown the slides cannot show into text", () => {
    expect(markdownInline("Viz [návod](https://example.com/a) a `kód`.")).toBe("Viz návod a kód.");
    expect(markdownInline("Obrázek ![alt](https://example.com/a.png) zmizí.")).toBe("Obrázek  zmizí.");
    expect(markdownInline("To je _důležité_ slovo, snake_case zůstává.")).toBe("To je *důležité* slovo, snake_case zůstává.");
    expect(markdownInline("__podtržení__ zůstává")).toBe("__podtržení__ zůstává");
  });
});

describe("reading pasted lines", () => {
  it("recognises rules, slide labels, headings and list items", () => {
    for (const rule of ["---", "-----", "***", "___", "* * *", "- - -", "==="]) expect(classifyLine(rule)).toEqual({ kind: "break", text: "" });
    expect(classifyLine("Slide 3: Proč to funguje")).toEqual({ kind: "break", text: "Proč to funguje" });
    expect(classifyLine("SLIDE 2")).toEqual({ kind: "break", text: "" });
    expect(classifyLine("Snímek č. 4 –")).toEqual({ kind: "break", text: "" });
    expect(classifyLine("## Druhá část")).toEqual({ kind: "heading", text: "Druhá část" });
    expect(classifyLine("# **Tučný nadpis**")).toEqual({ kind: "heading", text: "Tučný nadpis" });
    // Every bullet is written the same way and every list number with a full stop.
    expect(classifyLine("- první bod")).toEqual({ kind: "item", text: "• první bod" });
    expect(classifyLine("* druhý bod")).toEqual({ kind: "item", text: "• druhý bod" });
    expect(classifyLine("• druhý bod")).toEqual({ kind: "item", text: "• druhý bod" });
    expect(classifyLine("- [x] hotovo")).toEqual({ kind: "item", text: "• hotovo" });
    expect(classifyLine("2) třetí bod")).toEqual({ kind: "item", text: "2. třetí bod" });
    expect(classifyLine("2. třetí bod")).toEqual({ kind: "item", text: "2. třetí bod" });
    expect(classifyLine("> citovaný řádek")).toEqual({ kind: "text", text: "citovaný řádek" });
    expect(classifyLine("> > - bod v citaci")).toEqual({ kind: "item", text: "• bod v citaci" });
    expect(classifyLine("```ts")).toEqual({ kind: "skip" });
    expect(classifyLine("Obyčejná věta.")).toEqual({ kind: "text", text: "Obyčejná věta." });
    // A slide of the story that only starts with the word is text.
    expect(classifyLine("Slide show začala v osm.")).toEqual({ kind: "text", text: "Slide show začala v osm." });
  });

  it("reads the rules a writer draws between parts", () => {
    for (const rule of ["• • •", "· · ·", "•••", "—", "———", "3/7", "1 / 5"]) expect(classifyLine(rule), rule).toEqual({ kind: "break", text: "" });
    // Three dots are a pause, a fraction over one is no page counter, and a dash with text opens speech.
    for (const text of ["...", "…", "24/7", "–", "-", "•"]) expect(classifyLine(text), text).toEqual({ kind: "text", text });
  });

  it("keeps a sentence that only starts like a slide label, a list number or a bullet", () => {
    const sentences = [
      "Snímek 5 byl rozmazaný a šestý taky.",
      "Slide 10 ukazuje graf prodejů.",
      "13. 12. 2026 jsme odjeli na hory.",
      "5. května jsme se vrátili.",
      "1. 1. začíná nový rok.",
      "– Ahoj, řekl Petr.",
      "— Ahoj, řekl Petr.",
      "- 5 °C bylo ráno na horách.",
      "- 12,5° ukazoval teploměr.",
    ];
    for (const sentence of sentences) expect(classifyLine(sentence), sentence).toEqual({ kind: "text", text: sentence });
    // A list number before a word that only starts like a month, and a weight after a hyphen, are list items.
    expect(classifyLine("5. květnatá louka")).toEqual({ kind: "item", text: "5. květnatá louka" });
    expect(classifyLine("- 500 g hladké mouky")).toEqual({ kind: "item", text: "• 500 g hladké mouky" });
    expect(classifyLine("Snímek 5: Rozmazaný")).toEqual({ kind: "break", text: "Rozmazaný" });
  });

  it("turns the rows of a table into lines and drops the rule under its head", () => {
    expect(classifyLine("| Surovina | Množství |")).toEqual({ kind: "item", text: "Surovina – Množství" });
    expect(classifyLine("| mouka | 500 g | hladká |")).toEqual({ kind: "item", text: "mouka – 500 g – hladká" });
    for (const rule of ["| --- | --- |", "|:--|--:|", "|---|"]) expect(classifyLine(rule), rule).toEqual({ kind: "skip" });
  });

  it("reads a bold line as a heading and thread numbers as parts", () => {
    expect(boldLineHeading("**Proč na tom záleží**")).toBe("Proč na tom záleží");
    expect(boldLineHeading("**Tučné** slovo ve větě.")).toBeNull();
    expect(threadPart("1/ První část")).toEqual({ part: 1, text: "První část" });
    expect(threadPart("2/8 Druhá část")).toEqual({ part: 2, text: "Druhá část" });
    expect(isThread(["1/ a", "text", "2/ b", "3/8 c"])).toBe(true);
    expect(isThread(["1/2 kg mouky", "text"])).toBe(false);
    expect(isThread(["2/ b", "3/ c"])).toBe(false);
  });

  it("finds a title on the first line", () => {
    const body = "První věta příběhu, která je dost dlouhá. Druhá věta příběhu, která je také dost dlouhá a něco říká.";
    expect(leadingTitle(`Noční vlak\n\n${body}`)).toEqual({ title: "Noční vlak", rest: body });
    expect(leadingTitle(`# Noční vlak\n${body}`)).toEqual({ title: "Noční vlak", rest: body });
    expect(leadingTitle(`**Noční vlak**\n\n${body}`)).toEqual({ title: "Noční vlak", rest: body });
    // A first sentence, a first line without a blank line after it, and a short text have no title.
    expect(leadingTitle(`Vlak zastavil.\n\n${body}`)).toBeNull();
    expect(leadingTitle(`Noční vlak\n${body}`)).toBeNull();
    expect(leadingTitle("Noční vlak\n\nKrátce.")).toBeNull();
    expect(leadingTitle(`- první bod\n\n${body}`)).toBeNull();
  });
});
