/**
 * Czech rules for where a line may break, after the Internetová jazyková příručka of the Institute of the Czech
 * Language ("Zalomení řádků a nevhodné výrazy na jejich konci") and ČSN 01 6910. `bondAfter` says how strongly a
 * word holds the word after it:
 *
 * - `tie`: the two never part. One-letter prepositions and conjunctions (k, s, v, z, o, u, a, i), a number and its
 *   unit or sign (5 km, 20 %, 100 Kč), the groups of a number (10 000), the parts of a date (13. 12. 2026,
 *   13. prosince), a title or an initial and the name (Ing. Novák, J. Novák), abbreviations and what they
 *   introduce (tj., např., č. 5, s. r. o.), and a free-standing dash or ellipsis and the word before it.
 * - `strong`: a break here is a last resort. Prepositions of more than one letter (do, na, od, při, před, mezi).
 * - `weak`: a break here is better avoided. A number and the thing it counts (20 lidí), and words that are only
 *   sometimes prepositions (mimo, vedle, kolem).
 * - `free`: an ordinary space.
 */

export type Bond = "tie" | "strong" | "weak" | "free";

const OPENING = /^[„“"'‚‘«»(\[]+/u;
const CLOSING = /[.,;:!?…)\]“”"'‘»]+$/u;

const ONE_LETTER = new Set(["k", "s", "v", "z", "o", "u", "a", "i"]);

/** Words that are always prepositions. */
const PREPOSITIONS = new Set([
  "do", "na", "od", "po", "ve", "ze", "ke", "ku", "za", "ob",
  "pro", "při", "nad", "pod", "bez", "dle",
  "před", "přes", "mezi", "vůči", "skrz", "skrze", "kromě", "podle", "kvůli", "podél", "oproti", "naproti",
  "nade", "pode", "přede", "beze", "ode", "zpod", "zpoza", "ohledně", "včetně", "namísto", "uprostřed", "uvnitř",
]);

/** Words that are prepositions only some of the time (also adverbs, nouns or particles). */
const SOMETIMES_PREPOSITIONS = new Set(["mimo", "vedle", "kolem", "okolo", "během", "díky", "proti", "místo", "blízko", "poblíž", "pomocí"]);

/** "se" is a preposition before these beginnings (se sestrou, se mnou, se všemi); elsewhere it is the reflexive. */
const SE_BEFORE = /^(?:[sšzž]|mn|vš|ps|lv|dv|tř|čt|vz|lž|rt|kt|dn|ct|jm|hř)/u;

/** Abbreviations that introduce the next word and stay with it. */
const LEADING_ABBREVIATIONS = new Set([
  "tj.", "tzv.", "např.", "č.", "čís.", "str.", "s.", "sv.", "p.", "pí", "sl.", "pozn.", "obr.", "tab.", "odst.", "čl.", "kap.", "roč.", "r.", "tel.", "cca", "viz", "srov.", "resp.",
  // Titles and ranks before a name.
  "ing.", "mgr.", "bc.", "dr.", "mudr.", "judr.", "phdr.", "rndr.", "paeddr.", "mvdr.", "mddr.", "pharmdr.", "thdr.", "mga.", "bca.", "doc.", "prof.", "arch.", "plk.", "kpt.", "gen.", "mjr.", "por.", "npor.", "pplk.",
]);

/** Titles written after a name. */
const TRAILING_TITLES = new Set(["ph.d.", "csc.", "drsc.", "mba", "dis.", "ll.m."]);

/** Unit signs and abbreviations that follow a number. */
const UNITS = new Set([
  "mm", "cm", "dm", "m", "km", "m²", "m³", "km²", "ha",
  "mg", "g", "dkg", "dag", "kg", "t",
  "ml", "cl", "dl", "l", "hl",
  "ms", "s", "min", "h", "hod",
  "Kč", "Kčs", "€", "$", "£", "USD", "EUR", "CZK", "hal",
  "%", "‰", "°", "°C", "°F",
  "Hz", "kHz", "MHz", "GHz", "W", "kW", "MW", "kWh", "V", "mA", "kB", "MB", "GB", "TB", "px", "pt", "dpi", "fps",
  "ks", "tis", "mil", "mld", "bil", "km/h", "m/s",
]);

const MONTHS = new Set(["ledna", "února", "března", "dubna", "května", "června", "července", "srpna", "září", "října", "listopadu", "prosince"]);

const NUMBER = /^[+−–-]?\d[\d.,:/×x]*$/u;
const DIGITS = /^\d+$/u;
const ORDINAL = /^\d{1,4}\.$/u;
const DAY_OR_MONTH = /^\d{1,2}\.$/u;
const INITIAL = /^\p{Lu}\.$/u;
const SHORT_ABBREVIATION = /^\p{L}{1,2}\.$/u;
const LONE_MARK = /^(?:[–—-]|…|\.\.\.)$/u;
const SIGN_BEFORE_NUMBER = new Set(["§", "#", "№", "č."]);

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

/**
 * How strongly `word` holds `next`, the word after it on the same paragraph (plain text, no formatting marks). A
 * word that ends a sentence or a clause (a comma, a full stop) holds nothing unless it is an abbreviation.
 */
export function bondAfter(word: string, next: string): Bond {
  if (!word || !next) return "free";
  if (LONE_MARK.test(next)) return "tie";
  const first = bare(word);
  const firstLower = lower(first);
  const nextBare = bare(next);
  const nextCore = core(next);

  if (ONE_LETTER.has(firstLower)) return "tie";
  if (SIGN_BEFORE_NUMBER.has(firstLower) && /^\d/u.test(nextBare)) return "tie";
  if (LEADING_ABBREVIATIONS.has(firstLower)) return "tie";
  if (INITIAL.test(first) && /^\p{Lu}/u.test(nextBare)) return "tie";
  if (SHORT_ABBREVIATION.test(first) && SHORT_ABBREVIATION.test(nextBare.replace(/[,;:!?)\]“”"]+$/u, ""))) return "tie";
  if (TRAILING_TITLES.has(lower(nextBare).replace(/[,;:!?)\]“”"]+$/u, ""))) return "strong";

  if (NUMBER.test(first)) {
    // 10 000 and 13. 12. 2026 stay whole; so does 13. prosince.
    if (DIGITS.test(first) && /^\d{3}(?:\D|$)/u.test(nextBare)) return "tie";
    if (ORDINAL.test(first)) {
      if (DAY_OR_MONTH.test(first) && (/^\d/u.test(nextBare) || MONTHS.has(lower(nextCore)))) return "tie";
      // 2. kapitola, 10. ročník: an ordinal and its noun.
      return /^\p{Ll}/u.test(nextBare) ? "weak" : "free";
    }
    if (/[.,:]$/u.test(first)) return "free";
    if (UNITS.has(nextCore)) return "tie";
    if (/^\p{Ll}/u.test(nextBare)) return nextCore.length <= 3 ? "strong" : "weak";
    return "free";
  }

  // Past this point a word that closes a clause ("lese," "domů.") holds nothing.
  if (first !== core(word)) return "free";
  if (PREPOSITIONS.has(firstLower)) return "strong";
  if (firstLower === "se" && SE_BEFORE.test(lower(nextBare))) return "strong";
  if (SOMETIMES_PREPOSITIONS.has(firstLower)) return "weak";
  return "free";
}

/** True when the word may not end a line by the binding rule: a one-letter preposition or conjunction. */
export function isOneLetterWord(word: string): boolean {
  return ONE_LETTER.has(lower(bare(word)));
}
