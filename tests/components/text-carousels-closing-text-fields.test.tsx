// @vitest-environment happy-dom
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CarouselEditor } from "@/components/text-carousels/carousel-editor";
import { ClosingFields } from "@/components/text-carousels/closing-fields";
import type { CarouselStore } from "@/components/text-carousels/use-carousel-store";
import type { StudioRenderer } from "@/components/text-carousels/use-studio-renderer";
import { ConfirmationProvider } from "@/components/ui/confirmation-dialog";
import { TooltipProvider } from "@/components/ui/tooltip";
import { demoCarousel } from "@/lib/demo/text-carousel-demo";
import { textCarousels } from "@/lib/i18n/sections/text-carousels";
import { newClosingSlide } from "@/lib/text-carousels/closing";
import { layoutClosing } from "@/lib/text-carousels/layout";
import { metricsMeasureFor } from "@/lib/text-carousels/metrics";
import { COVER_SHIFT_MAX, type Carousel, type ClosingSlide, type Deck, type Picture } from "@/lib/text-carousels/model";

/**
 * The closing slide's line under the logos, a font size for each text and a shift for each cover, in the fields
 * and in the real editor's history. Only the canvas is stood in for. Names and pictures are made up.
 */
vi.mock("@/components/text-carousels/carousel-canvas", () => ({ CarouselCanvas: () => null, useSlideLayout: () => null }));

const t = textCarousels.en;
const c = t.closing;
const OWNER = "0b9d6c1e-52a7-4c1f-9a3e-7d5f2b8c4e10";
const CAROUSEL = "5d2f8a41-7c36-4e9b-a1d0-3b6c9e7f2a48";
const BOOK: Picture = { path: `${OWNER}/${CAROUSEL}/11111111-1111-4111-8111-111111111111.jpg`, width: 600, height: 900 };
const AUDIOBOOK: Picture = { path: `${OWNER}/${CAROUSEL}/22222222-2222-4222-8222-222222222222.jpg`, width: 900, height: 900 };
const deck = demoCarousel().deck;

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

let root: Root;
let host: HTMLDivElement;
let slide: ClosingSlide;
let changes: Array<{ next: Partial<ClosingSlide>; key?: string }>;

function Harness({ initial, with: using = renderer }: { initial: ClosingSlide; with?: StudioRenderer }) {
  const [value, setValue] = useState(initial);
  return (
    <TooltipProvider>
      <ClosingFields
        slide={value}
        deck={deck}
        fieldId="closing"
        store={{ upload: async () => { throw new Error("not used"); } }}
        carouselId={CAROUSEL}
        renderer={using}
        onChange={(next, key) => {
          changes.push({ next, key });
          setValue((current) => {
            slide = { ...current, ...next };
            return slide;
          });
        }}
        onUploaded={() => undefined}
        t={t}
      />
    </TooltipProvider>
  );
}

async function open(initial: ClosingSlide, using: StudioRenderer = renderer) {
  slide = initial;
  await act(async () => { root.render(<Harness initial={initial} with={using} />); });
}

/** Sets a field's value as typing or a drag does, so React sees it. */
function set(input: HTMLInputElement, value: string) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

