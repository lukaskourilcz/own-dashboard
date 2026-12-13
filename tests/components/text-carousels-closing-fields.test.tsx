// @vitest-environment happy-dom
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ClosingFields } from "@/components/text-carousels/closing-fields";
import type { PreparedCover } from "@/components/text-carousels/picture-upload";
import type { StudioRenderer } from "@/components/text-carousels/use-studio-renderer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { demoCarousel } from "@/lib/demo/text-carousel-demo";
import { textCarousels } from "@/lib/i18n/sections/text-carousels";
import { BUILT_IN_LOGOS, newClosingSlide } from "@/lib/text-carousels/closing";
import { metricsMeasureFor } from "@/lib/text-carousels/metrics";
import { MAX_LOGOS, pictureKey, type ClosingSlide, type Photo, type Picture } from "@/lib/text-carousels/model";

const mocks = vi.hoisted(() => ({ prepare: vi.fn() }));
vi.mock("@/components/text-carousels/carousel-canvas", () => ({ CarouselCanvas: () => null, useSlideLayout: () => null }));
vi.mock("@/components/text-carousels/picture-upload", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/text-carousels/picture-upload")>()),
  preparePicture: (...args: unknown[]) => mocks.prepare(...args),
}));

/** The closing slide's fields: covers, the backdrop check, shops and the background. Pictures are made up. */
const t = textCarousels.en;
const c = t.closing;
const OWNER = "0b9d6c1e-52a7-4c1f-9a3e-7d5f2b8c4e10";
const CAROUSEL = "5d2f8a41-7c36-4e9b-a1d0-3b6c9e7f2a48";
const deck = demoCarousel().deck;
const BOOK: Picture = { path: `${OWNER}/${CAROUSEL}/11111111-1111-4111-8111-111111111111.png`, width: 600, height: 900, alpha: true };

/** A picture of one colour, as the small copy a prepared picture keeps. */
function sample(rgb: [number, number, number]) {
  const data = new Uint8ClampedArray(8 * 8 * 4);
  for (let index = 0; index < 64; index += 1) data.set([...rgb, 255], index * 4);
  return { data, width: 8, height: 8 };
}

function prepared(change: Partial<PreparedCover> = {}): PreparedCover {
  return { blob: new Blob(["picture"], { type: "image/jpeg" }), width: 1200, height: 1800, alpha: false, sample: sample([200, 40, 40]), cut: null, backdropFailed: false, ...change };
}

let root: Root;
let host: HTMLDivElement;
let slide: ClosingSlide;
let changes: Array<{ next: Partial<ClosingSlide>; key?: string }>;
let uploaded: Photo[];
let sent: Blob[];
let retried: Array<ReadonlyArray<Photo | null | undefined>>;
let uploadFails: boolean;

const store = {
  upload: async (carouselId: string, blob: Blob): Promise<Photo> => {
    if (uploadFails) throw new Error("upload-failed");
    sent.push(blob);
    return { kind: "upload", path: `${OWNER}/${carouselId}/${String(sent.length).padStart(8, "0")}-0000-4000-8000-000000000000.${blob.type === "image/png" ? "png" : "jpg"}`, focus: { x: 0.5, y: 0.5 } };
  },
};

function renderer(failed: string[] = []): StudioRenderer {
  const ensure = async (photos: ReadonlyArray<Photo | null | undefined>) => { retried.push(photos); };
  return { status: "ready", measureFor: metricsMeasureFor, photos: new Map(), failedPhotos: new Set(failed), version: 0, ensure, retry: ensure, fontsReady: () => true, ensureFonts: async () => undefined };
}

function Harness({ initial, studio }: { initial: ClosingSlide; studio: StudioRenderer }) {
  const [value, setValue] = useState(initial);
  return (
    <TooltipProvider>
      <ClosingFields
        slide={value}
        deck={deck}
        fieldId="closing"
        store={store}
        carouselId={CAROUSEL}
        renderer={studio}
        onChange={(next, key) => {
          changes.push({ next, key });
          setValue((current) => {
            slide = { ...current, ...next };
            return slide;
          });
        }}
        onUploaded={(photos) => uploaded.push(...photos)}
        t={t}
      />
    </TooltipProvider>
  );
}

async function open(initial: ClosingSlide = newClosingSlide(c.defaultCaption), studio = renderer()) {
  slide = initial;
  await act(async () => { root.render(<Harness initial={initial} studio={studio} />); });
}

