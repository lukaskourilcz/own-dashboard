// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CarouselCanvas } from "@/components/text-carousels/carousel-canvas";
import { SlideStrip } from "@/components/text-carousels/slide-strip";
import type { StudioRenderer } from "@/components/text-carousels/use-studio-renderer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { demoCarousel } from "@/lib/demo/text-carousel-demo";
import { textCarousels } from "@/lib/i18n/sections/text-carousels";
import { newClosingSlide } from "@/lib/text-carousels/closing";
import { layoutSlide } from "@/lib/text-carousels/layout";
import { metricsMeasureFor } from "@/lib/text-carousels/metrics";
import type { Deck } from "@/lib/text-carousels/model";

/** The strip's closing-slide button and "+" tile, and the boxes the preview draws where the covers go. */
const t = textCarousels.en;
const renderer: StudioRenderer = { status: "ready", measureFor: metricsMeasureFor, photos: new Map(), failedPhotos: new Set(), version: 0, ensure: async () => undefined, fontsReady: () => true, ensureFonts: async () => undefined };
const plain = demoCarousel().deck;
const closing = newClosingSlide(t.closing.defaultCaption);
const withClosing: Deck = { ...plain, slides: [...plain.slides, closing] };

let root: Root;
let host: HTMLDivElement;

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

async function strip(deck: Deck, extra: { onClosing?: () => void; closingBusy?: boolean } = {}) {
  await act(async () => {
    root.render(
      <TooltipProvider>
        <SlideStrip
          deck={deck}
          renderer={renderer}
          activeId={deck.slides[0].id}
          selected={new Set()}
          issues={new Map()}
          view="strip"
          onView={() => undefined}
          onActivate={() => undefined}
          onStep={() => undefined}
          onRemove={() => undefined}
          onSelect={() => undefined}
          onSelectAll={() => undefined}
          onAdd={() => undefined}
          onMove={() => undefined}
          t={t}
          {...extra}
        />
      </TooltipProvider>,
    );
  });
}

const button = (text: string) => [...host.querySelectorAll("button")].find((item) => item.textContent?.trim() === text);

describe("Slide strip and the closing slide", () => {
  it("offers to add the closing slide and adds slides at the end while there is none", async () => {
    let pressed = 0;
    await strip(plain, { onClosing: () => { pressed += 1; } });

    const add = button(t.closing.add);
    expect(add).toBeDefined();
    await act(async () => { add!.click(); });
    expect(pressed).toBe(1);
    expect(host.querySelector(`button[aria-label="${t.editor.addSlideEnd}"]`)).not.toBeNull();
  });

  it("opens the closing slide once there is one, and the + tile adds before it", async () => {
    await strip(withClosing, { onClosing: () => undefined });

    expect(button(t.closing.add)).toBeUndefined();
    expect(button(t.closing.open)).toBeDefined();
    expect(host.querySelector(`button[aria-label="${t.closing.addBefore}"]`)).not.toBeNull();
    expect(host.querySelector(`button[aria-label="${t.editor.addSlideEnd}"]`)).toBeNull();
  });

  it("says it is copying and waits while the last closing slide is copied", async () => {
    await strip(plain, { onClosing: () => undefined, closingBusy: true });

    const busy = button(t.closing.copying);
    expect(busy?.disabled).toBe(true);
    expect(busy?.getAttribute("aria-busy")).toBe("true");
  });

  it("has no closing button where the editor does not ask for one", async () => {
    await strip(plain);

    expect(button(t.closing.add)).toBeUndefined();
  });
});

describe("Cover boxes over the preview", () => {
  const layout = layoutSlide(closing, withClosing, metricsMeasureFor);

  it("draws a dashed box with its name where each missing cover goes", async () => {
    expect(layout.slots).toHaveLength(2);
    await act(async () => {
      root.render(<CarouselCanvas layout={layout} renderer={renderer} label="slide" slotLabels={{ book: textCarousels.cs.closing.slotBook, audiobook: textCarousels.cs.closing.slotAudiobook }} />);
    });

    const overlay = host.querySelector('[data-testid="closing-slots"]');
    expect(overlay).not.toBeNull();
    expect(overlay!.getAttribute("aria-hidden")).toBe("true");
    expect([...overlay!.querySelectorAll("g")].map((group) => group.getAttribute("data-part"))).toEqual(["book", "audiobook"]);
    expect(overlay!.querySelectorAll("rect")).toHaveLength(4);
    expect(overlay!.querySelectorAll("rect")[1].getAttribute("stroke-dasharray")).toBe("12 10");
    expect([...overlay!.querySelectorAll("text")].map((text) => text.textContent)).toEqual(["Kniha", "Audiokniha"]);
    const book = layout.slots![0];
    expect(overlay!.querySelectorAll("rect")[1].getAttribute("x")).toBe(String(book.x));
  });

  it("draws the boxes dark on a light background", async () => {
    const light = { ...layout, slots: layout.slots!.map((slot) => ({ ...slot, light: true })) };
    await act(async () => {
      root.render(<CarouselCanvas layout={light} renderer={renderer} label="slide" />);
    });

    const line = host.querySelectorAll('[data-testid="closing-slots"] rect')[1];
    expect(line.getAttribute("stroke")).toBe("rgba(17,17,17,0.6)");
    expect(host.querySelectorAll('[data-testid="closing-slots"] text')).toHaveLength(0);
  });

  it("leaves the boxes out of thumbnails", async () => {
    await act(async () => {
      root.render(<CarouselCanvas layout={layout} renderer={renderer} label="" decorative width={76} />);
    });

    expect(host.querySelector('[data-testid="closing-slots"]')).toBeNull();
  });
});

describe("Slide strip help", () => {
  it("keeps the how-to line off the screen but still describes the slide list", async () => {
    await strip(plain);

    const list = host.querySelector(`ol[aria-label="${t.editor.slideList}"]`);
    const help = document.getElementById(list?.getAttribute("aria-describedby") ?? "");
    expect(help?.textContent).toBe(t.editor.selectionHelp);
    expect(help?.className).toBe("sr-only");
    expect(help?.hasAttribute("title")).toBe(false);
  });
});
