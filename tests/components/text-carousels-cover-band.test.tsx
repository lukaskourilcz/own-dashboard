// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CarouselEditor } from "@/components/text-carousels/carousel-editor";
import type { CarouselStore } from "@/components/text-carousels/use-carousel-store";
import type { StudioRenderer } from "@/components/text-carousels/use-studio-renderer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { demoCarousel } from "@/lib/demo/text-carousel-demo";
import { textCarousels } from "@/lib/i18n/sections/text-carousels";
import type { DrawOp, SlideLayout } from "@/lib/text-carousels/layout";
import { metricsMeasureFor } from "@/lib/text-carousels/metrics";
import type { Carousel, CoverSlide, Deck } from "@/lib/text-carousels/model";

/**
 * The band opacity of the cover on the Text tab, on the real editor. The canvas is stood in for: it draws
 * nothing and keeps the deck and the layout the editor hands it, so the test reads what the preview would show.
 */
const seen = vi.hoisted(() => ({ deck: null as Deck | null, preview: null as SlideLayout | null }));

vi.mock("@/components/text-carousels/carousel-canvas", async (original) => {
  const actual = await original<typeof import("@/components/text-carousels/carousel-canvas")>();
  return {
    ...actual,
    // Thumbnails are decorative; the one canvas with a name is the preview of the open slide.
    CarouselCanvas: ({ layout, decorative }: { layout: SlideLayout | null; decorative?: boolean }) => {
      if (!decorative) seen.preview = layout;
      return null;
    },
    useSlideLayout: (...args: Parameters<typeof actual.useSlideLayout>) => {
      seen.deck = args[1];
      return actual.useSlideLayout(...args);
    },
  };
});
vi.mock("@/components/ui/confirmation-dialog", () => ({ useConfirmation: () => async () => true }));

const t = textCarousels.en;
const s = t.style;

const renderer: StudioRenderer = {
  status: "ready",
  measureFor: metricsMeasureFor,
  photos: new Map(),
  failedPhotos: new Set(),
  version: 0,
  ensure: async () => undefined,
  fontsReady: () => true,
  ensureFonts: async () => undefined,
};

/** A store that keeps nothing: these tests read the deck the editor holds, not what it saves. */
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

let root: Root;
let host: HTMLDivElement;

const box = () => host.querySelector<HTMLElement>('[data-testid="cover-band-opacity"]');
const slider = (within: HTMLElement | null = box()) => within!.querySelector<HTMLInputElement>('input[type="range"]')!;
const follow = () => box()!.querySelector<HTMLButtonElement>("button")!;
const panel = () => host.querySelector<HTMLElement>('[role="tabpanel"]')!;
const button = (label: string) => [...host.querySelectorAll("button")].find((item) => item.textContent?.trim() === label || item.getAttribute("aria-label") === label)!;
const click = (node: Element) => act(async () => { node.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
const cover = () => seen.deck!.slides[0] as CoverSlide;
/** The band and the subtitle box of the preview: one shape. */
const shape = () => seen.preview!.ops.find((op): op is Extract<DrawOp, { kind: "shape" }> => op.kind === "shape");
/** The range input a label names, in the open tab. */
const labelled = (label: string) => {
  const found = [...panel().querySelectorAll("label")].find((item) => item.textContent === label)!;
  return panel().querySelector<HTMLInputElement>(`#${CSS.escape(found.htmlFor)}`)!;
};

async function move(input: HTMLInputElement, percent: number) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, String(percent));
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function open(change: (carousel: Carousel) => Carousel = (carousel) => carousel) {
  await act(async () => {
    root.render(
      <TooltipProvider>
        <CarouselEditor carousel={change(demoCarousel())} store={store} renderer={renderer} onBack={() => undefined} onReload={() => undefined} />
      </TooltipProvider>,
    );
  });
}

const withCoverStyle = (style: CoverSlide["style"]) => (carousel: Carousel): Carousel => ({
  ...carousel,
  deck: { ...carousel.deck, slides: carousel.deck.slides.map((slide) => (slide.kind === "cover" ? { ...slide, style } : slide)) },
});

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  document.documentElement.lang = "en";
  seen.deck = null;
  seen.preview = null;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("the cover's band opacity on the Text tab", () => {
  it("sits under the subtitle with the carousel's value, a help line and the way back switched off", async () => {
    await open();
    expect(box()).not.toBeNull();
    const subtitle = [...panel().querySelectorAll("input")].find((item) => item.value === "Příběh ze zasněžené stanice")!;
    expect(subtitle.compareDocumentPosition(box()!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    expect(labelled(s.bandOpacity)).toBe(slider());
    expect(slider().value).toBe("90");
    expect(slider().getAttribute("aria-valuetext")).toBe("90 %");
    expect(slider().min).toBe("0");
    expect(slider().max).toBe("100");
    expect(document.getElementById(slider().getAttribute("aria-describedby")!)?.textContent).toBe(s.coverBandHelp);
    expect(follow().textContent).toBe(s.coverBandFollow(90));
    expect(follow().disabled).toBe(true);
    // The preview draws the band and the box as one shape at that opacity.
    expect(shape()).toMatchObject({ alpha: 0.9 });
    expect(shape()!.rects).toHaveLength(2);
  });

  it("gives the cover its own opacity, redraws the preview and shows the same value on the Look tab", async () => {
    await open();
    await move(slider(), 40);

    expect(cover().style).toEqual({ bandOpacity: 0.4 });
    // The text slides keep the carousel's band.
    expect(seen.deck!.style.bandOpacity).toBe(0.9);
    expect(shape()).toMatchObject({ alpha: 0.4 });
    expect(shape()!.rects).toHaveLength(2);
    expect(slider().value).toBe("40");
    expect(box()!.textContent).toContain("40 %");
    expect(follow().disabled).toBe(false);
    expect(follow().textContent).toBe(s.coverBandFollow(90));

    await click(button(t.editor.tabs.look));
    expect(box()).toBeNull();
    expect(labelled(s.bandOpacity).value).toBe("40");

    // The slider of the Look tab writes the same value.
    await move(labelled(s.bandOpacity), 65);
    expect(cover().style).toEqual({ bandOpacity: 0.65 });
    await click(button(t.editor.tabs.text));
    expect(slider().value).toBe("65");
    expect(shape()).toMatchObject({ alpha: 0.65 });
  });

  it("goes back to the carousel's value and leaves nothing of its own on the cover", async () => {
    await open();
    await move(slider(), 20);
    expect(cover().style).toEqual({ bandOpacity: 0.2 });

    await click(follow());
    expect(cover().style).toBeUndefined();
    expect(slider().value).toBe("90");
    expect(follow().disabled).toBe(true);
    expect(shape()).toMatchObject({ alpha: 0.9 });
    // The way back on the Look tab has nothing left to undo.
    await click(button(t.editor.tabs.look));
    expect(button(s.reset).disabled).toBe(true);
  });

  it("clears only the opacity when the cover has other choices of its own", async () => {
    await open(withCoverStyle({ titleFont: "anton", bandOpacity: 0.5 }));
    expect(slider().value).toBe("50");
    expect(follow().disabled).toBe(false);

    await click(follow());
    expect(cover().style).toEqual({ titleFont: "anton" });
    expect(slider().value).toBe("90");
  });

  it("hides the band and the box at 0 % and is not offered on a text slide", async () => {
    await open();
    await move(slider(), 0);
    expect(cover().style).toEqual({ bandOpacity: 0 });
    expect(shape()).toBeUndefined();
    expect(follow().disabled).toBe(false);

    await click(button(t.editor.next));
    expect(box()).toBeNull();
  });
});
