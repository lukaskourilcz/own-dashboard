import { describe, expect, it } from "vitest";
import { textCarousels } from "@/lib/i18n/sections/text-carousels";
import { CLOSING_LOGO_PLACES, COVER_LOGO_PLACES, INSTANT_INKS, INSTANT_SHAPES, INSTANT_SIZES, LOGO_INKS, TEXT_LOGO_PLACES } from "@/lib/text-carousels/model";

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

  it("counts the instant photos that still fit in the right Czech form", () => {
    expect([0, 1, 2].map(en.instants.left)).toEqual(["0 more fit", "1 more fits", "2 more fit"]);
    expect([0, 1, 2, 3].map(cs.instants.left)).toEqual(["Vejde se ještě 0 fotek", "Vejde se ještě 1 fotka", "Vejdou se ještě 2 fotky", "Vejdou se ještě 3 fotky"]);
    expect(cs.instants.full(3)).toBe("Úvod pojme nejvýš 3 instantní fotky.");
    expect(en.instants.addedSome(2, 4)).toBe("2 of 4 went on the cover. The others are in this carousel's photos.");
    expect(cs.instants.addedSome(1, 3)).toBe("Na úvod se vešla 1 fotka. Ostatní najdeš ve fotkách karuselu.");
    expect(cs.instants.addedSome(2, 4)).toBe("Na úvod se vešly 2 fotky. Ostatní najdeš ve fotkách karuselu.");
  });

  it("writes the logo contrast with one decimal, a comma in Czech", () => {
    expect(en.editor.logoWarnings.contrast("white", 2.14)).toBe("The white logo is hard to see here (contrast 2.1:1). Try black or Auto.");
    expect(en.editor.logoWarnings.contrast("black", 1.96)).toBe("The black logo is hard to see here (contrast 2.0:1). Try white or Auto.");
    expect(cs.editor.logoWarnings.contrast("white", 2.14)).toBe("Bílé logo je tu špatně vidět (kontrast 2,1 : 1). Zkus černé nebo Automaticky.");
    expect(cs.editor.logoWarnings.contrast("black", 1.5)).toBe("Černé logo je tu špatně vidět (kontrast 1,5 : 1). Zkus bílé nebo Automaticky.");
  });

  it("names one slide or several when a frame photo or the logo is missing", () => {
    expect(en.instants.photosMissing([1])).toBe("An instant photo of slide 1 could not be loaded, so the pictures were not prepared.");
    expect(cs.instants.photosMissing([1, 4])).toBe("Instantní fotky slidů 1, 4 se nepodařilo načíst, takže obrázky nejsou připravené.");
    expect(en.logo.missing([2, 5])).toBe("The logo of slides 2, 5 could not be loaded, so the pictures were not prepared.");
    expect(cs.logo.missing([5])).toBe("Logo slidu 5 se nepodařilo načíst, takže obrázky nejsou připravené.");
  });

  it("has a label for every frame shape, ink, size, logo colour and place in both languages", () => {
    for (const strings of [en, cs]) {
      expect(INSTANT_SHAPES.map((shape) => strings.instants.shapes[shape]).every(Boolean)).toBe(true);
      expect(INSTANT_INKS.map((ink) => strings.instants.inks[ink]).every(Boolean)).toBe(true);
      expect(INSTANT_SIZES.map((size) => strings.instants.sizes[size]).every(Boolean)).toBe(true);
      expect(LOGO_INKS.map((ink) => strings.logo.inks[ink]).every(Boolean)).toBe(true);
      const places = new Set<string>([...COVER_LOGO_PLACES, ...TEXT_LOGO_PLACES, ...CLOSING_LOGO_PLACES]);
      expect(Object.keys(strings.logo.places).sort()).toEqual([...places].sort());
    }
  });

  it("writes the new strings without dashes, in both languages", () => {
    // A function's source holds its template text, so it is checked as written.
    const texts = (value: unknown): string[] => {
      if (typeof value === "string") return [value];
      if (typeof value === "function") return [value.toString()];
      if (value && typeof value === "object") return Object.values(value).flatMap(texts);
      return [];
    };
    for (const strings of [en, cs]) {
      const all = [strings.instants, strings.logo, strings.editor.instantWarnings, strings.editor.logoWarnings].flatMap(texts);
      expect(all.length).toBeGreaterThan(80);
      expect(all.filter((text) => /[\u2013\u2014]/u.test(text))).toEqual([]);
    }
  });
});
