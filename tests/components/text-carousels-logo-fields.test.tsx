// @vitest-environment happy-dom
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { copyLogo, removeLogo, setLogoInk, setLogoSpot, setSlideLogo } from "@/components/text-carousels/logo-actions";
import { LogoFields, SlideLogoFields, swatchInk, type AutoPick } from "@/components/text-carousels/logo-fields";
import type { PreparedLogo, PreparedPicture } from "@/components/text-carousels/picture-upload";
import { TooltipProvider } from "@/components/ui/tooltip";
import { closingDemoCarousel } from "@/lib/demo/text-carousel-closing-demo";
import { demoCarousel } from "@/lib/demo/text-carousel-demo";
import { textCarousels } from "@/lib/i18n/sections/text-carousels";
import { newDeckLogo } from "@/lib/text-carousels/logo";
import { pictureKey, type Carousel, type Deck, type Photo, type Picture } from "@/lib/text-carousels/model";

const mocks = vi.hoisted(() => ({ prepare: vi.fn() }));
vi.mock("@/components/text-carousels/picture-upload", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/text-carousels/picture-upload")>()),
  prepareLogo: (...args: unknown[]) => mocks.prepare(...args),
}));

/** The logo controls on the Carousel tab and the Look tab. Every picture and path here is made up. */
const en = textCarousels.en;
const cs = textCarousels.cs;
const OWNER = "0b9d6c1e-52a7-4c1f-9a3e-7d5f2b8c4e10";
const CAROUSEL = "5d2f8a41-7c36-4e9b-a1d0-3b6c9e7f2a48";
const OTHER = "3c0e7a55-9d1b-4b62-8f0a-6e2d4c8b1a97";
/** A wordmark 4.4 times as wide as tall, as a made-up "VZOR" file would be. */
const WORDMARK: Picture = { path: `${OWNER}/${OTHER}/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.png`, width: 440, height: 100, alpha: true };

type Prepared = PreparedPicture & { mono: boolean };
function prepared(change: Partial<Prepared> = {}): Prepared {
  return { blob: new Blob(["mark"], { type: "image/png" }), width: 440, height: 100, alpha: true, sample: { data: new Uint8ClampedArray(4), width: 1, height: 1 }, mono: true, ...change };
}
function logoFile(change: Partial<PreparedLogo> = {}): PreparedLogo {
  return { original: prepared(), cut: null, status: "clear", ...change };
}

const withLogo = (base: Deck, change: Partial<NonNullable<Deck["logo"]>> = {}): Deck => ({ ...base, logo: { ...newDeckLogo(WORDMARK, true), ...change } });

let root: Root;
let host: HTMLDivElement;
let deck: Deck;
let changes: Array<{ key?: string; before: Deck; after: Deck }>;
let uploaded: Photo[];
let sent: Blob[];
let uploadFails: boolean;
/** While set, uploads wait for `release`, as a slow network would. */
let hold: { on: boolean; release: () => void };

const store = (carousels: Carousel[] = []) => ({
  carousels,
  upload: async (carouselId: string, blob: Blob): Promise<Photo> => {
    if (hold.on) await new Promise<void>((resolve) => { hold.release = resolve; });
    if (uploadFails) throw new Error("upload-failed");
    sent.push(blob);
    return { kind: "upload", path: `${OWNER}/${carouselId}/${String(sent.length).padStart(8, "0")}-0000-4000-8000-000000000000.png`, focus: { x: 0.5, y: 0.5 } };
  },
  download: async (path: string) => new Blob([path], { type: "image/png" }),
});
const renderer = { photos: new Map(), thumbs: new Map(), ensure: async () => undefined };

