/**
 * Czech rules for where a line may break. `bondAfter` says how firmly a word holds the word after it.
 *
 * The ties follow the Internetová jazyková příručka of the Institute of the Czech Language, chapter "Zalomení
 * řádků a nevhodné výrazy na jejich konci" (prirucka.ujc.cas.cz/?id=880), which lists the same cases as
 * ČSN 01 6910 (2014):
 *
 * - `tie`: the two never part. The one-letter prepositions and conjunctions k, s, v, z, o, u, a, i; a number and
 *   its unit or sign (5 km, 20 %, § 23, 100 Kč); the groups of a number (10 000, +420 800 123 987); a day and its
 *   month (13. 12., 13. prosince); scales and sums (1 : 50 000, 3 × 200); an initial, a title or a rank and the
 *   name (J. Novák, Ing. Nováková, sv. Václav); tj., tzv., tzn. and what they introduce; the parts of a composite
 *   abbreviation (s. r. o., př. n. l.); a spaced dash and the word before it, since the dash stays at the end of
 *   the upper line; a dash that opens direct speech and the word after it.
 * - `strong`: the guide names these as cases where a line should not break, and the typesetter gives them up only
 *   when a line would otherwise be set very loose: a number and what it counts (500 lidí, 8. kapitola, II. patro),
 *   a name and its number (strana 2, Karel IV., Praha 5), the parts of a code (FF UK, ČSN 01 6910), a title after a
 *   name (Novák, CSc.).
 *
 * House style, not a rule of Czech: the guide lets ke, se, ve, ze and every longer preposition end a line
 * (prirucka.ujc.cas.cz/?id=770). The owner wants no preposition left at a line end, so prepositions of two or more
 * letters are `strong` too, words that are prepositions only some of the time are `weak`, and in titles and pull
 * quotes (`display`) so are the common conjunctions.
 *
 * - `weak`: a break here is better avoided (20 lidí after a year-like number, atd. at a line start).
 * - `free`: an ordinary space.
 */

export type Bond = "tie" | "strong" | "weak" | "free";

export type BondOptions = {
  /** The word before `word`, or undefined when `word` opens the paragraph. Tells a dash of direct speech apart. */
  previous?: string;
  /** Titles and pull quotes: lines break by sense, so conjunctions hold the next word too. */
  display?: boolean;
};

const OPENING = /^[„“"'‚‘«»(\[]+/u;
const CLOSING = /[.,;:!?…)\]“”"'‘’»]+$/u;
/** Closing punctuation other than the full stop, which abbreviations and ordinals carry themselves. */
const CLOSING_NO_STOP = /[,;:!?…)\]“”"'‘’»]+$/u;
const ENDS_SENTENCE = /[.!?…][)\]“”"'‘’»]*$/u;

const ONE_LETTER = new Set(["k", "s", "v", "z", "o", "u", "a", "i"]);

/** Words that are always prepositions. */
const PREPOSITIONS = new Set([
  "do", "na", "od", "po", "ve", "ze", "ke", "ku", "za", "ob",
  "pro", "při", "nad", "pod", "bez", "dle", "vně",
  "před", "přes", "mezi", "vůči", "skrz", "skrze", "kromě", "podle", "kvůli", "podél", "oproti", "naproti",
  "nade", "pode", "přede", "přese", "beze", "ode", "zpod", "zpoza", "ohledně", "včetně", "vyjma", "namísto", "navzdory", "napříč",
  "uprostřed", "uvnitř",
]);

/** Words that are prepositions only some of the time (also adverbs, nouns or particles). */
const SOMETIMES_PREPOSITIONS = new Set(["mimo", "vedle", "kolem", "okolo", "během", "díky", "proti", "místo", "blízko", "poblíž", "nedaleko", "pomocí"]);

/** "se" is a preposition before these beginnings (se sestrou, se mnou, se všemi); elsewhere it is the reflexive. */
const SE_BEFORE = /^(?:[sšzž]|mn|vš|ps|lv|dv|tř|čt|vz|lž|rt|kt|dn|ct|jm|hř)/u;

/** Conjunctions that should not end a line of a title or a pull quote. */
const CONJUNCTIONS = new Set(["ani", "nebo", "anebo", "či", "ale", "avšak", "že", "aby", "když", "jako", "než", "protože"]);

