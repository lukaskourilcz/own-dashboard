import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { createCvMeasurer, loadCvFonts, registerCvFonts } from "@/components/career/cv-pdf/fonts";
import type { CvContent, CvExperienceEntry } from "@/lib/cv-content";
import { emptyCvContent } from "@/lib/cv-edit";
import { layoutCv, type CvLayout, type CvMeasurer, type CvTextItem } from "@/lib/cv-layout/layout";
import { COLUMN_RIGHT, LETTER_SPACING, type CvFace } from "@/lib/cv-layout/template";
import { sampleCvCs, sampleCvEn } from "@/lib/demo/cv-sample";

// Part 2 of the layout tests: the committed fonts, measured the way react-pdf draws them. Synthetic CVs only.
registerCvFonts((file) => path.resolve("public/cv/fonts", file));
let measurer: CvMeasurer;
beforeAll(async () => {
  await loadCvFonts();
  measurer = createCvMeasurer();
});

const texts = (layout: CvLayout, page = 0) => layout.pages[page].items.filter((item): item is CvTextItem => item.kind === "text");
/** Every visual row: its baseline and its text, items joined in order. */
const rows = (layout: CvLayout, page = 0) => {
  const out = new Map<number, string[]>();
  for (const item of texts(layout, page)) {
    const key = Math.round(item.baseline * 100) / 100;
    out.set(key, [...(out.get(key) ?? []), item.text]);
  }
  return [...out].sort((a, b) => a[0] - b[0]).map(([baseline, parts]) => `${baseline.toFixed(2)} ${parts.join(" ")}`);
};

describe("CV measurer", () => {
  it("measures known strings to the recorded widths, the guard for a react-pdf or font upgrade", () => {
    const expected: Record<CvFace, [number, number, number]> = {
      "roboto-300": [58.7207, 158.9171, 119.4942],
      "roboto-400": [59.9023, 161.6439, 121.2291],
      "roboto-700": [60.7373, 164.7235, 124.346],
      "fira-600": [60.16, 165.3505, 122.1535],
    };
    for (const [face, [a, b, c]] of Object.entries(expected) as [CvFace, [number, number, number]][]) {
      expect(measurer.width(face, 10, 0, "Alex Example"), face).toBeCloseTo(a, 3);
      expect(measurer.width(face, 8.5, 0.01, "Example Studio: Senior Fullstack Engineer"), face).toBeCloseTo(b, 3);
      expect(measurer.width(face, 8.5, -0.006, "Žluťoučký kůň, 4/2024 - 10/2026"), face).toBeCloseTo(c, 3);
    }
    expect(measurer.ascent("roboto-300")).toBeCloseTo(0.9277, 4);
    expect(measurer.ascent("fira-600")).toBeCloseTo(0.935, 4);
  });

  it("has every Czech letter and the bullet in every face", () => {
    const czech = "aábcčdďeéěfghiíjklmnňoópqrřsštťuúůvwxyýzž";
    for (const face of ["roboto-300", "roboto-400", "roboto-700", "fira-600"] as const) {
      for (const char of `${czech}${czech.toUpperCase()}•|–`) expect(measurer.hasGlyph(face, char.codePointAt(0)!), `${face} ${char}`).toBe(true);
    }
  });
});

