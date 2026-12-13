import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { bodyParagraphs, normalizeStoryText } from "@/lib/text-carousels/normalize";
import { cleanLines, plainSpaces } from "@/lib/text-carousels/tidy";

// Neutral synthetic Czech texts in the shapes a paste arrives in: typed, copied from a page, an e-mail, a chat,
// a poem, a list, Markdown, an Instagram caption with spacer lines.
const FIXTURES = path.join(__dirname, "../fixtures/text-carousels");
const SHAPES = JSON.parse(fs.readFileSync(path.join(FIXTURES, "paste-shapes.json"), "utf8")) as Record<string, string>;
const shape = (name: string) => {
  if (!(name in SHAPES)) throw new Error(`no shape ${name}`);
  return SHAPES[name];
};

describe("characters that cannot be seen", () => {
  it("reads every kind of line end as a line break", () => {
    // U+2028, U+2029, a vertical tab and a form feed stand between the five sentences.
    expect(normalizeStoryText(shape("line-separators"))).toEqual([
      "První řádek končí tady.",
      "Druhý řádek začíná tady.",
      "Třetí odstavec.",
      "Čtvrtý po vertikálním tabulátoru.",
      "Pátý po form feedu.",
    ]);
    expect(normalizeStoryText("Jedna.\u0085Dvě.\r\nTři.\rČtyři.")).toEqual(["Jedna.", "Dvě.", "Tři.", "Čtyři."]);
  });

  it("takes a spacer line of an Instagram caption for a blank line", () => {
    expect(normalizeStoryText(shape("ig-spacer-lines"))).toEqual(["První odstavec končí tečkou.", "Druhý odstavec také končí tečkou.", "Třetí odstavec je poslední."]);
    for (const spacer of ["\u2800", "\u3164", "\u200b", "\u200d", "\ufeff", " \u00a0 ", "\u2800\u200b \u2800", "\u115f\u1160\uffa0"]) {
      expect(cleanLines(`Nahoře.\n${spacer}\nDole.`)).toEqual(["Nahoře.", "", "Dole."]);
    }
  });

  it("drops zero-width characters and writes every space as a plain one", () => {
    expect(normalizeStoryText("\ufeffText s tenkou\u2009mezerou, nulovou\u200bmezerou a spojo\u2060vačem\u00a0slov.")).toEqual(["Text s tenkou mezerou, nulovoumezerou a spojovačem slov."]);
    const spaces = [0x09, 0x0b, 0x0c, 0x85, 0xa0, 0x115f, 0x1160, 0x1680, 0x2000, 0x2001, 0x2002, 0x2003, 0x2004, 0x2005, 0x2006, 0x2007, 0x2008, 0x2009, 0x200a, 0x2028, 0x2029, 0x202f, 0x205f, 0x2800, 0x3000, 0x3164, 0xffa0];
    for (const code of spaces) expect(plainSpaces(`a${String.fromCodePoint(code)}b`), `U+${code.toString(16)}`).toBe("a b");
    const invisible = [0xad, 0x34f, 0x61c, 0x180e, 0x200b, 0x200c, 0x200e, 0x200f, 0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2060, 0x2061, 0x2062, 0x2063, 0x2064, 0x2066, 0x2067, 0x2068, 0x2069, 0x206a, 0x206f, 0xfeff];
    for (const code of invisible) expect(plainSpaces(`a${String.fromCodePoint(code)}b`), `U+${code.toString(16)}`).toBe("ab");
  });

  it("keeps emoji whole", () => {
    // A joined family, a skin tone, a heart with its variation selector and a flag.
    const emoji = shape("emoji");
    expect(normalizeStoryText(emoji)).toEqual([emoji]);
    expect(emoji).toContain("\u200d");
    expect(emoji).toContain("\ufe0f");
  });

  it("cleans the text of a slide the same way", () => {
    expect(bodyParagraphs("První\u2009odstavec.\n\u2800\n\nDruhý\u200b odstavec.\u2028Třetí.")).toEqual(["První odstavec.", "Druhý odstavec.", "Třetí."]);
  });
});
