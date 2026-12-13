// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ExportDialog } from "@/components/text-carousels/export-dialog";
import type { StudioRenderer } from "@/components/text-carousels/use-studio-renderer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { demoCarousel } from "@/lib/demo/text-carousel-demo";
import { textCarousels } from "@/lib/i18n/sections/text-carousels";
import { metricsMeasureFor } from "@/lib/text-carousels/metrics";

vi.mock("@/components/text-carousels/carousel-canvas", () => ({ CarouselCanvas: () => null, useSlideLayout: () => null }));

const t = textCarousels.en;
const e = t.exporter;
const deck = demoCarousel().deck;

let root: Root;
let host: HTMLDivElement;

const dialog = () => document.querySelector<HTMLElement>('[data-testid="carousel-export-dialog"]')!;
const button = (label: string) => [...dialog().querySelectorAll("button")].find((item) => item.textContent?.trim() === label);
const click = (node: Element | undefined) => act(async () => { node!.dispatchEvent(new MouseEvent("click", { bubbles: true })); });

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

describe("Download dialog", () => {
  it("stops waiting for a photo that never arrives when Stop is pressed", async () => {
    let asked = 0;
    // A photo request that never settles, as a stalled connection gives.
    const never = () => { asked += 1; return new Promise<void>(() => undefined); };
    const renderer: StudioRenderer = { status: "ready", measureFor: metricsMeasureFor, photos: new Map(), failedPhotos: new Set(), version: 0, ensure: never, retry: never, fontsReady: () => true, ensureFonts: async () => undefined };
    await act(async () => {
      root.render(
        <TooltipProvider>
          <ExportDialog open onOpenChange={() => undefined} deck={deck} name="Noční vlak" activeId={deck.slides[0].id} selected={new Set()} renderer={renderer} initialScope="all" onJump={() => undefined} t={t} />
        </TooltipProvider>,
      );
    });
    const start = button(e.download) ?? button(e.downloadAnyway);
    expect(start).toBeDefined();

    await click(start);
    expect(asked).toBe(1);
    expect(button(e.cancel)).toBeDefined();
    expect(button(e.download) ?? button(e.downloadAnyway)).toBeUndefined();

    await click(button(e.cancel));
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 10)); });

    // The dialog is free again: no Stop, no failure about photos, and the download can be started once more.
    expect(button(e.cancel)).toBeUndefined();
    expect(dialog().querySelector('[role="alert"]')).toBeNull();
    expect(button(e.download) ?? button(e.downloadAnyway)).toBeDefined();
  });
});
