// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CarouselEditor } from "@/components/text-carousels/carousel-editor";
import type { PreparedCover } from "@/components/text-carousels/picture-upload";
import type { CarouselStore } from "@/components/text-carousels/use-carousel-store";
import type { StudioRenderer } from "@/components/text-carousels/use-studio-renderer";
import { ConfirmationProvider } from "@/components/ui/confirmation-dialog";
import { TooltipProvider } from "@/components/ui/tooltip";
import { demoCarousel } from "@/lib/demo/text-carousel-demo";
import { textCarousels } from "@/lib/i18n/sections/text-carousels";
import { newClosingSlide } from "@/lib/text-carousels/closing";
import { metricsMeasureFor } from "@/lib/text-carousels/metrics";
import { MAX_SLIDES, UPLOAD_PATH, emptyTextSlide, type Carousel, type ClosingSlide, type Deck, type Photo, type Picture } from "@/lib/text-carousels/model";

/**
 * The closing slide in the real editor: the button above the strip adds it last or opens it, its fields show on
 * the Text tab, the toolbar keeps it last, and a new one copies the owner's last closing slide. Only the canvas is
 * stood in for. Content and picture paths are made up.
 */
vi.mock("@/components/text-carousels/carousel-canvas", () => ({ CarouselCanvas: () => null, useSlideLayout: () => null }));
const mocks = vi.hoisted(() => ({ prepare: vi.fn() }));
vi.mock("@/components/text-carousels/picture-upload", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/text-carousels/picture-upload")>()),
  preparePicture: (...args: unknown[]) => mocks.prepare(...args),
}));

const t = textCarousels.en;
const e = t.editor;
const OWNER = "0b9d6c1e-52a7-4c1f-9a3e-7d5f2b8c4e10";
const HERE = "5d2f8a41-7c36-4e9b-a1d0-3b6c9e7f2a48";
const OTHER = "7c4e2a90-1b3d-4f5e-8a6c-2d4f6b8a0c1e";
const BOOK: Picture = { path: `${OWNER}/${OTHER}/11111111-1111-4111-8111-111111111111.png`, width: 600, height: 900, alpha: true };
const AUDIOBOOK: Picture = { path: `${OWNER}/${OTHER}/22222222-2222-4222-8222-222222222222.jpg`, width: 900, height: 900 };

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
let uploads: Array<{ carouselId: string; type: string }>;

function storeWith(carousels: Carousel[]): CarouselStore {
  let next = 0;
  return {
    preview: true,
    pending: false,
    error: false,
    refetch: () => undefined,
    carousels,
    unreadable: 0,
    create: async () => { throw new Error("not used"); },
    save: async (_id, _title, deck) => {
      saved.push(deck);
      return `2026-12-13T09:00:${String(saved.length).padStart(2, "0")}.000Z`;
    },
    unsaved: () => null,
    reload: async () => undefined,
    remove: async () => undefined,
    upload: async (carouselId, blob) => {
      uploads.push({ carouselId, type: blob.type });
      next += 1;
      return { kind: "upload", path: `${OWNER}/${carouselId}/00000000-0000-4000-8000-${String(next).padStart(12, "0")}.${blob.type === "image/png" ? "png" : "jpg"}`, focus: { x: 0.5, y: 0.5 } } satisfies Photo;
    },
    download: async (path) => new Blob([path], { type: path.endsWith(".png") ? "image/png" : "image/jpeg" }),
    discardUploads: async () => undefined,
    search: async () => { throw new Error("not used"); },
  };
}

const here = (deck: Deck = demoCarousel().deck): Carousel => ({ id: HERE, title: "Noční vlak", updatedAt: "2026-12-13T09:00:00.000Z", deck });

const wait = (ms: number) => act(async () => { await new Promise((resolve) => setTimeout(resolve, ms)); });
const editor = () => host.querySelector<HTMLElement>('[data-testid="carousel-editor"]')!;
const button = (label: string) => [...editor().querySelectorAll("button")].find((item) => item.textContent?.trim() === label || item.getAttribute("aria-label") === label);
const press = (node: HTMLElement) => act(async () => { node.click(); });
const thumbs = () => [...editor().querySelectorAll(`ol[aria-label="${e.slideList}"] > li`)];
const notice = () => editor().querySelector<HTMLElement>('[data-testid="carousel-notice"]')!;
const tab = (name: string) => [...editor().querySelectorAll<HTMLElement>('[role="tab"]')].find((item) => item.textContent === name)!;

