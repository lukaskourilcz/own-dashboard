import { describe, expect, it } from "vitest";
import { checkDeck } from "@/components/text-carousels/export-dialog";
import { PHOTO_RETRY_MS, PhotoCache } from "@/components/text-carousels/use-studio-renderer";
import { textCarousels } from "@/lib/i18n/sections/text-carousels";
import { archiveName, eachLimited, photoKey, type PhotoImage } from "@/lib/text-carousels/canvas";
import { metricsMeasureFor } from "@/lib/text-carousels/metrics";
import { DEFAULT_DECK_STYLE, type Deck, type Photo, type Slide } from "@/lib/text-carousels/model";
import { holdsEveryVisible, scopeSlideIds, slideNumbers, slidesMissingPhoto, togglePicked } from "@/lib/text-carousels/photo-edits";

const t = textCarousels.en;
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
const PEXELS: Photo = { kind: "pexels", id: 1234, src: "https://images.pexels.com/photos/1234/pexels-photo-1234.jpeg", page: "https://www.pexels.com/photo/les-1234/", photographer: "", alt: "", focus: { x: 0.5, y: 0.5 } };

const ready = { measureFor: metricsMeasureFor, fontsReady: () => true, failedPhotos: new Set<string>() };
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
    const issues = checkDeck(value, [value.slides[1]], { measureFor: null, fontsReady: () => false, failedPhotos: new Set([photoKey(PEXELS)]) }, t);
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