/** Keeps the deck in state and applies every change as the editor's history would, to the deck as it is then. */
function Harness({ initial, carousels, autoPick, lang, slideId }: { initial: Deck; carousels: Carousel[]; autoPick: AutoPick; lang: "en" | "cs"; slideId?: string }) {
  const [value, setValue] = useState(initial);
  const onChange = (update: (current: Deck) => Deck, key?: string) => setValue((current) => {
    const after = update(current);
    changes.push({ key, before: current, after });
    deck = after;
    return after;
  });
  const slide = value.slides.find((item) => item.id === slideId);
  return (
    <TooltipProvider>
      {slide ? (
        <SlideLogoFields deck={value} slide={slide} autoPick={autoPick} onChange={onChange} t={textCarousels[lang]} />
      ) : (
        <LogoFields deck={value} carouselId={CAROUSEL} store={store(carousels)} renderer={renderer} autoPick={autoPick} onChange={onChange} onUploaded={(photos) => uploaded.push(...photos)} t={textCarousels[lang]} />
      )}
    </TooltipProvider>
  );
}

async function open(initial: Deck, options: { carousels?: Carousel[]; autoPick?: AutoPick; lang?: "en" | "cs"; slideId?: string } = {}) {
  deck = initial;
  await act(async () => { root.render(<Harness initial={initial} carousels={options.carousels ?? []} autoPick={options.autoPick ?? null} lang={options.lang ?? "en"} slideId={options.slideId} />); });
}

const button = (name: string, scope: ParentNode = document) => [...scope.querySelectorAll("button")].find((item) => item.textContent?.trim() === name || item.getAttribute("aria-label") === name);
const group = (legend: string, scope: ParentNode = host) => [...scope.querySelectorAll("fieldset")].find((item) => item.querySelector(":scope > legend")?.textContent === legend)!;
const choices = (legend: string, scope: ParentNode = host) => [...group(legend, scope).querySelectorAll<HTMLButtonElement>("button")].map((item) => item.textContent?.trim() || item.getAttribute("aria-label"));
const click = (target: HTMLElement | undefined) => act(async () => { target!.click(); });
const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
/** Whether a control is off through a disabled fieldset around it, as a browser treats it. */
const offByFieldset = (element: Element) => Boolean(element.parentElement?.closest("fieldset[disabled]"));

async function pickFile(file = new File(["x"], "vzor.png", { type: "image/png" })) {
  await click(button(en.logo.add, host));
  const input = host.querySelector<HTMLInputElement>('[data-testid="logo-file"]')!;
  Object.defineProperty(input, "files", { value: [file], configurable: true });
  await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
  await settle();
}

/**
 * Chromium takes focus off a focused button that turns disabled and leaves it on the page body; happy-dom keeps it,
 * and ignores `blur()` on a disabled button. This observer does what Chromium does, so a test sees where focus
 * really ends up.
 */
function blurOnDisable(): MutationObserver {
  const observer = new MutationObserver(() => {
    const active = document.activeElement;
    if (active instanceof HTMLButtonElement && active.disabled) document.body.focus();
  });
  observer.observe(document.body, { attributes: true, attributeFilter: ["disabled"], subtree: true });
  return observer;
}

/** Focuses `target`, presses it, and sends `file` through the hidden file input, as a keyboard owner would. */
async function pickFrom(target: HTMLButtonElement, file = new File(["x"], "vzor.png", { type: "image/png" })) {
  target.focus();
  await click(target);
  const input = host.querySelector<HTMLInputElement>('[data-testid="logo-file"]')!;
  Object.defineProperty(input, "files", { value: [file], configurable: true });
  await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
  await settle();
}

async function slide(input: HTMLInputElement, value: number) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, String(value));
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  changes = [];
  uploaded = [];
  sent = [];
  uploadFails = false;
  hold = { on: false, release: () => undefined };
  mocks.prepare.mockReset();
  renderer.photos.clear();
  vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(() => undefined);
  if (!URL.createObjectURL) Object.assign(URL, { createObjectURL: () => "blob:x", revokeObjectURL: () => undefined });
  vi.spyOn(URL, "createObjectURL").mockImplementation((blob) => `blob:${(blob as Blob).size}-${(blob as Blob).type}`);
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.restoreAllMocks();
});

