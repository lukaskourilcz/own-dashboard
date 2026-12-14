import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import type { CvAssets } from "@/components/career/cv-pdf/cv-pdf-document";
import { prepareCvFonts, renderCvPdf } from "@/components/career/cv-pdf/render";
import { readCvContent, type CvContent } from "@/lib/cv-content";

/**
 * Opt-in fidelity renders of real CVs, kept outside the repository (docs/career-letters-and-cv.md). Skipped unless
 * CV_FIDELITY_DIR names a folder with `content/<name>.json` (final schema) and `assets/` holding `photo.jpg` or
 * `photo.png`, `icon-linkedin.png` and `icon-github.png`. Each CV is checked with `readCvContent` and rendered with the
 * committed template and fonts to `<dir>/out/<name>.template.pdf`, for comparison with the Google Docs export.
 * The output names only counts and issue paths, never CV text. This file holds no CV content.
 */
const DIR = process.env.CV_FIDELITY_DIR;

function asset(dir: string, ...names: string[]): string | null {
  for (const name of names) {
    const file = path.join(dir, "assets", name);
    if (existsSync(file)) return `data:image/${name.endsWith(".png") ? "png" : "jpeg"};base64,${readFileSync(file).toString("base64")}`;
  }
  return null;
}

/** The photo and icon keys of a CV point at the local files by their place in the header, whatever the keys say. */
function localAssets(dir: string, content: CvContent): CvAssets {
  const assets: CvAssets = {};
  const pairs: [string | null | undefined, string | null][] = [
    [content.header.photo?.storageKey, asset(dir, "photo.jpg", "photo.png")],
    [content.header.linkedin?.iconKey, asset(dir, "icon-linkedin.png")],
    [content.header.github?.iconKey, asset(dir, "icon-github.png")],
  ];
  for (const [key, url] of pairs) if (key && url) assets[key] = url;
  return assets;
}

describe.skipIf(!DIR)("CV fidelity renders (local, private content)", () => {
  beforeAll(async () => {
    await prepareCvFonts((file) => path.resolve("public/cv/fonts", file));
  });

  it("validates and renders every CV in the folder", async () => {
    const dir = DIR!;
    const names = readdirSync(path.join(dir, "content")).filter((name) => name.endsWith(".json")).sort();
    expect(names.length).toBeGreaterThan(0);
    mkdirSync(path.join(dir, "out"), { recursive: true });
    const report: string[] = [];
    for (const name of names) {
      const read = readCvContent(JSON.parse(readFileSync(path.join(dir, "content", name), "utf8")));
      if (!read.ok) {
        report.push(`${name}: ${read.issues.map((issue) => `${issue.path} ${issue.code}`).join(", ")}`);
        continue;
      }
      const language = name.includes("-cs") ? "cs" : "en";
      const { blob, layout } = await renderCvPdf({ content: read.content, assets: localAssets(dir, read.content), language });
      writeFileSync(path.join(dir, "out", name.replace(/\.json$/, ".template.pdf")), new Uint8Array(await blob.arrayBuffer()));
      const lines = new Set(layout.pages.flatMap((page, index) => page.items.flatMap((item) => (item.kind === "text" ? [`${index}:${item.baseline.toFixed(2)}`] : [])))).size;
      const { fit } = layout;
      report.push(
        `${name}: pages ${fit.pages}, rows ${lines}, fits ${fit.fits}, room ${fit.roomPt.toFixed(2)} pt (${fit.roomLines} lines)` +
          `, header too wide ${fit.headerTooWide.length}, rows too wide ${fit.rowsTooWide.length}, missing glyphs ${fit.missingGlyphs.length}`,
      );
    }
    console.log(report.join("\n"));
    expect(report.filter((line) => !line.includes(": pages "))).toEqual([]);
  });
});
