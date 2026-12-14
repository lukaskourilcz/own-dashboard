import { describe, expect, it } from "vitest";
import {
  countWords,
  distinctiveWord,
  fillPlaceholders,
  guessLetterLanguage,
  joinParagraphs,
  knownCompanies,
  letterTitle,
  lettersForOffer,
  matchesSearch,
  otherCompanyMentions,
  paragraphGroups,
  parseTags,
  pluralWord,
  splitParagraphs,
  storedLetters,
  templatize,
  unfilledPlaceholders,
  validateLetterForm,
  wordOverlap,
  type CoverLetter,
  type LetterSource,
} from "@/lib/cover-letters";
import { CZECH_COMPANIES } from "@/lib/jobs/czech-companies";
import { CURATED_JOBS } from "@/lib/jobs/curated";
import { EMPLOYER_BOARDS } from "@/lib/jobs/employer-sources";
import { RESEARCH_JOBS } from "@/lib/jobs/research";

// Synthetic companies and letters only.
const letter = (fields: Partial<CoverLetter> & Pick<CoverLetter, "id">): CoverLetter => ({
  title: "Letter", company: "", role: "", language: "en", body: "Text", saved_position_id: null, sent_on: null, tags: [],
  created_at: "2026-12-01T10:00:00Z", updated_at: "2026-12-01T10:00:00Z", ...fields,
});

describe("splitParagraphs", () => {
  it("splits at blank lines, with Windows line ends, several blank lines and spaces on them", () => {
    expect(splitParagraphs("Hello,\r\n\r\nFirst one.\r\n\r\n\r\nSecond one.\n  \nThanks")).toEqual(["Hello,", "First one.", "Second one.", "Thanks"]);
    expect(splitParagraphs("  \n\n  ")).toEqual([]);
  });

  it("keeps the lines of a paragraph together", () => {
    expect(splitParagraphs("Best regards,\nPreview Person\n\nPS. Thanks")).toEqual(["Best regards,\nPreview Person", "PS. Thanks"]);
  });

  it("splits a letter written with single line breaks at every line", () => {
    const body = Array.from({ length: 11 }, (_, index) => `Line ${index + 1} of a synthetic letter.`).join("\n");
    expect(splitParagraphs(body)).toHaveLength(11);
    // Two blank-line paragraphs, but many lines: still split at the lines.
    expect(splitParagraphs(`One\nTwo\nThree\n\nFour\nFive\nSix`)).toEqual(["One", "Two", "Three", "Four", "Five", "Six"]);
    // Three blank-line paragraphs are paragraphs.
    expect(splitParagraphs("A\nB\n\nC\nD\n\nE\nF")).toEqual(["A\nB", "C\nD", "E\nF"]);
  });

  it("joins paragraphs back with one blank line", () => {
    expect(joinParagraphs([" A ", "", "B"])).toBe("A\n\nB");
  });
});

describe("placeholders", () => {
  it("fills all four names, repeated, and leaves unknown ones and empty values alone", () => {
    const text = "{company} and {firma}, {role} / {pozice}, {company} again, {team}";
    expect(fillPlaceholders(text, { company: "Example Studio", role: "Frontend Engineer" }))
      .toBe("Example Studio and Example Studio, Frontend Engineer / Frontend Engineer, Example Studio again, {team}");
    expect(fillPlaceholders(text, { company: " ", role: "Dev" })).toBe("{company} and {firma}, Dev / Dev, {company} again, {team}");
    expect(fillPlaceholders("{Firma}", { company: "Acme", role: "" })).toBe("Acme");
  });

  it("lists the placeholders still in the text once", () => {
    expect(unfilledPlaceholders("{firma} {firma} {Pozice} {team}")).toEqual(["{firma}", "{pozice}"]);
    expect(unfilledPlaceholders("No placeholders.")).toEqual([]);
  });
});

