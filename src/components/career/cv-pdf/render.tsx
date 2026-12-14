import { pdf } from "@react-pdf/renderer";
import type { CvContent } from "@/lib/cv-content";
import type { CvLanguage } from "@/lib/cv-versions";
import { layoutCv, type CvLayout, type CvMeasurer } from "@/lib/cv-layout/layout";
import { CvPdfDocument, type CvAssets } from "./cv-pdf-document";
import { createCvMeasurer, loadCvFonts, registerCvFonts } from "./fonts";

/**
 * The one way a CV becomes a PDF, in the browser and in node tests: load the fonts, lay the content out, draw it.
 * A download always renders afresh from the content it is given, never from an earlier preview.
 */

export type CvRenderInput = { content: CvContent; assets: CvAssets; language: CvLanguage; role?: string };

let measurer: CvMeasurer | null = null;

/** Registers and loads the fonts once; resolves to the measurer the layout needs. */
export async function prepareCvFonts(resolve?: (file: string) => string): Promise<CvMeasurer> {
  registerCvFonts(resolve);
  await loadCvFonts();
  measurer ??= createCvMeasurer();
  return measurer;
}

export async function renderCvPdf(input: CvRenderInput): Promise<{ blob: Blob; layout: CvLayout }> {
  const fonts = await prepareCvFonts();
  const layout = layoutCv(input.content, fonts);
  const name = input.content.header.name.trim();
  const blob = await pdf(
    <CvPdfDocument
      layout={layout}
      assets={input.assets}
      measurer={fonts}
      meta={{ title: name ? `CV ${name}` : "CV", author: name, subject: input.role?.trim() || undefined, language: input.language }}
    />,
  ).toBlob();
  return { blob, layout };
}

/** Renders the content now and saves it under `fileName` through a temporary object URL. */
export async function downloadCvPdf(input: CvRenderInput, fileName: string): Promise<CvLayout> {
  const { blob, layout } = await renderCvPdf(input);
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.rel = "noopener";
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  // Revoking in the same tick can cancel the download in some browsers.
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return layout;
}
