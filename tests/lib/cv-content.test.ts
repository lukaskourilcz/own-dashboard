import { describe, expect, it } from "vitest";
import { CV_LIMITS, cvFileName, parseInlineLinks, readCvContent, readCvDraftContent, type CvContent, type CvIssue } from "@/lib/cv-content";
import { sampleCvCs, sampleCvEn } from "@/lib/demo/cv-sample";

// Synthetic CVs only (Alex Example); the owner's CV never enters the repository.
const copy = (): CvContent => structuredClone(sampleCvEn);
const issues = (value: unknown): CvIssue[] => {
  const result = readCvContent(value);
  return result.ok ? [] : result.issues;
};
const job = (content: CvContent) => content.sections[1].blocks[0] as Extract<CvContent["sections"][number]["blocks"][number], { type: "experience" }>;

describe("readCvContent", () => {
  it("accepts both synthetic samples", () => {
    expect(readCvContent(sampleCvEn)).toEqual({ ok: true, content: sampleCvEn });
    expect(readCvContent(sampleCvCs).ok).toBe(true);
  });

  it("refuses what is not a CV object", () => {
    for (const value of [null, "cv", 1, [], undefined]) expect(issues(value)).toEqual([{ path: "", code: "type" }]);
  });

  it("refuses an unknown schema version, also as a string", () => {
    expect(issues({ ...copy(), schemaVersion: 2 })).toEqual([{ path: "schemaVersion", code: "version", value: "2" }]);
    expect(issues({ ...copy(), schemaVersion: "1" })).toEqual([{ path: "schemaVersion", code: "version", value: "1" }]);
  });

  it("refuses an unknown key at every level", () => {
    const content = copy() as unknown as Record<string, Record<string, unknown> & { sections: Record<string, unknown>[] }>;
    (content as Record<string, unknown>).extra = 1;
    content.header.extra = 1;
    (content.sections as unknown as Record<string, unknown>[])[0].extra = 1;
    ((content.sections as unknown as { blocks: Record<string, unknown>[] }[])[0].blocks[0]).extra = 1;
    expect(issues(content).filter((issue) => issue.code === "unknownKey").map((issue) => issue.path)).toEqual([
      "extra",
      "header.extra",
      "sections.0.extra",
      "sections.0.blocks.0.extra",
    ]);
  });

  it("refuses keys named after Object.prototype members, also __proto__ from JSON", () => {
    for (const key of ["constructor", "toString", "valueOf", "hasOwnProperty", "isPrototypeOf"]) {
      expect(issues({ ...copy(), [key]: "x" })).toEqual([{ path: key, code: "unknownKey" }]);
      expect(issues({ ...copy(), header: { ...copy().header, [key]: "x" } })).toEqual([{ path: `header.${key}`, code: "unknownKey" }]);
    }
    const stored = JSON.parse(JSON.stringify(copy()).replace('"header":{', '"header":{"__proto__":{"x":1},'));
    expect(issues(stored)).toEqual([{ path: "header.__proto__", code: "unknownKey" }]);
  });

  it("allows every length at its limit and refuses one character more", () => {
    const cases: [string, (content: CvContent, text: string) => void, number][] = [
      ["header.name", (c, t) => { c.header.name = t; }, CV_LIMITS.name],
      ["header.headline.0", (c, t) => { c.header.headline[0] = t; }, CV_LIMITS.headline],
      ["header.phone", (c, t) => { c.header.phone = t; }, CV_LIMITS.phone],
      ["header.location", (c, t) => { c.header.location = t; }, CV_LIMITS.location],
      ["header.website.text", (c, t) => { c.header.website!.text = t; }, CV_LIMITS.linkText],
      ["sections.1.title", (c, t) => { c.sections[1].title = t; }, CV_LIMITS.sectionTitle],
      ["sections.0.blocks.0.text", (c, t) => { (c.sections[0].blocks[0] as { text: string }).text = t; }, CV_LIMITS.paragraph],
      ["sections.1.blocks.0.organisation", (c, t) => { job(c).organisation = t; }, CV_LIMITS.jobField],
      ["sections.1.blocks.0.dates", (c, t) => { job(c).dates = t; }, CV_LIMITS.dates],
      ["sections.1.blocks.0.bullets.0", (c, t) => { job(c).bullets[0] = t; }, CV_LIMITS.bullet],
      ["sections.2.blocks.0.title", (c, t) => { (c.sections[2].blocks[0] as { title: string }).title = t; }, CV_LIMITS.schoolTitle],
      ["sections.2.blocks.0.description", (c, t) => { (c.sections[2].blocks[0] as { description: string }).description = t; }, CV_LIMITS.schoolDescription],
      ["sections.3.blocks.0.groups.0.label", (c, t) => { (c.sections[3].blocks[0] as { groups: { label: string }[] }).groups[0].label = t; }, CV_LIMITS.skillLabel],
      ["sections.3.blocks.0.groups.0.items", (c, t) => { (c.sections[3].blocks[0] as { groups: { items: string }[] }).groups[0].items = t; }, CV_LIMITS.skillItems],
    ];
    for (const [path, set, max] of cases) {
      const atLimit = copy();
      // Czech letters count as one character each, also when typed decomposed.
      set(atLimit, "ř".repeat(max - 1) + "é");
      expect(issues(atLimit), path).toEqual([]);
      const over = copy();
      set(over, "a".repeat(max + 1));
      expect(issues(over), path).toEqual([{ path, code: "tooLong", max }]);
    }
  });

  it("refuses too many headline lines, bullets, blocks and sections", () => {
    const content = copy();
    content.header.headline = ["a", "b", "c"];
    job(content).bullets = Array.from({ length: 13 }, (_, index) => `Bullet ${index}`);
    expect(issues(content)).toEqual([
      { path: "header.headline", code: "tooMany", max: 2 },
      { path: "sections.1.blocks.0.bullets", code: "tooMany", max: 12 },
    ]);
    const sections = copy();
    sections.sections = Array.from({ length: 11 }, (_, index) => ({ id: `s${index}`, title: null, blocks: [] }));
    expect(issues(sections)).toEqual([{ path: "sections", code: "tooMany", max: 10 }]);
  });

  it("refuses unsafe and malformed links", () => {
    for (const href of ["javascript:alert(1)", "data:text/html,x", "ftp://example.com/", "https://user:pw@example.com/", "example.com"]) {
      const content = copy();
      content.header.website!.href = href;
      expect(issues(content), href).toEqual([{ path: "header.website.href", code: "link" }]);
    }
    const linkedin = copy();
    linkedin.header.linkedin!.href = "javascript:alert(1)";
    expect(issues(linkedin)).toEqual([{ path: "header.linkedin.href", code: "link" }]);
    const email = copy();
    email.header.email!.href = "alex@example.com";
    expect(issues(email)).toEqual([{ path: "header.email.href", code: "email" }]);
  });

  it("refuses an inline link to an unsafe address and keeps a lone bracket", () => {
    const content = copy();
    job(content).bullets[0] = "See [this](javascript:alert`1`) and [that](https://example.com/ok).";
    expect(issues(content)).toEqual([{ path: "sections.1.blocks.0.bullets.0", code: "inlineLink", value: "this" }]);
    const literal = copy();
    job(literal).bullets[0] = "Arrays like a[0] and [notes] stay text.";
    expect(issues(literal)).toEqual([]);
  });

  it("refuses bad and repeated ids and bad storage keys", () => {
    const content = copy();
    content.sections[1].id = "bad id";
    content.sections[2].blocks[1].id = content.sections[2].blocks[0].id;
    content.header.photo = { storageKey: "../../etc/passwd" };
    content.header.github!.iconKey = "00000000-0000-0000-0000-000000000000/x.gif";
    expect(issues(content)).toEqual([
      { path: "header.photo.storageKey", code: "storageKey" },
      { path: "header.github.iconKey", code: "storageKey" },
      { path: "sections.1.id", code: "id" },
      { path: "sections.2.blocks.1.id", code: "duplicateId" },
    ]);
  });

  it("refuses control and invisible characters, and a line break outside a paragraph", () => {
    for (const char of ["\u0000", "\u0007", "\t", "\u007F", "\u0085", "\u200B", "\u200F", "\u2028", "\u202E", "\u2060", "\uFEFF"]) {
      const content = copy();
      content.header.name = `Alex${char}Example`;
      expect(issues(content), JSON.stringify(char)).toEqual([{ path: "header.name", code: "control" }]);
    }
    const nbsp = copy();
    nbsp.header.phone = "(+420)\u00A0000 000 000";
    expect(issues(nbsp)).toEqual([]);
    const lines = copy();
    (lines.sections[0].blocks[0] as { text: string }).text = "First line\nSecond line";
    job(lines).bullets[0] = "No\nbreaks";
    expect(issues(lines)).toEqual([{ path: "sections.1.blocks.0.bullets.0", code: "control" }]);
  });

  it("refuses a style override out of range", () => {
    const content = copy();
    content.sections[1].style = { titleSizePt: 30, titleLineHeight: 0.5 };
    (content.sections[3].blocks[0] as { style?: { fontSizePt?: number } }).style = { fontSizePt: 12 };
    expect(issues(content)).toEqual([
      { path: "sections.1.style.titleSizePt", code: "style" },
      { path: "sections.1.style.titleLineHeight", code: "style" },
      { path: "sections.3.blocks.0.style.fontSizePt", code: "style" },
    ]);
  });

  it("accepts the Google Docs spacing overrides in range and refuses the rest", () => {
    const content = copy();
    content.sections[3].style = { titleSizePt: 11, titleSpaceBeforePt: 13.11, titleLineHeight: 1.072 };
    job(content).style = { bulletSpaceAfterPt: 1 };
    expect(readCvContent(content)).toEqual({ ok: true, content });
    content.sections[3].style = { titleSpaceBeforePt: 41 };
    job(content).style = { bulletSpaceAfterPt: -1 };
    (content.sections[1].blocks[1] as unknown as { style: unknown }).style = { bulletSpaceBeforePt: 1 };
    expect(issues(content)).toEqual([
      { path: "sections.1.blocks.0.style.bulletSpaceAfterPt", code: "style" },
      { path: "sections.1.blocks.1.style.bulletSpaceBeforePt", code: "unknownKey" },
      { path: "sections.3.style.titleSpaceBeforePt", code: "style" },
    ]);
  });

  it("refuses an unknown block type and wrong value types", () => {
    const content = copy() as unknown as { header: Record<string, unknown>; sections: { blocks: Record<string, unknown>[] }[] };
    content.header.phone = 42;
    content.sections[0].blocks[0].type = "table";
    expect(issues(content)).toEqual([
      { path: "header.phone", code: "type" },
      { path: "sections.0.blocks.0.type", code: "type" },
    ]);
  });

  it("returns every issue, not only the first", () => {
    const content = copy();
    content.header.name = "a".repeat(81);
    content.header.website!.href = "ftp://x";
    job(content).dates = "x".repeat(41);
    expect(issues(content)).toHaveLength(3);
  });

  it("refuses content over 100,000 bytes, and what it accepts always fits the database's 200,000", () => {
    const big = copy();
    big.sections = Array.from({ length: 10 }, (_, s) => ({
      id: `s${s}`,
      title: null,
      blocks: Array.from({ length: 20 }, (_, b) => ({ type: "paragraph" as const, id: `p${s}-${b}`, text: "ž".repeat(300) })),
    }));
    expect(issues(big)).toEqual([{ path: "", code: "size", max: 100_000 }]);
    // jsonb::text adds a space after every colon and comma; accepted content stays far below the column check.
    const accepted = copy();
    accepted.sections[0].blocks = Array.from({ length: 20 }, (_, b) => ({ type: "paragraph" as const, id: `p${b}`, text: "ž, ".repeat(600) }));
    expect(readCvContent(accepted).ok).toBe(true);
    const jsonbText = JSON.stringify(accepted).replace(/([,:])/g, "$1 ");
    expect(new TextEncoder().encode(jsonbText).length).toBeLessThan(200_000);
  });
});