describe("guessLetterLanguage", () => {
  it("reads Czech text as Czech", () => {
    expect(guessLetterLanguage("Dobrý den, rád bych se ucházel o pozici vývojáře ve vaší společnosti. Těším se na odpověď.")).toBe("cs");
  });

  it("keeps an English letter signed with a Czech name English", () => {
    const body = `${"I would like to join your team and build accessible products with React and TypeScript. ".repeat(4)}\n\nBest regards,\nAlex Example`;
    expect(guessLetterLanguage(body)).toBe("en");
  });

  it("gives null without letters", () => {
    expect(guessLetterLanguage("123 ...")).toBeNull();
  });
});

describe("templatize", () => {
  it("turns the source company and role into placeholders, whole words only, case and accents ignored", () => {
    const text = "I want to join Northwind Labs as Frontend Developer. NORTHWIND LABS builds tools. Northwind Labsy is not it.";
    expect(templatize(text, { company: "Northwind Labs", role: "Frontend Developer" }, "en"))
      .toBe("I want to join {company} as {role}. {company} builds tools. Northwind Labsy is not it.");
  });

  it("uses the Czech placeholders for a Czech target and folds accents", () => {
    expect(templatize("Chci pracovat ve firmě Čítárna jako Vývojář.", { company: "Citarna", role: "vyvojar" }, "cs"))
      .toBe("Chci pracovat ve firmě {firma} jako {pozice}.");
  });

  it("leaves declined forms for the other-company check", () => {
    expect(templatize("Práce v Clipsteru mě baví.", { company: "Clipster", role: "" }, "cs")).toBe("Práce v Clipsteru mě baví.");
  });

  it("replaces a company named with a common word only where it is written as a name", () => {
    expect(templatize("I make fast apps and want to join Make.", { company: "Make", role: "" }, "en")).toBe("I make fast apps and want to join {company}.");
    // A brand written in lower case is still its name.
    expect(templatize("At iQuest and n8n I built tools.", { company: "iQuest", role: "" }, "en")).toBe("At {company} and n8n I built tools.");
  });

  it("keeps a common-word company that starts a sentence, a line or a bullet unless the text goes on like a name", () => {
    const make = (text: string) => templatize(text, { company: "Make", role: "" }, "en");
    expect(make("Make no mistake, I want to join Make.")).toBe("Make no mistake, I want to join {company}.");
    const verbs = "Hello.\nMake sure to read it.\n- Make it simple.\n1. Make tests. “Make room,” I said.";
    expect(make(verbs)).toBe(verbs);
    expect(make("Make's tools are great. Make is where I want to work. Make, the automation platform.\n- Make\nMake Academy"))
      .toBe("{company}'s tools are great. {company} is where I want to work. {company}, the automation platform.\n- {company}\n{company} Academy");
    const seznam = (text: string) => templatize(text, { company: "Seznam", role: "" }, "cs");
    expect(seznam("Seznam vašich požadavků splňuji.\n- Seznam je jednička ve vyhledávání. Chci do firmy Seznam."))
      .toBe("Seznam vašich požadavků splňuji.\n- {firma} je jednička ve vyhledávání. Chci do firmy {firma}.");
    // A specific name starts a sentence as a name.
    expect(templatize("Northwind Labs builds tools.\nNorthwind Labs makes", { company: "Northwind Labs", role: "" }, "en")).toBe("{company} builds tools.\n{company} makes");
  });

  it("keeps a common-word company after a closing quote or bracket, a lettered item, a dash, a dot bullet or a quote after a colon", () => {
    const make = (text: string) => templatize(text, { company: "Make", role: "" }, "en");
    const verbs = [
      "My lead said \"ship it.\" Make sure you test.",
      "(I did.) Make sure you test.",
      "a) Make it simple.\nb. Make it fast.",
      "\u2014 Make it simple.\n● Make it simple.\n▪ Make it simple.",
      "I said: \"Make it simple.\"",
      "Make 3 changes.",
    ];
    for (const text of verbs) expect(make(text), text).toBe(text);
    expect(templatize("Řekl jsem „hotovo.“ Seznam úkolů je prázdný.", { company: "Seznam", role: "" }, "cs"))
      .toBe("Řekl jsem „hotovo.“ Seznam úkolů je prázdný.");
    // Written as a name there, it is still the company.
    expect(make("She said \"Make is next.\" (Make, the platform.)\n● Make's API")).toBe("She said \"{company} is next.\" ({company}, the platform.)\n● {company}'s API");
  });

  it("then fills from the target", () => {
    const added = fillPlaceholders(templatize("Dear Atlas Retail team", { company: "Atlas Retail", role: "" }, "en"), { company: "Example Studio", role: "" });
    expect(added).toBe("Dear Example Studio team");
  });
});