describe("Logo fields without a logo", () => {
  it("offers to add a logo, and to copy the one of the newest carousel that has one", async () => {
    const base = demoCarousel().deck;
    await open(base);
    expect(button(en.logo.add, host)).toBeDefined();
    expect(host.textContent).toContain(en.logo.types);
    expect(button(en.logo.reuse("Zimní cesta"), host)).toBeUndefined();

    act(() => root.unmount());
    root = createRoot(host);
    const source: Carousel = { id: OTHER, title: "Zimní cesta", updatedAt: "2026-12-13T09:00:00.000Z", deck: withLogo(base, { ink: "black", cover: { on: true, place: "top-left", size: 0.08 } }) };
    await open(base, { carousels: [source] });
    await click(button(en.logo.reuse("Zimní cesta"), host));
    await settle();

    expect(uploaded).toHaveLength(1);
    expect(changes).toHaveLength(1);
    const copied = deck.logo!;
    // The file went into this carousel's folder; the colour, places and sizes came along.
    expect(copied.picture.path).toBe((uploaded[0] as Extract<Photo, { kind: "upload" }>).path);
    expect(copied.picture.path).toContain(`/${CAROUSEL}/`);
    expect(copied).toMatchObject({ ink: "black", mono: true, cover: { on: true, place: "top-left", size: 0.08 }, picture: { width: 440, height: 100, alpha: true } });
  });

  it("says so when the copy fails, and changes nothing", async () => {
    const base = demoCarousel().deck;
    uploadFails = true;
    await open(base, { carousels: [{ id: OTHER, title: "Zimní cesta", updatedAt: "2026-12-13T09:00:00.000Z", deck: withLogo(base) }] });
    await click(button(en.logo.reuse("Zimní cesta"), host));
    await settle();
    expect(changes).toEqual([]);
    expect(host.querySelector('[role="status"]')?.textContent).toBe(en.logo.copyFailed);
  });

  it("checks a logo whose plain background was taken away before it uploads", async () => {
    const cut = prepared({ blob: new Blob(["cut-out"], { type: "image/png" }), width: 420, height: 96 });
    const original = prepared({ alpha: false, width: 520, height: 150 });
    mocks.prepare.mockResolvedValue(logoFile({ status: "removed", cut, original }));
    await open(demoCarousel().deck);
    await pickFile();

    expect(mocks.prepare).toHaveBeenCalledTimes(1);
    const dialog = document.querySelector<HTMLElement>('[data-testid="logo-check"]')!;
    expect(dialog).not.toBeNull();
    expect(sent).toHaveLength(0);
    // The cut is shown on both grounds; on the light one a one-colour mark is near-black, as Auto draws it there.
    const images = [...dialog.querySelectorAll("img")];
    expect(images.map((image) => image.getAttribute("src"))).toEqual([`blob:${cut.blob.size}-image/png`, `blob:${cut.blob.size}-image/png`]);
    expect(images[0].style.filter).toBe("");
    expect(images[1].style.filter).toContain("brightness(0)");
    expect(dialog.querySelector('[role="switch"]')?.getAttribute("aria-checked")).toBe("true");

    await click(button(en.logo.use, dialog));
    await settle();
    expect(sent).toEqual([cut.blob]);
    expect(uploaded).toHaveLength(1);
    expect(changes).toHaveLength(1);
    expect(deck.logo).toMatchObject({ mono: true, ink: "auto", picture: { width: 420, height: 96, alpha: true } });
  });

  it("uploads the file as it is when the owner turns the removal off", async () => {
    const original = prepared({ alpha: false, width: 520, height: 150, blob: new Blob(["whole file"], { type: "image/png" }) });
    mocks.prepare.mockResolvedValue(logoFile({ status: "removed", cut: prepared(), original }));
    await open(demoCarousel().deck);
    await pickFile();
    const dialog = document.querySelector<HTMLElement>('[data-testid="logo-check"]')!;
    await click(dialog.querySelector<HTMLElement>('[role="switch"]')!);
    expect(dialog.querySelector("img")?.getAttribute("src")).toBe(`blob:${original.blob.size}-image/png`);
    await click(button(en.logo.use, dialog));
    await settle();

    expect(sent).toEqual([original.blob]);
    // Kept with its background, the logo has no see-through parts, so its colour cannot change.
    expect(deck.logo!.picture).toEqual({ path: expect.any(String), width: 520, height: 150 });
  });

  it("uploads a clear file at once, without the check", async () => {
    mocks.prepare.mockResolvedValue(logoFile({ status: "clear", original: prepared({ mono: false }) }));
    await open(demoCarousel().deck);
    await pickFile();

    expect(document.querySelector('[data-testid="logo-check"]')).toBeNull();
    expect(sent).toHaveLength(1);
    expect(changes).toHaveLength(1);
    // A mark of several colours starts in its own colours.
    expect(deck.logo).toMatchObject({ mono: false, ink: "own" });
  });

  it("keeps the background when none was found, says so and turns the colour off", async () => {
    mocks.prepare.mockResolvedValue(logoFile({ status: "kept", original: prepared({ alpha: false }) }));
    await open(demoCarousel().deck);
    await pickFile();

    expect(sent).toHaveLength(1);
    expect(host.textContent).toContain(en.logo.backdropKept);
    expect(host.textContent).toContain(en.logo.inkOff);
    for (const option of group(en.logo.color).querySelectorAll("button")) expect(offByFieldset(option)).toBe(true);
  });

  it("tells a file that is not a picture from an upload that failed", async () => {
    mocks.prepare.mockRejectedValue(new Error("not-image"));
    await open(demoCarousel().deck);
    await pickFile();
    expect(host.querySelector('[role="status"]')?.textContent).toBe(en.logo.notImage);

    mocks.prepare.mockResolvedValue(logoFile());
    uploadFails = true;
    await pickFile();
    expect(host.querySelector('[role="status"]')?.textContent).toBe(en.logo.uploadFailed);
    expect(changes).toEqual([]);
  });
});

