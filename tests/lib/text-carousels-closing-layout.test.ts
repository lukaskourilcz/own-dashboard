import { describe, expect, it } from "vitest";
import { demoCarousel } from "@/lib/demo/text-carousel-demo";
import { drawSlide, type PhotoImage } from "@/lib/text-carousels/canvas";
import { contrast, mix, NEAR_BLACK, WHITE } from "@/lib/text-carousels/color";
import { colorAt } from "@/lib/text-carousels/closing-background";
import { CLOSING, layoutClosing, layoutSlide, type DrawOp, type SlideLayout, type SlideWarning } from "@/lib/text-carousels/layout";
import { applyLook, LOOK_PRESETS } from "@/lib/text-carousels/looks";
import { metricsMeasureFor } from "@/lib/text-carousels/metrics";
import { pictureKey, type ClosingSlide, type Deck, type Format, type Logo, type Picture } from "@/lib/text-carousels/model";

/** The closing slide's layout in every format and state, and how its pictures are drawn. Pictures are made-up paths. */
const OWNER = "0b9d6c1e-52a7-4c1f-9a3e-7d5f2b8c4e10";
const CAROUSEL = "5d2f8a41-7c36-4e9b-a1d0-3b6c9e7f2a48";
const file = (name: string, ext = "png") => `${OWNER}/${CAROUSEL}/${name}.${ext}`;

const BOOK: Picture = { path: file("11111111-1111-4111-8111-111111111111", "jpg"), width: 600, height: 900 };
const CUTOUT: Picture = { path: file("22222222-2222-4222-8222-222222222222"), width: 640, height: 900, alpha: true };

type Shadow = { color: unknown; blur: unknown; offsetX: unknown; offsetY: unknown };
type Drawn = { name: string; args: unknown[]; alpha: unknown; fill: unknown; stroke: unknown; lineWidth: unknown; shadow: Shadow; clipped: boolean };

/**
 * A 2D context that draws nothing and writes down every call with the state at that moment: opacity, fill and
 * stroke, the shadow and whether a clip is set. Unlike a plain recorder it keeps a save and restore stack, so a
 * shadow set between save and restore is gone afterwards, as in a browser.
 */
function stackContext(): { context: CanvasRenderingContext2D; calls: Drawn[] } {
  const calls: Drawn[] = [];
  const fresh = { globalAlpha: 1, fillStyle: "#000000", strokeStyle: "#000000", lineWidth: 1, shadowColor: "rgba(0, 0, 0, 0)", shadowBlur: 0, shadowOffsetX: 0, shadowOffsetY: 0, clipped: false };
  let state: Record<string, unknown> = { ...fresh };
  const stack: Array<Record<string, unknown>> = [];
  const own: Record<string, unknown> = {
    save: () => stack.push({ ...state }),
    restore: () => {
      state = stack.pop() ?? state;
    },
    clip: () => {
      state.clipped = true;
      calls.push(record("clip", []));
    },
  };
  const record = (name: string, args: unknown[]): Drawn => ({
    name,
    args,
    alpha: state.globalAlpha,
    fill: state.fillStyle,
    stroke: state.strokeStyle,
    lineWidth: state.lineWidth,
    shadow: { color: state.shadowColor, blur: state.shadowBlur, offsetX: state.shadowOffsetX, offsetY: state.shadowOffsetY },
    clipped: state.clipped === true,
  });
  const context = new Proxy(own, {
    get: (_target, name: string) => (name in own ? own[name] : name in state ? state[name] : (...args: unknown[]) => { calls.push(record(name, args)); }),
    set: (_target, name: string, value: unknown) => {
      state[name] = value;
      return true;
    },
  });
  return { context: context as unknown as CanvasRenderingContext2D, calls };
}

/** No shadow is set: transparent colour, or no blur and no offset. */
const unshadowed = (shadow: Shadow) => shadow.color === "rgba(0, 0, 0, 0)" || shadow.color === "transparent" || (shadow.blur === 0 && shadow.offsetY === 0);