describe("otherCompanyMentions", () => {
  it("finds another company by its distinctive word, also in a declined form, and ignores the target", () => {
    const paragraphs = ["Dear Example Studio team,", "At Northwindu I learned a lot.", "Pine Systems uses design systems."];
    const hits = otherCompanyMentions(paragraphs, ["Northwind Labs", "Example Studio", "Pine Systems", "Atlas Retail"], "Example Studio", "cs");
    expect(hits).toEqual([{ name: "Northwind Labs", paragraph: 2 }, { name: "Pine Systems", paragraph: 3 }]);
  });

  it("does not flag a generic word alone", () => {
    expect(distinctiveWord("Harbor Analytics")).toBe("harbor");
    expect(distinctiveWord("Pine Systems")).toBe("pine");
    expect(distinctiveWord("Labs Studio")).toBeNull();
    expect(distinctiveWord("AB s.r.o.")).toBeNull();
    expect(otherCompanyMentions(["Our analytics work"], ["Harbor Analytics"], "", "en")).toEqual([]);
  });

  it("does not flag ordinary words that some company names are made of", () => {
    expect(distinctiveWord("Gen Digital")).toBeNull();
    expect(distinctiveWord("Software Mind")).toBeNull();
    expect(distinctiveWord("Alma Career")).toBe("alma");
    const paragraphs = ["I enjoy building digital products.", "That mindset helps me.", "My career started in an agency."];
    expect(otherCompanyMentions(paragraphs, ["Gen Digital", "Software Mind", "Alma Career"], "Example Studio", "en")).toEqual([]);
  });

  it("matches the whole word with a Czech case ending, not the start of a longer word", () => {
    const hits = (text: string) => otherCompanyMentions([text], ["Northwind Labs", "Pine Systems"], "Example Studio", "cs").length;
    expect(["Northwind", "v Northwindu", "s Northwindem", "o Northwindě", "Northwindovi", "Pine"].map(hits)).toEqual([1, 1, 1, 1, 1, 1]);
    expect(hits("Pineapple and pinecones, a northwindish breeze.")).toBe(0);
  });

  it("matches the Czech possessive and adjective forms", () => {
    const hits = (text: string) => otherCompanyMentions([text], ["Northwind Labs"], "Example Studio", "cs").length;
    expect(["Northwindův tým", "s Northwindovou knihovnou", "Northwindové produkty", "z Northwindových nástrojů", "Northwindovým klientům"].map(hits))
      .toEqual([1, 1, 1, 1, 1]);
  });

  it("matches the declined forms of a name that ends in a vowel, without the bare stem", () => {
    const companies = ["Alza", "Notino", "Keboola", "Twisto", "MONETA Money Bank", "Packeta (Zásilkovna)", "Economia", "Lipka"];
    const hits = (text: string) => otherCompanyMentions([text], companies, "Example Studio", "cs").map((hit) => hit.name);
    expect(hits("Pracoval jsem v Alze.")).toEqual(["Alza"]);
    expect(hits("Nastoupil jsem do Alzy.")).toEqual(["Alza"]);
    expect(hits("V Notinu jsem vedl frontend.")).toEqual(["Notino"]);
    expect(hits("Data jsem zpracovával s Keboolou.")).toEqual(["Keboola"]);
    expect(hits("V Twistu jsem psal platby.")).toEqual(["Twisto"]);
    expect(hits("V Monetě jsem dělal internetové bankovnictví.")).toEqual(["MONETA Money Bank"]);
    expect(hits("Aplikace Zásilkovny mě bavila.")).toEqual(["Packeta (Zásilkovna)"]);
    expect(hits("Články v Economii.")).toEqual(["Economia"]);
    expect(hits("Práce v Lipce.")).toEqual(["Lipka"]);
    // The names as written still count; the stems alone are ordinary words.
    expect(hits("Alza, Notino, Twisto")).toEqual(["Alza", "Notino", "Twisto"]);
    expect(hits("A twist in a growing economy, painted by Monet.")).toEqual([]);
  });

  it("looks for the name as written in an English letter and for its Czech forms in a Czech one", () => {
    const companies = ["Fortuna Entertainment Group", "Avenga", "Česká televize"];
    const hits = (text: string, language: "en" | "cs") => otherCompanyMentions([text], companies, "Example Studio", language).map((hit) => hit.name);
    expect(hits("I had the good fortune to work with Fortune 500 clients.", "en")).toEqual([]);
    expect(hits("I avenge every flaky test.", "en")).toEqual([]);
    expect(hits("At Fortuna I built betting tools, then joined Avenga's QA guild.", "en")).toEqual(["Fortuna Entertainment Group", "Avenga"]);
    expect(hits("Ve Fortuně jsem vedl frontend, v Avenze testy.", "cs")).toEqual(["Fortuna Entertainment Group", "Avenga"]);
    // "televize" is an ordinary Czech word: only the whole name written as a name is the company.
    expect(hits("V televizi jsem viděl reportáž.", "cs")).toEqual([]);
    expect(hits("V České televizi jsem dělal web.", "cs")).toEqual(["Česká televize"]);
  });

  it("checks a name made only of common words as the whole name, written as a name", () => {
    const companies = ["Air Bank a.s.", "Home Credit", "Software Mind", "Fio banka", "Y Soft", "DX Heroes", "Link Group", "O2 Czech Republic"];
    const hits = (text: string) => otherCompanyMentions([text], companies, "Example Studio", "cs").map((hit) => hit.name);
    expect(hits("At Air Bank I built the mobile app.")).toEqual(["Air Bank a.s."]);
    expect(hits("Ve Fio bance jsem vedl tým.")).toEqual(["Fio banka"]);
    expect(hits("V Home Creditu jsem psal API.")).toEqual(["Home Credit"]);
    expect(hits("Software Mind, Y Softu, DX Heroes, Link Group and O2 taught me a lot.")).toEqual(["Software Mind", "Y Soft", "DX Heroes", "Link Group", "O2 Czech Republic"]);
    expect(hits("O2 Czech Republic")).toEqual(["O2 Czech Republic"]);
    // The same words as ordinary words are no company.
    expect(hits("I credit my home office, soft skills and a link group of services; my mind is on air and bank holidays.")).toEqual([]);
    expect(hits("home credit and software mind")).toEqual([]);
    // Nor is the target itself.
    expect(otherCompanyMentions(["At Air Bank and O2."], companies, "Air Bank", "en")).toEqual([{ name: "O2 Czech Republic", paragraph: 1 }]);
    expect(otherCompanyMentions(["At O2."], companies, "O2", "en")).toEqual([]);
  });

  it("chooses no ordinary word and no description in brackets as the name", () => {
    expect(distinctiveWord("Manpower IT (klient z bankovnictví)")).toBe("manpower");
    expect(distinctiveWord("acantha, s.r.o. (klient: systémový integrátor)")).toBe("acantha");
    expect(distinctiveWord("BENU Česká republika s.r.o.")).toBe("benu");
    expect(distinctiveWord("ČSOB Československá obchodní banka, a. s.")).toBe("csob");
    expect(distinctiveWord("Generali Česká pojišťovna")).toBe("generali");
    for (const name of ["T-Mobile Czech Republic", "STUDENT AGENCY k.s.", "CNC (Czech News Center)", "Košík.cz s.r.o.", "Seznam.cz", "Digitální a informační agentura"]) {
      expect(distinctiveWord(name), name).toBeNull();
    }
  });

  it("counts a name made of ordinary words only where it is written as a name", () => {
    const companies = ["T-Mobile Czech Republic", "STUDENT AGENCY k.s.", "CNC (Czech News Center)", "Košík.cz s.r.o.", "Seznam.cz", "Digitální a informační agentura", "Česká národní banka", "Manpower IT (klient z bankovnictví)"];
    const hits = (text: string) => otherCompanyMentions([text], companies, "Example Studio", "cs").map((hit) => hit.name);
    expect(hits("Mobile apps for a news agency: seznam funkcí, nákupní košík, internetové bankovnictví, informační systém a národní banka.")).toEqual([]);
    expect(hits("V T-Mobilu, ve Student Agency, v CNC, v Košíku a v Seznamu.")).toEqual(["T-Mobile Czech Republic", "STUDENT AGENCY k.s.", "CNC (Czech News Center)", "Košík.cz s.r.o.", "Seznam.cz"]);
    expect(hits("At Czech News Center.")).toEqual(["CNC (Czech News Center)"]);
    expect(hits("Pro Digitální a informační agenturu.")).toEqual(["Digitální a informační agentura"]);
    expect(hits("V České národní bance.")).toEqual(["Česká národní banka"]);
    expect(hits("Přes Manpower.")).toEqual(["Manpower IT (klient z bankovnictví)"]);
  });

  it("checks every name of a company with several, alone and declined", () => {
    const companies = ["Packeta (Zásilkovna)", "AAA Auto (AURES Holdings a.s.)", "Microsoft (GitHub)", "Popron Systems · Veolia group", "ABUGO (Smartsupp, Reservio, Shopsys)", "Everpure (Pure Storage)"];
    const hits = (text: string) => otherCompanyMentions([text], companies, "Example Studio", "cs").map((hit) => hit.name);
    expect(hits("I built the tracking app at Packeta.")).toEqual(["Packeta (Zásilkovna)"]);
    expect(hits("V Packetě jsem vedl frontend.")).toEqual(["Packeta (Zásilkovna)"]);
    expect(hits("I worked at AAA Auto for two years.")).toEqual(["AAA Auto (AURES Holdings a.s.)"]);
    expect(hits("V AAA Autu jsem psal katalog.")).toEqual(["AAA Auto (AURES Holdings a.s.)"]);
    expect(hits("At GitHub I built Actions.")).toEqual(["Microsoft (GitHub)"]);
    expect(hits("V GitHubu jsem psal Actions.")).toEqual(["Microsoft (GitHub)"]);
    expect(hits("Veolia was my last client.")).toEqual(["Popron Systems · Veolia group"]);
    expect(hits("Pro Veolii jsem dělal portál.")).toEqual(["Popron Systems · Veolia group"]);
    expect(hits("V Reserviu jsem psal rezervace.")).toEqual(["ABUGO (Smartsupp, Reservio, Shopsys)"]);
    expect(hits("Shopsys was my first platform.")).toEqual(["ABUGO (Smartsupp, Reservio, Shopsys)"]);
    expect(hits("V Shopsysu jsem vedl tým.")).toEqual(["ABUGO (Smartsupp, Reservio, Shopsys)"]);
    expect(hits("At ABUGO I led the team.")).toEqual(["ABUGO (Smartsupp, Reservio, Shopsys)"]);
    expect(hits("At Pure Storage I built dashboards.")).toEqual(["Everpure (Pure Storage)"]);
    // The ordinary words in those names stay ordinary words.
    expect(hits("Pure functions, cloud storage, auto-scaling and my auto.")).toEqual([]);
    // A letter to one of the names does not flag the other names of the same company.
    expect(otherCompanyMentions(["V Zásilkovně a v Packetě."], companies, "Packeta", "cs")).toEqual([]);
    expect(otherCompanyMentions(["At GitHub and Microsoft."], companies, "GitHub", "en")).toEqual([]);
    // A place in brackets is no name of its own.
    expect(otherCompanyMentions(["I live in Praha.", "Northwind taught me a lot."], ["Northwind (Praha)"], "Example Studio", "en")).toEqual([{ name: "Northwind (Praha)", paragraph: 2 }]);
    expect(otherCompanyMentions(["Labs Studio is next."], ["Labs Studio (Praha)"], "Example Studio", "en")).toEqual([{ name: "Labs Studio (Praha)", paragraph: 1 }]);
  });

  it("finds a short brand in capitals written without the generic words after it", () => {
    const companies = ["DHL IT Services", "SCS Software", "EI SERVICES s.r.o.", "Gen Digital", "Ruby Labs", "UX Studio", "Link Group"];
    const hits = (text: string, language: "en" | "cs") => otherCompanyMentions([text], companies, "Example Studio", language).map((hit) => hit.name);
    expect(hits("V DHL jsem vedl tým.", "cs")).toEqual(["DHL IT Services"]);
    expect(hits("At SCS I built the editor.", "en")).toEqual(["SCS Software"]);
    expect(hits("Pro EI jsem psal API.", "cs")).toEqual(["EI SERVICES s.r.o."]);
    expect(hits("DHL IT Services, SCS Software, EI Services, Gen Digital, Ruby Labs, UX Studio and Link Group.", "en")).toEqual(companies);
    // Only in the company's own capitals; a short word that is not in capitals, or a common abbreviation, stays a word.
    expect(hits("Dhl and scs folders, Gen Z users, Ruby on Rails, UX research. Link to my work.", "en")).toEqual([]);
    expect(otherCompanyMentions(["V DHL."], companies, "DHL", "cs")).toEqual([]);
  });

  it("counts a name of ordinary words written in lower case as its web domain", () => {
    const companies = ["Seznam.cz", "Košík.cz s.r.o.", "Mapy.com", "T-Mobile Czech Republic"];
    const hits = (text: string) => otherCompanyMentions([text], companies, "Example Studio", "cs").map((hit) => hit.name);
    expect(hits("Na seznam.cz jsem psal vyhledávání.")).toEqual(["Seznam.cz"]);
    expect(hits("Pracoval jsem pro kosik.cz.")).toEqual(["Košík.cz s.r.o."]);
    expect(hits("Nakupuji na košík.cz.")).toEqual(["Košík.cz s.r.o."]);
    expect(hits("Vedl jsem frontend na mapy.cz.")).toEqual(["Mapy.com"]);
    expect(hits("Na mapy.com jsem kreslil vrstvy.")).toEqual(["Mapy.com"]);
    expect(hits("Na t-mobile.cz jsem dělal e-shop.")).toEqual(["T-Mobile Czech Republic"]);
    // The words alone, or followed by a full stop and another word, stay ordinary words.
    expect(hits("Mám seznam funkcí a nákupní košík. Cz a mapy.czech jsou jinde.")).toEqual([]);
  });

  it("finds every public company name in a letter that writes it as it is written", () => {
    const names = [...new Set([
      ...CZECH_COMPANIES.map((company) => company.name), ...RESEARCH_JOBS.map((job) => job.company),
      ...CURATED_JOBS.map((job) => job.company ?? ""), ...EMPLOYER_BOARDS.map((board) => board.name),
    ].map((name) => name.trim()).filter(Boolean))];
    expect(names.length).toBeGreaterThan(150);
    const missed = names.filter((name) => otherCompanyMentions([`Dva roky jsem pracoval pro ${name}.`], [name], "Example Studio", "cs").length !== 1);
    expect(missed).toEqual([]);
    const missedInEnglish = names.filter((name) => otherCompanyMentions([`I worked for ${name} for two years.`], [name], "Example Studio", "en").length !== 1);
    expect(missedInEnglish).toEqual([]);
  });
});

