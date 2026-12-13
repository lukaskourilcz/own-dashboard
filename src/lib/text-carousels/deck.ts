import {
  BODY_SIZE_DEFAULT,
  DEFAULT_DECK_STYLE,
  MAX_LIBRARY,
  MAX_SLIDES,
  coverSlide,
  emptyTextSlide,
  newId,
  samePhoto,
  slideHeight,
  textStyle,
  type Accent,
  type CoverSlide,
  type Deck,
  type DeckStyle,
  type Format,
  type Photo,
  type Slide,
  type TextSlide,
  type TextStyle,
} from "./model";
import { bodyRoom, splitHeight, type MeasureFor } from "./layout";
import { marksOpenAt, wrapOpenMarks } from "./inline";
import { normalizeStoryText } from "./normalize";
import { paginateStory, splitOverflow } from "./paginate";
import { leadingTitle } from "./tidy";

/** Deck edits as pure functions, so the editor, the preview store and the tests share them. */

export type NewDeck = { text: string; title: string; subtitle: string; accent?: Accent; photo?: Photo | null; size?: number; format?: Format; style?: Partial<DeckStyle> };

/**
 * A new carousel from a pasted story. With no title given, a short first line set apart from the text (or written
 * as a heading) becomes the cover title and is reported as `detectedTitle`; `deck.bodySize` is below the asked
 * size when the story needed smaller text to fit the slide limit.
 */
export function createDeck(input: NewDeck, measureFor: MeasureFor): { deck: Deck; truncated: boolean; detectedTitle: string | null } {
  const size = input.size ?? BODY_SIZE_DEFAULT;
  const format = input.format ?? "4:5";
  const style: DeckStyle = { ...DEFAULT_DECK_STYLE, ...input.style };
  const typed = input.title.trim();
  const lead = typed ? null : leadingTitle(input.text);
  const { bodies, size: used, truncated } = paginateStory(normalizeStoryText(lead ? lead.rest : input.text), { size, measureFor, height: splitHeight(slideHeight({ format })), style });
  const slides: Slide[] = [coverSlide(lead ? lead.title : typed, input.subtitle.trim()), ...bodies.map((body) => emptyTextSlide(body))];
  const photo = input.photo ?? null;
  return {
    deck: { version: 1, format, photo, library: photo ? [photo] : [], accent: input.accent ?? "amber", style, bodySize: used, source: input.text.slice(0, 20_000), caption: "", slides },
    truncated,
    detectedTitle: lead ? lead.title : null,
  };
}

/**
 * Joins the text of every text slide and splits it again at the deck's size and style. Forced breaks (`---`)
 * survive as slide boundaries; pull quotes and the slides' own photos, sizes and styles are dropped.
 */
export function resplitDeck(deck: Deck, measureFor: MeasureFor): { deck: Deck; truncated: boolean } {
  const textSlides = deck.slides.filter((slide): slide is TextSlide => slide.kind === "text");
  const paragraphs = textSlides.flatMap((slide) => slide.body.split("\n").map((line) => line.trim()).filter(Boolean));
  const covers = deck.slides.filter((slide) => slide.kind === "cover");
  const { bodies, size, truncated } = paginateStory(paragraphs, { size: deck.bodySize, measureFor, maxSlides: MAX_SLIDES - covers.length, height: splitHeight(slideHeight(deck)), style: textStyle(deck) });
  return { deck: { ...deck, bodySize: size, slides: [...covers, ...bodies.map((body) => emptyTextSlide(body))] }, truncated };
}

export function updateSlide(deck: Deck, id: string, change: Partial<Slide>): Deck {
  return { ...deck, slides: deck.slides.map((slide) => (slide.id === id ? ({ ...slide, ...change } as Slide) : slide)) };
}

export function insertTextSlide(deck: Deck, afterId: string, body = ""): { deck: Deck; id: string | null } {
  if (deck.slides.length >= MAX_SLIDES) return { deck, id: null };
  const slide = emptyTextSlide(body);
  const index = deck.slides.findIndex((item) => item.id === afterId);
  const slides = [...deck.slides];
  slides.splice(index < 0 ? slides.length : index + 1, 0, slide);
  return { deck: { ...deck, slides }, id: slide.id };
}

export function duplicateSlide(deck: Deck, id: string): { deck: Deck; id: string | null } {
  const index = deck.slides.findIndex((item) => item.id === id);
  if (index < 0 || deck.slides.length >= MAX_SLIDES) return { deck, id: null };
  const copy = { ...deck.slides[index], id: newId() };
  const slides = [...deck.slides];
  slides.splice(index + 1, 0, copy);
  return { deck: { ...deck, slides }, id: copy.id };
}