const GROUND: DrawOp = { kind: "photo", photo: null, ground: "#24222f" };
const layoutOf = (...ops: DrawOp[]): SlideLayout => ({ width: 1080, height: 1350, ops: [GROUND, ...ops], warnings: [] });
const AFTER: DrawOp = { kind: "text", text: "Dostupná na všech platformách", x: 540, y: 900, font: { family: "figtree", weight: 800, size: 44 }, color: "#ffffff", align: "center" };
const bitmap = (picture: Picture) => ({ width: picture.width, height: picture.height }) as unknown as PhotoImage;
const loaded = (...pictures: Picture[]) => new Map(pictures.map((picture) => [pictureKey(picture), bitmap(picture)]));

describe("drawing a cover", () => {
  const cover: DrawOp = { kind: "image", picture: BOOK, x: 108, y: 275, w: 371, h: 556, radius: 12, shadow: { color: "rgba(0,0,0,0.5)", blur: 40, offsetY: 16 }, edge: null, placeholder: "#ffffff" };

  it("draws an opaque cover once, clipped to its rounded box, over the shadow its box casts", () => {
    const { context, calls } = stackContext();
    drawSlide(context, layoutOf(cover, AFTER), loaded(BOOK), 2);
    const images = calls.filter((call) => call.name === "drawImage");
    expect(images).toHaveLength(1);
    expect(images[0].args.slice(1)).toEqual([108, 275, 371, 556]);
    expect(images[0].clipped).toBe(true);
    expect(unshadowed(images[0].shadow)).toBe(true);
    // The shadow comes from the box alone, scaled to the device pixels, and is filled before the picture.
    const casts = calls.filter((call) => call.name === "fill");
    expect(casts).toHaveLength(1);
    expect(casts[0].shadow).toEqual({ color: "rgba(0,0,0,0.5)", blur: 80, offsetX: 0, offsetY: 32 });
    expect(calls.indexOf(casts[0])).toBeLessThan(calls.indexOf(images[0]));
    expect(calls.filter((call) => call.name === "roundRect").map((call) => call.args)).toEqual([[108, 275, 371, 556, 12], [108, 275, 371, 556, 12]]);
    // Nothing drawn after the cover gets its shadow or its clip.
    const text = calls.find((call) => call.name === "fillText")!;
    expect(unshadowed(text.shadow)).toBe(true);
    expect(text.clipped).toBe(false);
    expect(calls.some((call) => call.name === "stroke")).toBe(false);
  });

  it("draws the edge line just inside the box when the layout asks for one", () => {
    const { context, calls } = stackContext();
    drawSlide(context, layoutOf({ ...cover, edge: "rgba(0,0,0,0.12)" }), loaded(BOOK));
    const strokes = calls.filter((call) => call.name === "stroke");
    expect(strokes).toHaveLength(1);
    expect(strokes[0]).toMatchObject({ stroke: "rgba(0,0,0,0.12)", lineWidth: 2, clipped: false });
    expect(unshadowed(strokes[0].shadow)).toBe(true);
    expect(calls.filter((call) => call.name === "roundRect").at(-1)?.args).toEqual([109, 276, 369, 554, 11]);
  });

  it("draws a see-through cover exactly once, with a shadow that follows its shape and no box", () => {
    const { context, calls } = stackContext();
    const cutout: DrawOp = { ...cover, picture: CUTOUT, w: 395, radius: 0, edge: null };
    drawSlide(context, layoutOf(cutout, AFTER), loaded(CUTOUT), 1);
    const images = calls.filter((call) => call.name === "drawImage");
    expect(images).toHaveLength(1);
    expect(images[0].args.slice(1)).toEqual([108, 275, 395, 556]);
    expect(images[0].shadow).toEqual({ color: "rgba(0,0,0,0.5)", blur: 40, offsetX: 0, offsetY: 16 });
    expect(images[0].clipped).toBe(false);
    expect(calls.some((call) => ["fill", "stroke", "clip", "roundRect"].includes(call.name))).toBe(false);
    expect(unshadowed(calls.find((call) => call.name === "fillText")!.shadow)).toBe(true);
  });

  it("draws a logo file without a shadow, a clip or an edge", () => {
    const { context, calls } = stackContext();
    const logo: Picture = { path: file("33333333-3333-4333-8333-333333333333"), width: 400, height: 120, alpha: true };
    drawSlide(context, layoutOf({ kind: "image", picture: logo, x: 300, y: 1000, w: 168, h: 50, radius: 0, shadow: null, edge: null, placeholder: "#111111" }), loaded(logo));
    const images = calls.filter((call) => call.name === "drawImage");
    expect(images.map((call) => call.args.slice(1))).toEqual([[300, 1000, 168, 50]]);
    expect(unshadowed(images[0].shadow)).toBe(true);
  });

  it("fills only the faint placeholder while the picture is not loaded", () => {
    const { context, calls } = stackContext();
    drawSlide(context, layoutOf(cover, AFTER), new Map(), 2);
    expect(calls.some((call) => call.name === "drawImage")).toBe(false);
    const fills = calls.filter((call) => call.name === "fill");
    expect(fills).toHaveLength(1);
    expect(fills[0]).toMatchObject({ alpha: 0.12, fill: "#ffffff" });
    expect(unshadowed(fills[0].shadow)).toBe(true);
  });
});

