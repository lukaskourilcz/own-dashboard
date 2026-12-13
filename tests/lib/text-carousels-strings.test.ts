import { describe, expect, it } from "vitest";
import { textCarousels } from "@/lib/i18n/sections/text-carousels";

const { en, cs } = textCarousels;

describe("Design studio strings", () => {
  it("counts caption characters in the right form", () => {
    expect([0, 1, 2, 2200].map(en.editor.captionCount)).toEqual(["0 characters", "1 character", "2 characters", "2,200 characters"]);
    expect([0, 1, 2, 4, 5].map(cs.editor.captionCount)).toEqual(["0 znaků", "1 znak", "2 znaky", "4 znaky", "5 znaků"]);
    // Thousands are grouped as the language does it.
    expect(cs.editor.captionCount(2200)).toMatch(/^2\s200 znaků$/);
  });

  it("names a photo tile so the Czech label needs no declension", () => {
    expect(cs.library.choose("fotka 1")).toBe("Vybrat: fotka 1");
    expect(en.library.choose("photo 1")).toBe("Choose photo 1");
  });

  it("says which format matches the profile grid", () => {
    expect(en.create.formatHelp).toMatch(/^3:4 .*profile grid/);
    expect(cs.create.formatHelp).toMatch(/^3:4 .*mřížku profilu/);
  });
});
