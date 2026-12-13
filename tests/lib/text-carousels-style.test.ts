import { describe, expect, it } from "vitest";
import { createDeck, resplitDeck } from "@/lib/text-carousels/deck";
import { plainText } from "@/lib/text-carousels/inline";
import { ACCENT_LAYERS, layoutSlide, TEXT_BAND, TEXT_WIDTH, type DrawOp } from "@/lib/text-carousels/layout";
import { figtreeMeasureFor, metricsMeasureFor } from "@/lib/text-carousels/metrics";
import { DEFAULT_TEXT_STYLE, DeckSchema, emptyTextSlide, type CoverSlide, type Deck, type TextSlide } from "@/lib/text-carousels/model";
import { normalizeStoryText } from "@/lib/text-carousels/normalize";
import { paginateStory, sentences, splitOverflow } from "@/lib/text-carousels/paginate";
import { typeset } from "@/lib/text-carousels/typeset";

const measureFor = metricsMeasureFor;
type TextOp = Extract<DrawOp, { kind: "text" }>;
type RectOp = Extract<DrawOp, { kind: "rect" }>;

function deckWith(body: string, change: (deck: Deck) => Deck = (deck) => deck): Deck {
  const { deck } = createDeck({ text: "Úvod.", title: "Titulek", subtitle: "Podtitulek" }, measureFor);
  return change({ ...deck, slides: [deck.slides[0], { ...emptyTextSlide(body) }] });
}

const textOps = (ops: DrawOp[]) => ops.filter((op): op is TextOp => op.kind === "text");
const rects = (ops: DrawOp[]) => ops.filter((op): op is RectOp => op.kind === "rect");

describe("formats", () => {
  it("draws 4:5, 3:4 and 1:1 slides at their heights and splits taller slides into fewer of them", () => {
    const story = Array.from({ length: 30 }, (_, index) => `Věta číslo ${index + 1} o vlaku, který stál v lese a nikam nejel.`).join(" ");
    const heights = new Map<string, number>();
    const counts = new Map<string, number>();
    for (const format of ["4:5", "3:4", "1:1"] as const) {
      const { deck } = createDeck({ text: story, title: "T", subtitle: "", format }, measureFor);
      expect(DeckSchema.parse(deck).format).toBe(format);
      heights.set(format, layoutSlide(deck.slides[1], deck, measureFor).height);
      counts.set(format, deck.slides.length);
    }
    expect([...heights.values()]).toEqual([1350, 1440, 1080]);
    expect(counts.get("1:1")!).toBeGreaterThanOrEqual(counts.get("4:5")!);
    expect(counts.get("4:5")!).toBeGreaterThanOrEqual(counts.get("3:4")!);
  });

  it("reads decks saved before formats and styles existed", () => {
    const { deck } = createDeck({ text: "Text.", title: "T", subtitle: "" }, measureFor);
    const { format: _format, library: _library, style: _style, caption: _caption, ...old } = deck;
    void [_format, _library, _style, _caption];
    const parsed = DeckSchema.parse(old);
    expect(parsed.format).toBe("4:5");
    expect(parsed.library).toEqual([]);
    expect(parsed.style.bodyFont).toBe("figtree");
    expect(parsed.caption).toBe("");
  });
});

