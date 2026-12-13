import { describe, expect, it } from "vitest";
import { scrollShift, slideAfterHistoryStep, unusedUploads } from "@/components/text-carousels/editor-helpers";
import { applyPhoto, createDeck, duplicateSlide, insertTextSlide, moveSlideTo, removeFromLibrary, removeSlide, removeSlides, replaceInDeck, splitSlideAt, updateSlide } from "@/lib/text-carousels/deck";
import { metricsMeasureFor } from "@/lib/text-carousels/metrics";
import type { Deck, Photo } from "@/lib/text-carousels/model";

const OWNER = "11111111-1111-4111-8111-111111111111";
const CAROUSEL = "0b7c2a43-5f0e-4b55-9d5a-2f4f8e0f1c11";
const upload = (n: number): Extract<Photo, { kind: "upload" }> => ({ kind: "upload", path: `${OWNER}/${CAROUSEL}/00000000-0000-4000-8000-${String(n).padStart(12, "0")}.jpg`, focus: { x: 0.5, y: 0.5 } });

/** A cover and three text slides. */
function story(): Deck {
  const text = ["První odstavec o vlaku.", "Druhý odstavec o lese.", "Třetí odstavec o sněhu."].join("\n---\n");
  return createDeck({ text, title: "Vlak", subtitle: "Příběh", photo: upload(1) }, metricsMeasureFor).deck;
}

describe("uploads to remove when the editor closes", () => {
  it("keeps every upload the deck still shows on a slide, as the carousel photo or in the library", () => {
    const deck = applyPhoto(story(), upload(2), [story().slides[1].id]);
    expect(unusedUploads([upload(1).path, upload(2).path], deck)).toEqual([]);
  });

  it("lists an upload once after it left the library, and nothing the editor never saw", () => {
    const deck = removeFromLibrary(applyPhoto(story(), upload(2), "all"), upload(2));
    expect(unusedUploads([upload(1).path, upload(2).path, upload(2).path], deck)).toEqual([upload(2).path]);
    expect(unusedUploads([], deck)).toEqual([]);
  });
});

describe("keeping the open slide's thumbnail in view", () => {
  const strip = { left: 100, right: 500 };

  it("leaves the strip alone when the thumbnail is in view", () => {
    expect(scrollShift(strip, { left: 200, right: 280 })).toBe(0);
  });

  it("moves just far enough to show a thumbnail cut off on either side, with a little room beside it", () => {
    expect(scrollShift(strip, { left: 460, right: 540 })).toBe(48);
    expect(scrollShift(strip, { left: 60, right: 140 })).toBe(-48);
    expect(scrollShift(strip, { left: 700, right: 780 }, 0)).toBe(280);
  });
});

describe("the slide shown after Undo or Redo", () => {
  const deck = story();
  const [cover, first, second, third] = deck.slides.map((slide) => slide.id);

  it("shows the slide now in the place of an added slide that Undo took away", () => {
    const added = insertTextSlide(deck, first);
    expect(slideAfterHistoryStep(added.deck, deck, added.id!)).toBe(second);
    const atEnd = insertTextSlide(deck, third);
    expect(slideAfterHistoryStep(atEnd.deck, deck, atEnd.id!)).toBe(third);
  });

  it("does the same when a duplicate is undone", () => {
    const copied = duplicateSlide(deck, second);
    expect(slideAfterHistoryStep(copied.deck, deck, copied.id!)).toBe(third);
    const last = duplicateSlide(deck, third);
    expect(slideAfterHistoryStep(last.deck, deck, last.id!)).toBe(third);
  });

  it("returns to the slide that was split", () => {
    const split = splitSlideAt(deck, first, 6);
    expect(split.id).not.toBeNull();
    expect(slideAfterHistoryStep(split.deck, deck, split.id!)).toBe(first);
  });

  it("shows a slide that Redo adds again or Undo brings back", () => {
    const added = insertTextSlide(deck, first);
    expect(slideAfterHistoryStep(deck, added.deck, first)).toBe(added.id);
    const removed = removeSlide(deck, second);
    expect(slideAfterHistoryStep(removed, deck, third)).toBe(second);
    const several = removeSlides(deck, new Set([first, second]));
    expect(slideAfterHistoryStep(several, deck, third)).toBe(first);
  });

  it("shows the slide after a removed one, or the last slide when the removed one was last", () => {
    expect(slideAfterHistoryStep(deck, removeSlide(deck, second), second)).toBe(third);
    expect(slideAfterHistoryStep(deck, removeSlide(deck, third), third)).toBe(second);
  });

  it("jumps to the slide whose text the step changed and stays when that is the slide being edited", () => {
    const edited = updateSlide(deck, second, { body: "Jiný odstavec o lese." });
    expect(slideAfterHistoryStep(edited, deck, third)).toBe(second);
    expect(slideAfterHistoryStep(edited, deck, second)).toBe(second);
  });

  it("compares slides by what they hold, not by object, so a replace that rebuilt every slide points at the changed one", () => {
    const replaced = replaceInDeck(deck, "lese", "parku");
    expect(replaced.slides.every((slide, index) => slide !== deck.slides[index])).toBe(true);
    expect(slideAfterHistoryStep(replaced, deck, third)).toBe(second);
  });

  it("keeps the slide being edited when the step touched no slide", () => {
    expect(slideAfterHistoryStep({ ...deck, caption: "Popisek" }, deck, second)).toBe(second);
    expect(slideAfterHistoryStep(moveSlideTo(deck, third, 1), deck, third)).toBe(third);
  });

  it("falls back to the first slide when the slide being edited is unknown", () => {
    expect(slideAfterHistoryStep(deck, deck, "missing")).toBe(cover);
  });
});
