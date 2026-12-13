import { describe, expect, it } from "vitest";
import { NEAR_BLACK, WHITE } from "@/lib/text-carousels/color";
import { closingDemoCarousel } from "@/lib/demo/text-carousel-closing-demo";
import { arrowBox } from "@/lib/text-carousels/instant-layout";
import { cornerBoxes, layoutSlide, layoutText, LOGO, LOGO_TOP_BAND, topRowY, type Box, type DrawOp, type GroupOp, type SlideLayout } from "@/lib/text-carousels/layout";
import { deckLogoBox, newDeckLogo } from "@/lib/text-carousels/logo";
import { metricsMeasureFor } from "@/lib/text-carousels/metrics";
import {
  CLOSING_LOGO_PLACES,
  COVER_LOGO_PLACES,
  FORMAT_HEIGHTS,
  FORMATS,
  TEXT_LOGO_PLACES,
  type BandPosition,
  type ClosingSlide,
  type CoverSlide,
  type Deck,
  type DeckLogo,
  type Format,
  type InstantPhoto,
  type LogoInk,
  type Slide,
  type TextSlide,
} from "@/lib/text-carousels/model";

/**
 * Where the owner's logo goes on each kind of slide, what gives way to it and what it gives way to, and the colour
 * it is drawn in. The logo is a made-up picture path; nothing here draws a real mark.
 */

const measureFor = metricsMeasureFor;
const PICTURE = "00000000-0000-4000-8000-000000000000/00000000-0000-4000-8000-0000000000bb/1060a000-0000-4000-8000-000000000001.png";
const SUBTITLE = "Příběh ze zasněžené stanice";
const LONG_HANDLE = `@${"a".repeat(39)}`;
const WORDMARK = { width: 440, height: 100 };
const EMBLEM = { width: 500, height: 500 };
const E = 1e-6;

type Mark = { width: number; height: number; alpha?: boolean; mono?: boolean; ink?: LogoInk };
function logoOf(mark: Mark, spots: Partial<Pick<DeckLogo, "cover" | "text" | "closing">> = {}): DeckLogo {
  const base = newDeckLogo({ path: PICTURE, width: mark.width, height: mark.height, alpha: mark.alpha ?? true }, mark.mono ?? true);
  return { ...base, ...(mark.ink ? { ink: mark.ink } : {}), ...spots };
}

const demo = closingDemoCarousel().deck;
const demoText = demo.slides[1] as TextSlide;
const demoClosing = demo.slides[3] as ClosingSlide;
const photo = (n: number) => ({ kind: "upload" as const, path: `00000000-0000-4000-8000-000000000000/00000000-0000-4000-8000-0000000000bb/1a57a000-0000-4000-8000-00000000000${n}.png`, focus: { x: 0.5, y: 0.5 } });
const instants = (count: number): InstantPhoto[] => Array.from({ length: count }, (_, index) => ({ id: `1a57a0f0-0000-4000-8000-00000000000${index + 1}`, photo: photo(index + 1), note: "" }));

type CoverCase = { format?: Format; band?: BandPosition; title?: string; titleSize?: number; frames?: number; handle?: string; swipe?: boolean; logo: DeckLogo | null };
function cover(options: CoverCase): { deck: Deck; slide: CoverSlide; layout: SlideLayout } {
  const count = options.frames ?? 0;
  const slide: CoverSlide = {
    id: "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d",
    kind: "cover",
    title: options.title ?? "Noční vlak",
    subtitle: SUBTITLE,
    band: options.band ?? "bottom",
    ...(options.titleSize ? { titleSize: options.titleSize } : {}),
    ...(count ? { instants: instants(count) } : {}),
  };
  const deck: Deck = { ...demo, format: options.format ?? "4:5", photo: null, style: { ...demo.style, handle: options.handle ?? "@nocni.vlak", swipe: options.swipe ?? true }, slides: [slide, demoText], ...(options.logo ? { logo: options.logo } : {}) };
  return { deck, slide, layout: layoutSlide(slide, deck, measureFor, { index: 0, total: 2 }) };
}
const coverLogo = (mark: Mark, place: (typeof COVER_LOGO_PLACES)[number], size = 0.11) => logoOf(mark, { cover: { on: true, place, size } });

