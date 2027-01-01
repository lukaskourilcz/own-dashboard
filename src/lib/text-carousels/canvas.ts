import { bestText, contrast, NEAR_BLACK, WHITE } from "./color";
import { cssFamily, facesFor, handFace, type FontFamily } from "./fonts";
import { INKS } from "./handwriting";
import { instantLookOf } from "./instants";
import { fontCss, layoutSlide, memoMeasureFor, type Box, type DrawOp, type DrawShadow, type HandOp, type MeasureFor, type PhotoBoxOp, type SlideLayout, type SlidePosition, type SlideWarning } from "./layout";
import { coverStyle, pictureKey, SLIDE_WIDTH, slideHeight, textStyle, type Deck, type Photo, type Slide } from "./model";

/**
 * Browser-only drawing of slide layouts. The editor preview, the thumbnails and the exported pictures all go
 * through `drawSlide`, so a downloaded picture is exactly what the editor shows.
 */

type Face = { family: FontFamily; weight: number; url: string };
const loaded = new Map<string, Promise<void>>();

/** Loads font faces once per page; a failed face can be tried again. */
export function loadFaces(faces: ReadonlyArray<Face>): Promise<void> {
  return Promise.all(faces.map((face) => {
    let wait = loaded.get(face.url);
    if (!wait) {
      wait = (async () => {
        const font = new FontFace(cssFamily(face.family), `url(${face.url})`, { weight: String(face.weight), style: "normal", display: "block" });
        await font.load();
        document.fonts.add(font);
      })();
      wait.catch(() => loaded.delete(face.url));
      loaded.set(face.url, wait);
    }
    return wait;
  })).then(() => undefined);
}

/** Every face the carousel draws with, the slides' own choices included. */
export function deckFaces(deck: Deck): Face[] {
  const faces = new Map<string, Face>();
  const add = (list: Face[]) => { for (const face of list) faces.set(face.url, face); };
  add(facesFor(deck.style.bodyFont, deck.style.titleFont));
  for (const slide of deck.slides) {
    if (slide.kind === "text" && slide.style?.bodyFont) add(facesFor(textStyle(deck, slide).bodyFont, deck.style.titleFont));
    if (slide.kind === "cover" && slide.style?.titleFont) add(facesFor(deck.style.bodyFont, coverStyle(deck, slide).titleFont));
    // The pen's face starts loading with the first instant photo, so the first typed letter does not wait for it.
    if (slide.kind === "cover" && slide.instants?.length) add([handFace(INKS[instantLookOf(slide).ink].family)]);
  }
  return [...faces.values()];
}

/** The faces every new carousel starts with. */
export function loadStudioFonts(): Promise<void> {
  return loadFaces(facesFor("figtree", "figtree"));
}

/** Widths measured by the canvas in the loaded faces, kerning included. */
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

/**
 * How large a photo is loaded. "full" is what the preview and the download draw. "thumb" is a small copy for
 * thumbnails: a 2,000 × 3,000 px photo takes about 24 MB once decoded, a 400 px wide copy under 1 MB.
 */
export type PhotoTier = "full" | "thumb";
/** Width a Pexels photo is asked for at full size, in pixels. An upload is decoded at the size it was stored. */
export const FULL_WIDTH = 2000;
/** Width of a small copy, in pixels: twice the widest thumbnail (168 px) with room to spare. */
export const THUMB_WIDTH = 400;

/**
 * Loads a photo so a canvas can draw it without being tainted: uploads as blobs, Pexels with CORS. The full size
 * is loaded the same way whether or not small copies are in use, so a download is drawn from the same pixels.
 */
export async function loadPhoto(photo: Photo, download: (path: string) => Promise<Blob>, tier: PhotoTier = "full"): Promise<PhotoImage> {
  if (photo.kind === "upload") {
    const blob = await download(photo.path);
    if (tier === "full") return createImageBitmap(blob);
    // A browser that cannot shrink while decoding gives the photo at its own size instead.
    return createImageBitmap(blob, { resizeWidth: THUMB_WIDTH, resizeQuality: "high" }).catch(() => createImageBitmap(blob));
  }
  const image = new Image();
  image.crossOrigin = "anonymous";
  image.referrerPolicy = "no-referrer";
  image.decoding = "async";
  image.src = pexelsSized(photo.src, tier === "full" ? FULL_WIDTH : THUMB_WIDTH);
  await image.decode();
  return image;
}

/** Where a canvas finds a decoded photo by its key; a Map of photos is one. */
export type PhotoSource = { get(key: string): PhotoImage | undefined };

