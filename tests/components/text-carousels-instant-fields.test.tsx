// @vitest-environment happy-dom
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InstantFields, instantNoteId } from "@/components/text-carousels/instant-fields";
import type { CarouselStore } from "@/components/text-carousels/use-carousel-store";
import { TooltipProvider } from "@/components/ui/tooltip";
import { demoCarousel } from "@/lib/demo/text-carousel-demo";
import { textCarousels } from "@/lib/i18n/sections/text-carousels";
import { addInstants } from "@/lib/text-carousels/instants";
import type { CoverSlide, Deck, Photo } from "@/lib/text-carousels/model";
import type { PexelsSearch } from "@/lib/text-carousels/pexels";

vi.mock("@/lib/text-carousels/canvas", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/text-carousels/canvas")>()),
  // The test files are not pictures; the upload takes them as they are.
  prepareUpload: async (file: Blob) => file,
}));

/** The instant photos on the cover's Text tab. Photos, paths and notes are made up. */
const en = textCarousels.en;
const OWNER = "0b9d6c1e-52a7-4c1f-9a3e-7d5f2b8c4e10";
const CAROUSEL = "5d2f8a41-7c36-4e9b-a1d0-3b6c9e7f2a48";
const FIELD = "cover";
const libraryPhoto = (n: number): Photo => ({ kind: "upload", path: `${OWNER}/${CAROUSEL}/1a57a000-0000-4000-8000-00000000000${n}.jpg`, focus: { x: 0.3, y: 0.6 }, zoom: 1.4, gray: true });
const LIBRARY = [libraryPhoto(1), libraryPhoto(2), libraryPhoto(3)];
/** A library of `count` other made-up photos, to fill it up to its limit. */
const manyPhotos = (count: number): Photo[] => Array.from({ length: count }, (_, index) => ({ kind: "upload", path: `${OWNER}/${CAROUSEL}/1a57a100-0000-4000-8000-${String(index + 1).padStart(12, "0")}.jpg`, focus: { x: 0.5, y: 0.5 } }));
const PEXELS_RESULT = { id: 42, src: "https://images.pexels.com/photos/42/winter-platform.jpeg", thumb: "https://images.pexels.com/photos/42/winter-platform.jpeg?w=200", page: "https://www.pexels.com/photo/42/", photographer: "Jana Nováková", alt: "Nástupiště v zimě", width: 900, height: 900, color: "#334455" };

/** The demo carousel with three photos in its library and `frames` of them on the cover. */
function deckWith(frames = 0): Deck {
  const base = { ...demoCarousel().deck, library: LIBRARY };
  return frames ? addInstants(base, base.slides[0].id, LIBRARY.slice(0, frames), LIBRARY.slice(0, frames).map((_, index) => `1a57a0f0-0000-4000-8000-00000000000${index + 1}`)).deck : base;
}

let root: Root;
let host: HTMLDivElement;
let deck: Deck;
let changes: Array<{ key?: string }>;
let log: string[];
let uploads: number;
/** While set, uploads wait for `release`, as a slow network would. */
let hold: { on: boolean; release: () => void };

const store = {
  upload: async (carouselId: string): Promise<Photo> => {
    if (hold.on) await new Promise<void>((resolve) => { hold.release = resolve; });
    uploads += 1;
    return { kind: "upload", path: `${OWNER}/${carouselId}/${String(uploads).padStart(8, "0")}-0000-4000-8000-000000000000.jpg`, focus: { x: 0.5, y: 0.5 } };
  },
  search: async (): Promise<PexelsSearch> => ({ photos: [PEXELS_RESULT], hasMore: false }),
} as unknown as CarouselStore;
const renderer = { photos: new Map(), thumbs: new Map(), ensure: async () => undefined };

