import { describe, expect, it } from "vitest";
import { closingDemoCarousel } from "@/lib/demo/text-carousel-closing-demo";
import { INKS } from "@/lib/text-carousels/handwriting";
import { arrowBox, coverStack, fitNote, INSTANT_FRAMES, INSTANT_PLACE, instantAt } from "@/lib/text-carousels/instant-layout";
import { FAN } from "@/lib/text-carousels/instants";
import { layoutSlide, type DrawOp, type GroupOp, type HandOp, type SlideLayout } from "@/lib/text-carousels/layout";
import { metricsMeasureFor } from "@/lib/text-carousels/metrics";
import { DEFAULT_DECK_STYLE, DEFAULT_INSTANT_LOOK, FORMAT_HEIGHTS, INSTANT_INKS, type BandPosition, type CoverSlide, type Deck, type Format, type InstantInk, type InstantPhoto, type InstantShape } from "@/lib/text-carousels/model";

/**
 * Where a cover's instant photos go: the fan, the lift rule, the fit above the title band in every format and band
 * place, the keep-outs, the notes on the frames' strips and the frame under a point. Photos and notes are made up.
 */

const measureFor = metricsMeasureFor;
const SUBTITLE = "Příběh ze zasněžené stanice";
const SHORT = "Noční vlak";
const LONG = "Zasněžená stanice";
const id = (n: number) => `1a57a0f0-0000-4000-8000-00000000000${n}`;
const photo = (n: number) => ({ kind: "upload" as const, path: `00000000-0000-4000-8000-000000000000/00000000-0000-4000-8000-0000000000bb/1a57a000-0000-4000-8000-00000000000${n}.png`, focus: { x: 0.5, y: 0.5 } });

type Cover = {
  format?: Format;
  band?: BandPosition;
  title?: string;
  subtitle?: string;
  titleSize?: number;
  shapes?: InstantShape[];
  tilts?: Array<number | undefined>;
  notes?: string[];
  ink?: InstantInk;
  size?: "s" | "m" | "l";
  swipe?: boolean;
};

function cover(options: Cover): { deck: Deck; slide: CoverSlide } {
  const instants: InstantPhoto[] = (options.shapes ?? []).map((shape, index) => ({
    id: id(index + 1),
    photo: photo(index + 1),
    note: options.notes?.[index] ?? "",
    ...(shape === "wide" ? { shape } : {}),
    ...(options.tilts?.[index] !== undefined ? { tilt: options.tilts[index] } : {}),
  }));
  const look = { ...(options.ink ? { ink: options.ink } : {}), ...(options.size ? { size: options.size } : {}) };
  const slide: CoverSlide = {
    id: "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d",
    kind: "cover",
    title: options.title ?? SHORT,
    subtitle: options.subtitle ?? SUBTITLE,
    band: options.band ?? "bottom",
    ...(options.titleSize ? { titleSize: options.titleSize } : {}),
    ...(instants.length ? { instants } : {}),
    ...(Object.keys(look).length ? { instantLook: look } : {}),
  };
  const base = closingDemoCarousel().deck;
  const deck: Deck = { ...base, format: options.format ?? "4:5", photo: null, style: { ...DEFAULT_DECK_STYLE, swipe: options.swipe ?? true, handle: "@nocni.vlak" }, slides: [slide] };
  return { deck, slide };
}

const squares = (count: number): InstantShape[] => Array.from({ length: count }, () => "square");
const lay = (options: Cover): SlideLayout => {
  const { deck, slide } = cover(options);
  return layoutSlide(slide, deck, measureFor);
};
const frames = (layout: SlideLayout): GroupOp[] => layout.ops.filter((op): op is GroupOp => op.kind === "group");
const band = (layout: SlideLayout) => layout.ops.find((op): op is Extract<DrawOp, { kind: "shape" }> => op.kind === "shape");
const bandTop = (layout: SlideLayout) => band(layout)?.rects[0].y ?? null;
const narrowest = (layout: SlideLayout) => Math.min(...frames(layout).map((group) => group.w));
const hands = (group: GroupOp): HandOp[] => group.ops.filter((op): op is HandOp => op.kind === "hand");