describe("search and words", () => {
  it("matches every word across fields, case and accents ignored", () => {
    expect(matchesSearch("nabidka REACT", ["Nabídka", "react developer"])).toBe(true);
    expect(matchesSearch("vue", ["Nabídka", "react developer"])).toBe(false);
    expect(matchesSearch("  ", [])).toBe(true);
  });

  it("counts words and shared role words", () => {
    expect(countWords(" one two\n\nthree ")).toBe(3);
    expect(wordOverlap("Senior Frontend Engineer", "Frontend Developer")).toBe(1);
    expect(wordOverlap("AI Engineer", "QA")).toBe(0);
  });

  it("titles a letter company · role", () => {
    expect(letterTitle(" Example Studio ", "Frontend Engineer")).toBe("Example Studio · Frontend Engineer");
    expect(letterTitle("", "Frontend Engineer")).toBe("Frontend Engineer");
  });

  it("uses Czech plural forms", () => {
    const forms = { one: "dopis", few: "dopisy", other: "dopisů" };
    expect([1, 2, 4, 5, 21].map((count) => pluralWord(count, "cs", forms))).toEqual(["dopis", "dopisy", "dopisy", "dopisů", "dopisů"]);
    expect([1, 2].map((count) => pluralWord(count, "en", { one: "letter", other: "letters" }))).toEqual(["letter", "letters"]);
  });
});