function Harness({ initial, lang }: { initial: Deck; lang: "en" | "cs" }) {
  const [value, setValue] = useState(initial);
  return (
    <TooltipProvider>
      <InstantFields
        deck={value}
        slide={value.slides[0] as CoverSlide}
        onChange={(update, key) => {
          log.push("change");
          changes.push({ key });
          setValue((current) => (deck = update(current)));
        }}
        onUploaded={(photos) => log.push(`uploaded ${photos.length}`)}
        store={store}
        renderer={renderer}
        carouselId={CAROUSEL}
        fieldId={FIELD}
        t={textCarousels[lang]}
      />
    </TooltipProvider>
  );
}

async function open(initial: Deck, lang: "en" | "cs" = "en") {
  deck = initial;
  document.documentElement.lang = lang;
  await act(async () => { root.render(<Harness initial={initial} lang={lang} />); });
}

const cover = () => deck.slides[0] as CoverSlide;
const frames = () => cover().instants ?? [];
const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const button = (name: string, scope: ParentNode = document) => [...scope.querySelectorAll("button")].find((item) => item.textContent?.trim() === name || item.getAttribute("aria-label") === name);
const group = (legend: string) => [...host.querySelectorAll("fieldset")].find((item) => item.querySelector(":scope > legend")?.textContent === legend)!;
const field = <T extends HTMLElement = HTMLInputElement>(label: string) => byId<T>([...host.querySelectorAll("label")].find((item) => item.textContent === label)!.htmlFor);
const tile = (index: number) => byId<HTMLButtonElement>(`${FIELD}-instant-picker-tile-${index}`);
const row = (id: string, part: string) => byId<HTMLButtonElement>(`${FIELD}-instant-${id}-${part}`);
const click = (target: HTMLElement | undefined) => act(async () => { target!.click(); });
const settle = (ms = 0) => act(async () => { await new Promise((resolve) => setTimeout(resolve, ms)); });
const photoDialog = () => document.querySelector<HTMLElement>('[data-testid="carousel-photo-dialog"]');
const status = () => host.querySelector<HTMLElement>('[data-testid="instant-fields"] > [role="status"]')!;

async function type(input: HTMLInputElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

/** Opens the photo dialog from the picker and sends `count` files through its upload button. */
async function uploadFiles(count: number) {
  await click(byId(`${FIELD}-instant-picker-upload`));
  const input = photoDialog()!.querySelector<HTMLInputElement>('input[type="file"]')!;
  Object.defineProperty(input, "files", { value: Array.from({ length: count }, (_, index) => new File([`photo ${index}`], `photo-${index}.jpg`, { type: "image/jpeg" })), configurable: true });
  await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
  await settle(10);
}

function escape(target: HTMLElement): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
  act(() => { target.dispatchEvent(event); });
  return event;
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  changes = [];
  log = [];
  uploads = 0;
  hold = { on: false, release: () => undefined };
  vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(() => undefined);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.restoreAllMocks();
});