/** A cover the fields have prepared: a plain picture with no backdrop to take away. */
const preparedCover = (): PreparedCover => ({
  blob: new Blob(["picture"], { type: "image/jpeg" }),
  width: 1200,
  height: 1800,
  alpha: false,
  sample: { data: new Uint8ClampedArray(8 * 8 * 4).fill(200), width: 8, height: 8 },
  cut: null,
  backdropFailed: false,
});

/** A store whose uploads wait until the test lets them finish. */
function slowStore() {
  const store = storeWith([]);
  const upload = store.upload;
  const waiting: Array<() => void> = [];
  store.upload = (carouselId, blob) => new Promise((resolve, reject) => waiting.push(() => void upload(carouselId, blob).then(resolve, reject)));
  const finish = () => act(async () => { for (const done of waiting.splice(0)) done(); await new Promise((resolve) => setTimeout(resolve, 20)); });
  return { store, finish, waiting };
}

/** Picks a file for the book cover on the open closing slide. */
async function pickBookCover() {
  mocks.prepare.mockResolvedValue(preparedCover());
  vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(() => undefined);
  const box = editor().querySelector(`[aria-label="${t.closing.book}"]`)!;
  await press([...box.querySelectorAll("button")].find((item) => item.textContent?.trim() === t.closing.upload)!);
  const input = editor().querySelector<HTMLInputElement>('[data-testid="closing-cover-file"]')!;
  Object.defineProperty(input, "files", { value: [new File(["x"], "cover.jpg", { type: "image/jpeg" })], configurable: true });
  await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
  await wait(20);
}