/** Abbreviations that introduce the next word, whatever it is. */
const INTRODUCING = new Set(["tj.", "tzv.", "tzn.", "např.", "mj.", "popř.", "kupř.", "resp.", "srov.", "viz", "cca", "spol."]);

/** Abbreviations that stay with the number they point at (s. 53, č. 9, obr. 1). */
const BEFORE_NUMBER = new Set(["č.", "čís.", "s.", "str.", "obr.", "tab.", "odst.", "písm.", "čl.", "kap.", "roč.", "r.", "sv.", "tel.", "pozn.", "příl.", "č.p.", "čp."]);

/** Signs written before a number. */
const SIGN_BEFORE_NUMBER = new Set(["§", "#", "№", "*", "†", "Kč", "€", "$", "£", "USD", "EUR", "CZK"]);

/** Titles, ranks and forms of address written before a name. */
const BEFORE_NAME = new Set([
  "p.", "pí", "sl.", "sv.", "bc.", "bca.", "ing.", "arch.", "mudr.", "mddr.", "msdr.", "mvdr.", "mga.", "mgr.", "judr.", "rndr.", "pharmdr.", "thdr.", "thlic.",
  "phdr.", "paeddr.", "rsdr.", "rcdr.", "rtdr.", "dr.", "doc.", "prof.", "akad.", "ak.",
  "voj.", "svob.", "des.", "čet.", "rtn.", "rtm.", "nrtm.", "prap.", "nprap.", "pprap.", "šprap.", "št.", "ppor.", "por.", "npor.", "kpt.", "mjr.", "pplk.", "plk.",
  "gen.", "brig.", "genmjr.", "genpor.", "genplk.", "arm.", "stržm.", "nstržm.",
]);

/** Titles written after a name. */
const AFTER_NAME = new Set(["ph.d.", "th.d.", "csc.", "drsc.", "dsc.", "dis.", "mba", "bba", "mpa", "msc.", "bsc.", "ll.m.", "ll.b.", "m.a.", "b.a.", "m.d.", "engd."]);

/** Unit signs and abbreviations that follow a number. Compared with the text as typed: "m" is a metre, "M" is not. */
const UNITS = new Set([
  "mm", "cm", "dm", "m", "km", "μm", "m²", "m³", "km²", "cm²", "m2", "m3", "ha", "ft", "in",
  "mg", "g", "dkg", "dag", "dg", "kg", "q", "t",
  "ml", "cl", "dl", "l", "hl",
  "ms", "s", "min", "h", "hod", "hod.", "min.", "str.",
  "Kč", "Kčs", "€", "$", "£", "¥", "zł", "Ft", "USD", "EUR", "CZK", "PLN", "HUF", "GBP", "JPY", "hal", "Sb.",
  "%", "‰", "°", "°C", "°F",
  "Hz", "kHz", "MHz", "GHz", "W", "kW", "MW", "kWh", "V", "A", "mA", "N", "J", "kJ", "kcal", "Pa", "hPa", "bar",
  "b", "B", "kb", "kB", "MB", "GB", "TB", "px", "pt", "dpi", "fps",
  "ks", "tis.", "mil.", "mld.", "bil.", "km/h", "m/s",
]);

/** The same signs as text typed in capitals writes them: KČ, KW, HZ. */
const UPPER_UNITS = new Set([...UNITS].map((unit) => unit.toLocaleUpperCase("cs")));

/** Nouns that carry a number after them (strana 2, tabulka 3, v roce 1953). */
const NUMBERED_NOUNS = new Set([
  "strana", "straně", "stranu", "strany", "tabulka", "tabulce", "tabulku", "obrázek", "obrázku", "kapitola", "kapitole", "kapitolu", "díl", "dílu", "díle",
  "číslo", "čísle", "čísla", "bod", "bodu", "bodě", "odstavec", "odstavce", "odstavci", "článek", "článku", "paragraf", "paragrafu",
  "rok", "roce", "roku", "ročník", "ročníku", "třída", "třídě", "třídu", "patro", "patře", "linka", "lince", "linku", "verze", "verzi", "série", "sérii", "řada", "řadě", "řadu",
]);

/**
 * Small words that follow a number without being counted by it: "od 8 do 16", "v roce 2026 jsme", "ve 20.15 a".
 * A number holds only a word it counts.
 */
