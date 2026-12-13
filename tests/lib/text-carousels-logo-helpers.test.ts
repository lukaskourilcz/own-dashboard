import { describe, expect, it } from "vitest";
import { closingDemoCarousel } from "@/lib/demo/text-carousel-closing-demo";
import { deckLogoBox, largestLogoSize, LOGO_BOX, newDeckLogo, newestLogo, showsLogo, slideLogoInk, withLogoPicture } from "@/lib/text-carousels/logo";
import { LOGO_SIZE_MAX, LOGO_SIZE_MIN, LOGO_SIZE_STEP, type Carousel, type Deck, type DeckLogo, type LogoKind, type LogoPlace, type Picture } from "@/lib/text-carousels/model";

/** The pure helpers of the owner's logo: defaults, which slides show it, its colour, its box and copying it. */

const FOLDER = "00000000-0000-4000-8000-0000000000aa/00000000-0000-4000-8000-0000000000bb";
const picture = (width: number, height: number, n = 1): Picture => ({ path: `${FOLDER}/1060a000-0000-4000-8000-00000000000${n}.png`, width, height, alpha: true });
/** A wordmark 4.4 times as wide as it is tall, the shape the spec measures with. */
const WORDMARK = picture(440, 100);

const base = (): Deck => closingDemoCarousel().deck;
const withLogo = (logo: DeckLogo | null | undefined): Deck => ({ ...base(), logo });

describe("newDeckLogo", () => {
  it("shows a new logo on the cover and the closing slide, not on text slides", () => {
    expect(newDeckLogo(WORDMARK, true)).toEqual({
      picture: WORDMARK,
      mono: true,
      ink: "auto",
      cover: { on: true, place: "top-center", size: 0.11 },
      text: { on: false, place: "bottom-center", size: 0.07 },
      closing: { on: true, place: "under-shops", size: 0.09 },
    });
  });

  it("starts a one-colour mark on Auto and a multi-colour mark in its own colours", () => {
    expect(newDeckLogo(WORDMARK, true).ink).toBe("auto");
    expect(newDeckLogo(WORDMARK, false).ink).toBe("own");
  });
});

describe("showsLogo and slideLogoInk", () => {
  it("follows the carousel's switch for the slide's kind while the slide has none of its own", () => {
    const deck = withLogo(newDeckLogo(WORDMARK, true));
    expect(deck.slides.map((slide) => showsLogo(deck, slide))).toEqual([true, false, false, true]);
  });

  it("lets a slide's own switch win either way", () => {
    const deck = withLogo(newDeckLogo(WORDMARK, true));
    const [cover, text] = deck.slides;
    expect(showsLogo(deck, { ...cover, showLogo: false })).toBe(false);
    expect(showsLogo(deck, { ...text, showLogo: true })).toBe(true);
  });

  it("shows nothing without a logo, whatever the slide says", () => {
    for (const logo of [undefined, null]) {
      const deck = withLogo(logo);
      expect(deck.slides.map((slide) => showsLogo(deck, { ...slide, showLogo: true }))).toEqual([false, false, false, false]);
    }
  });

  it("takes the slide's own colour over the carousel's", () => {
    const deck = withLogo({ ...newDeckLogo(WORDMARK, true), ink: "white" });
    const [cover] = deck.slides;
    expect(slideLogoInk(deck, cover)).toBe("white");
    expect(slideLogoInk(deck, { ...cover, logoInk: "black" })).toBe("black");
    expect(slideLogoInk(withLogo(null), cover)).toBe("auto");
  });
});

