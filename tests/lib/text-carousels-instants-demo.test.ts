// @vitest-environment happy-dom
import { act, createElement, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useCarouselStore, type CarouselStore } from "@/components/text-carousels/use-carousel-store";
import { closingDemoCarousel } from "@/lib/demo/text-carousel-closing-demo";
import { demoCarousel } from "@/lib/demo/text-carousel-demo";
import { drawInstantDemoPicture, instantsDemoCarousel } from "@/lib/demo/text-carousel-instants-demo";
import { instantPhotos, parseDeck, storedVersion, UPLOAD_PATH, type CoverSlide } from "@/lib/text-carousels/model";

/** The preview fixture behind `?studioFixture=instants`: two instant photos and a made-up "VZOR" logo, drawn by code. */
describe("The instant photo preview fixture", () => {
  it("is the closing demo with two frames, three library photos and a logo, stored as version 2", () => {
    const carousel = instantsDemoCarousel();
    const deck = parseDeck(carousel.deck);
    expect(deck).not.toBeNull();
    expect(carousel.title).toBe(closingDemoCarousel().title);
    expect(deck!.slides.map((slide) => slide.kind)).toEqual(["cover", "text", "text", "closing"]);
    expect(deck!.version).toBe(2);
    expect(storedVersion(deck!)).toBe(2);

    const cover = deck!.slides[0] as CoverSlide;
    expect(cover.instants!.map((instant) => instant.note)).toEqual(["Nástupiště 3", "Cesta domů"]);
    // The fan and the default look apply: nothing is set by hand.
    expect(cover.instants!.every((instant) => instant.tilt === undefined && instant.shape === undefined)).toBe(true);
    expect(cover.instantLook).toBeUndefined();
    expect(deck!.library).toHaveLength(3);
    expect(deck!.logo).toMatchObject({ mono: true, ink: "auto", picture: { width: 520, height: 150, alpha: true } });

    const paths = [...deck!.library, ...instantPhotos(cover)].map((photo) => (photo.kind === "upload" ? photo.path : ""));
    for (const path of [...paths, deck!.logo!.picture.path]) expect(path).toMatch(UPLOAD_PATH);
    // The other fixtures stay as they were.
    expect(closingDemoCarousel().deck.logo).toBeUndefined();
    expect(demoCarousel().deck.version).toBe(1);
  });

  /**
   * Draws the wordmark on a stand-in context whose sans face has the given ink box per pixel of font size, and
   * returns how far the letters' ink stays from each edge of the file. The face's em box is 0.8 above and 0.2 below
   * the baseline, which is what a "middle" baseline centres.
   */
  async function wordmarkInk(face: { left: number; right: number; ascent: number; descent: number }) {
    let font = "";
    let drawn: { text: string; x: number; y: number; size: number; align: string; baseline: string } | null = null;
    const sizeOf = () => Number(/(\d+(?:\.\d+)?)px/.exec(font)?.[1]);
    const context = {
      set font(value: string) { font = value; },
      get font() { return font; },
      fillStyle: "",
      textAlign: "start",
      textBaseline: "alphabetic",
      clearRect: () => undefined,
      measureText: () => {
        const size = sizeOf();
        // The ink box is measured from the anchor the alignment sets, as a browser measures it.
        const shift = context.textAlign === "center" ? ((face.right + face.left) / 2) * size : 0;
        return { width: (face.right + face.left) * size, actualBoundingBoxLeft: face.left * size + shift, actualBoundingBoxRight: face.right * size - shift, actualBoundingBoxAscent: face.ascent * size, actualBoundingBoxDescent: face.descent * size };
      },
      fillText: (text: string, x: number, y: number) => { drawn = { text, x, y, size: sizeOf(), align: context.textAlign, baseline: context.textBaseline }; },
    };
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(() => context as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((done: BlobCallback) => done(new Blob(["drawn"], { type: "image/png" })));
    await drawInstantDemoPicture(instantsDemoCarousel().deck.logo!.picture.path);
    vi.restoreAllMocks();
    const { text, x, y, size, align, baseline } = drawn!;
    expect(text).toBe("VZOR");
    const start = align === "center" ? x - ((face.right + face.left) / 2) * size : x;
    const line = baseline === "middle" ? y + 0.3 * size : y;
    return { left: start - face.left * size, right: 520 - (start + face.right * size), top: line - face.ascent * size, bottom: 150 - (line + face.descent * size) };
  }

  it("fills its file with the letters, as an uploaded logo cropped to its ink does", async () => {
    // A wide face: the width sets the size, and the letters sit in the middle of the height.
    const wide = await wordmarkInk({ left: -0.02, right: 2.9, ascent: 0.72, descent: 0.01 });
    // The font size is a whole pixel, so the letters may end up to one size step short of the 4 px edges.
    for (const side of [wide.left, wide.right]) expect(side).toBeGreaterThanOrEqual(4);
    expect(wide.left + wide.right).toBeLessThanOrEqual(12);
    expect(Math.abs(wide.left - wide.right)).toBeLessThan(1);
    expect(Math.abs(wide.top - wide.bottom)).toBeLessThan(1);
    // A narrow face: the height sets the size, and the letters sit in the middle of the width.
    const narrow = await wordmarkInk({ left: 0, right: 1.6, ascent: 0.75, descent: 0.02 });
    for (const side of [narrow.top, narrow.bottom]) expect(side).toBeGreaterThanOrEqual(4);
    expect(narrow.top + narrow.bottom).toBeLessThanOrEqual(12);
    expect(Math.abs(narrow.top - narrow.bottom)).toBeLessThan(1);
    expect(Math.abs(narrow.left - narrow.right)).toBeLessThan(1);
  });

  it("draws nothing for a path it does not know", () => {
    expect(drawInstantDemoPicture("elsewhere.png")).toBeNull();
    // A closing cover is drawn by the closing demo, not here.
    const closing = closingDemoCarousel().deck.slides[3];
    expect(drawInstantDemoPicture(closing.kind === "closing" ? closing.book!.path : "")).toBeNull();
  });
});

describe("The preview store with the instant photo fixture", () => {
  let root: Root;
  let host: HTMLDivElement;
  let store: CarouselStore | null = null;
  const keep = (value: CarouselStore) => { store = value; };

  function Probe({ onStore }: { onStore: (value: CarouselStore) => void }) {
    const value = useCarouselStore(true);
    useEffect(() => onStore(value), [onStore, value]);
    return null;
  }
  const tree = () => createElement(QueryClientProvider, { client: new QueryClient() }, createElement(Probe, { onStore: keep }));

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    store = null;
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    window.history.replaceState(null, "", "/");
    vi.restoreAllMocks();
  });

  it("starts from the fixture and draws its photos and logo once each", async () => {
    window.history.replaceState(null, "", "/dev-preview?tab=design-studio&studioFixture=instants");
    const drawn = new Blob(["drawn"], { type: "image/png" });
    const calls: string[] = [];
    // A stand-in canvas: every call is counted, and gradients and text measures come back usable.
    const result = { addColorStop: () => undefined, width: 100 };
    const context = new Proxy({}, { get: (_target, name) => (name === "roundRect" ? undefined : () => { calls.push(String(name)); return result; }) });
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(() => context as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((done: BlobCallback) => done(drawn));
    await act(async () => { root.render(tree()); });

    const deck = store!.carousels[0].deck;
    expect((deck.slides[0] as CoverSlide).instants).toHaveLength(2);
    const paths = [...deck.library.map((photo) => (photo.kind === "upload" ? photo.path : "")), deck.logo!.picture.path];
    for (const path of paths) {
      const before = calls.length;
      expect(await store!.download(path)).toBe(drawn);
      expect(calls.length).toBeGreaterThan(before);
      const after = calls.length;
      expect(await store!.download(path)).toBe(drawn);
      expect(calls.length).toBe(after);
    }
    // The wordmark is text drawn in the page, not a file.
    expect(calls).toContain("fillText");
  });
});
