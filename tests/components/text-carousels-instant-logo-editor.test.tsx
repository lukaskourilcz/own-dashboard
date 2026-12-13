// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CarouselEditor } from "@/components/text-carousels/carousel-editor";
import type { CarouselStore } from "@/components/text-carousels/use-carousel-store";
import type { StudioRenderer } from "@/components/text-carousels/use-studio-renderer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { instantsDemoCarousel } from "@/lib/demo/text-carousel-instants-demo";
import { textCarousels } from "@/lib/i18n/sections/text-carousels";
import { photoKey, type PhotoImage, type PhotoSource } from "@/lib/text-carousels/canvas";
import { NEAR_BLACK } from "@/lib/text-carousels/color";
import { layoutSlide, type DrawOp, type SlideLayout, type SlideWarning } from "@/lib/text-carousels/layout";
import { metricsMeasureFor } from "@/lib/text-carousels/metrics";
import { instantPhotos, type Carousel, type CoverSlide, type Deck, type Photo } from "@/lib/text-carousels/model";

/**
 * Instant photos and the logo in the real editor: each part's fields on its tab, the per-slide colour winning in
 * the preview and undone in one step, a note too long for its frame shown as an error, the pictures loaded small
 * for the strip and full for the open slide, and a click on a frame in the preview putting the caret into its
 * note. The canvas is stood in for: it draws an empty canvas element and keeps the layout of the open slide. The
 * carousel is the synthetic preview fixture; its pictures are never loaded here.
 */
const seen = vi.hoisted(() => ({
  preview: null as SlideLayout | null,
  /** A stand-in for the logo contrast check, or null for the real one. */
  contrast: null as null | ((layout: SlideLayout, photos: PhotoSource) => SlideWarning | null),
}));

vi.mock("@/lib/text-carousels/canvas", async (original) => {
  const actual = await original<typeof import("@/lib/text-carousels/canvas")>();
  return { ...actual, logoContrastWarning: (layout: SlideLayout, photos: PhotoSource) => (seen.contrast ?? actual.logoContrastWarning)(layout, photos) };
});

vi.mock("@/components/text-carousels/carousel-canvas", async (original) => {
  const actual = await original<typeof import("@/components/text-carousels/carousel-canvas")>();
  return {
    ...actual,
    // Thumbnails are decorative; the one canvas with a name is the preview of the open slide.
    CarouselCanvas: ({ layout, decorative }: { layout: SlideLayout | null; decorative?: boolean }) => {
      if (decorative) return null;
      seen.preview = layout;
      return <canvas data-testid="preview-canvas" />;
    },
  };
});
vi.mock("@/components/ui/confirmation-dialog", () => ({ useConfirmation: () => async () => true }));

const t = textCarousels.en;
const e = t.editor;

let ensure: ReturnType<typeof vi.fn<StudioRenderer["ensure"]>>;
let root: Root;
let host: HTMLDivElement;

const renderer = (change: Partial<StudioRenderer> = {}): StudioRenderer => ({
  status: "ready",
  measureFor: metricsMeasureFor,
  photos: new Map(),
  failedPhotos: new Set(),
  version: 0,
  ensure,
  fontsReady: () => true,
  ensureFonts: async () => undefined,
  ...change,
});

/** A store that keeps nothing: these tests read what the editor shows, not what it saves. */
const store: CarouselStore = {
  preview: true,
  pending: false,
  error: false,
  refetch: () => undefined,
  carousels: [],
  unreadable: 0,
  create: async () => { throw new Error("not used"); },
  save: async () => "2026-12-13T09:00:01.000Z",
  unsaved: () => null,
  reload: async () => undefined,
  remove: async () => undefined,
  upload: async () => { throw new Error("not used"); },
  download: async () => { throw new Error("not used"); },
  discardUploads: async () => undefined,
  search: async () => { throw new Error("not used"); },
};