/** Looks in `first`, then in `second`: a canvas draws the other size of a photo while its own is not loaded. */
export function eitherPhoto(first: PhotoSource, second?: PhotoSource): PhotoSource {
  return second ? { get: (key) => first.get(key) ?? second.get(key) } : first;
}

/** An image's own size. Outside a browser, as in node tests, there is no HTMLImageElement and any image is a bitmap. */
function imageSize(image: PhotoImage): { width: number; height: number } {
  const element = typeof HTMLImageElement !== "undefined" && image instanceof HTMLImageElement;
  return element ? { width: image.naturalWidth, height: image.naturalHeight } : { width: image.width, height: image.height };
}

/**
 * The photo's crop drawn `ratio` times smaller. Stretched back to full size with smoothing it comes out blurred,
 * which stands in for the blur filter where a canvas has none. Null when no canvas can be made.
 */
function shrunkCopy(image: PhotoImage, areaWidth: number, areaHeight: number, x: number, y: number, drawWidth: number, drawHeight: number, ratio: number): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null;
  const small = document.createElement("canvas");
  small.width = Math.max(1, Math.round(areaWidth * ratio));
  small.height = Math.max(1, Math.round(areaHeight * ratio));
  const context = small.getContext("2d");
  if (!context) return null;
  context.imageSmoothingQuality = "high";
  context.drawImage(image, x * ratio, y * ratio, drawWidth * ratio, drawHeight * ratio);
  return small;
}

/**
 * Where an image of iw × ih is drawn to cover an area of aw × ah, zoomed around its focus point and kept as close to
 * it as the crop allows: x and y from the area's corner, w and h the drawn size.
 */
export function coverFit(iw: number, ih: number, aw: number, ah: number, focus: { x: number; y: number }, zoom = 1): Box {
  const fit = Math.max(aw / iw, ah / ih) * zoom;
  const w = iw * fit;
  const h = ih * fit;
  return { x: (aw - w) * focus.x, y: (ah - h) * focus.y, w, h };
}

/** A rounded box as the current path; a plain one where the canvas cannot round corners. */
function boxPath(context: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, radius: number) {
  context.beginPath();
  if (radius > 0 && typeof context.roundRect === "function") context.roundRect(x, y, w, h, radius);
  else context.rect(x, y, w, h);
}

/**
 * Covers an area with the photo, then applies the blur, greys and black veil the owner chose. Everything is
 * clipped to the area, so a blurred edge or a fill never reaches past it: the whole slide for a slide's photo, the
 * window of an instant photo's frame for its own photo.
 */
export function drawCovered(context: CanvasRenderingContext2D, image: PhotoImage, photo: Photo, area: Box, scale: number) {
  const { width, height } = imageSize(image);
  if (!width || !height || !(area.w > 0 && area.h > 0)) return;
  const blur = photo.blur ?? 0;
  // A blurred edge fades to transparent, so a blurred photo is drawn a little larger than its area.
  const bleed = blur * 2;
  const grown = { x: area.x - bleed, y: area.y - bleed, w: area.w + 2 * bleed, h: area.h + 2 * bleed };
  const fit = coverFit(width, height, grown.w, grown.h, photo.focus, photo.zoom ?? 1);
  // Asked of the context as a plain object, so the type keeps its drawing methods in both branches.
  const hasFilter = "filter" in (context as object);
  context.save();
  boxPath(context, area.x, area.y, area.w, area.h, 0);
  context.clip();
  context.save();
  if (hasFilter) {
    const filters = [blur > 0 ? `blur(${blur * scale}px)` : "", photo.gray ? "grayscale(1)" : ""].filter(Boolean).join(" ");
    if (filters) context.filter = filters;
    context.drawImage(image, grown.x + fit.x, grown.y + fit.y, fit.w, fit.h);
  } else {
    // Safari, and so every browser on an iPhone, has no canvas filter and would draw the photo sharp and in colour.
    const small = blur > 0 ? shrunkCopy(image, grown.w, grown.h, fit.x, fit.y, fit.w, fit.h, 1 / (2 * blur)) : null;
    if (small) {
      context.imageSmoothingQuality = "high";
      context.drawImage(small, grown.x, grown.y, grown.w, grown.h);
    } else context.drawImage(image, grown.x + fit.x, grown.y + fit.y, fit.w, fit.h);
    if (photo.gray) {
      // A fill that keeps each pixel's lightness and takes the black's saturation, which is none.
      context.globalCompositeOperation = "saturation";
      context.fillStyle = "#000000";
      context.fillRect(area.x, area.y, area.w, area.h);
    }
  }
  context.restore();
  if (photo.darken) {
    context.globalAlpha = photo.darken;
    context.fillStyle = "#000000";
    context.fillRect(area.x, area.y, area.w, area.h);
  }
  context.restore();
}

