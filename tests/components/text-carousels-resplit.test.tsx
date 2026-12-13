// @vitest-environment happy-dom
import fs from "node:fs";
import path from "node:path";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CarouselEditor } from "@/components/text-carousels/carousel-editor";
import type { CarouselStore } from "@/components/text-carousels/use-carousel-store";
import type { StudioRenderer } from "@/components/text-carousels/use-studio-renderer";
import { ConfirmationProvider } from "@/components/ui/confirmation-dialog";
import { TooltipProvider } from "@/components/ui/tooltip";
import { textCarousels } from "@/lib/i18n/sections/text-carousels";
import { newClosingSlide } from "@/lib/text-carousels/closing";
import { createDeck } from "@/lib/text-carousels/deck";
import { metricsMeasureFor } from "@/lib/text-carousels/metrics";
import { parseDeck, type Carousel, type Deck } from "@/lib/text-carousels/model";

/**
 * "Split the text again" in the editor: its dialog with the number of slides, opened from the Carousel tab and
 * from the slide strip. The editor is the real one on a store that keeps saves in memory; only the canvas is
 * stood in for. The stories are neutral synthetic Czech text.
 */
vi.mock("@/components/text-carousels/carousel-canvas", () => ({ CarouselCanvas: () => null, useSlideLayout: () => null }));

const t = textCarousels.en;
const e = t.editor;
const c = t.count;
const SENTENCE = "Vlak zastavil na malé stanici, kde na peróně stál jen výpravčí s lucernou a pes, který štěkal na každého cestujícího.";
/** Four paragraphs of five sentences: four slides at 36 px on its own, two only at 34 px. */
const EVEN_STORY = Array.from({ length: 4 }, () => Array.from({ length: 5 }, () => SENTENCE).join(" ")).join("\n\n");
const HIKE_STORY = fs.readFileSync(path.join(__dirname, "../fixtures/text-carousels/hike-story.txt"), "utf8").trim();

const carouselOf = (text: string): Carousel => ({
  id: "5d2f8a41-7c36-4e9b-a1d0-3b6c9e7f2a48",
  title: "Noční vlak",
  updatedAt: "2026-12-13T09:00:00.000Z",
  deck: createDeck({ text, title: "Noční vlak", subtitle: "" }, metricsMeasureFor).deck,
});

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
const dialog = () => document.querySelector<HTMLElement>('[data-testid="carousel-resplit-dialog"]');
const button = (label: string, within: ParentNode = host) => [...within.querySelectorAll("button")].find((item) => item.textContent?.trim() === label || item.getAttribute("aria-label") === label)!;
const press = (node: HTMLElement) => act(async () => { node.click(); });
const thumbs = () => editor().querySelectorAll(`ol[aria-label="${e.slideList}"] > li`).length;
const notice = () => editor().querySelector<HTMLElement>('[data-testid="carousel-notice"]')!;
const count = () => dialog()!.querySelector<HTMLInputElement>(`input[aria-label="${c.label}"]`)!;
const bodies = (deck: Deck) => deck.slides.flatMap((slide) => (slide.kind === "text" ? [slide.body] : []));

