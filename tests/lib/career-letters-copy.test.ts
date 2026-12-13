import { describe, expect, it } from "vitest";
import { coverLetters } from "@/lib/i18n/sections/cover-letters";
import { cvStrings } from "@/lib/i18n/sections/cv";

/** Every text a dictionary can produce: plain strings, nested maps and functions called with sample values. */
function texts(value: unknown, path = ""): [string, string][] {
  if (typeof value === "string") return [[path, value]];
  if (typeof value === "function") {
    const sample = Array.from({ length: value.length }, (_, index) => (index === 0 ? "Frontend Engineer" : index === 1 ? "Example Studio" : 3));
    return texts((value as (...args: unknown[]) => unknown)(...sample), `${path}()`);
  }
  if (value && typeof value === "object") return Object.entries(value).flatMap(([key, item]) => texts(item, path ? `${path}.${key}` : key));
  return [];
}

const DASHES = /[–—]/;

describe.each([
  ["Cover letters", coverLetters],
  ["CV", cvStrings],
] as const)("%s copy", (_, dictionary) => {
  it.each(["en", "cs"] as const)("has no em or en dash in %s", (lang) => {
    expect(texts(dictionary[lang]).filter(([, text]) => DASHES.test(text))).toEqual([]);
  });

  it("has the same keys in English and Czech, and every Czech text is filled in", () => {
    const cs = texts(dictionary.cs);
    expect(cs.map(([path]) => path)).toEqual(texts(dictionary.en).map(([path]) => path));
    expect(cs.filter(([, text]) => !text.trim())).toEqual([]);
  });
});

describe("Czech counts", () => {
  it("bends letter and word counts", () => {
    expect([1, 2, 5].map((count) => coverLetters.cs.count(count))).toEqual(["1 dopis", "2 dopisy", "5 dopisů"]);
    expect([1, 3, 12].map((count) => coverLetters.cs.words(count))).toEqual(["1 slovo", "3 slova", "12 slov"]);
  });
});
