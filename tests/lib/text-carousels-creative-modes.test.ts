import { describe, expect, it } from "vitest";
import { applyCreativeMode, CREATIVE_MODE_LIST, CREATIVE_MODE_SPECS } from "@/lib/text-carousels/creative-modes";
import { DEFAULT_DECK_STYLE, DeckSchema, type Deck } from "@/lib/text-carousels/model";

const BASE_DECK: Deck = {
  version: 1,
  format: "4:5",
  accent: "amber",
  bodySize: 36,
  style: { ...DEFAULT_DECK_STYLE, handle: "@lukas" },
  photo: null,
  library: [],
  source: "Test story",
  caption: "",
  slides: [
    { id: "00000000-0000-4000-8000-000000000001", kind: "cover", title: "Hello World", subtitle: "Sub" },
    { id: "00000000-0000-4000-8000-000000000002", kind: "text", body: "First slide body", quote: "", size: null, band: "center" },
  ],
};

describe("creative carousel design modes", () => {
  it("defines 3 distinct creative modes with valid deck styles", () => {
    expect(CREATIVE_MODE_LIST.map((m) => m.id)).toEqual([
      "photo-story",
      "editorial-collage",
      "studio-bold",
    ]);
    for (const spec of CREATIVE_MODE_LIST) {
      const styled = applyCreativeMode(BASE_DECK, spec.id);
      expect(styled.creativeMode).toBe(spec.id);
      expect(styled.style.handle).toBe("@lukas");
      expect(DeckSchema.safeParse(styled).success).toBe(true);
    }
  });

  it("sets airy low-opacity bottom band for photo-story and warm cream red-accent card for editorial-collage", () => {
    const simple = applyCreativeMode(BASE_DECK, "photo-story");
    expect(simple.style.bandOpacity).toBeLessThan(0.5);
    expect(simple.slides[1]!.kind === "text" && simple.slides[1]!.band).toBe("bottom");

    const collage = applyCreativeMode(BASE_DECK, "editorial-collage");
    expect(collage.accent).toBe("red");
    expect(collage.style.bandColor).toBe("#faf7f2");
    expect(collage.style.markColor).toBe("#dc2626");
    expect(collage.style.textColor).toBe("#111111");

    const bold = applyCreativeMode(BASE_DECK, "studio-bold");
    expect(bold.style.titleFont).toBe(CREATIVE_MODE_SPECS["studio-bold"].style.titleFont);
    expect(bold.slides[1]!.kind === "text" && bold.slides[1]!.band).toBe("center");
  });
});