const frames = (layout: SlideLayout): GroupOp[] => layout.ops.filter((op): op is GroupOp => op.kind === "group");
const bandOf = (layout: SlideLayout) => layout.ops.find((op): op is Extract<DrawOp, { kind: "shape" }> => op.kind === "shape");
const logoBox = (layout: SlideLayout): Box => {
  const { x, y, w, h } = layout.logo!;
  return { x, y, w, h };
};
const meet = (a: Box, b: Box, gap = 0) => a.x < b.x + b.w + gap - E && b.x < a.x + a.w + gap - E && a.y < b.y + b.h + gap - E && b.y < a.y + a.h + gap - E;
const overflows = (layout: SlideLayout) => layout.warnings.some((warning) => warning.kind === "overflow");
const kinds = (layout: SlideLayout) => layout.warnings.map((warning) => warning.kind);

type Point = readonly [number, number];
const cornersOf = (group: GroupOp): Point[] => {
  const turn = (group.angle * Math.PI) / 180;
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]): Point => {
    const x = (u * group.w) / 2;
    const y = (v * group.h) / 2;
    return [group.x + x * Math.cos(turn) - y * Math.sin(turn), group.y + x * Math.sin(turn) + y * Math.cos(turn)];
  });
};
const rect = (box: Box, pad = 0): Point[] => [[box.x - pad, box.y - pad], [box.x + box.w + pad, box.y - pad], [box.x + box.w + pad, box.y + box.h + pad], [box.x - pad, box.y + box.h + pad]];
/** Whether two convex shapes overlap, by separating axes; shapes that only touch do not. */
function overlaps(p: ReadonlyArray<Point>, q: ReadonlyArray<Point>): boolean {
  for (const shape of [p, q]) {
    for (let index = 0; index < shape.length; index += 1) {
      const [x0, y0] = shape[index];
      const [x1, y1] = shape[(index + 1) % shape.length];
      const a = p.map(([x, y]) => x * (y0 - y1) + y * (x1 - x0));
      const b = q.map(([x, y]) => x * (y0 - y1) + y * (x1 - x0));
      if (Math.max(...a) <= Math.min(...b) + E || Math.max(...b) <= Math.min(...a) + E) return false;
    }
  }
  return true;
}
function insideMargins(layout: SlideLayout, format: Format, label: string) {
  const box = logoBox(layout);
  expect(box.x, label).toBeGreaterThanOrEqual(LOGO.margin - E);
  expect(box.y, label).toBeGreaterThanOrEqual(LOGO.margin - E);
  expect(box.x + box.w, label).toBeLessThanOrEqual(1080 - LOGO.margin + E);
  expect(box.y + box.h, label).toBeLessThanOrEqual(FORMAT_HEIGHTS[format] - LOGO.margin + E);
}
function clearOfPills(deck: Deck, slide: Slide, layout: SlideLayout, label: string, position?: { index: number; total: number }) {
  const corners = cornerBoxes(deck, slide, measureFor, position);
  for (const pill of [corners.handle, corners.number, corners.swipe]) if (pill) expect(meet(logoBox(layout), pill, pill === corners.swipe ? 0 : LOGO.gap), label).toBe(false);
}

