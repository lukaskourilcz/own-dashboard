import { describe, expect, it } from "vitest";
import { closingDemoCarousel } from "@/lib/demo/text-carousel-closing-demo";
import { deckLogoBox, LOGO_BOX, newDeckLogo, newestLogo, showsLogo, slideLogoInk, withLogoPicture } from "@/lib/text-carousels/logo";
import { LOGO_SIZE_MAX, LOGO_SIZE_MIN, type Carousel, type Deck, type DeckLogo, type LogoKind, type Picture } from "@/lib/text-carousels/model";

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