describe("formatted text", () => {
  it("draws bold and italic runs in their own faces", () => {
    const { ops } = layoutSlide(deckWith("Obyčejně **tučně** a *kurzívou*.").slides[1], deckWith(""), measureFor);
    const bold = textOps(ops).find((op) => op.text.includes("tučně"));
    const italic = textOps(ops).find((op) => op.text.includes("kurzívou"));
    expect(bold?.font.weight).toBe(800);
    expect(italic?.font.italic).toBe(true);
    expect(italic?.font.weight).toBe(600);
  });

  it("underlines and strikes through with bars under and across the words", () => {
    const deck = deckWith("Jedna __podtržená slova__ a ~~škrtnutá~~ dál.");
    const { ops } = layoutSlide(deck.slides[1], deck, measureFor);
    const word = textOps(ops).find((op) => op.text.includes("podtržená"))!;
    const struck = textOps(ops).find((op) => op.text.includes("škrtnutá"))!;
    const bars = rects(ops).filter((rect) => rect.h < 6);
    expect(bars).toHaveLength(2);
    const [under, strike] = bars;
    expect(under.y).toBeGreaterThan(word.y);
    expect(strike.y).toBeLessThan(struck.y);
    // One bar runs under both underlined words and the space between them.
    expect(under.w).toBeGreaterThan(measureFor(word.font)("podtržená slova") - 2);
  });

  it("colours highlighted words, or puts them on a box in the marker look", () => {
    const plain = deckWith("Text ==zvýrazněný== text.");
    const coloured = textOps(layoutSlide(plain.slides[1], plain, measureFor).ops).find((op) => op.text.includes("zvýrazněný"))!;
    expect(coloured.color).toBe(ACCENT_LAYERS.amber[0]);
    const boxed = { ...plain, style: { ...plain.style, markStyle: "box" as const, markColor: "#ffe14d" } };
    const { ops } = layoutSlide(boxed.slides[1], boxed, measureFor);
    const word = textOps(ops).find((op) => op.text.includes("zvýrazněný"))!;
    expect(word.color).toBe(boxed.style.bandColor);
    const box = rects(ops).find((rect) => rect.color === "#ffe14d")!;
    expect(box.radius).toBeGreaterThan(0);
    expect(box.x).toBeLessThan(word.x);
    expect(ops.indexOf(box)).toBeLessThan(ops.indexOf(word));
  });

  it("sets text left, centred or right when the slide asks for it", () => {
    const short = "Krátký řádek.";
    const width = measureFor({ family: "figtree", weight: 600, size: 36 })(short);
    for (const [align, x] of [["left", TEXT_BAND.padX], ["center", TEXT_BAND.padX + (TEXT_WIDTH - width) / 2], ["right", TEXT_BAND.padX + TEXT_WIDTH - width]] as const) {
      const deck = deckWith(short, (value) => ({ ...value, slides: [value.slides[0], { ...(value.slides[1] as TextSlide), style: { align } }] }));
      const [first] = textOps(layoutSlide(deck.slides[1], deck, measureFor).ops);
      expect(first.x).toBeCloseTo(x, 0);
    }
  });

  it("uses the slide's own font, colours and capitals over the carousel's", () => {
    const deck = deckWith("Malými písmeny.", (value) => ({
      ...value,
      slides: [value.slides[0], { ...(value.slides[1] as TextSlide), style: { bodyFont: "literata" as const, textColor: "#111111", uppercase: true, bandOpacity: 0 } }],
    }));
    const { ops } = layoutSlide(deck.slides[1], deck, measureFor);
    const [first] = textOps(ops);
    expect(first.font.family).toBe("literata");
    expect(first.font.weight).toBe(400);
    expect(first.color).toBe("#111111");
    expect(textOps(ops).map((op) => op.text).join("")).toContain("MALÝMI");
    // No band behind the text, so the text gets a shadow to stay readable on the photo.
    expect(rects(ops)).toHaveLength(0);
    expect(first.shadow).toBe(true);
  });

  it("keeps the words in order whatever the formatting", () => {
    const body = "Ráno **přišel *vlak*** a ==nikdo== nevystoupil, ~~asi~~ __určitě__.";
    const set = typeset([body], figtreeMeasureFor({ weight: 600, size: 36 }), TEXT_WIDTH, {
      measureStyle: (style) => figtreeMeasureFor({ weight: style.bold ? 800 : 600, size: 36 }),
    });
    const words = set.paragraphs.flat().flatMap((line) => line.words.map((word) => word.runs.map((run) => run.text).join("")));
    expect(words.join(" ").replace(/\u00a0/g, " ")).toBe(plainText(body));
  });
});

