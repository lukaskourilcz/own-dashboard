import { describe, expect, it } from "vitest";
import { devJobs } from "@/lib/i18n/sections/dev-jobs";
import { nav } from "@/lib/i18n/sections/nav";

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

describe("Dev jobs copy", () => {
  it.each(["en", "cs"] as const)("has no em or en dash in %s", (lang) => {
    const found = [...texts(devJobs[lang]), ...texts(nav[lang].groups, "groups"), ["sections.career", nav[lang].sections.career]]
      .filter(([, text]) => DASHES.test(text));
    expect(found).toEqual([]);
  });

  it("has the same keys in English and Czech, and every Czech text is filled in", () => {
    const en = texts(devJobs.en).map(([path]) => path);
    const cs = texts(devJobs.cs);
    expect(cs.map(([path]) => path)).toEqual(en);
    expect(cs.filter(([, text]) => !text.trim())).toEqual([]);
  });

  it("names the group Career and the section Dev jobs", () => {
    expect(nav.en.groups.career).toBe("Career");
    expect(nav.cs.groups.career).toBe("Kariéra");
    expect(nav.en.sections.career).toBe("Dev jobs");
    expect(nav.cs.sections.career).toBe("Dev inzeráty");
  });
});
