// @vitest-environment happy-dom
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CaptionPreview } from "@/components/text-carousels/caption-preview";
import { LookPresets, LookScopeSwitch } from "@/components/text-carousels/look-presets";
import { OutlineEditor } from "@/components/text-carousels/outline-editor";
import type { SlideIssue } from "@/components/text-carousels/slide-issues";
import type { StudioRenderer } from "@/components/text-carousels/use-studio-renderer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { textCarousels } from "@/lib/i18n/sections/text-carousels";
import { createDeck, mergeWithNext, removeSlide, splitSlideAt, updateSlide } from "@/lib/text-carousels/deck";
import { layoutSlide, type DrawOp } from "@/lib/text-carousels/layout";
import { applyLook, bandInScope, CAPTION_FOLD, captionFold, contrast, lookMarkColor, lookMatches, LOOK_IDS, LOOK_PRESETS, ownLookCount, resetOwnLooks, styleAll, styleInScope, type LookId } from "@/lib/text-carousels/looks";
import { metricsMeasureFor } from "@/lib/text-carousels/metrics";
import { ACCENTS, coverStyle, DEFAULT_DECK_STYLE, DeckSchema, DeckStyleSchema, emptyTextSlide, textStyle, type CoverSlide, type Deck, type TextSlide } from "@/lib/text-carousels/model";

const measureFor = metricsMeasureFor;
type TextOp = Extract<DrawOp, { kind: "text" }>;
type RectOp = Extract<DrawOp, { kind: "rect" }>;

/** A cover and four text slides, each from its own paragraph. */
function story(): Deck {
  const text = ["První odstavec o vlaku, který stál v lese.", "Druhý odstavec o ==sněhu== na kolejích.", "Třetí odstavec o prázdném nádraží.", "Čtvrtý odstavec o cestě domů."].join("\n---\n");
  return createDeck({ text, title: "Vlak", subtitle: "Příběh" }, measureFor).deck;
}

const preset = (id: LookId) => LOOK_PRESETS.find((item) => item.id === id)!;
const cover = (deck: Deck) => deck.slides[0] as CoverSlide;
const texts = (deck: Deck) => deck.slides.filter((slide): slide is TextSlide => slide.kind === "text");
const withSlide = (deck: Deck, index: number, change: Partial<TextSlide> | Partial<CoverSlide>): Deck => ({ ...deck, slides: deck.slides.map((slide, at) => (at === index ? ({ ...slide, ...change } as typeof slide) : slide)) });

/** A colour laid over a ground at an opacity, as the band lies over the photo. */
function over(color: string, opacity: number, ground: string): string {
  const mix = (at: number) => Math.round(Number.parseInt(color.slice(at, at + 2), 16) * opacity + Number.parseInt(ground.slice(at, at + 2), 16) * (1 - opacity));
  return `#${[1, 3, 5].map((at) => mix(at).toString(16).padStart(2, "0")).join("")}`;
}