describe("the logo on the cover", () => {
  it("keeps clear of the pills, the edges, the frames, the band and the swipe button in every place", () => {
    let checked = 0;
    for (const format of FORMATS) {
      for (const band of ["bottom", "center", "top"] as const) {
        for (const count of [0, 1, 2, 3]) {
          for (const place of COVER_LOGO_PLACES) {
            for (const [mark, size] of [[WORDMARK, 0.11], [EMBLEM, 0.2]] as const) {
              for (const handle of ["@nocni.vlak", LONG_HANDLE]) {
                const { deck, slide, layout } = cover({ format, band, frames: count, handle, logo: coverLogo(mark, place, size) });
                const label = `${format} ${band} ${count} ${place} ${mark.width} ${handle.length}`;
                if (overflows(layout)) continue;
                if (kinds(layout).includes("logo-no-room")) {
                  expect(layout.logo, label).toBeUndefined();
                  continue;
                }
                const box = logoBox(layout);
                insideMargins(layout, format, label);
                clearOfPills(deck, slide, layout, label, { index: 0, total: 2 });
                const [title, subtitle] = bandOf(layout)!.rects;
                expect(meet(box, title), label).toBe(false);
                expect(meet(box, subtitle), label).toBe(false);
                for (const group of frames(layout)) expect(overlaps(cornersOf(group), rect(box, 16)), label).toBe(false);
                const arrow = arrowBox(FORMAT_HEIGHTS[format]);
                expect(meet(box, { x: arrow.x0, y: arrow.y0, w: arrow.x1 - arrow.x0, h: arrow.y1 - arrow.y0 }), label).toBe(false);
                if (place === "above-title") {
                  expect(box.y, label).toBeGreaterThanOrEqual(LOGO_TOP_BAND - E);
                  expect(box.y + box.h + LOGO.titleGap, label).toBeCloseTo(title.y, 6);
                  for (const group of frames(layout)) expect(Math.max(...cornersOf(group).map((point) => point[1])), label).toBeLessThanOrEqual(box.y - 32 + E);
                } else {
                  expect(box.y, label).toBe(topRowY(box.h));
                  expect(title.y, label).toBeGreaterThanOrEqual(box.y + box.h + LOGO.bandGap - E);
                  for (const group of frames(layout)) expect(Math.min(...cornersOf(group).map((point) => point[1])), label).toBeGreaterThanOrEqual(Math.max(120, box.y + box.h + 28) - E);
                }
                checked += 1;
              }
            }
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(500);
  });

  it("draws the logo after the cover's own ops and before the pills, and says where", () => {
    const { layout } = cover({ frames: 2, logo: coverLogo(WORDMARK, "top-center") });
    const at = layout.logo!.at;
    const op = layout.ops[at];
    expect(op).toMatchObject({ kind: "image", picture: { path: PICTURE }, x: layout.logo!.x, y: layout.logo!.y, w: layout.logo!.w, h: layout.logo!.h, radius: 0, shadow: null, edge: null });
    expect(layout.ops.slice(0, at).some((item) => item.kind === "group")).toBe(true);
    // Without the logo the same number of ops comes out, less the logo's, and the pills after it are the same.
    const without = cover({ frames: 2, logo: { ...coverLogo(WORDMARK, "top-center"), cover: { on: false, place: "top-center", size: 0.11 } } }).layout;
    expect(without.logo).toBeUndefined();
    expect(without.ops.length).toBe(layout.ops.length - 1);
    const pills = layout.ops.slice(at + 1);
    expect(pills.length).toBeGreaterThan(0);
    expect(pills).toEqual(without.ops.slice(without.ops.length - pills.length));
    expect(pills.some((item) => item.kind === "group" || item.kind === "shape")).toBe(false);
  });

  it("stands a top-row logo on the pills' line, or from y 40 when it is taller than a pill", () => {
    expect(LOGO.line).toBe(cornerBoxes(cover({ logo: null }).deck, cover({ logo: null }).slide, measureFor).handle!.y + 26);
    expect(topRowY(52)).toBe(40);
    expect(topRowY(36)).toBe(48);
    expect(topRowY(57)).toBe(40);
    const small = cover({ band: "top", logo: coverLogo(WORDMARK, "top-right", 0.07) }).layout;
    expect(small.logo!.y + small.logo!.h / 2).toBe(LOGO.line);
    expect(small.logo!.x + small.logo!.w).toBe(1040);
  });

  it("moves a top-left or top-centre logo past a 40-character handle and keeps it clear of the frames", () => {
    for (const place of ["top-left", "top-center"] as const) {
      const { deck, slide, layout } = cover({ frames: 3, handle: LONG_HANDLE, logo: coverLogo(WORDMARK, place) });
      const pill = cornerBoxes(deck, slide, measureFor).handle!;
      expect(layout.logo!.x).toBeCloseTo(pill.x + pill.w + LOGO.gap, 9);
      expect(layout.logo!.w).toBe(249);
      for (const group of frames(layout)) expect(overlaps(cornersOf(group), rect(logoBox(layout), 16))).toBe(false);
    }
  });

  it("puts a top band 30 px under a top-row logo, and an above-title logo 24 px over the band", () => {
    const top = cover({ band: "top", logo: coverLogo(WORDMARK, "top-center") }).layout;
    expect(top.logo).toMatchObject({ y: 40, h: 57 });
    expect(bandOf(top)!.rects[0].y).toBe(40 + 57 + LOGO.bandGap);
    const above = cover({ band: "top", logo: coverLogo(WORDMARK, "above-title") }).layout;
    expect(above.logo).toMatchObject({ y: LOGO_TOP_BAND, h: 57 });
    expect(bandOf(above)!.rects[0].y).toBe(LOGO_TOP_BAND + 57 + LOGO.titleGap);
    // On an empty cover the logo stands where the band would start, and the cover still says it is empty.
    const empty = cover({ title: "", logo: coverLogo(WORDMARK, "above-title") });
    const bare = layoutSlide({ ...empty.slide, subtitle: "" }, empty.deck, measureFor);
    expect(kinds(bare)).toEqual(["empty"]);
    expect(bare.logo).toMatchObject({ y: 810 - LOGO.titleGap - 57, h: 57 });
  });

  it("lets the logo give way before the frames do, but never shrinks a top-row logo below a pill's height", () => {
    // A top-row logo taller than a pill comes down to 52 px, and the frames go under 240 px only after that.
    const row = cover({ format: "1:1", title: "Zasněžená stanice", frames: 2, logo: coverLogo(WORDMARK, "top-center") }).layout;
    expect(row.logo).toMatchObject({ w: 229, h: 52, y: 40 });
    expect(row.warnings).toEqual([{ kind: "logo-shrunk", width: 229 }, { kind: "instant-small", width: 236 }]);
    // A top-row logo of a pill's height or less does not move, so it does not warn.
    const low = cover({ format: "1:1", title: "Zasněžená stanice", frames: 2, logo: coverLogo(WORDMARK, "top-center", 0.09) }).layout;
    expect(low.logo!.h).toBeLessThanOrEqual(52);
    expect(kinds(low)).not.toContain("logo-shrunk");
    // An above-title logo comes down to its smallest size first.
    const above = cover({ format: "1:1", title: "Zasněžená stanice", frames: 2, logo: coverLogo(WORDMARK, "above-title") }).layout;
    const box = deckLogoBox(coverLogo(WORDMARK, "above-title"), "cover");
    expect(above.logo).toMatchObject({ w: 114, h: box.minH });
    expect(above.warnings).toEqual([{ kind: "logo-shrunk", width: 114 }, { kind: "instant-small", width: 205 }]);
    // With room to spare nothing gives way.
    const roomy = cover({ format: "4:5", frames: 2, logo: coverLogo(WORDMARK, "above-title") }).layout;
    expect(roomy.logo).toMatchObject({ w: 249, h: 57 });
    expect(roomy.warnings).toEqual([]);
  });

  it("leaves the logo out when the title leaves it no room", () => {
    const { layout } = cover({ format: "1:1", title: "Zasněžená stanice u lesa", titleSize: 240, logo: coverLogo(EMBLEM, "above-title", 0.2) });
    expect(kinds(layout)).toContain("logo-no-room");
    expect(layout.logo).toBeUndefined();
    expect(layout.ops.some((op) => op.kind === "image" && op.picture.path === PICTURE)).toBe(false);
  });

  it("warns about a soft logo and about a logo the 1:1 profile grid cuts off", () => {
    const soft = cover({ logo: coverLogo({ width: 120, height: 27 }, "top-center") }).layout;
    expect(soft.warnings).toEqual([{ kind: "logo-soft", drawn: soft.logo!.w, file: 120 }]);
    expect(cover({ logo: coverLogo(WORDMARK, "top-center", 0.2) }).layout.warnings).toEqual([]);
    expect(kinds(cover({ format: "1:1", handle: "", logo: coverLogo(WORDMARK, "top-left") }).layout)).toEqual(["logo-grid"]);
    expect(kinds(cover({ format: "1:1", handle: "", logo: coverLogo(WORDMARK, "top-center") }).layout)).toEqual([]);
    const text = textSlide({ format: "1:1", place: "top-left", handle: "" });
    expect(text.layout.logo!.x).toBe(40);
    expect(text.layout.warnings).toEqual([]);
  });
});

function textSlide(options: { format?: Format; place: (typeof TEXT_LOGO_PLACES)[number]; band?: BandPosition; handle?: string; numbering?: boolean; mark?: Mark; size?: number; slide?: Partial<TextSlide> }) {
  const logo = logoOf(options.mark ?? WORDMARK, { text: { on: true, place: options.place, size: options.size ?? 0.07 } });
  const slide: TextSlide = { ...demoText, ...(options.band ? { band: options.band } : {}), ...options.slide };
  const deck: Deck = { ...demo, format: options.format ?? "4:5", logo, style: { ...demo.style, handle: options.handle ?? demo.style.handle, numbering: options.numbering ?? true }, slides: [demo.slides[0], slide, demo.slides[2], demoClosing] };
  const position = { index: 1, total: 4 };
  return { deck, slide, position, layout: layoutSlide(slide, deck, measureFor, position) };
}

describe("the logo on text slides", () => {
  it("keeps clear of the band, the pills and the edges in every place", () => {
    for (const format of FORMATS) {
      for (const place of TEXT_LOGO_PLACES) {
        for (const band of ["top", "center", "bottom"] as const) {
          for (const handle of ["", "@vzor", LONG_HANDLE]) {
            for (const [mark, size] of [[WORDMARK, 0.07], [WORDMARK, 0.2], [EMBLEM, 0.2], [{ width: 1000, height: 60 }, 0.11]] as const) {
              const { deck, slide, position, layout } = textSlide({ format, place, band, handle, mark, size });
              const label = `${format} ${place} ${band} ${handle.length} ${mark.width} ${size}`;
              if (overflows(layout)) continue;
              if (kinds(layout).includes("logo-no-room")) {
                expect(layout.logo, label).toBeUndefined();
                continue;
              }
              insideMargins(layout, format, label);
              clearOfPills(deck, slide, layout, label, position);
              const bandRect = layout.ops.find((op): op is Extract<DrawOp, { kind: "rect" }> => op.kind === "rect" && op.x === 0 && op.w === 1080);
              if (bandRect) expect(meet(logoBox(layout), bandRect), label).toBe(false);
              expect(layout.logo!.h, label).toBeLessThanOrEqual(place.startsWith("bottom-") ? 40 : 52);
            }
          }
        }
      }
    }
  });

  it("stands a bottom-centre logo 40 px over the bottom edge", () => {
    const { layout } = textSlide({ place: "bottom-center" });
    expect(logoBox(layout)).toEqual({ x: (1080 - 159) / 2, y: 1274, w: 159, h: 36 });
  });

  it("adds the logo op after the text and before the pills, and changes nothing else", () => {
    const { deck, slide, position, layout } = textSlide({ place: "top-center" });
    const own = layoutText(slide, deck, measureFor);
    expect(layout.logo!.at).toBe(own.ops.length);
    const withoutLogo = layoutSlide(slide, { ...deck, logo: undefined }, measureFor, position);
    expect([...layout.ops.slice(0, layout.logo!.at), ...layout.ops.slice(layout.logo!.at + 1)]).toEqual(withoutLogo.ops);
  });

  it("shrinks a top-row logo into the span between the pills, and leaves it out under its smallest size", () => {
    const narrow = textSlide({ place: "top-center", handle: LONG_HANDLE, mark: { width: 1000, height: 60 }, size: 0.11 });
    const span = cornerBoxes(narrow.deck, narrow.slide, measureFor, narrow.position);
    expect(narrow.layout.logo!.x).toBeCloseTo(span.handle!.x + span.handle!.w + LOGO.gap, 9);
    expect(narrow.layout.logo!.x + narrow.layout.logo!.w).toBeLessThanOrEqual(span.number!.x - LOGO.gap + E);
    const none = textSlide({ place: "top-center", handle: LONG_HANDLE, mark: { width: 4000, height: 100 }, size: 0.2 });
    expect(kinds(none.layout)).toEqual(["logo-no-room"]);
    expect(none.layout.logo).toBeUndefined();
  });
});

function closing(options: { format?: Format; place: (typeof CLOSING_LOGO_PLACES)[number]; size?: number; mark?: Mark; handle?: string; slide?: Partial<ClosingSlide> }) {
  const logo = logoOf(options.mark ?? WORDMARK, { closing: { on: true, place: options.place, size: options.size ?? 0.09 } });
  const slide: ClosingSlide = { ...demoClosing, ...options.slide };
  const deck: Deck = { ...demo, format: options.format ?? "4:5", logo, style: { ...demo.style, handle: options.handle ?? demo.style.handle }, slides: [demo.slides[0], demoText, demo.slides[2], slide] };
  const position = { index: 3, total: 4 };
  return { deck, slide, position, layout: layoutSlide(slide, deck, measureFor, position) };
}

describe("the logo on the closing slide", () => {
  it("puts the logo under the shops and the line under them as the last part of the stack, inside the stack's room", () => {
    const want: Record<Format, number> = { "4:5": 1185.24, "3:4": 1247.24, "1:1": 969.16 };
    const bottom: Record<Format, number> = { "4:5": 1254, "3:4": 1344, "1:1": 1016 };
    // The gap above the shops' logos, which the owner's logo keeps above it too.
    const gap: Record<Format, number> = { "4:5": 40, "3:4": 48, "1:1": 32 };
    const coverHeights = (item: SlideLayout) => item.ops.filter((op) => op.kind === "image" && op.picture.path !== PICTURE).map((op) => (op.kind === "image" ? op.h : 0));
    /** The covers and the shops' plates and logos drawn before the owner's logo. */
    const boxesAbove = (item: SlideLayout) => item.ops.slice(0, item.logo!.at).filter((op): op is Extract<DrawOp, { kind: "image" | "rect" }> => (op.kind === "image" || op.kind === "rect") && op.w < 1080);
    for (const format of FORMATS) {
      const { layout } = closing({ format, place: "under-shops" });
      expect(layout.logo!.y, format).toBeCloseTo(want[format], 6);
      expect(layout.logo).toMatchObject({ x: 438, w: 204, h: 46 });
      expect(layout.logo!.y + layout.logo!.h).toBeLessThanOrEqual(bottom[format]);
      const above = boxesAbove(layout);
      for (const op of above) expect(op.y + op.h, format).toBeLessThanOrEqual(layout.logo!.y - gap[format] + E);
      // The line under the shops stands between them and the logo, which keeps the shops' gap under it.
      const shopsBottom = Math.max(...above.map((op) => op.y + op.h));
      const line = layout.ops.slice(0, layout.logo!.at).filter((op): op is Extract<DrawOp, { kind: "text" }> => op.kind === "text" && op.y > shopsBottom);
      // Drawn in capitals, with the Czech ties as no-break spaces.
      const plainText = (text: string) => text.toLocaleLowerCase("cs").replace(/\s+/gu, " ");
      expect(line.map((op) => plainText(op.text)), format).toEqual([plainText(demoClosing.footer!)]);
      // Its descenders end a quarter of its size under the baseline.
      expect(line[0].y + line[0].font.size * 0.25, format).toBeLessThanOrEqual(layout.logo!.y - gap[format] + E);
      // Without that line the logo moves up under the shops, with the same gap.
      const bare = closing({ format, place: "under-shops", slide: { footer: "" } }).layout;
      expect(Math.max(...boxesAbove(bare).map((op) => op.y + op.h)), format).toBeCloseTo(bare.logo!.y - gap[format], 6);
      expect(bare.logo!.y, format).toBeLessThan(layout.logo!.y);
      // The covers never grow for the logo; on a full slide they give up the height it takes.
      const plain = layoutSlide(demoClosing, { ...demo, format }, measureFor, { index: 3, total: 4 });
      coverHeights(layout).forEach((height, index) => expect(height).toBeLessThanOrEqual(coverHeights(plain)[index]));
    }
    const full = { heading: "Velmi dlouhý nadpis závěrečného slidu na dva řádky", caption: "Poslechni si celý příběh v audioknize nebo si přečti knihu, která vychází letos na podzim", logos: [...demoClosing.logos, ...demoClosing.logos] };
    const crowded = closing({ format: "1:1", place: "under-shops", slide: full }).layout;
    const bare = layoutSlide({ ...demoClosing, ...full }, { ...demo, format: "1:1" }, measureFor, { index: 3, total: 4 });
    expect(coverHeights(crowded)[0]).toBeLessThan(coverHeights(bare)[0]);
  });

  it("keeps a top-row logo clear of the stack and the pills in every format", () => {
    for (const format of FORMATS) {
      for (const place of ["top-left", "top-center", "top-right"] as const) {
        const { deck, slide, position, layout } = closing({ format, place, size: 0.2 });
        insideMargins(layout, format, `${format} ${place}`);
        clearOfPills(deck, slide, layout, `${format} ${place}`, position);
        const stack = layout.ops.slice(0, layout.logo!.at).filter((op) => op.kind === "image" || (op.kind === "rect" && op.w < 1080));
        for (const op of stack) if (op.kind === "image" || op.kind === "rect") expect(op.y, `${format} ${place}`).toBeGreaterThanOrEqual(layout.logo!.y + layout.logo!.h + 8 - E);
      }
    }
  });

  it("makes a top-row logo smaller under a scrim above the heading, and keeps 8 px above it", () => {
    const crowded = {
      caption: "Poslechni si celý příběh v audioknize nebo si přečti knihu, která vychází letos na podzim",
      logos: [...demoClosing.logos, ...demoClosing.logos],
      background: { kind: "generated" as const, style: "linear" as const, palette: ["#767676", "#7b7b7b", "#727272"], variant: 5 },
    };
    const { layout } = closing({ format: "1:1", place: "top-center", size: 0.2, slide: crowded });
    const scrims = layout.ops.slice(0, layout.logo!.at).filter((op): op is Extract<DrawOp, { kind: "rect" }> => op.kind === "rect" && op.w < 1080 && op.y < 120);
    expect(scrims.length).toBeGreaterThan(0);
    const scrimTop = Math.min(...scrims.map((scrim) => scrim.y));
    expect(layout.logo!.h).toBeLessThan(52);
    expect(layout.logo!.y + layout.logo!.h + 8).toBeLessThanOrEqual(scrimTop + E);
    expect(layout.logo!.y + layout.logo!.h / 2).toBe(LOGO.line);
    expect(kinds(layout)).not.toContain("logo-no-room");
    expect(layout.warnings).toContainEqual({ kind: "logo-fitted", width: layout.logo!.w });
  });
});

describe("the logo's size on the slide", () => {
  const WIDE = { width: 800, height: 100 };
  /**
   * One size warning with the drawn width when the logo is drawn smaller than its set size, and none otherwise. It is
   * `logo-shrunk` only where the cover's photos took the room, and `logo-fitted` everywhere else.
   */
  function saysSize(deck: Deck, slide: Slide, layout: SlideLayout, label: string, photos = false) {
    const sizes = layout.warnings.filter((warning) => warning.kind === "logo-shrunk" || warning.kind === "logo-fitted");
    if (!layout.logo) {
      expect(sizes, label).toEqual([]);
      return;
    }
    const set = deckLogoBox(deck.logo!, slide.kind);
    expect(sizes.map((warning) => warning.width), label).toEqual(layout.logo.w < set.w || layout.logo.h < set.h ? [layout.logo.w] : []);
    if (!photos) expect(sizes.every((warning) => warning.kind === "logo-fitted"), label).toBe(true);
  }

  it("says so when the pills or a scrim leave a top-row logo less room than its size", () => {
    const text = textSlide({ place: "top-left", handle: LONG_HANDLE, mark: WIDE, size: 0.12 });
    expect(deckLogoBox(text.deck.logo!, "text")).toMatchObject({ w: 367, h: 46 });
    expect(text.layout.logo).toMatchObject({ w: 231, h: 29 });
    expect(text.layout.warnings).toEqual([{ kind: "logo-fitted", width: 231 }]);
    const end = closing({ place: "top-left", handle: LONG_HANDLE, mark: WIDE, size: 0.2 });
    expect(deckLogoBox(end.deck.logo!, "closing")).toMatchObject({ w: 416, h: 52 });
    expect(end.layout.logo).toMatchObject({ w: 330, h: 41 });
    expect(end.layout.warnings).toContainEqual({ kind: "logo-fitted", width: 330 });
  });

  it("warns once with the drawn width on every kind, and never when the logo keeps its size", () => {
    let narrowed = 0;
    for (const format of FORMATS) {
      for (const handle of ["@vzor", LONG_HANDLE]) {
        for (const [mark, size] of [[WORDMARK, 0.07], [WIDE, 0.12], [WIDE, 0.2], [EMBLEM, 0.2]] as const) {
          for (const place of TEXT_LOGO_PLACES) {
            const { deck, slide, layout } = textSlide({ format, place, handle, mark, size });
            saysSize(deck, slide, layout, `text ${format} ${handle.length} ${mark.width} ${size} ${place}`);
            if (layout.logo && layout.logo.w < deckLogoBox(deck.logo!, "text").w) narrowed += 1;
          }
          for (const place of CLOSING_LOGO_PLACES) {
            const { deck, slide, layout } = closing({ format, place, handle, mark, size });
            saysSize(deck, slide, layout, `closing ${format} ${handle.length} ${mark.width} ${size} ${place}`);
          }
          for (const place of COVER_LOGO_PLACES) {
            for (const count of [0, 2]) {
              const { deck, slide, layout } = cover({ format, frames: count, handle, title: "Zasněžená stanice", logo: coverLogo(mark, place, size) });
              saysSize(deck, slide, layout, `cover ${format} ${handle.length} ${mark.width} ${size} ${place} ${count}`, count > 0);
            }
          }
        }
      }
    }
    expect(narrowed).toBeGreaterThan(0);
  });
});

describe("the logo's colour", () => {
  const inkOf = (mark: Mark, slide: Partial<CoverSlide> = {}) => {
    const { deck, slide: base } = cover({ logo: coverLogo(mark, "top-center") });
    const layout = layoutSlide({ ...base, ...slide }, deck, measureFor);
    return { op: layout.ops[layout.logo!.at], mode: layout.logo!.mode };
  };

  it("draws white and black as flat inks, Auto as auto, and its own colours as they are", () => {
    expect(inkOf({ ...WORDMARK, ink: "white" }).op).toMatchObject({ ink: WHITE, placeholder: WHITE });
    expect(inkOf({ ...WORDMARK, ink: "black" }).op).toMatchObject({ ink: NEAR_BLACK, placeholder: NEAR_BLACK });
    expect(inkOf({ ...WORDMARK, ink: "auto", mono: true }).op).toMatchObject({ ink: "auto", placeholder: WHITE });
    expect(inkOf({ ...WORDMARK, ink: "auto", mono: false }).op).toMatchObject({ ink: "auto" });
    const own = inkOf({ ...WORDMARK, ink: "own" });
    expect(own.op).not.toHaveProperty("ink");
    expect(own.mode).toBe("own");
  });

  it("never inks a logo that kept its file's background", () => {
    for (const ink of ["white", "black", "auto"] as const) expect(inkOf({ ...WORDMARK, alpha: false, ink }).op).not.toHaveProperty("ink");
  });

  it("takes the slide's own colour over the carousel's", () => {
    const mixed = inkOf({ ...WORDMARK, ink: "white" }, { logoInk: "black" });
    expect(mixed.op).toMatchObject({ ink: NEAR_BLACK });
    expect(mixed.mode).toBe("black");
  });

  it("shows or hides the logo by the slide's own switch over the carousel's", () => {
    const { deck, slide } = cover({ logo: coverLogo(WORDMARK, "top-center") });
    expect(layoutSlide({ ...slide, showLogo: false }, deck, measureFor).logo).toBeUndefined();
    const off = { ...deck, logo: { ...deck.logo!, cover: { ...deck.logo!.cover, on: false } } };
    expect(layoutSlide({ ...slide, showLogo: true }, off, measureFor).logo).toBeDefined();
  });
});
