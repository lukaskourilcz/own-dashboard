// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CarouselEditor } from "@/components/text-carousels/carousel-editor";
import { NewCarouselDialog } from "@/components/text-carousels/new-carousel-dialog";
import type { CarouselStore } from "@/components/text-carousels/use-carousel-store";
import type { StudioRenderer } from "@/components/text-carousels/use-studio-renderer";
import { ConfirmationProvider } from "@/components/ui/confirmation-dialog";
import { TooltipProvider } from "@/components/ui/tooltip";
import { textCarousels } from "@/lib/i18n/sections/text-carousels";
import { createDeck } from "@/lib/text-carousels/deck";
import { metricsMeasureFor } from "@/lib/text-carousels/metrics";
import { MAX_SOURCE_CHARS, type Carousel, type Deck, type Photo, type Slide } from "@/lib/text-carousels/model";

/**
 * "Load the text again" in the editor: its dialog, opened from the Text and Carousel tabs, and the button that
 * reads a story from a file, here and in the new-carousel dialog. The editor is the real one on a store that keeps
 * saves in memory; only the canvas is stood in for. The stories are neutral synthetic Czech text.
 */
vi.mock("@/components/text-carousels/carousel-canvas", () => ({ CarouselCanvas: () => null, useSlideLayout: () => null }));

const t = textCarousels.en;
const e = t.editor;
const c = t.create;
const r = t.replaceText;
const SENTENCE = "Vlak zastavil na malé stanici, kde na peróně stál jen výpravčí s lucernou a pes, který štěkal na každého cestujícího.";
const BAKERY = "Pekárna na rohu otevírala už v pět ráno a vůně chleba se nesla celou ulicí až k nádraží, kde čekali první cestující.";
/** Four paragraphs of five sentences: four slides at 36 px. */
const EVEN_STORY = Array.from({ length: 4 }, () => Array.from({ length: 5 }, () => SENTENCE).join(" ")).join("\n\n");
const STORY = `Noční vlak\nPříběh ze zasněžené stanice\n\n${EVEN_STORY}`;
/** Two paragraphs of the bakery: a revised story that takes two slides. */
const BAKERY_STORY = Array.from({ length: 2 }, () => Array.from({ length: 5 }, () => BAKERY).join(" ")).join("\n\n");
const PHOTO: Photo = { kind: "upload", path: "0b9d6c1e-52a7-4c1f-9a3e-7d5f2b8c4e10/5d2f8a41-7c36-4e9b-a1d0-3b6c9e7f2a48/7a1c3e5f-2b4d-4f6a-8c9e-1d3f5a7b9c2e.jpg", focus: { x: 0.4, y: 0.6 }, zoom: 1.5 };

/** The carousel as the owner left it: a cover, four text slides, an own photo and band on the first one, a caption. */
function carouselOf(text: string, withCover = true): Carousel {
  const made = createDeck({ text, title: "", subtitle: "" }, metricsMeasureFor).deck;
  let first = true;
  const slides = made.slides.flatMap((slide): Slide[] => {
    if (slide.kind === "cover") return withCover ? [slide] : [];
    if (slide.kind !== "text" || !first) return [slide];
    first = false;
    return [{ ...slide, photo: PHOTO, band: "top" }];
  });
  return { id: "5d2f8a41-7c36-4e9b-a1d0-3b6c9e7f2a48", title: "Noční vlak", updatedAt: "2026-12-13T09:00:00.000Z", deck: { ...made, caption: "Noční vlak #vlak", slides } };
}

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
let saved: Deck[];

