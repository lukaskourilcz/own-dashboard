import { describe, expect, it } from "vitest";
import { extractPhotoKeywords, keywordsForSlide } from "@/lib/text-carousels/keywords";
import { DEFAULT_DECK_STYLE, type Deck } from "@/lib/text-carousels/model";
import { DEFAULT_PHOTO_QUERY, PEXELS_QUERY_MAX } from "@/lib/text-carousels/pexels";

describe("extractPhotoKeywords", () => {
  it("maps Czech and English visual topics to clean stock photography queries", () => {
    expect(extractPhotoKeywords("Ruské útoky zničily 13 milionů knih a malé nakladatelství")).toBe(
      "books editorial reading",
    );
    expect(extractPhotoKeywords("Jak OpenAI a Claude mění práci vývojářů v roce 2026")).toBe(
      "artificial intelligence technology software developer workspace",
    );
    expect(extractPhotoKeywords("Slow fashion a udržitelný styl bez plastu")).toBe(
      "minimal fashion editorial nature forest minimal",
    );
  });

  it("strips inline formatting and stopwords and stays within PEXELS_QUERY_MAX", () => {
    const query = extractPhotoKeywords("==Důležitý== **manifest** pro všechny, kteří milují astronomii a dalekohledy https://example.test");
    expect(query).toContain("astronomii");
    expect(query).not.toContain("https");
    expect(query.length).toBeLessThanOrEqual(PEXELS_QUERY_MAX);
  });

  it("returns fallback when text is empty or only stopwords", () => {
    expect(extractPhotoKeywords("")).toBe(DEFAULT_PHOTO_QUERY);
    expect(extractPhotoKeywords("a ale to je jen")).toBe(DEFAULT_PHOTO_QUERY);
    expect(extractPhotoKeywords("", "minimal dark")).toBe("minimal dark");
  });

  it("picks slide-specific keywords and falls back to the cover title", () => {
    const deck: Deck = {
      version: 1,
      format: "4:5",
      accent: "amber",
      bodySize: 36,
      style: DEFAULT_DECK_STYLE,
      photo: null,
      library: [],
      source: "",
      caption: "",
      slides: [
        { id: "c1", kind: "cover", title: "Noční vlak přes Prahu", subtitle: "" },
        { id: "t1", kind: "text", body: "Ranní káva v tiché kavárně před odjezdem.", quote: "", size: null, band: "center" },
        { id: "t2", kind: "text", body: "", quote: "", size: null, band: "center" },
      ],
    };

    expect(keywordsForSlide(deck.slides[1]!, deck)).toBe("coffee cafe aesthetic");
    expect(keywordsForSlide(deck.slides[2]!, deck)).toBe("european city architecture moody night city");
  });
});