describe("Focus after a logo upload or copy that did not go through", () => {
  let observer: MutationObserver;
  beforeEach(() => { observer = blurOnDisable(); });
  afterEach(() => observer.disconnect());

  /** A prepareLogo that waits, as decoding a real file does, so the buttons are off for a while. */
  function slowPrepare(result: () => Promise<PreparedLogo>): () => Promise<void> {
    let finish = () => undefined as void;
    mocks.prepare.mockImplementation(() => new Promise<PreparedLogo>((resolve, reject) => {
      finish = () => { result().then(resolve, reject); };
    }));
    return async () => {
      await act(async () => { finish(); });
      await settle();
    };
  }
  const status = () => host.querySelector('[role="status"]')?.textContent;

  it("goes back to Add logo after a file that is not a picture", async () => {
    const finish = slowPrepare(() => Promise.reject(new Error("not-image")));
    await open(demoCarousel().deck);
    await pickFrom(button(en.logo.add, host)!);
    expect(button(en.logo.preparing, host)!.disabled).toBe(true);
    await finish();
    expect(status()).toBe(en.logo.notImage);
    expect(document.activeElement).toBe(button(en.logo.add, host));
  });

  it("goes back to Add logo when the owner cancels the check", async () => {
    const finish = slowPrepare(async () => logoFile({ status: "removed", cut: prepared(), original: prepared({ alpha: false }) }));
    await open(demoCarousel().deck);
    await pickFrom(button(en.logo.add, host)!);
    await finish();
    const dialog = document.querySelector<HTMLElement>('[data-testid="logo-check"]')!;
    await click(button(en.cancel, dialog));
    // The dialog gives focus back a moment after it closes.
    await settle();
    expect(document.querySelector('[data-testid="logo-check"]')).toBeNull();
    expect(changes).toEqual([]);
    expect(document.activeElement).toBe(button(en.logo.add, host));
  });

  it("goes back to Add logo when the checked logo fails to upload", async () => {
    const finish = slowPrepare(async () => logoFile({ status: "removed", cut: prepared(), original: prepared({ alpha: false }) }));
    uploadFails = true;
    hold.on = true;
    await open(demoCarousel().deck);
    await pickFrom(button(en.logo.add, host)!);
    await finish();
    await click(button(en.logo.use, document.querySelector<HTMLElement>('[data-testid="logo-check"]')!));
    await settle();
    expect(button(en.logo.uploading, host)!.disabled).toBe(true);
    await act(async () => { hold.release(); });
    await settle();
    expect(status()).toBe(en.logo.uploadFailed);
    expect(document.activeElement).toBe(button(en.logo.add, host));
  });

  it("goes back to Replace when the new file fails to upload", async () => {
    const finish = slowPrepare(async () => logoFile());
    uploadFails = true;
    await open(withLogo(demoCarousel().deck));
    await pickFrom(button(en.logo.replace, host)!);
    expect(button(en.logo.replace, host)!.disabled).toBe(true);
    await finish();
    expect(status()).toBe(en.logo.uploadFailed);
    expect(document.activeElement).toBe(button(en.logo.replace, host));
  });

  it("goes back to the copy button when the copy fails", async () => {
    const base = demoCarousel().deck;
    uploadFails = true;
    hold.on = true;
    await open(base, { carousels: [{ id: OTHER, title: "Zimní cesta", updatedAt: "2026-12-13T09:00:00.000Z", deck: withLogo(base) }] });
    const copy = button(en.logo.reuse("Zimní cesta"), host)!;
    copy.focus();
    await click(copy);
    await settle();
    expect(button(en.logo.copying, host)!.disabled).toBe(true);
    await act(async () => { hold.release(); });
    await settle();
    expect(status()).toBe(en.logo.copyFailed);
    expect(document.activeElement).toBe(button(en.logo.reuse("Zimní cesta"), host));
  });

  it("still moves focus to Replace once a new logo is in", async () => {
    const finish = slowPrepare(async () => logoFile());
    await open(demoCarousel().deck);
    await pickFrom(button(en.logo.add, host)!);
    await finish();
    expect(deck.logo).toBeTruthy();
    expect(document.activeElement).toBe(button(en.logo.replace, host));
  });
});