describe("deckLogoBox", () => {
  const box = (width: number, height: number, size: number, kind: LogoKind, place?: string) => {
    const logo = newDeckLogo(picture(width, height), true);
    const spot = { ...logo[kind], size, ...(place ? { place } : {}) };
    return deckLogoBox({ ...logo, [kind]: spot } as DeckLogo, kind);
  };
  const wh = (value: { w: number; h: number }) => [value.w, value.h];

  it("matches the measured table for a square, a 2:1, a 4.4:1 and an 8:1 mark", () => {
    const rows: Array<[number, number, Array<[number, number]>]> = [
      [100, 100, [[119, 119], [52, 52], [40, 40], [52, 52], [96, 96]]],
      [200, 100, [[168, 84], [104, 52], [80, 40], [104, 52], [137, 69]]],
      [440, 100, [[249, 57], [159, 36], [159, 36], [204, 46], [204, 46]]],
      [800, 100, [[336, 42], [214, 27], [214, 27], [275, 34], [275, 34]]],
    ];
    for (const [width, height, expected] of rows) {
      const at = `${width}:${height}`;
      expect(wh(box(width, height, 0.11, "cover")), at).toEqual(expected[0]);
      expect(wh(box(width, height, 0.07, "text", "top-center")), at).toEqual(expected[1]);
      expect(wh(box(width, height, 0.07, "text", "bottom-center")), at).toEqual(expected[2]);
      expect(wh(box(width, height, 0.09, "closing", "top-center")), at).toEqual(expected[3]);
      expect(wh(box(width, height, 0.09, "closing", "under-shops")), at).toEqual(expected[4]);
    }
  });

  it("gives the height at the smallest size as minH: 26 px for the 4.4:1 wordmark", () => {
    const value = box(440, 100, 0.11, "cover");
    expect(value).toMatchObject({ place: "top-center", minH: 26 });
    expect(value.ratio).toBeCloseTo(4.4, 10);
    // At the smallest size the box is minH tall.
    expect(box(440, 100, LOGO_SIZE_MIN, "cover").h).toBe(26);
  });

  it("never gives a minH above the box's own height", () => {
    // A square mark in a 40 px strip: the smallest size would be 54 px tall, more than the strip holds.
    const value = box(100, 100, 0.07, "text", "bottom-left");
    expect(value.h).toBe(40);
    expect(value.minH).toBe(40);
  });

  it("stays under the height caps and the width cap at the largest size", () => {
    expect(box(100, 100, LOGO_SIZE_MAX, "cover").h).toBe(LOGO_BOX.cap.cover);
    const wide = box(2000, 100, LOGO_SIZE_MAX, "cover");
    expect(wide.w).toBe(LOGO_BOX.widthMax);
    expect(wide.h).toBe(22);
    expect(box(100, 100, LOGO_SIZE_MAX, "closing", "under-shops").h).toBe(LOGO_BOX.cap.under);
  });

  it("never gives a box 0 px wide, even for a very tall, thin picture", () => {
    for (const [width, height] of [[1, 4096], [12, 1000], [100, 800]]) {
      for (const [kind, place] of [["cover"], ["text", "top-center"], ["text", "bottom-center"], ["closing", "top-center"], ["closing", "under-shops"]] as Array<[LogoKind, string?]>) {
        const value = box(width, height, 0.07, kind, place);
        expect(value.w, `${width}:${height} ${kind} ${place ?? ""}`).toBeGreaterThanOrEqual(1);
        expect(value.h, `${width}:${height} ${kind} ${place ?? ""}`).toBeGreaterThanOrEqual(1);
      }
    }
  });
});

