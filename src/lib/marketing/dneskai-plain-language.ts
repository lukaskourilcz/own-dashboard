/**
 * Plain language for DNESKAi (owner request, 2 December 2026): a post must read like a senior newsroom wrote it and
 * still be clear to a reader who does not work in technology. Three things carry that, all checked by code:
 *
 * 1. Every slide after the cover answers one fixed question and says which one in its label (`kicker`): what
 *    happened, why it matters, what it looks like in practice, what comes next. The reader always knows where they are.
 * 2. A slide holds little: a short headline, at most two short sentences under it.
 * 3. A technical term appears only with its explanation beside it, and at most one per slide.
 *
 * These checks are a soft gate: they send the first draft back with exact feedback, and the last attempt is accepted
 * even when a check still fails, so a topic that cannot avoid its terms is still published.
 */

/** The labels a slide may carry, by post kind. The model picks one per slide; code refuses any other text. */
export const DNESKAI_SLIDE_LABELS = {
  news: ["Co se stalo", "Proč na tom záleží", "V praxi", "Co bude dál", "Pojem"],
  education: ["Co to je", "K čemu to je", "Jak to funguje", "Jak začít", "Na co si dát pozor", "Pojem"],
} as const;
export type DneskaiPostKind = keyof typeof DNESKAI_SLIDE_LABELS;
export const DNESKAI_ALL_SLIDE_LABELS: readonly string[] = [...new Set([...DNESKAI_SLIDE_LABELS.news, ...DNESKAI_SLIDE_LABELS.education])];

/** The most a slide's body may hold and still be read in one look. */
export const DNESKAI_PLAIN_BODY_CHARS = 220;
export const DNESKAI_PLAIN_BODY_SENTENCES = 2;
/** The longest sentence a slide may carry, in words. */
export const DNESKAI_PLAIN_SENTENCE_WORDS = 22;
/** The longest sentence of a caption or a Threads post, in words. */
export const DNESKAI_PLAIN_CAPTION_SENTENCE_WORDS = 28;

/**
 * Terms a reader outside technology does not know. Each entry matches whole words, Czech endings included. Names of
 * products and companies are not here: a name is explained by the post itself. Words the style guide calls settled
 * (startup, AI, API is not one of them, chatbot, cloud, aplikace) are left out on purpose.
 */
const TERMS: ReadonlyArray<readonly [string, string]> = [
  ["API", "API"], ["SDK", "SDK"], ["CLI", "CLI"], ["IDE", "IDE"], ["YAML", "YAML"], ["JSON", "JSON"], ["SQL", "SQL"], ["REST", "REST"],
  ["GraphQL", "GraphQL"], ["gRPC", "gRPC"], ["WebSocket", "Web[Ss]ockety?"], ["HTTP", "HTTPS?"], ["LLM", "LLM"], ["RAG", "RAG"], ["MCP", "MCP"],
  ["GPU", "GPU"], ["CPU", "CPU"], ["CI/CD", "CI\\/CD"], ["SaaS", "SaaS"], ["UX", "UX"], ["UI", "UI"],
  ["endpoint", "endpoint\\p{L}*"], ["backend", "backend\\p{L}*"], ["frontend", "frontend\\p{L}*"], ["framework", "framework\\p{L}*"],
  ["repozitář", "repozitář\\p{L}*"], ["commit", "commit\\p{L}*"], ["deploy", "deploy\\p{L}*"], ["open-source", "open[- ]sourc\\p{L}*"],
  ["token", "token\\p{L}*"], ["benchmark", "benchmark\\p{L}*"], ["inference", "inferenc\\p{L}*"], ["fine-tuning", "fine[- ]tun\\p{L}*"],
  ["dataset", "dataset\\p{L}*"], ["prompt", "prompt\\p{L}*"], ["kontejner", "kontejner\\p{L}*"], ["latence", "latenc\\p{L}*"],
  ["runtime", "runtime\\p{L}*"], ["webhook", "webhook\\p{L}*"], ["middleware", "middleware"], ["pipeline", "pipelin\\p{L}*"],
  ["cron", "cron\\p{L}*"], ["terminál", "terminál\\p{L}*"], ["plugin", "plugin\\p{L}*"], ["rozšíření pg", "pg_\\p{L}+"],
  ["embedding", "embedding\\p{L}*"], ["kompilátor", "kompilátor\\p{L}*"], ["parametr modelu", "parametr\\p{L}* modelu"], ["open weights", "open weights"],
  ["kontextové okno", "kontextov\\p{L}+ ok\\p{L}+"], ["multimodální", "multimodáln\\p{L}*"], ["agentní", "agentn\\p{L}*"], ["workflow", "workflow\\p{L}*"],
];
const TERM_PATTERNS = TERMS.map(([name, source]) => [name, new RegExp(`(?<![\\p{L}\\p{N}_])(?:${source})(?![\\p{L}\\p{N}_])`, "u")] as const);

