// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NewCarouselDialog, parseChoices } from "@/components/text-carousels/new-carousel-dialog";
import type { CarouselStore } from "@/components/text-carousels/use-carousel-store";
import type { StudioRenderer } from "@/components/text-carousels/use-studio-renderer";
import { textCarousels } from "@/lib/i18n/sections/text-carousels";
import { createDeck, resplitDeck } from "@/lib/text-carousels/deck";
import { newDeckLogo } from "@/lib/text-carousels/logo";
import { metricsMeasureFor } from "@/lib/text-carousels/metrics";
import { parseDeck, type Carousel, type Deck, type Photo } from "@/lib/text-carousels/model";

/**
 * The new-carousel dialog with a store that keeps carousels in memory and the measurer the unit tests use. The
 * stories are neutral synthetic Czech text.
 */
const t = textCarousels.en.create;
const SENTENCE = "Vlak zastavil na malé stanici, kde na peróně stál jen výpravčí s lucernou a pes, který štěkal na každého cestujícího.";
const STORY = [`${SENTENCE} Sníh padal na **střechy vagonů** a nikdo nevystoupil.`, "---", `Ráno se mlha zvedla. ${SENTENCE}`].join("\n\n");
/** About 14,000 characters: more than 19 slides hold at 36 px, so the split steps the size down. */
const LONG_STORY = Array.from({ length: 12 }, () => Array.from({ length: 10 }, () => SENTENCE).join(" ")).join("\n\n");
/** Twenty-five forced slides: more than a carousel holds at any size. */
const CUT_STORY = Array.from({ length: 25 }, (_, index) => `Část ${index + 1}. ${SENTENCE}`).join("\n\n---\n\n");
/** Four paragraphs of five sentences: four slides at 36 px on its own, two only at 34 px. */
const EVEN_STORY = Array.from({ length: 4 }, () => Array.from({ length: 5 }, () => SENTENCE).join(" ")).join("\n\n");
const CHOICES_KEY = "ods.text-carousels.new";

type Created = { title: string; deck: Deck };