export function removeSlide(deck: Deck, id: string): Deck {
  if (deck.slides.length <= 1) return deck;
  return { ...deck, slides: deck.slides.filter((slide) => slide.id !== id) };
}

export function moveSlide(deck: Deck, id: string, by: -1 | 1): Deck {
  const index = deck.slides.findIndex((slide) => slide.id === id);
  const target = index + by;
  if (index < 0 || target < 0 || target >= deck.slides.length) return deck;
  const slides = [...deck.slides];
  [slides[index], slides[target]] = [slides[target], slides[index]];
  return { ...deck, slides };
}

/**
 * Moves the part of a text slide that does not fit at the deck size to the start of the next text slide, or to a
 * new slide after it. Returns the deck unchanged when everything fits.
 */
export function moveOverflow(deck: Deck, id: string, measureFor: MeasureFor): Deck {
  const index = deck.slides.findIndex((slide) => slide.id === id);
  const slide = deck.slides[index];
  if (!slide || slide.kind !== "text") return deck;
  const size = slide.size ?? deck.bodySize;
  const { head, tail } = splitOverflow(slide.body, size, measureFor, bodyRoom(slide, deck, measureFor), textStyle(deck, slide));
  if (!tail || !head) return deck;
  const slides = [...deck.slides];
  slides[index] = { ...slide, body: head };
  const next = slides[index + 1];
  if (next?.kind === "text") slides[index + 1] = { ...next, body: `${tail}\n${next.body}`.trim() } satisfies TextSlide;
  else if (slides.length < MAX_SLIDES) slides.splice(index + 1, 0, emptyTextSlide(tail));
  else return deck;
  return { ...deck, slides };
}

/** Moves a slide to a new position (drag and drop). */
export function moveSlideTo(deck: Deck, id: string, to: number): Deck {
  const from = deck.slides.findIndex((slide) => slide.id === id);
  if (from < 0) return deck;
  const target = Math.max(0, Math.min(deck.slides.length - 1, to));
  if (target === from) return deck;
  const slides = [...deck.slides];
  const [slide] = slides.splice(from, 1);
  slides.splice(target, 0, slide);
  return { ...deck, slides };
}

/** Removes several slides; at least one slide always stays. */
export function removeSlides(deck: Deck, ids: ReadonlySet<string>): Deck {
  const slides = deck.slides.filter((slide) => !ids.has(slide.id));
  return slides.length ? { ...deck, slides } : { ...deck, slides: [deck.slides[0]] };
}

function withoutPhoto<T extends Slide>(slide: T): T {
  const { photo: _photo, ...rest } = slide;
  void _photo;
  return rest as T;
}

/** Adds photos to the carousel's library, skipping ones already there; the library holds at most `MAX_LIBRARY`. */
export function addToLibrary(deck: Deck, photos: Photo[]): Deck {
  const library = [...deck.library];
  for (const photo of photos) if (!library.some((item) => samePhoto(item, photo)) && library.length < MAX_LIBRARY) library.push(photo);
  return library.length === deck.library.length ? deck : { ...deck, library };
}

/**
 * Puts a photo on slides. "all" makes it the carousel's photo and clears every slide's own choice, so every slide
 * shows it; a list of slide ids gives just those slides the photo. The photo joins the library either way.
 */
export function applyPhoto(deck: Deck, photo: Photo, target: "all" | ReadonlyArray<string>): Deck {
  const withLibrary = addToLibrary(deck, [photo]);
  if (target === "all") return { ...withLibrary, photo, slides: withLibrary.slides.map(withoutPhoto) };
  const ids = new Set(target);
  return { ...withLibrary, slides: withLibrary.slides.map((slide) => (ids.has(slide.id) ? { ...slide, photo } : slide)) };
}

/** Takes the photo off slides: they show no photo, only the band colour ground. */
export function clearPhoto(deck: Deck, ids: ReadonlyArray<string>): Deck {
  const set = new Set(ids);
  return { ...deck, slides: deck.slides.map((slide) => (set.has(slide.id) ? { ...slide, photo: null } : slide)) };
}

/** Lets slides show the carousel's photo again. */
export function inheritPhoto(deck: Deck, ids: ReadonlyArray<string>): Deck {
  const set = new Set(ids);
  return { ...deck, slides: deck.slides.map((slide) => (set.has(slide.id) ? withoutPhoto(slide) : slide)) };
}