describe("paragraphGroups", () => {
  const source = (key: string, role: string, date: string, body: string, language: "en" | "cs" = "en"): LetterSource => ({
    key, kind: "letter", title: `X · ${role}`, company: "X", role, date, language, body,
  });

  it("puts letters for a similar role first, then the newest, in the target language only", () => {
    const groups = paragraphGroups([
      source("a", "Backend Engineer", "2026-12-10", "A1\n\nA2\n\nA3"),
      source("b", "Frontend Engineer", "2026-11-01", "B1\n\nB2\n\nB3"),
      source("c", "Data Analyst", "2026-12-12", "C1\n\nC2\n\nC3"),
      source("d", "Frontend Engineer", "2026-12-01", "D1\n\nD2\n\nD3", "cs"),
    ], "en", "Senior Frontend Engineer");
    expect(groups.map((group) => group.key)).toEqual(["b", "a", "c"]);
  });

  it("lists a paragraph shared by letters once, with how many letters have it, and keeps it for Use whole letter", () => {
    const groups = paragraphGroups([
      source("a", "Frontend", "2026-12-10", "Hello,\n\nShared  paragraph.\n\nA only"),
      source("b", "Frontend", "2026-12-01", "Hi,\n\nshared paragraph.\n\nB only"),
    ], "en", "Frontend");
    expect(groups[0].paragraphs.map((paragraph) => [paragraph.text, paragraph.count])).toEqual([["Hello,", 1], ["Shared  paragraph.", 2], ["A only", 1]]);
    expect(groups[1].paragraphs.map((paragraph) => paragraph.text)).toEqual(["Hi,", "B only"]);
    expect(groups[1].all.map((paragraph) => paragraph.number)).toEqual([1, 2, 3]);
  });
});