type ImageOp = Extract<DrawOp, { kind: "image" }>;
type GradientOp = Extract<DrawOp, { kind: "gradient" }>;

/** Sets a shadow in slide pixels. Canvas shadows ignore the transform, so blur and offset are scaled here. */
function castShadow(context: CanvasRenderingContext2D, shadow: DrawShadow, scale: number) {
  context.shadowColor = shadow.color;
  context.shadowBlur = shadow.blur * scale;
  context.shadowOffsetX = 0;
  context.shadowOffsetY = shadow.offsetY * scale;
}

/**
 * A cover or a logo file, whole in its box; the layout gives the box the picture's own shape. While the picture is
 * not loaded, or failed, a faint box in the placeholder colour stands in; a download stops before it would draw one.
 *
 * A picture with see-through parts is drawn once, with its shadow, so the shadow follows its shape. Drawn twice,
 * its half see-through edges would come out darker. An opaque picture casts its shadow from its rounded box, is
 * drawn clipped to that box and gets the edge line the layout asks for. Every shadow is set between save and
 * restore, so nothing drawn after the picture gets one.
 *
 * With `ink` the picture's shape is drawn in one flat colour and its see-through parts stay clear. "auto" asks
 * `auto` for the colour, white without it. Only a picture with see-through parts is inked: an opaque one would
 * become a filled box. Where no inked copy can be made, the placeholder stands in.
 */
function drawPicture(context: CanvasRenderingContext2D, op: ImageOp, photos: PhotoSource, scale: number, auto?: () => string) {
  const loaded = photos.get(pictureKey(op.picture));
  const ink = op.ink && op.picture.alpha ? (op.ink === "auto" ? (auto?.() ?? WHITE) : op.ink) : null;
  const image = loaded && ink ? inkedCopy(loaded, ink) : loaded;
  if (!image) {
    context.globalAlpha = 0.12;
    context.fillStyle = op.placeholder;
    boxPath(context, op.x, op.y, op.w, op.h, op.radius);
    context.fill();
    return;
  }
  if (op.picture.alpha) {
    context.save();
    if (op.shadow) castShadow(context, op.shadow, scale);
    context.drawImage(image, op.x, op.y, op.w, op.h);
    context.restore();
    return;
  }
  if (op.shadow) {
    // The box is filled only to cast the shadow; the picture covers the fill.
    context.save();
    castShadow(context, op.shadow, scale);
    context.fillStyle = "#000000";
    boxPath(context, op.x, op.y, op.w, op.h, op.radius);
    context.fill();
    context.restore();
  }
  context.save();
  boxPath(context, op.x, op.y, op.w, op.h, op.radius);
  context.clip();
  context.drawImage(image, op.x, op.y, op.w, op.h);
  context.restore();
  if (op.edge) {
    // A 2 px line just inside the box, so it never shows beyond the picture.
    context.strokeStyle = op.edge;
    context.lineWidth = 2;
    boxPath(context, op.x + 1, op.y + 1, op.w - 2, op.h - 2, Math.max(0, op.radius - 1));
    context.stroke();
  }
}

/** A #rrggbb colour at an opacity, as the canvas reads it. */
function rgba(hex: string, alpha: number): string {
  const channel = (index: number) => Number.parseInt(hex.slice(1 + 2 * index, 3 + 2 * index), 16);
  return `rgba(${channel(0)}, ${channel(1)}, ${channel(2)}, ${alpha})`;
}

/**
 * Fills the op's box with its gradient. A context that cannot make gradients draws nothing. A stop whose colour is
 * not #rrggbb, or whose offset or opacity is not a number, is skipped: the canvas would throw on it and the rest of
 * the slide would not be drawn. With no stop left the box stays as it is, which is what a browser draws.
 */
