import { photoKey } from "./canvas";
import { slidePhoto, type Deck, type Slide } from "./model";

/**
 * Pure questions the download dialog asks of a deck: which number a slide carries and which slides would be
 * drawn without their photo. Nothing here touches the browser, so the tests run it as it is.
 */

/** The number each slide has in the strip, the pager and Find: its place among all slides, hidden ones counted. */
export function slideNumbers(deck: Deck): Map<string, number> {
  return new Map(deck.slides.map((slide, index) => [slide.id, index + 1]));
}

/** The slides whose photo is not among the given ones: drawn now, they would show the dark ground alone. */
export function slidesMissingPhoto(deck: Deck, slides: ReadonlyArray<Slide>, photos: { has(key: string): boolean }): Slide[] {
  return slides.filter((slide) => {
    const photo = slidePhoto(deck, slide);
    return photo !== null && !photos.has(photoKey(photo));
  });
}
