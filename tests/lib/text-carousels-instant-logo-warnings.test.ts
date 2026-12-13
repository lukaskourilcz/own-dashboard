import { describe, expect, it } from "vitest";
import { slideIssues, warningLevel, warningText } from "@/components/text-carousels/slide-issues";
import { closingDemoCarousel } from "@/lib/demo/text-carousel-closing-demo";
import { textCarousels } from "@/lib/i18n/sections/text-carousels";
import type { SlideWarning } from "@/lib/text-carousels/layout";
import { metricsMeasureFor } from "@/lib/text-carousels/metrics";

/** The slide warnings of instant photos and the logo: their words in both languages and how much each matters. */

const { en, cs } = textCarousels;

const WARNINGS: SlideWarning[] = [
  { kind: "instant-small", width: 205 },
  { kind: "instant-no-room" },
  { kind: "note-long", photo: 2 },
  { kind: "logo-shrunk", width: 114 },
  { kind: "logo-fitted", width: 231 },
  { kind: "logo-no-room" },
  { kind: "logo-soft", drawn: 249, file: 120 },
  { kind: "logo-grid" },
  { kind: "logo-contrast", ink: "white", ratio: 2.14 },
  { kind: "logo-contrast", ink: "black", ratio: 1.5 },
];

describe("instant photo and logo warnings", () => {
  it("read as the owner's strings in English", () => {
    expect(WARNINGS.map((warning) => warningText(warning, en.editor))).toEqual([
      "The instant photos are only 205 px wide here. Use fewer photos, a shorter title or the 4:5 format.",
      "No room for the photos, so they are left out. Make the title smaller or move it.",
      "The note on photo 2 does not fit its frame. Shorten it or make the photos larger.",
      "The logo is smaller here (114 px wide) to leave room for the photos.",
      "The logo is smaller here (231 px wide) so it fits. Another place may give it its full size.",
      "The logo does not fit on this slide, so it is left out. Make it smaller or choose another place.",
      "The logo is 249 px wide on the slide but its file is 120 px, so it may look soft. Use a file at least 500 px wide, or an SVG.",
      "The logo reaches into what the profile grid cuts off. Top centre or Above the title stays visible.",
      "The white logo is hard to see here (contrast 2.1:1). Try black or Auto.",
      "The black logo is hard to see here (contrast 1.5:1). Try white or Auto.",
    ]);
  });

  it("read as the owner's strings in Czech", () => {
    expect(WARNINGS.map((warning) => warningText(warning, cs.editor))).toEqual([
      "Instantní fotky jsou tu široké jen 205 px. Dej jich míň, zkrať titulek nebo zvol formát 4:5.",
      "Na fotky nezbylo místo, a proto chybí. Zmenši titulek nebo ho posuň.",
      "Popisek fotky 2 se do rámečku nevejde. Zkrať ho nebo zvětši fotky.",
      "Logo je tu menší (široké 114 px), aby se vešly fotky.",
      "Logo je tu menší (široké 231 px), aby se vešlo. Na jiném místě může mít plnou velikost.",
      "Logo se na tento slide nevejde, a proto chybí. Zmenši ho nebo vyber jiné umístění.",
      "Logo je na slidu široké 249 px, ale soubor má jen 120 px, takže může být rozmazané. Nahraj soubor široký aspoň 500 px nebo SVG.",
      "Logo zasahuje do části, kterou mřížka profilu ořízne. Nahoře uprostřed nebo Nad titulkem zůstane vidět.",
      "Bílé logo je tu špatně vidět (kontrast 2,1 : 1). Zkus černé nebo Automaticky.",
      "Černé logo je tu špatně vidět (kontrast 1,5 : 1). Zkus bílé nebo Automaticky.",
    ]);
  });

  it("asks for a logo file twice as wide as drawn, in whole hundreds", () => {
    const want = (drawn: number) => warningText({ kind: "logo-soft", drawn, file: 100 }, en.editor).match(/at least (\d+) px/)?.[1];
    expect([100, 101, 150, 249].map(want)).toEqual(["200", "300", "300", "500"]);
  });

  it("are errors when something is left out or does not fit, and information otherwise", () => {
    expect(WARNINGS.map(warningLevel)).toEqual(["info", "error", "error", "info", "info", "error", "info", "info", "info", "info"]);
  });
});

describe("slideIssues with the loaded photos", () => {
  it("gives the same issues for a carousel without a logo", () => {
    const deck = closingDemoCarousel().deck;
    const without = slideIssues(deck, metricsMeasureFor, en);
    expect(slideIssues(deck, metricsMeasureFor, en, new Map())).toEqual(without);
  });
});
