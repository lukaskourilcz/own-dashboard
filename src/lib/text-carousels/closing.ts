import {
  CLOSING_CAPTION_MAX,
  DEFAULT_CLOSING_BACKGROUND,
  INVISIBLE_CHARACTERS,
  LOGO_NAME_MAX,
  MAX_LOGOS,
  MAX_SLIDES,
  closingPictures,
  instantPhotos,
  newId,
  pictureKey,
  picturePhoto,
  slidePhoto,
  type Carousel,
  type ClosingSlide,
  type Deck,
  type Logo,
  type Photo,
  type Picture,
  type Slide,
} from "./model";
import { showsLogo } from "./logo";

/**
 * The closing slide (owner request, 13 December 2026): the last slide of a carousel, with the book cover, the
 * audiobook cover, a line under them and the shops and apps that sell them. Everything here is pure. It imports
 * only model.ts and logo.ts, which imports only model.ts, so layout.ts, canvas.ts and the editor can all import it
 * without a cycle.
 */

export { closingPictures, pictureKey, picturePhoto };

/** Shops and apps the closing slide offers by name. Names only: no logo artwork ships with the code. */
export const BUILT_IN_LOGOS = ["Audiolibrix", "Audioteka", "Palmknihy", "Kosmas", "Knihy Dobrovský", "Luxor", "Martinus", "Alza", "Spotify", "Google Play Knihy", "Apple Books", "Kindle", "BookBeat"] as const;

export function isClosing(slide: Slide | undefined): slide is ClosingSlide {
  return slide?.kind === "closing";
}

/**
 * A new closing slide: no heading, an empty line under the covers, the given line under the logos, no covers, no
 * logos, white plates and a glow background.
 */
export function newClosingSlide(footer: string): ClosingSlide {
  return {
    id: newId(),
    kind: "closing",
    heading: "",
    caption: "",
    footer: footer.slice(0, CLOSING_CAPTION_MAX),
    book: null,
    audiobook: null,
    logos: [],
    plates: true,
    background: { ...DEFAULT_CLOSING_BACKGROUND, palette: [] },
  };
}

/** The covers and logo files of a slide as photos, so the photo cache loads them. */
export function closingPhotos(slide: Slide): Photo[] {
  return closingPictures(slide).map(picturePhoto);
}

/**
 * The photo a slide draws. A closing slide draws its photo only when its background is the photo; with a generated
 * or plain background a photo that does not load changes nothing, so nothing waits for it.
 */
export function shownPhoto(deck: Deck, slide: Slide): Photo | null {
  if (slide.kind === "closing" && slide.background.kind !== "photo") return null;
  return slidePhoto(deck, slide);
}

/**
 * Everything a slide needs loaded before it can be drawn: its photo, its covers and logo files, the photos in its
 * instant frames, then the carousel's logo where the slide shows it.
 */
export function slideImages(deck: Deck, slide: Slide): Photo[] {
  const photo = shownPhoto(deck, slide);
  const logo = deck.logo && showsLogo(deck, slide) ? [picturePhoto(deck.logo.picture)] : [];
  return [...(photo ? [photo] : []), ...closingPhotos(slide), ...instantPhotos(slide), ...logo];
}

/** Where the closing slide stands; -1 when there is none. */
export function closingIndex(slides: ReadonlyArray<Slide>): number {
  return slides.findIndex((slide) => slide.kind === "closing");
}

/** The slides with every closing slide moved to the end and the rest in order. The same array when nothing moves. */
export function pinClosingLast(slides: Slide[]): Slide[] {
  const rest = slides.filter((slide) => slide.kind !== "closing");
  if (slides.slice(rest.length).every((slide) => slide.kind === "closing")) return slides;
  return [...rest, ...slides.filter((slide) => slide.kind === "closing")];
}

/** The deck with the closing slide added at the end. Unchanged when the deck is full or has a closing slide already. */
export function appendClosing(deck: Deck, slide: ClosingSlide): Deck {
  if (deck.slides.length >= MAX_SLIDES || closingIndex(deck.slides) >= 0) return deck;
  return { ...deck, slides: [...deck.slides, slide] };
}

/** The slides with a cover or logo file that is not among the loaded ones: drawn now, they would show a placeholder. */
export function slidesMissingPicture(slides: ReadonlyArray<Slide>, photos: { has(key: string): boolean }): Slide[] {
  return slides.filter((slide) => closingPictures(slide).some((picture) => !photos.has(pictureKey(picture))));
}