async function openEditor(carousel: Carousel, store: CarouselStore) {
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
  uploads = [];
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// These tests wait out the editor's save delay; on a busy machine that passes the default five seconds.
describe("the closing slide in the editor", { timeout: 20_000 }, () => {
  it("adds a closing slide last, opens its fields and keeps it last", async () => {
    await openEditor(here(), storeWith([]));
    expect(thumbs()).toHaveLength(3);
    await press(button(t.closing.add)!);
    await wait(20);
    expect(thumbs()).toHaveLength(4);
    // The new slide is open on the Text tab, with the caret in its heading.
    expect(tab(e.tabs.text).getAttribute("aria-selected")).toBe("true");
    const heading = editor().querySelector<HTMLInputElement>('input[id$="-title"]')!;
    expect(heading.closest("div")!.textContent).toContain(t.closing.heading);
    expect(document.activeElement).toBe(heading);
    expect(editor().querySelector<HTMLInputElement>('input[id$="-caption"]')!.value).toBe("");
    expect(editor().querySelector<HTMLInputElement>('input[id$="-footer"]')!.value).toBe(t.closing.defaultCaption);
    // It cannot move or be copied, and the button above the strip now opens it.
    expect(button(e.moveLeft)!.disabled).toBe(true);
    expect(button(e.moveRight)!.disabled).toBe(true);
    expect(button(e.duplicate)!.disabled).toBe(true);
    expect(button(t.closing.open)).toBeDefined();
    expect(button(t.closing.add)).toBeUndefined();

    const deck = await lastSaved();
    expect(deck.slides.map((slide) => slide.kind)).toEqual(["cover", "text", "text", "closing"]);
    expect(deck.slides.at(-1)).toMatchObject({ kind: "closing", caption: "", footer: t.closing.defaultCaption, book: null, audiobook: null, logos: [] });
    expect(uploads).toEqual([]);

    // On the slide before it, moving right is off; a slide added from there goes in before it.
    await press(button(e.previous)!);
    expect(button(e.moveRight)!.disabled).toBe(true);
    expect(button(e.moveLeft)!.disabled).toBe(false);
    await press(button(e.addSlide)!);
    expect((await lastSaved()).slides.map((slide) => slide.kind)).toEqual(["cover", "text", "text", "text", "closing"]);
    // The shortcut that moves a slide does not move one past it either.
    await act(async () => {
      editor().dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", altKey: true, shiftKey: true, bubbles: true, cancelable: true }));
    });
    expect((await lastSaved()).slides.at(-1)?.kind).toBe("closing");
  });

  it("adds the closing slide as one step that Undo takes back and Redo brings again", async () => {
    await openEditor(here(), storeWith([]));
    await press(button(t.closing.add)!);
    await wait(20);
    expect(thumbs()).toHaveLength(4);
    await press(button(`${e.undo} (Cmd/Ctrl + Z)`)!);
    expect(thumbs()).toHaveLength(3);
    expect(button(t.closing.add)).toBeDefined();
    await press(button(`${e.redo} (Cmd/Ctrl + Shift + Z)`)!);
    expect(thumbs()).toHaveLength(4);
    expect((await lastSaved()).slides.at(-1)?.kind).toBe("closing");
  });

  it("drops a cover upload that ends after Undo took the closing slide away, so Redo still brings it back", async () => {
    const { store, finish, waiting } = slowStore();
    await openEditor(here(), store);
    await press(button(t.closing.add)!);
    await wait(20);
    await pickBookCover();
    expect(waiting).toHaveLength(1);
    await press(button(`${e.undo} (Cmd/Ctrl + Z)`)!);
    expect(thumbs()).toHaveLength(3);
    await finish();
    // The late cover changes nothing: no new step, and Redo of the add is still there.
    expect(thumbs()).toHaveLength(3);
    expect(button(`${e.undo} (Cmd/Ctrl + Z)`)!.disabled).toBe(true);
    expect(button(`${e.redo} (Cmd/Ctrl + Shift + Z)`)!.disabled).toBe(false);
    await press(button(`${e.redo} (Cmd/Ctrl + Shift + Z)`)!);
    expect(thumbs()).toHaveLength(4);
  });

  it("drops a cover upload that ends after the closing slide was deleted, so one Undo brings it back", async () => {
    const { store, finish } = slowStore();
    await openEditor(here(), store);
    await press(button(t.closing.add)!);
    await wait(20);
    await pickBookCover();
    await press(button(e.remove)!);
    expect(thumbs()).toHaveLength(3);
    await finish();
    expect(thumbs()).toHaveLength(3);
    await press(button(`${e.undo} (Cmd/Ctrl + Z)`)!);
    expect(thumbs()).toHaveLength(4);
    expect((await lastSaved()).slides.at(-1)).toMatchObject({ kind: "closing", book: null });
  });

  it("opens the closing slide the carousel has instead of adding a second one", async () => {
    const deck = demoCarousel().deck;
    const closing = newClosingSlide(t.closing.defaultCaption);
    await openEditor(here({ ...deck, slides: [...deck.slides, closing] }), storeWith([]));
    expect(thumbs()).toHaveLength(4);
    await press(button(t.closing.open)!);
    await wait(20);
    expect(thumbs()).toHaveLength(4);
    expect(editor().querySelector<HTMLInputElement>('input[id$="-footer"]')!.value).toBe(t.closing.defaultCaption);
    await wait(950);
    expect(saved).toEqual([]);
  });

  it("says so when the carousel already has 20 slides", async () => {
    const deck = demoCarousel().deck;
    const full = { ...deck, slides: [...deck.slides, ...Array.from({ length: MAX_SLIDES - deck.slides.length }, () => emptyTextSlide("Text."))] };
    await openEditor(here(full), storeWith([]));
    await press(button(t.closing.add)!);
    await wait(20);
    expect(thumbs()).toHaveLength(MAX_SLIDES);
    expect(notice().textContent).toContain(t.closing.full);
  });

  it("copies the last closing slide of another carousel, with its pictures uploaded here", async () => {
    const source: ClosingSlide = { ...newClosingSlide("Dostupná na všech platformách"), heading: "Noční vlak", book: BOOK, audiobook: AUDIOBOOK, logos: [{ name: "Obchod A" }] };
    const other: Carousel = { ...demoCarousel(), id: OTHER, updatedAt: "2026-12-12T09:00:00.000Z", deck: { ...demoCarousel().deck, slides: [...demoCarousel().deck.slides, source] } };
    await openEditor(here(), storeWith([other]));
    await press(button(t.closing.add)!);
    await wait(50);
    expect(notice().textContent).toContain(t.closing.copied);
    // Both covers went up again into this carousel's folder, the PNG as a PNG.
    expect(uploads).toEqual([{ carouselId: HERE, type: "image/png" }, { carouselId: HERE, type: "image/jpeg" }]);
    const copy = (await lastSaved()).slides.at(-1) as ClosingSlide;
    expect(copy).toMatchObject({ kind: "closing", heading: "Noční vlak", logos: [{ name: "Obchod A" }] });
    expect(copy.id).not.toBe(source.id);
    for (const picture of [copy.book, copy.audiobook]) {
      expect(picture?.path).toMatch(UPLOAD_PATH);
      expect(picture?.path.split("/")[1]).toBe(HERE);
    }
    expect(copy.book).toMatchObject({ width: 600, height: 900, alpha: true });
  });
});