describe("Logo fields with a logo", () => {
  it("shows the logo on a dark and a light ground with its file size, Replace and Remove", async () => {
    await open(withLogo(demoCarousel().deck));
    expect(host.querySelector(`[role="img"][aria-label="${en.logo.preview}"]`)?.querySelectorAll("canvas")).toHaveLength(2);
    expect(host.textContent).toContain(en.logo.fileSize(440, 100));
    expect(button(en.logo.replace, host)).toBeDefined();
    expect(button(en.logo.remove, host)).toBeDefined();
  });

  it("lists White, Black and Auto, and Own colours only for a mark of several colours", async () => {
    await open(withLogo(demoCarousel().deck));
    expect(choices(en.logo.color)).toEqual([en.logo.inks.white, en.logo.inks.black, en.logo.inks.auto]);
    expect(host.textContent).toContain(en.logo.inkHelp);

    act(() => root.unmount());
    root = createRoot(host);
    await open(withLogo(demoCarousel().deck, { mono: false, ink: "white" }));
    expect(choices(en.logo.color)).toEqual([en.logo.inks.white, en.logo.inks.black, en.logo.inks.auto, en.logo.inks.own]);
    expect(host.textContent).toContain(en.logo.inkHelpMulti);
  });

  it("names what Auto picked on the open slide", async () => {
    await open(withLogo(demoCarousel().deck), { autoPick: "white", lang: "cs" });
    expect(choices(cs.logo.color)).toContain("Automaticky (bílé)");
    expect(button("Automaticky (bílé)", host)!.getAttribute("aria-pressed")).toBe("true");
  });

  it("switches to black in one change, and back to white in another", async () => {
    await open(withLogo(demoCarousel().deck));
    await click(button(en.logo.inks.black, group(en.logo.color)));
    expect(changes).toHaveLength(1);
    expect(changes[0].key).toBeUndefined();
    expect(deck.logo!.ink).toBe("black");
    // Only the colour changed: the picture and every place stay.
    expect({ ...deck.logo, ink: "auto" }).toEqual(changes[0].before.logo);

    await click(button(en.logo.inks.white, group(en.logo.color)));
    expect(changes).toHaveLength(2);
    expect(deck.logo!.ink).toBe("white");
  });

  it("turns place and size off with Show, and names the size by its drawn width", async () => {
    await open(withLogo(closingDemoCarousel().deck));
    const cover = host.querySelector<HTMLElement>('[data-testid="logo-cover"]')!;
    const text = host.querySelector<HTMLElement>('[data-testid="logo-text"]')!;
    expect(host.querySelector('[data-testid="logo-closing"]')).not.toBeNull();
    // A 440 × 100 picture at 0.11 is drawn 249 px wide on the cover.
    expect(cover.textContent).toContain(en.logo.sizeValue(249));
    expect(offByFieldset(cover.querySelector('input[type="range"]')!)).toBe(false);
    // Text slides start hidden, so their place and size wait, still in view.
    expect(offByFieldset(text.querySelector('input[type="range"]')!)).toBe(true);
    expect(offByFieldset(button(en.logo.places["bottom-center"], text)!)).toBe(true);
    expect(choices(en.logo.place, cover)).toEqual(["top-left", "top-center", "top-right", "above-title"].map((place) => en.logo.places[place as "top-left"]));

    await click(cover.querySelector<HTMLElement>('[role="switch"]')!);
    expect(deck.logo!.cover.on).toBe(false);
    expect(offByFieldset(cover.querySelector('input[type="range"]')!)).toBe(true);
    expect(offByFieldset(cover.querySelector('[role="switch"]')!)).toBe(false);
  });

  it("ends the size slider where the place stops the logo growing, and says so there", async () => {
    // A 520 x 150 wordmark, the shape of the preview's made-up file, on text slides at the bottom.
    const wide: Picture = { ...WORDMARK, width: 520, height: 150 };
    const logo = newDeckLogo(wide, true);
    await open({ ...demoCarousel().deck, logo: { ...logo, text: { on: true, place: "bottom-center", size: 0.05 } } });
    const text = host.querySelector<HTMLElement>('[data-testid="logo-text"]')!;
    const range = () => text.querySelector<HTMLInputElement>('input[type="range"]')!;
    const help = () => document.getElementById(range().getAttribute("aria-describedby")!)!.textContent;
    // The 40 px strip holds it from 0.07 on: 101 px wide at the smallest size, 139 px at the largest.
    expect(range().max).toBe("0.07");
    expect(range().disabled).toBe(false);
    expect(text.textContent).toContain(en.logo.sizeValue(101));
    expect(help()).toBe(en.logo.sizeHelp);
    await slide(range(), 0.07);
    expect(text.textContent).toContain(en.logo.sizeValue(139));
    expect(help()).toBe(en.logo.sizeLargest);
    // The top row is taller, so the same size is no longer the largest.
    await click(button(en.logo.places["top-left"], text));
    expect(range().max).toBe("0.09");
    expect(help()).toBe(en.logo.sizeHelp);
  });

  it("grows a 3.5:1 wordmark at every step of the closing slide's slider", async () => {
    const wide: Picture = { ...WORDMARK, width: 700, height: 200 };
    await open({ ...closingDemoCarousel().deck, logo: newDeckLogo(wide, true) });
    const closing = host.querySelector<HTMLElement>('[data-testid="logo-closing"]')!;
    const range = () => closing.querySelector<HTMLInputElement>('input[type="range"]')!;
    const help = () => document.getElementById(range().getAttribute("aria-describedby")!)!.textContent;
    // Under the shops the 96 px row holds it from 0.17: 101 px wide at the smallest size, 336 px at the largest.
    expect(range().max).toBe("0.17");
    await slide(range(), 0.05);
    expect(closing.textContent).toContain(en.logo.sizeValue(101));
    await slide(range(), 0.17);
    expect(closing.textContent).toContain(en.logo.sizeValue(336));
    expect(help()).toBe(en.logo.sizeLargest);
    // In the 52 px top row it ends at 0.09, 182 px wide, and a larger stored size shows as that end.
    await click(button(en.logo.places["top-left"], closing));
    expect([range().max, range().value]).toEqual(["0.09", "0.09"]);
    expect(closing.textContent).toContain(en.logo.sizeValue(182));
    await slide(range(), 0.085);
    expect(closing.textContent).toContain(en.logo.sizeValue(172));
    expect(help()).toBe(en.logo.sizeHelp);
  });

  it("turns the size slider off where the logo has one size only", async () => {
    const square: Picture = { ...WORDMARK, width: 100, height: 100 };
    const logo = newDeckLogo(square, true);
    await open({ ...demoCarousel().deck, logo: { ...logo, text: { ...logo.text, on: true } } }, { lang: "cs" });
    const text = host.querySelector<HTMLElement>('[data-testid="logo-text"]')!;
    const range = text.querySelector<HTMLInputElement>('input[type="range"]')!;
    expect(range.disabled).toBe(true);
    expect(text.textContent).toContain(cs.logo.sizeValue(40));
    expect(document.getElementById(range.getAttribute("aria-describedby")!)!.textContent).toBe(cs.logo.sizeLargest);
    // The cover still has room to grow it.
    const cover = host.querySelector<HTMLElement>('[data-testid="logo-cover"]')!.querySelector<HTMLInputElement>('input[type="range"]')!;
    expect(cover.disabled).toBe(false);
    expect(cover.max).toBe("0.135");
  });

  it("moves the logo and sizes it by one keyed step per drag", async () => {
    await open(withLogo(demoCarousel().deck));
    const cover = host.querySelector<HTMLElement>('[data-testid="logo-cover"]')!;
    await click(button(en.logo.places["above-title"], cover));
    expect(deck.logo!.cover.place).toBe("above-title");
    await slide(cover.querySelector<HTMLInputElement>('input[type="range"]')!, 0.15);
    expect(deck.logo!.cover.size).toBe(0.15);
    expect(changes.map((change) => change.key)).toEqual([undefined, "logo:cover:size"]);
    // No closing slide, no closing fieldset.
    expect(host.querySelector('[data-testid="logo-closing"]')).toBeNull();
  });

  it("removes the logo in one change and puts focus on Add logo", async () => {
    await open(withLogo(demoCarousel().deck));
    const remove = button(en.logo.remove, host)!;
    remove.focus();
    await click(remove);
    expect(changes).toHaveLength(1);
    expect(deck.logo).toBeNull();
    expect(document.activeElement).toBe(button(en.logo.add, host));
  });

  it("empties both swatches while a new picture has not loaded, instead of showing the old one", async () => {
    // A stand-in 2D context: drawing works and draws nothing, so only the canvas sizes tell what the swatch shows.
    const context = new Proxy({}, { get: () => () => undefined });
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(() => context as unknown as CanvasRenderingContext2D);
    renderer.photos.set(pictureKey(WORDMARK), { width: 440, height: 100 });
    mocks.prepare.mockResolvedValue(logoFile({ original: prepared({ width: 300, height: 300 }) }));
    await open(withLogo(demoCarousel().deck));
    const swatches = () => [...host.querySelectorAll<HTMLCanvasElement>(`[aria-label="${en.logo.preview}"] canvas`)].map((canvas) => `${canvas.width}x${canvas.height}`);
    // The 440 × 100 mark is drawn 96 px tall, twice its height on screen.
    expect(swatches()).toEqual(["422x96", "422x96"]);

    await pickFrom(button(en.logo.replace, host)!);
    expect(host.textContent).toContain(en.logo.fileSize(300, 300));
    expect(swatches()).toEqual(["0x0", "0x0"]);
  });

  it("replaces the picture and keeps an edit made while it uploaded", async () => {
    mocks.prepare.mockResolvedValue(logoFile({ original: prepared({ width: 800, height: 200 }) }));
    await open(withLogo(demoCarousel().deck, { cover: { on: true, place: "top-right", size: 0.12 } }));
    hold.on = true;
    await click(button(en.logo.replace, host));
    const input = host.querySelector<HTMLInputElement>('[data-testid="logo-file"]')!;
    Object.defineProperty(input, "files", { value: [new File(["x"], "vzor.png", { type: "image/png" })], configurable: true });
    await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
    await settle();
    expect(host.querySelector('[role="status"]')?.textContent).toBe(en.logo.uploading);

    // The owner picks black while the file is on its way.
    await click(button(en.logo.inks.black, group(en.logo.color)));
    await act(async () => { hold.release(); });
    await settle();

    expect(deck.logo).toMatchObject({ ink: "black", cover: { place: "top-right", size: 0.12 }, picture: { width: 800, height: 200 } });
    expect(uploaded).toHaveLength(1);
  });
});

