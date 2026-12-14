import { describe, expect, it } from "vitest";
import { cvStrings } from "@/lib/i18n/sections/cv";
import { cvEditorStrings } from "@/lib/i18n/sections/cv-editor";

/** Every leaf as text: functions are called with sample arguments. */
function leaves(value: unknown, path = ""): [string, string][] {
  if (typeof value === "string") return [[path, value]];
  if (typeof value === "function") return [[path, String((value as (...args: unknown[]) => unknown)("Example", 2, 3))]];
  if (value && typeof value === "object") return Object.entries(value).flatMap(([key, entry]) => leaves(entry, path ? `${path}.${key}` : key));
  return [];
}

describe("CV strings", () => {
  for (const [name, strings] of [["cv", cvStrings], ["cv-editor", cvEditorStrings]] as const) {
    it(`${name}: English and Czech have the same keys and no dashes`, () => {
      const en = leaves(strings.en);
      const cs = leaves(strings.cs);
      expect(cs.map(([path]) => path)).toEqual(en.map(([path]) => path));
      for (const [path, text] of [...en, ...cs]) {
        expect(text, path).not.toMatch(/[–—]/);
        expect(text.trim(), path).not.toBe("");
      }
    });
  }

  it("counts Czech lines with the right plural", () => {
    expect(cvEditorStrings.cs.fitRoom(1)).toBe("Zbývá místo zhruba na 1 řádek.");
    expect(cvEditorStrings.cs.fitRoom(3)).toBe("Zbývá místo zhruba na 3 řádky.");
    expect(cvEditorStrings.cs.overflowBy(7)).toBe("Zkrať ho zhruba o 7 řádků.");
    expect(cvEditorStrings.en.fitRoom(0)).toBe("There is no room for another line.");
  });
});