const button = (name: string, scope: ParentNode = host) => [...scope.querySelectorAll("button")].find((item) => item.textContent?.trim() === name || item.getAttribute("aria-label") === name);
const click = (target: HTMLElement | undefined) => act(async () => { target!.click(); });
const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });

function type(input: HTMLInputElement, value: string) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

async function choose(testId: string, file: File) {
  const input = host.querySelector<HTMLInputElement>(`[data-testid="${testId}"]`)!;
  Object.defineProperty(input, "files", { value: [file], configurable: true });
  await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
  await settle();
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  changes = [];
  uploaded = [];
  sent = [];
  retried = [];
  uploadFails = false;
  mocks.prepare.mockReset();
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

describe("Closing slide fields", () => {
  it("edits the heading in the field a new slide focuses, and the line under the covers", async () => {
    await open();
    const heading = host.querySelector<HTMLInputElement>("#closing-title")!;
    const caption = host.querySelector<HTMLInputElement>("#closing-caption")!;

    expect(heading.maxLength).toBe(80);
    expect(caption.maxLength).toBe(120);
    expect(caption.value).toBe(c.defaultCaption);
    await act(async () => { type(heading, "Noční vlak"); });
    await act(async () => { type(caption, "Všude"); });
    expect(changes).toEqual([{ next: { heading: "Noční vlak" }, key: "heading" }, { next: { caption: "Všude" }, key: "caption" }]);
  });

  it("uploads a cover and takes the background's palette from it", async () => {
    await open();
    mocks.prepare.mockResolvedValue(prepared());
    await click(button(c.upload, host.querySelector(`[aria-label="${c.book}"]`)!));
    await choose("closing-cover-file", new File(["x"], "cover.jpg", { type: "image/jpeg" }));

    expect(mocks.prepare).toHaveBeenCalledWith(expect.any(File), 1800, { backdrop: true });
    expect(sent).toHaveLength(1);
    expect(uploaded).toHaveLength(1);
    expect(slide.book).toEqual({ path: (uploaded[0] as Extract<Photo, { kind: "upload" }>).path, width: 1200, height: 1800 });
    expect(slide.background.palette[0]).toBe("#c82828");
    expect(host.querySelector(`[aria-label="${c.book}"]`)?.textContent).toContain(c.size(1200, 1800));
  });

  it("shows a cover on a plain backdrop cut out first, and uploads the cut unless the owner turns it off", async () => {
    const cut = { blob: new Blob(["cut"], { type: "image/png" }), width: 1000, height: 1500, alpha: true, sample: sample([90, 60, 30]) };
    mocks.prepare.mockResolvedValue(prepared({ cut }));
    await open();
    await click(button(c.upload, host.querySelector(`[aria-label="${c.audiobook}"]`)!));
    await choose("closing-cover-file", new File(["x"], "photo.jpg", { type: "image/jpeg" }));

    const dialog = document.querySelector<HTMLElement>('[data-testid="closing-backdrop-check"]')!;
    expect(dialog).not.toBeNull();
    expect(sent).toHaveLength(0);
    const toggle = dialog.querySelector<HTMLElement>('[role="switch"]')!;
    expect(toggle.getAttribute("aria-checked")).toBe("true");
    expect(dialog.querySelector("img")?.getAttribute("src")).toBe(`blob:${cut.blob.size}-image/png`);
    expect(dialog.querySelector("img")?.getAttribute("alt")).toBe(c.preview(c.audiobook));
    await click(button(c.usePicture, dialog));
    await settle();

    expect(sent).toEqual([cut.blob]);
    expect(slide.audiobook).toMatchObject({ width: 1000, height: 1500, alpha: true });
    expect(host.textContent).toContain(c.backdropRemoved);

    // The second time the owner keeps the picture as it is.
    await click(button(c.change, host.querySelector(`[aria-label="${c.audiobook}"]`)!));
    await choose("closing-cover-file", new File(["x"], "photo.jpg", { type: "image/jpeg" }));
    const again = document.querySelector<HTMLElement>('[data-testid="closing-backdrop-check"]')!;
    await click(again.querySelector<HTMLElement>('[role="switch"]')!);
    expect(again.querySelector("img")?.getAttribute("src")).toBe("blob:7-image/jpeg");
    await click(button(c.usePicture, again));
    await settle();
    expect(sent).toHaveLength(2);
    expect(sent[1].type).toBe("image/jpeg");
    expect(slide.audiobook).toEqual({ path: expect.stringMatching(/\.jpg$/), width: 1200, height: 1800 });
  });

  it("offers a cover file whose cut fell apart as it is, and the next photo cut out again", async () => {
    const cut = { blob: new Blob(["cut"], { type: "image/png" }), width: 400, height: 500, alpha: true, sample: sample([30, 30, 40]) };
    mocks.prepare.mockResolvedValue(prepared({ cut, cutInPieces: true }));
    await open();
    await click(button(c.upload, host.querySelector(`[aria-label="${c.book}"]`)!));
    await choose("closing-cover-file", new File(["x"], "cover.jpg", { type: "image/jpeg" }));

    const dialog = document.querySelector<HTMLElement>('[data-testid="closing-backdrop-check"]')!;
    expect(dialog.querySelector('[role="switch"]')?.getAttribute("aria-checked")).toBe("false");
    expect(dialog.textContent).toContain(c.removeBackdropPiecesHelp);
    expect(dialog.textContent).not.toContain(c.removeBackdropHelp);
    expect(dialog.querySelector("img")?.getAttribute("src")).toBe("blob:7-image/jpeg");
    await click(button(c.usePicture, dialog));
    await settle();
    expect(sent).toHaveLength(1);
    expect(sent[0].type).toBe("image/jpeg");
    expect(slide.book).toEqual({ path: expect.stringMatching(/\.jpg$/), width: 1200, height: 1800 });
    expect(host.textContent).not.toContain(c.backdropRemoved);

    // A photographed book that stays in one piece is offered cut out again.
    mocks.prepare.mockResolvedValue(prepared({ cut }));
    await click(button(c.upload, host.querySelector(`[aria-label="${c.audiobook}"]`)!));
    await choose("closing-cover-file", new File(["x"], "photo.jpg", { type: "image/jpeg" }));
    const again = document.querySelector<HTMLElement>('[data-testid="closing-backdrop-check"]')!;
    expect(again.querySelector('[role="switch"]')?.getAttribute("aria-checked")).toBe("true");
    expect(again.textContent).toContain(c.removeBackdropHelp);
  });

  it("uploads nothing when the check is cancelled", async () => {
    mocks.prepare.mockResolvedValue(prepared({ cut: { blob: new Blob(["cut"], { type: "image/png" }), width: 10, height: 10, alpha: true, sample: sample([0, 0, 0]) } }));
    await open();
    await click(button(c.upload, host.querySelector(`[aria-label="${c.book}"]`)!));
    await choose("closing-cover-file", new File(["x"], "photo.jpg", { type: "image/jpeg" }));
    await click(button(t.cancel, document.querySelector<HTMLElement>('[data-testid="closing-backdrop-check"]')!));
    await settle();

    expect(sent).toEqual([]);
    expect(slide.book).toBeNull();
  });

  it("says when a file is not a picture or the upload fails", async () => {
    await open();
    mocks.prepare.mockRejectedValue(new Error("not-image"));
    await click(button(c.upload, host.querySelector(`[aria-label="${c.book}"]`)!));
    await choose("closing-cover-file", new File(["x"], "notes.txt", { type: "text/plain" }));
    expect(host.textContent).toContain(c.notImage);

    mocks.prepare.mockResolvedValue(prepared());
    uploadFails = true;
    await click(button(c.upload, host.querySelector(`[aria-label="${c.book}"]`)!));
    await choose("closing-cover-file", new File(["x"], "cover.jpg", { type: "image/jpeg" }));
    expect(host.textContent).toContain(c.uploadFailed);
    expect(slide.book).toBeNull();
  });

  it("shows a cover that did not load, tries it again and removes it", async () => {
    await open({ ...newClosingSlide(""), book: BOOK }, renderer([pictureKey(BOOK)]));
    const row = host.querySelector<HTMLElement>(`[aria-label="${c.book}"]`)!;

    expect(row.textContent).toContain(c.failed);
    await click(button(c.retry, row));
    expect(retried).toEqual([[{ kind: "upload", path: BOOK.path, focus: { x: 0.5, y: 0.5 } }]]);
    await click(button(c.remove, row));
    expect(slide.book).toBeNull();
    // Without covers the background takes the carousel's colours again.
    expect(slide.background.palette).toEqual([]);
  });
});

describe("Shops and apps", () => {
  it("turns built-in shops on and off and keeps them in order", async () => {
    await open();
    await click(button(BUILT_IN_LOGOS[0]));
    await click(button(BUILT_IN_LOGOS[2]));

    expect(slide.logos).toEqual([{ name: BUILT_IN_LOGOS[0] }, { name: BUILT_IN_LOGOS[2] }]);
    expect(button(BUILT_IN_LOGOS[0])?.getAttribute("aria-pressed")).toBe("true");
    expect(host.textContent).toContain(c.count(2, MAX_LOGOS));
    await click(button(c.down(BUILT_IN_LOGOS[0])));
    expect(slide.logos.map((logo) => logo.name)).toEqual([BUILT_IN_LOGOS[2], BUILT_IN_LOGOS[0]]);
    expect(button(c.up(BUILT_IN_LOGOS[2]))?.disabled).toBe(true);
    await click(button(BUILT_IN_LOGOS[2]));
    expect(slide.logos).toEqual([{ name: BUILT_IN_LOGOS[0] }]);
    await click(button(c.removeLogo(BUILT_IN_LOGOS[0])));
    expect(slide.logos).toEqual([]);
  });

  it("adds another shop with Enter and refuses one already in the list", async () => {
    await open();
    const field = host.querySelector<HTMLInputElement>("#closing-other")!;
    await act(async () => { type(field, "  Obchod A "); });
    await act(async () => { field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); });
    expect(slide.logos).toEqual([{ name: "Obchod A" }]);
    expect(field.value).toBe("");

    await act(async () => { type(field, "obchod a"); });
    await click(button(c.addOther));
    expect(slide.logos).toHaveLength(1);
    expect(host.textContent).toContain(c.duplicate);
  });

  it("holds at most 12 shops", async () => {
    const logos = Array.from({ length: MAX_LOGOS }, (_, index) => ({ name: `Obchod ${index + 1}` }));
    await open({ ...newClosingSlide(""), logos });

    expect(button(BUILT_IN_LOGOS[0])?.disabled).toBe(true);
    expect(host.querySelector<HTMLInputElement>("#closing-other")?.disabled).toBe(true);
    expect(host.textContent).toContain(c.logosFull);
    // A shop already on can still be turned off.
    expect(button(c.removeLogo("Obchod 1"))?.disabled).toBe(false);
  });

  it("uploads a logo file, SVG allowed, and shows the shop as a name again", async () => {
    await open({ ...newClosingSlide(""), logos: [{ name: "Obchod A" }, { name: "Aplikace B" }] });
    mocks.prepare.mockResolvedValue(prepared({ blob: new Blob(["logo"], { type: "image/png" }), width: 1000, height: 300, alpha: true }));
    await click(button(c.uploadLogo("Aplikace B")));
    await choose("closing-logo-file", new File(["<svg/>"], "logo.svg", { type: "image/svg+xml" }));

    expect(mocks.prepare).toHaveBeenCalledWith(expect.any(File), 1000, { svg: true });
    expect(host.querySelector<HTMLInputElement>('[data-testid="closing-logo-file"]')?.accept).toContain("image/svg+xml");
    expect(slide.logos[1]).toEqual({ name: "Aplikace B", picture: { path: expect.stringMatching(/\.png$/), width: 1000, height: 300, alpha: true } });
    expect(uploaded).toHaveLength(1);
    expect(host.textContent).toContain(c.nameOnly);
    await click(button(c.dropLogo("Aplikace B")));
    expect(slide.logos[1]).toEqual({ name: "Aplikace B" });
  });

  it("turns the white plates off", async () => {
    await open();
    await click(host.querySelector<HTMLElement>('[role="switch"]')!);
    expect(slide.plates).toBe(false);
  });
});

