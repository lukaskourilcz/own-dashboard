/**
 * Career tracks (owner request, 14 December 2026): every Dev jobs offer belongs to one of three tracks, the same
 * three roles his CV versions and universal cover letters cover. Backend roles belong to Fullstack.
 */

export const OFFER_TRACKS = ["fullstack", "frontend", "ai"] as const;
export type OfferTrack = (typeof OFFER_TRACKS)[number];

export const DEFAULT_TRACK: OfferTrack = "fullstack";

export const isOfferTrack = (value: unknown): value is OfferTrack =>
  typeof value === "string" && (OFFER_TRACKS as readonly string[]).includes(value);

/**
 * Lower case without diacritics, with single spaces and with typographic hyphens and dashes as "-", so "Vývojář" and
 * "vyvojar" read the same, and so do a non-breaking hyphen and a plain one.
 */
const fold = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ")
  .replace(/[\u2010-\u2015\u2212]/g, "-");

/**
 * AI that only says how the work is done ("AI-assisted engineering", "AI-first development", "with AI tools") or
 * where ("AI products", "an AI startup", "do AI firmy", a .ai domain). It does not make a role an AI role when the
 * title names another role, such as Frontend.
 */
const AI_WAY_OF_WORKING = [
  /\bai[- ]?(?:assisted|first|augmented|enabled|driven|powered|supported|native|aware|savvy)\b/g,
  /\b(?:with|using|via) ai\b/g,
  /\bai (?:tools?|tooling|coding|copilots?|pair[- ]programming)\b/g,
  /\b(?:s|se|pomoci|s vyuzitim|vyuzivajici) ai\b/g,
  /\bai (?:products|company|startup\w*|firm\w*|spolecnost\w*)\b/g,
  /\b[a-z0-9-]+\.ai\b/g,
];

/** Words that make a title an AI role. */
const AI_ROLE = [
  /\bai\b/,
  /\bgen ?ai\b/,
  /\bml\b/,
  /\bmlops\b/,
  /\bllms?\b/,
  /\bnlp\b/,
  /\bagent(?:s|i|u|y|ni|nich|ic)?\b/,
  /\bforward[- ]deployed\b/,
  /\bmachine[- ]learning\b/,
  /\bdeep[- ]learning\b/,
  /\bumel\w* inteligenc/,
  /\bstrojov\w* uceni/,
  /\bllmops\b/,
  /\bprompt engineer/,
  /\bdata scien/,
  /\bcomputer vision\b/,
];

const FULLSTACK_ROLE = /\bfull[- ]?stack/;

const FRONTEND_WORD = /\bfront[- ]?end/;

const FRONTEND_ROLE = [
  FRONTEND_WORD,
  /\breact(?:\.?js)?\b/,
  /\bvue(?:\.?js)?\b/,
  /\bangular\b/,
  /\bnext\.?js\b/,
  /\bnuxt(?:\.?js)?\b/,
  /\bsvelte\b/,
  /\bui(?:\/ux)? (?:developer|engineer|vyvojar|programator)/,
  /\bkoder/,
];

/** Backend words. Next to React or Vue they make a fullstack role, unless the title says frontend. */
const BACKEND_STACK = [
  /\bback[- ]?end/,
  /\bnode(?:\.?js)?\b/,
  /\bnest(?:\.?js)?\b/,
  /\bjava\b/,
  /\.net\b/,
  /\bphp\b/,
  /\bpython\b/,
  /\bgolang\b/,
  /\bruby\b/,
];

/** Role words that say what the role is when AI only describes the way of working. */
const OTHER_ROLE = [FULLSTACK_ROLE, ...FRONTEND_ROLE, ...BACKEND_STACK];

const test = (patterns: readonly RegExp[], text: string) => patterns.some((pattern) => pattern.test(text));

/**
 * The track of a job title: AI when the title names an AI role (AI, ML, LLM, agents, forward deployed, machine
 * learning, data science, umělá inteligence, strojové učení), else Fullstack when it says full stack, else Frontend
 * for frontend, React, Vue, Angular, Next.js, Nuxt, UI developer or kodér (Fullstack when a framework comes with a
 * backend stack such as Node and the title does not say frontend), else Fullstack (backend, software engineer, product
 * engineer and anything else). AI that only describes the way of working or the employer counts as AI only when the
 * title names no other role.
 */
export function titleTrack(title: string): OfferTrack {
  const text = fold(title);
  const withoutWayOfWorking = AI_WAY_OF_WORKING.reduce((value, pattern) => value.replace(pattern, " "), text);
  const workingWithAi = withoutWayOfWorking !== text;
  if (test(AI_ROLE, withoutWayOfWorking)) return "ai";
  if (workingWithAi && !test(OTHER_ROLE, withoutWayOfWorking)) return "ai";
  if (FULLSTACK_ROLE.test(withoutWayOfWorking)) return "fullstack";
  if (test(FRONTEND_ROLE, withoutWayOfWorking)) {
    return !FRONTEND_WORD.test(withoutWayOfWorking) && test(BACKEND_STACK, withoutWayOfWorking) ? "fullstack" : "frontend";
  }
  return DEFAULT_TRACK;
}

/** An offer's track: the stored one when the owner or an agent set it, else the one its title gives. */
export function offerTrack(offer: { title: string; track?: string | null }): OfferTrack {
  return isOfferTrack(offer.track) ? offer.track : titleTrack(offer.title);
}

/** How many of the offers each track holds. */
export function trackCounts(offers: readonly { title: string; track?: string | null }[]): Record<OfferTrack, number> {
  const counts: Record<OfferTrack, number> = { fullstack: 0, frontend: 0, ai: 0 };
  for (const offer of offers) counts[offerTrack(offer)] += 1;
  return counts;
}

/** The offers of one track, in the order they came. */
export function offersOfTrack<T extends { title: string; track?: string | null }>(offers: readonly T[], track: OfferTrack): T[] {
  return offers.filter((offer) => offerTrack(offer) === track);
}
