// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CarouselEditor } from "@/components/text-carousels/carousel-editor";
import type { CarouselStore } from "@/components/text-carousels/use-carousel-store";
import type { StudioRenderer } from "@/components/text-carousels/use-studio-renderer";
import { ConfirmationProvider } from "@/components/ui/confirmation-dialog";
import { TooltipProvider } from "@/components/ui/tooltip";
import { textCarousels } from "@/lib/i18n/sections/text-carousels";
import { createDeck, updateSlide } from "@/lib/text-carousels/deck";
import { metricsMeasureFor } from "@/lib/text-carousels/metrics";
import type { Carousel, Deck } from "@/lib/text-carousels/model";

/**
 * Edits of the deck as the editor makes them: joining slides and what it says when it cannot. The editor is the
 * real one on a store that keeps saves in memory; only the canvas is stood in for. The stories are neutral
 * synthetic Czech text.
 */
vi.mock("@/components/text-carousels/carousel-canvas", () => ({ CarouselCanvas: () => null, useSlideLayout: () => null }));

const t = textCarousels.en;
const e = t.editor;

const carouselOf = (deck: Deck): Carousel => ({ id: "5d2f8a41-7c36-4e9b-a1d0-3b6c9e7f2a48", title: "Noční vlak", updatedAt: "2026-12-13T09:00:00.000Z", deck });
/** A cover and three text slides of one sentence each. */
const threeParts = () => createDeck({ text: "První část o vlaku.\n---\nDruhá část o lese.\n---\nTřetí část o sněhu.", title: "Noční vlak", subtitle: "" }, metricsMeasureFor).deck;

const ready: StudioRenderer = {
  status: "ready",
  measureFor: metricsMeasureFor,
  photos: new Map(),
  failedPhotos: new Set(),
  version: 0,
  ensure: async () => undefined,
  fontsReady: () => true,
  ensureFonts: async () => undefined,
};

let root: Root;
let host: HTMLDivElement;
let saved: Deck[];

const store: CarouselStore = {
  preview: true,
  pending: false,
  error: false,
  refetch: () => undefined,
  carousels: [],
  unreadable: 0,
  create: async () => { throw new Error("not used"); },
  save: async (_id, _title, deck) => {
    saved.push(deck);
    return `2026-12-13T09:00:${String(saved.length).padStart(2, "0")}.000Z`;
  },
  unsaved: () => null,
  reload: async () => undefined,
  remove: async () => undefined,
  upload: async () => { throw new Error("not used"); },
  download: async () => { throw new Error("not used"); },
  discardUploads: async () => undefined,
  search: async () => { throw new Error("not used"); },
};

const wait = (ms: number) => act(async () => { await new Promise((resolve) => setTimeout(resolve, ms)); });
const editor = () => host.querySelector<HTMLElement>('[data-testid="carousel-editor"]')!;
const button = (label: string) => [...editor().querySelectorAll("button")].find((item) => item.textContent?.trim() === label || item.getAttribute("aria-label") === label)!;
const press = (node: HTMLElement) => act(async () => { node.click(); });
const thumbs = () => editor().querySelectorAll(`ol[aria-label="${e.slideList}"] > li`).length;
const notice = () => editor().querySelector<HTMLElement>('[data-testid="carousel-notice"]')!.textContent;
const openSlide = (id: string) => press(document.getElementById(`carousel-thumb-${id}`)!);

async function openEditor(deck: Deck, renderer: StudioRenderer = ready) {
  await act(async () => {
    root.render(
      <TooltipProvider>
        <ConfirmationProvider>
          <CarouselEditor carousel={carouselOf(deck)} store={store} renderer={renderer} onBack={() => undefined} onReload={() => undefined} />
        </ConfirmationProvider>
      </TooltipProvider>,
    );
  });
  await wait(20);
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  document.documentElement.lang = "en";
  vi.stubGlobal("localStorage", new Storage());
  vi.stubGlobal("sessionStorage", new Storage());
  saved = [];
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

// On a busy machine opening the editor alone can pass the default five seconds.
describe("Joining slides in the editor", { timeout: 20_000 }, () => {
  it("joins nothing and says why when both slides have a pull quote", async () => {
    const deck = threeParts();
    const [, first, second] = deck.slides;
    await openEditor(updateSlide(updateSlide(deck, first.id, { quote: "Citát první" }), second.id, { quote: "Citát druhý" }));
    await openSlide(first.id);
    await press(button(e.mergeNext));
    expect(thumbs()).toBe(4);
    expect(notice()).toBe(e.mergeBothQuotes);
    // Too long for one slide is still its own sentence, and two slides with one quote between them are joined.
    await openSlide(second.id);
    await press(button(e.mergeNext));
    expect(thumbs()).toBe(3);
    expect(notice()).not.toBe(e.mergeBothQuotes);
  });
});