describe("Background", () => {
  it("offers the styles drawn from the covers, the photo and the band colour", async () => {
    await open();
    for (const style of Object.values(c.styles)) expect(button(style)).toBeDefined();
    // The blurred cover needs a cover.
    expect(button(c.styles.blur)?.disabled).toBe(true);
    expect(host.textContent).toContain(c.blurNeedsCover);

    await click(button(c.styles.mist));
    expect(slide.background).toMatchObject({ kind: "generated", style: "mist" });
    expect(button(c.styles.mist)?.getAttribute("aria-pressed")).toBe("true");
    await click(button(c.kinds.plain));
    expect(slide.background.kind).toBe("plain");
    expect(button(c.styles.glow)).toBeUndefined();
    expect(host.textContent).toContain(c.kindHelp.plain);
  });

  it("steps through other colours and wraps after the last variant", async () => {
    await open({ ...newClosingSlide(""), book: BOOK, background: { kind: "generated", style: "linear", palette: ["#112233"], variant: 998 } });
    expect(button(c.styles.blur)?.disabled).toBe(false);

    await click(button(c.otherColours));
    expect(slide.background.variant).toBe(999);
    await click(button(c.otherColours));
    expect(slide.background.variant).toBe(0);
    await click(button(c.styles.solid));
    expect(button(c.otherColours)?.disabled).toBe(true);
  });
});
