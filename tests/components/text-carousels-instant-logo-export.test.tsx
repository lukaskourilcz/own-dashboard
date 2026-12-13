// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { checkDeck, ExportDialog } from "@/components/text-carousels/export-dialog";
import type { StudioRenderer } from "@/components/text-carousels/use-studio-renderer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { demoCarousel } from "@/lib/demo/text-carousel-demo";
import { textCarousels } from "@/lib/i18n/sections/text-carousels";
import { photoKey, type PhotoImage } from "@/lib/text-carousels/canvas";
import { addInstants } from "@/lib/text-carousels/instants";
import { newDeckLogo } from "@/lib/text-carousels/logo";
import { metricsMeasureFor } from "@/lib/text-carousels/metrics";
import { pictureKey, type Deck, type Photo, type Picture } from "@/lib/text-carousels/model";

const mocks = vi.hoisted(() => ({ contrast: vi.fn() }));
vi.mock("@/components/text-carousels/carousel-canvas", () => ({ CarouselCanvas: () => null, useSlideLayout: () => null }));
vi.mock("@/lib/text-carousels/canvas", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/text-carousels/canvas")>()),
  logoContrastWarning: (...args: unknown[]) => mocks.contrast(...args),
}));

/** The download dialog with instant photos and a logo: both are checked like photos. Made-up paths. */
const t = textCarousels.en;
const OWNER = "0b9d6c1e-52a7-4c1f-9a3e-7d5f2b8c4e10";
const CAROUSEL = "5d2f8a41-7c36-4e9b-a1d0-3b6c9e7f2a48";
const FRAMED: Photo = { kind: "upload", path: `${OWNER}/${CAROUSEL}/1a57a000-0000-4000-8000-000000000001.jpg`, focus: { x: 0.5, y: 0.5 } };
const LOGO: Picture = { path: `${OWNER}/${CAROUSEL}/1060a000-0000-4000-8000-000000000001.png`, width: 520, height: 150, alpha: true };

/** The demo carousel with one instant photo on the cover. */
function withInstant(): Deck {
  const base = demoCarousel().deck;
  return addInstants(base, base.slides[0].id, [FRAMED], ["1a57a0f0-0000-4000-8000-000000000001"]).deck;
}
/** The demo carousel with a logo: shown on the cover, hidden on text slides, as a new logo starts. */
const withLogo = (): Deck => ({ ...demoCarousel().deck, logo: newDeckLogo(LOGO, true) });
const ready = { measureFor: metricsMeasureFor, fontsReady: () => true, failedPhotos: new Set<string>(), photos: new Map() };
const visible = (deck: Deck) => deck.slides.filter((slide) => !slide.hidden);
const texts = (deck: Deck, renderer = ready) => checkDeck(deck, visible(deck), renderer, t).map((issue) => issue.text);

beforeEach(() => {
  mocks.contrast.mockReset();
  mocks.contrast.mockReturnValue(null);
});

describe("checkDeck with instant photos and a logo", () => {
  it("reports an instant photo that did not load as an error on its slide", () => {
    const deck = withInstant();
    const issues = checkDeck(deck, visible(deck), { ...ready, failedPhotos: new Set([photoKey(FRAMED)]) }, t);
    expect(issues).toContainEqual({ level: "error", text: t.exporter.checkSlide(1, t.instants.photoFailed), slideId: deck.slides[0].id });
  });

  it("reports a logo that did not load only on the slides that show it", () => {
    const deck = withLogo();
    const issues = checkDeck(deck, visible(deck), { ...ready, failedPhotos: new Set([pictureKey(LOGO)]) }, t);
    expect(issues.filter((issue) => issue.text.includes(t.logo.failed))).toEqual([{ level: "error", text: t.exporter.checkSlide(1, t.logo.failed), slideId: deck.slides[0].id }]);

    // A text slide turned on by itself is checked too.
    const shown: Deck = { ...deck, slides: deck.slides.map((slide, index) => (index === 1 ? { ...slide, showLogo: true } : slide)) };
    expect(texts(shown, { ...ready, failedPhotos: new Set([pictureKey(LOGO)]) })).toContain(t.exporter.checkSlide(2, t.logo.failed));
  });

  it("lists a logo hard to see as information, with the loaded photos", () => {
    const deck = withLogo();
    // Slides are checked in order, so the first answer is the cover's.
    mocks.contrast.mockReturnValueOnce({ kind: "logo-contrast", ink: "white", ratio: 1.4 });
    const issues = checkDeck(deck, visible(deck), ready, t);
    const line = t.exporter.checkSlide(1, t.editor.logoWarnings.contrast("white", 1.4));
    expect(issues).toContainEqual({ level: "info", text: line, slideId: deck.slides[0].id });
    expect(mocks.contrast).toHaveBeenCalledWith(expect.anything(), ready.photos);
  });

  it("reads a slide's photo from its small copy while the full size is not loaded", () => {
    // A black logo over a light photo on a slide that was never opened: only the strip's small copy is loaded.
    const PHOTO: Photo = { kind: "upload", path: `${OWNER}/${CAROUSEL}/1a57a000-0000-4000-8000-000000000002.jpg`, focus: { x: 0.5, y: 0.5 } };
    const base = withLogo();
    const deck: Deck = { ...base, logo: { ...base.logo!, ink: "black" }, slides: base.slides.map((slide, index) => (index === 0 ? { ...slide, photo: PHOTO } : slide)) };
    // The stand-in reads the light photo where it finds one, else the dark ground under a missing photo.
    mocks.contrast.mockImplementation((_layout: unknown, photos: { get: (key: string) => unknown }) => (photos.get(photoKey(PHOTO)) ? null : { kind: "logo-contrast", ink: "black", ratio: 1.2 }));
    const line = t.exporter.checkSlide(1, t.editor.logoWarnings.contrast("black", 1.2));
    const thumbs = new Map([[photoKey(PHOTO), {} as PhotoImage]]);
    expect(texts(deck, { ...ready, thumbs } as typeof ready)).not.toContain(line);
    // With neither size loaded there is nothing to read but the ground.
    expect(texts(deck)).toContain(line);
  });

  it("adds no line for a deck with neither", () => {
    const deck = demoCarousel().deck;
    const before = texts(deck);
    expect(before.some((text) => text.includes(t.instants.photoFailed) || text.includes(t.logo.failed))).toBe(false);
    expect(texts(deck, { ...ready, failedPhotos: new Set([photoKey(FRAMED), pictureKey(LOGO)]) })).toEqual(before);
  });
});