const slider = (name: string, scope: ParentNode = host) => scope.querySelector<HTMLInputElement>(`input[type="range"][aria-label="${name}"]`)!;
const button = (name: string, scope: ParentNode = host) => [...scope.querySelectorAll("button")].find((item) => item.textContent?.trim() === name || item.getAttribute("aria-label") === name);
const click = (target: HTMLElement | undefined) => act(async () => { target!.click(); });
const withCovers = () => ({ ...newClosingSlide(c.defaultCaption), book: BOOK, audiobook: AUDIOBOOK });

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  document.documentElement.lang = "en";
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  changes = [];
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the closing slide's lines", () => {
  it("shows the credit line under the covers empty and the line under the logos with the default", async () => {
    await open(newClosingSlide(c.defaultCaption));
    const caption = host.querySelector<HTMLInputElement>("#closing-caption")!;
    const footer = host.querySelector<HTMLInputElement>("#closing-footer")!;

    expect(caption.value).toBe("");
    expect(footer.value).toBe(c.defaultCaption);
    expect(footer.maxLength).toBe(120);
    expect(host.querySelector(`label[for="closing-footer"]`)?.textContent).toBe(c.footer);
    expect(document.getElementById(caption.getAttribute("aria-describedby")!)?.textContent).toBe(c.captionHelp);
    expect(document.getElementById(footer.getAttribute("aria-describedby")!)?.textContent).toBe(c.footerHelp);
    // The fields follow the slide: the line under the logos comes after the shops.
    const order = [...host.querySelectorAll("input:not([type=file]), legend")].map((node) => node.id || node.textContent);
    expect(order.indexOf("closing-footer")).toBeGreaterThan(order.indexOf(c.logos));
    expect(order.indexOf("closing-caption")).toBeLessThan(order.indexOf(c.logos));

    await act(async () => { set(caption, "napsala: Eva Vzorová | čte: Adam Vzor"); });
    await act(async () => { set(footer, "Všude"); });
    expect(changes).toEqual([{ next: { caption: "napsala: Eva Vzorová | čte: Adam Vzor" }, key: "caption" }, { next: { footer: "Všude" }, key: "footer" }]);
  });

  it("shows an empty line under the logos for a slide saved before it", async () => {
    const old = newClosingSlide("");
    delete old.footer;
    await open({ ...old, caption: c.defaultCaption });
    expect(host.querySelector<HTMLInputElement>("#closing-footer")!.value).toBe("");
    expect(host.querySelector<HTMLInputElement>("#closing-caption")!.value).toBe(c.defaultCaption);
  });
});

describe("a font size for each text", () => {
  it("offers a percentage from 60 to 160 under each text, and a way back to 100 %", async () => {
    await open(newClosingSlide(c.defaultCaption));
    for (const [part, name] of [["heading", c.heading], ["caption", c.caption], ["footer", c.footer]] as const) {
      const range = slider(c.sizeOf(name));
      expect([range.min, range.max, range.step, range.value], part).toEqual(["60", "160", "5", "100"]);
      expect(range.getAttribute("aria-valuetext"), part).toBe(t.style.percent(100));
      expect(host.querySelector(`label[for="${range.id}"]`)?.textContent, part).toBe(c.textSize);
      expect(button(c.sizeBack(name))?.disabled, part).toBe(true);

      changes = [];
      await act(async () => { set(range, "130"); });
      expect(changes, part).toEqual([{ next: { [`${part}Scale`]: 1.3 }, key: `${part}Scale` }]);
      expect(range.getAttribute("aria-valuetext"), part).toBe(t.style.percent(130));
      await click(button(c.sizeBack(name)));
      expect(slide[`${part}Scale`], part).toBeUndefined();
      expect(changes.at(-1), part).toEqual({ next: { [`${part}Scale`]: undefined }, key: `${part}ScaleReset` });
      expect(range.value, part).toBe("100");
    }
  });

  it("shows a stored size", async () => {
    await open({ ...newClosingSlide(c.defaultCaption), footerScale: 0.65 });
    expect(slider(c.sizeOf(c.footer)).value).toBe("65");
    expect(button(c.sizeBack(c.footer))?.disabled).toBe(false);
  });
});

