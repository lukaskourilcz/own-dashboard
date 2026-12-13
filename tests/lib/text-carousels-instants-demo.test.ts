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