const measureFor = metricsMeasureFor;
const FORMATS = ["4:5", "3:4", "1:1"] as const;
const AUDIOBOOK: Picture = { path: file("44444444-4444-4444-8444-444444444444", "jpg"), width: 900, height: 900 };
const LOGO: Picture = { path: file("55555555-5555-4555-8555-555555555555"), width: 400, height: 120, alpha: true };
const WIDE: Picture = { path: file("66666666-6666-4666-8666-666666666666"), width: 600, height: 100, alpha: true };
const FOUR: Logo[] = [{ name: "Kosmas" }, { name: "Luxor" }, { name: "Martinus" }, { name: "Alza" }];
const TWELVE: Logo[] = ["Audiolibrix", "Audioteka", "Palmknihy", "Kosmas", "Knihy Dobrovský", "Luxor", "Martinus", "Alza", "Spotify", "Google Play Knihy", "Apple Books", "BookBeat"].map((name) => ({ name }));
const LONG_HEADING = "Kniha i audiokniha o nočním vlaku";
const LONG_CAPTION = "Dostupná na všech platformách, v knihkupectvích i v aplikacích pro poslech";

/** A closing slide in its start state: the line under the covers, both covers and four shops by name. */
function closing(change: Partial<ClosingSlide> = {}): ClosingSlide {
  return {
    id: "9f1d2c3b-4a59-4e68-9d7c-8b6a5f4e3d21",
    kind: "closing",
    heading: "",
    caption: "Dostupná na všech platformách",
    book: BOOK,
    audiobook: AUDIOBOOK,
    logos: FOUR,
    plates: true,
    background: { kind: "generated", style: "glow", palette: [], variant: 0 },
    ...change,
  };
}

function deckWith(slide: ClosingSlide, format: Format = "4:5", change: (deck: Deck) => Deck = (deck) => deck): Deck {
  const deck = demoCarousel().deck;
  return change({ ...deck, format, slides: [...deck.slides, slide] });
}

const lay = (slide: ClosingSlide, format: Format = "4:5", change?: (deck: Deck) => Deck) => layoutClosing(slide, deckWith(slide, format, change), measureFor);
type ImageOp = Extract<DrawOp, { kind: "image" }>;
type TextOp = Extract<DrawOp, { kind: "text" }>;
type RectOp = Extract<DrawOp, { kind: "rect" }>;
const images = (layout: SlideLayout) => layout.ops.filter((op): op is ImageOp => op.kind === "image");
const texts = (layout: SlideLayout) => layout.ops.filter((op): op is TextOp => op.kind === "text");
const rects = (layout: SlideLayout) => layout.ops.filter((op): op is RectOp => op.kind === "rect");
const plates = (layout: SlideLayout) => rects(layout).filter((op) => op.color === "#ffffff");
const hairlines = (layout: SlideLayout) => rects(layout).filter((op) => op.color === "#000000" && op.alpha === 0.12);
const covers = (layout: SlideLayout) => images(layout).filter((op) => op.picture.path !== LOGO.path && op.picture.path !== WIDE.path);
const textWidth = (op: TextOp) => measureFor(op.font)(op.text);
const kinds = (warnings: SlideWarning[]) => warnings.map((warning) => warning.kind);

