// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DesignStudioPanel, pastedStory } from "@/components/panels/design-studio-panel";
import { demoCarousel } from "@/lib/demo/text-carousel-demo";
import { instantsDemoCarousel } from "@/lib/demo/text-carousel-instants-demo";
import { textCarousels } from "@/lib/i18n/sections/text-carousels";
import { instantPhotos, MAX_SOURCE_CHARS, type Photo } from "@/lib/text-carousels/model";

/**
 * The Design studio panel on the preview store: a story pasted on the list and the carousel remembered for the
 * browser tab. The editor, the canvas and the fonts are stood in for; they have their own tests.
 */
const mocks = vi.hoisted(() => ({ ensure: vi.fn<(photos: unknown[], tier?: string) => Promise<undefined>>(async () => undefined) }));
vi.mock("@/components/text-carousels/use-studio-renderer", async () => {
  const { metricsMeasureFor } = await import("@/lib/text-carousels/metrics");
  const renderer = { status: "ready", measureFor: metricsMeasureFor, photos: new Map(), failedPhotos: new Set(), version: 0, ensure: mocks.ensure, fontsReady: () => true, ensureFonts: async () => undefined };
  return { useStudioRenderer: () => renderer };
});
vi.mock("@/components/text-carousels/carousel-canvas", () => ({ CarouselCanvas: () => null, useSlideLayout: () => null }));
vi.mock("@/components/text-carousels/carousel-editor", () => ({
  CarouselEditor: ({ carousel, onBack, notice }: { carousel: { id: string; title: string }; onBack: () => void; notice?: string | null }) => (
    <div data-testid="carousel-editor" data-carousel={carousel.id}>
      <button type="button" onClick={onBack}>back</button>
      <span>{carousel.title}</span>
      <span>{notice}</span>
    </div>
  ),
}));
vi.mock("@/components/ui/confirmation-dialog", () => ({ useConfirmation: () => async () => true }));

const t = textCarousels.en;
const OPEN_KEY = "ods.text-carousels.open";
const SENTENCE = "Vlak zastavil na malé stanici, kde na peróně stál jen výpravčí s lucernou a pes, který štěkal na každého cestujícího.";
const STORY = `${SENTENCE} Sníh padal na střechy vagonů a nikdo nevystoupil.\n\n---\n\nRáno se mlha zvedla. ${SENTENCE}`;

let root: Root;
let host: HTMLDivElement;

const wait = (ms: number) => act(async () => { await new Promise((resolve) => setTimeout(resolve, ms)); });
const dialog = () => document.querySelector<HTMLElement>('[data-testid="new-carousel-dialog"]');
const editor = () => host.querySelector<HTMLElement>('[data-testid="carousel-editor"]');
const list = () => host.querySelector<HTMLElement>('[data-testid="carousel-list"]');

async function render() {
  await act(async () => {
    root.render(<QueryClientProvider client={new QueryClient()}><DesignStudioPanel isPreview /></QueryClientProvider>);
  });
}