function drawGradient(context: CanvasRenderingContext2D, op: GradientOp) {
  const stops = op.stops.filter((stop) => /^#[0-9a-f]{6}$/i.test(stop.color) && Number.isFinite(stop.offset) && Number.isFinite(stop.alpha));
  if (!stops.length) return;
  const shape = op.geometry;
  // A negative radius throws in a browser, so radii are kept at 0 or more.
  const gradient = shape.kind === "linear"
    ? context.createLinearGradient(shape.x0, shape.y0, shape.x1, shape.y1)
    : context.createRadialGradient(shape.x0, shape.y0, Math.max(0, shape.r0), shape.x1, shape.y1, Math.max(0, shape.r1));
  if (!gradient) return;
  const clamp = (value: number) => Math.min(1, Math.max(0, value));
  for (const stop of stops) gradient.addColorStop(clamp(stop.offset), rgba(stop.color, clamp(stop.alpha)));
  context.fillStyle = gradient;
  context.fillRect(op.x, op.y, op.w, op.h);
}

/**
 * The picture drawn in one flat colour: every pixel keeps its opacity and takes the ink, so see-through parts stay
 * clear and soft edges stay soft. No box is ever filled. One copy per picture and ink is kept while the picture is.
 * Null where no canvas can be made, and the caller then draws the placeholder.
 */
const inkedCopies = new WeakMap<PhotoImage, Map<string, HTMLCanvasElement>>();
export function inkedCopy(image: PhotoImage, ink: string): HTMLCanvasElement | null {
  const known = inkedCopies.get(image)?.get(ink);
  if (known) return known;
  if (typeof document === "undefined") return null;
  const { width, height } = imageSize(image);
  if (!width || !height) return null;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.drawImage(image, 0, 0, width, height);
  context.globalCompositeOperation = "source-in";
  context.fillStyle = ink;
  context.fillRect(0, 0, width, height);
  const byInk = inkedCopies.get(image) ?? new Map<string, HTMLCanvasElement>();
  byInk.set(ink, canvas);
  inkedCopies.set(image, byInk);
  return canvas;
}

/** A canvas of `width` × `height` pixels and its 2D context; null where no canvas can be made, as in node tests. */
function makeCanvas(width: number, height: number): { canvas: HTMLCanvasElement; context: CanvasRenderingContext2D } | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.ceil(width));
  canvas.height = Math.max(1, Math.ceil(height));
  const context = canvas.getContext("2d");
  return context ? { canvas, context } : null;
}

/** The scale Auto reads the slide at, so the preview and the download pick the same logo colour. */
export const AUTO_INK_SCALE = 0.25;

/** The mean colour of each cell of a grid over RGBA pixels, row by row: the colours a logo stands on. */
export function cellColors(data: ArrayLike<number>, width: number, height: number, columns = 4, rows = 2): string[] {
  const colors: string[] = [];
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const x0 = Math.floor((column * width) / columns);
      const x1 = Math.max(x0 + 1, Math.floor(((column + 1) * width) / columns));
      const y0 = Math.floor((row * height) / rows);
      const y1 = Math.max(y0 + 1, Math.floor(((row + 1) * height) / rows));
      const sum = [0, 0, 0];
      let count = 0;
      for (let y = y0; y < Math.min(y1, height); y += 1) {
        for (let x = x0; x < Math.min(x1, width); x += 1) {
          const at = (y * width + x) * 4;
          sum[0] += data[at];
          sum[1] += data[at + 1];
          sum[2] += data[at + 2];
          count += 1;
        }
      }
      if (count) colors.push(`#${sum.map((value) => Math.round(value / count).toString(16).padStart(2, "0")).join("")}`);
    }
  }
  return colors;
}

/** Which photos and pictures among the ops are loaded, in order, so a photo that arrives later is read again. */
function loadedSignature(ops: ReadonlyArray<DrawOp>, photos: PhotoSource): string {
  return ops.map((op): string => {
    if (op.kind === "photo") return op.photo ? (photos.get(photoKey(op.photo)) ? "1" : "0") : "";
    if (op.kind === "image") return photos.get(pictureKey(op.picture)) ? "1" : "0";
    if (op.kind === "photoBox") return photos.get(photoKey(op.photo)) ? "1" : "0";
    if (op.kind === "group") return `(${loadedSignature(op.ops, photos)})`;
    return "";
  }).join("");
}

export type UnderLogo = { auto: "white" | "black"; white: number; black: number };
/** Readings by the ops under the logo, its box and what is loaded; the oldest goes first past 64. */
const underLogo = new Map<string, UnderLogo>();
const UNDER_LOGO_KEPT = 64;

/**
 * What lies under the slide's logo: the ink Auto draws, and the worst contrast of white and of near-black there.
 * The ops under the logo are drawn at AUTO_INK_SCALE, never read from the canvas being drawn, so the preview, the
 * thumbnails and the download agree. The logo's box is read as a grid of 4 × 2 cells and each colour is judged by
 * its worst cell. Null without a logo, a canvas or readable pixels.
 */