describe("Downloading instant photos and a logo", () => {
  let root: Root;
  let host: HTMLDivElement;
  const dialog = () => document.querySelector<HTMLElement>('[data-testid="carousel-export-dialog"]')!;
  const button = (label: string) => [...dialog().querySelectorAll("button")].find((item) => item.textContent?.trim() === label);

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  async function open(deck: Deck, renderer: StudioRenderer) {
    await act(async () => {
      root.render(
        <TooltipProvider>
          <ExportDialog open onOpenChange={() => undefined} deck={deck} name="Noční vlak" activeId={deck.slides[0].id} selected={new Set()} renderer={renderer} initialScope="current" onJump={() => undefined} t={t} />
        </TooltipProvider>,
      );
    });
  }

  /** A renderer whose pictures are asked for and settle without arriving, as a deleted file does. */
  function emptyRenderer(failed: Set<string> = new Set()) {
    const asked: Array<ReadonlyArray<Photo | null | undefined>> = [];
    const ensure = async (photos: ReadonlyArray<Photo | null | undefined>) => { asked.push(photos); };
    const renderer: StudioRenderer = { status: "ready", measureFor: metricsMeasureFor, photos: new Map(), failedPhotos: failed, version: 0, ensure, retry: ensure, fontsReady: () => true, ensureFonts: async () => undefined };
    return { renderer, asked };
  }

  async function press(label: string) {
    await act(async () => { button(label)!.click(); });
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 10)); });
  }

  it("asks for the instant photos again and stops when they do not load", async () => {
    const { renderer, asked } = emptyRenderer();
    await open(withInstant(), renderer);
    await press(t.exporter.download);

    expect(asked[0]).toEqual([FRAMED]);
    expect(dialog().querySelector('[role="alert"]')?.textContent).toBe(t.instants.photosMissing([1]));
    expect(button(t.exporter.tryAgain)).toBeDefined();
  });

  it("asks for the logo again and stops when it does not load", async () => {
    const { renderer, asked } = emptyRenderer();
    await open(withLogo(), renderer);
    await press(t.exporter.download);

    expect(asked[0].map((photo) => (photo?.kind === "upload" ? photo.path : null))).toEqual([LOGO.path]);
    expect(dialog().querySelector('[role="alert"]')?.textContent).toBe(t.logo.missing([1]));
    expect(button(t.exporter.tryAgain)).toBeDefined();
  });

  it("offers no download anyway while an instant photo or the logo did not load", async () => {
    await open(withInstant(), emptyRenderer(new Set([photoKey(FRAMED)])).renderer);
    expect(dialog().textContent).toContain(t.instants.photoFailed);
    expect(button(t.exporter.downloadAnyway)).toBeUndefined();
    expect(button(t.exporter.download)).toBeDefined();

    await open(withLogo(), emptyRenderer(new Set([pictureKey(LOGO)])).renderer);
    expect(dialog().textContent).toContain(t.logo.failed);
    expect(button(t.exporter.downloadAnyway)).toBeUndefined();
  });
});
