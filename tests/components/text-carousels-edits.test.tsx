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
import { MAX_BODY_CHARS, type Carousel, type Deck } from "@/lib/text-carousels/model";

/**
 * Edits of the deck as the editor makes them: joining slides and what it says when it cannot, and a paste into a
 * slide's text in the outline. The editor is the real one on a store that keeps saves in memory; only the canvas
 * is stood in for. The stories are neutral synthetic Czech text.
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
/** The outline's text fields in slide order, and the field of one slide by its number in the carousel. */
const outlineFields = () => [...editor().querySelectorAll<HTMLTextAreaElement>('[data-testid="carousel-outline"] textarea')];
const outlineField = (number: number) => editor().querySelector<HTMLTextAreaElement>(`textarea[aria-label="${t.outline.field(number)}"]`)!;
const openOutline = () => press(button(t.outline.views.outline));

/** Sentences about trains, numbered so that a lost one shows. */
const sentence = (index: number) => `Vlak ${index} projel údolím a zastavil u malé stanice pod lesem.`;
const paragraph = (from: number, count: number) => Array.from({ length: count }, (_, index) => sentence(from + index)).join(" ");

/** A paste as the browser reports it: the event the field's handler may take, with the caret at `at`. */
async function pasteAt(field: HTMLTextAreaElement, at: number, text: string) {
  field.focus();
  field.setSelectionRange(at, at);
  const event = new Event("paste", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "clipboardData", { value: { getData: (type: string) => (type === "text/plain" ? text : "") } });
  await act(async () => { field.dispatchEvent(event); });
  return event;
}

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

describe("Pasting into a slide's text in the outline", { timeout: 20_000 }, () => {
  /** Three paragraphs of twelve sentences, typed with stray spaces: longer than one field holds. */
  const LONG = [paragraph(1, 12), paragraph(13, 12), paragraph(25, 12)].join("\n\n\n").replaceAll(" projel ", "   projel ");

  it("cleans a long paste and lets it flow on to new slides, with the caret after it", async () => {
    const deck = threeParts();
    await openEditor(deck);
    await openOutline();
    const field = outlineField(2);
    expect(field.maxLength).toBe(MAX_BODY_CHARS);
    expect(LONG.length).toBeGreaterThan(MAX_BODY_CHARS);
    const at = "První část".length;
    const event = await pasteAt(field, at, ` a dlouhý příběh.\n${LONG}\nA potom`);
    // The editor takes the paste. Left to the browser, the field's maxlength would cut it at 2,000 characters.
    expect(event.defaultPrevented).toBe(true);
    const added = thumbs() - 4;
    expect(added).toBeGreaterThan(1);
    expect(notice()).toContain(e.pasteAdded(added));
    const bodies = outlineFields().map((item) => item.value);
    const mine = bodies.slice(0, added + 1).join("\n");
    // Every sentence is there, cleaned, and the text that followed the caret follows the pasted text.
    for (let index = 1; index <= 36; index += 1) expect(mine).toContain(sentence(index));
    expect(mine).not.toContain("  ");
    expect(mine.startsWith("První část a dlouhý příběh.\n")).toBe(true);
    expect(mine.endsWith("A potom o vlaku.")).toBe(true);
    expect(bodies.slice(added + 1)).toEqual(["Druhá část o lese.", "Třetí část o sněhu."]);
    expect(bodies.every((body) => body.length <= MAX_BODY_CHARS)).toBe(true);
    // The caret stands after the pasted text, in the field of the slide that holds its end.
    const focused = document.activeElement as HTMLTextAreaElement;
    expect(focused).toBe(outlineField(2 + added));
    expect(focused.value.slice(focused.selectionStart)).toBe(" o vlaku.");
  });

  it("leaves a short paste on one line to the browser", async () => {
    await openEditor(threeParts());
    await openOutline();
    const event = await pasteAt(outlineField(2), 5, " krátký a tichý");
    expect(event.defaultPrevented).toBe(false);
    expect(thumbs()).toBe(4);
    expect(outlineFields().map((item) => item.value)).toEqual(["První část o vlaku.", "Druhá část o lese.", "Třetí část o sněhu."]);
  });

  it("says so when the carousel is full and pastes nothing", async () => {
    const deck = threeParts();
    const full = { ...deck, slides: [...deck.slides, ...Array.from({ length: 16 }, (_, index) => ({ ...deck.slides[1], id: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`, body: paragraph(100 + index * 30, 30) }))] };
    await openEditor(full);
    await openOutline();
    const field = outlineField(5);
    const before = field.value;
    const event = await pasteAt(field, 10, LONG);
    expect(event.defaultPrevented).toBe(true);
    expect(thumbs()).toBe(20);
    expect(notice()).toBe(e.pasteNoRoom);
    expect(outlineField(5).value).toBe(before);
  });
});

describe("Pasting while the slide font is not ready", { timeout: 20_000 }, () => {
  const loading: StudioRenderer = { ...ready, fontsReady: () => false };
  /** One line, longer than a field holds. Nothing can be split without the font. */
  const TOO_LONG = paragraph(1, 40);

  it("does not let the browser cut a paste that is longer than the field, in the slide's field and in the outline", async () => {
    const deck = threeParts();
    await openEditor(deck, loading);
    await openSlide(deck.slides[1].id);
    const field = editor().querySelector<HTMLTextAreaElement>("textarea")!;
    expect(field.value).toBe("První část o vlaku.");
    expect(TOO_LONG.length).toBeGreaterThan(MAX_BODY_CHARS);
    // Left to the browser, the field's maxlength would keep the first 2,000 characters and say nothing.
    expect((await pasteAt(field, 5, TOO_LONG)).defaultPrevented).toBe(true);
    expect(notice()).toBe(e.pasteNoFont);
    expect(thumbs()).toBe(4);
    // A text that fits the field is the browser's, as before.
    expect((await pasteAt(field, 5, paragraph(1, 5))).defaultPrevented).toBe(false);
    await openOutline();
    expect((await pasteAt(outlineField(3), 5, TOO_LONG)).defaultPrevented).toBe(true);
    expect(notice()).toBe(e.pasteNoFont);
    expect(outlineFields().map((item) => item.value)).toEqual(["První část o vlaku.", "Druhá část o lese.", "Třetí část o sněhu."]);
  });
});