/** The states of the spec's table, as slides. */
const STATES: Array<[string, ClosingSlide]> = [
  ["start", closing()],
  ["full", closing({ heading: "Noční vlak", logos: [{ name: "Obchod A", picture: LOGO }, ...FOUR.slice(1)] })],
  ["worst", closing({ heading: LONG_HEADING, caption: LONG_CAPTION, logos: TWELVE })],
  ["book only", closing({ heading: "Noční vlak", audiobook: null })],
  ["audiobook only", closing({ heading: "Noční vlak", book: null })],
  ["no covers", closing({ book: null, audiobook: null })],
  ["no logos", closing({ heading: "Noční vlak", logos: [] })],
  ["nothing but covers", closing({ caption: "", logos: [] })],
  ["plates off", closing({ plates: false, logos: [{ name: "Obchod A", picture: LOGO }, ...FOUR.slice(1)] })],
  ["see-through book", closing({ book: CUTOUT })],
  ["odd shapes", closing({ book: { ...BOOK, width: 1200, height: 600 }, audiobook: { ...AUDIOBOOK, width: 300, height: 900 } })],
  ["wide logos", closing({ logos: Array.from({ length: 12 }, (_, index) => ({ name: `Obchod ${index}`, picture: WIDE })) })],
  ["three-line heading", closing({ heading: "Kniha i audiokniha o nočním vlaku, zasněžené stanici a výpravčím s lucernou" })],
];

