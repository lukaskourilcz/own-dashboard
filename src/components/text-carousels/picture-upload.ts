import { detectBackdrop, ONE_PIECE, removeBackdrop } from "@/lib/text-carousels/backdrop";
import { detectFlatBackdrop, knockOutBackdrop, markInk, trimClear } from "@/lib/text-carousels/logo-mark";
import type { Pixels } from "@/lib/text-carousels/palette";

/**
 * Prepares a cover or a logo file for the closing slide before it is uploaded. Unlike a photo, a picture is never
 * cropped and keeps its see-through parts: it is stored as PNG when it has any, otherwise as JPEG. A cover that
 * stands on a plain backdrop also comes cut out, so the owner can choose. The owner's own logo (`prepareLogo`) is
 * always a PNG, cropped to what shows, and loses a flat background with logo-mark.ts. The helpers at the top are
 * pure and tested; the rest needs a browser.
 */

/** The longer side of a stored cover, and of a stored logo, in pixels. */
export const COVER_SIDE = 1800;
export const LOGO_SIDE = 1000;
/** File types a cover may be. A logo may also be SVG, which is drawn into pixels here and never stored as SVG. */
export const COVER_ACCEPT = "image/jpeg,image/png,image/webp";
export const LOGO_ACCEPT = `${COVER_ACCEPT},image/svg+xml`;
/** The error a file that is not a picture fails with; any other error means the picture could not be made. */
export const NOT_IMAGE = "not-image";
/** The side of the small copy of a picture its palette is read from. */
const SAMPLE_SIDE = 64;

export type PreparedPicture = {
  blob: Blob;
  width: number;
  height: number;
  /** True when the picture has see-through pixels; it is then a PNG. */
  alpha: boolean;
  /** A copy at most 64 px on its longer side, for the palette of the covers. */
  sample: Pixels;
};

export type PreparedCover = PreparedPicture & {
  /** The picture without its plain backdrop, when it stood on one and it could be taken away. */
  cut: PreparedPicture | null;
  /** A plain backdrop was found, but taking it away left too little: the picture stays as it is. */
  backdropFailed: boolean;
  /**
   * The cut fell apart into separate shapes, as flat artwork on a white ground does when its ground goes, so the
   * check offers the picture as it is first. A photographed book stays in one piece.
   */
  cutInPieces?: boolean;
};

/**
 * What happened to a logo's background: the file had see-through parts already ("clear"), its plain background was
 * taken away ("removed"), or none was found and the logo keeps it ("kept").
 */
export type LogoStatus = "clear" | "removed" | "kept";

export type PreparedLogo = {
  /** The file as stored when the owner keeps it. `mono` is true for a mark in one colour. */
  original: PreparedPicture & { mono: boolean };
  /** The mark without its background; null when the file was clear already or no plain background was found. */
  cut: (PreparedPicture & { mono: boolean }) | null;
  status: LogoStatus;
};