/** Removes a photo from the library and from every slide that shows it. */
export function removeFromLibrary(deck: Deck, photo: Photo): Deck {
  return {
    ...deck,
    photo: samePhoto(deck.photo, photo) ? null : deck.photo,
    library: deck.library.filter((item) => !samePhoto(item, photo)),
    slides: deck.slides.map((slide) => (samePhoto(slide.photo, photo) ? withoutPhoto(slide) : slide)),
  };
}

/** Deals the library's photos out over the slides in order (cover first), starting again when they run out. */
export function distributePhotos(deck: Deck, ids?: ReadonlyArray<string>): Deck {
  if (!deck.library.length) return deck;
  const set = ids ? new Set(ids) : null;
  let next = 0;
  return {
    ...deck,
    slides: deck.slides.map((slide) => {
      if (set && !set.has(slide.id)) return slide;
      const photo = deck.library[next % deck.library.length];
      next += 1;
      return { ...slide, photo };
    }),
  };
}

export type PhotoChange = Partial<Pick<Photo, "focus" | "zoom" | "darken" | "blur" | "gray">>;

/**
 * Adjusts the photo a slide shows. "slide" changes only this slide (a slide that showed the carousel's photo gets
 * its own copy); "everywhere" changes that photo on every slide, in the carousel photo and in the library.
 */
export function adjustPhoto(deck: Deck, slideId: string, change: PhotoChange, scope: "slide" | "everywhere"): Deck {
  const slide = deck.slides.find((item) => item.id === slideId);
  if (!slide) return deck;
  const current = slide.photo === undefined ? deck.photo : slide.photo;
  if (!current) return deck;
  const apply = (photo: Photo) => ({ ...photo, ...change }) as Photo;
  if (scope === "slide") return { ...deck, slides: deck.slides.map((item) => (item.id === slideId ? { ...item, photo: apply(current) } : item)) };
  const update = (photo: Photo | null | undefined) => (samePhoto(photo, current) ? apply(photo as Photo) : photo);
  return {
    ...deck,
    photo: update(deck.photo) ?? null,
    library: deck.library.map((photo) => update(photo) as Photo),
    slides: deck.slides.map((item) => (item.photo === undefined ? item : { ...item, photo: update(item.photo) })),
  };
}

/** Changes the look of text slides; `undefined` in the change returns a field to the carousel's default. */
export function styleSlides(deck: Deck, ids: ReadonlyArray<string>, change: Partial<TextStyle>): Deck {
  const set = new Set(ids);
  return {
    ...deck,
    slides: deck.slides.map((slide) => {
      if (slide.kind !== "text" || !set.has(slide.id)) return slide;
      const style = { ...slide.style, ...change };
      for (const key of Object.keys(style) as Array<keyof TextStyle>) if (style[key] === undefined) delete style[key];
      return { ...slide, style };
    }),
  };
}

/** Copies a slide's look (style, size and band for text; style, band and title size for a cover) to other slides of its kind. */
export function copyFormat(deck: Deck, fromId: string, ids: ReadonlyArray<string>): Deck {
  const source = deck.slides.find((slide) => slide.id === fromId);
  if (!source) return deck;
  const set = new Set(ids);
  return {
    ...deck,
    slides: deck.slides.map((slide) => {
      if (!set.has(slide.id) || slide.id === source.id || slide.kind !== source.kind) return slide;
      if (source.kind === "text" && slide.kind === "text") return { ...slide, style: source.style ? { ...source.style } : undefined, size: source.size, band: source.band };
      if (source.kind === "cover" && slide.kind === "cover") return { ...slide, style: source.style ? { ...source.style } : undefined, band: source.band, titleSize: source.titleSize };
      return slide;
    }),
  };
}

/** Makes a slide's own look the carousel default and lets every text slide follow it. */
export function makeDefaultStyle(deck: Deck, slideId: string): Deck {
  const source = deck.slides.find((slide): slide is TextSlide => slide.id === slideId && slide.kind === "text");
  if (!source?.style) return deck;
  const keys = Object.keys(source.style) as Array<keyof TextStyle>;
  return {
    ...deck,
    style: { ...deck.style, ...source.style },
    slides: deck.slides.map((slide) => {
      if (slide.kind !== "text" || !slide.style) return slide;
      const style = { ...slide.style };
      for (const key of keys) delete style[key];
      return { ...slide, style: Object.keys(style).length ? style : undefined };
    }),
  };
}

/**
 * Splits a text slide at a character offset of its body: the text after the caret moves to a new slide right
 * after it. Formatting open at the caret is closed on this slide and opened again on the new one.
 */