function memoryStore(carousels: Carousel[] = []) {
  const created: Created[] = [];
  let release: (() => void) | null = null;
  const store: CarouselStore = {
    preview: true,
    pending: false,
    error: false,
    refetch: () => undefined,
    carousels,
    unreadable: 0,
    create: async (title, deck) => {
      if (hold.on) await new Promise<void>((resolve) => { release = resolve; });
      created.push({ title, deck });
      return { id: "0b9d6c1e-52a7-4c1f-9a3e-7d5f2b8c4e10", title, deck, updatedAt: "2026-12-13T10:00:00.000Z" };
    },
    save: async () => "2026-12-13T10:00:01.000Z",
    unsaved: () => null,
    reload: async () => undefined,
    remove: async () => undefined,
    upload: async () => { throw new Error("no uploads in this test"); },
    download: async () => { throw new Error("no downloads in this test"); },
    discardUploads: async () => undefined,
    search: async () => { throw new Error("search-preview"); },
  };
  /** With `on` set, creating waits until `finish` is called, as a slow network would. */
  const hold = { on: false, finish: () => release?.() };
  return { store, created, hold };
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
let closed: boolean[];
let notices: string[][];

const wait = (ms: number) => act(async () => { await new Promise((resolve) => setTimeout(resolve, ms)); });
const dialog = () => document.querySelector<HTMLElement>('[data-testid="new-carousel-dialog"]')!;
const status = () => dialog().querySelector<HTMLElement>('[data-testid="new-carousel-split-status"]')!;
const field = <T extends HTMLElement>(label: string) => {
  const found = [...dialog().querySelectorAll("label")].find((item) => item.textContent === label)!;
  return dialog().querySelector<T>(`#${CSS.escape(found.htmlFor)}`)!;
};
const button = (name: string) => [...dialog().querySelectorAll("button")].find((item) => item.textContent === name || item.getAttribute("aria-label") === name)!;

async function type(element: HTMLInputElement | HTMLTextAreaElement, value: string) {
  await act(async () => {
    const prototype = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, "value")!.set!.call(element, value);
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function open(store: CarouselStore, initialText?: string, studio: StudioRenderer = renderer) {
  await act(async () => {
    root.render(<NewCarouselDialog open onOpenChange={(next) => closed.push(next)} store={store} renderer={studio} initialText={initialText} onCreated={(_, list) => notices.push(list)} />);
  });
}

async function submit() {
  await act(async () => { button(t.submit).click(); });
  await wait(400);
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  document.documentElement.lang = "en";
  vi.stubGlobal("localStorage", new Storage());
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  closed = [];
  notices = [];
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe("New carousel dialog", () => {
  it("shows how the story splits before the carousel exists", async () => {
    const { store, created } = memoryStore();
    await open(store);
    expect(status().textContent).toBe(t.previewEmpty);
    expect(document.activeElement).toBe(field(t.text));

    await type(field<HTMLTextAreaElement>(t.text), STORY);
    await wait(400);
    expect(status().textContent).toBe(t.previewStatus(2, 36));
    const slides = [...dialog().querySelectorAll("ol > li")].map((item) => item.textContent);
    expect(slides).toHaveLength(2);
    // The marks of **bold** are left out of the preview and the forced break starts the second slide.
    expect(slides[0]).toContain("střechy vagonů a nikdo nevystoupil.");
    expect(slides[0]).not.toContain("*");
    expect(slides[1]).toContain("Ráno se mlha zvedla.");
    // Below lg the list opens with a button that says whether it is open.
    expect(button(t.showSlides).getAttribute("aria-expanded")).toBe("false");
    await act(async () => { button(t.showSlides).click(); });
    expect(button(t.hideSlides).getAttribute("aria-expanded")).toBe("true");
    expect(created).toHaveLength(0);
  });

  it("warns that long text is set smaller, before the split and in the editor after it", async () => {
    const { store, created } = memoryStore();
    const expected = createDeck({ text: LONG_STORY, title: "", subtitle: "" }, metricsMeasureFor);
    expect(expected.deck.bodySize).toBeLessThan(36);
    expect(expected.truncated).toBe(false);

    await open(store);
    await type(field<HTMLTextAreaElement>(t.text), LONG_STORY);
    await wait(900);
    expect(status().textContent).toBe(t.previewStatus(expected.deck.slides.length - 1, expected.deck.bodySize));
    expect(dialog().textContent).toContain(t.shrunk(expected.deck.bodySize, 36));
    expect(dialog().querySelector('[role="alert"]')).toBeNull();

    await submit();
    await wait(400);
    expect(created[0].deck.bodySize).toBe(expected.deck.bodySize);
    // The carousel keeps the size that was asked for, for the next split.
    expect(created[0].deck.askedSize).toBe(36);
    expect(notices).toEqual([[t.shrunk(expected.deck.bodySize, 36)]]);
    expect(closed).toEqual([false]);
  });

  it("alerts before the split when the end of the text does not fit", async () => {
    const { store } = memoryStore();
    await open(store);
    await type(field<HTMLTextAreaElement>(t.text), CUT_STORY);
    await wait(500);
    const rest = createDeck({ text: CUT_STORY, title: "", subtitle: "", photo: null, format: "4:5", size: 36 }, metricsMeasureFor).rest.join("\n\n");
    expect(rest.length).toBeGreaterThan(0);
    // Smaller text would not bring 25 forced slides under 19, so the text keeps the size asked for.
    expect(status().textContent).toBe(t.previewStatus(19, 36));
    expect(dialog().querySelector('[role="alert"]')!.textContent).toBe(t.previewTruncated(rest.length));
    expect(dialog().textContent).not.toContain(t.shrunk(22, 36));

    // The end that did not fit can be copied, to become a second carousel.
    const copied: string[] = [];
    vi.stubGlobal("navigator", { clipboard: { writeText: async (text: string) => { copied.push(text); } } });
    await act(async () => { button(t.copyRest).click(); });
    expect(copied).toEqual([rest]);
    expect(dialog().textContent).toContain(t.restCopied);

    await submit();
    expect(notices).toEqual([[t.truncated(rest.length)]]);
  });

  it("takes the subtitle from the line under the title until a subtitle is typed", async () => {
    const { store, created } = memoryStore();
    await open(store);
    await type(field<HTMLTextAreaElement>(t.text), `Jezero v zimě\nTři dny na ledu\n\n${SENTENCE} ${SENTENCE}`);
    await wait(400);
    expect(dialog().textContent).toContain(t.detectedTitle("Jezero v zimě"));
    expect(dialog().textContent).toContain(t.detectedSubtitle("Tři dny na ledu"));

    await type(field<HTMLInputElement>(t.subtitleLabel), "Vlastní");
    await wait(400);
    expect(dialog().textContent).not.toContain(t.detectedSubtitle("Tři dny na ledu"));
    await type(field<HTMLInputElement>(t.subtitleLabel), "");
    await wait(400);

    await submit();
    expect(created[0].deck.slides[0]).toMatchObject({ kind: "cover", title: "Jezero v zimě", subtitle: "Tři dny na ledu" });
    expect(created[0].deck.slides).toHaveLength(2);
  });

  it("offers the line-break choice only for a story with single line breaks, and splits by it", async () => {
    const { store, created } = memoryStore();
    await open(store);
    const lineBreaks = () => dialog().querySelector<HTMLElement>('[data-testid="new-carousel-line-breaks"]');
    await type(field<HTMLTextAreaElement>(t.text), `${SENTENCE}\n\n${SENTENCE}`);
    await wait(400);
    expect(lineBreaks()).toBeNull();

    // Three typed lines: each is a paragraph unless the owner asks for them to be joined.
    await type(field<HTMLTextAreaElement>(t.text), "První řádek básně\nDruhý řádek básně\nTřetí řádek básně");
    await wait(400);
    expect(lineBreaks()!.textContent).toContain(t.linesKept(3));
    expect(button(t.lineBreakChoices.auto).getAttribute("aria-pressed")).toBe("true");

    await act(async () => { button(t.lineBreakChoices.join).click(); });
    await wait(400);
    expect(lineBreaks()!.textContent).toContain(t.linesJoined(1));

    await submit();
    expect(created[0].deck.slides[1]).toMatchObject({ kind: "text", body: "První řádek básně Druhý řádek básně Třetí řádek básně" });
  });

  it("takes the title from the story's first line until a title is typed", async () => {
    const { store, created } = memoryStore();
    await open(store);
    await type(field<HTMLTextAreaElement>(t.text), `Jezero v zimě\n\n${SENTENCE} ${SENTENCE}`);
    await wait(400);
    expect(dialog().textContent).toContain(t.detectedTitle("Jezero v zimě"));
    expect(dialog().querySelectorAll("ol > li")).toHaveLength(1);

    await type(field<HTMLInputElement>(t.titleLabel), "Rybník");
    expect(dialog().textContent).not.toContain(t.detectedTitle("Jezero v zimě"));
    await type(field<HTMLInputElement>(t.titleLabel), "");
    await wait(400);
    expect(dialog().textContent).toContain(t.detectedTitle("Jezero v zimě"));

    await submit();
    expect(created[0].title).toBe("Jezero v zimě");
    expect(created[0].deck.slides[0]).toMatchObject({ kind: "cover", title: "Jezero v zimě" });
  });

  it("splits at the chosen size and remembers the format and size for the next carousel", async () => {
    const { store, created } = memoryStore();
    await open(store);
    await act(async () => { button(t.sizeSmaller).click(); });
    await act(async () => { button(t.sizeSmaller).click(); });
    await act(async () => { button(textCarousels.en.formats["1:1"]).click(); });
    expect(dialog().textContent).toContain(t.sizeValue(32));
    expect(JSON.parse(localStorage.getItem(CHOICES_KEY)!)).toEqual({ format: "1:1", size: 32, styleFrom: "", logo: true });

    await type(field<HTMLTextAreaElement>(t.text), STORY);
    await submit();
    expect(created[0].deck).toMatchObject({ format: "1:1", bodySize: 32 });
    // The text has the size asked for, so the carousel holds no other.
    expect("askedSize" in created[0].deck).toBe(false);

    // A dialog opened in a later visit starts from the stored choices.
    act(() => root.unmount());
    root = createRoot(host);
    await open(store);
    expect(dialog().textContent).toContain(t.sizeValue(32));
    expect(button(textCarousels.en.formats["1:1"]).getAttribute("aria-pressed")).toBe("true");
  });

  it("falls back to the default look when the remembered carousel is gone", async () => {
    const other: Carousel = { id: "3c0e7a55-9d1b-4b62-8f0a-6e2d4c8b1a97", title: "Noční vlak", updatedAt: "2026-12-13T09:00:00.000Z", deck: createDeck({ text: STORY, title: "Noční vlak", subtitle: "", size: 30, format: "3:4" }, metricsMeasureFor).deck };
    localStorage.setItem(CHOICES_KEY, JSON.stringify({ format: "1:1", size: 40, styleFrom: "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d" }));
    const { store, created } = memoryStore([other]);
    await open(store);
    // The format and size are offered, so no look is taken from another carousel.
    expect(button(textCarousels.en.formats["1:1"]).getAttribute("aria-pressed")).toBe("true");
    expect(dialog().textContent).toContain(t.sizeValue(40));
    await type(field<HTMLTextAreaElement>(t.text), STORY);
    await submit();
    expect(created[0].deck).toMatchObject({ format: "1:1", bodySize: 40 });
  });

  it("takes the look of a remembered carousel and hides the format and size", async () => {
    const other: Carousel = { id: "3c0e7a55-9d1b-4b62-8f0a-6e2d4c8b1a97", title: "Noční vlak", updatedAt: "2026-12-13T09:00:00.000Z", deck: createDeck({ text: STORY, title: "Noční vlak", subtitle: "", size: 30, format: "3:4" }, metricsMeasureFor).deck };
    localStorage.setItem(CHOICES_KEY, JSON.stringify({ format: "1:1", size: 40, styleFrom: other.id }));
    const { store, created } = memoryStore([other]);
    await open(store);
    expect(button(textCarousels.en.formats["1:1"])).toBeUndefined();
    expect(button(t.sizeSmaller)).toBeUndefined();
    await type(field<HTMLTextAreaElement>(t.text), STORY);
    await wait(400);
    expect(status().textContent).toBe(t.previewStatus(2, 30));
    await submit();
    expect(created[0].deck).toMatchObject({ format: "3:4", bodySize: 30 });
  });

  it("says so when the font of a remembered look does not load", async () => {
    const other: Carousel = { id: "3c0e7a55-9d1b-4b62-8f0a-6e2d4c8b1a97", title: "Noční vlak", updatedAt: "2026-12-13T09:00:00.000Z", deck: createDeck({ text: STORY, title: "Noční vlak", subtitle: "" }, metricsMeasureFor).deck };
    localStorage.setItem(CHOICES_KEY, JSON.stringify({ format: "4:5", size: 36, styleFrom: other.id }));
    const { store, created } = memoryStore([other]);
    await open(store, STORY, { ...renderer, fontsReady: () => false, ensureFonts: () => Promise.reject(new Error("offline")) });
    await wait(400);
    expect(status().textContent).toBe(t.previewFontsFailed);
    expect(dialog().querySelectorAll("ol > li")).toHaveLength(0);
    await submit();
    expect(dialog().querySelector('[role="alert"]')!.textContent).toBe(t.failed);
    expect(created).toHaveLength(0);
  });

  it("submits on Cmd/Ctrl + Enter and stays open while the carousel is being created", async () => {
    const { store, created, hold } = memoryStore();
    hold.on = true;
    await open(store);
    await type(field<HTMLInputElement>(t.titleLabel), "Jezero");
    await type(field<HTMLTextAreaElement>(t.text), STORY);
    await act(async () => { field(t.text).dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", ctrlKey: true, bubbles: true, cancelable: true })); });
    await wait(400);
    expect(button(t.working).disabled).toBe(true);
    expect(button(textCarousels.en.cancel).disabled).toBe(true);
    // Esc and a second Cmd/Ctrl + Enter change nothing while the first is still running.
    await act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })); });
    await act(async () => { field(t.text).dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", metaKey: true, bubbles: true, cancelable: true })); });
    await wait(300);
    expect(closed).toEqual([]);
    expect(created).toHaveLength(0);

    await act(async () => { hold.finish(); });
    await wait(50);
    expect(created.map((item) => item.title)).toEqual(["Jezero"]);
    expect(closed).toEqual([false]);
    expect(notices).toEqual([[]]);
  });

  it("starts with a story pasted before it opened", async () => {
    const { store } = memoryStore();
    await open(store, STORY);
    expect(field<HTMLTextAreaElement>(t.text).value).toBe(STORY);
    await wait(400);
    expect(status().textContent).toBe(t.previewStatus(2, 36));
  });

  it("asks for a story before splitting", async () => {
    const { store, created } = memoryStore();
    await open(store);
    await submit();
    expect(dialog().querySelector('[role="alert"]')!.textContent).toBe(t.needText);
    expect(created).toHaveLength(0);
    // With nothing being created, Esc closes the dialog as usual.
    await act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })); });
    expect(closed).toEqual([false]);
  });
});

