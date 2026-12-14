/**
 * pdf.js for the CV preview. The legacy build, because the modern one calls `Map.prototype.getOrInsertComputed`,
 * which older Chromium builds (Playwright's included) lack. Loaded only when the editor opens.
 */
type PdfJs = typeof import("pdfjs-dist/legacy/build/pdf.mjs");

let loading: Promise<PdfJs> | null = null;

export function getPdfjs(): Promise<PdfJs> {
  loading ??= import("pdfjs-dist/legacy/build/pdf.mjs").then((pdfjs) => {
    pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url).toString();
    return pdfjs;
  }).catch((error: unknown) => {
    loading = null;
    throw error;
  });
  return loading;
}

/** Draws every page of a PDF into a new canvas `cssWidth` CSS pixels wide, sharp on high-density screens. */
export async function drawPdfPages(bytes: Uint8Array, cssWidth: number): Promise<HTMLCanvasElement[]> {
  const pdfjs = await getPdfjs();
  // pdf.js detaches the buffer it is given; the caller keeps its copy for a redraw.
  const task = pdfjs.getDocument({ data: bytes.slice() });
  try {
    const doc = await task.promise;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const canvases: HTMLCanvasElement[] = [];
    for (let number = 1; number <= doc.numPages; number += 1) {
      const page = await doc.getPage(number);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: (cssWidth / base.width) * ratio });
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      canvas.style.width = `${Math.round(cssWidth)}px`;
      canvas.style.height = `${Math.round((viewport.height / viewport.width) * cssWidth)}px`;
      await page.render({ canvas, viewport }).promise;
      canvases.push(canvas);
    }
    return canvases;
  } finally {
    await task.destroy();
  }
}