describe("look presets", () => {
  it("offers six to eight looks with their own names, the carousel default first", () => {
    expect(LOOK_PRESETS.length).toBeGreaterThanOrEqual(6);
    expect(LOOK_PRESETS.length).toBeLessThanOrEqual(8);
    expect(LOOK_PRESETS.map((item) => item.id)).toEqual([...LOOK_IDS]);
    const [first] = LOOK_PRESETS;
    const deck = story();
    expect({ ...DEFAULT_DECK_STYLE, ...first.style }).toEqual(DEFAULT_DECK_STYLE);
    expect(lookMatches(deck, first)).toBe(true);
    // The default look on a new carousel changes nothing, so it records no Undo step.
    expect(applyLook(deck, first)).toBe(deck);
  });

  it("uses only values a saved carousel may hold", () => {
    const fields = Object.keys(LOOK_PRESETS[0].style).sort();
    for (const item of LOOK_PRESETS) {
      expect(ACCENTS).toContain(item.accent);
      expect(DeckStyleSchema.partial().strict().parse(item.style), item.id).toEqual(item.style);
      // Every look sets the same fields, and none of them is the handle, the slide numbers or the swipe arrow.
      expect(Object.keys(item.style).sort(), item.id).toEqual(fields);
      expect(item.style).not.toHaveProperty("handle");
      expect(item.style).not.toHaveProperty("numbering");
      expect(item.style).not.toHaveProperty("swipe");
      const applied = applyLook(story(), item);
      expect(DeckSchema.parse(applied), item.id).toEqual(applied);
    }
  });

  it("keeps the text and the highlighted words readable on the band, whatever photo lies under it", () => {
    for (const item of LOOK_PRESETS) {
      const { textColor, bandColor, bandOpacity, markStyle } = { ...DEFAULT_DECK_STYLE, ...item.style };
      expect(bandOpacity, item.id).toBeGreaterThanOrEqual(0.8);
      expect(contrast(textColor, bandColor), item.id).toBeGreaterThanOrEqual(7);
      // The photo showing through the band at its worst: white under a dark band, black under a light one.
      const worst = over(bandColor, bandOpacity, contrast(bandColor, "#ffffff") > contrast(bandColor, "#000000") ? "#ffffff" : "#000000");
      expect(contrast(textColor, worst), item.id).toBeGreaterThanOrEqual(4.5);
      const mark = lookMarkColor(item);
      // Marker boxes are opaque and carry words in the band colour; coloured words sit on the band itself.
      expect(markStyle === "box" ? contrast(bandColor, mark) : contrast(mark, worst), item.id).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("tells the looks apart: a carousel matches exactly the look it was given", () => {
    for (const item of LOOK_PRESETS) {
      const applied = applyLook(story(), item);
      expect(LOOK_PRESETS.filter((other) => lookMatches(applied, other)).map((other) => other.id)).toEqual([item.id]);
    }
  });

  it("matches a look whatever the case of the colours, and not once a field differs", () => {
    const paper = applyLook(story(), preset("paper"));
    expect(lookMatches({ ...paper, style: { ...paper.style, bandColor: "#F5EFE6" } }, preset("paper"))).toBe(true);
    expect(lookMatches({ ...paper, style: { ...paper.style, lineHeight: 1.52 } }, preset("paper"))).toBe(false);
    expect(lookMatches({ ...paper, accent: "teal" }, preset("paper"))).toBe(false);
    // The handle and the slide numbers are not part of a look.
    expect(lookMatches({ ...paper, style: { ...paper.style, handle: "@pribehy", numbering: true } }, preset("paper"))).toBe(true);
  });
});

describe("applying a look", () => {
  it("sets the title shadow and the style, and keeps the handle, the numbers, the text and the photos", () => {
    const deck = { ...story(), style: { ...story().style, handle: "@pribehy", numbering: true, swipe: true } };
    const applied = applyLook(deck, preset("forest"));
    expect(applied.accent).toBe("teal");
    expect(applied.style).toMatchObject({ bodyFont: "space-grotesk", titleFont: "barlow-condensed", bandColor: "#114c46", textColor: "#f5efe6", handle: "@pribehy", numbering: true, swipe: true });
    expect(applied.slides).toBe(deck.slides);
    expect(applied.bodySize).toBe(deck.bodySize);
    expect(applyLook(applied, preset("forest"))).toBe(applied);
  });

  it("leaves a slide's own look alone", () => {
    const base = story();
    const deck = withSlide(base, 2, { style: { textColor: "#ffe14d", align: "center" } });
    const applied = applyLook(deck, preset("editorial"));
    expect(texts(applied)[1].style).toEqual({ textColor: "#ffe14d", align: "center" });
    expect(applied.slides[2]).toBe(deck.slides[2]);
  });

  it("draws the slides in the new look", () => {
    const applied = applyLook(story(), preset("paper"));
    const { ops } = layoutSlide(applied.slides[2], applied, measureFor);
    const band = ops.find((op): op is RectOp => op.kind === "rect")!;
    const words = ops.filter((op): op is TextOp => op.kind === "text");
    expect(band).toMatchObject({ color: "#f5efe6", alpha: 0.94 });
    expect(words[0]).toMatchObject({ color: "#111111", font: { family: "literata", weight: 400 } });
    expect(words.find((op) => op.text.includes("sněhu"))?.color).toBe("#6e1d1a");
  });

  it("turns a white cover title dark on a light band, and white again on a dark one", () => {
    const deck = story();
    const paper = applyLook(deck, preset("paper"));
    const look = coverStyle(paper, cover(paper));
    expect(look).toMatchObject({ textColor: "#111111", bandColor: "#f5efe6", titleFont: "literata" });
    expect(contrast(look.textColor, look.bandColor)).toBeGreaterThan(7);
    // Back on the default look the cover follows the carousel again, with nothing of its own left behind.
    expect(applyLook(paper, preset("classic"))).toEqual(deck);
    expect(cover(applyLook(paper, preset("classic")))).not.toHaveProperty("style");
  });

  it("keeps a cover's own title colour while it reads, and a cover with its own band as it is", () => {
    const amber = withSlide(story(), 0, { style: { textColor: "#f2c48d", uppercase: false } });
    expect(cover(applyLook(amber, preset("night")))).toBe(cover(amber));
    // On the white band of the clean look amber no longer reads; white would not either, so the look's text colour is used.
    expect(cover(applyLook(amber, preset("clean"))).style).toEqual({ uppercase: false, textColor: "#111111" });
    const ownBand = withSlide(story(), 0, { style: { bandColor: "#000000" } });
    expect(cover(applyLook(ownBand, preset("paper")))).toBe(cover(ownBand));
  });
});

describe("how far a change of look reaches", () => {
  /** The second text slide has its own font and colour, the third its own alignment. */
  function mixed(): Deck {
    return withSlide(withSlide(story(), 2, { style: { bodyFont: "literata", textColor: "#ffe14d" } }), 3, { style: { align: "center" } });
  }

  it("changes the whole carousel and lets every slide follow", () => {
    const deck = mixed();
    const next = styleAll(deck, { textColor: "#f5efe6", bandOpacity: 0.8 });
    expect(next.style).toMatchObject({ textColor: "#f5efe6", bandOpacity: 0.8, bodyFont: "figtree" });
    expect(texts(next).map((slide) => textStyle(next, slide).textColor)).toEqual(["#f5efe6", "#f5efe6", "#f5efe6", "#f5efe6"]);
    expect(DeckSchema.parse(next)).toEqual(next);
  });

  it("keeps the fields a slide set for itself that the change does not name", () => {
    const deck = mixed();
    const next = styleAll(deck, { textColor: "#f5efe6" });
    expect(texts(next)[1].style).toEqual({ bodyFont: "literata" });
    expect(texts(next)[2].style).toEqual({ align: "center" });
    // Slides the change does not reach are the same objects, so they are not laid out again.
    expect(next.slides[3]).toBe(deck.slides[3]);
    expect(next.slides[1]).toBe(deck.slides[1]);
    expect(next.slides[0]).toBe(deck.slides[0]);
  });

  it("leaves no empty look on a slide whose only own field was changed", () => {
    const next = styleAll(mixed(), { align: "left" });
    expect(texts(next)[2]).not.toHaveProperty("style");
    expect(ownLookCount(next)).toBe(1);
  });

  it("drops the slides' own value without changing the carousel when the change is undefined", () => {
    const deck = mixed();
    const next = styleAll(deck, { textColor: undefined });
    expect(next.style).toEqual(deck.style);
    expect(texts(next)[1].style).toEqual({ bodyFont: "literata" });
    expect(styleAll(deck, {})).toBe(deck);
  });

  it("does not touch the cover's own look", () => {
    const deck = withSlide(mixed(), 0, { style: { textColor: "#f2c48d", bandOpacity: 0.5 } });
    expect(cover(styleAll(deck, { textColor: "#111111", bandOpacity: 1 }))).toBe(cover(deck));
  });

  it("routes a change to this slide, to this slide and the ticked ones, or to the whole carousel", () => {
    const deck = story();
    const [, first, second, third, fourth] = deck.slides.map((slide) => slide.id);
    const own = (next: Deck) => texts(next).map((slide) => slide.style?.align ?? null);

    const one = styleInScope(deck, "slide", second, [third, fourth], { align: "right" });
    expect(own(one)).toEqual([null, "right", null, null]);
    expect(one.style.align).toBe("justify");

    const some = styleInScope(deck, "selected", second, [fourth, deck.slides[0].id], { align: "right" });
    expect(own(some)).toEqual([null, "right", null, "right"]);
    // With nothing ticked, "selected" is just the slide being edited.
    expect(own(styleInScope(deck, "selected", first, [], { align: "right" }))).toEqual(["right", null, null, null]);

    const all = styleInScope(one, "all", second, [third], { align: "left" });
    expect(own(all)).toEqual([null, null, null, null]);
    expect(all.style.align).toBe("left");
  });

  it("moves the text band on the open slide, the ticked slides or every text slide", () => {
    const deck = story();
    const [coverId, first, second, third] = deck.slides.map((slide) => slide.id);
    const bands = (next: Deck) => texts(next).map((slide) => slide.band);
    const start = bands(deck)[0];

    expect(bands(bandInScope(deck, "slide", second, [third], "top"))).toEqual([start, "top", start, start]);
    expect(bands(bandInScope(deck, "selected", first, [third, coverId], "top"))).toEqual(["top", start, "top", start]);
    const all = bandInScope(deck, "all", second, [], "top");
    expect(bands(all)).toEqual(["top", "top", "top", "top"]);
    // The cover has no band and is left as it was.
    expect(all.slides[0]).toBe(deck.slides[0]);
    expect(DeckSchema.parse(all)).toEqual(all);
  });

  it("counts the slides with their own look and lets them follow the carousel again", () => {
    const deck = withSlide(mixed(), 4, { size: 30, band: "top", style: {} });
    expect(ownLookCount(deck)).toBe(2);
    const reset = resetOwnLooks(deck);
    expect(ownLookCount(reset)).toBe(0);
    expect(texts(reset).every((slide) => !("style" in slide))).toBe(true);
    expect(texts(reset)[3]).toMatchObject({ size: 30, band: "top" });
    expect(reset.slides[1]).toBe(deck.slides[1]);
    expect(resetOwnLooks(reset)).toBe(reset);
    expect(DeckSchema.parse(reset)).toEqual(reset);
  });
});

describe("caption fold", () => {
  const sentence = "Vlak stál v lese a nikdo z cestujících nevěděl proč.";

  it("shows a short caption whole", () => {
    expect(captionFold(sentence)).toEqual({ head: sentence, rest: "" });
    const exact = "a".repeat(CAPTION_FOLD - 6) + " konec";
    expect(Array.from(exact)).toHaveLength(CAPTION_FOLD);
    expect(captionFold(exact)).toEqual({ head: exact, rest: "" });
  });

  it("has nothing to show for an empty caption", () => {
    expect(captionFold("")).toEqual({ head: "", rest: "" });
    expect(captionFold("  \n\n ")).toEqual({ head: "", rest: "" });
  });

  it("cuts a long caption between words at about 125 characters", () => {
    const caption = Array.from({ length: 6 }, () => sentence).join(" ");
    const { head, rest } = captionFold(caption);
    expect(head.length).toBeLessThanOrEqual(CAPTION_FOLD);
    expect(head.length).toBeGreaterThan(CAPTION_FOLD - 40);
    expect(`${head} ${rest}`).toBe(caption);
    // A word that starts before the fold and ends after it moves to the hidden part whole.
    const start = "c".repeat(CAPTION_FOLD - 5);
    expect(captionFold(`${start} cestujících nevěděl proč.`)).toEqual({ head: start, rest: "cestujících nevěděl proč." });
  });

  it("cuts exactly at the fold when a word ends there", () => {
    const first = "b".repeat(CAPTION_FOLD);
    expect(captionFold(`${first} a dál text pokračuje`)).toEqual({ head: first, rest: "a dál text pokračuje" });
  });

  it("stops at the first line break when it comes before the fold", () => {
    const caption = `První řádek zve dál.\n\n${sentence}\n#vlak #les`;
    expect(captionFold(caption)).toEqual({ head: "První řádek zve dál.", rest: `${sentence}\n#vlak #les` });
    expect(captionFold("\n\n  Úvod. \r\nDruhý řádek.")).toEqual({ head: "Úvod.", rest: "Druhý řádek." });
  });

  it("keeps the line breaks of the hidden part when the first line is cut too", () => {
    const line = Array.from({ length: 4 }, () => sentence).join(" ");
    const { head, rest } = captionFold(`${line}\n\n#vlak`);
    expect(line.startsWith(head)).toBe(true);
    expect(rest.endsWith("nevěděl proč.\n\n#vlak")).toBe(true);
    expect(`${head} ${rest}`).toBe(`${line}\n\n#vlak`);
  });

  it("cuts inside a word only when no gap is near the fold, and never inside a character", () => {
    const address = `https://example.com/${"x".repeat(200)}`;
    const cut = captionFold(address);
    expect(Array.from(cut.head)).toHaveLength(CAPTION_FOLD);
    expect(cut.head + cut.rest).toBe(address);
    expect(Array.from(captionFold(`Odkaz ${address}`).head)).toHaveLength(CAPTION_FOLD);
    const faces = "😀".repeat(CAPTION_FOLD + 5);
    expect(captionFold(faces)).toEqual({ head: "😀".repeat(CAPTION_FOLD), rest: "😀".repeat(5) });
  });
});

describe("names the editor's browser test relies on", () => {
  it("keeps the slide strip the only list named Slides and the slide text field the only one with its label", () => {
    // The browser test finds both by a part of their name, so no other name may contain it.
    for (const t of [textCarousels.en, textCarousels.cs]) {
      const has = (name: string, part: string) => name.toLocaleLowerCase("cs").includes(part.toLocaleLowerCase("cs"));
      expect(has(t.outline.list, t.editor.slideList)).toBe(false);
      for (const number of [1, 3, 20]) expect(has(t.outline.field(number), t.editor.bodyLabel)).toBe(false);
      expect(Object.values(t.looks.names)).not.toContain(t.style.markStyles.box);
      expect(new Set(Object.values(t.looks.names)).size).toBe(LOOK_IDS.length);
    }
  });
});

describe("components", () => {
  let root: Root;
  let host: HTMLDivElement;
  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  const show = (element: ReactElement) => act(async () => { root.render(createElement(TooltipProvider, null, element)); });
  const buttons = () => [...host.querySelectorAll<HTMLButtonElement>("button")];
  /** The name assistive technology reads: the label, else the text that is not hidden from it. */
  const nameOf = (element: Element) => element.getAttribute("aria-label") ?? [...element.childNodes].filter((node) => !(node instanceof Element && node.getAttribute("aria-hidden") === "true")).map((node) => node.textContent).join("");
  const button = (name: string) => buttons().find((item) => nameOf(item) === name)!;
  const press = (name: string) => act(async () => { button(name).click(); });

  it("shows a tile for every look, presses the carousel's one and applies a look on a click", async () => {
    const applied: LookId[] = [];
    const t = textCarousels.en;
    await show(createElement(LookPresets, { deck: applyLook(story(), preset("paper")), onApply: (item) => applied.push(item.id), t }));
    expect(buttons().map(nameOf)).toEqual(LOOK_IDS.map((id) => t.looks.names[id]));
    expect(buttons().filter((item) => item.getAttribute("aria-pressed") === "true").map(nameOf)).toEqual(["Paper"]);
    await press("Forest");
    expect(applied).toEqual(["forest"]);
    // The tile is a picture of the look, hidden from assistive technology, in the look's own colours.
    const tile = button("Paper").querySelector<HTMLElement>('[aria-hidden="true"]')!;
    expect(tile.querySelector<HTMLElement>("span")!.style.backgroundColor).toBe("#f5efe6");
    expect(tile.innerHTML).toContain("ODS Carousel Literata");
  });

  it("says when slides keep their own look and offers to let them follow", async () => {
    const t = textCarousels.en;
    const deck = withSlide(story(), 2, { style: { align: "center" } });
    let reset = 0;
    await show(createElement(LookPresets, { deck, onApply: () => undefined, t }));
    expect(host.textContent).toContain(t.looks.ownKept(1));
    expect(button(t.looks.resetOwn)).toBeUndefined();
    await show(createElement(LookPresets, { deck, onApply: () => undefined, onResetOwn: () => { reset += 1; }, t }));
    await press(t.looks.resetOwn);
    expect(reset).toBe(1);
    await show(createElement(LookPresets, { deck: story(), onApply: () => undefined, onResetOwn: () => undefined, t }));
    expect(host.textContent).not.toContain(t.looks.ownKept(1));
  });

  it("switches the reach of the look controls, with the ticked slides only when some are ticked", async () => {
    const t = textCarousels.en;
    const picked: string[] = [];
    await show(createElement(LookScopeSwitch, { value: "slide", selected: 0, onChange: (scope) => picked.push(scope), t }));
    expect(buttons().map((item) => [nameOf(item), item.getAttribute("aria-pressed"), item.disabled])).toEqual([["This slide", "true", false], ["Selected (0)", "false", true], ["Whole carousel", "false", false]]);
    await press("Whole carousel");
    await show(createElement(LookScopeSwitch, { value: "all", selected: 2, onChange: (scope) => picked.push(scope), t }));
    expect(host.textContent).toContain(t.looks.scopeHelp.all);
    await press("Selected (2)");
    expect(picked).toEqual(["all", "selected"]);
  });

  describe("outline", () => {
    const t = textCarousels.en;
    let deck: Deck;
    let activeId: string;
    let calls: string[];
    let rootKeys: string[];
    /** Which slide has something to fix. */
    let flawed: number;
    const at = (id: string) => deck.slides.findIndex((slide) => slide.id === id) + 1;
    const draw = () => root.render(createElement(TooltipProvider, null, createElement("div", { onKeyDown: (event: { key: string }) => rootKeys.push(event.key) }, createElement(OutlineEditor, {
      deck,
      activeId,
      issues: new Map<string, SlideIssue>(deck.slides[flawed] ? [[deck.slides[flawed].id, { slideId: deck.slides[flawed].id, level: "error", kind: "overflow", text: t.editor.warnings.overflow }]] : []),
      onActivate: (id) => { calls.push(`activate ${at(id)}`); activeId = id; draw(); },
      onChangeBody: (id, body) => { calls.push(`type ${at(id)}`); deck = updateSlide(deck, id, { body }); draw(); },
      onSplit: (id, caret) => {
        calls.push(`split ${at(id)} at ${caret}`);
        const result = splitSlideAt(deck, id, caret);
        if (result.id) [deck, activeId] = [result.deck, result.id];
        draw();
      },
      onMergeUp: (id) => {
        calls.push(`join ${at(id)}`);
        const above = deck.slides[at(id) - 2];
        [deck, activeId] = [mergeWithNext(deck, above.id), above.id];
        draw();
      },
      onRemove: (id) => { calls.push(`delete ${at(id)}`); deck = removeSlide(deck, id); draw(); },
      t,
    }))));
    const fields = () => [...host.querySelectorAll<HTMLTextAreaElement>("textarea")];
    const bodies = () => texts(deck).map((slide) => slide.body);
    const focused = () => document.activeElement?.getAttribute("aria-label") ?? null;

    beforeEach(async () => {
      deck = createDeck({ text: ["První odstavec o vlaku.", "Druhý odstavec o lese.", "Třetí odstavec."].join("\n---\n"), title: "Vlak", subtitle: "" }, measureFor).deck;
      activeId = deck.slides[0].id;
      calls = [];
      rootKeys = [];
      flawed = 2;
      await act(async () => draw());
    });

    it("shows the cover's issue next to its title", async () => {
      flawed = 0;
      await act(async () => draw());
      expect(host.querySelector("li")!.textContent).toBe(`1Cover · Vlak${t.editor.warnings.overflow}`);
      expect(fields().every((field) => field.getAttribute("aria-invalid") === null)).toBe(true);
    });

    it("lists the cover and a named field for every text slide, with its issue and length", () => {
      const list = host.querySelector("ol")!;
      expect(list.getAttribute("aria-label")).toBe("Outline");
      expect(list.querySelectorAll("li")).toHaveLength(deck.slides.length);
      expect(list.querySelector("li")!.textContent).toBe("1Cover · Vlak");
      expect(list.querySelector('li[aria-current="true"]')).toBe(list.querySelector("li"));
      expect(fields().map((field) => [field.getAttribute("aria-label"), field.value, field.maxLength])).toEqual([
        ["Text of slide 2", "První odstavec o vlaku.", 2000],
        ["Text of slide 3", "Druhý odstavec o lese.", 2000],
        ["Text of slide 4", "Třetí odstavec.", 2000],
      ]);
      const [, second] = fields();
      expect(second.getAttribute("aria-invalid")).toBe("true");
      expect(second.getAttribute("aria-describedby")!.split(" ").map((id) => document.getElementById(id)!.textContent)).toEqual([t.editor.warnings.overflow, "22 / 2000"]);
      expect(fields()[0].getAttribute("aria-invalid")).toBeNull();
      expect(host.textContent).toContain(t.outline.totals(4, 60));
    });

    it("opens the slide whose field takes the focus and passes on what is typed", async () => {
      const [, second] = fields();
      await act(async () => { second.focus(); });
      expect(calls).toEqual(["activate 3"]);
      expect(host.querySelector('li[aria-current="true"]')!.contains(second)).toBe(true);
      // React listens for the native input event; the value is set the way the browser sets it.
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(second, "Druhý odstavec o lese a sněhu.");
        second.dispatchEvent(new Event("input", { bubbles: true }));
      });
      expect(calls).toEqual(["activate 3", "type 3"]);
      expect(bodies()[1]).toBe("Druhý odstavec o lese a sněhu.");
    });

    it("splits at the cursor on Cmd/Ctrl + Enter, keeps the key from the editor and moves the cursor to the new slide", async () => {
      const [, second] = fields();
      await act(async () => { second.focus(); });
      second.setSelectionRange(6, 6);
      await act(async () => { second.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", ctrlKey: true, bubbles: true, cancelable: true })); });
      expect(calls).toEqual(["activate 3", "split 3 at 6"]);
      expect(rootKeys).toEqual([]);
      expect(bodies()).toEqual(["První odstavec o vlaku.", "Druhý", "odstavec o lese.", "Třetí odstavec."]);
      expect(focused()).toBe("Text of slide 4");
      expect((document.activeElement as HTMLTextAreaElement).selectionStart).toBe(0);
      // Other keys reach the editor, which owns the rest of the shortcuts.
      await act(async () => { second.dispatchEvent(new KeyboardEvent("keydown", { key: "z", metaKey: true, bubbles: true })); });
      expect(rootKeys).toEqual(["z"]);
    });

    it("does not split with the cursor at either end of the text", async () => {
      const [first] = fields();
      first.setSelectionRange(first.value.length, first.value.length);
      await press("Split slide 2 at the cursor");
      first.setSelectionRange(0, 0);
      await act(async () => { first.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", metaKey: true, bubbles: true, cancelable: true })); });
      expect(calls.filter((call) => call.startsWith("split"))).toEqual([]);
      expect(focused()).toBe("Text of slide 2");
      first.setSelectionRange(5, 5);
      await press("Split slide 2 at the cursor");
      expect(bodies().slice(0, 2)).toEqual(["První", "odstavec o vlaku."]);
    });

    it("joins a slide with the one above, but not the first text slide with the cover", async () => {
      expect(button("Join slide 2 with the slide above").disabled).toBe(true);
      await press("Join slide 4 with the slide above");
      expect(calls).toEqual(["join 4"]);
      expect(bodies()).toEqual(["První odstavec o vlaku.", "Druhý odstavec o lese.\nTřetí odstavec."]);
      // The cursor waits where the two texts met.
      expect(focused()).toBe("Text of slide 3");
      expect((document.activeElement as HTMLTextAreaElement).selectionStart).toBe("Druhý odstavec o lese.".length);
    });

    it("deletes a slide and hands the focus to its neighbour", async () => {
      await press("Delete slide 3");
      expect(bodies()).toEqual(["První odstavec o vlaku.", "Třetí odstavec."]);
      expect(focused()).toBe("Text of slide 3");
      await press("Delete slide 3");
      expect(focused()).toBe("Text of slide 2");
      await press("Delete slide 2");
      // Only the cover is left and it has no field, so the list itself takes the focus.
      expect(document.activeElement).toBe(host.querySelector("ol"));
      expect(fields()).toHaveLength(0);
    });

    it("stops splitting once the carousel is full and says why", async () => {
      deck = { ...deck, slides: [...deck.slides, ...Array.from({ length: 16 }, (_, index) => emptyTextSlide(`Další slide ${index + 1}.`))] };
      await act(async () => draw());
      expect(deck.slides).toHaveLength(20);
      expect(button("Split slide 2 at the cursor").disabled).toBe(true);
      expect(host.textContent).toContain(t.editor.full);
      const [first] = fields();
      first.setSelectionRange(5, 5);
      await act(async () => { first.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", metaKey: true, bubbles: true, cancelable: true })); });
      expect(calls).toEqual([]);
    });
  });

  describe("caption preview", () => {
    const renderer: StudioRenderer = { status: "ready", measureFor, photos: new Map(), failedPhotos: new Set(), version: 0, ensure: async () => undefined, fontsReady: () => true, ensureFonts: async () => undefined };
    const sentence = "Vlak stál v lese a nikdo z cestujících nevěděl proč.";

    it("shows the handle, the folded caption and what hides behind more, with a dot per slide to download", async () => {
      const t = textCarousels.en;
      const caption = `${[sentence, sentence, sentence].join(" ")}\n\n#vlak #les`;
      const deck = withSlide({ ...story(), caption, style: { ...story().style, handle: "@pribehy" } }, 3, { hidden: true });
      await show(createElement(CaptionPreview, { deck, renderer, t }));
      const block = host.querySelector('[data-testid="carousel-caption-preview"]')!;
      expect(document.getElementById(block.getAttribute("aria-labelledby")!)!.textContent).toBe("Roughly how the caption shows in the feed");
      const { head, rest } = captionFold(caption);
      const [shown, label, hidden] = [...block.querySelectorAll("p")].map((item) => item.textContent);
      expect(shown).toBe(`pribehy ${head}… more`);
      expect(label).toBe("Shown after tapping more");
      expect(hidden).toBe(rest);
      // The picture and the dots are decoration: four of the five slides will be downloaded.
      expect(block.querySelector("canvas")!.getAttribute("aria-hidden")).toBe("true");
      expect(block.querySelector('div[aria-hidden="true"]')!.children).toHaveLength(4);
      expect(block.querySelectorAll("button, a, img, svg")).toHaveLength(0);
    });

    it("shows a short caption whole and says when there is none", async () => {
      const t = textCarousels.cs;
      await show(createElement(CaptionPreview, { deck: { ...story(), caption: sentence }, renderer, t }));
      expect([...host.querySelectorAll("p")].map((item) => item.textContent)).toEqual([sentence]);
      await show(createElement(CaptionPreview, { deck: story(), renderer, t }));
      expect([...host.querySelectorAll("p")].map((item) => item.textContent)).toEqual([t.captionPreview.empty]);
    });

    it("draws no picture when every slide is hidden", async () => {
      const deck = { ...story(), slides: story().slides.map((slide) => ({ ...slide, hidden: true })) };
      await show(createElement(CaptionPreview, { deck, renderer, t: textCarousels.en }));
      expect(host.querySelector("canvas")).toBeNull();
    });
  });
});
