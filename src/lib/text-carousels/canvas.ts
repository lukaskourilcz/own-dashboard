import { SLIDE_HEIGHT, SLIDE_WIDTH, type Deck, type Photo, type Slide } from "./model";
import { FONT_FAMILY, fontCss, layoutSlide, memoMeasureFor, type FontWeight, type MeasureFor, type SlideLayout } from "./layout";

/**
 * Browser-only drawing of slide layouts. The editor preview, the thumbnails and the exported PNG all go through
 * `drawSlide`, so the downloaded picture is exactly what the editor shows.
 */

export const STUDIO_FONT_FILES: ReadonlyArray<{ weight: FontWeight; url: string }> = [
  { weight: 600, url: "/design-studio/fonts/figtree-600.ttf" },
  { weight: 800, url: "/design-studio/fonts/figtree-800.ttf" },
  { weight: 900, url: "/design-studio/fonts/figtree-900.ttf" },
];

let fontsReady: Promise<void> | null = null;

/** Loads Figtree once per page; a failed load can be retried. */
export function loadStudioFonts(): Promise<void> {
  if (!fontsReady) {
    fontsReady = Promise.all(
      STUDIO_FONT_FILES.map(async ({ weight, url }) => {
        const face = new FontFace(FONT_FAMILY, `url(${url})`, { weight: String(weight), style: "normal", display: "block" });
        await face.load();
        document.fonts.add(face);
      }),
    ).then(() => undefined);
    fontsReady.catch(() => { fontsReady = null; });
  }
  return fontsReady;
}

/** Widths measured by the canvas in the loaded font, kerning included. */
export function canvasMeasureFor(): MeasureFor {
  const context = document.createElement("canvas").getContext("2d");
  if (!context) throw new Error("canvas-unavailable");
  return memoMeasureFor((font) => (text) => {
    context.font = fontCss(font);
    return context.measureText(text).width;
  });
}

export type PhotoImage = ImageBitmap | HTMLImageElement;

export function photoKey(photo: Photo): string {
  return photo.kind === "upload" ? `upload:${photo.path}` : `pexels:${photo.src}`;
}

/** A Pexels original at a given width; Pexels resizes on its CDN. */
export function pexelsSized(src: string, width: number): string {
  return `${src}?auto=compress&cs=tinysrgb&w=${width}`;
}

/** Loads a photo so a canvas can draw it without being tainted: uploads as blobs, Pexels with CORS. */
export async function loadPhoto(photo: Photo, download: (path: string) => Promise<Blob>): Promise<PhotoImage> {
  if (photo.kind === "upload") return createImageBitmap(await download(photo.path));
  const image = new Image();
  image.crossOrigin = "anonymous";
  image.referrerPolicy = "no-referrer";
  image.decoding = "async";
  image.src = pexelsSized(photo.src, 2000);
  await image.decode();
  return image;
}

function imageSize(image: PhotoImage): { width: number; height: number } {
  return image instanceof HTMLImageElement ? { width: image.naturalWidth, height: image.naturalHeight } : { width: image.width, height: image.height };
}

/** Covers the slide with the photo, keeping the focus point as close to its place as the crop allows. */
function drawCover(context: CanvasRenderingContext2D, image: PhotoImage, focus: { x: number; y: number }) {
  const { width, height } = imageSize(image);
  if (!width || !height) return;
  const scale = Math.max(SLIDE_WIDTH / width, SLIDE_HEIGHT / height);
  const drawWidth = width * scale;
  const drawHeight = height * scale;
  context.drawImage(image, (SLIDE_WIDTH - drawWidth) * focus.x, (SLIDE_HEIGHT - drawHeight) * focus.y, drawWidth, drawHeight);
}

export function drawSlide(context: CanvasRenderingContext2D, layout: SlideLayout, photos: ReadonlyMap<string, PhotoImage>, scale = 1) {
  context.save();
  context.setTransform(scale, 0, 0, scale, 0, 0);
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  for (const op of layout.ops) {
    if (op.kind === "photo") {
      context.globalAlpha = 1;
      context.fillStyle = op.ground;
      context.fillRect(0, 0, SLIDE_WIDTH, SLIDE_HEIGHT);
      const image = op.photo ? photos.get(photoKey(op.photo)) : undefined;
      if (op.photo && image) drawCover(context, image, op.photo.focus);
    } else if (op.kind === "rect") {
      context.globalAlpha = op.alpha;
      context.fillStyle = op.color;
      context.fillRect(op.x, op.y, op.w, op.h);
    } else {
      context.globalAlpha = 1;
      context.font = fontCss(op.font);
      context.fillStyle = op.color;
      context.textAlign = op.align;
      context.textBaseline = "alphabetic";
      context.fillText(op.text, op.x, op.y);
    }
  }
  context.restore();
}

export function renderSlideBlob(slide: Slide, deck: Deck, measureFor: MeasureFor, photos: ReadonlyMap<string, PhotoImage>): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = SLIDE_WIDTH;
  canvas.height = SLIDE_HEIGHT;
  const context = canvas.getContext("2d");
  if (!context) return Promise.reject(new Error("canvas-unavailable"));
  drawSlide(context, layoutSlide(slide, deck, measureFor), photos);
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("export-failed"))), "image/png"));
}

/** An ASCII file stem from a title: "Noční vlak" → "nocni-vlak". */
export function fileStem(title: string): string {
  const stem = title.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  return stem || "karusel";
}

export function slideFileName(title: string, index: number): string {
  return `${fileStem(title)}-${String(index + 1).padStart(2, "0")}.png`;
}

/** Shrinks a picture to at most 2,400 px on its longer side and re-encodes it as JPEG before upload. */
export async function prepareUpload(file: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 2400 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("canvas-unavailable");
  context.imageSmoothingQuality = "high";
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("upload-encode-failed"))), "image/jpeg", 0.9));
}
