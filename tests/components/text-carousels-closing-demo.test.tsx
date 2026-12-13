// @vitest-environment happy-dom
import { act, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useCarouselStore, type CarouselStore } from "@/components/text-carousels/use-carousel-store";
import { closingDemoCarousel, drawDemoPicture } from "@/lib/demo/text-carousel-closing-demo";
import { demoCarousel } from "@/lib/demo/text-carousel-demo";
import { closingPictures } from "@/lib/text-carousels/closing";
import { layoutSlide } from "@/lib/text-carousels/layout";
import { metricsMeasureFor } from "@/lib/text-carousels/metrics";
import { DeckSchema, UPLOAD_PATH } from "@/lib/text-carousels/model";

/** The preview store: the closing-slide fixture behind `?studioFixture=closing`, its drawn pictures and PNG uploads. */
let root: Root;
let host: HTMLDivElement;
let store: CarouselStore | null = null;
const keep = (value: CarouselStore) => { store = value; };

function Probe({ onStore }: { onStore: (value: CarouselStore) => void }) {
  const value = useCarouselStore(true);
  useEffect(() => onStore(value), [onStore, value]);
  return <span data-testid="count">{value.carousels.map((carousel) => carousel.deck.slides.length).join(",")}</span>;
}

const tree = () => <QueryClientProvider client={new QueryClient()}><Probe onStore={keep} /></QueryClientProvider>;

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

describe("The closing-slide preview fixture", () => {
  it("is the demo carousel with a closing slide after it, and parses as a deck", () => {
    const carousel = closingDemoCarousel();

    expect(carousel.title).toBe(demoCarousel().title);
    expect(carousel.deck.slides.map((slide) => slide.kind)).toEqual(["cover", "text", "text", "closing"]);
    expect(DeckSchema.safeParse(carousel.deck).success).toBe(true);
    const pictures = closingPictures(carousel.deck.slides[3]);
    expect(pictures).toHaveLength(3);
    for (const picture of pictures) expect(picture.path).toMatch(UPLOAD_PATH);
    // A made-up credit line under the covers and the default line under the logos, which fit without a warning.
    const closing = carousel.deck.slides[3];
    expect(closing.kind === "closing" && [closing.caption, closing.footer]).toEqual(["napsala: Eva Vzorová | čte: Adam Vzor", "Dostupná na všech platformách"]);
    for (const format of ["4:5", "3:4", "1:1"] as const) expect(layoutSlide(closing, { ...carousel.deck, format }, metricsMeasureFor).warnings, format).toEqual([]);
    // The plain demo carousel the other tests use stays as it was.
    expect(demoCarousel().deck.slides).toHaveLength(3);
  });

  it("renders the plain demo on the server and switches to the fixture in the browser, so hydration matches", async () => {
    window.history.replaceState(null, "", "/dev-preview?tab=design-studio&studioFixture=closing");

    // The server cannot read the address, and the first render in the browser must match it.
    expect(renderToString(tree())).toContain(">3<");
    await act(async () => { root.render(tree()); });
    expect(host.querySelector('[data-testid="count"]')?.textContent).toBe("4");
  });

  it("starts from the plain demo without the flag", async () => {
    window.history.replaceState(null, "", "/dev-preview?tab=design-studio");
    await act(async () => { root.render(tree()); });

    expect(host.querySelector('[data-testid="count"]')?.textContent).toBe("3");
  });

  it("keeps a PNG upload a PNG and gives it back", async () => {
    await act(async () => { root.render(tree()); });
    const png = new Blob(["png"], { type: "image/png" });
    const photo = await store!.upload(demoCarousel().id, png);
    const jpeg = await store!.upload(demoCarousel().id, new Blob(["jpg"], { type: "image/jpeg" }));

    expect(photo.kind === "upload" && photo.path.endsWith(".png")).toBe(true);
    expect(jpeg.kind === "upload" && jpeg.path.endsWith(".jpg")).toBe(true);
    expect(await store!.download(photo.kind === "upload" ? photo.path : "")).toBe(png);
  });

  it("draws a demo picture the first time it is asked for and keeps it", async () => {
    const drawn = new Blob(["drawn"], { type: "image/png" });
    const calls: string[] = [];
    const context = new Proxy({}, { get: (_target, name) => (name === "roundRect" ? undefined : (...args: unknown[]) => { calls.push(String(name)); return args; }) });
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(() => context as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((done: BlobCallback) => done(drawn));
    await act(async () => { root.render(tree()); });
    const book = closingDemoCarousel().deck.slides[3];
    const path = book.kind === "closing" ? book.book!.path : "";

    expect(await store!.download(path)).toBe(drawn);
    const drawCalls = calls.length;
    expect(drawCalls).toBeGreaterThan(0);
    expect(await store!.download(path)).toBe(drawn);
    expect(calls.length).toBe(drawCalls);
    await expect(store!.download(`${path.slice(0, -40)}ffffffff-0000-4000-8000-000000000000.png`)).rejects.toThrow("photo-unavailable");
    expect(drawDemoPicture("elsewhere.png")).toBeNull();
  });
});