/** The size a picture is stored at: its longer side at most `maxSide`. A bitmap is never made larger. */
export function scaledSize(width: number, height: number, maxSide: number, enlarge = false): { width: number; height: number } {
  const longer = Math.max(width, height);
  if (!(longer > 0)) return { width: 1, height: 1 };
  const scale = enlarge ? maxSide / longer : Math.min(1, maxSide / longer);
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** PNG keeps see-through parts; anything opaque is smaller as JPEG. */
export function outputType(alpha: boolean): "image/png" | "image/jpeg" {
  return alpha ? "image/png" : "image/jpeg";
}

/** Whether any pixel is less than fully opaque. */
export function hasAlpha(data: ArrayLike<number>): boolean {
  for (let index = 3; index < data.length; index += 4) if (data[index] < 255) return true;
  return false;
}

/** A number with a unit, as an SVG width or height: "24", "24px", "2.5em". Null for a percentage or nonsense. */
function length(value: string | null | undefined): { value: number; unit: string } | null {
  const match = value?.trim().match(/^(\d*\.?\d+(?:e[+-]?\d+)?)\s*([a-z]*)$/i);
  if (!match) return null;
  const number = Number(match[1]);
  const unit = match[2].toLowerCase() === "px" ? "" : match[2].toLowerCase();
  return number > 0 && Number.isFinite(number) ? { value: number, unit } : null;
}

/** Pixels in one unit of an absolute length; "" is a plain number or px. Font and page units are not here. */
const PX_PER_UNIT = new Map<string, number>([["", 1], ["pt", 4 / 3], ["pc", 16], ["in", 96], ["cm", 96 / 2.54], ["mm", 96 / 25.4], ["q", 96 / 101.6]]);

/**
 * The size an SVG draws at, from its root's width, height and viewBox: width over height when both are absolute
 * lengths or share a unit, otherwise the viewBox's. Many logo files have only a viewBox, which a browser would draw
 * at 300 × 150 or not at all. `viewBox` is what to draw when the file has none: its width and height in pixels, as
 * the drawing inside is in pixels, so a file sized in centimetres shows whole. Null when nothing tells a size.
 */
export function svgBox(attributes: { width?: string | null; height?: string | null; viewBox?: string | null }): { ratio: number; viewBox: string } | null {
  const width = length(attributes.width);
  const height = length(attributes.height);
  const box = attributes.viewBox?.trim().split(/[\s,]+/).map(Number);
  const boxOk = box && box.length === 4 && box.every(Number.isFinite) && box[2] > 0 && box[3] > 0;
  const wide = width && PX_PER_UNIT.get(width.unit);
  const high = height && PX_PER_UNIT.get(height.unit);
  if (width && height && wide && high) {
    const pixels = { width: width.value * wide, height: height.value * high };
    return { ratio: pixels.width / pixels.height, viewBox: boxOk ? box.join(" ") : `0 0 ${pixels.width} ${pixels.height}` };
  }
  if (width && height && width.unit === height.unit && boxOk) return { ratio: width.value / height.value, viewBox: box.join(" ") };
  if (boxOk) return { ratio: box[2] / box[3], viewBox: box.join(" ") };
  return null;
}

/** Every pixel's colour on a grid of at most `side` points a side, for the palette. */
export function samplePixels(pixels: Pixels, side = SAMPLE_SIDE): Pixels & { data: Uint8ClampedArray<ArrayBuffer> } {
  const size = scaledSize(pixels.width, pixels.height, side);
  const data = new Uint8ClampedArray(size.width * size.height * 4);
  for (let y = 0; y < size.height; y += 1) {
    const sourceY = Math.min(pixels.height - 1, Math.floor(((y + 0.5) * pixels.height) / size.height));
    for (let x = 0; x < size.width; x += 1) {
      const sourceX = Math.min(pixels.width - 1, Math.floor(((x + 0.5) * pixels.width) / size.width));
      const from = (sourceY * pixels.width + sourceX) * 4;
      const to = (y * size.width + x) * 4;
      for (let channel = 0; channel < 4; channel += 1) data[to + channel] = pixels.data[from + channel];
    }
  }
  return { data, width: size.width, height: size.height };
}

function canvasOf(width: number, height: number): { canvas: HTMLCanvasElement; context: CanvasRenderingContext2D } {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("canvas-unavailable");
  return { canvas, context };
}

function isSvg(file: Blob): boolean {
  return file.type === "image/svg+xml" || (file instanceof File && /\.svg$/i.test(file.name));
}

/**
 * Draws an SVG into a canvas. The file is read as text and given an explicit size from its own width, height or
 * viewBox, then drawn through an image, so its scripts never run.
 */
async function drawSvg(file: Blob, maxSide: number): Promise<{ context: CanvasRenderingContext2D; width: number; height: number }> {
  const svg = new DOMParser().parseFromString(await file.text(), "image/svg+xml");
  const root = svg.documentElement;
  if (root.nodeName.toLowerCase() !== "svg" || svg.getElementsByTagName("parsererror").length) throw new Error(NOT_IMAGE);
  const box = svgBox({ width: root.getAttribute("width"), height: root.getAttribute("height"), viewBox: root.getAttribute("viewBox") });
  if (!box) throw new Error(NOT_IMAGE);
  const size = box.ratio >= 1 ? { width: maxSide, height: Math.max(1, Math.round(maxSide / box.ratio)) } : { width: Math.max(1, Math.round(maxSide * box.ratio)), height: maxSide };
  root.setAttribute("viewBox", box.viewBox);
  root.setAttribute("width", String(size.width));
  root.setAttribute("height", String(size.height));
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: "image/svg+xml" }));
  try {
    const image = new Image();
    image.decoding = "async";
    image.src = url;
    await image.decode().catch(() => { throw new Error(NOT_IMAGE); });
    const { context } = canvasOf(size.width, size.height);
    context.drawImage(image, 0, 0, size.width, size.height);
    return { context, ...size };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Draws a JPEG, PNG or WebP into a canvas, at most `maxSide` on its longer side. */
async function drawBitmap(file: Blob, maxSide: number): Promise<{ context: CanvasRenderingContext2D; width: number; height: number }> {
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error(NOT_IMAGE); });
  try {
    const size = scaledSize(bitmap.width, bitmap.height, maxSide);
    const { context } = canvasOf(size.width, size.height);
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, 0, 0, size.width, size.height);
    return { context, ...size };
  } finally {
    bitmap.close();
  }
}