const NOT_COUNTED = new Set([
  "je", "se", "si", "jsem", "jsi", "jsme", "jste", "jsou", "byl", "byla", "bylo", "byli", "byly", "bude", "by", "bych", "bys", "bychom",
  "že", "ale", "až", "než", "ani", "tak", "to", "ten", "ta", "už", "pak", "nebo", "či", "aby", "když", "kdy", "kde", "jak", "což", "ne", "není", "má", "měl", "měla",
]);

const MONTHS = new Set(["ledna", "února", "března", "dubna", "května", "června", "července", "srpna", "září", "října", "listopadu", "prosince"]);

/** A number, a range of two (5–10, 5-10) or a sum written with a dash for the hellers (100,-). */
const NUMBER = /^[+−±-]?\d[\d.,:/×]*(?:[–-]\d[\d.,:/×]*)?(?:,[–-])?$/u;
/** The first group of a number written in groups. The first number of a range may stand before it: 1 500–2 000. */
const DIGIT_GROUP_START = /^(?:[+−-]?|[\d.,]*\d[–-])\d{1,4}$/u;
const DIGIT_GROUP_NEXT = /^\d{2,3}(?:\D|$)/u;
const ORDINAL = /^\d{1,4}\.$/u;
const DAY_OR_MONTH = /^\d{1,2}\.$/u;
const YEAR_LIKE = /^(?:1\d{3}|20\d{2}|2100)$/u;
const SHORT_NUMBER = /^\d{1,4}$/u;
/** A well-formed Roman numeral, with or without the full stop of an ordinal. */
const ROMAN = /^(?=[IVXLCDM])M{0,3}(?:CM|CD|D?C{0,3})(?:XC|XL|L?X{0,3})(?:IX|IV|V?I{0,3})\.?$/u;
const INITIAL = /^\p{Lu}\.$/u;
const SHORT_ABBREVIATION = /^\p{L}{1,3}\.$/u;
const LOWER_SHORT_ABBREVIATION = /^\p{Ll}{1,3}\.$/u;
const CODE = /^\p{Lu}{2,6}$/u;
/** A capitalised word that is not all capitals: a name rather than text typed in capitals. */
const NAME = /^\p{Lu}\p{Ll}/u;
const HAS_UPPER = /\p{Lu}/u;
const DASH = /^[–—-]$/u;
const ELLIPSIS = /^(?:…|\.\.\.)$/u;
/** A spaced separator between two parts of a line, as in "napsala: Eva Vzorová | čte: Adam Vzor". */
const SEPARATOR = /^\|$/u;
const MATH_SIGN = /^[:×+−=]$/u;
const TRAILING_LIST = new Set(["atd.", "apod.", "atp.", "aj."]);

/** The word without the brackets and quotes that open it. */
function bare(word: string): string {
  return word.replace(OPENING, "");
}

/** The word without the punctuation that closes it. */
function core(word: string): string {
  return bare(word).replace(CLOSING, "");
}

function lower(word: string): string {
  return word.toLocaleLowerCase("cs");
}

/** Whether a number counts the word after it: a lower-case word that is not a preposition, a conjunction or a verb form. */
function counted(nextBare: string, nextCore: string): boolean {
  if (!/^\p{Ll}/u.test(nextBare)) return false;
  const word = lower(nextCore);
  return !(ONE_LETTER.has(word) || PREPOSITIONS.has(word) || SOMETIMES_PREPOSITIONS.has(word) || CONJUNCTIONS.has(word) || NOT_COUNTED.has(word));
}

/** Set when a bond was decided by the word before the pair, so the answer is not remembered for the pair alone. */
let readPrevious = false;

/** Whether the paragraph has just started a sentence: nothing before, or a word that ended one. */
function sentenceStart(previous: string | undefined): boolean {
  readPrevious = true;
  return previous === undefined || ENDS_SENTENCE.test(previous);
}

/**
 * Bonds already worked out, by word and next word. A story repeats the same pairs every time it is set again (each
 * size tried, each slide laid out, each keystroke), and the answer for a pair never changes.
 */
const REMEMBERED_PAIRS = 20_000;
const remembered: [Map<string, Map<string, Bond>>, Map<string, Map<string, Bond>>] = [new Map(), new Map()];
let rememberedCount = 0;