type Point = readonly [number, number];
/** A point of a group's own box on the slide. */
const toSlide = (group: GroupOp, u: number, v: number): Point => {
  const turn = (group.angle * Math.PI) / 180;
  const x = u - group.w / 2;
  const y = v - group.h / 2;
  return [group.x + x * Math.cos(turn) - y * Math.sin(turn), group.y + x * Math.sin(turn) + y * Math.cos(turn)];
};
const cornersOf = (group: GroupOp): Point[] => [toSlide(group, 0, 0), toSlide(group, group.w, 0), toSlide(group, group.w, group.h), toSlide(group, 0, group.h)];
const box = (x0: number, y0: number, x1: number, y1: number): Point[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
/** Whether two convex shapes overlap, by separating axes; shapes that only touch do not. */
function overlaps(p: ReadonlyArray<Point>, q: ReadonlyArray<Point>): boolean {
  for (const shape of [p, q]) {
    for (let index = 0; index < shape.length; index += 1) {
      const [x0, y0] = shape[index];
      const [x1, y1] = shape[(index + 1) % shape.length];
      const a = p.map(([x, y]) => x * (y0 - y1) + y * (x1 - x0));
      const b = q.map(([x, y]) => x * (y0 - y1) + y * (x1 - x0));
      if (Math.max(...a) <= Math.min(...b) + 1e-6 || Math.max(...b) <= Math.min(...a) + 1e-6) return false;
    }
  }
  return true;
}
/** The box a frame's note is written in, on the slide. */
function noteArea(group: GroupOp, shape: InstantShape): Point[] {
  const frame = INSTANT_FRAMES[shape];
  const k = group.w / frame.width;
  const strip = (frame.height - frame.top - frame.pictureH) * k;
  const top = (frame.top + frame.pictureH) * k;
  const half = 0.45 * frame.pictureW * k;
  return [toSlide(group, group.w / 2 - half, top + 0.12 * strip), toSlide(group, group.w / 2 + half, top + 0.12 * strip), toSlide(group, group.w / 2 + half, top + 0.82 * strip), toSlide(group, group.w / 2 - half, top + 0.82 * strip)];
}
const shapeOf = (group: GroupOp): InstantShape => (Math.abs(group.h / group.w - INSTANT_FRAMES.wide.height / INSTANT_FRAMES.wide.width) < 0.01 ? "wide" : "square");

describe("the frame", () => {
  it("keeps the proportions of a print, its strip under the picture and the picture in its window", () => {
    const layout = lay({ shapes: ["square", "wide"], notes: ["Nástupiště 3", "Cesta domů"] });
    for (const group of frames(layout)) {
      const shape = shapeOf(group);
      const strip = hands(group)[0].clip;
      const picture = group.ops.find((op) => op.kind === "photoBox")!;
      expect(group.h / group.w).toBeCloseTo(shape === "square" ? 1.215 : 0.796, 3);
      expect(strip.h / group.w).toBeCloseTo(shape === "square" ? 0.2655 : 0.176, 3);
      expect(strip.y).toBeCloseTo(picture.kind === "photoBox" ? picture.y + picture.h : 0, 6);
      expect(picture).toMatchObject({ placeholder: "#1a1a1a", film: false, edge: "rgba(0, 0, 0, 0.22)" });
    }
    // One scale for all frames of a cover: a wide frame is 1.22 times as wide as a square one.
    const [left, right] = frames(layout).sort((a, b) => a.x - b.x);
    expect(right.w / left.w).toBeCloseTo(108 / 88.5, 6);
  });

  it("draws the paper with a soft and a contact shadow, a light falloff, the photo and the note, in that order", () => {
    const [group] = frames(lay({ shapes: ["square"], notes: ["Nástupiště 3"] }));
    expect(group.id).toBe(`instant:${id(1)}`);
    expect(group.ops.map((op) => op.kind)).toEqual(["rect", "gradient", "photoBox", "hand"]);
    const [paper, light] = group.ops;
    expect(paper).toMatchObject({ x: 0, y: 0, w: group.w, h: group.h, color: "#f1ede4", alpha: 1 });
    if (paper.kind !== "rect" || light.kind !== "gradient") throw new Error("paper");
    expect(paper.radius).toBeCloseTo(0.006 * group.w, 9);
    expect(paper.shadows).toEqual([
      { color: "rgba(0, 0, 0, 0.42)", blur: expect.closeTo(0.075 * group.w, 9), offsetY: expect.closeTo(0.03 * group.w, 9) },
      { color: "rgba(0, 0, 0, 0.38)", blur: expect.closeTo(0.012 * group.w, 9), offsetY: expect.closeTo(0.004 * group.w, 9) },
    ]);
    expect(light.stops.map((stop) => stop.color)).toEqual(["#f7f4ee", "#f1ede4", "#e6e0d4"]);
    expect(light.geometry).toEqual({ kind: "linear", x0: 0, y0: 0, x1: group.w, y1: group.h });
  });
});

describe("the fan", () => {
  it("turns, raises and stacks the frames as the fan for their count says", () => {
    for (const count of [1, 2, 3] as const) {
      const groups = frames(lay({ shapes: squares(count) }));
      const fan = FAN[count];
      // Drawn back to front.
      expect(groups.map((group) => group.id)).toEqual(fan.z.map((index) => `instant:${id(index + 1)}`));
      const byIndex = fan.z.map((_, index) => groups.find((group) => group.id === `instant:${id(index + 1)}`)!);
      expect(byIndex.map((group) => group.angle)).toEqual(fan.angle);
      const unit = byIndex[0].w / INSTANT_FRAMES.square.width;
      byIndex.forEach((group, index) => expect((group.y - byIndex[0].y) / (88.5 * unit)).toBeCloseTo(fan.dy[index] - fan.dy[0], 6));
      byIndex.slice(1).forEach((group, index) => expect(group.x).toBeGreaterThan(byIndex[index].x));
    }
  });

  it("takes a frame's own tilt over the fan's", () => {
    const groups = frames(lay({ shapes: squares(2), tilts: [undefined, -9] }));
    expect(groups.map((group) => group.angle).sort((a, b) => a - b)).toEqual([-9, -5]);
  });

  it("lifts a turned frame off its neighbour's note, whatever the tilts and shapes", () => {
    const mixes: Record<2 | 3, InstantShape[][]> = {
      2: [["square", "square"], ["wide", "wide"], ["square", "wide"], ["wide", "square"]],
      3: [["square", "square", "square"], ["wide", "wide", "wide"], ["square", "wide", "square"], ["wide", "square", "wide"], ["wide", "wide", "square"]],
    };
    let checked = 0;
    for (const count of [2, 3] as const) {
      for (const shapes of mixes[count]) {
        for (const tilts of [[], [0, 0, 0], [12, -12, 12], [-12, 12, -12]]) {
          const groups = frames(lay({ shapes, tilts, format: "3:4", band: "bottom" }));
          groups.forEach((lower, back) => {
            for (const upper of groups.slice(back + 1)) {
              expect(overlaps(cornersOf(upper), noteArea(lower, shapeOf(lower))), `${shapes} ${tilts}`).toBe(false);
              checked += 1;
            }
          });
        }
      }
    }
    expect(checked).toBe(4 * 4 + 5 * 4 * 3);
  });
});

describe("fitting the frames above the title", () => {
  const formats = ["4:5", "3:4", "1:1"] as const;
  const places = ["bottom", "center", "top"] as const;

  it("keeps every frame clear of the pills, the edges, the band, the subtitle, the swipe button and the bottom", () => {
    for (const format of formats) {
      const H = FORMAT_HEIGHTS[format];
      const [left, right] = INSTANT_PLACE.safeX[format];
      for (const place of places) {
        for (const title of [SHORT, LONG]) {
          for (const count of [1, 2, 3]) {
            for (const swipe of [true, false]) {
              const layout = lay({ format, band: place, title, shapes: squares(count), swipe });
              const label = `${format} ${place} ${title} ${count} ${swipe}`;
              const shape = band(layout)!;
              const [title_, sub] = shape.rects;
              expect(frames(layout), label).toHaveLength(count);
              for (const group of frames(layout)) {
                const corners = cornersOf(group);
                const ys = corners.map((point) => point[1]);
                const xs = corners.map((point) => point[0]);
                expect(Math.min(...ys), label).toBeGreaterThanOrEqual(INSTANT_PLACE.top - 1e-6);
                expect(Math.min(...xs), label).toBeGreaterThanOrEqual(left - 1e-6);
                expect(Math.max(...xs), label).toBeLessThanOrEqual(right + 1e-6);
                expect(Math.max(...ys), label).toBeLessThanOrEqual(title_.y - INSTANT_PLACE.gap + 1e-6);
                expect(Math.max(...ys), label).toBeLessThanOrEqual(H - 64);
                expect(overlaps(corners, box(sub.x, sub.y, sub.x + sub.w, sub.y + sub.h)), label).toBe(false);
                const arrow = arrowBox(H);
                if (swipe) expect(overlaps(corners, box(arrow.x0, arrow.y0, arrow.x1, arrow.y1)), label).toBe(false);
              }
              // The band itself never runs past the bottom margin.
              expect(title_.y + title_.h + sub.h, label).toBeLessThanOrEqual(H - 64 + 1e-6);
            }
          }
        }
      }
    }
  });

  it("gives the frames the widths and the band the tops measured for the spec, within 2 %", () => {
    // Frame width and band top for 1, 2 and 3 square frames, size l, swipe button on.
    const table: Array<[Format, string, BandPosition, Array<[number, number]>]> = [
      ["4:5", SHORT, "bottom", [[500, 810], [409, 810], [307, 810]]],
      ["4:5", SHORT, "center", [[284, 735], [240, 749], [240, 749]]],
      ["4:5", SHORT, "top", [[500, 785], [409, 810], [317, 664]]],
      ["4:5", LONG, "bottom", [[500, 802], [404, 802], [308, 802]]],
      ["4:5", LONG, "center", [[240, 629], [240, 670], [240, 671]]],
      ["3:4", SHORT, "bottom", [[500, 864], [419, 864], [308, 864]]],
      ["3:4", SHORT, "center", [[320, 803], [251, 803], [250, 803]]],
      ["3:4", SHORT, "top", [[500, 785], [420, 828], [329, 685]]],
      ["3:4", LONG, "center", [[258, 685], [240, 715], [240, 716]]],
      ["1:1", SHORT, "bottom", [[392, 648], [308, 648], [284, 648]]],
      ["1:1", SHORT, "center", [[240, 572], [240, 614], [240, 614]]],
      ["1:1", SHORT, "top", [[392, 648], [308, 648], [284, 612]]],
      ["1:1", LONG, "bottom", [[300, 532], [236, 532], [235, 532]]],
      ["1:1", LONG, "center", [[240, 494], [236, 532], [235, 532]]],
      ["1:1", LONG, "top", [[300, 532], [236, 532], [235, 532]]],
    ];
    const near = (value: number, want: number, label: string) => expect(Math.abs(value / want - 1), `${label}: ${value} for ${want}`).toBeLessThanOrEqual(0.02);
    for (const [format, title, place, cells] of table) {
      cells.forEach(([width, top], index) => {
        const layout = lay({ format, title, band: place, shapes: squares(index + 1) });
        const label = `${format} ${title} ${place} ${index + 1}`;
        near(narrowest(layout), width, label);
        near(bandTop(layout)!, top, label);
      });
    }
    // Wide frames share the scale: one wide, two wide, and square, wide, square.
    const wide = (shapes: InstantShape[]) => frames(lay({ shapes })).map((group) => group.w).sort((a, b) => a - b);
    const widths = (shapes: InstantShape[], want: number[]) => wide(shapes).forEach((width, index) => near(width, want[index], shapes.join(" ")));
    widths(["wide"], [610]);
    widths(["wide", "wide"], [424, 424]);
    widths(["square", "wide", "square"], [285, 285, 348]);
  });

  it("keeps a centre band no lower than a bottom one, and moves a top band right under the frames", () => {
    for (const format of formats) {
      for (const title of [SHORT, LONG]) {
        for (const count of [1, 2, 3]) {
          const centre = lay({ format, title, band: "center", shapes: squares(count) });
          const bottom = lay({ format, title, band: "bottom", shapes: squares(count) });
          expect(bandTop(centre)!).toBeLessThanOrEqual(bandTop(bottom)! + 1e-6);
          // Without frames the centre band stays where it was; frames never push it above that.
          expect(bandTop(centre)!).toBeGreaterThanOrEqual(bandTop(lay({ format, title, band: "center" }))! - 1e-6);
          const top = lay({ format, title, band: "top", shapes: squares(count) });
          const lowest = Math.max(...frames(top).flatMap((group) => cornersOf(group).map((point) => point[1])));
          expect(bandTop(top)! - lowest).toBeCloseTo(INSTANT_PLACE.gap, 6);
          expect(bandTop(top)!).toBeLessThanOrEqual(bandTop(bottom)! + 1e-6);
        }
      }
    }
  });

  it("places frames on a cover with no title and no subtitle without calling it empty", () => {
    for (const format of formats) {
      const layout = lay({ format, title: "", subtitle: "", shapes: squares(2) });
      expect(layout.warnings).toEqual([]);
      expect(band(layout)).toBeUndefined();
      const ys = frames(layout).flatMap((group) => cornersOf(group).map((point) => point[1]));
      expect(Math.min(...ys)).toBeGreaterThanOrEqual(INSTANT_PLACE.top - 1e-6);
      expect(Math.max(...ys)).toBeLessThanOrEqual(FORMAT_HEIGHTS[format] - INSTANT_PLACE.emptyBottom + 1e-6);
      expect(Math.round(narrowest(layout))).toBe(format === "1:1" ? 395 : 401);
    }
    // Without frames it stays an empty cover.
    expect(lay({ title: "", subtitle: "" }).warnings).toEqual([{ kind: "empty" }]);
  });

  it("leaves the frames out when the title leaves them no room, and the band stays where it is without them", () => {
    for (const count of [1, 3]) {
      const options: Cover = { format: "1:1", band: "bottom", title: "Zasněžená stanice u lesa", titleSize: 260, shapes: squares(count) };
      const layout = lay(options);
      expect(layout.warnings).toContainEqual({ kind: "instant-no-room" });
      expect(frames(layout)).toEqual([]);
      expect(bandTop(layout)).toBe(bandTop(lay({ ...options, shapes: [] })));
    }
  });

  it("warns when the frames are under 240 px wide, with the narrowest width", () => {
    const small = lay({ format: "1:1", title: LONG, shapes: squares(2) });
    expect(small.warnings).toEqual([{ kind: "instant-small", width: Math.round(narrowest(small)) }]);
    expect(narrowest(small)).toBeLessThan(240);
    expect(lay({ format: "4:5", title: LONG, shapes: squares(2) }).warnings).toEqual([]);
  });

  it("never makes a frame smaller than nothing when no room is left", () => {
    const stack = coverStack({ height: 1080, format: "1:1", place: "bottom", empty: false, block: 1080, swipe: true, slideId: "s", instants: [1, 2].map((n) => ({ id: id(n), photo: photo(n), note: "" })), look: { ...DEFAULT_INSTANT_LOOK }, logo: null }, measureFor);
    expect(stack.ops).toEqual([]);
    expect(stack.warnings).toEqual([{ kind: "instant-no-room" }]);
  });

  it("sizes the frames by the look's size", () => {
    const large = narrowest(lay({ shapes: squares(1), size: "l" }));
    expect(narrowest(lay({ shapes: squares(1), size: "m" })) / large).toBeCloseTo(0.86, 6);
    expect(narrowest(lay({ shapes: squares(1), size: "s" })) / large).toBeCloseTo(0.72, 6);
  });
});

describe("the notes", () => {
  const notesOf = (layout: SlideLayout, index = 1) => hands(frames(layout).find((group) => group.id === `instant:${id(index)}`)!);

  it("writes a short note on one line at the largest size", () => {
    const layout = lay({ shapes: squares(1), notes: ["Nástupiště 3"] });
    const [group] = frames(layout);
    const lines = notesOf(layout);
    const strip = lines[0].clip.h;
    expect(lines).toHaveLength(1);
    expect(lines[0].size).toBe(Math.round(0.44 * strip));
    expect(lines[0]).toMatchObject({ family: "caveat", color: "#1f3a93", recipe: "pen" });
    // One line sits with its middle 0.47 of the way down the strip, and near the frame's middle across.
    expect(lines[0].baseline).toBeCloseTo(lines[0].clip.y + 0.47 * strip + 0.3 * lines[0].size, 6);
    expect(Math.abs(lines[0].x - group.w / 2)).toBeLessThanOrEqual(0.015 * group.w);
    expect(lines[0].units.map((unit) => unit.text)).toEqual(["Nástupiště", "3"]);
  });

  it("keeps a note's size and its earlier words when a short word is typed after them", () => {
    const before = notesOf(lay({ shapes: squares(1), notes: ["Nástupiště 3"] }));
    const after = notesOf(lay({ shapes: squares(1), notes: ["Nástupiště 3 a"] }));
    expect(after).toHaveLength(1);
    expect(after[0].size).toBe(before[0].size);
    expect(after[0].angle).toBe(before[0].angle);
    before[0].units.forEach((unit, index) => expect(after[0].units[index]).toMatchObject({ text: unit.text, size: unit.size, angle: unit.angle, alpha: unit.alpha, y: unit.y }));
  });

  it("takes two lines for a long note on a 409 px frame", () => {
    const note = "Ráno jsme stáli na nástupišti u lesa";
    expect(note.length).toBeLessThanOrEqual(40);
    const layout = lay({ shapes: squares(2), notes: [note] });
    expect(Math.round(frames(layout)[0].w)).toBe(409);
    const lines = notesOf(layout);
    expect(lines).toHaveLength(2);
    expect(lines[1].baseline - lines[0].baseline).toBeCloseTo(1.04 * lines[0].size, 6);
    expect(layout.warnings).toEqual([]);
  });

  it("warns about a note that fits at no size with its place in the list, and writes it on two lines", () => {
    const long = "Nejdelšípopisekkterýsenikdenevejde a dál";
    const layout = lay({ format: "1:1", title: LONG, shapes: squares(3), notes: ["", long, ""], ink: "marker-black" });
    expect(layout.warnings).toContainEqual({ kind: "note-long", photo: 2 });
    expect(layout.warnings.filter((warning) => warning.kind === "note-long")).toHaveLength(1);
    expect(notesOf(layout, 2)).toHaveLength(2);
    // Empty notes draw nothing and warn about nothing.
    expect(notesOf(layout, 1)).toEqual([]);
    expect(notesOf(layout, 3)).toEqual([]);
  });

  it("never sets a note under the ink's smallest size and never splits a preposition from its word", () => {
    for (const ink of INSTANT_INKS) {
      for (const count of [1, 2, 3]) {
        for (const format of ["4:5", "1:1"] as const) {
          const notes = ["Šli jsme spolu v lese až do noci", "Vlak stál v lese", "Domů"];
          const layout = lay({ format, title: LONG, shapes: squares(count), notes, ink });
          for (const group of frames(layout)) {
            for (const line of hands(group)) {
              expect(line.size).toBeGreaterThanOrEqual(INKS[ink].floor);
              expect(line.units.map((unit) => unit.text).join(" ")).not.toMatch(/(^| )v$/u);
            }
          }
        }
      }
    }
  });

  it("writes each ink in its face and colour", () => {
    for (const ink of INSTANT_INKS) {
      const [line] = notesOf(lay({ shapes: squares(1), notes: ["Cesta domů"], ink }));
      expect(line).toMatchObject({ family: INKS[ink].family, color: INKS[ink].color, recipe: INKS[ink].recipe });
    }
  });

  it("fits a note by measuring it in its own face", () => {
    const measureAt = (size: number) => measureFor({ family: "caveat", weight: 400, size });
    expect(fitNote("", measureAt, 300, 100, 30)).toBeNull();
    const one = fitNote("Domů", measureAt, 300, 100, 30)!;
    expect(one).toEqual({ size: 44, lines: ["Domů"], fits: true });
    // Two lines need room for two line boxes: on a strip of 64 px a pen has none, so the note does not fit.
    const tight = fitNote("Ráno jsme stáli na nástupišti u lesa", measureAt, 214, 64, 30)!;
    expect(tight.fits).toBe(false);
    expect(tight.lines.length).toBeLessThanOrEqual(2);
    expect(tight.size).toBe(30);
  });
});

describe("instantAt", () => {
  it("finds the frame drawn on top at a point and misses just outside a turned frame's corner", () => {
    const layout = lay({ shapes: squares(2) });
    const [back, front] = frames(layout);
    expect(instantAt(layout.ops, front.x, front.y)).toBe(front.id.slice("instant:".length));
    expect(instantAt(layout.ops, back.x - back.w * 0.3, back.y)).toBe(back.id.slice("instant:".length));
    // Where both frames lie, the one on top wins.
    expect(overlaps(cornersOf(back), cornersOf(front))).toBe(true);
    const shared = toSlide(front, front.w - 2, front.h / 2);
    expect(overlaps(cornersOf(back), box(shared[0] - 0.5, shared[1] - 0.5, shared[0] + 0.5, shared[1] + 0.5))).toBe(true);
    expect(instantAt(layout.ops, shared[0], shared[1])).toBe(front.id.slice("instant:".length));
    // A turned frame's own corner: a pixel inside hits, a pixel outside misses.
    const inside = toSlide(back, 1, 1);
    const outside = toSlide(back, -1, -1);
    expect(instantAt(layout.ops, inside[0], inside[1])).toBe(back.id.slice("instant:".length));
    expect(instantAt(layout.ops, outside[0], outside[1])).toBeNull();
  });

  it("finds nothing on a text slide", () => {
    const deck = closingDemoCarousel().deck;
    const text = layoutSlide(deck.slides[1], deck, measureFor);
    expect(instantAt(text.ops, 540, 600)).toBeNull();
  });
});
