import { photoKey } from "./canvas";
import { shownPhoto } from "./closing";
import { instantPhotos, type Deck, type Slide } from "./model";

/**
 * Pure questions the download dialog asks of a deck: which number a slide carries, which slides a choice stands
 * for and which slides would be drawn without their photo or the photos in their instant frames. Nothing here touches the browser, so the tests run it
 * as it is.
 */

/** The quick choices of the download dialog. */
export type SlideScope = "all" | "selected" | "current";

/**
 * The slides a quick choice stands for: every slide that is posted, the ticked ones among them, or the slide
 * being edited. That last one is downloaded also when it is hidden.
 */
export function scopeSlideIds(deck: Deck, scope: SlideScope, activeId: string, selected: ReadonlySet<string>): string[] {
  if (scope === "current") return deck.slides.some((slide) => slide.id === activeId) ? [activeId] : [];
  return deck.slides.filter((slide) => !slide.hidden && (scope === "all" || selected.has(slide.id))).map((slide) => slide.id);
}

/** Ticks or unticks one slide by hand. A hand-made choice never holds a hidden slide. */
export function togglePicked(deck: Deck, picked: ReadonlySet<string>, slideId: string): Set<string> {
  const next = new Set<string>();
  for (const slide of deck.slides) {
    if (slide.hidden) continue;
    if (picked.has(slide.id) !== (slide.id === slideId)) next.add(slide.id);
  }
  return next;
}

/** Whether a choice holds every slide that is posted, so its ZIP is the whole carousel. */
export function holdsEveryVisible(deck: Deck, picked: ReadonlySet<string>): boolean {
  const visible = deck.slides.filter((slide) => !slide.hidden);
  return visible.length > 0 && visible.every((slide) => picked.has(slide.id));
}

/** The number each slide has in the strip, the pager and Find: its place among all slides, hidden ones counted. */
export function slideNumbers(deck: Deck): Map<string, number> {
  return new Map(deck.slides.map((slide, index) => [slide.id, index + 1]));
}

/**
 * The slides whose photo is not among the given ones: drawn now, they would show the dark ground alone. A closing
 * slide with a generated or plain background draws no photo, so it is never missing one.
 */
export function slidesMissingPhoto(deck: Deck, slides: ReadonlyArray<Slide>, photos: { has(key: string): boolean }): Slide[] {
  return slides.filter((slide) => {
    const photo = shownPhoto(deck, slide);
    return photo !== null && !photos.has(photoKey(photo));
  });
}

/** The slides with an instant frame whose photo is not among the given ones: drawn now, the frame would stay empty. */
export function slidesMissingInstant(slides: ReadonlyArray<Slide>, photos: { has(key: string): boolean }): Slide[] {
  return slides.filter((slide) => instantPhotos(slide).some((photo) => !photos.has(photoKey(photo))));
}
