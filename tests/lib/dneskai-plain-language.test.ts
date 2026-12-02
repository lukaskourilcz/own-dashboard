import { describe, expect, it } from "vitest";
import { DNESKAI_PLAIN_BODY_CHARS, dneskaiPlainLanguageIssues, dneskaiTechnicalTerms, type DneskaiPlainCopy } from "@/lib/marketing/dneskai-plain-language";
import { dneskaiThreadsTwin } from "@/lib/marketing/dneskai-threads";
import { validCopy } from "./marketing-dneskai-generation-fixture";

const copy = (slides: DneskaiPlainCopy["slides"], rest: Partial<DneskaiPlainCopy> = {}): DneskaiPlainCopy =>
  ({ format: "carousel", caption: "Firma oznámila novou funkci. Lidem ušetří čas při úpravě fotek.", slides, ...rest });
const codes = (value: DneskaiPlainCopy) => dneskaiPlainLanguageIssues(value).map((issue) => `${issue.code}@${issue.slide ?? issue.field}`);
const cover = { type: "cover-photo", headline: "Lightroom na mobilu otevře zavřené oči jedním klepnutím" };

describe("DNESKAi plain language (2 December 2026)", () => {
  it("passes a post whose slides carry their labels, short bodies and everyday words", () => {
    expect(codes(copy([cover,
      { type: "split", kicker: "Co se stalo", headline: "Adobe přidalo do Lightroomu funkci Open Eyes", body: "Aplikace sama najde zavřené oči a nabídne úpravu." },
      { type: "split", kicker: "Proč na tom záleží", headline: "Zkaženou skupinovou fotku už nemusíte mazat" },
    ]))).toEqual([]);
  });
  it("passes the generation fixture, so the hard gates stay the only reason its tests retry", () => {
    const pictures = { hero: { sha256: "a".repeat(64) }, figure: { sha256: "b".repeat(64) }, post: { sha256: "c".repeat(64) } } as never;
    expect(dneskaiPlainLanguageIssues(validCopy(pictures))).toEqual([]);
  });
  it("refuses a label that is not one of the fixed questions, and a label used twice", () => {
    expect(codes(copy([cover,
      { type: "split", kicker: "Principy", headline: "Kolekce leží ve složkách vedle projektu" },
      { type: "split", kicker: "V praxi", headline: "Tým je schvaluje stejně jako ostatní změny" },
      { type: "split", kicker: "V praxi", headline: "Nic se neposílá na cizí servery" },
    ]))).toEqual(["label-not-allowed@1", "label-repeated@3"]);
  });
  it("finds technical terms as whole words, Czech endings included, and ignores key-word marks", () => {
    expect(dneskaiTechnicalTerms("Podporuje [[REST, GraphQL, gRPC]] i Websocket a běží v IDE či terminálu.")).toEqual(["IDE", "REST", "GraphQL", "gRPC", "WebSocket", "terminál"]);
    expect(dneskaiTechnicalTerms("Kapitán restauroval starou loď a tokeny nepotřeboval.")).toEqual(["token"]);
    expect(dneskaiTechnicalTerms("Startup nabízí chatbota v cloudu.")).toEqual([]);
  });
  it("allows one term when the slide explains it and refuses it bare, or two at once", () => {
    const slide = (headline: string, body?: string) => copy([cover, { type: "split", kicker: "Pojem", headline, ...(body ? { body } : {}) }]);
    expect(codes(slide("API, tedy rozhraní, přes které si programy posílají data"))).toEqual([]);
    expect(codes(slide("Firma otevřela své API všem vývojářům"))).toEqual(["term-unexplained@1"]);
    expect(codes(slide("Podporuje REST i GraphQL, tedy dva běžné způsoby"))).toEqual(["too-technical@1"]);
  });
  it("keeps a slide to two short sentences", () => {
    const long = "Aplikace nejdřív projde celou fotografii a najde na ní všechny obličeje a potom u každého z nich zvlášť posoudí jestli má oči otevřené nebo zavřené a nabídne úpravu.";
    expect(codes(copy([cover, { type: "split", kicker: "Co se stalo", headline: "Funkce pracuje sama", body: long }]))).toEqual(["sentence-too-long@1"]);
    expect(codes(copy([cover, { type: "split", kicker: "Co se stalo", headline: "Funkce pracuje sama", body: "Jedna věta. Druhá věta. Třetí věta." }]))).toEqual(["body-too-dense@1"]);
    expect(codes(copy([cover, { type: "split", kicker: "Co se stalo", headline: "Funkce pracuje sama", body: `${"Krátká slova tu jsou. ".repeat(12)}`.trim().slice(0, DNESKAI_PLAIN_BODY_CHARS + 20) }]))).toContain("body-too-dense@1");
  });
  it("holds the caption and the Threads text to the same words", () => {
    expect(codes(copy([cover], { threads: "Nový nástroj má API i SDK pro vývojáře." }))).toEqual(["too-technical@threads"]);
    expect(codes(copy([cover], { caption: "Firma zveřejnila benchmark svého modelu." }))).toEqual(["term-unexplained@caption"]);
  });
});

describe("Threads text of its own (marketing-copy/9)", () => {
  const revision = (deck: Record<string, unknown>) => ({
    schemaVersion: "marketing-content/2", brand: "dneskai", title: "Lightroom otevře zavřené oči", caption: "První odstavec popisku.\n\nDruhý odstavec.\n\n#dneskai #ai",
    format: "carousel", sources: [{ sourceId: "s", sourceRevision: "1", contentHash: "a".repeat(64) }], knowledgeIds: [],
    assets: [1, 2].map((n) => ({ url: `https://example.supabase.co/storage/v1/object/sign/marketing-assets/${n}.jpg`, sha256: String(n).repeat(64), mimeType: "image/jpeg", width: 1080, height: 1350, alt: `Slide ${n}` })),
    account: { id: "1", platform: "instagram", handle: "dneskai" }, scheduledAt: "2026-12-03T07:00:00.000Z", timeZone: "Europe/Prague", templateVersion: "t", promptVersion: "p", model: "m", traceId: null,
    deck: { schemaVersion: "dneskai-slides/1", format: "carousel", slides: [
      { type: "cover-photo", headline: "Titulek", images: [{ slot: "image-1", assetSha256: "1".repeat(64) }], alt: "Titulní slide." },
      { type: "split", kicker: "Co se stalo", headline: "Druhý", images: [{ slot: "image-1", assetSha256: "2".repeat(64) }], alt: "Druhý slide." }], ...deck },
  }) as never;
  const account = { remote_account_id: "2", handle: "dneskai" };
  it("uses the deck's Threads text, and the caption's first paragraph for an older post", () => {
    try {
      expect(dneskaiThreadsTwin(revision({ threads: "Lightroom umí otevřít zavřené oči. Zkažená fotka se dá zachránit jedním klepnutím." }), account).caption).toBe("Lightroom umí otevřít zavřené oči. Zkažená fotka se dá zachránit jedním klepnutím.");
      expect(dneskaiThreadsTwin(revision({}), account).caption).toBe("První odstavec popisku.");
    } catch (error) { throw new Error(`fixture: ${(error as Error).message.slice(0, 600)}`); }
  });
});