describe("Instant photo fields", () => {
  it("adds two photos from the library in one change, each as a fresh copy", async () => {
    await open(deckWith());
    expect(host.textContent).toContain(en.instants.empty);
    await click(button(en.instants.add, host));
    expect(host.textContent).toContain(en.instants.pickTitle);
    expect(host.textContent).toContain(en.instants.left(3));
    expect(document.activeElement).toBe(tile(0));

    await click(tile(0));
    await click(tile(2));
    expect(tile(0).getAttribute("aria-pressed")).toBe("true");
    await click(button(en.instants.pick(2), host));

    expect(changes).toHaveLength(1);
    expect(frames()).toHaveLength(2);
    // Same files, centred, with none of the library photo's zoom or black and white.
    expect(frames().map((frame) => frame.photo)).toEqual([LIBRARY[0], LIBRARY[2]].map((photo) => ({ kind: "upload", path: (photo as Extract<Photo, { kind: "upload" }>).path, focus: { x: 0.5, y: 0.5 } })));
    expect(frames().every((frame) => frame.note === "")).toBe(true);
    expect(byId(`${FIELD}-instant-picker`)).toBeNull();
    expect(document.activeElement).toBe(byId(instantNoteId(FIELD, frames()[0].id)));
    // A photo already on the cover is marked in the picker, and can still be picked for another crop.
    await click(button(en.instants.add, host));
    expect(tile(0).getAttribute("aria-describedby")).toBeTruthy();
    expect(tile(0).disabled).toBe(false);
  });

  it("lets no more tiles be picked than fit", async () => {
    await open(deckWith(2));
    await click(button(en.instants.add, host));
    expect(host.textContent).toContain(en.instants.left(1));
    await click(tile(1));
    expect(tile(0).disabled).toBe(true);
    expect(tile(1).disabled).toBe(false);
  });

  it("counts the note and keys its typing as one step", async () => {
    await open(deckWith(1));
    const id = frames()[0].id;
    const note = byId<HTMLInputElement>(instantNoteId(FIELD, id));
    expect(note.maxLength).toBe(40);
    expect(note.className).toContain("max-md:text-base");
    await type(note, "Nástupiště 3");
    expect(frames()[0].note).toBe("Nástupiště 3");
    expect(byId(note.getAttribute("aria-describedby")!).textContent).toBe("12/40");
    expect(changes.map((change) => change.key)).toEqual([`${cover().id}:instant:${id}:note`]);
  });

  it("keeps focus on a moved row's button, and moves it to the next note after a removal", async () => {
    await open(deckWith(3));
    const [first, second, third] = frames().map((frame) => frame.id);
    expect(row(first, "left").disabled).toBe(true);
    expect(row(third, "right").disabled).toBe(true);

    row(first, "right").focus();
    await click(row(first, "right"));
    expect(frames().map((frame) => frame.id)).toEqual([second, first, third]);
    expect(document.activeElement).toBe(row(first, "right"));
    // At the far end the pressed button turns off, so the other one of the row takes focus.
    await click(row(first, "right"));
    expect(frames().map((frame) => frame.id)).toEqual([second, third, first]);
    expect(document.activeElement).toBe(row(first, "left"));

    await click(row(second, "remove"));
    expect(frames().map((frame) => frame.id)).toEqual([third, first]);
    expect(document.activeElement).toBe(byId(instantNoteId(FIELD, third)));
    await click(row(first, "remove"));
    await click(row(third, "remove"));
    expect("instants" in cover()).toBe(false);
    expect(document.activeElement).toBe(byId(`${FIELD}-instant-add`));
    expect(changes).toHaveLength(5);
  });

  it("turns Add off at three photos and says why", async () => {
    await open(deckWith(3));
    expect(button(en.instants.add, host)!.disabled).toBe(true);
    expect(host.textContent).toContain(en.instants.full(3));
  });

  it("shows the fan's tilt until the owner moves it, and goes back to the fan", async () => {
    await open(deckWith(3));
    const id = frames()[0].id;
    await click(row(id, "edit"));
    expect(row(id, "edit").getAttribute("aria-expanded")).toBe("true");
    const tilt = field(en.instants.tilt);
    // The first of three frames leans 8 degrees to the left.
    expect(tilt.value).toBe("-8");
    expect(tilt.getAttribute("aria-valuetext")).toBe(en.instants.tiltValue(-8));
    expect(button(en.instants.tiltReset, host)).toBeUndefined();

    await type(tilt, "5");
    expect(frames()[0].tilt).toBe(5);
    expect(changes.at(-1)?.key).toBe(`${cover().id}:instant:${id}:tilt`);
    await click(button(en.instants.tiltReset, host));
    expect("tilt" in frames()[0]).toBe(false);
    expect(changes.at(-1)?.key).toBeUndefined();
    expect(document.activeElement).toBe(field(en.instants.tilt));
  });

  it("crops and adjusts the frame's photo with keyed slider steps", async () => {
    await open(deckWith(1));
    const id = frames()[0].id;
    await click(row(id, "edit"));
    await type(field(en.photo.focusX), "30");
    await type(field(en.photo.focusY), "70");
    await type(field(en.library.zoom), "1.5");
    await type(field(en.library.darken), "40");
    await type(field(en.library.blur), "6");
    await click(group(en.instants.shape).querySelectorAll("button")[1] as HTMLElement);
    await click([...host.querySelectorAll<HTMLElement>('[role="switch"]')].find((item) => byId(item.id) && field(en.library.gray) === item)!);

    expect(frames()[0]).toMatchObject({ shape: "wide", photo: { focus: { x: 0.3, y: 0.7 }, zoom: 1.5, darken: 0.4, blur: 6, gray: true } });
    const prefix = `${cover().id}:instant:${id}`;
    expect(changes.map((change) => change.key)).toEqual([`${prefix}:focusX`, `${prefix}:focusY`, `${prefix}:zoom`, `${prefix}:darken`, `${prefix}:blur`, undefined, undefined]);
    // Back at their defaults, the adjustments are stored as no key.
    await type(field(en.library.zoom), "1");
    await type(field(en.library.blur), "0");
    expect("zoom" in frames()[0].photo).toBe(false);
    expect("blur" in frames()[0].photo).toBe(false);
  });

  it("closes the edit panel with Done or Escape and gives focus back to Edit", async () => {
    await open(deckWith(1));
    const id = frames()[0].id;
    await click(row(id, "edit"));
    await click(button(en.instants.done, host));
    expect(row(id, "panel")).toBeNull();
    expect(document.activeElement).toBe(row(id, "edit"));

    await click(row(id, "edit"));
    const event = escape(field(en.photo.focusX));
    expect(event.defaultPrevented).toBe(true);
    expect(row(id, "panel")).toBeNull();
    expect(document.activeElement).toBe(row(id, "edit"));
  });

  it("sets the size, the writing and the film look for all frames", async () => {
    await open(deckWith(2));
    expect([...group(en.instants.ink).querySelectorAll("button")].map((item) => item.textContent)).toEqual([en.instants.inks["ballpoint-blue"], en.instants.inks["ballpoint-black"], en.instants.inks["marker-black"]]);
    expect(button(en.instants.inks["ballpoint-blue"], host)!.getAttribute("aria-pressed")).toBe("true");
    await click(button(en.instants.sizes.s, host));
    await click(button(en.instants.inks["marker-black"], host));
    await click(field(en.instants.film));
    expect(cover().instantLook).toEqual({ size: "s", ink: "marker-black", film: true });
    expect(changes).toHaveLength(3);
  });

  it("closes the picker on Escape and gives focus back to Add", async () => {
    await open(deckWith());
    await click(button(en.instants.add, host));
    const event = escape(tile(1));
    expect(event.defaultPrevented).toBe(true);
    expect(byId(`${FIELD}-instant-picker`)).toBeNull();
    expect(document.activeElement).toBe(button(en.instants.add, host));
  });

  it("records new uploads first, then puts them in the library and on the cover in one change", async () => {
    await open(deckWith(2));
    await click(button(en.instants.add, host));
    await uploadFiles(4);

    expect(log).toEqual(["uploaded 4", "change"]);
    expect(deck.library).toHaveLength(7);
    // One slot was left: one new photo went on the cover, and the line says where the others are.
    expect(frames()).toHaveLength(3);
    expect(host.textContent).toContain(en.instants.addedSome(1, 4));
  });

  it.each([
    [37, 40, en.instants.addedSome(1, 3)],
    [38, 40, `${en.instants.full(3)} ${en.library.full(40)}`],
    [40, 40, `${en.instants.full(3)} ${en.library.full(40)}`],
  ])("with %i photos in the library, says only what the library really took", async (size, after, said) => {
    await open({ ...deckWith(2), library: manyPhotos(size) });
    await click(button(en.instants.add, host));
    await uploadFiles(3);

    expect(frames()).toHaveLength(3);
    expect(deck.library).toHaveLength(after);
    expect(status().textContent).toBe(said);
  });

  it("says the library is full when a replaced frame's other new photos do not fit", async () => {
    await open({ ...deckWith(2), library: manyPhotos(40) });
    const first = frames()[0];
    await click(row(first.id, "edit"));
    await click(row(first.id, "replace"));
    await uploadFiles(2);

    expect(frames()[0].photo).toEqual({ kind: "upload", path: expect.stringContaining("00000001-0000"), focus: { x: 0.5, y: 0.5 } });
    expect(deck.library).toHaveLength(40);
    expect(status().textContent).toBe(en.library.full(40));
  });

  it("keeps a photo picked while an upload was on its way", async () => {
    await open(deckWith());
    await click(button(en.instants.add, host));
    hold.on = true;
    await uploadFiles(1);
    const dialog = photoDialog()!;
    await type(dialog.querySelector<HTMLInputElement>('input[maxlength="80"]')!, "nádraží");
    await act(async () => { dialog.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
    await settle();
    await click(dialog.querySelector<HTMLButtonElement>("ul button")!);
    expect(frames()).toHaveLength(1);

    await act(async () => { hold.release(); });
    await settle(10);
    expect(deck.library.map((photo) => photo.kind)).toEqual(["upload", "upload", "upload", "pexels", "upload"]);
    expect(frames().map((frame) => frame.photo.kind)).toEqual(["pexels", "upload"]);
  });

  it("replaces one frame's photo from the library or an upload, never adding a frame", async () => {
    await open(deckWith(2));
    const [first, second] = frames();
    await type(byId<HTMLInputElement>(instantNoteId(FIELD, first.id)), "Cesta domů");
    await click(row(first.id, "edit"));
    await click(button(en.instants.replace, host));
    expect(host.textContent).toContain(en.instants.replaceTitle(1));
    await click(tile(2));
    await click(tile(1));
    expect([0, 1, 2].map((index) => tile(index).getAttribute("aria-pressed"))).toEqual(["false", "true", "false"]);
    await click([...byId(`${FIELD}-instant-picker`).querySelectorAll("button")].find((item) => item.textContent === en.instants.replace));
    expect(frames().map((frame) => frame.id)).toEqual([first.id, second.id]);
    expect(frames()[0]).toMatchObject({ note: "Cesta domů", photo: { path: (LIBRARY[1] as Extract<Photo, { kind: "upload" }>).path } });
    expect(document.activeElement).toBe(row(first.id, "replace"));

    // The upload tile in replace mode puts the first new photo in the frame and the rest in the library.
    await click(row(first.id, "replace"));
    const before = changes.length;
    await uploadFiles(2);
    expect(changes).toHaveLength(before + 1);
    expect(frames()).toHaveLength(2);
    expect(frames()[0].photo).toEqual({ kind: "upload", path: expect.stringContaining("00000001-0000"), focus: { x: 0.5, y: 0.5 } });
    expect(deck.library).toHaveLength(5);
    expect(photoDialog()).toBeNull();
    expect(byId(`${FIELD}-instant-picker`)).toBeNull();
    expect(host.textContent).not.toContain(en.instants.addedSome(0, 2));
  });

  it.each(["en", "cs"] as const)("gives every control a label in %s", async (lang) => {
    const t = textCarousels[lang].instants;
    await open(deckWith(2), lang);
    await click(row(frames()[0].id, "edit"));
    await click(button(t.add, host));
    expect(host.textContent).toContain(t.title);
    expect(host.textContent).toContain(t.note(1));
    expect(host.textContent).toContain(t.look);
    expect(host.textContent).toContain(t.pickTitle);
    const labelFor = (control: Element) => (control.id ? host.querySelector(`label[for="${CSS.escape(control.id)}"]`)?.textContent : null);
    for (const control of host.querySelectorAll("button")) expect(control.textContent?.trim() || control.getAttribute("aria-label") || labelFor(control)).toBeTruthy();
    for (const input of host.querySelectorAll("input")) expect(labelFor(input)).toBeTruthy();
  });
});
