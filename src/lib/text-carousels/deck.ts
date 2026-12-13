import {
  BODY_SIZE_DEFAULT,
  DEFAULT_DECK_STYLE,
  MAX_SLIDES,
  coverSlide,
  emptyTextSlide,
  newId,
  slideHeight,
  textStyle,
  type Accent,
  type Deck,
  type DeckStyle,
  type Format,
  type Photo,
  type Slide,
  type TextSlide,
} from "./model";
import { bodyRoom, splitHeight, type MeasureFor } from "./layout";
import { normalizeStoryText } from "./normalize";
import { paginateStory, splitOverflow } from "./paginate";

/** Deck edits as pure functions, so the editor, the preview store and the tests share them. */

export type NewDeck = { text: string; title: string; subtitle: string; accent?: Accent; photo?: Photo | null; size?: number; format?: Format; style?: Partial<DeckStyle> };

export function createDeck(input: NewDeck, measureFor: MeasureFor): { deck: Deck; truncated: boolean } {
  const size = input.size ?? BODY_SIZE_DEFAULT;
  const format = input.format ?? "4:5";
  const style: DeckStyle = { ...DEFAULT_DECK_STYLE, ...input.style };
  const { bodies, size: used, truncated } = paginateStory(normalizeStoryText(input.text), { size, measureFor, height: splitHeight(slideHeight({ format })), style });
  const slides: Slide[] = [coverSlide(input.title.trim(), input.subtitle.trim()), ...bodies.map((body) => emptyTextSlide(body))];
  const photo = input.photo ?? null;
  return {
    deck: { version: 1, format, photo, library: photo ? [photo] : [], accent: input.accent ?? "amber", style, bodySize: used, source: input.text.slice(0, 20_000), caption: "", slides },
    truncated,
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