/** The slides that show the carousel's logo while its picture is not loaded: drawn now, they would show a placeholder. */
export function slidesMissingLogo(deck: Deck, slides: ReadonlyArray<Slide>, photos: { has(key: string): boolean }): Slide[] {
  const logo = deck.logo;
  if (!logo || photos.has(pictureKey(logo.picture))) return [];
  return slides.filter((slide) => showsLogo(deck, slide));
}

/** The closing slide of the most recently saved other carousel, to start a new one from. `carousels` is newest first. */
export function newestClosing(carousels: ReadonlyArray<Carousel>, exceptId: string): ClosingSlide | null {
  for (const carousel of carousels) {
    if (carousel.id === exceptId) continue;
    const slide = carousel.deck.slides.find(isClosing);
    if (slide) return slide;
  }
  return null;
}

/** The optional fields a copy keeps when the source has them: the line under the logos, font sizes and shifts. */
const CARRIED = ["footer", "headingScale", "captionScale", "footerScale", "bookShift", "audiobookShift"] as const;

/**
 * A copy of a closing slide for another carousel, with a new id. Pictures whose path is in `paths` get the new
 * path, the copy uploaded into the other carousel's folder; the others are left out, so the copy never points
 * into a folder it does not own. A logo without its file keeps its name. The copy is shown even when the source
 * was hidden. Its own photo is left out too, since it belongs to the other carousel; "no photo" is kept, and so are
 * the slide's own logo switch and logo colour.
 */
export function copyClosing(source: ClosingSlide, paths: ReadonlyMap<string, string>): ClosingSlide {
  const moved = (picture: Picture | null | undefined): Picture | null => {
    const path = picture ? paths.get(picture.path) : undefined;
    return picture && path ? { ...picture, path } : null;
  };
  const logos = source.logos.map((logo): Logo => {
    const picture = moved(logo.picture);
    return picture ? { name: logo.name, picture } : { name: logo.name };
  });
  // Only fields the source has set, so a copy of a slide saved before them stays as it was.
  const carried: Partial<Pick<ClosingSlide, (typeof CARRIED)[number]>> = Object.fromEntries(CARRIED.flatMap((key) => (source[key] === undefined ? [] : [[key, source[key]]])));
  const copy: ClosingSlide = {
    id: newId(),
    kind: "closing",
    heading: source.heading,
    caption: source.caption,
    ...carried,
    book: moved(source.book),
    audiobook: moved(source.audiobook),
    logos,
    plates: source.plates,
    background: { ...source.background, palette: [...source.background.palette] },
  };
  if (source.showLogo !== undefined) copy.showLogo = source.showLogo;
  if (source.logoInk !== undefined) copy.logoInk = source.logoInk;
  return source.photo === null ? { ...copy, photo: null } : copy;
}

/** A logo name as the duplicate check compares it: trimmed, single spaces, lower case. */
function logoKey(name: string): string {
  return name.trim().replace(/\s+/gu, " ").toLocaleLowerCase("cs");
}

/** Where a shop is in the list, whatever its case and spacing; -1 when it is not there. */
export function logoIndex(logos: ReadonlyArray<Logo>, name: string): number {
  const key = logoKey(name);
  return logos.findIndex((logo) => logoKey(logo.name) === key);
}

export type LogoRefusal = "empty" | "duplicate" | "full";

/** The text cut to at most `max` UTF-16 units, without leaving half of an emoji, which the database refuses to store. */
function cutWhole(text: string, max: number): string {
  const cut = text.slice(0, max);
  return /[\uD800-\uDBFF]$/u.test(cut) ? cut.slice(0, -1) : cut;
}

/**
 * The list with a shop added at the end by name, or the reason it was not added. Characters that take no room are
 * dropped first, so a name made only of them is empty.
 */
export function addLogo(logos: ReadonlyArray<Logo>, name: string): { logos: Logo[]; refused: LogoRefusal | null } {
  const clean = cutWhole(name.replace(INVISIBLE_CHARACTERS, "").trim().replace(/\s+/gu, " "), LOGO_NAME_MAX).trim();
  if (!clean) return { logos: [...logos], refused: "empty" };
  if (logoIndex(logos, clean) >= 0) return { logos: [...logos], refused: "duplicate" };
  if (logos.length >= MAX_LOGOS) return { logos: [...logos], refused: "full" };
  return { logos: [...logos, { name: clean }], refused: null };
}

/** The list with one shop moved up (-1) or down (1). The same list when it cannot move. */
export function moveLogo(logos: Logo[], index: number, by: -1 | 1): Logo[] {
  const target = index + by;
  if (index < 0 || index >= logos.length || target < 0 || target >= logos.length) return logos;
  const next = [...logos];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}