export function readUnderLogo(layout: SlideLayout, photos: PhotoSource): UnderLogo | null {
  const op = layout.logo ? layout.ops[layout.logo.at] : undefined;
  if (!layout.logo || !op || op.kind !== "image") return null;
  const under = layout.ops.slice(0, layout.logo.at);
  const key = JSON.stringify([layout.width, layout.height, op.x, op.y, op.w, op.h, loadedSignature(under, photos), under]);
  const known = underLogo.get(key);
  if (known) return known;
  const scale = AUTO_INK_SCALE;
  const small = makeCanvas(layout.width * scale, layout.height * scale);
  if (!small) return null;
  const x0 = Math.max(0, Math.floor(op.x * scale));
  const y0 = Math.max(0, Math.floor(op.y * scale));
  const x1 = Math.min(small.canvas.width, Math.ceil((op.x + op.w) * scale));
  const y1 = Math.min(small.canvas.height, Math.ceil((op.y + op.h) * scale));
  if (x1 - x0 < 1 || y1 - y0 < 1) return null;
  let data: ArrayLike<number> | undefined;
  try {
    drawSlide(small.context, { width: layout.width, height: layout.height, ops: under, warnings: [] }, photos, scale);
    data = small.context.getImageData(x0, y0, x1 - x0, y1 - y0)?.data;
  } catch {
    // A canvas that cannot be read, such as one a photo from another site tainted, tells nothing.
    return null;
  }
  if (!data || data.length < (x1 - x0) * (y1 - y0) * 4) return null;
  const cells = cellColors(data, x1 - x0, y1 - y0);
  if (!cells.length) return null;
  const reading: UnderLogo = {
    auto: bestText([WHITE, NEAR_BLACK], cells).color === NEAR_BLACK ? "black" : "white",
    white: Math.min(...cells.map((cell) => contrast(WHITE, cell))),
    black: Math.min(...cells.map((cell) => contrast(NEAR_BLACK, cell))),
  };
  if (underLogo.size >= UNDER_LOGO_KEPT) underLogo.delete(underLogo.keys().next().value as string);
  underLogo.set(key, reading);
  return reading;
}

/**
 * An info warning when the flat colour the logo is drawn in has under 3:1 contrast with what lies under it, on its
 * worst cell. Null for own colours, a logo that kept its background, or nothing to read. The ratio is cut to one
 * decimal, so the text never shows 3.0 for a contrast under 3.
 */
export function logoContrastWarning(layout: SlideLayout, photos: PhotoSource): SlideWarning | null {
  const op = layout.logo ? layout.ops[layout.logo.at] : undefined;
  if (!layout.logo || !op || op.kind !== "image" || !op.ink || !op.picture.alpha || layout.logo.mode === "own") return null;
  const reading = readUnderLogo(layout, photos);
  if (!reading) return null;
  const ink = layout.logo.mode === "auto" ? reading.auto : layout.logo.mode;
  const ratio = ink === "white" ? reading.white : reading.black;
  return ratio < 3 ? { kind: "logo-contrast", ink, ratio: Math.floor(ratio * 10) / 10 } : null;
}

const radians = (degrees: number) => (degrees * Math.PI) / 180;

/**
 * The film look over a photo box, all of it blend modes, so Safari draws it the same: a warm cast, lifted blacks,
 * a little less colour and darker corners. The caller has clipped to the box.
 */
function drawFilm(context: CanvasRenderingContext2D, box: Box) {
  context.save();
  context.globalCompositeOperation = "multiply";
  context.fillStyle = "#fff1dc";
  context.fillRect(box.x, box.y, box.w, box.h);
  context.globalCompositeOperation = "screen";
  context.fillStyle = "#1e1a22";
  context.fillRect(box.x, box.y, box.w, box.h);
  context.globalCompositeOperation = "saturation";
  context.globalAlpha = 0.14;
  context.fillStyle = "#808080";
  context.fillRect(box.x, box.y, box.w, box.h);
  context.restore();
  const x = box.x + box.w / 2;
  const y = box.y + box.h / 2;
  const corners = context.createRadialGradient(x, y, 0.35 * Math.min(box.w, box.h), x, y, 0.62 * Math.hypot(box.w, box.h));
  // A context that cannot make gradients leaves the corners as they are.
  if (!corners) return;
  corners.addColorStop(0, "rgba(20, 12, 8, 0)");
  corners.addColorStop(1, "rgba(20, 12, 8, 0.32)");
  context.fillStyle = corners;
  context.fillRect(box.x, box.y, box.w, box.h);
}

/**
 * An instant photo's own photo in the frame's window. The window is filled in the placeholder colour first, so it
 * reads as an undeveloped print while the photo loads. The film look and a faint recess along the window's edge
 * stay inside it; the 1 px edge line comes last.
 */