describe("The logo on one slide", () => {
  const base = () => withLogo(demoCarousel().deck);
  const textSlide = () => base().slides[1];

  it("shows nothing while the carousel has no logo", async () => {
    await open(demoCarousel().deck, { slideId: textSlide().id });
    expect(host.querySelector('[data-testid="slide-logo-fields"]')).toBeNull();
  });

  it("follows the carousel until set, and goes back to it", async () => {
    await open(base(), { slideId: textSlide().id });
    const toggle = host.querySelector<HTMLElement>('[role="switch"]')!;
    // Text slides hide the logo by default.
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    expect(host.textContent).toContain(en.logo.slideFollows(false));
    expect(button(en.logo.slideReset, host)).toBeUndefined();

    await click(toggle);
    expect(deck.slides[1].showLogo).toBe(true);
    expect(host.textContent).toContain(en.logo.slideOwn);
    await click(button(en.logo.slideReset, host));
    expect("showLogo" in deck.slides[1]).toBe(false);
    expect(document.activeElement).toBe(host.querySelector('[role="switch"]'));
    expect(changes).toHaveLength(2);
  });

  it("sets the slide's own colour with Follow the carousel first, and takes it away again", async () => {
    await open(base(), { slideId: base().slides[0].id, autoPick: "black" });
    expect(choices(en.logo.slideInk)).toEqual([en.logo.slideInkFollow, en.logo.inks.white, en.logo.inks.black, en.logo.autoPicked("black")]);
    expect(button(en.logo.slideInkFollow, host)!.getAttribute("aria-pressed")).toBe("true");

    await click(button(en.logo.inks.black, group(en.logo.slideInk)));
    expect(deck.slides[0].logoInk).toBe("black");
    // The carousel's own colour stays as it was.
    expect(deck.logo!.ink).toBe("auto");
    await click(button(en.logo.slideInkFollow, host));
    expect("logoInk" in deck.slides[0]).toBe(false);
    expect(changes).toHaveLength(2);
  });

  it("offers no colour for a logo that kept its background", async () => {
    await open(withLogo(demoCarousel().deck, { picture: { ...WORDMARK, alpha: undefined } }), { slideId: demoCarousel().deck.slides[0].id });
    expect(host.querySelector('[role="switch"]')?.getAttribute("aria-checked")).toBe("true");
    expect(host.textContent).not.toContain(en.logo.slideInk);
  });
});