export function splitSlideAt(deck: Deck, id: string, offset: number): { deck: Deck; id: string | null } {
  const index = deck.slides.findIndex((slide) => slide.id === id);
  const slide = deck.slides[index];
  if (!slide || slide.kind !== "text" || deck.slides.length >= MAX_SLIDES) return { deck, id: null };
  const head = slide.body.slice(0, offset).trimEnd();
  const tail = slide.body.slice(offset).trimStart();
  if (!head || !tail) return { deck, id: null };
  // Marks are paired within a paragraph, so the open ones are those of the paragraph the caret is in.
  const lineStart = slide.body.lastIndexOf("\n", offset - 1) + 1;
  const lineEnd = slide.body.indexOf("\n", offset);
  const line = slide.body.slice(lineStart, lineEnd < 0 ? undefined : lineEnd);
  const [open] = marksOpenAt(line, [offset - lineStart]);
  const next: TextSlide = { ...emptyTextSlide(wrapOpenMarks(tail, open, [])), style: slide.style ? { ...slide.style } : undefined, size: slide.size, band: slide.band };
  const slides = [...deck.slides];
  slides[index] = { ...slide, body: wrapOpenMarks(head, [], open) };
  slides.splice(index + 1, 0, next);
  return { deck: { ...deck, slides }, id: next.id };
}

/** Joins a text slide with the next text slide; the joined text keeps both slides' paragraphs. */
export function mergeWithNext(deck: Deck, id: string): Deck {
  const index = deck.slides.findIndex((slide) => slide.id === id);
  const slide = deck.slides[index];
  const next = deck.slides[index + 1];
  if (!slide || slide.kind !== "text" || next?.kind !== "text") return deck;
  const slides = [...deck.slides];
  slides[index] = { ...slide, body: [slide.body.trim(), next.body.trim()].filter(Boolean).join("\n"), quote: slide.quote || next.quote };
  slides.splice(index + 1, 1);
  return { ...deck, slides };
}

export type Match = { slideId: string; field: "title" | "subtitle" | "body" | "quote"; count: number };

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function finder(query: string, matchCase: boolean): RegExp | null {
  return query ? new RegExp(escapeRegExp(query), matchCase ? "g" : "gi") : null;
}

/** Where a text occurs across the carousel's slides. */
export function findInDeck(deck: Deck, query: string, matchCase = false): Match[] {
  const pattern = finder(query, matchCase);
  if (!pattern) return [];
  const matches: Match[] = [];
  for (const slide of deck.slides) {
    const fields: Array<[Match["field"], string]> = slide.kind === "cover" ? [["title", slide.title], ["subtitle", slide.subtitle]] : [["body", slide.body], ["quote", slide.quote]];
    for (const [field, value] of fields) {
      const count = value.match(pattern)?.length ?? 0;
      if (count) matches.push({ slideId: slide.id, field, count });
    }
  }
  return matches;
}

/** Replaces a text everywhere in the carousel's slides (or only in the listed slides). */
export function replaceInDeck(deck: Deck, query: string, replacement: string, matchCase = false, ids?: ReadonlyArray<string>): Deck {
  const pattern = finder(query, matchCase);
  if (!pattern) return deck;
  const set = ids ? new Set(ids) : null;
  // Without "match case" the replacement follows the found word's case: "vlak" for "Vlak" becomes "Rychlík", for
  // "VLAK" it becomes "RYCHLÍK".
  const cased = (found: string) => {
    if (matchCase || !replacement) return replacement;
    const letters = found.replace(/[^\p{L}]/gu, "");
    if (letters.length > 1 && letters === letters.toLocaleUpperCase("cs") && letters !== letters.toLocaleLowerCase("cs")) return replacement.toLocaleUpperCase("cs");
    const first = found.charAt(0);
    if (first !== first.toLocaleLowerCase("cs")) return replacement.charAt(0).toLocaleUpperCase("cs") + replacement.slice(1);
    return replacement;
  };
  const swap = (value: string, max: number) => value.replace(pattern, (found) => cased(found)).slice(0, max);
  return {
    ...deck,
    slides: deck.slides.map((slide) => {
      if (set && !set.has(slide.id)) return slide;
      if (slide.kind === "cover") return { ...slide, title: swap(slide.title, 80), subtitle: swap(slide.subtitle, 80) } satisfies CoverSlide;
      return { ...slide, body: swap(slide.body, 2_000), quote: swap(slide.quote, 200) } satisfies TextSlide;
    }),
  };
}
