import { describe, expect, it } from "vitest";
import type { CvContent } from "@/lib/cv-content";
import { emptyCvContent } from "@/lib/cv-edit";
import { breakRuns, justifyExtra, visualWidth, type CvMeasure } from "@/lib/cv-layout/break-lines";
import { layoutCv, type CvMeasurer, type CvTextItem } from "@/lib/cv-layout/layout";
import { BODY_LINE_BOX, COLUMN_RIGHT, FLOW_TOP, PAGE_BOTTOM, type CvTextStyle } from "@/lib/cv-layout/template";

// Part 1: a fake measurer where every character is 1 pt wide, so every break can be computed by hand.
const plain: CvTextStyle = { face: "roboto-300", size: 10, letterSpacingEm: 0, color: "#000000" };
const unit: CvMeasure = (_style, text) => [...text].length;
const lines = (text: string, width: number) => breakRuns([{ text, style: plain }], width, unit).map((line) => line.pieces.map((piece) => piece.text).join(""));

const fake: CvMeasurer = {
  width: (_face, _size, _ls, text) => [...text].length,
  ascent: () => 0.9,
  hasGlyph: (_face, codePoint) => codePoint < 0x1f000,
};

describe("breakRuns (1 pt per character)", () => {
  it("fills each line greedily and never counts a trailing space", () => {
    expect(lines("aaa bbb ccc", 7)).toEqual(["aaa bbb", "ccc"]);
    expect(lines("aaa bbb ccc", 6)).toEqual(["aaa", "bbb", "ccc"]);
    expect(lines("aaaaa", 5)).toEqual(["aaaaa"]);
    expect(lines("  aa  ", 5)).toEqual(["aa"]);
  });

  it("splits a word longer than the line at the last character that fits", () => {
    expect(lines("aaaaaaaaaa", 4)).toEqual(["aaaa", "aaaa", "aa"]);
    expect(lines("x https://example.com/a", 8)).toEqual(["x", "https://", "example.", "com/a"]);
  });

  it("keeps words joined by a no-break space together", () => {
    expect(lines("x aa bb", 5)).toEqual(["x aa", "bb"]);
    expect(lines("x aa\u00A0bb", 5)).toEqual(["x", "aa\u00A0bb"]);
  });

  it("breaks after a hyphen between letters, but not after a leading one", () => {
    expect(lines("front-end dev", 7)).toEqual(["front-", "end dev"]);
    expect(lines("-abcdef", 4)).toEqual(["-abc", "def"]);
    expect(lines("a - b", 3)).toEqual(["a -", "b"]);
  });

  it("forces a break at a line break and marks the line as not justified", () => {
    const broken = breakRuns([{ text: "aaaa bbbb\ncc dd", style: plain }], 20, unit);
    expect(broken.map((line) => [line.pieces.map((piece) => piece.text).join(""), line.last])).toEqual([["aaaa bbbb", true], ["cc dd", true]]);
    expect(lines("a\n\nb", 9)).toEqual(["a", "", "b"]);
  });

  it("lets a word span runs, so a label and its colon break together", () => {
    const bold = { ...plain, face: "roboto-700" as const };
    const broken = breakRuns([{ text: "ab ", style: plain }, { text: "cd", style: bold }, { text: ":e f", style: plain }], 6, unit);
    expect(broken.map((line) => line.pieces.map((piece) => piece.text))).toEqual([["ab"], ["cd", ":e", " ", "f"]]);
  });

  it("justifies every line but the last by stretching spaces only", () => {
    const style = { ...plain, letterSpacingEm: 0.1 };
    const measure: CvMeasure = (s, text) => [...text].length * (1 + s.letterSpacingEm * s.size);
    const broken = breakRuns([{ text: "aa bb cc dd ee ff gg", style }], 12, measure);
    expect(broken.length).toBeGreaterThan(1);
    for (const line of broken.slice(0, -1)) {
      const spaces = line.pieces.filter((piece) => piece.space).length;
      expect(visualWidth(line) + spaces * justifyExtra(line, 12)).toBeCloseTo(12, 6);
    }
    expect(justifyExtra(broken.at(-1)!, 12)).toBe(0);
  });
});