describe("the closing slide's layout in every format and state", () => {
  it("keeps covers, plates, hairlines and text inside the margins and clear of the handle", () => {
    for (const format of FORMATS) {
      const { top, bottom, cap } = CLOSING.formats[format];
      for (const [name, slide] of STATES) {
        const layout = lay(slide, format);
        const label = `${format} ${name}`;
        const boxes = [...images(layout), ...plates(layout), ...hairlines(layout), ...(layout.slots ?? [])];
        for (const box of boxes) {
          expect(box.x, label).toBeGreaterThanOrEqual(72 - 1e-6);
          expect(box.x + box.w, label).toBeLessThanOrEqual(1008 + 1e-6);
          expect(box.y, label).toBeGreaterThanOrEqual(top - 1e-6);
          expect(box.y + box.h, label).toBeLessThanOrEqual(bottom + 1e-6);
        }
        for (const op of texts(layout)) {
          const width = textWidth(op);
          expect(op.x - width / 2, `${label} ${op.text}`).toBeGreaterThanOrEqual(72 - 1);
          expect(op.x + width / 2, `${label} ${op.text}`).toBeLessThanOrEqual(1008 + 1);
          expect(op.y - 0.7 * op.font.size, `${label} ${op.text}`).toBeGreaterThanOrEqual(top - 1);
          expect(op.y + 0.2 * op.font.size, `${label} ${op.text}`).toBeLessThanOrEqual(bottom + 1);
        }
        // The covers, or their boxes, stay large: at least 0.6 of the cap. A 2:1 book is held by the width instead.
        const tallest = Math.max(...[...covers(layout), ...(layout.slots ?? [])].map((box) => box.h));
        if (name !== "odd shapes") expect(tallest, label).toBeGreaterThanOrEqual(0.6 * cap);
      }
    }
  });

  it("stands the covers on one line, the gap apart and centred as a pair", () => {
    for (const format of FORMATS) {
      const layout = lay(closing({ heading: "Noční vlak" }), format);
      const [book, audiobook] = covers(layout);
      expect(book.y + book.h, format).toBe(audiobook.y + audiobook.h);
      expect(audiobook.x - (book.x + book.w), format).toBe(CLOSING.formats[format].coverGap);
      expect(Math.abs(book.x - (1080 - audiobook.x - audiobook.w)), format).toBeLessThanOrEqual(1);
      expect(Math.abs(audiobook.h - 0.8 * book.h), format).toBeLessThanOrEqual(0.5);
    }
  });

  it("matches the spec's start state within 2 px", () => {
    const expected: Record<Format, { book: number[]; audiobook: number[]; caption: [number, number]; logos: [number, number]; size: number }> = {
      "4:5": { book: [108, 275, 371, 556], audiobook: [527, 386, 445, 445], caption: [887, 940], logos: [980, 1064], size: 84 },
      "3:4": { book: [108, 309, 371, 556], audiobook: [527, 420, 445, 445], caption: [929, 982], logos: [1030, 1114], size: 84 },
      "1:1": { book: [168, 217, 320, 480], audiobook: [528, 313, 384, 384], caption: [737, 783], logos: [815, 887], size: 72 },
    };
    for (const format of FORMATS) {
      const layout = lay(closing(), format);
      const want = expected[format];
      const [book, audiobook] = covers(layout);
      const near = (got: number[], wanted: number[]) => got.every((value, index) => Math.abs(value - wanted[index]) <= 2);
      expect(near([book.x, book.y, book.w, book.h], want.book), `${format} book ${[book.x, book.y, book.w, book.h]}`).toBe(true);
      expect(near([audiobook.x, audiobook.y, audiobook.w, audiobook.h], want.audiobook), `${format} audiobook`).toBe(true);
      const [line] = texts(layout);
      const box = line.font.size * CLOSING.captionLineHeight;
      const lineTop = line.y - box / 2 - 0.35 * line.font.size;
      expect(near([lineTop, lineTop + box], want.caption), `${format} caption ${lineTop}`).toBe(true);
      const rows = plates(layout);
      expect(new Set(rows.map((plate) => plate.y)).size, format).toBe(1);
      expect(near([rows[0].y, rows[0].y + rows[0].h], want.logos), `${format} logos ${rows[0].y}`).toBe(true);
      expect(rows[0].h, format).toBe(want.size);
      expect(layout.warnings, format).toEqual([]);
    }
  });

  it("draws one cover larger when the other is missing, and says which one is missing", () => {
    const book = lay(closing({ heading: "Noční vlak", audiobook: null }));
    expect(covers(book).map((op) => [op.w, op.h])).toEqual([[427, 640]]);
    expect(covers(book)[0].x).toBe(327);
    expect(book.warnings).toEqual([{ kind: "cover-missing", cover: "audiobook" }]);
    const audiobook = lay(closing({ heading: "Noční vlak", book: null }));
    expect(covers(audiobook).map((op) => [op.w, op.h])).toEqual([[544, 544]]);
    expect(audiobook.warnings).toEqual([{ kind: "cover-missing", cover: "book" }]);
    expect(book.slots).toBeUndefined();
  });

  it("shows boxes where the covers go, and draws no picture, when there is none", () => {
    for (const format of FORMATS) {
      const layout = lay(closing({ book: null, audiobook: null }), format);
      expect(layout.warnings, format).toEqual([{ kind: "covers-missing" }]);
      expect(images(layout).filter((op) => op.picture.path !== LOGO.path), format).toEqual([]);
      expect(layout.slots?.map((slot) => slot.part), format).toEqual(["book", "audiobook"]);
      // The boxes take the place a 2:3 book and a square audiobook would.
      const full = lay(closing({ book: { ...BOOK, width: 600, height: 900 }, audiobook: AUDIOBOOK }), format);
      expect(layout.slots?.map((slot) => [slot.x, slot.y, slot.w, slot.h]), format).toEqual(covers(full).map((op) => [op.x, op.y, op.w, op.h]));
    }
  });

  it("warns when the heading or the line takes more than two lines, and draws two", () => {
    const heading = lay(STATES.find(([name]) => name === "three-line heading")![1]);
    expect(heading.warnings).toEqual([{ kind: "too-long", part: "heading" }]);
    expect(texts(heading).filter((op) => op.font.family === "figtree" && op.font.weight === 900)).toHaveLength(2);
    const caption = lay(closing({ caption: "Dostupná na všech platformách, v knihkupectvích, v aplikacích pro poslech, ve čtečkách i v knihovnách po celé republice" }));
    expect(caption.warnings).toEqual([{ kind: "too-long", part: "caption" }]);
    // The line is drawn at its smallest size; the names on the plates are larger. A slide saved before the line
    // under the logos keeps its line under the covers at that line's sizes.
    expect(texts(caption).filter((op) => op.font.weight === 800 && op.font.size === CLOSING.formats["4:5"].footer.min)).toHaveLength(2);
    // Two lines are fine.
    expect(lay(closing({ heading: LONG_HEADING, caption: LONG_CAPTION })).warnings).toEqual([]);
  });

  it("warns when the logos take more than three rows, and draws three", () => {
    const wide = STATES.find(([name]) => name === "wide logos")![1];
    const crowded = lay(wide, "4:5");
    expect(crowded.warnings).toEqual([{ kind: "too-long", part: "logos" }]);
    expect(new Set(plates(crowded).map((plate) => plate.y)).size).toBe(3);
    expect(plates(crowded)[0].h).toBe(CLOSING.formats["4:5"].logos.min);
    expect(lay(wide, "3:4").warnings).toEqual([{ kind: "too-long", part: "logos" }]);
    // Twelve names fit: two rows where they can, three at the smallest size otherwise.
    for (const format of FORMATS) expect(kinds(lay(closing({ logos: TWELVE }), format).warnings), format).not.toContain("too-long");
  });

  it("notes a cover that will look soft, with the height to upload it at", () => {
    const layout = lay(closing({ book: { ...BOOK, width: 200, height: 300 } }));
    const [book] = covers(layout);
    expect(layout.warnings).toEqual([{ kind: "soft", cover: "book", height: Math.ceil(book.h) }]);
    expect(lay(closing({ book: { ...BOOK, width: 400, height: 600 } })).warnings).toEqual([]);
  });

  it("draws each logo file whole on its white plate and each name on its own", () => {
    const layout = lay(closing({ logos: [{ name: "Obchod A", picture: LOGO }, { name: "Aplikace B" }] }));
    const [plate] = plates(layout);
    const logo = images(layout).find((op) => op.picture.path === LOGO.path)!;
    expect(logo.h).toBeCloseTo(0.6 * plate.h, 6);
    expect(logo.w / logo.h).toBeCloseTo(400 / 120, 6);
    expect(logo.x + logo.w / 2).toBeCloseTo(plate.x + plate.w / 2, 6);
    expect(logo).toMatchObject({ radius: 0, shadow: null, edge: null });
    expect(plate.radius).toBe(plate.h / 4);
    const name = texts(layout).find((op) => op.text === "Aplikace B")!;
    expect(name.color).toBe(NEAR_BLACK);
    expect(name.font.size).toBe(Math.round(0.4 * plate.h));
    // A wide logo is held to 4.5 plate heights.
    const wide = images(lay(closing({ logos: [{ name: "Obchod", picture: { ...WIDE, width: 1200, height: 100 } }] }))).find((op) => op.picture.path === WIDE.path)!;
    expect(wide.w).toBeCloseTo(4.5 * plates(lay(closing({ logos: [{ name: "Obchod", picture: WIDE }] })))[0].h, 6);
  });

  it("draws no white plates when they are off, and names in a colour that reads", () => {
    const layout = lay(closing({ plates: false }));
    expect(plates(layout)).toEqual([]);
    expect(hairlines(layout)).toEqual([]);
    expect(texts(layout).find((op) => op.text === "Kosmas")?.color).toBe(WHITE);
  });

  it("gives covers a soft shadow and an edge on a light background, a deep shadow on a dark one", () => {
    const light = (deck: Deck) => ({ ...deck, style: { ...deck.style, bandColor: "#f4efe6", textColor: "#111111" } });
    const plain = closing({ background: { kind: "plain", style: "glow", palette: [], variant: 0 } });
    const [book] = covers(lay(plain, "4:5", light));
    expect(book).toMatchObject({ radius: 12, shadow: { color: "rgba(17,17,17,0.22)", blur: 36, offsetY: 12 }, edge: "rgba(0,0,0,0.12)", placeholder: "#111111" });
    // Every plate gets a hairline on a light background, drawn just before it and 1 px out on each side.
    const onLight = lay(plain, "4:5", light);
    expect(plates(onLight)).toHaveLength(4);
    for (const plate of plates(onLight)) {
      const before = onLight.ops[onLight.ops.indexOf(plate) - 1] as RectOp;
      expect(before).toMatchObject({ kind: "rect", color: "#000000", alpha: 0.12, x: plate.x - 1, y: plate.y - 1, w: plate.w + 2, h: plate.h + 2 });
    }
    const [dark] = covers(lay(plain));
    expect(dark).toMatchObject({ shadow: { color: "rgba(0,0,0,0.5)", blur: 40, offsetY: 16 }, edge: null, placeholder: "#ffffff" });
    expect(hairlines(lay(plain))).toEqual([]);
  });

  it("draws a see-through cover in its own shape: no rounded corners and no edge line", () => {
    const light = (deck: Deck) => applyLook(deck, LOOK_PRESETS.find((preset) => preset.id === "paper")!);
    const [cutout, audiobook] = covers(lay(closing({ book: CUTOUT, background: { kind: "plain", style: "glow", palette: [], variant: 0 } }), "4:5", light));
    expect(cutout).toMatchObject({ radius: 0, edge: null, shadow: { color: "rgba(17,17,17,0.22)", blur: 36, offsetY: 12 } });
    expect(audiobook).toMatchObject({ radius: 12, edge: "rgba(0,0,0,0.12)" });
  });

  it("keeps the heading, the line and the names readable when the text colour matches the band", () => {
    // A custom look with white text on a faint white band reads on a text slide thanks to the text shadow; the
    // closing slide has no shadow, so its text turns near-black.
    const clash = (deck: Deck) => ({ ...deck, style: { ...deck.style, textColor: "#ffffff", bandColor: "#ffffff", bandOpacity: 0.2 } });
    for (const kind of ["plain", "photo"] as const) {
      const layout = lay(closing({ heading: "Noční vlak", plates: false, book: null, background: { kind, style: "glow", palette: [], variant: 0 } }), "4:5", clash);
      const words = texts(layout);
      expect(words.length, kind).toBeGreaterThan(4);
      for (const op of words) expect(op.color, `${kind} ${op.text}`).toBe(NEAR_BLACK);
      expect(covers(layout)[0].placeholder, kind).toBe(NEAR_BLACK);
    }
    // The look's own colour stays while it reads.
    const cream = (deck: Deck) => ({ ...deck, style: { ...deck.style, textColor: "#f5efe6" } });
    expect(texts(lay(closing({ background: { kind: "plain", style: "glow", palette: [], variant: 0 } }), "4:5", cream))[0].color).toBe("#f5efe6");
  });

  it("shows the handle but no slide number and no swipe arrow", () => {
    const slide = closing();
    const deck = deckWith(slide, "4:5", (base) => ({ ...base, style: { ...base.style, numbering: true, swipe: true, handle: "@nocni.vlak" } }));
    const layout = layoutSlide(slide, deck, measureFor, { index: 3, total: 4 });
    expect(layout.ops.some((op) => op.kind === "arrow")).toBe(false);
    expect(texts(layout).map((op) => op.text)).toContain("@nocni.vlak");
    expect(texts(layout).map((op) => op.text)).not.toContain("4/4");
  });

  it("lays out the same slide the same way every time", () => {
    for (const [name, slide] of STATES) expect(lay(slide), name).toEqual(lay(structuredClone(slide)));
  });

  it("treats a heading or a line of invisible characters as empty", () => {
    // Zero-width space, soft hyphen and word joiner survive trim() but show nothing.
    for (const blank of ["\u200B", "\u00AD", "\u200B\u2060", " \uFEFF "]) {
      for (const format of FORMATS) {
        const label = `${format} ${JSON.stringify(blank)}`;
        expect(lay(closing({ heading: blank }), format), label).toEqual(lay(closing({ heading: "" }), format));
        expect(lay(closing({ caption: blank }), format), label).toEqual(lay(closing({ caption: "" }), format));
      }
    }
  });
});