const wait = (ms: number) => act(async () => { await new Promise((resolve) => setTimeout(resolve, ms)); });
const press = (node: Element) => act(async () => { node.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
const tab = (name: string) => press([...host.querySelectorAll('[role="tab"]')].find((item) => item.textContent === name)!);
const openSlide = (id: string) => press(document.getElementById(`carousel-thumb-${id}`)!);
const part = (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const within = (box: HTMLElement, label: string) => [...box.querySelectorAll("button")].find((item) => item.textContent?.trim() === label || item.getAttribute("aria-label") === label)!;
const logoOp = () => seen.preview!.ops[seen.preview!.logo!.at] as Extract<DrawOp, { kind: "image" }>;
const paths = (photos: ReadonlyArray<Photo | null | undefined>) => photos.flatMap((photo) => (photo && photo.kind === "upload" ? [photo.path] : []));

async function open(carousel: Carousel = instantsDemoCarousel(), change: Partial<StudioRenderer> = {}) {
  await act(async () => {
    root.render(
      <TooltipProvider>
        <CarouselEditor carousel={carousel} store={store} renderer={renderer(change)} onBack={() => undefined} onReload={() => undefined} />
      </TooltipProvider>,
    );
  });
  await wait(20);
  return carousel.deck;
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  document.documentElement.lang = "en";
  vi.stubGlobal("localStorage", new Storage());
  vi.stubGlobal("sessionStorage", new Storage());
  ensure = vi.fn<StudioRenderer["ensure"]>(async () => undefined);
  seen.preview = null;
  seen.contrast = null;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("instant photos and the logo in the editor", () => {
  it("shows the frames on the cover's Text tab, the logo on the Carousel tab and the slide's logo on every Look tab", async () => {
    const deck = await open();
    expect(part("instant-fields")).not.toBeNull();
    expect(part("logo-fields")).toBeNull();
    await tab(e.tabs.carousel);
    expect(part("logo-fields")).not.toBeNull();
    expect(part("instant-fields")).toBeNull();
    for (const slide of deck.slides) {
      await openSlide(slide.id);
      await tab(e.tabs.look);
      expect(part("slide-logo-fields"), slide.kind).not.toBeNull();
      await tab(e.tabs.text);
      expect(part("instant-fields") !== null, slide.kind).toBe(slide.kind === "cover");
    }
  });

  it("lets the slide's own colour win in the preview, and takes it back in one undo", async () => {
    await open();
    expect(logoOp().ink).toBe("auto");
    await tab(e.tabs.look);
    const box = part("slide-logo-fields")!;
    expect(within(box, t.logo.slideInkFollow).getAttribute("aria-pressed")).toBe("true");
    await press(within(box, t.logo.inks.black));
    expect(logoOp().ink).toBe(NEAR_BLACK);
    expect(within(part("slide-logo-fields")!, t.logo.inks.black).getAttribute("aria-pressed")).toBe("true");
    await press(within(host, `${e.undo} (Cmd/Ctrl + Z)`));
    expect(logoOp().ink).toBe("auto");
    expect(within(part("slide-logo-fields")!, t.logo.slideInkFollow).getAttribute("aria-pressed")).toBe("true");
  });

  it("shows a note too long for its frame in the error colour", async () => {
    const carousel = instantsDemoCarousel();
    const long = "W".repeat(40);
    const slides = carousel.deck.slides.map((slide) => (slide.kind === "cover" ? { ...slide, instants: slide.instants!.map((instant, index) => (index === 1 ? { ...instant, note: long } : instant)) } : slide));
    const deck: Deck = { ...carousel.deck, format: "1:1", slides };
    expect(layoutSlide(slides[0], deck, metricsMeasureFor).warnings).toContainEqual({ kind: "note-long", photo: 2 });
    await open({ ...carousel, deck });
    const line = [...host.querySelectorAll("li")].find((item) => item.textContent === e.instantWarnings.noteLong(2));
    expect(line?.className).toContain("text-destructive");
  });

  it("loads every slide's frames and logo small for the strip, and the open slide's in full", async () => {
    const deck = await open();
    const cover = deck.slides[0] as CoverSlide;
    const want = [...paths(instantPhotos(cover)), deck.logo!.picture.path];
    expect(want).toHaveLength(3);
    const small = paths(ensure.mock.calls.filter(([, tier]) => tier === "thumb").flatMap(([photos]) => photos));
    const full = paths(ensure.mock.calls.filter(([, tier]) => tier === undefined).flatMap(([photos]) => photos));
    for (const path of want) {
      expect(small).toContain(path);
      expect(full).toContain(path);
    }
    // A text slide shows neither the cover's frames nor the logo, which is off on text slides here, so it asks for neither.
    ensure.mockClear();
    await openSlide(deck.slides[1].id);
    const textFull = paths(ensure.mock.calls.filter(([, tier]) => tier === undefined).flatMap(([photos]) => photos));
    expect(textFull).not.toContain(deck.logo!.picture.path);
    expect(textFull.some((path) => want.slice(0, 2).includes(path))).toBe(false);
  });

  it("reads a slide's photo from its small copy for the logo contrast while the full size is not loaded", async () => {
    const carousel = instantsDemoCarousel();
    const photo = carousel.deck.library[2];
    const logo = carousel.deck.logo!;
    const slides = carousel.deck.slides.map((slide, index) => (index === 2 ? { ...slide, photo } : slide));
    const deck: Deck = { ...carousel.deck, slides, logo: { ...logo, ink: "black", text: { ...logo.text, on: true } } };
    // A black logo is hard to see on the dark ground of a slide without a photo and reads well on the light photo.
    seen.contrast = (layout, photos) => {
      const read = layout.ops.some((op) => op.kind === "photo" && op.photo && photos.get(photoKey(op.photo)));
      return layout.logo && !read ? { kind: "logo-contrast", ink: "black", ratio: 1.2 } : null;
    };
    // Only the strip's small copy of the photo is loaded, as for a slide that was never opened.
    await open({ ...carousel, deck }, { thumbs: new Map([[photoKey(photo), {} as PhotoImage]]) });
    const hard = e.logoWarnings.contrast("black", 1.2);
    const mark = (index: number) => document.getElementById(`carousel-thumb-${deck.slides[index].id}`)!.getAttribute("aria-label")!;
    expect(mark(1)).toContain(hard);
    expect(mark(2)).not.toContain(hard);
    // Opened, while its full size still loads, the slide's own list reads the small copy too.
    await openSlide(deck.slides[2].id);
    expect([...host.querySelectorAll("li")].some((item) => item.textContent === hard)).toBe(false);
    await openSlide(deck.slides[1].id);
    expect([...host.querySelectorAll("li")].some((item) => item.textContent === hard)).toBe(true);
  });

  it("puts the caret into a frame's note when the frame is clicked in the preview, and into the text elsewhere", async () => {
    const deck = await open();
    const canvas = host.querySelector<HTMLCanvasElement>('[data-testid="preview-canvas"]')!;
    // The preview stands 540 px wide at (100, 50), half the slide's size.
    const scale = 0.5;
    canvas.getBoundingClientRect = () => ({ left: 100, top: 50, width: 1080 * scale, height: seen.preview!.height * scale, right: 0, bottom: 0, x: 100, y: 50, toJSON: () => null });
    const frames = seen.preview!.ops.filter((op): op is Extract<DrawOp, { kind: "group" }> => op.kind === "group" && op.id.startsWith("instant:"));
    expect(frames).toHaveLength(2);
    const ids = (deck.slides[0] as CoverSlide).instants!.map((instant) => instant.id);
    // The frame drawn last lies on top, so its centre is its own.
    const top = frames[frames.length - 1];
    await act(async () => { canvas.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: 100 + top.x * scale, clientY: 50 + top.y * scale })); });
    await wait(20);
    const note = document.activeElement as HTMLElement;
    expect(note.tagName).toBe("INPUT");
    expect(note.id).toContain(`-instant-${top.id.slice("instant:".length)}-note`);
    expect(ids).toContain(top.id.slice("instant:".length));
    // A click in a corner, off both frames, does not land in a note.
    await act(async () => { canvas.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: 101, clientY: 51 })); });
    await wait(20);
    expect((document.activeElement as HTMLElement).id).not.toContain("-instant-");
  });
});