describe("stored letters and offer letters", () => {
  it("lists application and offer texts newest first with a guessed language", () => {
    const stored = storedLetters(
      [{ id: "app-1", title: "Frontend Engineer", company: "Northwind Labs", cover_letter: "Dobrý den, rád bych se přihlásil na pozici vývojáře.", applied_on: "2026-11-18" },
        { id: "app-2", title: "Empty", company: "Atlas Retail", cover_letter: "  ", applied_on: "2026-12-01" }],
      [{ id: "offer-1", title: "React Engineer", company: "Quiet Forest", cover_letter: "Hello Quiet Forest team.", saved_at: "2026-12-10T08:00:00Z" }],
      "en",
    );
    expect(stored.map((item) => [item.key, item.language, item.sentOn])).toEqual([["offer:offer-1", "en", null], ["application:app-1", "cs", "2026-11-18"]]);
  });

  it("offers the letters written for the offer first, then the same company, each once", () => {
    const letters = [
      letter({ id: "1", company: "Example Studio s.r.o.", updated_at: "2026-12-10T00:00:00Z" }),
      letter({ id: "2", company: "Other", saved_position_id: "offer", updated_at: "2026-12-01T00:00:00Z" }),
      letter({ id: "3", company: "Unrelated", updated_at: "2026-12-12T00:00:00Z" }),
    ];
    expect(lettersForOffer([...letters, letters[1]], { id: "offer", company: "Example Studio" }).map((item) => item.id)).toEqual(["2", "1"]);
  });

  it("matches a company written with its web domain", () => {
    const letters = [
      letter({ id: "cz", company: "Seznam.cz", updated_at: "2026-12-10T00:00:00Z" }),
      letter({ id: "com", company: "Kiwi.com s.r.o.", updated_at: "2026-12-09T00:00:00Z" }),
      letter({ id: "plain", company: "Northwind", updated_at: "2026-12-08T00:00:00Z" }),
      letter({ id: "longer", company: "Seznamka.cz", updated_at: "2026-12-07T00:00:00Z" }),
    ];
    expect(lettersForOffer(letters, { id: "o", company: "Seznam" }).map((item) => item.id)).toEqual(["cz"]);
    expect(lettersForOffer(letters, { id: "o", company: "Kiwi" }).map((item) => item.id)).toEqual(["com"]);
    expect(lettersForOffer(letters, { id: "o", company: "Northwind.io" }).map((item) => item.id)).toEqual(["plain"]);
  });

  it("ignores the k.s., s.p. and S.A. legal forms like s.r.o.", () => {
    const letters = [
      letter({ id: "ks", company: "Northwind k.s.", updated_at: "2026-12-10T00:00:00Z" }),
      letter({ id: "sp", company: "Northwind, s. p.", updated_at: "2026-12-09T00:00:00Z" }),
      letter({ id: "sa", company: "Northwind S.A.", updated_at: "2026-12-08T00:00:00Z" }),
      letter({ id: "spa", company: "Northwind Spa", updated_at: "2026-12-07T00:00:00Z" }),
    ];
    expect(lettersForOffer(letters, { id: "o", company: "Northwind" }).map((item) => item.id)).toEqual(["ks", "sp", "sa"]);
  });

  it("collects every known company once", () => {
    expect(knownCompanies([{ company: "A" }], [{ company: "B" }, { company: null }], [{ company: "A" }, { company: " C " }])).toEqual(["A", "B", "C"]);
  });
});

describe("the add and edit form", () => {
  it("parses comma separated tags once each", () => {
    expect(parseTags(" frontend, React ,, react, fullstack ")).toEqual(["frontend", "React", "fullstack"]);
  });

  it("asks for a title and a text, refuses a future date, long text and too many tags", () => {
    const form = { title: " ", company: "", role: "", body: " \n ", sentOn: "2026-12-14", tags: Array.from({ length: 21 }, (_, index) => `t${index}`).join(",") };
    expect(validateLetterForm(form, "2026-12-13")).toEqual({ title: "missing", body: "missing", sentOn: "future", tags: "many" });
    expect(validateLetterForm({ ...form, title: "x".repeat(201), body: "y".repeat(20001), sentOn: "2026-12-13", tags: "" }, "2026-12-13"))
      .toEqual({ title: "long", body: "long" });
    expect(validateLetterForm({ title: "Example Studio · Frontend", company: "Example Studio", role: "Frontend", body: "Text", sentOn: "", tags: "a" }, "2026-12-13")).toEqual({});
  });
});