function drawPhotoBox(context: CanvasRenderingContext2D, op: PhotoBoxOp, photos: PhotoSource, scale: number) {
  if (!(op.w > 0 && op.h > 0)) return;
  const box = { x: op.x, y: op.y, w: op.w, h: op.h };
  context.save();
  boxPath(context, op.x, op.y, op.w, op.h, 0);
  context.clip();
  context.fillStyle = op.placeholder;
  context.fillRect(op.x, op.y, op.w, op.h);
  const image = photos.get(photoKey(op.photo));
  if (image) drawCovered(context, image, op.photo, box, scale);
  if (op.film) drawFilm(context, box);
  if (op.recess) {
    // A ring just outside the window: the ring itself is clipped away and only its shadow falls inside, as the
    // picture of a real print sits a hair under its frame.
    const line = Math.max(2, 4 * op.recess.blur);
    castShadow(context, op.recess, scale);
    context.strokeStyle = "#000000";
    context.lineWidth = line;
    boxPath(context, op.x - line / 2, op.y - line / 2, op.w + line, op.h + line, 0);
    context.stroke();
  }
  context.restore();
  if (op.edge) {
    context.strokeStyle = op.edge;
    context.lineWidth = 1;
    boxPath(context, op.x + 0.5, op.y + 0.5, op.w - 1, op.h - 1, 0);
    context.stroke();
  }
}

/** A see-through opacity as the canvas reads it in an rgba() colour, with no exponent. */
const opacity = (value: number) => String(Math.round(Math.min(1, Math.max(0, value)) * 10000) / 10000);

/**
 * The units of a note line, each turned and sized on its own, with the marker's extra faint passes. Drawn in
 * multiply, so where two units touch the ink gets darker, as a second stroke of real ink does. (cx, baseline) is
 * the line's centre on its baseline.
 */
function writeUnits(context: CanvasRenderingContext2D, op: HandOp, cx: number, baseline: number) {
  for (const unit of op.units) {
    context.save();
    context.translate(cx + unit.x, baseline + unit.y);
    context.rotate(radians(unit.angle));
    context.font = fontCss({ family: op.family, weight: 400, size: unit.size });
    context.fillStyle = op.color;
    context.textAlign = "left";
    context.textBaseline = "alphabetic";
    context.globalCompositeOperation = "multiply";
    context.globalAlpha = unit.alpha;
    context.fillText(unit.text, -unit.w / 2, 0);
    context.globalAlpha = unit.alpha * 0.35;
    for (const pass of unit.passes) context.fillText(unit.text, -unit.w / 2 + pass.dx, pass.dy);
    context.restore();
  }
}

/** A ballpoint's pale spots: soft white over the ink already drawn, and only there. */
function paleSpots(context: CanvasRenderingContext2D, op: HandOp, cx: number, baseline: number) {
  context.save();
  context.globalCompositeOperation = "source-atop";
  context.globalAlpha = 1;
  for (const patch of op.patches) {
    if (!(patch.radius > 0)) continue;
    const x = cx + patch.x;
    const y = baseline + patch.y;
    const spot = context.createRadialGradient(x, y, 0, x, y, patch.radius);
    // A context that cannot make gradients draws the ink without spots.
    if (!spot) break;
    spot.addColorStop(0, `rgba(255, 255, 255, ${opacity(patch.alpha)})`);
    spot.addColorStop(1, "rgba(255, 255, 255, 0)");
    context.fillStyle = spot;
    context.fillRect(x - patch.radius, y - patch.radius, 2 * patch.radius, 2 * patch.radius);
  }
  context.restore();
}

/**
 * Each note line's layers by scale, kept while its op is. The editor redraws a slide on every move and its layout
 * keeps the same ops until the slide changes, so a redraw lays the same layer again instead of making a new canvas.
 */
const handLayers = new WeakMap<HandOp, Map<number, HTMLCanvasElement>>();

/**
 * The see-through layer a note line is written on at `scale`, `width` × `height` line px with the baseline at
 * `baseline`: the units, then the pale spots, which lighten only the ink. Made once per op and scale; null where no
 * canvas can be made.
 */
function handLayer(op: HandOp, scale: number, width: number, height: number, baseline: number): HTMLCanvasElement | null {
  const known = handLayers.get(op)?.get(scale);
  if (known) return known;
  const layer = makeCanvas(width * scale, height * scale);
  if (!layer) return null;
  layer.context.scale(scale, scale);
  writeUnits(layer.context, op, width / 2, baseline);
  if (op.patches.length) paleSpots(layer.context, op, width / 2, baseline);
  const byScale = handLayers.get(op) ?? new Map<number, HTMLCanvasElement>();
  byScale.set(scale, layer.canvas);
  handLayers.set(op, byScale);
  return layer.canvas;
}

/**
 * One handwritten note line in a frame's strip. The units and the pale spots go on a see-through layer first, so
 * the spots lighten only the ink; the layer is then laid on the paper in multiply, as real ink darkens it. Where no
 * canvas can be made, as in node tests, the units are written straight onto the paper in multiply, without spots.
 */
