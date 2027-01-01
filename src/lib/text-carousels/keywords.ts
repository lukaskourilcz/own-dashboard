import { plainText } from "./inline";
import { slideText, type Deck, type Slide } from "./model";
import { DEFAULT_PHOTO_QUERY, PEXELS_QUERY_MAX } from "./pexels";

/**
 * Extracts high-signal stock/AI photo search keywords from Czech or English slide text.
 * Mirrors DNESKAi's `dneskaiStockQuery` approach: recognizes known entities and visual themes first
 * (translating common Czech topics into English stock-friendly terms), then falls back to the
 * strongest non-stopword terms from the text. Pure and safe to call on client or server.
 */

interface TopicRule {
  match: RegExp;
  query: string;
}

const TOPIC_RULES: readonly TopicRule[] = [
  // Tech & AI brands (shared with DNESKAi press-kit vocabulary; matched on diacritic-folded text)
  { match: /\b(openai|chatgpt|anthropic|claude|gemini|deepmind|nvidia|mistral|grok|llm|umel[aey]\w*\s+inteligenc\w*|ai\s+agent\w*)\b/i, query: "artificial intelligence technology" },
  { match: /\b(programov\w*|kod\w*|vyvojar\w*|software|developer|coding|typescript|react|python|startup|saas)\b/i, query: "software developer workspace" },
  // Books, editorial, writing & journalism
  { match: /\b(knih\w*|knizn\w*|nakladatel\w*|ctenar\w*|cteni|svazk\w*|literatur\w*|casopis\w*|novin\w*|book\w*|reading|library)\b/i, query: "books editorial reading" },
  // Fashion & lifestyle (Instagram photo-story)
  { match: /\b(mod[aeyu]\w*|obleceni\w*|styl\w*|fashion|outfit|slow\s+fashion|saty|design\w*)\b/i, query: "minimal fashion editorial" },
  // City, Prague, architecture & night mood
  { match: /\b(prah\w*|mest\w*|ulic\w*|architektur\w*|budov\w*|city|urban|prague|street)\b/i, query: "european city architecture" },
  { match: /\b(noc\w*|vecer\w*|tma|night|midnight|neon)\b/i, query: "moody night city" },
  // Travel, trains & movement
  { match: /\b(vlak\w*|nadraz\w*|cest\w*|letadl\w*|train|travel|journey|railway)\b/i, query: "train travel atmospheric" },
  // Coffee, cafe & work
  { match: /\b(kav[aeyu]\w*|kavarn\w*|espresso|coffee|cafe|morning)\b/i, query: "coffee cafe aesthetic" },
  { match: /\b(prac\w*|karier\w*|pohovor\w*|kancelar\w*|tym\w*|career|office|workspace|meeting|hiring)\b/i, query: "modern workspace office" },
  // Business, finance & money
  { match: /\b(peniz\w*|financ\w*|investic\w*|byznys\w*|trh\w*|firm\w*|business|finance|money|growth)\b/i, query: "minimal business finance" },
  // Nature, forest, mountains & sustainability
  { match: /\b(prirod\w*|les\w*|hor\w*|ekolog\w*|plast\w*|udrziteln\w*|nature|forest|mountain|green|sustainab\w*)\b/i, query: "nature forest minimal" },
  // Creativity, studio, camera & art
  { match: /\b(fotk\w*|foto\w*|kamer\w*|studi\w*|umen\w*|kreativ\w*|photo|camera|studio|creative|art)\b/i, query: "creative photography studio" },
  // Psychology, mind & focus
  { match: /\b(mysl\w*|mozek|soustred\w*|navyk\w*|stres\w*|spank\w*|mind|focus|habit|wellness|calm)\b/i, query: "calm minimalist reflection" },
];