describe("moving a cover left or right", () => {
  it("lets each cover move as far as the side margins, and back to its place", async () => {
    const initial = withCovers();
    await open(initial);
    const ranges = layoutClosing(initial, { ...deck, slides: [...deck.slides, initial] }, metricsMeasureFor).shifts!;
    for (const cover of ["book", "audiobook"] as const) {
      const row = host.querySelector<HTMLElement>(`[role="group"][aria-label="${c[cover]}"]`)!;
      const range = slider(c.shiftOf(c[cover]), row);
      expect(range.disabled, cover).toBe(false);
      expect([Number(range.min), Number(range.max), range.value], cover).toEqual([ranges[cover]!.min, ranges[cover]!.max, "0"]);
      expect(Number(range.min), cover).toBeLessThan(0);
      expect(Number(range.max), cover).toBeGreaterThan(0);
      expect(range.getAttribute("aria-valuetext"), cover).toBe("0 px");
      expect(host.querySelector(`label[for="${range.id}"]`)?.textContent, cover).toBe(c.shift);

      changes = [];
      await act(async () => { set(range, "-20"); });
      expect(changes, cover).toEqual([{ next: { [`${cover}Shift`]: -20 }, key: `${cover}Shift` }]);
      expect(range.getAttribute("aria-valuetext"), cover).toBe(c.shiftValue(-20));
      expect(c.shiftValue(-20)).toBe("20 px left");
      await click(button(c.shiftBack(c[cover]), row));
      expect(slide[`${cover}Shift`], cover).toBeUndefined();
      expect(changes.at(-1)?.key, cover).toBe(`${cover}ShiftReset`);
    }
    expect(host.textContent).toContain(c.shiftHelp);
  });

  it("shows a stored shift that no longer fits where the cover stops", async () => {
    const initial = { ...withCovers(), bookShift: 1080 };
    await open(initial);
    const max = layoutClosing(initial, { ...deck, slides: [...deck.slides, initial] }, metricsMeasureFor).shifts!.book!.max;
    expect(slider(c.shiftOf(c.book)).value).toBe(String(max));
    expect(slider(c.shiftOf(c.book)).getAttribute("aria-valuetext")).toBe(c.shiftValue(max));
  });

  it("measures nothing before the carousel's faces are in, so no width from a stand-in face is kept", async () => {
    const measureFor = vi.fn(metricsMeasureFor);
    const initial = withCovers();
    await open(initial, { ...renderer, measureFor, fontsReady: () => false });
    expect(measureFor).not.toHaveBeenCalled();
    // Until then each slider offers the stored limit, which the layout clamps anyway.
    const range = slider(c.shiftOf(c.book));
    expect([Number(range.min), Number(range.max)]).toEqual([-COVER_SHIFT_MAX, COVER_SHIFT_MAX]);

    await open(initial, { ...renderer, measureFor, fontsReady: () => true });
    expect(measureFor).toHaveBeenCalled();
    const max = layoutClosing(initial, { ...deck, slides: [...deck.slides, initial] }, metricsMeasureFor).shifts!.book!.max;
    expect(Number(slider(c.shiftOf(c.book)).max)).toBe(max);
  });

  it("turns the slider off while its cover is missing, and keeps the shift", async () => {
    await open({ ...newClosingSlide(c.defaultCaption), book: BOOK, audiobookShift: 40 });
    const audiobook = host.querySelector<HTMLElement>(`[role="group"][aria-label="${c.audiobook}"]`)!;
    const range = slider(c.shiftOf(c.audiobook), audiobook);
    expect(range.disabled).toBe(true);
    expect(range.value).toBe("40");
    expect(button(c.shiftBack(c.audiobook), audiobook)?.disabled).toBe(true);
    expect(slider(c.shiftOf(c.book)).disabled).toBe(false);
    expect(slide.audiobookShift).toBe(40);
  });
});

describe("Undo after a drag", { timeout: 20_000 }, () => {
  function storeWith(carousels: Carousel[]): CarouselStore {
    return {
      preview: true,
      pending: false,
      error: false,
      refetch: () => undefined,
      carousels,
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
  }

  it("takes back a whole drag of a font size or of a cover in one step each", async () => {
    vi.stubGlobal("localStorage", new Storage());
    vi.stubGlobal("sessionStorage", new Storage());
    const base: Deck = { ...deck, slides: [...deck.slides, withCovers()] };
    const carousel: Carousel = { id: CAROUSEL, title: "Noční vlak", updatedAt: "2026-12-13T09:00:00.000Z", deck: base };
    await act(async () => {
      root.render(
        <TooltipProvider>
          <ConfirmationProvider>
            <CarouselEditor carousel={carousel} store={storeWith([])} renderer={renderer} onBack={() => undefined} onReload={() => undefined} />
          </ConfirmationProvider>
        </TooltipProvider>,
      );
    });
    await click(button(c.open));
    const editor = host.querySelector<HTMLElement>('[data-testid="carousel-editor"]')!;
    const size = slider(c.sizeOf(c.footer), editor);
    const shift = slider(c.shiftOf(c.book), editor);
    for (const value of ["105", "110", "120", "135"]) await act(async () => { set(size, value); });
    for (const value of ["4", "12", "30"]) await act(async () => { set(shift, value); });
    expect([size.value, shift.value]).toEqual(["135", "30"]);

    const undo = button(`${t.editor.undo} (Cmd/Ctrl + Z)`, editor)!;
    await click(undo);
    expect([slider(c.sizeOf(c.footer), editor).value, slider(c.shiftOf(c.book), editor).value]).toEqual(["135", "0"]);
    await click(undo);
    expect([slider(c.sizeOf(c.footer), editor).value, slider(c.shiftOf(c.book), editor).value]).toEqual(["100", "0"]);
    expect(undo.disabled).toBe(true);
  });
});
