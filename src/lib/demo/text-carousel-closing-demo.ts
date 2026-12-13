import { textCarousels } from "@/lib/i18n/sections/text-carousels";
import type { Carousel, ClosingSlide, Picture } from "@/lib/text-carousels/model";
import { demoCarousel } from "./text-carousel-demo";

/**
 * The preview carousel with a closing slide, for `/dev-preview?tab=design-studio&studioFixture=closing`. It is the
 * synthetic "Noční vlak" carousel with a closing slide after it. Its covers and its one logo file are drawn by code
 * the first time the preview asks for them: plain colour fields with abstract shapes, no text and no brand. No
 * picture file is committed.
 */

/** The owner folder the preview's uploads live under. */
export const PREVIEW_OWNER = "00000000-0000-4000-8000-000000000000";

const folder = `${PREVIEW_OWNER}/${demoCarousel().id}`;
const BOOK: Picture = { path: `${folder}/c105e0b0-0000-4000-8000-000000000001.png`, width: 600, height: 900 };
const AUDIOBOOK: Picture = { path: `${folder}/c105e0b0-0000-4000-8000-000000000002.png`, width: 900, height: 900 };
const MARK: Picture = { path: `${folder}/c105e0b0-0000-4000-8000-000000000003.png`, width: 400, height: 120, alpha: true };

/** The colours the pictures below are drawn in, the most used first: what a palette read from them gives. */
const NIGHT = "#1d2b53";
const HILLS = "#10192f";
const MOON = "#f2c48d";
const PLUM = "#7e2553";
const EMBER = "#ff8a5b";
const SUN = "#ffd166";
const INK = "#111111";

export function closingDemoSlide(): ClosingSlide {
  return {
    id: "3d4e5f6a-7b8c-4d9e-8fa0-2b3c4d5e6f70",
    kind: "closing",
    heading: "Noční vlak",
    // A made-up credit line under the covers and the default line under the logos.
    caption: "napsala: Eva Vzorová | čte: Adam Vzor",
    footer: textCarousels.cs.closing.defaultCaption,
    book: BOOK,
    audiobook: AUDIOBOOK,
    logos: [{ name: "Obchod A" }, { name: "Aplikace B" }, { name: "Čtečka C", picture: MARK }],
    plates: true,
    background: { kind: "generated", style: "glow", palette: [PLUM, NIGHT, EMBER, MOON, HILLS], variant: 0 },
  };
}

/** "Noční vlak" with a closing slide after its cover and two text slides: four slides. */
export function closingDemoCarousel(): Carousel {
  const carousel = demoCarousel();
  return { ...carousel, deck: { ...carousel.deck, slides: [...carousel.deck.slides, closingDemoSlide()] } };
}

type Draw = (context: CanvasRenderingContext2D) => void;

const PICTURES = new Map<string, { picture: Picture; draw: Draw }>([
  [BOOK.path, {
    picture: BOOK,
    // A night sky, a moon, dark hills and the light line of a train.
    draw: (context) => {
      context.fillStyle = NIGHT;
      context.fillRect(0, 0, 600, 900);
      context.fillStyle = MOON;
      context.beginPath();
      context.arc(410, 250, 110, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = HILLS;
      context.beginPath();
      context.moveTo(0, 900);
      context.lineTo(0, 640);
      context.quadraticCurveTo(170, 540, 330, 650);
      context.quadraticCurveTo(470, 740, 600, 600);
      context.lineTo(600, 900);
      context.closePath();
      context.fill();
      context.fillStyle = MOON;
      context.fillRect(80, 700, 300, 14);
    },
  }],
  [AUDIOBOOK.path, {
    picture: AUDIOBOOK,
    // Rings of warm colour on a plum ground.
    draw: (context) => {
      context.fillStyle = PLUM;
      context.fillRect(0, 0, 900, 900);
      for (const [radius, color] of [[330, EMBER], [250, PLUM], [190, SUN], [110, PLUM]] as const) {
        context.fillStyle = color;
        context.beginPath();
        context.arc(450, 450, radius, 0, Math.PI * 2);
        context.fill();
      }
    },
  }],
  [MARK.path, {
    picture: MARK,
    // An abstract mark on a see-through ground: a rounded square and three bars.
    draw: (context) => {
      context.clearRect(0, 0, 400, 120);
      context.fillStyle = INK;
      context.beginPath();
      if (typeof context.roundRect === "function") context.roundRect(0, 0, 120, 120, 28);
      else context.rect(0, 0, 120, 120);
      context.fill();
      for (const [index, width] of [260, 200, 230].entries()) context.fillRect(140, 14 + index * 36, width, 20);
    },
  }],
]);

/**
 * The picture the preview stores at `path`, drawn now as a PNG; null for any other path. Rejects where no canvas
 * can be made.
 */
export function drawDemoPicture(path: string): Promise<Blob> | null {
  const entry = PICTURES.get(path);
  if (!entry) return null;
  return new Promise((resolve, reject) => {
    if (typeof document === "undefined") return reject(new Error("photo-unavailable"));
    const canvas = document.createElement("canvas");
    canvas.width = entry.picture.width;
    canvas.height = entry.picture.height;
    const context = canvas.getContext("2d");
    if (!context) return reject(new Error("photo-unavailable"));
    entry.draw(context);
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("photo-unavailable"))), "image/png");
  });
}
