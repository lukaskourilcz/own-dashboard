// @vitest-environment happy-dom
import { act, createElement, useMemo, useState, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { checkDeck, ExportDialog } from "@/components/text-carousels/export-dialog";
import { PhotoDialog } from "@/components/text-carousels/photo-dialog";
import { PhotoLibrary } from "@/components/text-carousels/photo-library";
import type { CarouselStore } from "@/components/text-carousels/use-carousel-store";
import { PHOTO_RETRY_MS, PhotoCache, type StudioRenderer } from "@/components/text-carousels/use-studio-renderer";
import { textCarousels } from "@/lib/i18n/sections/text-carousels";
import { archiveName, eachLimited, eitherPhoto, loadPhoto, photoKey, THUMB_WIDTH, type PhotoImage, type PhotoTier } from "@/lib/text-carousels/canvas";
import { newClosingSlide } from "@/lib/text-carousels/closing";
import { metricsMeasureFor } from "@/lib/text-carousels/metrics";
import { DEFAULT_DECK_STYLE, type Deck, type Photo, type Slide } from "@/lib/text-carousels/model";
import { holdsEveryVisible, scopeSlideIds, slideNumbers, slidesMissingPhoto, togglePicked } from "@/lib/text-carousels/photo-edits";

const t = textCarousels.en;
const e = t.exporter;
const BODY = "Vlak zastavil na malé stanici a na peróně stál jen výpravčí s lucernou.";
const ID = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;

/** A cover and four text slides; the third slide is hidden and the last one is empty. */
function deck(change: Partial<Deck> = {}): Deck {
  const text = (n: number, body: string, more: Partial<Slide> = {}): Slide => ({ id: ID(n), kind: "text", body, quote: "", size: null, band: "center", ...more } as Slide);
  return {
    version: 1,
    format: "4:5",
    photo: null,
    library: [],
    accent: "amber",
    style: DEFAULT_DECK_STYLE,
    bodySize: 34,
    source: "",
    caption: "",
    slides: [{ id: ID(1), kind: "cover", title: "Noční vlak", subtitle: "" }, text(2, BODY), text(3, BODY, { hidden: true }), text(4, BODY), text(5, "")],
    ...change,
  };
}

const UPLOAD: Photo = { kind: "upload", path: `${ID(7)}/${ID(8)}/${ID(9)}.jpg`, focus: { x: 0.5, y: 0.5 } };
const PEXELS_FILE = "https://images.pexels.com/photos/1234/pexels-photo-1234.jpeg";
const PEXELS: Photo = { kind: "pexels", id: 1234, src: PEXELS_FILE, page: "https://www.pexels.com/photo/les-1234/", photographer: "", alt: "", focus: { x: 0.5, y: 0.5 } };

/** A renderer with fonts and photos ready; `photos` is there for checks that read what lies under the logo. */
const ready = { measureFor: metricsMeasureFor, fontsReady: () => true, failedPhotos: new Set<string>(), photos: new Map() };
const visible = (value: Deck) => value.slides.filter((slide) => !slide.hidden);

describe("checkDeck", () => {
  it("numbers a slide as the strip does, hidden slides counted", () => {
    const value = deck();
    const issues = checkDeck(value, visible(value), ready, t);
    // The empty slide is the fifth thumbnail and the fourth picture of the download.
    expect(issues).toEqual([{ level: "error", text: `Slide 5: ${t.editor.warnings.empty}`, slideId: ID(5) }]);
  });

  it("reports every chosen slide whose photo failed to load as an error", () => {
    const value = deck({ photo: PEXELS });
    value.slides[3] = { ...value.slides[3], photo: UPLOAD };
    const chosen = value.slides.slice(0, 4).filter((slide) => !slide.hidden);
    const failed = checkDeck(value, chosen, { ...ready, failedPhotos: new Set([photoKey(UPLOAD)]) }, t);
    expect(failed).toEqual([{ level: "error", text: `Slide 4: ${t.exporter.photoFailed}`, slideId: ID(4) }]);
    // The carousel's own photo is on the cover and on slide 2; the hidden slide 3 is not downloaded.
    const shared = checkDeck(value, chosen, { ...ready, failedPhotos: new Set([photoKey(PEXELS)]) }, t);
    expect(shared.map((issue) => issue.slideId)).toEqual([ID(1), ID(2)]);
    expect(checkDeck(value, chosen, ready, t)).toEqual([]);
  });

  it("knows a failed photo before the fonts are in", () => {
    const value = deck({ photo: PEXELS });
    const issues = checkDeck(value, [value.slides[1]], { ...ready, measureFor: null, fontsReady: () => false, failedPhotos: new Set([photoKey(PEXELS)]) }, t);
    expect(issues).toEqual([{ level: "error", text: `Slide 2: ${t.exporter.photoFailed}`, slideId: ID(2) }]);
  });
});

describe("slidesMissingPhoto", () => {
  it("lists the slides that would be drawn without their photo", () => {
    const value = deck({ photo: PEXELS });
    value.slides[1] = { ...value.slides[1], photo: UPLOAD };
    value.slides[3] = { ...value.slides[3], photo: null };
    const ids = (photos: string[]) => slidesMissingPhoto(value, value.slides, new Set(photos)).map((slide) => slide.id);
    expect(ids([])).toEqual([ID(1), ID(2), ID(3), ID(5)]);
    expect(ids([photoKey(PEXELS)])).toEqual([ID(2)]);
    expect(ids([photoKey(PEXELS), photoKey(UPLOAD)])).toEqual([]);
  });

  it("never lists a closing slide whose background draws no photo", () => {
    const closing = newClosingSlide("Dostupná na všech platformách");
    const value = { ...deck({ photo: PEXELS }), slides: [...deck().slides, closing] };
    expect(closing.background.kind).toBe("generated");
    expect(slidesMissingPhoto(value, [closing], new Set())).toEqual([]);
    // Under the photo background it draws the carousel photo, which then has to be there.
    const photoBackground = { ...closing, background: { ...closing.background, kind: "photo" as const } };
    expect(slidesMissingPhoto({ ...value, slides: [...deck().slides, photoBackground] }, [photoBackground], new Set())).toEqual([photoBackground]);
  });

  it("numbers slides by their place among all slides", () => {
    expect([...slideNumbers(deck())]).toEqual([[ID(1), 1], [ID(2), 2], [ID(3), 3], [ID(4), 4], [ID(5), 5]]);
  });
});

describe("PhotoCache", () => {
  /** A cache whose loader counts its calls and fails while `online` is false, on a clock the test moves. */
  function setup() {
    const state = { online: false, time: 0, loads: 0, changes: 0 };
    const cache = new PhotoCache(async () => {
      state.loads += 1;
      if (!state.online) throw new Error("offline");
      return {} as PhotoImage;
    }, () => state.time);
    const download = async () => new Blob();
    const changed = () => { state.changes += 1; };
    return { state, cache, ensure: () => cache.ensure([UPLOAD, null, undefined], download, changed), retry: () => cache.retry([UPLOAD], download, changed) };
  }
  const key = photoKey(UPLOAD);

  it("leaves a failed photo alone for half a minute and reports the failure once", async () => {
    const { state, cache, ensure } = setup();
    await ensure();
    expect(state).toMatchObject({ loads: 1, changes: 1 });
    expect(cache.failed.has(key)).toBe(true);

    // The carousel is edited again and again: nothing is requested and nothing redraws.
    state.time = PHOTO_RETRY_MS - 1;
    await ensure();
    await ensure();
    expect(state).toMatchObject({ loads: 1, changes: 1 });

    // Due again: one more request, and a failure that only repeats still redraws nothing.
    state.time = PHOTO_RETRY_MS;
    await ensure();
    expect(state).toMatchObject({ loads: 2, changes: 1 });
    expect(cache.failed.has(key)).toBe(true);

    state.online = true;
    state.time = 2 * PHOTO_RETRY_MS;
    await ensure();
    expect(state).toMatchObject({ loads: 3, changes: 2 });
    expect(cache.images.has(key)).toBe(true);
    expect(cache.failed.has(key)).toBe(false);
  });

  it("tries again at once when asked to", async () => {
    const { state, cache, ensure, retry } = setup();
    await ensure();
    state.time = 1_000;
    await retry();
    // The failure was forgotten, so failing again is news.
    expect(state).toMatchObject({ loads: 2, changes: 2 });
    expect(cache.failed.has(key)).toBe(true);
    state.online = true;
    await retry();
    expect(state).toMatchObject({ loads: 3, changes: 3 });
    expect(cache.images.has(key)).toBe(true);
    expect(cache.failed.has(key)).toBe(false);
    // A loaded photo is never asked for again.
    await retry();
    await ensure();
    expect(state.loads).toBe(3);
  });

  it("loads a photo once when it is asked for twice at the same time", async () => {
    const { state, cache, ensure } = setup();
    state.online = true;
    await Promise.all([ensure(), ensure()]);
    expect(state).toMatchObject({ loads: 1, changes: 1 });
    expect(cache.images.size).toBe(1);
  });
});

describe("photo sizes", () => {
  /**
   * A cache whose loader hands back the size it was asked for, so a test sees which size sits where. While `held`
   * is set, a load waits until the test lets it go.
   */
  function setup() {
    const asked: PhotoTier[] = [];
    const state = { held: false, release: [] as Array<() => void> };
    const cache = new PhotoCache(async (_photo, _download, tier) => {
      asked.push(tier);
      if (state.held) await new Promise<void>((resolve) => { state.release.push(resolve); });
      return { tier } as unknown as PhotoImage;
    });
    const download = async () => new Blob();
    return { asked, state, cache, ensure: (tier?: PhotoTier) => cache.ensure([UPLOAD, PEXELS], download, () => undefined, tier) };
  }

  it("loads at full size unless a small copy is asked for", async () => {
    const { asked, cache, ensure } = setup();
    await ensure();
    expect(asked).toEqual(["full", "full"]);
    expect(cache.images.size).toBe(2);
    expect(cache.thumbs.size).toBe(0);
  });

  it("never puts a small copy among the photos a download draws from", async () => {
    const { asked, cache, ensure } = setup();
    await ensure("thumb");
    expect(asked).toEqual(["thumb", "thumb"]);
    expect(cache.images.size).toBe(0);
    expect(cache.thumbs.size).toBe(2);
    // A download checks the full-size photos, so slides that have only a small copy are still missing theirs.
    const value = deck({ photo: PEXELS });
    expect(slidesMissingPhoto(value, value.slides, cache.images)).toHaveLength(5);
    await ensure();
    expect(asked).toEqual(["thumb", "thumb", "full", "full"]);
    expect([...cache.images.values()]).toEqual([{ tier: "full" }, { tier: "full" }]);
    expect(slidesMissingPhoto(value, value.slides, cache.images)).toEqual([]);
  });

  it("loads no small copy for a photo that is there or on its way at full size", async () => {
    const { asked, state, cache, ensure } = setup();
    state.held = true;
    const full = ensure();
    const small = ensure("thumb");
    expect(state.release).toHaveLength(2);
    for (const release of state.release) release();
    await Promise.all([full, small]);
    await ensure("thumb");
    expect(asked).toEqual(["full", "full"]);
    expect(cache.images.size).toBe(2);
    expect(cache.thumbs.size).toBe(0);
  });

  it("does not call a photo failed when its small copy fails after the full photo arrived", async () => {
    let failSmall: () => void = () => undefined;
    const cache = new PhotoCache((_photo, _download, tier) => (tier === "full" ? Promise.resolve({} as PhotoImage) : new Promise<PhotoImage>((_resolve, reject) => { failSmall = () => reject(new Error("offline")); })));
    const download = async () => new Blob();
    let changes = 0;
    const small = cache.ensure([UPLOAD], download, () => { changes += 1; }, "thumb");
    await cache.ensure([UPLOAD], download, () => { changes += 1; });
    failSmall();
    await small;
    expect(cache.images.has(photoKey(UPLOAD))).toBe(true);
    expect(cache.failed.size).toBe(0);
    expect(changes).toBe(1);
  });

  it("draws the other size while the wanted one is not loaded", () => {
    const small = {} as PhotoImage;
    const large = {} as PhotoImage;
    const thumbs = new Map([["a", small], ["b", small]]);
    const photos = new Map([["b", large], ["c", large]]);
    const preview = eitherPhoto(photos, thumbs);
    expect([preview.get("a"), preview.get("b"), preview.get("c"), preview.get("d")]).toEqual([small, large, large, undefined]);
    const thumbnail = eitherPhoto(thumbs, photos);
    expect([thumbnail.get("a"), thumbnail.get("b"), thumbnail.get("c")]).toEqual([small, small, large]);
    expect(eitherPhoto(photos)).toBe(photos);
  });

  describe("loadPhoto", () => {
    const decoded: Array<{ source: unknown; options: unknown; args: number }> = [];
    const blob = new Blob(["fotka"]);
    class FakeImage {
      src = "";
      crossOrigin: string | null = null;
      decode() { return Promise.resolve(); }
    }

    beforeEach(() => {
      decoded.length = 0;
      vi.stubGlobal("Image", FakeImage);
      vi.stubGlobal("createImageBitmap", (...args: unknown[]) => {
        decoded.push({ source: args[0], options: args[1], args: args.length });
        return Promise.resolve({ width: 1, height: 1 });
      });
    });
    afterEach(() => vi.unstubAllGlobals());

    it("decodes an upload at its own size for the full photo and 400 px wide for a small copy", async () => {
      await loadPhoto(UPLOAD, async () => blob);
      await loadPhoto(UPLOAD, async () => blob, "full");
      // Exactly the call the studio made before small copies existed: the blob and nothing else.
      expect(decoded).toEqual([{ source: blob, options: undefined, args: 1 }, { source: blob, options: undefined, args: 1 }]);
      await loadPhoto(UPLOAD, async () => blob, "thumb");
      expect(decoded[2]).toEqual({ source: blob, options: { resizeWidth: THUMB_WIDTH, resizeQuality: "high" }, args: 2 });
      expect(THUMB_WIDTH).toBe(400);
    });

    it("asks Pexels for 2,000 px for the full photo and 400 px for a small copy", async () => {
      const download = async () => blob;
      const full = (await loadPhoto(PEXELS, download)) as unknown as FakeImage;
      expect(full.src).toBe(`${PEXELS_FILE}?auto=compress&cs=tinysrgb&w=2000`);
      expect(full.crossOrigin).toBe("anonymous");
      const small = (await loadPhoto(PEXELS, download, "thumb")) as unknown as FakeImage;
      expect(small.src).toBe(`${PEXELS_FILE}?auto=compress&cs=tinysrgb&w=400`);
      expect(decoded).toEqual([]);
    });
  });
});

describe("eachLimited", () => {
  it("runs at most three uploads at a time, keeps their order and survives one that fails", async () => {
    let running = 0;
    let most = 0;
    let settled = 0;
    const files = ["les", "jezero", "hory", "reka", "louka", "skala", "more"];
    const sent = await eachLimited(files, 3, async (name) => {
      running += 1;
      most = Math.max(most, running);
      // The first files take the longest, so they finish after later ones.
      await new Promise((resolve) => setTimeout(resolve, 12 - files.indexOf(name)));
      running -= 1;
      if (name === "hory") throw new Error("upload-failed");
      return `${name}.jpg`;
    }, () => { settled += 1; });
    expect(most).toBe(3);
    expect(settled).toBe(7);
    expect(sent).toEqual(["les.jpg", "jezero.jpg", null, "reka.jpg", "louka.jpg", "skala.jpg", "more.jpg"]);
  });

  it("does nothing for an empty list and never starts more tasks than items", async () => {
    expect(await eachLimited([], 3, async () => 1)).toEqual([]);
    let started = 0;
    expect(await eachLimited(["les"], 3, async (name) => { started += 1; return name; })).toEqual(["les"]);
    expect(started).toBe(1);
  });
});

describe("choosing slides to download", () => {
  const value = deck();
  const ticked = new Set([ID(2), ID(3), ID(5)]);

  it("fills the choice from a quick button", () => {
    expect(scopeSlideIds(value, "all", ID(2), ticked)).toEqual([ID(1), ID(2), ID(4), ID(5)]);
    // A ticked slide that is hidden is left out.
    expect(scopeSlideIds(value, "selected", ID(2), ticked)).toEqual([ID(2), ID(5)]);
    expect(scopeSlideIds(value, "current", ID(2), ticked)).toEqual([ID(2)]);
    // The slide being edited is downloaded on its own even when it is hidden.
    expect(scopeSlideIds(value, "current", ID(3), ticked)).toEqual([ID(3)]);
    expect(scopeSlideIds(value, "current", ID(9), ticked)).toEqual([]);
  });

  it("ticks and unticks one slide and never keeps a hidden one", () => {
    expect([...togglePicked(value, new Set([ID(2)]), ID(4))]).toEqual([ID(2), ID(4)]);
    expect([...togglePicked(value, new Set([ID(2), ID(4)]), ID(2))]).toEqual([ID(4)]);
    // The hidden slide came from "This slide"; a choice made by hand drops it.
    expect([...togglePicked(value, new Set([ID(3)]), ID(5))]).toEqual([ID(5)]);
    expect([...togglePicked(value, new Set([ID(2)]), ID(3))]).toEqual([ID(2)]);
  });

  it("names the ZIP after the carousel alone only when it holds every posted slide", () => {
    const all = new Set(scopeSlideIds(value, "all", ID(2), ticked));
    expect(holdsEveryVisible(value, all)).toBe(true);
    expect(holdsEveryVisible(value, togglePicked(value, all, ID(4)))).toBe(false);
    expect(holdsEveryVisible(value, new Set())).toBe(false);
    expect(archiveName("Noční vlak", 4, true)).toBe("nocni-vlak.zip");
    expect(archiveName("Noční vlak", 2, false)).toBe("nocni-vlak-2.zip");
  });
});

/**
 * The dialogs in a DOM. Canvases draw nothing here (the drawing context is a stand-in that accepts every call),
 * so these tests cover what is pressed, shown and handed over, not the pictures.
 */
describe("the dialogs in a DOM", () => {
  let root: Root;
  let host: HTMLDivElement;
  /** Names of the files the page offered for download. */
  let saved: string[];
  const patched: string[] = [];
  /** Gives the page's `navigator` the given members for one test. */
  const browser = (members: Record<string, unknown>) => {
    for (const [name, value] of Object.entries(members)) {
      Object.defineProperty(navigator, name, { configurable: true, value });
      patched.push(name);
    }
  };

  /** Lets the component's promises and timers run until `done` holds. */
  async function until(done: () => boolean) {
    for (let tries = 0; tries < 400 && !done(); tries += 1) await act(async () => { await new Promise((resolve) => setTimeout(resolve, 5)); });
    expect(done()).toBe(true);
  }
  const press = (element: HTMLElement) => act(async () => { element.click(); });
  const named = (scope: ParentNode, name: string) => [...scope.querySelectorAll<HTMLButtonElement>("button")].find((item) => (item.getAttribute("aria-label") ?? item.textContent ?? "").trim() === name);
  const button = (scope: ParentNode, name: string) => {
    const found = named(scope, name);
    if (!found) throw new Error(`no button named ${name}`);
    return found;
  };
  /** Five slides that are ready to post; the third is hidden. */
  const story = (change: Partial<Deck> = {}) => {
    const value = deck(change);
    value.slides[4] = { ...value.slides[4], body: BODY } as Slide;
    return value;
  };
  /** A photo cache whose photos load only while `online.value` is true; `loads` lists the sizes asked for. */
  function photoCache(online = { value: true }) {
    const loads: PhotoTier[] = [];
    const cache = new PhotoCache(async (_photo, _download, tier) => {
      loads.push(tier);
      if (!online.value) throw new Error("offline");
      return { width: 10, height: 10 } as unknown as PhotoImage;
    });
    return { cache, loads, online };
  }
  const download = async () => new Blob();
  /**
   * The studio's renderer over that cache, as `useStudioRenderer` builds it but with fonts taken as loaded: a new
   * object whenever a photo arrives or fails, so what is drawn from it follows.
   */
  function Studio({ cache, view }: { cache: PhotoCache; view: (renderer: StudioRenderer) => ReactElement }) {
    const [version, setVersion] = useState(0);
    const renderer = useMemo<StudioRenderer>(() => {
      const changed = () => setVersion((value) => value + 1);
      return {
        status: "ready",
        measureFor: metricsMeasureFor,
        photos: cache.images,
        thumbs: cache.thumbs,
        failedPhotos: cache.failed,
        version,
        ensure: (list, tier) => cache.ensure(list, download, changed, tier),
        retry: (list, tier) => cache.retry(list, download, changed, tier),
        fontsReady: () => true,
        ensureFonts: async () => undefined,
      };
    }, [cache, version]);
    return view(renderer);
  }

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    document.documentElement.lang = "en";
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    saved = [];
    const context = new Proxy({}, { get: () => () => undefined, set: () => true });
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((callback: BlobCallback, type?: string) => callback(new Blob(["obrazek"], { type: type ?? "image/png" })));
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) { saved.push(this.download); });
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    for (const name of patched.splice(0)) delete (navigator as unknown as Record<string, unknown>)[name];
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  describe("ExportDialog", () => {
    const box = () => document.querySelector<HTMLElement>('[data-testid="carousel-export-dialog"]')!;
    const summary = () => box().querySelector('[data-testid="carousel-export-summary"]')?.textContent;
    const alert = () => box().querySelector('[role="alert"]')?.textContent;
    async function open(value: Deck, initialScope: "all" | "selected" | "current", ticked: string[] = [], cache = photoCache().cache, onOpenChange: (open: boolean) => void = () => undefined) {
      const selected = new Set(ticked);
      const view = (renderer: StudioRenderer) => createElement(ExportDialog, { open: true, onOpenChange, deck: value, name: "Noční vlak", activeId: ID(2), selected, renderer, initialScope, onJump: () => undefined, t });
      await act(async () => { root.render(createElement(Studio, { cache, view })); });
    }

    it("starts from the ticked slides and lets a small picture change the choice", async () => {
      await open(story(), "selected", [ID(2), ID(4)]);
      const scopes = () => [e.all(4), e.selected(2), e.current].map((name) => button(box(), name).getAttribute("aria-pressed"));
      expect(scopes()).toEqual(["false", "true", "false"]);
      const thumbs = [...box().querySelectorAll<HTMLButtonElement>('[role="toolbar"] button')];
      expect(thumbs.map((item) => item.getAttribute("aria-label"))).toEqual([e.pickSlide(1), e.pickSlide(2), e.pickHidden(3), e.pickSlide(4), e.pickSlide(5)]);
      expect(thumbs.map((item) => item.getAttribute("aria-pressed"))).toEqual(["false", "true", "false", "true", "false"]);
      expect(thumbs.map((item) => item.disabled)).toEqual([false, false, true, false, false]);
      expect(summary()).toBe(e.summary(2, "PNG", "1080 × 1350", true));

      // Ticking by hand leaves no quick button pressed.
      await press(thumbs[4]);
      expect(scopes()).toEqual(["false", "false", "false"]);
      expect(summary()).toBe(e.summary(3, "PNG", "1080 × 1350", true));
      await press(thumbs[1]);
      await press(thumbs[3]);
      expect(summary()).toBe(e.summary(1, "PNG", "1080 × 1350", false));
      await press(thumbs[4]);
      expect(box().textContent).toContain(e.nothing);

      await press(button(box(), e.all(4)));
      expect(thumbs.map((item) => item.getAttribute("aria-pressed"))).toEqual(["true", "true", "false", "true", "true"]);
      expect(box().textContent).toContain(e.hiddenSkipped(1));
    });

    it("is one stop for Tab; the arrow keys move between the slides that can be ticked", async () => {
      await open(story(), "all");
      const thumbs = [...box().querySelectorAll<HTMLButtonElement>('[role="toolbar"] button')];
      const key = (from: HTMLElement, name: string) => act(async () => { from.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true })); });
      expect(thumbs.map((item) => item.tabIndex)).toEqual([0, -1, -1, -1, -1]);
      await act(async () => { thumbs[1].focus(); });
      expect(thumbs.map((item) => item.tabIndex)).toEqual([-1, 0, -1, -1, -1]);
      // The hidden third slide is skipped.
      await key(thumbs[1], "ArrowRight");
      expect(document.activeElement).toBe(thumbs[3]);
      await key(thumbs[3], "End");
      expect(document.activeElement).toBe(thumbs[4]);
      await key(thumbs[4], "ArrowRight");
      expect(document.activeElement).toBe(thumbs[4]);
      await key(thumbs[4], "Home");
      expect(document.activeElement).toBe(thumbs[0]);
    });

    it("stops with the slide numbers when a photo does not load and downloads once it does", async () => {
      const { cache, loads, online } = photoCache({ value: false });
      let closed = 0;
      await open(story({ photo: UPLOAD }), "selected", [ID(2), ID(4)], cache, () => { closed += 1; });
      expect(box().textContent).toContain(e.checkOk);
      await press(button(box(), e.download));
      await until(() => alert() !== undefined);
      expect(alert()).toBe(e.photosMissing([2, 4]));
      expect(saved).toEqual([]);
      expect(closed).toBe(0);
      // The check now names both slides. The button does not promise to download "anyway": it cannot.
      expect(box().textContent).toContain(e.checkSlide(2, e.photoFailed));
      expect(box().textContent).toContain(e.checkSlide(4, e.photoFailed));
      expect(named(box(), e.downloadAnyway)).toBeUndefined();
      expect(named(box(), e.download)).toBeDefined();

      // Try again asks for the photo at once, also within the half minute a failed photo is left alone.
      await press(button(box(), e.tryAgain));
      await until(() => loads.length === 2 && alert() !== undefined);
      expect(saved).toEqual([]);
      // Download does the same, and stops again while the photo is missing.
      await press(button(box(), e.download));
      await until(() => loads.length === 3 && alert() !== undefined);
      expect(saved).toEqual([]);

      online.value = true;
      await press(button(box(), e.tryAgain));
      await until(() => saved.length === 1);
      expect(saved).toEqual(["nocni-vlak-2.zip"]);
      expect(loads).toEqual(["full", "full", "full", "full"]);
      expect(closed).toBe(1);
    });

    it("still offers Download anyway past a problem it can draw, such as an empty slide", async () => {
      // The fifth slide of the plain deck has no text.
      await open(deck(), "all");
      expect(box().textContent).toContain(e.checkSlide(5, t.editor.warnings.empty));
      await press(button(box(), e.downloadAnyway));
      await until(() => saved.length === 1);
      expect(saved).toEqual(["nocni-vlak.zip"]);
    });

    it("names the whole carousel's ZIP after it and gives one slide as a picture", async () => {
      await open(story(), "all");
      await press(button(box(), e.download));
      await until(() => saved.length === 1);
      await press(button(box(), e.current));
      await press(button(box(), e.download));
      await until(() => saved.length === 2);
      expect(saved).toEqual(["nocni-vlak.zip", "nocni-vlak-02.png"]);
    });

    it("hands the clipboard a promise inside the click and shares on a second press", async () => {
      const written: unknown[] = [];
      const shared: File[][] = [];
      class Item {
        constructor(readonly parts: Record<string, unknown>) {}
      }
      vi.stubGlobal("ClipboardItem", Item);
      browser({
        clipboard: { write: async (items: Item[]) => { written.push(items[0].parts["image/png"]); await items[0].parts["image/png"]; } },
        canShare: () => true,
        share: async (data: { files: File[] }) => { shared.push(data.files); },
      });
      await open(story(), "current");

      const copy = button(box(), e.copy);
      act(() => { copy.click(); });
      // Still inside the click, before any slide is drawn.
      expect(written).toHaveLength(1);
      expect(written[0]).toBeInstanceOf(Promise);
      await until(() => box().textContent!.includes(e.copied));
      expect(await written[0]).toBeInstanceOf(Blob);

      await press(button(box(), e.all(4)));
      await press(button(box(), e.share));
      await until(() => named(box(), e.shareReady(4)) !== undefined);
      // Drawing alone shares nothing; the button that does has the focus.
      expect(shared).toEqual([]);
      const ready = button(box(), e.shareReady(4));
      expect(document.activeElement).toBe(ready);
      expect(box().textContent).toContain(e.shareHelp);
      act(() => { ready.click(); });
      expect(shared).toHaveLength(1);
      expect(shared[0].map((file) => file.name)).toEqual(["nocni-vlak-01.png", "nocni-vlak-02.png", "nocni-vlak-03.png", "nocni-vlak-04.png"]);

      // Another choice withdraws the pictures drawn for the old one.
      await press(button(box(), e.current));
      expect(named(box(), e.shareReady(4))).toBeUndefined();
      expect(named(box(), e.share)).toBeDefined();
    });
  });

  describe("PhotoDialog", () => {
    it("uploads three files at a time, counts them and stays open meanwhile", async () => {
      vi.stubGlobal("createImageBitmap", async () => ({ width: 100, height: 80, close: () => undefined }));
      const p = t.photo;
      let running = 0;
      let most = 0;
      let calls = 0;
      const release: Array<() => void> = [];
      const store = {
        upload: async (): Promise<Photo> => {
          calls += 1;
          const call = calls;
          running += 1;
          most = Math.max(most, running);
          await new Promise<void>((resolve) => { release.push(resolve); });
          running -= 1;
          if (call === 4) throw new Error("upload-failed");
          return { kind: "upload", path: `${ID(7)}/${ID(8)}/00000000-0000-4000-8000-00000000001${call}.jpg`, focus: { x: 0.5, y: 0.5 } };
        },
      } as unknown as CarouselStore;
      const added: Photo[][] = [];
      let closed = 0;
      await act(async () => {
        root.render(createElement(PhotoDialog, { open: true, onOpenChange: () => { closed += 1; }, onAdd: (photos: Photo[]) => { added.push(photos); }, store, carouselId: ID(8), added: new Set<string>() }));
      });
      const box = () => document.querySelector<HTMLElement>('[data-testid="carousel-photo-dialog"]')!;
      const input = box().querySelector<HTMLInputElement>('input[type="file"]')!;
      Object.defineProperty(input, "files", { configurable: true, value: Array.from({ length: 7 }, (_, index) => new File(["fotka"], `les-${index}.jpg`, { type: "image/jpeg" })) });
      await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
      await until(() => release.length === 3);
      expect(button(box(), p.uploadingCount(0, 7)).disabled).toBe(true);
      expect(button(box(), p.done).disabled).toBe(true);
      expect(box().querySelector('[role="status"]')).toBeNull();

      // Neither Escape nor the close button ends the dialog while files are on their way.
      await act(async () => { box().dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
      await press(button(box(), "Close"));
      expect(closed).toBe(0);

      for (let sent = 0; sent < 7; sent += 1) {
        await until(() => release.length > sent);
        await act(async () => { release[sent](); });
        if (sent === 1) await until(() => named(box(), p.uploadingCount(2, 7)) !== undefined);
      }
      await until(() => added.length === 1);
      expect(most).toBe(3);
      // The photos join together, in the order the files were picked; the fourth file failed.
      expect(added[0].map((photo) => (photo.kind === "upload" ? photo.path.slice(-6) : ""))).toEqual(["11.jpg", "12.jpg", "13.jpg", "15.jpg", "16.jpg", "17.jpg"]);
      expect(box().querySelector('[role="status"]')!.textContent).toBe(p.uploadedCount(6));
      expect(box().querySelector('[role="alert"]')!.textContent).toBe(p.uploadSomeFailed(1));
      expect(button(box(), p.upload).disabled).toBe(false);
      await press(button(box(), p.done));
      expect(closed).toBe(1);
    });
  });

  describe("PhotoLibrary", () => {
    it("asks for small copies of the carousel's photos and loads a failed slide photo again on Try again", async () => {
      const { cache, loads, online } = photoCache({ value: false });
      const value = story({ photo: UPLOAD, library: [UPLOAD, PEXELS] });
      await cache.ensure([UPLOAD], download, () => undefined);
      expect(cache.failed.has(photoKey(UPLOAD))).toBe(true);
      online.value = true;
      const view = (renderer: StudioRenderer) => createElement(PhotoLibrary, { deck: value, slide: value.slides[1], selected: [], onChange: () => undefined, onUploaded: () => undefined, store: {} as CarouselStore, renderer, carouselId: ID(8), t });
      await act(async () => { root.render(createElement(Studio, { cache, view })); });
      // The tiles want small copies; the photo that just failed is left alone.
      await until(() => cache.thumbs.size === 1);
      expect(loads).toEqual(["full", "thumb"]);
      expect(host.querySelector('[role="alert"]')!.textContent).toBe(t.photo.loadFailed);
      await press(button(host, t.photo.tryAgain));
      await until(() => cache.images.size === 1);
      expect(loads).toEqual(["full", "thumb", "full"]);
      expect(cache.failed.size).toBe(0);
      // The photo is there, so the alert and its button are gone.
      await until(() => host.querySelector('[role="alert"]') === null);
      expect(named(host, t.photo.tryAgain)).toBeUndefined();
    });
  });
});
