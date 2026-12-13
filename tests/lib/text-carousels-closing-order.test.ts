import { describe, expect, it } from "vitest";
import { demoCarousel } from "@/lib/demo/text-carousel-demo";
import { newClosingSlide } from "@/lib/text-carousels/closing";
import { duplicateSlide, insertTextSlide, moveSlide, moveSlideTo } from "@/lib/text-carousels/deck";
import { emptyTextSlide, MAX_SLIDES, type Deck } from "@/lib/text-carousels/model";

/** Every edit that adds or moves a slide keeps the closing slide last. */

/** The demo carousel (a cover and two text slides) with a closing slide at the end. */
function withClosing(): Deck {
  const deck = demoCarousel().deck;
  return { ...deck, slides: [...deck.slides, newClosingSlide("Dostupná na všech platformách")] };
}

const ids = (deck: Deck) => deck.slides.map((slide) => slide.id);
const kinds = (deck: Deck) => deck.slides.map((slide) => slide.kind);

describe("adding a text slide next to the closing slide", () => {
  it("puts a slide asked for after the closing slide just before it", () => {
    const deck = withClosing();
    const closing = deck.slides.at(-1)!;
    const added = insertTextSlide(deck, closing.id, "Nový text.");
    expect(added.id).not.toBeNull();
    expect(kinds(added.deck)).toEqual(["cover", "text", "text", "text", "closing"]);
    expect(added.deck.slides.at(-2)?.id).toBe(added.id);
  });

  it("puts a slide after the last text slide before the closing slide too", () => {
    const deck = withClosing();
    const added = insertTextSlide(deck, deck.slides.at(-2)!.id);
    expect(ids(added.deck).slice(-2)).toEqual([added.id, deck.slides.at(-1)!.id]);
    // After a slide in the middle it goes right after that slide, as before.
    const middle = insertTextSlide(deck, deck.slides[1].id);
    expect(ids(middle.deck).indexOf(middle.id!)).toBe(2);
  });

  it("puts a slide for an unknown place before the closing slide", () => {
    const deck = withClosing();
    const added = insertTextSlide(deck, "not-a-slide");
    expect(kinds(added.deck).at(-1)).toBe("closing");
    expect(added.deck.slides.at(-2)?.id).toBe(added.id);
  });

  it("still adds at the end of a carousel without a closing slide", () => {
    const deck = demoCarousel().deck;
    expect(insertTextSlide(deck, deck.slides.at(-1)!.id).deck.slides.at(-1)?.kind).toBe("text");
    const unknown = insertTextSlide(deck, "not-a-slide");
    expect(unknown.deck.slides.at(-1)?.id).toBe(unknown.id);
  });

  it("adds nothing to a full carousel", () => {
    const deck = withClosing();
    const full: Deck = { ...deck, slides: [...deck.slides.slice(0, -1), ...Array.from({ length: MAX_SLIDES - deck.slides.length }, () => emptyTextSlide("Text.")), deck.slides.at(-1)!] };
    expect(full.slides).toHaveLength(MAX_SLIDES);
    expect(insertTextSlide(full, full.slides[1].id)).toEqual({ deck: full, id: null });
  });
});

describe("copying slides", () => {
  it("never copies the closing slide", () => {
    const deck = withClosing();
    expect(duplicateSlide(deck, deck.slides.at(-1)!.id)).toEqual({ deck, id: null });
  });

  it("puts a copy of the slide before the closing slide between the two", () => {
    const deck = withClosing();
    const copied = duplicateSlide(deck, deck.slides.at(-2)!.id);
    expect(kinds(copied.deck)).toEqual(["cover", "text", "text", "text", "closing"]);
    expect(copied.deck.slides.at(-2)?.id).toBe(copied.id);
  });
});

describe("moving slides", () => {
  it("does not move the closing slide either way", () => {
    const deck = withClosing();
    const closing = deck.slides.at(-1)!.id;
    expect(moveSlide(deck, closing, -1)).toBe(deck);
    expect(moveSlide(deck, closing, 1)).toBe(deck);
  });

  it("does not move a slide past the closing slide, and still moves it the other way", () => {
    const deck = withClosing();
    const before = deck.slides.at(-2)!.id;
    expect(moveSlide(deck, before, 1)).toBe(deck);
    const moved = moveSlide(deck, before, -1);
    expect(ids(moved).at(-3)).toBe(before);
    expect(kinds(moved).at(-1)).toBe("closing");
  });

  it("refuses to drag the closing slide anywhere", () => {
    const deck = withClosing();
    const closing = deck.slides.at(-1)!.id;
    for (const to of [0, 2, 4, 99]) expect(moveSlideTo(deck, closing, to)).toBe(deck);
  });

  it("lands a slide dragged to the end just before the closing slide", () => {
    const deck = withClosing();
    const [cover, first] = ids(deck);
    for (const to of [3, 4, 99]) {
      const moved = moveSlideTo(deck, first, to);
      expect(kinds(moved).at(-1), String(to)).toBe("closing");
      expect(ids(moved).at(-2), String(to)).toBe(first);
    }
    // The slide just before the closing slide dragged to the end stays where it is.
    expect(moveSlideTo(deck, deck.slides.at(-2)!.id, 99)).toBe(deck);
    // Moves that keep away from the end work as before.
    expect(ids(moveSlideTo(deck, first, 0)).slice(0, 2)).toEqual([first, cover]);
    expect(ids(moveSlideTo(deck, cover, 99)).slice(-2)).toEqual([cover, deck.slides.at(-1)!.id]);
  });

  it("drags to the very end of a carousel without a closing slide, as before", () => {
    const deck = demoCarousel().deck;
    const [cover] = ids(deck);
    expect(ids(moveSlideTo(deck, cover, 99)).at(-1)).toBe(cover);
  });
});