async function paste(text: string, target: EventTarget = document.body) {
  const event = new Event("paste", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "clipboardData", { value: { getData: (type: string) => (type === "text/plain" ? text : "") } });
  await act(async () => { target.dispatchEvent(event); });
  return event;
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  document.documentElement.lang = "en";
  vi.stubGlobal("localStorage", new Storage());
  vi.stubGlobal("sessionStorage", new Storage());
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe("Design studio panel", () => {
  it("loads each list thumbnail's cover with its instant photos and the logo", async () => {
    const before = window.location.href;
    window.history.replaceState(null, "", "/dev-preview?tab=design-studio&studioFixture=instants");
    mocks.ensure.mockClear();
    try {
      await render();
      await wait(20);
      const { deck } = instantsDemoCarousel();
      const asked = mocks.ensure.mock.calls.filter(([, tier]) => tier === "thumb").flatMap(([photos]) => photos as Array<Photo | null>);
      const paths = asked.flatMap((photo) => (photo?.kind === "upload" ? [photo.path] : []));
      for (const photo of instantPhotos(deck.slides[0])) expect(paths).toContain(photo.kind === "upload" ? photo.path : null);
      expect(paths).toContain(deck.logo!.picture.path);
    } finally {
      window.history.replaceState(null, "", before);
    }
  });

  it("opens the new-carousel dialog with a story pasted on the list and then the carousel made from it", async () => {
    await render();
    expect(list()).not.toBeNull();
    const event = await paste(`  ${STORY}  `);
    expect(event.defaultPrevented).toBe(true);
    expect(dialog()!.querySelector("textarea")!.value).toBe(STORY);
    await wait(400);
    expect(dialog()!.querySelector('[data-testid="new-carousel-split-status"]')!.textContent).toBe(t.create.previewStatus(2, 36));

    await act(async () => { [...dialog()!.querySelectorAll("button")].find((item) => item.textContent === t.create.submit)!.click(); });
    await wait(400);
    expect(dialog()).toBeNull();
    expect(editor()).not.toBeNull();
    expect(sessionStorage.getItem(OPEN_KEY)).toBe(editor()!.dataset.carousel);
  });

  it("leaves short text, text pasted into a field and a paste under an open dialog alone", async () => {
    await render();
    expect((await paste("https://example.com/odkaz")).defaultPrevented).toBe(false);
    expect(dialog()).toBeNull();

    const input = document.createElement("input");
    document.body.append(input);
    input.focus();
    await paste(STORY, input);
    expect(dialog()).toBeNull();
    input.remove();

    const other = document.createElement("div");
    other.setAttribute("role", "alertdialog");
    document.body.append(other);
    await paste(STORY);
    expect(dialog()).toBeNull();
    other.remove();

    await paste(STORY);
    expect(dialog()).not.toBeNull();
  });

  it("returns to the carousel left open in this tab and forgets it on the way back to the list", async () => {
    const demo = demoCarousel();
    sessionStorage.setItem(OPEN_KEY, demo.id);
    await render();
    expect(editor()!.dataset.carousel).toBe(demo.id);
    // A story pasted while a carousel is open belongs to that carousel, not to a new one.
    await paste(STORY);
    expect(dialog()).toBeNull();

    await act(async () => { editor()!.querySelector("button")!.click(); });
    expect(editor()).toBeNull();
    expect(list()).not.toBeNull();
    expect(sessionStorage.getItem(OPEN_KEY)).toBeNull();

    await act(async () => { [...list()!.querySelectorAll("button")].find((item) => item.getAttribute("aria-label") === t.open(demo.title))!.click(); });
    expect(sessionStorage.getItem(OPEN_KEY)).toBe(demo.id);
  });

  it("shows the list when the remembered carousel no longer exists", async () => {
    sessionStorage.setItem(OPEN_KEY, "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d");
    await render();
    expect(editor()).toBeNull();
    expect(list()).not.toBeNull();
  });

  it("hides the section heading below lg while a carousel is open", async () => {
    await render();
    const header = () => host.querySelector("[data-page-header]")!.parentElement!;
    expect(header().className).toBe("");
    await act(async () => { [...list()!.querySelectorAll("button")].find((item) => item.getAttribute("aria-label")?.startsWith("Open"))!.click(); });
    expect(header().className).toBe("hidden lg:block");
  });
});

describe("pastedStory", () => {
  it("takes text of 40 characters or more, trimmed and cut to the story limit", () => {
    expect(pastedStory("Krátký text.")).toBeNull();
    expect(pastedStory(`   ${"a".repeat(39)}   `)).toBeNull();
    expect(pastedStory(`\n${"a".repeat(40)}\n`)).toBe("a".repeat(40));
    expect(pastedStory("b".repeat(MAX_SOURCE_CHARS + 500))).toHaveLength(MAX_SOURCE_CHARS);
  });
});