describe("Logo deck edits", () => {
  it("leave the deck as it is when nothing changes", () => {
    const value = withLogo(demoCarousel().deck);
    expect(setLogoInk(value, "auto")).toBe(value);
    expect(setLogoSpot(value, "cover", { on: true, place: "top-center", size: 0.11 })).toBe(value);
    expect(setSlideLogo(value, value.slides[0].id, { showLogo: null, logoInk: null })).toBe(value);
    expect(setSlideLogo(value, "gone", { showLogo: true })).toBe(value);
    const none = demoCarousel().deck;
    expect(removeLogo(none)).toBe(none);
    expect(setLogoInk(none, "black")).toBe(none);
  });

  it("refuse a place the kind of slide does not offer and hold the size in range", () => {
    const value = withLogo(demoCarousel().deck);
    expect(setLogoSpot(value, "text", { place: "above-title" })).toBe(value);
    expect(setLogoSpot(value, "cover", { size: 0.5 }).logo!.cover.size).toBe(0.2);
    expect(setLogoSpot(value, "cover", { size: 0.01 }).logo!.cover.size).toBe(0.05);
  });

  it("colour each ground as the slide does", () => {
    expect(swatchInk("auto", true, "dark")).toBe("#ffffff");
    expect(swatchInk("auto", true, "light")).toBe("#111111");
    expect(swatchInk("black", true, "dark")).toBe("#111111");
    expect(swatchInk("white", false, "light")).toBeNull();
    expect(swatchInk("own", true, "dark")).toBeNull();
  });

  it("copy nothing when no other carousel has a logo", async () => {
    const own: Carousel = { id: CAROUSEL, title: "Tady", updatedAt: "2026-12-13T09:00:00.000Z", deck: withLogo(demoCarousel().deck) };
    expect(await copyLogo(store([own]), CAROUSEL)).toBeNull();
  });
});