/**
 * How firmly `word` holds `next`, the word after it in the same paragraph. Both are plain words as typed (no
 * formatting marks, not upper-cased for display): units and names are told by their capitals. A word that closes a
 * clause or a sentence ("lese," "domů.") holds nothing unless it is an abbreviation or a number.
 */
export function bondAfter(word: string, next: string, options: BondOptions = {}): Bond {
  if (!word || !next) return "free";
  const cache = remembered[options.display ? 1 : 0];
  let byNext = cache.get(word);
  const known = byNext?.get(next);
  if (known !== undefined) return known;
  readPrevious = false;
  const bond = decideBond(word, next, options);
  if (!readPrevious) {
    if (rememberedCount >= REMEMBERED_PAIRS) {
      remembered[0].clear();
      remembered[1].clear();
      rememberedCount = 0;
      byNext = undefined;
    }
    if (!byNext) {
      byNext = new Map();
      cache.set(word, byNext);
    }
    byNext.set(next, bond);
    rememberedCount += 1;
  }
  return bond;
}

function decideBond(word: string, next: string, options: BondOptions): Bond {
  const first = bare(word);
  const firstLower = lower(first);
  const nextBare = bare(next);
  const nextCore = core(next);
  const nextNoStop = nextBare.replace(CLOSING_NO_STOP, "");

  // A spaced dash stays at the end of the upper line; a dash that opens direct speech goes with what follows.
  if (DASH.test(next)) return ENDS_SENTENCE.test(word) ? "free" : "tie";
  if (DASH.test(word)) return sentenceStart(options.previous) ? "tie" : "free";
  if (ELLIPSIS.test(next)) return ENDS_SENTENCE.test(word) ? "free" : "tie";
  if (ELLIPSIS.test(word)) return sentenceStart(options.previous) ? "tie" : "free";
  // A separator stays at the end of the upper line, as a spaced dash does, so no line starts with it.
  if (SEPARATOR.test(next)) return "tie";
  if (SEPARATOR.test(word)) return "free";

  if (ONE_LETTER.has(firstLower)) {
    // plán A selhal, díl V vyjde: a capital inside a clause names a thing and is no conjunction or preposition.
    // An A is read so after any lower-case word, a V or an I only after a noun that carries a number.
    if (word === "A" || word === "I" || word === "V") {
      readPrevious = true;
      const previous = options.previous;
      if (previous !== undefined && /\p{Ll}/u.test(previous) && bare(previous) === core(previous) && (word === "A" || NUMBERED_NOUNS.has(lower(core(previous))))) return "free";
    }
    return "tie";
  }

  // Scales and sums: 1 : 50 000, 3 × 200, 10 : 2 = 5.
  if (MATH_SIGN.test(next) && (/\d$/u.test(first) || UNITS.has(first))) return "tie";
  if (MATH_SIGN.test(word) && /^[+−-]?\d/u.test(nextBare)) return "tie";

  if (/^[+−-]?\d/u.test(nextBare) && (SIGN_BEFORE_NUMBER.has(first) || BEFORE_NUMBER.has(firstLower))) return "tie";
  if (INTRODUCING.has(firstLower)) return "tie";
  if (BEFORE_NAME.has(firstLower) && (HAS_UPPER.test(nextBare.charAt(0)) || BEFORE_NAME.has(lower(nextNoStop)))) return "tie";
  if (INITIAL.test(first) && HAS_UPPER.test(nextBare.charAt(0))) return "tie";
  // s. r. o., a. s., př. n. l.: the parts after the first are lower-case, which a new sentence is not.
  if (SHORT_ABBREVIATION.test(first) && LOWER_SHORT_ABBREVIATION.test(nextNoStop)) return "tie";
  // 1 020 m n. m.
  if (first === "m" && nextNoStop === "n.") return "tie";
  if (AFTER_NAME.has(lower(nextNoStop))) return "strong";

  if (NUMBER.test(first)) {
    // 10 000, 800 11 22 33 and +420 800 123 987 stay whole.
    if (DIGIT_GROUP_START.test(first) && DIGIT_GROUP_NEXT.test(nextBare)) return "tie";
    if (ORDINAL.test(first)) {
      // 13. 12. and 13. prosince never part; the year may leave them only when it must.
      if (DAY_OR_MONTH.test(first) && (/^\d/u.test(nextBare) || MONTHS.has(lower(nextCore)))) return "tie";
      // 8. kapitola, 5. pluk; a capital after an ordinal more likely starts a new sentence.
      return counted(nextBare, nextCore) ? "strong" : "free";
    }
    if (/[.,:]$/u.test(first)) return "free";
    // v roce 2019 s kamarády: a bare "s" after a whole number is the preposition far more often than seconds.
    // A decimal (9,58 s) and a closed clause (12 s.) are seconds. So is a bare s that ends the paragraph, which
    // the typesetter ties itself: only it knows where the paragraph ends.
    const preposition = nextBare === "s" && !/,\d/u.test(first);
    // 100 Kč, 5 km; a footnote star after the unit does not hide it, nor does what the price is for (299 Kč/měsíc).
    if (!preposition && (UNITS.has(nextNoStop.replace(/\*+$/u, "")) || UNITS.has(nextCore.replace(/\*+$/u, "")) || UNITS.has(nextCore.split("/")[0]))) return "tie";
    // A title set in capitals: 5 KM, 100 KČ.
    if (/^\p{Lu}{2,}$/u.test(nextCore) && UPPER_UNITS.has(nextCore)) return "tie";
    // 500 lidí, 365 dní. A lone year is followed by anything ("v roce 2024 jsme"), so it holds less; so does a
    // range that ends in a year (1990–2000).
    if (counted(nextBare, nextCore)) return YEAR_LIKE.test(first.replace(/^.*[–-]/u, "")) ? "weak" : "strong";
    return "free";
  }

  // 2 mil. Kč, 5 tis. km, also where the unit ends the sentence (2 mil. Kč.) or says what the sum is for
  // (2 mil. Kč/rok). A one-letter sign is left out: after "mil." an A or an s is more often the next word.
  if (/^(?:tis|mil|mld|bil)\.$/u.test(first)) {
    const unit = UNITS.has(nextNoStop) ? nextNoStop : nextCore.split("/")[0];
    if (UNITS.has(unit) && !/^\p{L}$/u.test(unit)) return "tie";
  }

  // 2 h 40 min: a unit between two numbers holds the second one.
  if (UNITS.has(first) && /^\d/u.test(nextBare)) {
    readPrevious = true;
    if (options.previous !== undefined && NUMBER.test(bare(options.previous))) return "strong";
  }

  // 16. ledna | 1972: the year may be parted from the month, but better not.
  if (MONTHS.has(lower(core(word))) && first === core(word) && YEAR_LIKE.test(nextCore)) return "weak";
  if (ROMAN.test(first) && first.endsWith(".") && first.length > 1 && /^\p{Ll}/u.test(nextBare)) return "strong";

  // Past this point a word that closes a clause holds nothing.
  if (first !== core(word)) return "free";

  // strana 2, v roce 1953, and a name with its number inside a sentence: Praha 5, Apollo 11.
  if (SHORT_NUMBER.test(nextCore) && (NUMBERED_NOUNS.has(firstLower) || (NAME.test(first) && !sentenceStart(options.previous)))) return "strong";
  // Karel IV., kapitola II.
  if (ROMAN.test(nextNoStop) && nextNoStop.replace(".", "").length <= 6 && (NUMBERED_NOUNS.has(firstLower) || NAME.test(first))) return "strong";
  if (PREPOSITIONS.has(firstLower)) return "strong";
  if (firstLower === "se" && SE_BEFORE.test(lower(nextBare))) return "strong";
  if (SOMETIMES_PREPOSITIONS.has(firstLower)) return "weak";
  if (options.display && CONJUNCTIONS.has(firstLower)) return "strong";
  // ČSN 01 6910, ISO 9001; FF UK holds less, since text typed in capitals is all such pairs.
  if (CODE.test(first)) {
    if (/^\d{1,5}$/u.test(nextCore)) return "strong";
    if (CODE.test(nextCore)) return "weak";
  }
  if (TRAILING_LIST.has(lower(nextNoStop))) return "weak";
  return "free";
}

/** True when the word may never end a line: a one-letter preposition or conjunction. */
export function isOneLetterWord(word: string): boolean {
  return ONE_LETTER.has(lower(bare(word)));
}

/** True when the word is a preposition of two or more letters. */
export function isPreposition(word: string): boolean {
  return PREPOSITIONS.has(lower(bare(word)));
}