describe("largestLogoSize", () => {
  const at = (logo: DeckLogo, kind: LogoKind, place: LogoPlace, size: number) => ({ ...logo, [kind]: { ...logo[kind], place, size } }) as DeckLogo;
  const PLACES: Array<[LogoKind, LogoPlace]> = [["cover", "top-center"], ["cover", "above-title"], ["text", "top-left"], ["text", "bottom-center"], ["closing", "top-right"], ["closing", "under-shops"]];

  it("stops where the place holds the 520 x 150 preview wordmark", () => {
    const logo = newDeckLogo(picture(520, 150), true);
    // The 40 px strip at the bottom of a text slide holds it from 0.07, the 52 px top row from 0.09.
    expect(largestLogoSize(at(logo, "text", "bottom-center", 0.07), "text")).toBe(0.07);
    expect(largestLogoSize(at(logo, "text", "top-left", 0.07), "text")).toBe(0.09);
    expect(largestLogoSize(at(logo, "closing", "top-right", 0.09), "closing")).toBe(0.09);
    expect(largestLogoSize(at(logo, "closing", "under-shops", 0.09), "closing")).toBe(0.17);
    expect(largestLogoSize(logo, "cover")).toBe(LOGO_SIZE_MAX);
    // A square mark fits the bottom strip at one size only.
    expect(largestLogoSize(at(newDeckLogo(picture(100, 100), true), "text", "bottom-center", 0.07), "text")).toBe(LOGO_SIZE_MIN);
  });

  it("gives a 3.5:1 wordmark a slider that grows it on text slides and on the closing slide", () => {
    const logo = newDeckLogo(picture(700, 200), true);
    const widths = (kind: LogoKind, place: LogoPlace) => {
      const largest = largestLogoSize(at(logo, kind, place, LOGO_SIZE_MAX), kind);
      const steps = Math.round((largest - LOGO_SIZE_MIN) / LOGO_SIZE_STEP);
      return Array.from({ length: steps + 1 }, (_, step) => deckLogoBox(at(logo, kind, place, Number((LOGO_SIZE_MIN + step * LOGO_SIZE_STEP).toFixed(3))), kind).w);
    };
    // Bottom strip of a text slide: 101 px wide at the smallest size, 140 px at the largest.
    expect(widths("text", "bottom-center")).toEqual([101, 111, 121, 131, 140]);
    // The top row, 52 px tall, on text and closing slides: 101 to 182 px. At 0.09 it already fills the row.
    expect(widths("text", "top-right")).toEqual([101, 111, 121, 131, 141, 152, 162, 172, 182]);
    expect(widths("closing", "top-left")).toEqual(widths("text", "top-right"));
    // Under the shops, 96 px tall: 101 to 336 px over 25 positions, 0.05 to 0.17.
    const under = widths("closing", "under-shops");
    expect([under.length, under[0], under.at(-1)]).toEqual([25, 101, 336]);
  });

  it("changes the box at every step up to it and at none past it", () => {
    for (const [width, height] of [[100, 100], [200, 100], [520, 150], [700, 200], [440, 100], [800, 100], [2000, 100], [100, 200], [100, 400]]) {
      for (const [kind, place] of PLACES) {
        const label = `${width}:${height} ${kind} ${place}`;
        const logo = newDeckLogo(picture(width, height), true);
        const largest = largestLogoSize(at(logo, kind, place, 0.1), kind);
        const steps = Math.round((largest - LOGO_SIZE_MIN) / LOGO_SIZE_STEP);
        expect(Math.abs(LOGO_SIZE_MIN + steps * LOGO_SIZE_STEP - largest), label).toBeLessThan(1e-9);
        let previous: ReturnType<typeof deckLogoBox> | null = null;
        for (let step = 0; step <= steps; step += 1) {
          const value = deckLogoBox(at(logo, kind, place, Number((LOGO_SIZE_MIN + step * LOGO_SIZE_STEP).toFixed(3))), kind);
          if (previous) expect(value.w > previous.w || value.h > previous.h, `${label} step ${step}`).toBe(true);
          previous = value;
        }
        const biggest = deckLogoBox(at(logo, kind, place, LOGO_SIZE_MAX), kind);
        expect([previous!.w, previous!.h], label).toEqual([biggest.w, biggest.h]);
      }
    }
  });
});

describe("newestLogo", () => {
  const carousel = (id: string, logo: DeckLogo | null): Carousel => ({ id, title: id, updatedAt: "2026-12-13T09:00:00.000Z", deck: withLogo(logo) });

  it("finds the newest other carousel with a logo", () => {
    const first = carousel("a", null);
    const second = carousel("b", newDeckLogo(WORDMARK, true));
    const third = carousel("c", newDeckLogo(picture(100, 100, 2), false));
    expect(newestLogo([first, second, third], "x")).toBe(second);
    expect(newestLogo([first, second, third], "b")).toBe(third);
    expect(newestLogo([first], "")).toBeNull();
    expect(newestLogo([], "")).toBeNull();
  });
});

describe("withLogoPicture", () => {
  it("keeps the places, sizes and colour", () => {
    const logo = { ...newDeckLogo(WORDMARK, true), ink: "white" as const, cover: { on: false, place: "above-title" as const, size: 0.15 } };
    const next = withLogoPicture(logo, picture(300, 100, 2), true);
    expect(next).toEqual({ ...logo, picture: picture(300, 100, 2) });
  });

  it("takes the default colour of the other kind of mark only when the kind changes", () => {
    const mono = { ...newDeckLogo(WORDMARK, true), ink: "black" as const };
    expect(withLogoPicture(mono, picture(300, 100, 2), false)).toMatchObject({ mono: false, ink: "own" });
    const multi = { ...newDeckLogo(WORDMARK, false), ink: "white" as const };
    expect(withLogoPicture(multi, picture(300, 100, 2), true)).toMatchObject({ mono: true, ink: "auto" });
    expect(withLogoPicture(multi, picture(300, 100, 2), false)).toMatchObject({ mono: false, ink: "white" });
  });
});