const STOPWORDS = new Set([
  // Czech
  "a", "aby", "ale", "ani", "ano", "asi", "až", "bez", "bude", "budou", "byl", "byla", "byli", "bylo", "být",
  "co", "což", "cz", "dál", "dále", "dnes", "do", "ho", "i", "jak", "jako", "je", "jeden", "jedna", "jedno",
  "jeho", "její", "jejich", "jen", "ještě", "ji", "jinak", "již", "jsem", "jsi", "jsme", "jsou", "jste",
  "k", "kam", "kde", "kdo", "kdy", "když", "ke", "která", "které", "který", "kteří", "ku",
  "lze", "má", "mají", "mám", "máme", "máš", "mezi", "mi", "mít", "mně", "mnou", "moc", "mohl", "mohla",
  "může", "můžete", "můj", "na", "nad", "nám", "námi", "nás", "náš", "ne", "nebo", "než", "nic", "ním",
  "ní", "no", "nové", "nový", "o", "od", "ode", "on", "ona", "oni", "ono", "pak", "po", "pod", "podle",
  "pokud", "pouze", "prý", "pro", "proč", "proto", "protože", "před", "přes", "při", "s", "se", "si", "sice",
  "snad", "své", "svůj", "ta", "tady", "tak", "také", "taky", "tam", "tato", "tebe", "teď", "tedy", "ten",
  "tento", "ti", "tím", "to", "toho", "tohle", "tom", "tomu", "tu", "tuto", "tvé", "tvůj", "ty", "u", "už",
  "v", "vám", "vás", "váš", "ve", "velmi", "více", "však", "vše", "všechny", "vy", "z", "za", "zda", "zde",
  "ze", "zpět", "že", "žádné", "žádný",
  // English
  "the", "and", "for", "that", "this", "with", "from", "your", "have", "has", "had", "are", "was", "were",
  "been", "being", "will", "would", "could", "should", "can", "not", "but", "what", "when", "where", "which",
  "who", "why", "how", "all", "any", "both", "each", "more", "most", "other", "some", "such", "than", "too",
  "very", "just", "into", "over", "after", "before", "about", "above", "below", "between", "through", "during",
  "our", "out", "off", "you", "they", "them", "their", "its", "his", "her", "she", "him", "there", "here",
]);

function stripFormatting(raw: string): string {
  return plainText(raw)
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/[^\p{L}\p{N}\s-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function foldDiacritics(raw: string): string {
  return raw.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

/**
 * Extracts a concise, high-signal photo search query (<= 80 chars) from arbitrary slide/story text.
 */
export function extractPhotoKeywords(text: string, fallback = DEFAULT_PHOTO_QUERY): string {
  const cleaned = stripFormatting(text);
  if (!cleaned) return fallback;
  const folded = foldDiacritics(cleaned);

  // 1. Check curated visual topic rules (maps Czech & English concepts to strong stock photography queries)
  const matchedTopics: string[] = [];
  for (const rule of TOPIC_RULES) {
    if (rule.match.test(folded)) {
      matchedTopics.push(rule.query);
      if (matchedTopics.length >= 2) break;
    }
  }
  if (matchedTopics.length > 0) {
    const joined = matchedTopics.join(" ").replace(/\s+/g, " ").trim();
    return joined.slice(0, PEXELS_QUERY_MAX).trim();
  }

  // 2. Fallback: take the strongest non-stopword tokens (preferring longer/capitalized words)
  const tokens = cleaned
    .split(/\s+/)
    .map((word) => word.replace(/^-+|-+$/g, ""))
    .filter((word) => word.length >= 3 && !/^\d+$/.test(word) && !STOPWORDS.has(word.toLowerCase()));

  const unique: string[] = [];
  const seen = new Set<string>();
  for (const token of tokens) {
    const key = token.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(token);
    if (unique.length >= 4) break;
  }

  if (unique.length === 0) return fallback;
  return unique.join(" ").slice(0, PEXELS_QUERY_MAX).trim();
}

/**
 * Returns the best photo search query for a specific slide inside a deck,
 * falling back to the cover title when the slide itself has very little text.
 */
export function keywordsForSlide(slide: Slide, deck: Deck, manualFallback?: string): string {
  const own = slideText(slide).trim();
  const cover = deck.slides.find((item) => item.kind === "cover");
  const coverFallback = cover ? extractPhotoKeywords(slideText(cover), manualFallback || DEFAULT_PHOTO_QUERY) : (manualFallback || DEFAULT_PHOTO_QUERY);
  if (!own) return coverFallback;
  return extractPhotoKeywords(own, coverFallback);
}
