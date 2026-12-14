import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { prepareCvFonts, renderCvPdf } from "@/components/career/cv-pdf/render";
import type { CvAssets } from "@/components/career/cv-pdf/cv-pdf-document";
import type { CvContent, CvExperienceEntry } from "@/lib/cv-content";
import type { CvLayout } from "@/lib/cv-layout/layout";
import { PAGE_HEIGHT } from "@/lib/cv-layout/template";
import { SAMPLE_GITHUB_ICON_KEY, SAMPLE_LINKEDIN_ICON_KEY, SAMPLE_PHOTO_KEY, sampleCvCs, sampleCvEn } from "@/lib/demo/cv-sample";
import { pngDataUrl, rgbaPng, solidPng } from "../helpers/png";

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

  it("draws an uploaded icon with a transparent background over the white page, filling its 15 pt box", async () => {
    // A blue disc on a fully transparent 256 px square, as the editor stores a logo: the transparent pixels are black
    // with alpha 0, so a PDF that lost the alpha would print a black square around the disc.
    const side = 256;
    const disc = rgbaPng(side, side, (x, y) => (Math.hypot(x + 0.5 - side / 2, y + 0.5 - side / 2) <= side * 0.4 ? [10, 102, 194, 255] : [0, 0, 0, 0]));
    const key = "00000000-0000-0000-0000-000000000000/00000000-0000-0000-0000-0000000000b1.png";
    const content = structuredClone(sampleCvEn);
    content.header.linkedin!.iconKey = key;
    const { blob, layout } = await renderCvPdf({ content, assets: { ...assets, [key]: pngDataUrl(disc) }, language: "en" });
    const box = layout.pages[0].items.find((item) => item.kind === "image" && item.storageKey === key);
    expect(box).toMatchObject({ x: 380.7, y: 41.25, w: 15, h: 15, fit: "contain" });
    const { x, y } = box as { x: number; y: number };

    const bytes = new Uint8Array(await blob.arrayBuffer());
    // The alpha travels as a soft mask beside the colour data.
    expect(Buffer.from(bytes).toString("latin1")).toMatch(/\/SMask \d+ 0 R/);

    // Only the box and 2 pt around it, at 8 px per point.
    const scale = 8;
    const margin = 2;
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const task = pdfjs.getDocument({ data: bytes.slice(), useSystemFonts: false });
    const doc = await task.promise;
    const page = await doc.getPage(1);
    const viewport = page.getViewport({ scale, offsetX: -(x - margin) * scale, offsetY: -(y - margin) * scale });
    const size = Math.round((15 + 2 * margin) * scale);
    const { canvas, context } = (doc.canvasFactory as { create: (w: number, h: number) => { canvas: HTMLCanvasElement; context: CanvasRenderingContext2D } }).create(size, size);
    await page.render({ canvas, viewport }).promise;
    const pixels = context.getImageData(0, 0, size, size).data;
    await task.destroy();
    /** The colour at a point given in PDF points from the box's top left corner. */
    const at = (dx: number, dy: number) => {
      const index = (Math.floor((margin + dy) * scale) * size + Math.floor((margin + dx) * scale)) * 4;
      return [pixels[index], pixels[index + 1], pixels[index + 2]];
    };
    const isWhite = ([r, g, b]: number[]) => r > 245 && g > 245 && b > 245;
    const isBlue = ([r, g, b]: number[]) => Math.abs(r - 10) < 12 && Math.abs(g - 102) < 12 && Math.abs(b - 194) < 12;

    expect(at(7.5, 7.5), "centre").toSatisfy(isBlue);
    for (const [dx, dy] of [[0.5, 0.5], [14.5, 0.5], [0.5, 14.5], [14.5, 14.5]]) expect(at(dx, dy), `corner ${dx},${dy}`).toSatisfy(isWhite);
    // The disc is 80% of the picture, so 12 pt of the box's middle row are blue, centred in the box.
    const row = Array.from({ length: 15 * scale }, (_, column) => isBlue(at(column / scale + 0.5 / scale, 7.5)));
    const first = row.indexOf(true);
    const last = row.lastIndexOf(true);
    expect((last - first + 1) / scale).toBeCloseTo(12, 0);
    expect((first + last + 1) / 2 / scale).toBeCloseTo(7.5, 0);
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