describe("readCvDraftContent", () => {
  it("keeps a draft whose values break a rule the editor marks on a field", () => {
    const draft = copy();
    draft.header.linkedin = { text: "", href: "", iconKey: null };
    draft.header.website = { text: "half", href: "https://" };
    job(draft).bullets = Array.from({ length: CV_LIMITS.bullets + 1 }, (_, index) => `Bullet ${index}`);
    job(draft).organisation = "x".repeat(CV_LIMITS.jobField + 1);
    expect(readCvContent(draft).ok).toBe(false);
    expect(readCvDraftContent(draft)).toBe(draft);
    expect(readCvDraftContent(sampleCvEn)).toEqual(sampleCvEn);
  });

  it("drops a draft that is not shaped like a CV", () => {
    expect(readCvDraftContent({ ...copy(), schemaVersion: 2 })).toBeNull();
    expect(readCvDraftContent({ ...copy(), extra: 1 })).toBeNull();
    expect(readCvDraftContent({ ...copy(), header: { ...copy().header, name: 1 } })).toBeNull();
    expect(readCvDraftContent(null)).toBeNull();
  });
});

describe("parseInlineLinks", () => {
  it("splits text into runs and links", () => {
    expect(parseInlineLinks("[Start](https://a.example/) middle [mail](mailto:a@example.com) end [x](https://b.example/)")).toEqual([
      { text: "Start", href: "https://a.example/" },
      { text: " middle " },
      { text: "mail", href: "mailto:a@example.com" },
      { text: " end " },
      { text: "x", href: "https://b.example/" },
    ]);
    expect(parseInlineLinks("No links [here] (at all)")).toEqual([{ text: "No links [here] (at all)" }]);
    expect(parseInlineLinks("")).toEqual([{ text: "" }]);
    // An unsafe address is not a link; the text stays as written.
    expect(parseInlineLinks("[x](javascript:alert)")).toEqual([{ text: "[x](javascript:alert)" }]);
  });
});

describe("cvFileName", () => {
  it("names the file by role and language badge, safe for every file system", () => {
    expect(cvFileName("Frontend Engineer", "en")).toBe("CV - Frontend Engineer - EN.pdf");
    expect(cvFileName("Frontend Engineer", "cs")).toBe("CV - Frontend Engineer - CZ.pdf");
    expect(cvFileName('Dev/Ops: "Lead" <A|B>?', "en")).toBe("CV - Dev Ops Lead A B - EN.pdf");
    expect(cvFileName("r".repeat(200), "en")).toBe(`CV - ${"r".repeat(100)} - EN.pdf`);
    expect(cvFileName("  ", "cs")).toBe("CV - CZ.pdf");
  });
});
