import { newDeckLogo } from "@/lib/text-carousels/logo";
import { withStoredVersion, type Carousel, type InstantPhoto, type Photo, type Picture } from "@/lib/text-carousels/model";
import { closingDemoCarousel, PREVIEW_OWNER } from "./text-carousel-closing-demo";

/**
 * The preview carousel with instant photos and a logo, for `/dev-preview?tab=design-studio&studioFixture=instants`.
 * It is the synthetic "Noční vlak" carousel with its closing slide, three photos in its library, two of them in
 * instant frames on the cover, and a made-up "VZOR" wordmark as its logo. Every picture is drawn by code the first
 * time the preview asks for it: shapes and gradients only, no people and no brand. No picture file is committed.
 */

const SIDE = 900;
const MARK_WIDTH = 520;
const MARK_HEIGHT = 150;
/** The clear pixels the wordmark keeps on each side, so smoothing never cuts a letter at the file's edge. */
const MARK_EDGE = 4;
const WORD = "VZOR";

const folder = `${PREVIEW_OWNER}/${closingDemoCarousel().id}`;
const scenePath = (n: number) => `${folder}/1a57a000-0000-4000-8000-00000000000${n}.png`;
const LOGO: Picture = { path: `${folder}/1060a000-0000-4000-8000-000000000001.png`, width: MARK_WIDTH, height: MARK_HEIGHT, alpha: true };
const NOTES = ["Nástupiště 3", "Cesta domů"] as const;

const libraryPhoto = (n: number): Photo => ({ kind: "upload", path: scenePath(n), focus: { x: 0.5, y: 0.5 } });

/** "Noční vlak" with its closing slide, two instant photos on the cover and the "VZOR" logo; stored as version 2. */
export function instantsDemoCarousel(): Carousel {
  const carousel = closingDemoCarousel();
  const library = [1, 2, 3].map(libraryPhoto);
  const instants: InstantPhoto[] = NOTES.map((note, index) => ({ id: `1a57a0f0-0000-4000-8000-00000000000${index + 1}`, photo: libraryPhoto(index + 1), note }));
  const slides = carousel.deck.slides.map((slide) => (slide.kind === "cover" ? { ...slide, instants } : slide));
  return { ...carousel, deck: withStoredVersion({ ...carousel.deck, library, slides, logo: newDeckLogo(LOGO, true) }) };
}

type Draw = (context: CanvasRenderingContext2D) => void;

/** The same scatter every time, so the preview and its screenshots do not change between runs. */
function scatter(count: number, seed: number): Array<[number, number, number]> {
  let state = seed;
  const next = () => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
    return state / 2_147_483_648;
  };
  return Array.from({ length: count }, () => [next(), next(), next()]);
}