describe("New carousel dialog: number of slides", () => {
  const c = textCarousels.en.count;
  const count = () => dialog().querySelector<HTMLInputElement>(`input[aria-label="${c.label}"]`)!;
  const listed = () => dialog().querySelectorAll("ol > li").length;
  const textSlides = (deck: Deck) => deck.slides.filter((slide) => slide.kind === "text").length;
  const press = (name: string) => act(async () => { button(name).click(); });

  it("opens on automatic and shows the number the split gives", async () => {
    const { store } = memoryStore();
    await open(store);
    expect(button(c.auto).getAttribute("aria-pressed")).toBe("true");
    expect(count().value).toBe("");
    expect(count().placeholder).toBe("");
    expect(dialog().textContent).toContain(c.helpAuto);
    // The control sits above the story field.
    expect(count().compareDocumentPosition(field(t.text)) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    await type(field<HTMLTextAreaElement>(t.text), EVEN_STORY);
    await wait(400);
    expect(status().textContent).toBe(t.previewStatus(4, 36));
    expect(count().value).toBe("");
    expect(count().placeholder).toBe("4");
    expect(button(c.auto).getAttribute("aria-pressed")).toBe("true");
  });

  it("counts on from the automatic number with the buttons, and the preview follows", async () => {
    const { store, created } = memoryStore();
    await open(store);
    await type(field<HTMLTextAreaElement>(t.text), EVEN_STORY);
    await wait(400);

    await press(c.more);
    expect(count().value).toBe("5");
    expect(button(c.auto).getAttribute("aria-pressed")).toBe("false");
    expect(dialog().textContent).toContain(c.helpChosen);
    expect(dialog().textContent).not.toContain(c.helpAuto);
    await wait(400);
    expect(status().textContent).toBe(t.previewStatus(5, 36));
    expect(listed()).toBe(5);

    await press(c.fewer);
    await press(c.fewer);
    expect(count().value).toBe("3");
    await wait(400);
    expect(status().textContent).toBe(t.previewStatus(3, 36));
    expect(listed()).toBe(3);

    // The carousel is made with the same number: three text slides after the cover.
    await submit();
    expect(textSlides(created[0].deck)).toBe(3);
    expect(created[0].deck.slides[0].kind).toBe("cover");
    expect(created[0].deck.bodySize).toBe(36);
    expect(notices).toEqual([[]]);
  });

  it("takes a typed number, sets the text smaller for it and goes back to automatic", async () => {
    const { store, created } = memoryStore();
    await open(store);
    await type(field<HTMLTextAreaElement>(t.text), EVEN_STORY);
    await wait(400);

    await type(count(), "2");
    expect(count().value).toBe("2");
    expect(button(c.auto).getAttribute("aria-pressed")).toBe("false");
    await wait(400);
    expect(status().textContent).toBe(t.previewStatus(2, 34));
    expect(listed()).toBe(2);
    // Two slides hold the story only at 34 px: the notice about smaller text covers a chosen number too.
    expect(dialog().textContent).toContain(t.shrunk(34, 36));
    expect(dialog().querySelector('[role="alert"]')).toBeNull();

    await press(c.auto);
    expect(count().value).toBe("");
    expect(button(c.auto).getAttribute("aria-pressed")).toBe("true");
    await wait(400);
    expect(status().textContent).toBe(t.previewStatus(4, 36));
    expect(count().placeholder).toBe("4");
    expect(dialog().textContent).not.toContain(t.shrunk(34, 36));

    await type(count(), "2");
    await submit();
    expect(textSlides(created[0].deck)).toBe(2);
    expect(created[0].deck.bodySize).toBe(34);
    expect(notices).toEqual([[t.shrunk(34, 36)]]);
    // The carousel keeps the 36 px that were asked for. Stored and read again, a split on its own goes back to them.
    expect(created[0].deck.askedSize).toBe(36);
    const stored = parseDeck(JSON.parse(JSON.stringify(created[0].deck))) as Deck;
    const again = resplitDeck(stored, metricsMeasureFor).deck;
    expect(textSlides(again)).toBe(4);
    expect(again.bodySize).toBe(36);
    expect("askedSize" in again).toBe(false);
  });

  it("keeps the number between 1 and 19 and takes an emptied field for automatic", async () => {
    const { store } = memoryStore();
    await open(store);
    // Before a story is in, the buttons start from one slide.
    await press(c.more);
    expect(count().value).toBe("1");
    expect(button(c.fewer).disabled).toBe(true);
    await type(count(), "40");
    expect(count().value).toBe("19");
    expect(button(c.more).disabled).toBe(true);
    await type(count(), "0");
    expect(count().value).toBe("1");
    await type(count(), "7 slidů");
    expect(count().value).toBe("7");
    await type(count(), "");
    expect(count().value).toBe("");
    expect(button(c.auto).getAttribute("aria-pressed")).toBe("true");
  });

  it("waits for the automatic number before the buttons count on from it", async () => {
    const { store } = memoryStore();
    await open(store);
    await type(field<HTMLTextAreaElement>(t.text), EVEN_STORY);
    // The split is not in yet. The buttons wait for it, so they do not start from one slide.
    expect(count().placeholder).toBe("");
    expect(button(c.more).disabled).toBe(true);
    expect(button(c.fewer).disabled).toBe(true);
    await wait(400);
    expect(count().placeholder).toBe("4");
    expect(button(c.fewer).disabled).toBe(false);
    await press(c.more);
    expect(count().value).toBe("5");
  });

  it("counts on from the automatic number right after going back to automatic", async () => {
    const { store } = memoryStore();
    await open(store);
    await type(field<HTMLTextAreaElement>(t.text), EVEN_STORY);
    await wait(400);
    await type(count(), "8");
    await wait(400);
    expect(status().textContent).toBe(t.previewStatus(8, 36));
    // Automatic and a button at once: the preview still shows eight slides, and the field knows the story gives four.
    await press(c.auto);
    expect(count().placeholder).toBe("4");
    await press(c.more);
    expect(count().value).toBe("5");
  });

  it("does not count on from the automatic number of another story", async () => {
    const { store } = memoryStore();
    await open(store);
    await type(field<HTMLTextAreaElement>(t.text), EVEN_STORY);
    await wait(400);
    expect(count().placeholder).toBe("4");
    await type(count(), "8");
    await type(field<HTMLTextAreaElement>(t.text), `${SENTENCE} ${SENTENCE}`);
    await wait(400);
    expect(status().textContent).toBe(t.previewStatus(2, 36));
    await press(c.auto);
    // The four belonged to the story before, so the buttons wait for the new story's number.
    expect(count().placeholder).toBe("");
    expect(button(c.more).disabled).toBe(true);
    await wait(400);
    expect(count().placeholder).toBe("1");
    await press(c.more);
    expect(count().value).toBe("2");
  });

  it("leaves the buttons on when no automatic number can come", async () => {
    const { store } = memoryStore();
    // The slide font did not load: nothing is split, so the buttons start from one slide as with no story.
    await open(store, EVEN_STORY, { ...renderer, status: "failed", measureFor: null });
    await wait(400);
    expect(status().textContent).toBe(t.previewFontsFailed);
    expect(button(c.more).disabled).toBe(false);
    await press(c.more);
    expect(count().value).toBe("1");
  });

  it("says so when the text needs more slides than the number", async () => {
    const { store, created } = memoryStore();
    await open(store);
    await type(field<HTMLTextAreaElement>(t.text), EVEN_STORY);
    await type(count(), "1");
    await wait(400);
    // One slide holds 2,000 characters at most, so the story takes two.
    expect(status().textContent).toBe(t.previewStatus(2, 34));
    expect(dialog().textContent).toContain(t.countMore(1, 2));
    expect(dialog().querySelector('[role="alert"]')).toBeNull();

    await submit();
    expect(textSlides(created[0].deck)).toBe(2);
    expect(notices).toEqual([[t.shrunk(34, 36), t.countMore(1, 2)]]);
  });

  it("gives no wrong reason when forced breaks keep the text from the number", async () => {
    const { store } = memoryStore();
    await open(store);
    // Three parts divided by lines of three dashes make three slides at any text size.
    await type(field<HTMLTextAreaElement>(t.text), ["Ráno jsme vyšli z chaty. Mlha se držela v údolí.", "V poledne jsme došli k jezeru. Voda byla studená.", "Večer jsme rozdělali oheň. Nikdo nespěchal domů."].join("\n\n---\n\n"));
    await type(count(), "2");
    await wait(400);
    expect(status().textContent).toBe(t.previewStatus(3, 36));
    expect(dialog().textContent).toContain("The text does not fit 2 slides. It needs at least 3.");
    // The text is at the size asked for, so nothing is said about the smallest size.
    expect(dialog().textContent).not.toContain("smallest");
  });

  it("says so when the text has too few sentences for the number", async () => {
    const { store, created } = memoryStore();
    await open(store);
    await type(field<HTMLTextAreaElement>(t.text), `${SENTENCE} ${SENTENCE}`);
    await type(count(), "6");
    await wait(400);
    expect(status().textContent).toBe(t.previewStatus(2, 36));
    expect(dialog().textContent).toContain(t.countFewer(6, 2));
    expect(dialog().textContent).not.toContain(t.countMore(6, 2));

    await submit();
    expect(textSlides(created[0].deck)).toBe(2);
    expect(notices).toEqual([[t.countFewer(6, 2)]]);
  });

  it("leaves the story cut as before when it needs more slides than a carousel holds", async () => {
    const { store } = memoryStore();
    await open(store);
    await type(field<HTMLTextAreaElement>(t.text), CUT_STORY);
    await type(count(), "5");
    await wait(500);
    const rest = createDeck({ text: CUT_STORY, title: "", subtitle: "", photo: null, format: "4:5", size: 36 }, metricsMeasureFor).rest.join("\n\n");
    expect(status().textContent).toBe(t.previewStatus(19, 36));
    expect(dialog().querySelector('[role="alert"]')!.textContent).toBe(t.previewTruncated(rest.length));
    // The alert about the cut says it all: no second line about the number.
    expect(dialog().textContent).not.toContain(t.countMore(5, 19));

    await submit();
    expect(notices).toEqual([[t.truncated(rest.length)]]);
  });

  it("starts every opening on automatic", async () => {
    const { store } = memoryStore();
    await open(store);
    await type(field<HTMLTextAreaElement>(t.text), EVEN_STORY);
    await type(count(), "6");
    await wait(400);
    expect(status().textContent).toBe(t.previewStatus(6, 36));

    await act(async () => {
      root.render(<NewCarouselDialog open={false} onOpenChange={(next) => closed.push(next)} store={store} renderer={renderer} onCreated={(_, list) => notices.push(list)} />);
    });
    expect(dialog()).toBeNull();
    await open(store);
    // The story is still there; the number is not.
    expect(field<HTMLTextAreaElement>(t.text).value).toBe(EVEN_STORY);
    expect(count().value).toBe("");
    expect(button(c.auto).getAttribute("aria-pressed")).toBe("true");
    await wait(400);
    expect(status().textContent).toBe(t.previewStatus(4, 36));
  });
});

describe("New carousel dialog: the logo", () => {
  const l = textCarousels.en.logo;
  const OWNER = "7e1c2d3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f";
  const SOURCE = "3c0e7a55-9d1b-4b62-8f0a-6e2d4c8b1a97";
  const CREATED = "0b9d6c1e-52a7-4c1f-9a3e-7d5f2b8c4e10";
  const PICTURE = { path: `${OWNER}/${SOURCE}/1060a000-0000-4000-8000-000000000001.png`, width: 520, height: 150, alpha: true as const };
  const plain = () => createDeck({ text: STORY, title: "Noční vlak", subtitle: "" }, metricsMeasureFor).deck;
  const source = (logo = true): Carousel => ({ id: SOURCE, title: "Noční vlak", updatedAt: "2026-12-13T09:00:00.000Z", deck: logo ? { ...plain(), logo: { ...newDeckLogo(PICTURE, true), ink: "black" } } : plain() });

  /** A store in memory that also copies files; `saveFails` and `downloadFails` stand in for a network error. */
  function logoStore(carousels: Carousel[], options: { saveFails?: boolean; downloadFails?: boolean } = {}) {
    const memory = memoryStore(carousels);
    const calls = { downloads: [] as string[], uploads: [] as string[], saves: [] as Array<{ id: string; deck: Deck; base: string }>, discarded: [] as string[][] };
    const store: CarouselStore = {
      ...memory.store,
      download: async (path) => {
        calls.downloads.push(path);
        if (options.downloadFails) throw new Error("download-failed");
        return new Blob(["mark"], { type: "image/png" });
      },
      upload: async (carouselId): Promise<Photo> => {
        const path = `${OWNER}/${carouselId}/1060a000-0000-4000-8000-00000000000${calls.uploads.length + 2}.png`;
        calls.uploads.push(path);
        return { kind: "upload", path, focus: { x: 0.5, y: 0.5 } };
      },
      save: async (id, _title, deck, base) => {
        calls.saves.push({ id, deck, base });
        if (options.saveFails) throw new Error("save-failed");
        return "2026-12-13T10:00:01.000Z";
      },
      discardUploads: async (paths) => { calls.discarded.push(paths); },
    };
    return { store, calls, created: memory.created };
  }

  let opened: Carousel[];
  async function openWith(store: CarouselStore) {
    opened = [];
    await act(async () => {
      root.render(<NewCarouselDialog open onOpenChange={(next) => closed.push(next)} store={store} renderer={renderer} onCreated={(carousel, list) => { opened.push(carousel); notices.push(list); }} />);
    });
  }

  it("offers the switch only when another carousel has a logo", async () => {
    await openWith(logoStore([source(false)]).store);
    expect(dialog().textContent).not.toContain(l.newDialog);

    act(() => root.unmount());
    root = createRoot(host);
    await openWith(logoStore([source()]).store);
    expect(field(l.newDialog).getAttribute("aria-checked")).toBe("true");
    expect(dialog().textContent).toContain(l.newDialogHelp);
  });

  it("copies the logo into the new carousel and saves it once", async () => {
    const { store, calls } = logoStore([source()]);
    await openWith(store);
    await type(field<HTMLTextAreaElement>(t.text), STORY);
    await submit();

    expect(calls.downloads).toEqual([PICTURE.path]);
    expect(calls.uploads).toHaveLength(1);
    expect(calls.uploads[0]).toContain(`/${CREATED}/`);
    expect(calls.saves).toHaveLength(1);
    expect(calls.saves[0]).toMatchObject({ id: CREATED, base: "2026-12-13T10:00:00.000Z" });
    expect(calls.saves[0].deck.logo).toMatchObject({ ink: "black", picture: { path: calls.uploads[0], width: 520, height: 150, alpha: true } });
    expect(opened[0]).toMatchObject({ id: CREATED, updatedAt: "2026-12-13T10:00:01.000Z", deck: { logo: { picture: { path: calls.uploads[0] } } } });
    expect(notices).toEqual([[]]);
  });

  it("says it copies the logo while the copy runs", async () => {
    const { store } = logoStore([source()]);
    let finish = () => undefined as void;
    const slow: CarouselStore = { ...store, download: (path) => new Promise((resolve) => { finish = () => resolve(new Blob([path], { type: "image/png" })); }) };
    await openWith(slow);
    await type(field<HTMLTextAreaElement>(t.text), STORY);
    await act(async () => { button(t.submit).click(); });
    await wait(300);
    expect(dialog().querySelector('button[type="submit"]')!.textContent).toBe(l.copying);
    expect(opened).toEqual([]);
    await act(async () => { finish(); });
    await wait(50);
    expect(opened).toHaveLength(1);
  });

  it("makes no copy with the switch off, and remembers that", async () => {
    const { store, calls } = logoStore([source()]);
    await openWith(store);
    await act(async () => { field(l.newDialog).click(); });
    expect(JSON.parse(localStorage.getItem(CHOICES_KEY)!).logo).toBe(false);
    await type(field<HTMLTextAreaElement>(t.text), STORY);
    await submit();

    expect(calls.downloads).toEqual([]);
    expect(calls.saves).toEqual([]);
    expect(opened[0].deck.logo).toBeUndefined();
  });

  it("opens the carousel without the logo and says so when the copy fails", async () => {
    const { store, calls } = logoStore([source()], { downloadFails: true });
    await openWith(store);
    await type(field<HTMLTextAreaElement>(t.text), STORY);
    await submit();

    expect(calls.saves).toEqual([]);
    expect(opened).toHaveLength(1);
    expect(opened[0].deck.logo).toBeUndefined();
    expect(notices).toEqual([[l.copyFailed]]);
    expect(dialog()?.querySelector('[role="alert"]') ?? null).toBeNull();
  });

  it("keeps the copied logo when only the save fails, so the editor saves it again", async () => {
    const { store, calls } = logoStore([source()], { saveFails: true });
    await openWith(store);
    await type(field<HTMLTextAreaElement>(t.text), STORY);
    await submit();

    expect(calls.saves).toHaveLength(1);
    // The store keeps the deck with the logo as a draft, so the file must stay.
    expect(calls.discarded).toEqual([]);
    expect(opened[0]).toMatchObject({ updatedAt: "2026-12-13T10:00:00.000Z", deck: { logo: { picture: { path: calls.uploads[0] } } } });
    expect(notices).toEqual([[]]);
  });
});

describe("parseChoices", () => {
  it("reads what was stored", () => {
    expect(parseChoices(JSON.stringify({ format: "3:4", size: 28, styleFrom: "3c0e7a55-9d1b-4b62-8f0a-6e2d4c8b1a97", logo: false }))).toEqual({ format: "3:4", size: 28, styleFrom: "3c0e7a55-9d1b-4b62-8f0a-6e2d4c8b1a97", logo: false });
  });

  it("falls back to 4:5 at 36 px for anything unreadable", () => {
    const defaults = { format: "4:5", size: 36, styleFrom: "", logo: true };
    expect(parseChoices(null)).toEqual(defaults);
    expect(parseChoices("not json")).toEqual(defaults);
    expect(parseChoices('"4:5"')).toEqual(defaults);
    expect(parseChoices(JSON.stringify({ format: "16:9", size: "big", styleFrom: 7, logo: "no" }))).toEqual(defaults);
  });

  it("copies the logo when the stored choices are older than it", () => {
    expect(parseChoices(JSON.stringify({ format: "1:1", size: 32, styleFrom: "" })).logo).toBe(true);
  });

  it("keeps the size inside 22 to 44 px on an even step", () => {
    expect(parseChoices(JSON.stringify({ size: 12 })).size).toBe(22);
    expect(parseChoices(JSON.stringify({ size: 90 })).size).toBe(44);
    expect(parseChoices(JSON.stringify({ size: 31 })).size).toBe(32);
  });
});