describe("layoutCv with the CV fonts", () => {
  it("fits the English sample on one page with room for more lines, on the Google Docs grid", () => {
    const layout = layoutCv(sampleCvEn, measurer);
    expect(layout.fit).toMatchObject({ pages: 1, fits: true, overflow: null, headerTooWide: [], rowsTooWide: [], missingGlyphs: [] });
    expect(layout.fit.roomLines).toBeGreaterThanOrEqual(2);
    const all = texts(layout);
    // The summary's first baseline, as in the original.
    expect(Math.min(...all.filter((item) => item.field === "sections.0.blocks.0.text").map((item) => item.baseline))).toBeCloseTo(169.99, 2);
    // Dates end at the right margin; dashes and bullet text sit at their indents.
    for (const item of all.filter((entry) => /^\d+\/\d{4} - \d+\/\d{4}$/.test(entry.text))) expect(item.x + item.width).toBeCloseTo(COLUMN_RIGHT, 2);
    expect(new Set(all.filter((item) => item.text === "-").map((item) => item.x))).toEqual(new Set([74.7]));
    const bulletStarts = all.filter((item) => item.field?.includes(".bullets.") && item.text !== "-").map((item) => item.x);
    expect(Math.min(...bulletStarts)).toBeCloseTo(92.7, 6);
    // Justified summary lines end at the right margin, the last one does not.
    const summary = all.filter((item) => item.field === "sections.0.blocks.0.text");
    const lineEnds = new Map<number, number>();
    for (const item of summary) lineEnds.set(item.baseline, Math.max(lineEnds.get(item.baseline) ?? 0, item.x + item.width));
    const ends = [...lineEnds.values()];
    for (const end of ends.slice(0, -1)) expect(end).toBeCloseTo(COLUMN_RIGHT, 2);
    expect(ends.at(-1)!).toBeLessThan(COLUMN_RIGHT - 20);
    // Any change to the template shows up here.
    expect(rows(layout)).toMatchSnapshot();
  });

  it("uses the Czech overrides: an 11 pt heading box and 8 pt skills lines", () => {
    const layout = layoutCv(sampleCvCs, measurer);
    expect(layout.fit.fits).toBe(true);
    const skills = [...new Set(texts(layout).filter((item) => item.field?.includes(".groups.")).map((item) => item.baseline))].sort((a, b) => a - b);
    expect(skills.length).toBeGreaterThan(1);
    expect(skills[1] - skills[0]).toBeCloseTo(10.082, 3);
    const heading = texts(layout).find((item) => item.text === "VZDĚLÁNÍ")!;
    expect(heading.size).toBe(11);
    const firstSchool = texts(layout).find((item) => item.field === "sections.2.blocks.0.title")!;
    // Heading box 12.772 plus the 5 pt before the first school, then that line's baseline.
    expect(firstSchool.baseline - (heading.baseline - 0.93896 * 11)).toBeCloseTo(12.772 + 5 + 8.272, 2);
    expect(rows(layout)).toMatchSnapshot();
  });

  it("starts every header slot at the x of the Google Docs CV", () => {
    const layout = layoutCv(sampleCvEn, measurer);
    const startOf = (field: string) => texts(layout).find((item) => item.field === field)!.x;
    expect({
      name: startOf("header.name"),
      headline: startOf("header.headline.0"),
      email: startOf("header.email"),
      phone: startOf("header.phone"),
      linkedin: startOf("header.linkedin.text"),
      github: startOf("header.github.text"),
      location: startOf("header.location"),
      website: startOf("header.website.text"),
    }).toEqual({ name: 195.17, headline: 194.33, email: 194.33, phone: 192.39, linkedin: 408.83, github: 409.35, location: 408.5, website: 409.58 });
  });

  it("spaces the one-line rows with their fitted letter-spacing, pinned here", () => {
    const layout = layoutCv(sampleCvEn, measurer);
    const oneLine = texts(layout).filter((item) => item.field?.startsWith("header.") || /\.blocks\.\d+\.(organisation|title)$/.test(item.field ?? ""));
    const dates = oneLine.filter((item) => /^\d+\/\d{4} - \d+\/\d{4}$/.test(item.text));
    expect(dates.length).toBeGreaterThan(4);
    for (const item of dates) expect(item.letterSpacingEm).toBe(LETTER_SPACING.dates);
    expect(oneLine.find((item) => item.text === "|")!.letterSpacingEm).toBe(LETTER_SPACING.entryPlace);
    // Where each word of the header, job and school lines starts and ends: any change to a fitted value shows here.
    expect(oneLine.map((item) => `${item.baseline.toFixed(2)} ${item.x.toFixed(2)}-${(item.x + item.width).toFixed(2)} ${item.text}`)).toMatchSnapshot();
  });

  it("spills onto page 2 with long bullets and names the section that runs over", () => {
    const content: CvContent = structuredClone(sampleCvEn);
    const job = content.sections[1].blocks[0] as CvExperienceEntry;
    for (let index = 0; index < 3; index += 1) job.bullets.push(`Long bullet ${index}: wrote, reviewed and shipped a feature that needed careful planning, many small steps and a lot of patience from everyone involved.`);
    const layout = layoutCv(content, measurer);
    expect(layout.fit.pages).toBe(2);
    expect(layout.fit.fits).toBe(false);
    expect(layout.fit.overflow?.sectionTitle).toBe("SKILLS");
    expect(layout.fit.overflow?.linesOver).toBe(rows(layout, 1).length);
    // The skills heading moved with its first line.
    expect(rows(layout).at(-1)).not.toMatch(/SKILLS$/);
  });

  it("flags a headline too long for its slot and a character the fonts lack", () => {
    const content: CvContent = structuredClone(sampleCvEn);
    content.header.headline = ["Principal Fullstack Engineer and Architect", "Ok"];
    content.header.location = "Brno \u{1F600}";
    const layout = layoutCv(content, measurer);
    expect(layout.fit.headerTooWide).toEqual(["headline1"]);
    expect(layout.fit.missingGlyphs).toEqual(["\u{1F600}"]);
  });

  it("draws only the bar and the headings for the empty template", () => {
    const layout = layoutCv(emptyCvContent("cs"), measurer);
    expect(layout.fit.pages).toBe(1);
    expect(texts(layout).map((item) => item.text)).toEqual(["ZKUŠENOSTI", "VZDĚLÁNÍ", "ZNALOSTI"]);
    expect(layout.pages[0].items.filter((item) => item.kind !== "text").every((item) => item.kind === "rect" && item.color === "#76A5AF")).toBe(true);
  });

  it("lays out a CV in well under the 250 ms preview delay", () => {
    layoutCv(sampleCvEn, measurer);
    const started = performance.now();
    for (let run = 0; run < 10; run += 1) layoutCv(sampleCvCs, measurer);
    expect((performance.now() - started) / 10).toBeLessThan(50);
  });
});