function glow(context: CanvasRenderingContext2D, x: number, y: number, radius: number, color: string) {
  const light = context.createRadialGradient(x, y, 0, x, y, radius);
  light.addColorStop(0, color);
  light.addColorStop(1, "rgba(255, 214, 150, 0)");
  context.fillStyle = light;
  context.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

/** A snowy platform at night under three lamps, with the rails beside it. */
const platform: Draw = (context) => {
  const sky = context.createLinearGradient(0, 0, 0, 520);
  sky.addColorStop(0, "#0b1426");
  sky.addColorStop(1, "#2a3a5c");
  context.fillStyle = sky;
  context.fillRect(0, 0, SIDE, SIDE);
  // The platform runs from the bottom left corner to a point far away.
  const snow = context.createLinearGradient(0, 520, 0, SIDE);
  snow.addColorStop(0, "#8d9bb5");
  snow.addColorStop(1, "#e8eef7");
  context.fillStyle = snow;
  context.beginPath();
  context.moveTo(0, SIDE);
  context.lineTo(0, 600);
  context.lineTo(520, 520);
  context.lineTo(640, 520);
  context.lineTo(560, SIDE);
  context.closePath();
  context.fill();
  context.fillStyle = "#121b2e";
  context.beginPath();
  context.moveTo(560, SIDE);
  context.lineTo(640, 520);
  context.lineTo(SIDE, 520);
  context.lineTo(SIDE, SIDE);
  context.closePath();
  context.fill();
  context.strokeStyle = "#5d6f92";
  context.lineWidth = 6;
  for (const [near, far] of [[640, 668], [800, 700]] as const) {
    context.beginPath();
    context.moveTo(near, SIDE);
    context.lineTo(far, 520);
    context.stroke();
  }
  // Lamps grow smaller towards the far end.
  for (const [x, top, scale] of [[120, 240, 1], [330, 380, 0.6], [470, 450, 0.35]] as const) {
    context.fillStyle = "#1a2236";
    context.fillRect(x - 6 * scale, top, 12 * scale, 640 - top - (1 - scale) * 120);
    glow(context, x, top, 170 * scale, "rgba(255, 214, 150, 0.85)");
    context.fillStyle = "#ffe2b0";
    context.beginPath();
    context.arc(x, top, 16 * scale, 0, Math.PI * 2);
    context.fill();
  }
  context.fillStyle = "rgba(255, 255, 255, 0.8)";
  for (const [x, y, size] of scatter(140, 7)) {
    context.beginPath();
    context.arc(x * SIDE, y * 620, 1.5 + size * 3, 0, Math.PI * 2);
    context.fill();
  }
};

/** The lit window of a train carriage at night, with lights far away behind the glass. */
const trainWindow: Draw = (context) => {
  context.fillStyle = "#0d1220";
  context.fillRect(0, 0, SIDE, SIDE);
  // The carriage side, a little lighter at the roof line.
  const body = context.createLinearGradient(0, 0, 0, SIDE);
  body.addColorStop(0, "#26314a");
  body.addColorStop(1, "#141a2a");
  context.fillStyle = body;
  context.fillRect(0, 120, SIDE, 660);
  const light = context.createLinearGradient(0, 230, 0, 650);
  light.addColorStop(0, "#ffcf7a");
  light.addColorStop(1, "#e27d3f");
  context.fillStyle = light;
  context.beginPath();
  if (typeof context.roundRect === "function") context.roundRect(170, 230, 560, 420, 48);
  else context.rect(170, 230, 560, 420);
  context.fill();
  // Seat backs inside, and a pane divider.
  context.fillStyle = "rgba(90, 40, 20, 0.55)";
  for (const x of [230, 520]) context.fillRect(x, 470, 150, 180);
  context.fillStyle = "#1c2438";
  context.fillRect(440, 230, 20, 420);
  context.fillStyle = "rgba(255, 255, 255, 0.18)";
  context.beginPath();
  context.moveTo(200, 620);
  context.lineTo(330, 250);
  context.lineTo(380, 250);
  context.lineTo(250, 620);
  context.closePath();
  context.fill();
  glow(context, 450, 440, 420, "rgba(255, 190, 110, 0.25)");
  context.fillStyle = "#ffd98f";
  for (const [x, y] of scatter(18, 3)) {
    context.beginPath();
    context.arc(x * SIDE, 40 + y * 60, 3, 0, Math.PI * 2);
    context.fill();
  }
};

/** A still lake at dawn: a low sun, dark hills and their reflection. */
const lake: Draw = (context) => {
  const sky = context.createLinearGradient(0, 0, 0, 520);
  sky.addColorStop(0, "#5b7bb2");
  sky.addColorStop(0.6, "#f0a6a0");
  sky.addColorStop(1, "#ffd3a1");
  context.fillStyle = sky;
  context.fillRect(0, 0, SIDE, 520);
  glow(context, 600, 500, 260, "rgba(255, 236, 190, 0.9)");
  context.fillStyle = "#fff1cf";
  context.beginPath();
  context.arc(600, 520, 70, Math.PI, 0);
  context.fill();
  // Hills on the left; the sun rises over open water on the right.
  context.fillStyle = "#3b3552";
  context.beginPath();
  context.moveTo(0, 520);
  context.lineTo(0, 400);
  context.quadraticCurveTo(160, 330, 330, 430);
  context.quadraticCurveTo(420, 490, 500, 520);
  context.closePath();
  context.fill();
  context.beginPath();
  context.moveTo(760, 520);
  context.quadraticCurveTo(830, 480, SIDE, 490);
  context.lineTo(SIDE, 520);
  context.closePath();
  context.fill();
  const water = context.createLinearGradient(0, 520, 0, SIDE);
  water.addColorStop(0, "#e3a59c");
  water.addColorStop(1, "#33467a");
  context.fillStyle = water;
  context.fillRect(0, 520, SIDE, SIDE - 520);
  context.fillStyle = "rgba(59, 53, 82, 0.6)";
  context.beginPath();
  context.moveTo(0, 520);
  context.lineTo(0, 640);
  context.quadraticCurveTo(160, 710, 330, 610);
  context.quadraticCurveTo(420, 550, 500, 520);
  context.closePath();
  context.fill();
  context.fillStyle = "rgba(255, 241, 207, 0.7)";
  for (const [index, width] of [180, 140, 110, 80, 60].entries()) context.fillRect(600 - width / 2, 545 + index * 34, width, 6);
};

/** The width and height of the letters' own ink, as `measureText` gives them. */
const inkWidth = (metrics: TextMetrics) => metrics.actualBoundingBoxLeft + metrics.actualBoundingBoxRight;
const inkHeight = (metrics: TextMetrics) => metrics.actualBoundingBoxAscent + metrics.actualBoundingBoxDescent;

/**
 * The made-up wordmark: "VZOR" in white bold letters on a see-through ground. An uploaded logo is cropped to its
 * ink, so the letters fill the file too, bar MARK_EDGE pixels on each side, whatever sans face the browser has.
 */
const wordmark: Draw = (context) => {
  context.clearRect(0, 0, MARK_WIDTH, MARK_HEIGHT);
  context.fillStyle = "#ffffff";
  context.textAlign = "left";
  context.textBaseline = "alphabetic";
  // The letters' ink at 100 px sets the size, so the wider or the taller side meets its edge.
  context.font = "700 100px sans-serif";
  const probe = context.measureText(WORD);
  const size = Math.floor(100 * Math.min((MARK_WIDTH - 2 * MARK_EDGE) / inkWidth(probe), (MARK_HEIGHT - 2 * MARK_EDGE) / inkHeight(probe)));
  context.font = `700 ${size}px sans-serif`;
  // The ink is centred, not the em box, so the letters sit in the middle of the file.
  const ink = context.measureText(WORD);
  context.fillText(WORD, (MARK_WIDTH - inkWidth(ink)) / 2 + ink.actualBoundingBoxLeft, (MARK_HEIGHT - inkHeight(ink)) / 2 + ink.actualBoundingBoxAscent);
};

const PICTURES = new Map<string, { width: number; height: number; draw: Draw }>([
  [scenePath(1), { width: SIDE, height: SIDE, draw: platform }],
  [scenePath(2), { width: SIDE, height: SIDE, draw: trainWindow }],
  [scenePath(3), { width: SIDE, height: SIDE, draw: lake }],
  [LOGO.path, { width: MARK_WIDTH, height: MARK_HEIGHT, draw: wordmark }],
]);

/**
 * The picture the preview stores at `path`, drawn now as a PNG; null for any other path. Rejects where no canvas
 * can be made.
 */
export function drawInstantDemoPicture(path: string): Promise<Blob> | null {
  const entry = PICTURES.get(path);
  if (!entry) return null;
  return new Promise((resolve, reject) => {
    if (typeof document === "undefined") return reject(new Error("photo-unavailable"));
    const canvas = document.createElement("canvas");
    canvas.width = entry.width;
    canvas.height = entry.height;
    const context = canvas.getContext("2d");
    if (!context) return reject(new Error("photo-unavailable"));
    entry.draw(context);
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("photo-unavailable"))), "image/png");
  });
}