const content = (sections: CvContent["sections"]): CvContent => ({ ...emptyCvContent("en"), sections });
const texts = (layout: ReturnType<typeof layoutCv>, page = 0) => layout.pages[page].items.filter((item): item is CvTextItem => item.kind === "text");
const baselineOf = (layout: ReturnType<typeof layoutCv>, text: string) => texts(layout).find((item) => item.text === text)?.baseline;

describe("layoutCv (1 pt per character)", () => {
  it("collapses the space between blocks to the larger of the two", () => {
    const layout = layoutCv(content([
      { id: "s0", title: null, blocks: [{ type: "paragraph", id: "p", text: "Intro" }] },
      { id: "s1", title: "WORK", style: { titleLineHeight: 1.1 }, blocks: [
        { type: "experience", id: "j1", organisation: "Org", role: "Role", location: "City", dates: "2020", bullets: ["One", "Two"] },
        { type: "experience", id: "j2", organisation: "Next", role: "", location: "", dates: "", bullets: [] },
      ] },
      { id: "s2", title: "SCHOOL", blocks: [
        { type: "education", id: "e1", title: "School", dates: "2010", description: "Desc" },
        { type: "education", id: "e2", title: "Second", dates: "", description: "" },
      ] },
      { id: "s3", title: "SKILLS", blocks: [{ type: "skills", id: "k", groups: [{ label: "A", items: "b" }] }] },
    ]), fake);
    const body = 0.97314 * 8.5;
    const box = 1.26025 * 8.5;
    // The intro's 12 pt before, from the top of the flow.
    expect(baselineOf(layout, "Intro")).toBeCloseTo(FLOW_TOP + 12 + body, 2);
    expect(baselineOf(layout, "Intro")).toBeCloseTo(169.99, 2);
    // Heading: max(12 after the intro, 10 before) and a Fira line box 1.1 lines high.
    const headingTop = FLOW_TOP + 12 + box + 12;
    expect(baselineOf(layout, "WORK")).toBeCloseTo(headingTop + 0.93896 * 12, 2);
    const jobTop = headingTop + 1.16113 * 12 * 1.1 + 5;
    expect(baselineOf(layout, "Org:")).toBeCloseTo(jobTop + body, 2);
    expect(baselineOf(layout, "One")).toBeCloseTo(jobTop + box + body, 2);
    // 5 pt between jobs.
    expect(baselineOf(layout, "Next:")).toBeCloseTo(jobTop + 3 * box + 5 + body, 2);
    const schoolHeadingTop = jobTop + 4 * box + 5 + 10;
    // Only the first school gets 5 pt after its heading.
    const schoolTop = schoolHeadingTop + 1.16113 * 12 + 5;
    expect(baselineOf(layout, "School")).toBeCloseTo(schoolTop + body, 2);
    expect(baselineOf(layout, "Second")).toBeCloseTo(schoolTop + 2 * box + body, 2);
    // The skills paragraph's own 10 pt before gives the gap under its heading.
    const skillsHeadingTop = schoolTop + 3 * box + 10;
    expect(baselineOf(layout, "A:")).toBeCloseTo(skillsHeadingTop + 1.16113 * 12 + 10 + body, 2);
    // The job line: dates flush right, bullets at their indents.
    const dates = texts(layout).find((item) => item.text === "2020")!;
    expect(dates.x + dates.width).toBeCloseTo(COLUMN_RIGHT, 6);
    expect(texts(layout).find((item) => item.text === "One")!.x).toBeCloseTo(92.7, 6);
    expect(texts(layout).filter((item) => item.text === "-").map((item) => item.x)).toEqual([74.7, 74.7]);
    expect(layout.fit).toMatchObject({ pages: 1, fits: true, overflow: null, headerTooWide: [], rowsTooWide: [], missingGlyphs: [] });
  });

  it("moves lines past the bottom margin to page 2, keeps a heading and a job line with what follows, and names the section", () => {
    const bullets = Array.from({ length: 70 }, (_, index) => `Bullet ${index}`);
    const layout = layoutCv(content([
      { id: "work", title: "WORK", blocks: [{ type: "experience", id: "j1", organisation: "Org", role: "", location: "", dates: "", bullets }] },
      { id: "more", title: "MORE", blocks: [{ type: "experience", id: "j2", organisation: "Late", role: "", location: "", dates: "", bullets: ["Last"] }] },
    ]), fake);
    expect(layout.fit.pages).toBe(2);
    expect(layout.fit.fits).toBe(false);
    for (const item of layout.pages[0].items) if (item.kind === "text") expect(item.baseline).toBeLessThan(PAGE_BOTTOM);
    // Neither the heading nor the job line is left alone at the bottom of page 1.
    const page1 = texts(layout).map((item) => item.text);
    expect(page1).not.toContain("MORE");
    expect(page1).not.toContain("Late:");
    const page2 = texts(layout, 1).map((item) => item.text);
    expect(page2.slice(-4)).toEqual(["MORE", "Late:", "-", "Last"]);
    // Page 2 starts at the top margin without the space before.
    expect(texts(layout, 1)[0].baseline).toBeCloseTo(36 + 0.97314 * 8.5, 2);
    expect(layout.fit.overflow?.sectionId).toBe("work");
    expect(layout.fit.overflow?.linesOver).toBe(page2.filter((text) => text !== "-").length);
  });

  it("splits a long paragraph across pages line by line instead of moving all of it", () => {
    const words = Array.from({ length: 70 }, (_, index) => `w${String(index).padStart(3, "0")}`);
    const filler = Array.from({ length: 57 }, (_, index) => `Line ${index}`);
    const layout = layoutCv(content([
      { id: "a", title: null, blocks: [{ type: "experience", id: "j", organisation: "", role: "", location: "", dates: "", bullets: filler }] },
      // 70 words of 4 characters in a 481.9 pt column: 96 per line, so 1 line; repeat it to 3 lines.
      { id: "b", title: null, blocks: [{ type: "paragraph", id: "p", text: [...words, ...words, ...words, ...words, ...words].join(" ") }] },
    ]), fake);
    const paragraphPage1 = texts(layout).filter((item) => item.field === "sections.1.blocks.0.text");
    expect(paragraphPage1.length).toBeGreaterThan(0);
    expect(texts(layout, 1).every((item) => item.field === "sections.1.blocks.0.text")).toBe(true);
  });

  it("reports the room left in whole body lines", () => {
    const layout = layoutCv(content([{ id: "s", title: null, blocks: [{ type: "paragraph", id: "p", text: "Short" }] }]), fake);
    const bottom = FLOW_TOP + 12 + BODY_LINE_BOX;
    expect(layout.fit.roomPt).toBeCloseTo(PAGE_BOTTOM - bottom, 6);
    expect(layout.fit.roomLines).toBe(Math.floor((PAGE_BOTTOM - bottom) / BODY_LINE_BOX));
  });

  it("draws nothing for empty items and flags too wide fields, rows and missing glyphs", () => {
    const empty = layoutCv(emptyCvContent("en"), fake);
    expect(texts(empty).map((item) => item.text)).toEqual(["EXPERIENCE", "EDUCATION", "SKILLS"]);
    expect(empty.pages[0].items.filter((item) => item.kind === "rect")).toHaveLength(6);
    const wide = emptyCvContent("en");
    wide.header.headline = ["x".repeat(159)];
    wide.header.name = "Smile \u{1F600}";
    (wide.sections[1].blocks[0] as { organisation: string; dates: string }).organisation = "o".repeat(480);
    (wide.sections[1].blocks[0] as { dates: string }).dates = "2020";
    const layout = layoutCv(wide, fake);
    expect(layout.fit.headerTooWide).toEqual(["headline1"]);
    expect(layout.fit.rowsTooWide).toEqual([{ field: "sections.1.blocks.0.organisation", name: "o".repeat(480) }]);
    expect(layout.fit.missingGlyphs).toEqual(["\u{1F600}"]);
  });

  it("applies the Google Docs spacing overrides: space before a heading and after every bullet of a job", () => {
    const sections = (overrides: boolean): CvContent["sections"] => [
      { id: "work", title: "WORK", blocks: [
        { type: "experience", id: "j1", organisation: "Org", role: "", location: "", dates: "", bullets: ["One", "Two", "Three"], ...(overrides ? { style: { bulletSpaceAfterPt: 1 } } : {}) },
        { type: "experience", id: "j2", organisation: "Next", role: "", location: "", dates: "", bullets: [] },
      ] },
      { id: "skills", title: "SKILLS", style: overrides ? { titleSpaceBeforePt: 13.11, titleLineHeight: 1.072 } : undefined, blocks: [
        { type: "skills", id: "k", groups: [{ label: "A", items: "b" }] },
      ] },
    ];
    const plain = layoutCv(content(sections(false)), fake);
    const spaced = layoutCv(content(sections(true)), fake);
    const shift = (text: string) => baselineOf(spaced, text)! - baselineOf(plain, text)!;
    // 1 pt after each bullet; after the last one it folds into the next job's 5 pt.
    expect([shift("One"), shift("Two"), shift("Three"), shift("Next:")].map((value) => Number(value.toFixed(2)))).toEqual([0, 1, 2, 2]);
    // 3.11 pt more before the heading, and its box 7.2 % taller below the baseline.
    expect(shift("SKILLS")).toBeCloseTo(2 + 3.11, 2);
    expect(shift("A:")).toBeCloseTo(2 + 3.11 + 1.16113 * 12 * 0.072, 2);
  });

  it("keeps the separator after a skill group that ends with a no-break space, as Google Docs does", () => {
    // "A: " + 470 + "Postman" ends at 480 of 481.9; the separator does not fit after it.
    const skills = (end: string) =>
      layoutCv(content([{ id: "s", title: null, blocks: [{ type: "skills", id: "k", groups: [{ label: "A", items: `${"x ".repeat(235)}Postman${end}` }, { label: "B", items: "c" }] }] }]), fake);
    const lineOf = (layout: ReturnType<typeof layoutCv>, text: string) => texts(layout).find((item) => item.text.includes(text))!.baseline;
    const plain = skills("");
    expect(lineOf(plain, "Postman")).toBeLessThan(lineOf(plain, "|"));
    const glued = skills("\u00A0");
    expect(lineOf(glued, "Postman")).toBe(lineOf(glued, "|"));
    expect(lineOf(glued, "Postman")).toBeGreaterThan(lineOf(glued, "A:"));
  });

  it("returns a hit box for every field it draws", () => {
    const layout = layoutCv(content([{ id: "s", title: "SKILLS", blocks: [{ type: "skills", id: "k", groups: [{ label: "A", items: "b" }, { label: "C", items: "d" }] }] }]), fake);
    expect(layout.hits.map((hit) => hit.field)).toEqual(["sections.0.title", "sections.0.blocks.0.groups.0.label", "sections.0.blocks.0.groups.1.label"]);
    const [first, second] = layout.hits.slice(1);
    expect(first.x1).toBeLessThanOrEqual(second.x0 + 0.01);
  });

  it("underlines inline links and gives them their address", () => {
    const layout = layoutCv(content([{ id: "s", title: null, blocks: [{ type: "paragraph", id: "p", text: "See [my work](https://example.com/w) now" }] }]), fake);
    const link = texts(layout).filter((item) => item.href);
    expect(link.map((item) => item.text).join(" ")).toBe("my work");
    expect(link.every((item) => item.href === "https://example.com/w" && item.color === "#1155CC")).toBe(true);
    const underlines = layout.pages[0].items.filter((item) => item.kind === "rect" && item.color === "#1155CC");
    expect(underlines).toHaveLength(1);
  });
});
