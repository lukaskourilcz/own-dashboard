import { uploadPaths, type Deck, type Slide } from "@/lib/text-carousels/model";

/** Decisions the carousel editor makes that need no browser, kept apart so they can be tested. */

/** Uploaded files the editor has seen that the deck no longer shows anywhere, so they can leave storage. */
export function unusedUploads(tracked: Iterable<string>, deck: Deck): string[] {
  const used = uploadPaths(deck);
  return [...new Set(tracked)].filter((path) => !used.has(path));
}

/**
 * How far a sideways scroller has to move to show an item whole, with a little of its neighbour: negative to the
 * left, positive to the right, 0 when the item is in view already. Both boxes are measured from the same origin.
 */
export function scrollShift(box: { left: number; right: number }, item: { left: number; right: number }, margin = 8): number {
  if (item.left < box.left + margin) return item.left - box.left - margin;
  if (item.right > box.right - margin) return item.right - box.right + margin;
  return 0;
}

function sameSlide(a: Slide, b: Slide): boolean {
  return a === b || JSON.stringify(a) === JSON.stringify(b);
}

/**
 * The slide to show after Undo or Redo turned `before` into `after`. The slide being edited stays when the step
 * changed it; otherwise the first slide the step changed or brought back is shown. When the step only took slides
 * away, it is the slide now in the first freed place, or the last slide when that place is past the end. A step
 * that touched no slide (the caption, the carousel's look, the order) keeps the slide being edited.
 */
export function slideAfterHistoryStep(before: Deck, after: Deck, activeId: string): string {
  const old = new Map(before.slides.map((slide) => [slide.id, slide]));
  const changed = after.slides.filter((slide) => {
    const was = old.get(slide.id);
    return !was || !sameSlide(was, slide);
  });
  if (changed.some((slide) => slide.id === activeId)) return activeId;
  if (changed.length) return changed[0].id;
  const kept = new Set(after.slides.map((slide) => slide.id));
  const gone = before.slides.findIndex((slide) => !kept.has(slide.id));
  if (gone >= 0) return after.slides[Math.min(gone, after.slides.length - 1)]?.id ?? activeId;
  return kept.has(activeId) ? activeId : after.slides[0]?.id ?? activeId;
}