/** The colour painted at a point by the ground, the gradients and every see-through rect drawn before `until`. */
function paintAt(ops: DrawOp[], until: number, x: number, y: number): string {
  const ground = ops.filter((op) => op.kind === "photo" || op.kind === "gradient");
  let color = colorAt(ground, x, y);
  for (const op of ops.slice(0, until)) {
    if (op.kind === "rect" && x >= op.x && x <= op.x + op.w && y >= op.y && y <= op.y + op.h) color = mix(color, op.color, op.alpha);
  }
  return color;
}

describe("text on a generated background", () => {
  const MID_GREY = ["#767676", "#6a6a6a", "#8a8a8a"];
  const PALETTES = [["#2a1f4d", "#c84f8a", "#9fd04b", "#f2a33a", "#3a7bd5"], ["#fafafa", "#e0e0e0"], MID_GREY, ["#9b937b", "#89715f", "#664347", "#e9dfd3", "#b2cc9b"], []];

  it("reads at 4.5 : 1 or better on every style, palette and variant, on a scrim where it must", () => {
    let scrims = 0;
    for (const format of FORMATS) {
      for (const palette of PALETTES) {
        for (const style of ["glow", "linear", "mist", "solid"] as const) {
          for (let variant = 0; variant < 8; variant += 1) {
            const slide = closing({ heading: "Noční vlak", plates: false, background: { kind: "generated", style, palette, variant } });
            const layout = lay(slide, format);
            // With the plates off, every rect on a generated background is a scrim.
            scrims += rects(layout).length;
            layout.ops.forEach((op, index) => {
              if (op.kind !== "text") return;
              const width = textWidth(op);
              const top = op.y - 0.7 * op.font.size;
              let worst = 21;
              for (let row = 0; row <= 2; row += 1) {
                for (let column = 0; column <= 6; column += 1) {
                  worst = Math.min(worst, contrast(op.color, paintAt(layout.ops, index, op.x - width / 2 + (width * column) / 6, top + (0.7 * op.font.size * row) / 2)));
                }
              }
              expect(worst, `${format} ${style} ${palette.join(",")} ${variant} ${op.text}`).toBeGreaterThanOrEqual(4.5);
            });
          }
        }
      }
    }
    // The scrim is the exception: most backgrounds need none.
    expect(scrims).toBeGreaterThan(0);
    expect(scrims).toBeLessThan(FORMATS.length * PALETTES.length * 4 * 8 * 3 * 0.25);
  });

  it("draws white text on the blurred cover", () => {
    const layout = lay(closing({ heading: "Noční vlak", background: { kind: "generated", style: "blur", palette: ["#fafafa"], variant: 0 } }));
    expect(layout.ops[0]).toMatchObject({ kind: "photo", photo: { path: AUDIOBOOK.path } });
    expect(texts(layout).filter((op) => op.text !== "Kosmas" && op.text !== "Luxor" && op.text !== "Martinus" && op.text !== "Alza").every((op) => op.color === WHITE)).toBe(true);
    // Without an audiobook the book is blurred.
    expect(lay(closing({ audiobook: null, background: { kind: "generated", style: "blur", palette: [], variant: 0 } })).ops[0]).toMatchObject({ photo: { path: BOOK.path } });
  });

  it("follows a light look before a cover gives its colours", () => {
    for (const id of ["paper", "clean"] as const) {
      const layout = lay(closing({ heading: "Noční vlak", book: null, audiobook: null }), "4:5", (deck) => applyLook(deck, LOOK_PRESETS.find((preset) => preset.id === id)!));
      expect(texts(layout).filter((op) => op.text === "NOČNÍ VLAK").every((op) => op.color === "#111111"), id).toBe(true);
      expect(layout.slots?.every((slot) => slot.light), id).toBe(true);
    }
    const dark = lay(closing({ book: null, audiobook: null }));
    expect(dark.slots?.every((slot) => !slot.light)).toBe(true);
  });
});