async function type(value: string) {
  const input = count();
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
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

const carouselTab = () => [...editor().querySelectorAll<HTMLElement>('[role="tab"]')].find((tab) => tab.textContent === e.tabs.carousel)!;

/** The dialog as the button on the Carousel tab opens it. */
async function openFromTab() {
  await press(carouselTab());
  await press(button(e.resplit, editor()));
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
describe("Split the text again", { timeout: 20_000 }, () => {
  it("asks in its own dialog, on automatic when opened from the Carousel tab", async () => {
    const carousel = carouselOf(EVEN_STORY);
    await openEditor(carousel);
    expect(thumbs()).toBe(5);
    expect(dialog()).toBeNull();

    await openFromTab();
    // The words of the question are the ones it always had.
    expect(dialog()!.textContent).toContain(e.resplitTitle);
    expect(dialog()!.textContent).toContain(e.resplitBody);
    // The text has the size the owner asked for, so the question names no size.
    expect(dialog()!.textContent).not.toContain("px");
    expect(button(t.cancel, dialog()!)).toBeDefined();
    expect(button(e.resplitConfirm, dialog()!)).toBeDefined();
    expect(button(c.auto, dialog()!).getAttribute("aria-pressed")).toBe("true");
    expect(count().value).toBe("");
    // The field shows what the automatic split gives.
    expect(count().placeholder).toBe("4");
    expect(dialog()!.textContent).toContain(c.helpAuto);

    await press(button(e.resplitConfirm, dialog()!));
    expect(dialog()).toBeNull();
    expect(thumbs()).toBe(5);
    expect(notice().textContent).toContain(e.resplitDone(4));
    expect(bodies(await lastSaved())).toEqual(bodies(carousel.deck));
  });

  it("splits into the number chosen, and Undo brings the slides back", async () => {
    const carousel = carouselOf(EVEN_STORY);
    await openEditor(carousel);
    await openFromTab();
    // The buttons count on from the automatic four.
    await press(button(c.more, dialog()!));
    await press(button(c.more, dialog()!));
    expect(count().value).toBe("6");
    expect(button(c.auto, dialog()!).getAttribute("aria-pressed")).toBe("false");
    expect(dialog()!.textContent).toContain(c.helpChosen);
    await press(button(e.resplitConfirm, dialog()!));
    expect(dialog()).toBeNull();
    // The cover and six text slides.
    expect(thumbs()).toBe(7);
    expect(notice().textContent).toContain(e.resplitDone(6));
    const six = await lastSaved();
    expect(bodies(six)).toHaveLength(6);
    expect(six.bodySize).toBe(36);
    expect(six.slides[0]).toEqual(carousel.deck.slides[0]);

    // Undo beside the message brings the four slides back as they were.
    await press(button(e.undo, notice()));
    expect(thumbs()).toBe(5);
    expect(await lastSaved()).toEqual(carousel.deck);

    // A typed number works as the buttons do.
    await openFromTab();
    await type("2");
    await press(button(e.resplitConfirm, dialog()!));
    expect(thumbs()).toBe(3);
    const two = await lastSaved();
    expect(bodies(two)).toHaveLength(2);
    // Two slides hold the story only at 34 px.
    expect(two.bodySize).toBe(34);
  });

  it("changes nothing when the dialog is cancelled or closed", async () => {
    await openEditor(carouselOf(EVEN_STORY));
    await press([...editor().querySelectorAll<HTMLElement>('[role="tab"]')].find((tab) => tab.textContent === e.tabs.carousel)!);
    const opener = button(e.resplit, editor());
    opener.focus();
    await press(opener);
    await type("2");
    await press(button(t.cancel, dialog()!));
    await wait(50);
    expect(dialog()).toBeNull();
    expect(thumbs()).toBe(5);
    expect(notice().textContent).toBe("");
    // Focus is back on the button that opened the dialog.
    expect(document.activeElement).toBe(opener);

    // A dialog opened again is on automatic, not on the number typed before.
    await press(opener);
    expect(count().value).toBe("");
    expect(button(c.auto, dialog()!).getAttribute("aria-pressed")).toBe("true");
    await act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })); });
    await wait(50);
    expect(dialog()).toBeNull();
    expect(thumbs()).toBe(5);
    await wait(950);
    expect(saved).toEqual([]);
  });

  it("says so when the text needs more slides than the number", async () => {
    await openEditor(carouselOf(EVEN_STORY));
    await openFromTab();
    await type("1");
    await press(button(e.resplitConfirm, dialog()!));
    // One slide holds 2,000 characters at most, so the story takes two.
    expect(thumbs()).toBe(3);
    expect(notice().textContent).toContain(e.resplitMore(2, 1));
    expect(button(e.undo, notice())).toBeDefined();
  });

  it("says so when the text has too few sentences for the number", async () => {
    await openEditor(carouselOf(`${SENTENCE} ${SENTENCE}`));
    expect(thumbs()).toBe(2);
    await openFromTab();
    expect(count().placeholder).toBe("1");
    await type("6");
    await press(button(e.resplitConfirm, dialog()!));
    expect(thumbs()).toBe(3);
    expect(notice().textContent).toContain(e.resplitFewer(2, 6));
  });

  it("offers as many text slides as the carousel has room for beside its cover", async () => {
    await openEditor(carouselOf(EVEN_STORY));
    await openFromTab();
    await type("40");
    expect(count().value).toBe("19");
    expect(button(c.more, dialog()!).disabled).toBe(true);
  });

  it("keeps the closing slide last and leaves it out of the number of text slides", async () => {
    const carousel = carouselOf(EVEN_STORY);
    const closing = newClosingSlide(t.closing.defaultCaption);
    await openEditor({ ...carousel, deck: { ...carousel.deck, slides: [...carousel.deck.slides, closing] } });
    expect(thumbs()).toBe(6);
    await openFromTab();
    // The automatic split gives four text slides; the closing slide is not one of them.
    expect(count().placeholder).toBe("4");
    // The cover and the closing slide leave room for 18 text slides.
    await type("40");
    expect(count().value).toBe("18");
    expect(button(c.more, dialog()!).disabled).toBe(true);
    await type("6");
    await press(button(e.resplitConfirm, dialog()!));
    expect(thumbs()).toBe(8);
    expect(notice().textContent).toContain(e.resplitDone(6));
    const six = await lastSaved();
    expect(six.slides.map((slide) => slide.kind)).toEqual(["cover", "text", "text", "text", "text", "text", "text", "closing"]);
    expect(six.slides.at(-1)).toEqual(closing);
  });

  it("opens on the current number of text slides from the button in the slide strip", async () => {
    await openEditor(carouselOf(EVEN_STORY));
    const opener = button(e.changeCount, editor());
    // The button sits in the strip's header, beside the slide count.
    expect(opener.parentElement!.textContent).toContain(e.slideCount(5));
    opener.focus();
    await press(opener);
    expect(dialog()!.textContent).toContain(e.resplitTitle);
    expect(count().value).toBe("4");
    expect(button(c.auto, dialog()!).getAttribute("aria-pressed")).toBe("false");
    expect(dialog()!.textContent).toContain(c.helpChosen);

    await press(button(c.more, dialog()!));
    expect(count().value).toBe("5");
    await press(button(e.resplitConfirm, dialog()!));
    await wait(50);
    expect(dialog()).toBeNull();
    expect(thumbs()).toBe(6);
    expect(notice().textContent).toContain(e.resplitDone(5));
    expect(document.activeElement).toBe(opener);

    // The next opening starts from the five slides the carousel has now.
    await press(opener);
    expect(count().value).toBe("5");
    await press(button(t.cancel, dialog()!));
    await wait(50);
    expect(thumbs()).toBe(6);
    expect(document.activeElement).toBe(opener);

    // After Undo it starts from four again.
    await press(button(e.undo, notice()));
    expect(thumbs()).toBe(5);
    await press(opener);
    expect(count().value).toBe("4");
  });

  it("does not offer a new split when the carousel has no text to split", async () => {
    const carousel = carouselOf(EVEN_STORY);
    // Only the cover is left.
    await openEditor({ ...carousel, deck: { ...carousel.deck, slides: carousel.deck.slides.slice(0, 1) } });
    expect(thumbs()).toBe(1);
    expect(button(e.changeCount, editor()).disabled).toBe(true);
    await press(button(e.changeCount, editor()));
    expect(dialog()).toBeNull();
    // The button on the Carousel tab is off as well.
    await press(carouselTab());
    expect(button(e.resplit, editor()).disabled).toBe(true);
    await press(button(e.resplit, editor()));
    expect(dialog()).toBeNull();
  });

  it("does not offer a new split when every text slide is empty", async () => {
    const carousel = carouselOf(EVEN_STORY);
    const slides = carousel.deck.slides.slice(0, 3).map((slide, index) => (slide.kind === "text" ? { ...slide, body: index === 1 ? " " : "" } : slide));
    await openEditor({ ...carousel, deck: { ...carousel.deck, slides } });
    expect(thumbs()).toBe(3);
    expect(button(e.changeCount, editor()).disabled).toBe(true);
    // The Carousel tab used to offer the split here and answered "Text split again into 0 slides."
    await press(carouselTab());
    expect(button(e.resplit, editor()).disabled).toBe(true);
    await press(button(e.resplit, editor()));
    expect(dialog()).toBeNull();
    expect(notice().textContent).toBe("");
  });

  it("does not offer a new split when the text slides hold only break lines or a pull quote", async () => {
    const carousel = carouselOf(EVEN_STORY);
    // Three text slides a split would drop: break lines only, and a pull quote with no text.
    const dropped = [{ body: "---" }, { body: " --- \n\n---" }, { body: "", quote: "Ticho před bouřkou." }];
    const slides = carousel.deck.slides.slice(0, 4).map((slide, index) => (slide.kind === "text" ? { ...slide, ...dropped[index - 1] } : slide));
    await openEditor({ ...carousel, deck: { ...carousel.deck, slides } });
    expect(thumbs()).toBe(4);
    expect(button(e.changeCount, editor()).disabled).toBe(true);
    await press(button(e.changeCount, editor()));
    expect(dialog()).toBeNull();
    // The split used to run here too and answered "Text split again into 0 slides."
    await press(carouselTab());
    expect(button(e.resplit, editor()).disabled).toBe(true);
    await press(button(e.resplit, editor()));
    expect(dialog()).toBeNull();
    expect(notice().textContent).toBe("");
  });

  it("offers a new split when a slide holds text beside a break line", async () => {
    const carousel = carouselOf(EVEN_STORY);
    const slides = carousel.deck.slides.slice(0, 2).map((slide) => (slide.kind === "text" ? { ...slide, body: "První část cesty vlakem.\n---\nDruhá část cesty vlakem." } : slide));
    await openEditor({ ...carousel, deck: { ...carousel.deck, slides } });
    expect(thumbs()).toBe(2);
    expect(button(e.changeCount, editor()).disabled).toBe(false);
    await openFromTab();
    await press(button(e.resplitConfirm, dialog()!));
    // The break line still divides the text: the cover and two text slides.
    expect(thumbs()).toBe(3);
    expect(notice().textContent).toContain(e.resplitDone(2));
  });

  it("offers a new split from both places as soon as one text slide has text", async () => {
    const carousel = carouselOf(EVEN_STORY);
    const slides = carousel.deck.slides.slice(0, 3).map((slide, index) => (slide.kind === "text" && index === 1 ? { ...slide, body: "" } : slide));
    await openEditor({ ...carousel, deck: { ...carousel.deck, slides } });
    expect(button(e.changeCount, editor()).disabled).toBe(false);
    await press(carouselTab());
    expect(button(e.resplit, editor()).disabled).toBe(false);
  });

  it("names a changed text size and goes back to the size before when a higher number follows", async () => {
    const carousel = carouselOf(EVEN_STORY);
    await openEditor(carousel);
    const opener = button(e.changeCount, editor());
    await press(opener);
    await type("2");
    await press(button(e.resplitConfirm, dialog()!));
    // Two slides hold the story only at 34 px, and the message says so.
    expect(notice().textContent).toContain(`${e.resplitDone(2)} ${e.resplitSize(34, 36)}`);
    expect((await lastSaved()).bodySize).toBe(34);

    // Four slides again: the text is back at the 36 px it had before the number made it smaller.
    await press(opener);
    expect(count().value).toBe("2");
    // The question says which size this split asks for.
    expect(dialog()!.textContent).toContain(`${e.resplitBody} ${e.resplitAsked(34, 36)}`);
    await type("4");
    await press(button(e.resplitConfirm, dialog()!));
    expect(notice().textContent).toContain(`${e.resplitDone(4)} ${e.resplitSize(36, 34)}`);
    const four = await lastSaved();
    expect(four.bodySize).toBe(36);
    expect(bodies(four)).toEqual(bodies(carousel.deck));

    // A split that leaves the size alone says nothing about it.
    await press(opener);
    await type("5");
    await press(button(e.resplitConfirm, dialog()!));
    expect(notice().textContent).toContain(e.resplitDone(5));
    expect(notice().textContent).not.toContain("px");
  });

  it("goes back to the size before on an automatic split too, and shows that split's number", async () => {
    // The hike story: five slides at 36 px on its own, two only at 30 px, and three on its own at 30 px.
    const carousel = carouselOf(HIKE_STORY);
    await openEditor(carousel);
    expect(thumbs()).toBe(6);
    await press(button(e.changeCount, editor()));
    await type("2");
    await press(button(e.resplitConfirm, dialog()!));
    expect(thumbs()).toBe(3);
    expect(notice().textContent).toContain(`${e.resplitDone(2)} ${e.resplitSize(30, 36)}`);

    await openFromTab();
    // The number in the field is the one the split at 36 px gives, not the three of a split at 30 px.
    expect(count().placeholder).toBe("5");
    await press(button(e.resplitConfirm, dialog()!));
    expect(thumbs()).toBe(6);
    expect(notice().textContent).toContain(`${e.resplitDone(5)} ${e.resplitSize(36, 30)}`);
    const back = await lastSaved();
    expect(back.bodySize).toBe(36);
    expect(bodies(back)).toEqual(bodies(carousel.deck));
  });

  it("goes back to the asked size in a carousel made with a low number and opened later", async () => {
    // As the new-carousel dialog makes it with the number 2 and as it is read from storage: two slides at 30 px.
    const made = createDeck({ text: HIKE_STORY, title: "Noční vlak", subtitle: "", slides: 2 }, metricsMeasureFor).deck;
    const stored = parseDeck(JSON.parse(JSON.stringify(made))) as Deck;
    expect(stored).toMatchObject({ bodySize: 30, askedSize: 36 });
    await openEditor({ ...carouselOf(HIKE_STORY), deck: stored });
    expect(thumbs()).toBe(3);

    await openFromTab();
    // The question names the size the split asks for, and the number in the field is the one a split at 36 px gives.
    expect(dialog()!.textContent).toContain(e.resplitAsked(30, 36));
    expect(count().placeholder).toBe("5");
    await press(button(e.resplitConfirm, dialog()!));
    expect(thumbs()).toBe(6);
    expect(notice().textContent).toContain(`${e.resplitDone(5)} ${e.resplitSize(36, 30)}`);
    const back = await lastSaved();
    expect(back.bodySize).toBe(36);
    expect("askedSize" in back).toBe(false);
    expect(bodies(back)).toEqual(bodies(carouselOf(HIKE_STORY).deck));
  });

  it("goes back to the asked size after Undo and a further split", async () => {
    const carousel = carouselOf(HIKE_STORY);
    await openEditor(carousel);
    const opener = button(e.changeCount, editor());
    await press(opener);
    await type("2");
    await press(button(e.resplitConfirm, dialog()!));
    expect(notice().textContent).toContain(`${e.resplitDone(2)} ${e.resplitSize(30, 36)}`);
    await press(opener);
    await type("5");
    await press(button(e.resplitConfirm, dialog()!));
    expect(thumbs()).toBe(6);
    expect(notice().textContent).toContain(`${e.resplitDone(5)} ${e.resplitSize(36, 30)}`);
    // Five slides at 36 px again, with the text they had at the start.
    const first = await lastSaved();
    expect(first.bodySize).toBe(36);
    expect(bodies(first)).toEqual(bodies(carousel.deck));

    // Undo brings back the two slides at 30 px, and with them the size the owner asked for. The button in the
    // header is used: the one beside the message goes away with it after a few seconds.
    await press(button(`${e.undo} (Cmd/Ctrl + Z)`, editor()));
    expect(thumbs()).toBe(3);
    expect(await lastSaved()).toMatchObject({ bodySize: 30, askedSize: 36 });
    await press(opener);
    expect(count().value).toBe("2");
    await type("5");
    await press(button(e.resplitConfirm, dialog()!));
    expect(thumbs()).toBe(6);
    expect(notice().textContent).toContain(`${e.resplitDone(5)} ${e.resplitSize(36, 30)}`);
    const back = await lastSaved();
    expect(back.bodySize).toBe(36);
    expect("askedSize" in back).toBe(false);
    expect(bodies(back)).toEqual(bodies(carousel.deck));
  });

  it("keeps a text size the owner set after a number made the text smaller", async () => {
    await openEditor(carouselOf(EVEN_STORY));
    await openFromTab();
    await type("2");
    await press(button(e.resplitConfirm, dialog()!));
    expect(notice().textContent).toContain(e.resplitSize(34, 36));
    // The saved carousel holds the size the owner asked for beside the size the text has.
    expect(await lastSaved()).toMatchObject({ bodySize: 34, askedSize: 36 });
    // The owner sets 33 px himself: that is the size he asks for now, and the next split is at 33 px, not at 36 px.
    await press(button(e.smaller, editor()));
    const set = await lastSaved();
    expect(set.bodySize).toBe(33);
    expect("askedSize" in set).toBe(false);
    await press(button(e.resplit, editor()));
    expect(dialog()!.textContent).not.toContain("px");
    await type("4");
    await press(button(e.resplitConfirm, dialog()!));
    expect(thumbs()).toBe(5);
    expect(notice().textContent).toContain(e.resplitDone(4));
    expect(notice().textContent).not.toContain("px");
    expect((await lastSaved()).bodySize).toBe(33);
  });
});