function drawHand(context: CanvasRenderingContext2D, op: HandOp, scale: number) {
  if (!op.units.length) return;
  boxPath(context, op.clip.x, op.clip.y, op.clip.w, op.clip.h, 0);
  context.clip();
  context.translate(op.x, op.baseline);
  context.rotate(radians(op.angle));
  context.globalCompositeOperation = "multiply";
  // The same padding and width handLine places the spots in.
  const pad = Math.ceil(0.9 * op.size);
  const width = Math.ceil(op.width + 2 * pad);
  const height = Math.ceil(2.2 * op.size);
  const baseline = 0.62 * height;
  const layer = handLayer(op, scale, width, height, baseline);
  if (!layer) {
    writeUnits(context, op, 0, 0);
    return;
  }
  // Drawn at the layer's own pixel size, so one layer pixel is one canvas pixel.
  context.drawImage(layer, -width / 2, -baseline, layer.width / scale, layer.height / scale);
}

type DrawEnv = { layout: SlideLayout; photos: PhotoSource; scale: number };

/**
 * Draws one op. Each op starts at full opacity and keeps its composite mode, filter, shadow, clip and transform
 * between its own save and restore, so nothing leaks into the next op. A group draws its children in its own
 * turned box. `at` is the op's index in the layout, null inside a group.
 */
function drawOp(context: CanvasRenderingContext2D, op: DrawOp, env: DrawEnv, at: number | null): void {
  context.save();
  context.globalAlpha = 1;
  drawOpBody(context, op, env, at);
  context.restore();
}

function drawOpBody(context: CanvasRenderingContext2D, op: DrawOp, env: DrawEnv, at: number | null): void {
  const { layout, photos, scale } = env;
  switch (op.kind) {
    case "photo": {
      context.fillStyle = op.ground;
      context.fillRect(0, 0, layout.width, layout.height);
      const image = op.photo ? photos.get(photoKey(op.photo)) : undefined;
      if (op.photo && image) drawCovered(context, image, op.photo, { x: 0, y: 0, w: SLIDE_WIDTH, h: layout.height }, scale);
      return;
    }
    case "rect":
      context.globalAlpha = op.alpha;
      context.fillStyle = op.color;
      for (const shadow of op.shadows ?? []) {
        // Each shadow is cast by the box's own fill, back to front; the fill below then covers the box itself.
        // Canvas shadows ignore the turn of a group, so a turned frame's shadow still falls straight down.
        context.save();
        castShadow(context, shadow, scale);
        boxPath(context, op.x, op.y, op.w, op.h, op.radius ?? 0);
        context.fill();
        context.restore();
      }
      if (op.radius && typeof context.roundRect === "function") {
        context.beginPath();
        context.roundRect(op.x, op.y, op.w, op.h, op.radius);
        context.fill();
      } else context.fillRect(op.x, op.y, op.w, op.h);
      return;
    case "shape":
      // One path and one fill. Filled one by one, two see-through rectangles that share an edge each cover a
      // part of the pixel row the edge falls in, and the photo shows through that row as a thin line.
      context.globalAlpha = op.alpha;
      context.fillStyle = op.color;
      context.beginPath();
      for (const rect of op.rects) context.rect(rect.x, rect.y, rect.w, rect.h);
      context.fill();
      return;
    case "arrow": {
      const half = op.size / 2;
      context.strokeStyle = op.color;
      context.lineWidth = op.size * 0.16;
      context.lineCap = "round";
      context.lineJoin = "round";
      context.beginPath();
      context.moveTo(op.x - half, op.y);
      context.lineTo(op.x + half, op.y);
      context.moveTo(op.x + half * 0.2, op.y - half * 0.7);
      context.lineTo(op.x + half, op.y);
      context.lineTo(op.x + half * 0.2, op.y + half * 0.7);
      context.stroke();
      return;
    }
    case "curve": {
      context.strokeStyle = op.color;
      context.lineWidth = op.width;
      context.lineCap = "round";
      context.lineJoin = "round";
      context.beginPath();
      context.moveTo(op.x0, op.y0);
      context.quadraticCurveTo(op.cx, op.cy, op.x1, op.y1);
      if (op.arrowHead) {
        const angle = Math.atan2(op.y1 - op.cy, op.x1 - op.cx);
        const head = Math.max(14, op.width * 4);
        context.moveTo(op.x1 - head * Math.cos(angle - 0.55), op.y1 - head * Math.sin(angle - 0.55));
        context.lineTo(op.x1, op.y1);
        context.lineTo(op.x1 - head * Math.cos(angle + 0.55), op.y1 - head * Math.sin(angle + 0.55));
      }
      context.stroke();
      return;
    }
    case "image": {
      // Only the slide's logo op reads what lies under it; any other picture asking for Auto is drawn white.
      const logo = at !== null && at === layout.logo?.at && op.ink === "auto";
      drawPicture(context, op, photos, scale, logo ? () => (readUnderLogo(layout, photos)?.auto === "black" ? NEAR_BLACK : WHITE) : undefined);
      return;
    }
    case "gradient":
      if (!(op.w > 0 && op.h > 0)) return;
      if (op.radius) {
        boxPath(context, op.x, op.y, op.w, op.h, op.radius);
        context.clip();
      }
      drawGradient(context, op);
      return;
    case "grain":
      // Not drawn, and the layout makes none. Measured on a JPG export at 0.92: the glow steps one level in 255 at
      // a time. Noise broke up the flat steps but left the rings as strong, about one level, and they are hard to
      // see at normal contrast, so grain would only add noise.
      return;
    case "group":
      context.translate(op.x, op.y);
      context.rotate((op.angle * Math.PI) / 180);
      context.translate(-op.w / 2, -op.h / 2);
      for (const child of op.ops) drawOp(context, child, env, null);
      return;
    case "photoBox":
      drawPhotoBox(context, op, photos, scale);
      return;
    case "hand":
      drawHand(context, op, scale);
      return;
    case "text":
      context.font = fontCss(op.font);
      context.fillStyle = op.color;
      context.textAlign = op.align;
      context.textBaseline = "alphabetic";
      if (op.shadow) {
        context.shadowColor = "rgba(0, 0, 0, 0.65)";
        context.shadowBlur = op.font.size * 0.3 * scale;
        context.shadowOffsetY = Math.max(1, op.font.size * 0.05 * scale);
      }
      context.fillText(op.text, op.x, op.y);
      return;
    default: {
      // Every kind is drawn above; a new kind fails to compile here instead of being drawn as text.
      const unknown: never = op;
      void unknown;
    }
  }
}

