// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { checkDeck, ExportDialog } from "@/components/text-carousels/export-dialog";
import type { StudioRenderer } from "@/components/text-carousels/use-studio-renderer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { demoCarousel } from "@/lib/demo/text-carousel-demo";
import { textCarousels } from "@/lib/i18n/sections/text-carousels";
import { photoKey } from "@/lib/text-carousels/canvas";
import { newClosingSlide } from "@/lib/text-carousels/closing";
import { metricsMeasureFor } from "@/lib/text-carousels/metrics";
import { pictureKey, type ClosingSlide, type Deck, type Photo, type Picture } from "@/lib/text-carousels/model";

vi.mock("@/components/text-carousels/carousel-canvas", () => ({ CarouselCanvas: () => null, useSlideLayout: () => null }));

/** The download dialog with a closing slide: its pictures are checked like photos. Made-up paths. */
const t = textCarousels.en;
const OWNER = "0b9d6c1e-52a7-4c1f-9a3e-7d5f2b8c4e10";
const CAROUSEL = "5d2f8a41-7c36-4e9b-a1d0-3b6c9e7f2a48";
const BOOK: Picture = { path: `${OWNER}/${CAROUSEL}/11111111-1111-4111-8111-111111111111.png`, width: 600, height: 900, alpha: true };
const AUDIOBOOK: Picture = { path: `${OWNER}/${CAROUSEL}/22222222-2222-4222-8222-222222222222.jpg`, width: 900, height: 900 };
const PHOTO: Photo = { kind: "upload", path: `${OWNER}/${CAROUSEL}/33333333-3333-4333-8333-333333333333.jpg`, focus: { x: 0.5, y: 0.5 } };

function deckWith(closing: ClosingSlide, change: Partial<Deck> = {}): Deck {
  const base = demoCarousel().deck;
  return { ...base, slides: [...base.slides, closing], ...change };
}

const finished = (): ClosingSlide => ({ ...newClosingSlide(t.closing.defaultCaption), book: BOOK, audiobook: AUDIOBOOK });
/** A renderer with fonts and photos ready; `photos` is there for checks that read what lies under the logo. */
const ready = { measureFor: metricsMeasureFor, fontsReady: () => true, failedPhotos: new Set<string>(), photos: new Map() };
const visible = (deck: Deck) => deck.slides.filter((slide) => !slide.hidden);

describe("checkDeck with a closing slide", () => {
  it("reports a cover or logo that did not load as an error", () => {
    const deck = deckWith(finished());
    const issues = checkDeck(deck, visible(deck), { ...ready, failedPhotos: new Set([pictureKey(BOOK)]) }, t);

    expect(issues).toContainEqual({ level: "error", text: `Slide 4: ${t.closing.pictureFailed}`, slideId: deck.slides[3].id });
  });

  it("reports a closing slide without covers as an error", () => {
    const deck = deckWith(newClosingSlide(t.closing.defaultCaption));
    const issues = checkDeck(deck, visible(deck), ready, t);

    expect(issues).toContainEqual({ level: "error", text: `Slide 4: ${t.editor.closingWarnings.coversMissing}`, slideId: deck.slides[3].id });
  });

  it("does not tell the closing slide it has no photo, and does not count it as one with a photo", () => {
    // Every other slide shows the carousel's photo; the closing slide draws its own background.
    const deck = deckWith({ ...finished(), photo: null }, { photo: PHOTO });
    expect(checkDeck(deck, visible(deck), ready, t).filter((issue) => issue.text.includes(t.exporter.noPhoto))).toEqual([]);

    // A closing slide with a photo does not make the others look as if they lacked one.
    const lone = deckWith({ ...finished(), photo: PHOTO, background: { kind: "photo", style: "glow", palette: [], variant: 0 } });
    expect(checkDeck(lone, visible(lone), ready, t).filter((issue) => issue.text.includes(t.exporter.noPhoto))).toEqual([]);
  });

  it("ignores a failed photo that the closing slide's background does not draw", () => {
    const deck = deckWith(finished(), { photo: PHOTO });
    const closing = deck.slides[3];
    const issues = checkDeck(deck, [closing], { ...ready, failedPhotos: new Set([photoKey(PHOTO)]) }, t);

    expect(issues.filter((issue) => issue.text.includes(t.exporter.photoFailed))).toEqual([]);
  });
});

describe("Downloading a closing slide", () => {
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
          <ExportDialog open onOpenChange={() => undefined} deck={deck} name="Noční vlak" activeId={deck.slides[3].id} selected={new Set()} renderer={renderer} initialScope="current" onJump={() => undefined} t={t} />
        </TooltipProvider>,
      );
    });
  }

  it("asks for the covers, and stops with a way to try again when they do not load", async () => {
    const asked: Array<ReadonlyArray<Photo | null | undefined>> = [];
    // Each picture is asked for and settles without arriving, as a deleted file does.
    const ensure = async (photos: ReadonlyArray<Photo | null | undefined>) => { asked.push(photos); };
    const renderer: StudioRenderer = { status: "ready", measureFor: metricsMeasureFor, photos: new Map(), failedPhotos: new Set(), version: 0, ensure, retry: ensure, fontsReady: () => true, ensureFonts: async () => undefined };
    const deck = deckWith(finished(), { photo: PHOTO });
    await open(deck, renderer);

    await act(async () => { button(t.exporter.download)!.click(); });
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 10)); });

    // The covers were asked for; the carousel photo, which the glow background does not draw, was not.
    expect(asked[0].map((photo) => (photo?.kind === "upload" ? photo.path : null))).toEqual([BOOK.path, AUDIOBOOK.path]);
    expect(dialog().querySelector('[role="alert"]')?.textContent).toBe(t.closing.picturesMissing([4]));
    expect(button(t.exporter.tryAgain)).toBeDefined();
  });

  it("offers no download anyway while a cover did not load", async () => {
    const renderer: StudioRenderer = { status: "ready", measureFor: metricsMeasureFor, photos: new Map(), failedPhotos: new Set([pictureKey(AUDIOBOOK)]), version: 0, ensure: async () => undefined, fontsReady: () => true, ensureFonts: async () => undefined };
    await open(deckWith(finished()), renderer);

    expect(dialog().textContent).toContain(t.closing.pictureFailed);
    expect(button(t.exporter.downloadAnyway)).toBeUndefined();
    expect(button(t.exporter.download)).toBeDefined();
  });
});
