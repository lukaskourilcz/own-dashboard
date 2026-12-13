import { describe, expect, it } from "vitest";
import { bondAfter, isOneLetterWord } from "@/lib/text-carousels/czech";
import { boldLineHeading, classifyLine, isThread, leadingTitle, markdownInline, plainSpaces, threadPart, tidyParagraph, underlinedHeading } from "@/lib/text-carousels/tidy";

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
  it("keeps a range, a sum and a price per unit with their unit", () => {
    for (const range of ["5–10", "5-10", "12,5–15", "±5"]) expect(bondAfter(range, "km"), range).toBe("tie");
    expect(bondAfter("20–30", "%")).toBe("tie");
    expect(bondAfter("100–150", "Kč")).toBe("tie");
    expect(bondAfter("100,-", "Kč")).toBe("tie");
    expect(bondAfter("100,–", "Kč")).toBe("tie");
    expect(bondAfter("2", "mil.")).toBe("tie");
    expect(bondAfter("mil.", "Kč", { previous: "2" })).toBe("tie");
    expect(bondAfter("tis.", "km,")).toBe("tie");
    // The unit may end the sentence, close a quotation or say what the sum is for.
    expect(bondAfter("mil.", "Kč.", { previous: "2" })).toBe("tie");
    expect(bondAfter("mil.", "Kč.“", { previous: "4" })).toBe("tie");
    expect(bondAfter("tis.", "EUR.", { previous: "3" })).toBe("tie");
    expect(bondAfter("mil.", "Kč/rok", { previous: "1,2" })).toBe("tie");
    expect(bondAfter("299", "Kč/měsíc")).toBe("tie");
    expect(bondAfter("7", "l/100")).toBe("tie");
    // A range written with groups of thousands: 1 500–2 000 Kč, 8–10 000 lidí, 250 000–300 000 Kč.
    expect(bondAfter("1", "500–2")).toBe("tie");
    expect(bondAfter("500–2", "000", { previous: "1" })).toBe("tie");
    expect(bondAfter("500-2", "000", { previous: "1" })).toBe("tie");
    expect(bondAfter("8–10", "000")).toBe("tie");
    expect(bondAfter("000–300", "000", { previous: "250" })).toBe("tie");
    expect(bondAfter("1,5–2", "000")).toBe("tie");
    // A range counts like one number: it holds what it counts, and holds it less when it ends in a year.
    expect(bondAfter("2–3", "hodiny")).toBe("strong");
    expect(bondAfter("1990–2000", "tudy")).toBe("weak");
    expect(bondAfter("1990–2000", "lidí")).toBe("weak");
    // After mil. a one-letter sign is more often the next word: 2 mil. A pak, 2 mil. s tím.
    expect(bondAfter("mil.", "A")).toBe("free");
    expect(bondAfter("mil.", "s")).toBe("free");
    expect(bondAfter("mil.", "A.")).toBe("free");
    expect(bondAfter("mil.", "lidí.")).toBe("free");
    // A name with a number and a range that ends a sentence hold nothing.
    expect(bondAfter("COVID-19", "byl")).toBe("free");
    expect(bondAfter("5–10.", "Pak")).toBe("free");
  });
  it("knows a unit in text typed in capitals", () => {
    for (const unit of ["KM", "KČ", "KW", "HZ", "MW", "KWH"]) expect(bondAfter("100", unit), unit).toBe("tie");
    expect(bondAfter("100", "KČ,")).toBe("tie");
    // A word in capitals that is no unit is not held: in capitals nothing tells what a number counts.
    expect(bondAfter("5", "LIDÍ")).toBe("free");
    expect(bondAfter("100", "KRÁT")).toBe("free");
  });
  it("reads s after a number as the preposition unless the number or the punctuation says seconds", () => {
    // v roce 2019 s kamarády, ve 20:15 s čelovkami, přišlo jich 5 s dětmi
    for (const number of ["2019", "20:15", "5", "6"]) expect(bondAfter(number, "s"), number).toBe("free");
    // A decimal number is a measured time, and "s." or "s," closes a clause, which a preposition never does.
    expect(bondAfter("9,58", "s")).toBe("tie");
    expect(bondAfter("12", "s.")).toBe("tie");
    expect(bondAfter("12", "s,")).toBe("tie");
    expect(bondAfter("12", "ms")).toBe("tie");
  });
  it("does not take a capital A, V or I that names a thing for a conjunction or a preposition", () => {
    // plán A selhal, tým A i tým B, díl V vyjde, kapitola I začíná
    expect(bondAfter("A", "selhal", { previous: "plán" })).toBe("free");
    expect(bondAfter("A", "i", { previous: "tým" })).toBe("free");
    expect(bondAfter("V", "vyjde", { previous: "díl" })).toBe("free");
    expect(bondAfter("I", "začíná", { previous: "kapitola" })).toBe("free");
    // A capital that opens a sentence, speech or a name is still the small word.
    expect(bondAfter("A", "pak")).toBe("tie");
    expect(bondAfter("A", "pak", { previous: "konec." })).toBe("tie");
    expect(bondAfter("A", "pak", { previous: "řekl:" })).toBe("tie");
    expect(bondAfter("„A", "co", { previous: "řekl" })).toBe("tie");
    expect(bondAfter("V", "Praze", { previous: "film" })).toBe("tie");
    expect(bondAfter("U", "Fleků", { previous: "hospody" })).toBe("tie");
    // In text typed in capitals nothing tells the letter from the word.
    expect(bondAfter("A", "PAK", { previous: "JSME" })).toBe("tie");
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
    // A quotation typed right after a colon opens there. A mark after a colon closes when a space follows it.
    expect(tidyParagraph('Otočil se a řekl:"Tak pojď." A šli.')).toBe("Otočil se a řekl:„Tak pojď.“ A šli.");
    expect(tidyParagraph('Řekl:"Ahoj" a "Čau".')).toBe("Řekl:„Ahoj“ a „Čau“.");
    expect(tidyParagraph('"Pozor:" stálo na ceduli a pod tím "Zákaz:" a nic víc.')).toBe("„Pozor:“ stálo na ceduli a pod tím „Zákaz:“ a nic víc.");
    // So it does before a full stop, a comma or a bracket: it opens after a colon only before a letter or a digit.
    expect(tidyParagraph('Na ceduli stálo "Pozor:". A nic víc.')).toBe("Na ceduli stálo „Pozor:“. A nic víc.");
    expect(tidyParagraph('Klikni na "Uložit jako:", pak na "OK".')).toBe("Klikni na „Uložit jako:“, pak na „OK“.");
    expect(tidyParagraph('(Na ceduli stálo "Pozor:")')).toBe("(Na ceduli stálo „Pozor:“)");
    expect(tidyParagraph('Napsal:"5 minut" a odešel.')).toBe("Napsal:„5 minut“ a odešel.");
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
    // Dimensions take the sign between spaces, "three times" takes it attached.
    expect(tidyParagraph("Dne 13.12.2026 to bylo 3x lepší, rozlišení 1920x1080.")).toBe("Dne 13. 12. 2026 to bylo 3× lepší, rozlišení 1920 × 1080.");
    expect(tidyParagraph("Pokoj 3x4 m, fotka 10×15 a už 1920 × 1080.")).toBe("Pokoj 3 × 4 m, fotka 10 × 15 a už 1920 × 1080.");
    expect(tidyParagraph("verze 1.2.3 a 0x10")).toBe("verze 1.2.3 a 0x10");
    expect(tidyParagraph("Formát 10x15 cm, (10x15) a 50x70, krychle 3x3x3 a 0x1F.")).toBe("Formát 10 × 15 cm, (10 × 15) a 50 × 70, krychle 3 × 3 × 3 a 0x1F.");
    // A file name and an address keep their "x".
    const names = "Fotka foto_1920x1080.jpg je na example.com/1920x1080.jpg, mapa-10x15.png a plakat.50x70.pdf.";
    expect(tidyParagraph(names)).toBe(names);
    // Two formats joined by a slash and a dimension inside underlining or bold are no file names.
    expect(tidyParagraph("Fotky 10x15/13x18 cm a __1920x1080__.")).toBe("Fotky 10 × 15/13 × 18 cm a __1920 × 1080__.");
    expect(tidyParagraph("Rozlišení **1920x1080**, ==800x600== a 1920x1080/60 Hz.")).toBe("Rozlišení **1920 × 1080**, ==800 × 600== a 1920 × 1080/60 Hz.");
    // A slash next to a letter, a backslash and an underscore inside the word still mark a name or an address.
    const paths = "Složka obrazky/10x15, adresa example.com/1920x1080, disk C:\\foto\\10x15, (foto_10x15.jpg) a „mapa_10x15.png“.";
    expect(tidyParagraph(paths)).toBe(paths);
    // "Times" also before a closing quotation mark and a colon, and on both ends of a range.
    expect(tidyParagraph("Cvičím 2x-3x týdně.")).toBe("Cvičím 2×-3× týdně.");
    expect(tidyParagraph("„Byl jsem tam 3x“ řekl.")).toBe("„Byl jsem tam 3×“ řekl.");
    expect(tidyParagraph("Řekl \u201a3x\u2018 a dost.")).toBe("Řekl \u201a3×\u2018 a dost.");
    expect(tidyParagraph("Bylo to 3x: ráno, v poledne a večer.")).toBe("Bylo to 3×: ráno, v poledne a večer.");
    expect(tidyParagraph("Od 1.2.2007 do 5.11.2008.")).toBe("Od 1. 2. 2007 do 5. 11. 2008.");
    // A date with leading zeros is the form of official letters. It never gets spaces: "01. 02. 2007" is wrong.
    expect(tidyParagraph("Splatnost 01.02.2007 a 09.11.2026.")).toBe("Splatnost 01.02.2007 a 09.11.2026.");
  });

  it("puts a comma and a colon back to the word before them", () => {
    expect(tidyParagraph("Šli jsme ven ,ale pršelo .")).toBe("Šli jsme ven, ale pršelo.");
    expect(tidyParagraph("A našli jsme jich hodně ,opravdu hodně !")).toBe("A našli jsme jich hodně, opravdu hodně!");
    expect(tidyParagraph("Vzali jsme si : mapu a kompas.")).toBe("Vzali jsme si: mapu a kompas.");
    // A ratio, a time, a score and a smiley keep their colon where it is.
    expect(tidyParagraph("Poměr 5 : 3, čas 18:30, výsledek 2:0 a úsměv :) nebo :-)")).toBe("Poměr 5 : 3, čas 18:30, výsledek 2:0 a úsměv :) nebo :-)");
  });

  it("writes every kind of typed quotation mark the Czech way", () => {
    expect(tidyParagraph("Řekl ,,ahoj'' a šel.")).toBe("Řekl „ahoj“ a šel.");
    expect(tidyParagraph("Řekl ,,ahoj“ a šel.")).toBe("Řekl „ahoj“ a šel.");
    expect(tidyParagraph("„Ahoj,” řekl Petr.")).toBe("„Ahoj,“ řekl Petr.");
    // A straight mark after a digit is inches or seconds, unless it closes a quotation.
    expect(tidyParagraph('Úhlopříčka 5" a 30" monitor.')).toBe('Úhlopříčka 5" a 30" monitor.');
    expect(tidyParagraph('Řekl: "Měří 180" a odešel.')).toBe("Řekl: „Měří 180“ a odešel.");
    expect(tidyParagraph("Mezery uvnitř: „ ahoj “ a ( v závorce ) i [ tady ].")).toBe("Mezery uvnitř: „ahoj“ a (v závorce) i [tady].");
    // A smiley keeps its mouth away from the next word.
    expect(tidyParagraph("To je škoda :-( ale nevadí :( vůbec.")).toBe("To je škoda :-( ale nevadí :( vůbec.");
  });

  it("gives a quotation inside a quotation the single marks", () => {
    expect(tidyParagraph('"To je "krásné" místo."')).toBe("„To je \u201akrásné\u2018 místo.“");
    expect(tidyParagraph("„To je „krásné“ místo.“")).toBe("„To je \u201akrásné\u2018 místo.“");
    expect(tidyParagraph("\"Řekl mi 'pojď sem' a šel,\" dodala.")).toBe("„Řekl mi \u201apojď sem\u2018 a šel,“ dodala.");
    expect(tidyParagraph("„To je \u201akrásné\u2018 místo.“")).toBe("„To je \u201akrásné\u2018 místo.“");
    // Without a closing mark nothing says which pair is the inner one. An apostrophe is no quotation mark.
    expect(tidyParagraph("„Ahoj, řekl. „Jak se máš?“")).toBe("„Ahoj, řekl. „Jak se máš?“");
    expect(tidyParagraph("\"To je rock'n'roll,\" řekl.")).toBe("„To je rock’n’roll,“ řekl.");
    // Single marks outside a quotation stay as typed.
    expect(tidyParagraph("Dodala: 'no teda'.")).toBe("Dodala: 'no teda'.");
  });

  it("writes hyphens, dashes and the minus sign", () => {
    expect(tidyParagraph("česko\u2010německý a není\u2011li")).toBe("česko-německý a není-li");
    expect(tidyParagraph("slovo—slovo a Praha–Brno")).toBe("slovo – slovo a Praha–Brno");
    expect(tidyParagraph("Ráno bylo -5 °C, v poledne -2,5° a večer (-10 °C).")).toBe("Ráno bylo \u22125 °C, v poledne \u22122,5° a večer (\u221210 °C).");
    // A hyphen before a number that is no temperature stays, and so does a plus.
    expect(tidyParagraph("Sleva -5 Kč, tel. 123-456 a +5 °C.")).toBe("Sleva -5 Kč, tel. 123-456 a +5 °C.");
    expect(tidyParagraph("a — - b")).toBe("a – – b");
  });

  it("hangs an ellipsis on the word before it", () => {
    expect(tidyParagraph("A mezera před … výpustkou a na konci …")).toBe("A mezera před… výpustkou a na konci…");
    expect(tidyParagraph("Kdybych mohl…bych to udělal.")).toBe("Kdybych mohl… bych to udělal.");
    // After a comma, in brackets and at the start of a sentence it stands as it was.
    expect(tidyParagraph("Jedna, dva, …, deset (…) a …pak odešel.")).toBe("Jedna, dva, …, deset (…) a …pak odešel.");
  });

  it("spaces a fixed list of abbreviations and units and nothing else", () => {
    expect(tidyParagraph("Firma Horal s.r.o. a Pekárna a.s., dále v.o.s., k.s., roku 300 př.n.l. a 50 n.l., t.č. mimo, m.j. taky.")).toBe(
      "Firma Horal s. r. o. a Pekárna a. s., dále v. o. s., k. s., roku 300 př. n. l. a 50 n. l., t. č. mimo, m. j. taky.",
    );
    expect(tidyParagraph("HORAL S.R.O.")).toBe("HORAL S. R. O.");
    expect(tidyParagraph("Trasa 5km, batoh 12kg, 30cm sněhu, 5mm, 250ml a 100Kč.")).toBe("Trasa 5 km, batoh 12 kg, 30 cm sněhu, 5 mm, 250 ml a 100 Kč.");
    // Titles, addresses, versions, times and decimals keep their full stops. So do units that are not on the list.
    const kept = "Jan Novák, Ph.D., web www.a.s.example.com, jan@a.s.example.com, verze 2.5.3, v 18.30, 1,5 l, 3,14 a 5m, 2h, 100,-Kč, 4K.";
    expect(tidyParagraph(kept)).toBe(kept);
    // The space before a per cent sign is the writer's: "50%" is an adjective, "50 %" a share.
    expect(tidyParagraph("Sleva 50% a 50 % lidí.")).toBe("Sleva 50% a 50 % lidí.");
  });

  it("changes nothing when it runs a second time", () => {
    const dirty = [
      "Šli jsme ven ,ale pršelo . Tak jsme se vrátili ! A co teď ?  Nic  .",
      'Babička řekla: "To je ale úroda..." a dodala: \'no teda\'.',
      "Rok 1990–2000, cesta Praha–Brno, slovo česko-německý, bude-li čas, pomlčka — dlouhá a dvojitá -- taky, a 5 - 3 = 2.",
      "Tři tečky… i tři tečky... a ještě čtyři .... a mezera před … výpustkou.",
      "Apostrof v rock'n'roll a don't, palce 5\" a stopy 6', uvozovky ,,dole'' a »francouzské«.",
      "Datum 13.12.2026, čas 18.30, cena 100,-Kč a 20% sleva, 5km, tel.: +420 123 456 789.",
      '"To je "krásné" místo," řekl ( tiše ) a dodal : „ ano “ s.r.o. -5 °C 1920x1080 mohl…bych',
    ];
    for (const text of dirty) {
      const once = tidyParagraph(text);
      expect(once, text).not.toBe(text);
      expect(tidyParagraph(once), text).toBe(once);
    }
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
    // An address may hold a pair of brackets.
    expect(markdownInline("Viz [heslo](https://example.com/wiki/Chata_(stavba)) a ![alt](https://example.com/a_(b).png).")).toBe("Viz heslo a .");
    expect(markdownInline("To je _důležité_ slovo, snake_case zůstává.")).toBe("To je *důležité* slovo, snake_case zůstává.");
    expect(markdownInline("__podtržení__ zůstává")).toBe("__podtržení__ zůstává");
    // An underscore between two signs is the mouth of an emoticon, also when a second one follows.
    expect(markdownInline("Nic -_- a zase nic -_- no, ale _tohle_ ano.")).toBe("Nic -_- a zase nic -_- no, ale *tohle* ano.");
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
    // Closing hashes go; a hash on the last word stays.
    expect(classifyLine("## Druhá část ##")).toEqual({ kind: "heading", text: "Druhá část" });
    expect(classifyLine("# Kurz C#")).toEqual({ kind: "heading", text: "Kurz C#" });
    expect(classifyLine("#hashtag na začátku")).toEqual({ kind: "text", text: "#hashtag na začátku" });
    // Every bullet is written the same way and every list number with a full stop.
    expect(classifyLine("- první bod")).toEqual({ kind: "item", text: "• první bod" });
    expect(classifyLine("* druhý bod")).toEqual({ kind: "item", text: "• druhý bod" });
    expect(classifyLine("• druhý bod")).toEqual({ kind: "item", text: "• druhý bod" });
    expect(classifyLine("- [x] hotovo")).toEqual({ kind: "item", text: "• hotovo" });
    expect(classifyLine("2) třetí bod")).toEqual({ kind: "item", text: "2. třetí bod" });
    expect(classifyLine("2. třetí bod")).toEqual({ kind: "item", text: "2. třetí bod" });
    expect(classifyLine("> citovaný řádek")).toEqual({ kind: "text", text: "citovaný řádek" });
    expect(classifyLine("> > - bod v citaci")).toEqual({ kind: "item", text: "• bod v citaci" });
    expect(classifyLine(">90 % účastníků")).toEqual({ kind: "text", text: ">90 % účastníků" });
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
      "Slide 12-15 ukazuje grafy prodejů.",
      "Snímek 5. byl nejlepší ze všech.",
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
    // A dash with a space after it and a full stop before a capital or at the end still close a label.
    expect(classifyLine("Slide 3 - úvod do tématu")).toEqual({ kind: "break", text: "úvod do tématu" });
    expect(classifyLine("Slide 3 – 5 tipů na výlet")).toEqual({ kind: "break", text: "5 tipů na výlet" });
    expect(classifyLine("Snímek 5. Úvod")).toEqual({ kind: "break", text: "Úvod" });
    // So does a full stop before a title in lower case: it has no mark at its end, as a sentence has.
    expect(classifyLine("Slide 1. úvod do tématu")).toEqual({ kind: "break", text: "úvod do tématu" });
    expect(classifyLine("Snímek 5. byl rozmazaný!")).toEqual({ kind: "text", text: "Snímek 5. byl rozmazaný!" });
    expect(classifyLine("Slide 4) Závěr")).toEqual({ kind: "break", text: "Závěr" });
    expect(classifyLine("Slide 7.")).toEqual({ kind: "break", text: "" });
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

  it("reads a row of = or of hyphens under a short line as its underline", () => {
    expect(underlinedHeading("Co bylo potom", "=============")).toBe(true);
    expect(underlinedHeading("Co bylo potom", "-------------")).toBe(true);
    // Three hyphens are the slide break, and a row shorter than its line is a rule.
    expect(underlinedHeading("Ano", "---")).toBe(false);
    expect(underlinedHeading("Co bylo potom", "=====")).toBe(false);
    // A sentence, a question, a list item, a heading and a blank line have no underline.
    for (const line of ["Pátá část.", "Kam teď?", "- první bod", "# Nadpis", ""]) expect(underlinedHeading(line, "=".repeat(20)), line).toBe(false);
  });

  it("finds a title on the first line", () => {
    const body = "První věta příběhu, která je dost dlouhá. Druhá věta příběhu, která je také dost dlouhá a něco říká.";
    expect(leadingTitle(`Noční vlak\n\n${body}`)).toEqual({ title: "Noční vlak", rest: body });
    expect(leadingTitle(`# Noční vlak\n${body}`)).toEqual({ title: "Noční vlak", rest: body });
    expect(leadingTitle(`**Noční vlak**\n\n${body}`)).toEqual({ title: "Noční vlak", rest: body });
    // A first sentence, a list item and a short text have no title.
    expect(leadingTitle(`Vlak zastavil.\n\n${body}`)).toBeNull();
    expect(leadingTitle("Noční vlak\n\nKrátce.")).toBeNull();
    expect(leadingTitle(`- první bod\n\n${body}`)).toBeNull();
    // Capitals, a question, a line break of Windows and a byte order mark are fine.
    expect(leadingTitle(`NOČNÍ VLAK\n\n${body}`)).toEqual({ title: "NOČNÍ VLAK", rest: body });
    expect(leadingTitle(`Kam jede noční vlak?\n\n${body}`)).toEqual({ title: "Kam jede noční vlak?", rest: body });
    expect(leadingTitle(`\ufeffNoční vlak\r\n\r\n${body}`)).toEqual({ title: "Noční vlak", rest: body });
  });

  it("finds a title that has no blank line after it", () => {
    const body = "První věta příběhu, která je dost dlouhá. Druhá věta příběhu, která je také dost dlouhá a něco říká.";
    expect(leadingTitle(`Noční vlak\n${body}`)).toEqual({ title: "Noční vlak", rest: body });
    // On top of a wrapped page the title is the short line above the first full one.
    const page = "Noc na horské chatě\nPřijeli jsme pozdě večer a v oknech se už nesvítilo. Klíč ležel pod\nrohožkou, jak bylo domluveno, a v kamnech byla připravená tříska.";
    expect(leadingTitle(page)).toEqual({ title: "Noc na horské chatě", rest: page.slice(page.indexOf("\n") + 1) });
    // The next line has to be twice as long, and the first one short and no question or call.
    expect(leadingTitle("Nad řekou se zvedá pára\na v rákosí spí vítr\nlabutě plují k jezu\nkde se voda láme a pěna stoupá vzhůru k nebi nad jezem")).toBeNull();
    expect(leadingTitle(`Tohle je první řádek, který je na titulek moc dlouhý\n${body} ${body}`)).toBeNull();
    expect(leadingTitle(`Kam jede noční vlak?\n${body}`)).toBeNull();
    expect(leadingTitle(`Petr: Ahoj\nJana: Ahoj, kdy zítra vyrážíme na ten výlet k přehradě, o kterém jsme mluvili minulý týden?`)).toBeNull();
  });

  it("takes a line of spacer characters for a blank line", () => {
    const body = "První věta příběhu, která je dost dlouhá. Druhá věta příběhu, která je také dost dlouhá a něco říká.";
    expect(leadingTitle(`Noční vlak\n\u2800\n${body}`)).toEqual({ title: "Noční vlak", rest: body });
    expect(leadingTitle(`Noční vlak\n\u200b\u3164\n${body}`)).toEqual({ title: "Noční vlak", rest: body });
  });

  it("returns a second short line as the subtitle", () => {
    const body = "První věta příběhu, která je dost dlouhá. Druhá věta příběhu, která je také dost dlouhá a něco říká.";
    expect(leadingTitle(`Noční vlak\nPříběh jedné cesty\n\n${body}`)).toEqual({ title: "Noční vlak", subtitle: "Příběh jedné cesty", rest: body });
    expect(leadingTitle(`# Noční vlak\n## Příběh jedné cesty\n\n${body}`)).toEqual({ title: "Noční vlak", subtitle: "Příběh jedné cesty", rest: body });
    // Two lines of a poem or of a chat are no title and subtitle.
    expect(leadingTitle("Nad řekou se zvedá pára\na v rákosí spí vítr\n\nlabutě plují k jezu\nkde se voda láme\n\nNa břehu stojí vrba s větvemi až k hladině")).toBeNull();
    expect(leadingTitle(`Petr: Ahoj\nJana: Čau\n\n${body}`)).toBeNull();
  });

  it("gives the cover plain text in Czech typography", () => {
    const body = "První věta příběhu, která je dost dlouhá. Druhá věta příběhu, která je také dost dlouhá a něco říká.";
    // Marks that would format the title go, a star that is text stays.
    expect(leadingTitle(`# Noční *vlak* do **hor**\n\n${body}`)?.title).toBe("Noční vlak do hor");
    expect(leadingTitle(`Proč 5 * 3 není 3x víc\n\n${body}`)?.title).toBe("Proč 5 * 3 není 3× víc");
    expect(leadingTitle(`# Vlak "Jizera" - noční spoj\n\n${body}`)?.title).toBe("Vlak „Jizera“ – noční spoj");
    expect(leadingTitle(`Noční vlak\n_Příběh jedné cesty_\n\n${body}`)).toEqual({ title: "Noční vlak", subtitle: "Příběh jedné cesty", rest: body });
    // A title drops the full stop of a sentence and keeps the one that belongs to an abbreviation.
    for (const [heading, title] of [
      ["# Co je s. r. o.", "Co je s. r. o."],
      ["# Co je s.r.o.", "Co je s. r. o."],
      ["# Firma a. s.", "Firma a. s."],
      ["# Hory, lesy atd.", "Hory, lesy atd."],
      ["# Konec.", "Konec"],
      ["# Pozor!", "Pozor"],
      ["# Plán B.", "Plán B"],
      ["# Rok 1989.", "Rok 1989"],
    ]) {
      expect(leadingTitle(`${heading}\n\n${body}`)?.title, heading).toBe(title);
    }
    // A line without a letter or a digit names nothing, heading or not.
    for (const marks of ["# !!!", "?", "?!", "→ → →", "(…)"]) expect(leadingTitle(`${marks}\n\n${body}`), marks).toBeNull();
    expect(leadingTitle(`2024\n\n${body}`)?.title).toBe("2024");
  });

  it("leaves speech and a run of opening lines in the story", () => {
    const body = "Stál jsem na nástupišti a čekal na vlak, který měl zpoždění. Lidé kolem mě se dívali na hodiny a nikdo nic neříkal.";
    // The first of several one-line paragraphs is an opening line, not a title.
    expect(leadingTitle(`Nikdy jsem nevěřil na náhody\n\nAž do toho dne\n\n${body}\n\nA pak přišla ona`)).toBeNull();
    for (const speech of ["„Jdeš už?“", '"Jdeš už?"', "– Jdeš už", "— Jdeš už", "- Jdeš už", "'Jdeš už'"]) expect(leadingTitle(`${speech}\n\n${body}`), speech).toBeNull();
    // A heading is a title whatever follows it.
    expect(leadingTitle(`# Noční vlak\n\nAž do toho dne\n\n${body}`)).toEqual({ title: "Noční vlak", rest: `Až do toho dne\n\n${body}` });
    expect(leadingTitle(`Ahoj Jano,\n\n${body}`)).toBeNull();
  });
});