export function drawSlide(context: CanvasRenderingContext2D, layout: SlideLayout, photos: PhotoSource, scale = 1) {
  context.save();
  context.setTransform(scale, 0, 0, scale, 0, 0);
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  const env: DrawEnv = { layout, photos, scale };
  layout.ops.forEach((op, at) => drawOp(context, op, env, at));
  context.restore();
}

export type ExportType = "png" | "jpeg";

/**
 * One slide at full size as a picture file, drawn by the same code as the preview. `photos` must be the photos
 * at full size: a small copy drawn here would come out soft.
 */
export function renderSlideBlob(slide: Slide, deck: Deck, measureFor: MeasureFor, photos: ReadonlyMap<string, PhotoImage>, position?: SlidePosition, type: ExportType = "png"): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = SLIDE_WIDTH;
  canvas.height = slideHeight(deck);
  const context = canvas.getContext("2d");
  if (!context) return Promise.reject(new Error("canvas-unavailable"));
  drawSlide(context, layoutSlide(slide, deck, measureFor, position), photos);
  const mime = type === "jpeg" ? "image/jpeg" : "image/png";
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("export-failed"))), mime, type === "jpeg" ? 0.92 : undefined));
}

/** An ASCII file stem from a title: "Noční vlak" → "nocni-vlak". */
export function fileStem(title: string): string {
  const stem = title.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  return stem || "karusel";
}

export function slideFileName(title: string, index: number, type: ExportType = "png"): string {
  return `${fileStem(title)}-${String(index + 1).padStart(2, "0")}.${type === "jpeg" ? "jpg" : "png"}`;
}

/** The ZIP of a download: the title alone for the whole carousel, with the number of pictures for a part of it. */
export function archiveName(title: string, pictures: number, whole: boolean): string {
  return `${fileStem(title)}${whole ? "" : `-${pictures}`}.zip`;
}

/**
 * Runs a task over every item, at most `limit` at a time. The results keep the order of the items; an item whose
 * task failed gives null and the others still run. `settled` is called after each item, for a progress count.
 */
export async function eachLimited<T, R>(items: ReadonlyArray<T>, limit: number, task: (item: T) => Promise<R>, settled?: () => void): Promise<Array<R | null>> {
  const results: Array<R | null> = items.map(() => null);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      try {
        results[index] = await task(items[index]);
      } catch {
        // Stays null: one item that fails does not stop the others.
      }
      settled?.();
    }
  };
  await Promise.all(Array.from({ length: Math.min(Math.max(1, limit), items.length) }, worker));
  return results;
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