describe("corners and cover", () => {
  it("puts the handle on every slide and the slide number on text slides", () => {
    const deck = deckWith("Text.", (value) => ({ ...value, style: { ...value.style, handle: "@pribehy", numbering: true } }));
    const cover = textOps(layoutSlide(deck.slides[0], deck, measureFor, { index: 0, total: 2 }).ops).map((op) => op.text);
    const text = textOps(layoutSlide(deck.slides[1], deck, measureFor, { index: 1, total: 2 }).ops).map((op) => op.text);
    expect(cover).toContain("@pribehy");
    expect(cover).not.toContain("1/2");
    expect(text).toContain("@pribehy");
    expect(text).toContain("2/2");
  });

  it("draws a swipe arrow on the cover only", () => {
    const deck = deckWith("Text.", (value) => ({ ...value, style: { ...value.style, swipe: true } }));
    expect(layoutSlide(deck.slides[0], deck, measureFor).ops.some((op) => op.kind === "arrow")).toBe(true);
    expect(layoutSlide(deck.slides[1], deck, measureFor).ops.some((op) => op.kind === "arrow")).toBe(false);
  });

  it("follows the cover's own title face, size, band place and capitals", () => {
    const deck = deckWith("Text.");
    const cover: CoverSlide = { ...(deck.slides[0] as CoverSlide), title: "Noční vlak", titleSize: 150, band: "top", style: { titleFont: "anton", uppercase: false, textColor: "#fafafa" } };
    const { ops } = layoutSlide(cover, deck, measureFor);
    const title = textOps(ops).filter((op) => op.text === "Noční vlak");
    expect(title).toHaveLength(4);
    expect(title.every((op) => op.font.family === "anton" && op.font.size === 150)).toBe(true);
    expect(title[3].color).toBe("#fafafa");
    expect(title[3].y).toBeLessThan(deck.format === "4:5" ? 500 : 9999);
  });
});

describe("splitting formatted stories", () => {
  it("starts a new slide at a line of dashes", () => {
    expect(normalizeStoryText("První.\n---\nDruhá.\n\n-----\n\nTřetí.\n---")).toEqual(["První.", "---", "Druhá.", "---", "Třetí."]);
    const { deck } = createDeck({ text: "Krátce.\n---\nPointa.", title: "T", subtitle: "" }, measureFor);
    expect(deck.slides.filter((slide) => slide.kind === "text").map((slide) => (slide as TextSlide).body)).toEqual(["Krátce.", "Pointa."]);
  });

  it("splits sentences that start with a mark", () => {
    expect(sentences("Konec věty. **Další** věta. ==Třetí== taky.")).toEqual(["Konec věty.", "**Další** věta.", "==Třetí== taky."]);
  });

  it("closes and reopens marks where a slide boundary cuts formatted text", () => {
    const sentence = "Tahle věta je celá tučně a pokračuje přes několik řádků, aby se příběh musel rozdělit.";
    const paragraph = `**${Array.from({ length: 24 }, () => sentence).join(" ")}**`;
    const { bodies } = paginateStory([paragraph], { size: 36, measureFor, height: 500 });
    expect(bodies.length).toBeGreaterThan(1);
    for (const body of bodies) {
      expect(body.startsWith("**")).toBe(true);
      expect(body.endsWith("**")).toBe(true);
      expect(plainText(body)).not.toContain("*");
    }
  });

  it("moves overflow with its open marks", () => {
    const sentence = "Druhá polovina je zvýrazněná a dlouhá, aby přetekla na další slide.";
    const body = `Začátek. ==${Array.from({ length: 20 }, () => sentence).join(" ")}==`;
    const { head, tail } = splitOverflow(body, 36, measureFor, 500, DEFAULT_TEXT_STYLE);
    expect(head.endsWith("==")).toBe(true);
    expect(tail.startsWith("==")).toBe(true);
    expect(plainText(head)).not.toContain("=");
    expect(plainText(tail)).not.toContain("=");
  });

  it("splits again at the carousel's own style", () => {
    const story = Array.from({ length: 20 }, (_, index) => `Věta ${index + 1} o tom, jak vlak stál v lese.`).join(" ");
    const { deck } = createDeck({ text: story, title: "T", subtitle: "" }, measureFor);
    const airy = resplitDeck({ ...deck, style: { ...deck.style, lineHeight: 2 } }, measureFor).deck;
    expect(airy.slides.length).toBeGreaterThan(deck.slides.length);
  });
});