/** Words that open an explanation right beside a term: „API, tedy rozhraní, přes které…“. */
const GLOSS = /(?<![\p{L}])(?:tedy|neboli|čili|totiž|to znamená|což je|což jsou|znamená|jednoduše řečeno|zjednodušeně|lidsky řečeno|je to|jsou to|představte si)(?![\p{L}])|\(|:\s/iu;

/** The technical terms a text uses, each once, in the order of the list. */
export function dneskaiTechnicalTerms(text: string): string[] {
  const shown = text.replace(/\[\[|\]\]/gu, "");
  return TERM_PATTERNS.flatMap(([name, pattern]) => pattern.test(shown) ? [name] : []);
}

/** True when the text explains something in place (a gloss word, a bracket or a colon). */
export const dneskaiExplains = (text: string): boolean => GLOSS.test(text);

const sentences = (text: string) => text.replace(/\[\[|\]\]/gu, "").split(/(?<=[.!?…])\s+/u).map((part) => part.trim()).filter(Boolean);
const words = (sentence: string) => sentence.split(/\s+/u).filter((word) => /[\p{L}\p{N}]/u.test(word)).length;
/** The longest sentence of a text, in words. */
export const dneskaiLongestSentence = (text: string): number => Math.max(0, ...sentences(text).map(words));

export type DneskaiPlainIssue = { code: string; slide: number | null; field: string | null; detail: string };
type PlainSlide = { type: string; headline: string; body?: string | undefined; kicker?: string | undefined };
export type DneskaiPlainCopy = { format: "carousel" | "single-image"; caption: string; threads?: string | undefined; slides: readonly PlainSlide[] };

/**
 * What stands between this draft and a reader outside technology. `kind` picks the allowed labels. Details are
 * code-written and never quote the draft, as with every other check.
 */
export function dneskaiPlainLanguageIssues(copy: DneskaiPlainCopy, kind: DneskaiPostKind): DneskaiPlainIssue[] {
  const issues: DneskaiPlainIssue[] = [];
  const labels: readonly string[] = DNESKAI_SLIDE_LABELS[kind];
  const seen = new Set<string>();
  copy.slides.forEach((slide, index) => {
    if (slide.type === "split") {
      const label = slide.kicker?.trim() ?? "";
      if (!labels.includes(label)) issues.push({ code: "label-not-allowed", slide: index, field: "kicker", detail: `The kicker is the slide's label and must be exactly one of: ${labels.join(" | ")}.` });
      else if (seen.has(label)) issues.push({ code: "label-repeated", slide: index, field: "kicker", detail: "Each label is used once in a post; give this slide the next question the reader has." });
      seen.add(label);
    } else if (copy.format === "carousel" && index > 0 && slide.type === "figure") {
      issues.push({ code: "slide-without-label", slide: index, field: "type", detail: "Every slide after the first is of type split, so it can carry its label in kicker." });
    }
    const text = [slide.headline, slide.body ?? ""].join(" ");
    for (const [field, value] of [["headline", slide.headline], ["body", slide.body ?? ""]] as const) {
      if (!value) continue;
      const longest = dneskaiLongestSentence(value);
      if (longest > DNESKAI_PLAIN_SENTENCE_WORDS) issues.push({ code: "sentence-too-long", slide: index, field, detail: `A sentence here has ${longest} words; a slide sentence has at most ${DNESKAI_PLAIN_SENTENCE_WORDS}. Split it in two.` });
    }
    if (slide.body) {
      const shown = slide.body.trim();
      if (shown.length > DNESKAI_PLAIN_BODY_CHARS) issues.push({ code: "body-too-dense", slide: index, field: "body", detail: `The body has ${shown.length} characters; a slide is read in one look, so keep it under ${DNESKAI_PLAIN_BODY_CHARS}. Move the rest to the caption.` });
      else if (sentences(shown).length > DNESKAI_PLAIN_BODY_SENTENCES) issues.push({ code: "body-too-dense", slide: index, field: "body", detail: `The body has ${sentences(shown).length} sentences; keep at most ${DNESKAI_PLAIN_BODY_SENTENCES}.` });
    }
    const terms = dneskaiTechnicalTerms(text);
    if (terms.length > 1) issues.push({ code: "too-technical", slide: index, field: null, detail: `This slide uses ${terms.length} technical terms (${terms.join(", ")}). Keep at most one and say the rest in everyday words: what it does for a person, not what it is called.` });
    else if (terms.length === 1 && !dneskaiExplains(text)) issues.push({ code: "term-unexplained", slide: index, field: null, detail: `The term ${terms[0]} is not explained on this slide. Explain it right there in a few everyday words („…, tedy …“), or say the thing without the term.` });
  });
  for (const [field, value] of [["caption", copy.caption], ["threads", copy.threads ?? ""]] as const) {
    if (!value) continue;
    const longest = dneskaiLongestSentence(value);
    if (longest > DNESKAI_PLAIN_CAPTION_SENTENCE_WORDS) issues.push({ code: "sentence-too-long", slide: null, field, detail: `A sentence in the ${field} has ${longest} words; keep each under ${DNESKAI_PLAIN_CAPTION_SENTENCE_WORDS}.` });
    const terms = dneskaiTechnicalTerms(value);
    const limit = field === "threads" ? 1 : 3;
    if (terms.length > limit) issues.push({ code: "too-technical", slide: null, field, detail: `The ${field} uses ${terms.length} technical terms (${terms.join(", ")}); keep at most ${limit} and explain each where it first appears.` });
    else if (terms.length && !dneskaiExplains(value)) issues.push({ code: "term-unexplained", slide: null, field, detail: `The ${field} uses ${terms.join(", ")} without explaining it; explain it in a few everyday words or leave it out.` });
  }
  return issues;
}

/** Codes of this module, so the generator can tell a soft plain-language issue from a hard rule. */
export const DNESKAI_PLAIN_CODES: ReadonlySet<string> = new Set(["label-not-allowed", "label-repeated", "slide-without-label", "sentence-too-long", "body-too-dense", "too-technical", "term-unexplained"]);
