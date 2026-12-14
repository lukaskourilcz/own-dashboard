import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { prepareCvFonts, renderCvPdf } from "@/components/career/cv-pdf/render";
import type { CvAssets } from "@/components/career/cv-pdf/cv-pdf-document";
import type { CvContent, CvExperienceEntry } from "@/lib/cv-content";
import type { CvLayout } from "@/lib/cv-layout/layout";
import { PAGE_HEIGHT } from "@/lib/cv-layout/template";
import { SAMPLE_GITHUB_ICON_KEY, SAMPLE_LINKEDIN_ICON_KEY, SAMPLE_PHOTO_KEY, sampleCvCs, sampleCvEn } from "@/lib/demo/cv-sample";
import { pngDataUrl, solidPng } from "../helpers/png";

// The PDF exactly as it downloads, read back with pdf.js. Synthetic CVs and images made in code only.
const assets: CvAssets = {
  [SAMPLE_PHOTO_KEY]: pngDataUrl(solidPng(864, 812, [196, 202, 208])),
  [SAMPLE_LINKEDIN_ICON_KEY]: pngDataUrl(solidPng(64, 64, [20, 20, 20])),
  [SAMPLE_GITHUB_ICON_KEY]: pngDataUrl(solidPng(64, 64, [40, 40, 40])),
};

beforeAll(async () => {
  await prepareCvFonts((file) => path.resolve("public/cv/fonts", file));
});

type ReadBack = Awaited<ReturnType<typeof readBack>>;

async function readBack(bytes: Uint8Array) {
  const raw = Buffer.from(bytes).toString("latin1");
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  // pdf.js detaches the buffer it is given.
  const task = pdfjs.getDocument({ data: bytes.slice(), useSystemFonts: false });
  const doc = await task.promise;
  const pages = [];
  for (let number = 1; number <= doc.numPages; number += 1) {
    const page = await doc.getPage(number);
    const content = await page.getTextContent();
    const items = content.items.flatMap((item) => ("str" in item && item.str.trim() ? [{ text: item.str, baseline: PAGE_HEIGHT - item.transform[5] }] : []));
    const links = (await page.getAnnotations()).filter((annotation) => annotation.subtype === "Link").map((annotation) => annotation.url as string);
    pages.push({ size: page.view.slice(2).map(Math.round), items, links });
  }
  const { info } = (await doc.getMetadata()) as unknown as { info: Record<string, unknown> };
  await task.destroy();
  return { raw, pages, info };
}

async function render(content: CvContent, language: "en" | "cs" = "en") {
  const { blob, layout } = await renderCvPdf({ content, assets, language, role: "Frontend Engineer" });
  return { layout, back: await readBack(new Uint8Array(await blob.arrayBuffer())) };
}

/** Rows by baseline, text with every space removed: pdf.js splits and joins runs its own way. */
function layoutRows(layout: CvLayout, page = 0) {
  const rows = new Map<number, string>();
  for (const item of layout.pages[page].items) {
    if (item.kind !== "text") continue;
    const key = Math.round(item.baseline * 100) / 100;
    rows.set(key, (rows.get(key) ?? "") + item.text.replace(/\s+/g, ""));
  }
  return rows;
}
function pdfRows(back: ReadBack, page = 0) {
  const rows = new Map<number, string>();
  for (const item of back.pages[page].items) {
    const key = [...rows.keys()].find((baseline) => Math.abs(baseline - item.baseline) < 0.05) ?? Math.round(item.baseline * 100) / 100;
    rows.set(key, (rows.get(key) ?? "") + item.text.replace(/\s+/g, ""));
  }
  return rows;
}

describe("CV PDF", () => {
  it("is one A4 page whose every line sits where the layout put it", async () => {
    const { layout, back } = await render(sampleCvEn);
    expect(back.pages).toHaveLength(1);
    expect(back.pages[0].size).toEqual([595, 842]);
    const expected = layoutRows(layout);
    const actual = pdfRows(back);
    expect(actual.size).toBe(expected.size);
    for (const [baseline, text] of expected) {
      const match = [...actual].find(([found]) => Math.abs(found - baseline) < 0.05);
      expect(match, `row at ${baseline}`).toBeDefined();
      // pdf.js reads the left and right parts of a row in drawing order, which is the layout's order.
      expect(match![1]).toBe(text);
    }
  });

  it("keeps every Czech letter as text", async () => {
    const { back } = await render(sampleCvCs, "cs");
    const text = back.pages[0].items.map((item) => item.text).join(" ").replace(/\s+/g, " ");
    expect(text).toContain("Příliš žluťoučký kůň úpěl ďábelské ódy: ÁČĎÉĚÍŇÓŘŠŤÚŮÝŽ.");
    expect(text).toContain("Čeština (rodilý mluvčí) • Angličtina (C1)");
  });

  it("embeds the four faces, links each address once and holds the photo and both icons", async () => {
    const { back } = await render(sampleCvEn);
    expect(back.raw.match(/\/FontFile2/g)).toHaveLength(4);
    const fonts = [...back.raw.matchAll(/\/BaseFont \/[A-Z]{6}\+([A-Za-z-]+)/g)].map((match) => match[1]);
    expect(new Set(fonts)).toEqual(new Set(["Roboto-Light", "Roboto-Regular", "Roboto-Bold", "FiraSans-SemiBold"]));
    expect([...new Set(back.pages[0].links)].sort()).toEqual(
      ["https://github.com/alex-example", "https://www.example.com/", "https://www.example.com/work", "https://www.linkedin.com/in/alex-example", "mailto:alex@example.com"].sort(),
    );
    expect(back.raw.match(/\/Subtype \/Image/g)).toHaveLength(3);
  });

  it("names the person in the metadata and nothing else", async () => {
    const { back } = await render(sampleCvEn);
    expect(back.info.Title).toBe("CV Alex Example");
    expect(back.info.Author).toBe("Alex Example");
    expect(back.info.Subject).toBe("Frontend Engineer");
    expect(back.raw).toMatch(/\/Lang \(en\)/);
    expect(back.raw).not.toMatch(/react-pdf|PDFKit|OwnDashboard/i);
  });

  it("draws a second page when the CV runs over", async () => {
    const content: CvContent = structuredClone(sampleCvEn);
    const job = content.sections[1].blocks[0] as CvExperienceEntry;
    for (let index = 0; index < 3; index += 1) job.bullets.push(`Long bullet ${index}: wrote, reviewed and shipped a feature that needed careful planning, many small steps and a lot of patience from everyone involved.`);
    const { layout, back } = await render(content);
    expect(back.pages).toHaveLength(2);
    expect(pdfRows(back, 1).size).toBe(layoutRows(layout, 1).size);
  });

  it("renders warm, photo included, fast enough for a preview", async () => {
    await render(sampleCvEn);
    const started = performance.now();
    await renderCvPdf({ content: sampleCvEn, assets, language: "en" });
    const elapsed = performance.now() - started;
    console.info(`[cv-pdf] warm render ${elapsed.toFixed(0)} ms`);
    expect(elapsed).toBeLessThan(400);
  });
});