function encode(pixels: { data: Uint8ClampedArray<ArrayBuffer>; width: number; height: number }, alpha: boolean): Promise<Blob> {
  const { canvas, context } = canvasOf(pixels.width, pixels.height);
  context.putImageData(new ImageData(pixels.data, pixels.width, pixels.height), 0, 0);
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("upload-encode-failed"))), outputType(alpha), alpha ? undefined : 0.9));
}

/**
 * A picture file as it is uploaded: at most `maxSide` on its longer side, PNG with see-through parts, otherwise
 * JPEG at 0.9. An SVG is allowed only with `svg` and is drawn at `maxSide` on its longer side. With `backdrop` a
 * picture without see-through parts that stands on a plain backdrop also comes cut out. A file that cannot be
 * read as a picture fails with NOT_IMAGE.
 */
export async function preparePicture(file: Blob, maxSide: number, options: { svg?: boolean; backdrop?: boolean } = {}): Promise<PreparedCover> {
  if (isSvg(file) && !options.svg) throw new Error(NOT_IMAGE);
  const { context, width, height } = isSvg(file) ? await drawSvg(file, maxSide) : await drawBitmap(file, maxSide);
  const image = context.getImageData(0, 0, width, height);
  const pixels = { data: image.data, width, height };
  // A JPEG has no see-through pixels; reading them is skipped.
  const alpha = file.type !== "image/jpeg" && hasAlpha(pixels.data);
  const original: PreparedPicture = { blob: await encode(pixels, alpha), width, height, alpha, sample: samplePixels(pixels) };
  if (!options.backdrop || alpha) return { ...original, cut: null, backdropFailed: false };
  const backdrop = detectBackdrop(pixels);
  if (!backdrop) return { ...original, cut: null, backdropFailed: false };
  const cut = removeBackdrop(pixels, backdrop);
  if (!cut) return { ...original, cut: null, backdropFailed: true };
  return { ...original, cut: { blob: await encode(cut, true), width: cut.width, height: cut.height, alpha: true, sample: samplePixels(cut) }, backdropFailed: false, cutInPieces: cut.whole < ONE_PIECE };
}

/** A logo's pixels as a stored PNG, whatever its see-through parts, with what the editor needs to know of it. */
async function logoPicture(pixels: { data: Uint8ClampedArray<ArrayBuffer>; width: number; height: number }, alpha: boolean): Promise<PreparedPicture & { mono: boolean }> {
  // Always PNG: a logo stored as JPEG would ring around its letters.
  const blob = await encode(pixels, true);
  return { blob, width: pixels.width, height: pixels.height, alpha, sample: samplePixels(pixels), mono: markInk(pixels).mono };
}

/**
 * A logo file as it is uploaded: PNG, at most LOGO_SIDE on its longer side; an SVG is allowed and drawn at that
 * size. A file with see-through parts is "clear": it is only cropped to what shows. A file on a flat background of
 * any colour comes with a cut-out copy too, the background taken away also inside its letters ("removed"), for the
 * owner to check. Any other file keeps its background ("kept"), and its colour cannot be changed. `mono` tells a
 * mark in one colour. A file that cannot be read as a picture fails with NOT_IMAGE.
 */
export async function prepareLogo(file: Blob): Promise<PreparedLogo> {
  const { context, width, height } = isSvg(file) ? await drawSvg(file, LOGO_SIDE) : await drawBitmap(file, LOGO_SIDE);
  const pixels = { data: context.getImageData(0, 0, width, height).data, width, height };
  // A JPEG has no see-through pixels; reading them is skipped.
  const alpha = file.type !== "image/jpeg" && hasAlpha(pixels.data);
  if (alpha) {
    // A file with nothing that shows is kept whole: there is nothing to crop it to.
    const trimmed = trimClear(pixels) ?? pixels;
    return { original: await logoPicture(trimmed, true), cut: null, status: "clear" };
  }
  const original = await logoPicture(pixels, false);
  const backdrop = detectFlatBackdrop(pixels);
  const cut = backdrop ? knockOutBackdrop(pixels, backdrop) : null;
  if (!cut) return { original, cut: null, status: "kept" };
  return { original, cut: await logoPicture(cut, true), status: "removed" };
}

/** A small copy of a picture that is already loaded, for the palette; null where no canvas can be made. */
export function imageSample(image: CanvasImageSource & { width: number; height: number }): Pixels | null {
  if (typeof document === "undefined") return null;
  const width = image instanceof HTMLImageElement ? image.naturalWidth : image.width;
  const height = image instanceof HTMLImageElement ? image.naturalHeight : image.height;
  if (!width || !height) return null;
  const size = scaledSize(width, height, SAMPLE_SIDE);
  try {
    const { context } = canvasOf(size.width, size.height);
    context.drawImage(image, 0, 0, size.width, size.height);
    return { data: context.getImageData(0, 0, size.width, size.height).data, width: size.width, height: size.height };
  } catch {
    return null;
  }
}