const store: CarouselStore = {
  preview: true,
  pending: false,
  error: false,
  refetch: () => undefined,
  carousels: [],
  unreadable: 0,
  create: async (title, deck) => ({ id: "0b9d6c1e-52a7-4c1f-9a3e-7d5f2b8c4e10", title, deck, updatedAt: "2026-12-13T10:00:00.000Z" }),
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
const dialog = () => document.querySelector<HTMLElement>('[data-testid="carousel-replace-dialog"]');
const newDialog = () => document.querySelector<HTMLElement>('[data-testid="new-carousel-dialog"]')!;
const button = (label: string, within: ParentNode = host) => [...within.querySelectorAll("button")].find((item) => item.textContent?.trim() === label || item.getAttribute("aria-label") === label)!;
const press = (node: HTMLElement) => act(async () => { node.click(); });
const tab = (name: string) => [...editor().querySelectorAll<HTMLElement>('[role="tab"]')].find((item) => item.textContent === name)!;
const thumbs = () => editor().querySelectorAll(`ol[aria-label="${e.slideList}"] > li`).length;
const notice = () => editor().querySelector<HTMLElement>('[data-testid="carousel-notice"]')!;
const status = (within: HTMLElement) => within.querySelector<HTMLElement>('[data-testid="new-carousel-split-status"]')!;
const bodies = (deck: Deck) => deck.slides.flatMap((slide) => (slide.kind === "text" ? [slide.body] : []));
const field = <T extends HTMLElement>(within: HTMLElement, label: string) => {
  const found = [...within.querySelectorAll("label")].find((item) => item.textContent === label);
  return found ? within.querySelector<T>(`#${CSS.escape(found.htmlFor)}`) : null;
};
const story = (within: HTMLElement) => field<HTMLTextAreaElement>(within, c.text)!;

async function type(element: HTMLInputElement | HTMLTextAreaElement, value: string) {
  await act(async () => {
    const prototype = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, "value")!.set!.call(element, value);
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

/** Picks a file in the dialog's file input, as the browser's file picker does, and waits for it to be read. */
async function pick(within: HTMLElement, file: File) {
  const input = within.querySelector<HTMLInputElement>('input[type="file"]')!;
  await act(async () => {
    Object.defineProperty(input, "files", { configurable: true, value: [file] });
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await wait(20);
}

async function openEditor(carousel: Carousel) {
  await act(async () => {
    root.render(
      <TooltipProvider>
        <ConfirmationProvider>
          <CarouselEditor carousel={carousel} store={store} renderer={renderer} onBack={() => undefined} onReload={() => undefined} />
        </ConfirmationProvider>
      </TooltipProvider>,
    );
  });
  await wait(20);
}

/** What the editor saved last, once its save delay has passed. */
async function lastSaved() {
  await wait(950);
  return saved[saved.length - 1];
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

// These tests wait out the editor's save delay; on a busy machine that passes the default five seconds.
describe("Load the text again", { timeout: 20_000 }, () => {
  it("opens from the top of the Text tab, on the cover and on a text slide, and beside Split the text again", async () => {
    await openEditor(carouselOf(STORY));
    expect(dialog()).toBeNull();
    // The cover is open on the Text tab.
    await press(button(r.open, editor()));
    expect(dialog()!.textContent).toContain(r.heading);
    expect(dialog()!.textContent).toContain(r.help);
    expect(document.activeElement).toBe(story(dialog()!));
    expect(story(dialog()!).value).toBe("");
    expect(button(t.count.auto, dialog()!).getAttribute("aria-pressed")).toBe("true");
    // The title fields hold the cover's own title and subtitle.
    expect(field<HTMLInputElement>(dialog()!, c.titleLabel)!.value).toBe("Noční vlak");
    expect(field<HTMLInputElement>(dialog()!, c.subtitleLabel)!.value).toBe("Příběh ze zasněžené stanice");
    expect(button(r.submit, dialog()!).disabled).toBe(true);
    await press(button(t.cancel, dialog()!));
    await wait(50);
    expect(dialog()).toBeNull();

    await press(button(e.next, editor()));
    const fromText = button(r.open, editor());
    fromText.focus();
    await press(fromText);
    expect(dialog()).not.toBeNull();
    await press(button(t.cancel, dialog()!));
    await wait(50);
    expect(document.activeElement).toBe(fromText);

    await press(tab(e.tabs.carousel));
    const fromCarousel = button(r.open, editor());
    expect(fromCarousel.parentElement!.contains(button(e.resplit, editor()))).toBe(true);
    await press(fromCarousel);
    expect(dialog()).not.toBeNull();
    await act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })); });
    await wait(950);
    expect(dialog()).toBeNull();
    expect(saved).toEqual([]);
  });

  it("previews the split as the text and the number of slides change", async () => {
    await openEditor(carouselOf(STORY));
    await press(button(r.open, editor()));
    const shown = dialog()!;
    expect(status(shown).textContent).toBe(c.previewEmpty);
    await type(story(shown), BAKERY_STORY);
    await wait(400);
    expect(status(shown).textContent).toBe(c.previewStatus(2, 36));
    const count = shown.querySelector<HTMLInputElement>(`input[aria-label="${t.count.label}"]`)!;
    expect(count.placeholder).toBe("2");
    // The buttons count on from the automatic two.
    await press(button(t.count.more, shown));
    await press(button(t.count.more, shown));
    expect(count.value).toBe("4");
    await wait(400);
    expect(status(shown).textContent).toBe(c.previewStatus(4, 36));
    await type(story(shown), EVEN_STORY);
    await wait(400);
    expect(status(shown).textContent).toBe(c.previewStatus(4, 36));
    await press(button(t.count.auto, shown));
    await type(story(shown), `${SENTENCE} ${SENTENCE}`);
    await wait(400);
    expect(status(shown).textContent).toBe(c.previewStatus(1, 36));
  });

  it("replaces the text slides, keeps the carousel's photos and caption, and Undo brings the old slides back", async () => {
    const carousel = carouselOf(STORY);
    const before = carousel.deck.slides.filter((slide) => slide.kind === "text");
    await openEditor(carousel);
    expect(thumbs()).toBe(5);
    await press(button(r.open, editor()));
    await type(story(dialog()!), BAKERY_STORY);
    await wait(400);
    await press(button(r.submit, dialog()!));
    await wait(50);
    expect(dialog()).toBeNull();
    expect(thumbs()).toBe(3);
    expect(notice().textContent).toContain(r.done(2));
    const replaced = await lastSaved();
    expect(bodies(replaced).join(" ").replace(/\s+/g, " ")).toBe(BAKERY_STORY.replace(/\s+/g, " "));
    expect(replaced.slides[0]).toEqual(carousel.deck.slides[0]);
    expect(replaced.slides[1]).toMatchObject({ id: before[0].id, photo: PHOTO, band: "top" });
    expect(replaced.caption).toBe(carousel.deck.caption);
    expect(replaced.source).toBe(BAKERY_STORY);
    // The open slide is the first text slide.
    expect(editor().querySelector(`[aria-current="true"]`)!.id).toBe(`carousel-thumb-${before[0].id}`);

    await press(button(e.undo, notice()));
    expect(thumbs()).toBe(5);
    expect(await lastSaved()).toEqual(carousel.deck);
  });

  it("does not repeat the cover lines when the same story is pasted again, and confirms with Ctrl + Enter", async () => {
    const carousel = carouselOf(STORY);
    await openEditor(carousel);
    await press(button(r.open, editor()));
    await type(story(dialog()!), STORY);
    await wait(400);
    expect(status(dialog()!).textContent).toBe(c.previewStatus(4, 36));
    await act(async () => { story(dialog()!).dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", ctrlKey: true, bubbles: true, cancelable: true })); });
    await wait(50);
    expect(dialog()).toBeNull();
    expect(notice().textContent).toContain(r.done(4));
    expect(bodies(await lastSaved())).toEqual(bodies(carousel.deck));
  });

  it("names the number the text could not meet and a text that had to be cut", async () => {
    await openEditor(carouselOf(STORY));
    await press(button(r.open, editor()));
    await type(story(dialog()!), `${SENTENCE} ${SENTENCE}`);
    await type(dialog()!.querySelector<HTMLInputElement>(`input[aria-label="${t.count.label}"]`)!, "6");
    await wait(400);
    await press(button(r.submit, dialog()!));
    expect(notice().textContent).toBe(`${r.done(2)} ${r.fewer(6)}${e.undo}`);

    const cut = Array.from({ length: 25 }, (_, index) => `Část ${index + 1}. ${SENTENCE}`).join("\n\n---\n\n");
    await press(button(r.open, editor()));
    await type(story(dialog()!), cut);
    await wait(400);
    await press(button(r.submit, dialog()!));
    expect(notice().textContent).toContain(r.done(19));
    expect(notice().textContent).toMatch(/The last [\d,]+ characters did not fit\./);
  });

  it("reads a text file into the story field and refuses one that is not text", async () => {
    await openEditor(carouselOf(STORY));
    await press(button(r.open, editor()));
    const shown = dialog()!;
    await pick(shown, new File([BAKERY_STORY], "pekarna.txt", { type: "text/plain" }));
    expect(story(shown).value).toBe(BAKERY_STORY);
    expect(document.activeElement).toBe(story(shown));
    await wait(400);
    expect(status(shown).textContent).toBe(c.previewStatus(2, 36));

    // A picture is not read; the field keeps its text and the dialog says why.
    await pick(shown, new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d])], "fotka.png", { type: "image/png" }));
    expect(story(shown).value).toBe(BAKERY_STORY);
    expect(shown.textContent).toContain(r.file.notText);
    // Text saved as UTF-16 holds NUL characters and is refused the same way.
    await pick(shown, new File([new Uint8Array([0x56, 0, 0x6c, 0, 0x61, 0, 0x6b, 0])], "vlak.txt", { type: "text/plain" }));
    expect(story(shown).value).toBe(BAKERY_STORY);
    await pick(shown, new File([""], "prazdny.txt", { type: "text/plain" }));
    expect(shown.textContent).toContain(r.file.empty);

    // A file longer than the field is cut to it, with a notice.
    await pick(shown, new File([`${SENTENCE} `.repeat(200)], "dlouhy.md", { type: "text/markdown" }));
    expect(story(shown).value).toHaveLength(MAX_SOURCE_CHARS);
    expect(shown.textContent).toContain(r.file.cut(MAX_SOURCE_CHARS));
    expect(shown.textContent).not.toContain(r.file.notText);
  });

  it("reads a file with Windows line ends whole, as a paste of the same text", async () => {
    await openEditor(carouselOf(STORY));
    await press(button(r.open, editor()));
    const shown = dialog()!;
    // 258 lines of 76 characters: 19,865 characters with one character per line end, under the field's limit.
    const lines = Array.from({ length: 258 }, () => "Vlak zastavil na malé stanici a pes štěkal na každého cestujícího u lavičky.");
    await pick(shown, new File([lines.join("\r\n")], "vlak.txt", { type: "text/plain" }));
    expect(story(shown).value).toBe(lines.join("\n"));
    expect(story(shown).value).toHaveLength(19_865);
    expect(shown.textContent).not.toContain(r.file.cut(MAX_SOURCE_CHARS));
    // A lone carriage return, as old Mac files end their lines, is a line end too.
    await pick(shown, new File(["Chata pod lesem\rRáno padal sníh."], "chata.txt", { type: "text/plain" }));
    expect(story(shown).value).toBe("Chata pod lesem\nRáno padal sníh.");
  });

  it("shows no title fields for a carousel without a cover and gives it none", async () => {
    const carousel = carouselOf(STORY, false);
    await openEditor(carousel);
    await press(button(r.open, editor()));
    expect(field(dialog()!, c.titleLabel)).toBeNull();
    expect(field(dialog()!, c.subtitleLabel)).toBeNull();
    await type(story(dialog()!), BAKERY_STORY);
    await wait(400);
    expect(status(dialog()!).textContent).toBe(r.previewStatus(2, 36));
    await press(button(r.submit, dialog()!));
    const replaced = await lastSaved();
    expect(replaced.slides.every((slide) => slide.kind === "text")).toBe(true);
    expect(replaced.slides).toHaveLength(2);
  });

  it("keeps Replace the text off for a paste with no slide text and changes nothing", async () => {
    await openEditor(carouselOf(STORY));
    await press(button(r.open, editor()));
    // A slide break and spacer characters (braille blank) hold no text for a slide.
    const spacer = String.fromCodePoint(0x2800);
    for (const text of ["---", `${spacer}\n${spacer}`]) {
      await type(story(dialog()!), text);
      await wait(400);
      expect(status(dialog()!).textContent).toBe(c.previewEmpty);
      expect(button(r.submit, dialog()!).disabled).toBe(true);
      await act(async () => { story(dialog()!).dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", ctrlKey: true, bubbles: true, cancelable: true })); });
      expect(dialog()).not.toBeNull();
    }
    expect(notice().textContent).toBe("");
    expect(saved).toEqual([]);
  });

  it("does not offer an Undo that would take back an earlier edit when the paste holds no slide text", async () => {
    const carousel = carouselOf(STORY, false);
    await openEditor(carousel);
    await press(tab(e.tabs.caption));
    await type(field<HTMLTextAreaElement>(editor(), e.caption)!, "Nový popisek o vlaku");
    await wait(1300);
    await press(tab(e.tabs.text));
    await press(button(r.open, editor()));
    // Confirmed at once, before the preview has caught up, and again once it has.
    await type(story(dialog()!), "---");
    await act(async () => { story(dialog()!).dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", ctrlKey: true, bubbles: true, cancelable: true })); });
    expect(dialog()).not.toBeNull();
    await wait(400);
    expect(button(r.submit, dialog()!).disabled).toBe(true);
    expect(notice().textContent).toBe("");
    await press(button(t.cancel, dialog()!));
    expect(await lastSaved()).toEqual({ ...carousel.deck, caption: "Nový popisek o vlaku" });
  });
});

describe("the file button of the new-carousel dialog", () => {
  it("fills the story field and the preview follows", async () => {
    await act(async () => {
      root.render(<NewCarouselDialog open onOpenChange={() => undefined} store={store} renderer={renderer} onCreated={() => undefined} />);
    });
    await pick(newDialog(), new File([BAKERY_STORY], "pekarna.txt", { type: "text/plain" }));
    expect(story(newDialog()).value).toBe(BAKERY_STORY);
    await wait(400);
    expect(status(newDialog()).textContent).toBe(c.previewStatus(2, 36));
    await pick(newDialog(), new File([new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0xe2, 0xe3, 0xcf, 0xd3])], "kniha.pdf", { type: "application/pdf" }));
    expect(story(newDialog()).value).toBe(BAKERY_STORY);
    expect(newDialog().textContent).toContain(r.file.notText);
  });
});
