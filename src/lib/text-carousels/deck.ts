import {
  BODY_SIZE_DEFAULT,
  CLOSING_CAPTION_MAX,
  CLOSING_HEADING_MAX,
  DEFAULT_DECK_STYLE,
  MAX_BODY_CHARS,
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
import { pinClosingLast } from "./closing";
import { bodyRoom, contentMax, splitHeight, type MeasureFor } from "./layout";
import { marksOpenAt, outsideMarks, wrapOpenMarks } from "./inline";
import { normalizeStoryText, SLIDE_BREAK, storyShape, type LineBreaks } from "./normalize";
import { cutBody, joinAt, joinBodies, paginateStory, splitOverflow, type SlideCount } from "./paginate";
import { cleanLines, leadingTitle } from "./tidy";

/** Deck edits as pure functions, so the editor, the preview store and the tests share them. */

/** The slide with its `continues` flag set or taken away. The field is left out when false, as in older decks. */
function continuing(slide: TextSlide, continues: boolean): TextSlide {
  const { continues: _was, ...rest } = slide;
  void _was;
  return continues ? { ...rest, continues: true } : rest;
}

function firstLine(body: string): string {
  return body.trim().split("\n")[0].trim();
}

function lastLine(body: string): string {
  return (body.trim().split("\n").pop() ?? "").trim();
}

/**
 * Whether a line is still the paragraph it was before an edit: what the two share at the start and at the end
 * makes up at least half of the shorter one. Adding, cutting or fixing words, dividing the paragraph and joining it
 * with its neighbour all pass; a paragraph typed or pasted in its place does not.
 */
function sameParagraph(before: string, after: string): boolean {
  const short = Math.min(before.length, after.length);
  let start = 0;
  while (start < short && before[start] === after[start]) start += 1;
  let end = 0;
  while (end < short - start && before[before.length - 1 - end] === after[after.length - 1 - end]) end += 1;
  return short > 0 && (start + end) * 2 >= short;
}

/**
 * Whether the line at an edge of a hand-edited body is still the paragraph that stood there (see `sameParagraph`).
 * A line of one or two characters shares its only letter with any paragraph that starts or ends with it, so it is
 * the old paragraph only when the rest of that paragraph stands on the line beside it: the paragraph was divided
 * there. Alone it is the first key of a new text typed over the old one.
 */
function stillParagraph(before: string, line: string, beside: string, edge: "first" | "last"): boolean {
  if (!sameParagraph(before, line)) return false;
  if (line.length >= 3 || line.length >= before.length) return true;
  const rest = (edge === "first" ? before.slice(line.length) : before.slice(0, before.length - line.length)).trim();
  return beside !== "" && sameParagraph(rest, beside);
}

/**
 * `continues` after slides are moved, added or removed: a slide keeps the flag only while the slide right before
 * it is the one it was, because only that slide holds the start of its paragraph.
 */
function settleContinues(before: Slide[], after: Slide[]): Slide[] {
  const previous = new Map(before.map((slide, index) => [slide.id, before[index - 1]?.id]));
  return after.map((slide, index) => (slide.kind === "text" && slide.continues && (index === 0 || previous.get(slide.id) !== after[index - 1].id) ? continuing(slide, false) : slide));
}

export type NewDeck = {
  text: string;
  title: string;
  subtitle: string;
  accent?: Accent;
  photo?: Photo | null;
  size?: number;
  format?: Format;
  style?: Partial<DeckStyle>;
  /** How single line breaks of the paste are read: as wraps to join, as paragraph ends, or decided from the text. */
  lineBreaks?: LineBreaks;
  /** How many text slides the story should be split into; the cover is not counted. Left out, as many as it needs. */
  slides?: number;
};

export type NewDeckResult = {
  deck: Deck;
  truncated: boolean;
  detectedTitle: string | null;
  /** The line under a detected title that went to the cover as its subtitle. */
  detectedSubtitle: string | null;
  /** Text that did not fit the slide limit, as paragraphs. */
  rest: string[];
  /** How many paragraphs the story was read as, and whether its line breaks were read as wraps and joined. */
  paragraphs: number;
  wrapped: boolean;
  /** How the split into the asked number of slides ended. Present only when `slides` was given. */
  count?: SlideCount;
};

/**
 * The line under a detected title as it was pasted, with its end mark and its formatting: the last filled line
 * before `rest`. The subtitle `leadingTitle` reports is that line made plain for the cover.
 */
function pastedSubtitle(text: string, rest: string): string | undefined {
  const pasted = cleanLines(text).join("\n");
  return pasted.slice(0, pasted.length - rest.length).split("\n").filter(Boolean).pop();
}

/**
 * The deck with the text size the owner asked for. `askedSize` stays only while the text is set smaller than that;
 * a deck whose text has the asked size holds none, as the decks saved before the field.
 */
export function withAsked(deck: Deck, asked: number): Deck {
  const { askedSize: _was, ...rest } = deck;
  void _was;
  return rest.bodySize < asked ? { ...rest, askedSize: asked } : rest;
}

/**
 * A new carousel from a pasted story. With no title given, a short first line set apart from the text (or written
 * as a heading) becomes the cover title and is reported as `detectedTitle`; `deck.bodySize` is below the asked
 * size when the story needed smaller text to fit the slide limit or the number of slides, and `deck.askedSize`
 * then keeps the asked size for the next split. A story too long even for the smallest text fills the slides
 * further before any of it is cut off; what is cut off comes back in `rest`, as paragraphs. With `slides` the
 * story is spread over that many text slides and `count` says whether it could be.
 */
export function createDeck(input: NewDeck, measureFor: MeasureFor): NewDeckResult {
  const size = input.size ?? BODY_SIZE_DEFAULT;
  const format = input.format ?? "4:5";
  const style: DeckStyle = { ...DEFAULT_DECK_STYLE, ...input.style };
  const typed = input.title.trim();
  const typedSubtitle = input.subtitle.trim();
  const lead = typed ? null : leadingTitle(input.text);
  // A second short line under the title goes to the cover; with a subtitle typed by hand it stays in the story,
  // as it was pasted and not as the plain text the cover would show.
  const detectedSubtitle = lead?.subtitle && !typedSubtitle ? lead.subtitle : null;
  const kept = lead?.subtitle && typedSubtitle ? (pastedSubtitle(input.text, lead.rest) ?? lead.subtitle) : null;
  const story = !lead ? input.text : kept ? `${kept}\n\n${lead.rest}` : lead.rest;
  const shape = storyShape(story, { lineBreaks: input.lineBreaks });
  const height = slideHeight({ format });
  const { bodies, size: used, truncated, continues, rest, count } = paginateStory(shape.paragraphs, { size, measureFor, height: splitHeight(height), maxHeight: contentMax(height), style, slides: input.slides });
  const slides: Slide[] = [coverSlide(lead ? lead.title : typed, typedSubtitle || detectedSubtitle || ""), ...bodies.map((body, index) => continuing(emptyTextSlide(body), continues[index]))];
  const photo = input.photo ?? null;
  return {
    deck: withAsked({ version: 1, format, photo, library: photo ? [photo] : [], accent: input.accent ?? "amber", style, bodySize: used, source: input.text.slice(0, 20_000), caption: "", slides }, size),
    truncated,
    detectedTitle: lead ? lead.title : null,
    detectedSubtitle,
    rest,
    paragraphs: shape.paragraphs.filter((paragraph) => paragraph !== SLIDE_BREAK).length,
    wrapped: shape.wrapped,
    ...(count ? { count } : {}),
  };
}

/**
 * The text size a new split asks for: the one an earlier split made the text smaller from, else the size the text
 * has. A field at or below the size the text has was left behind by a size change and is not asked for.
 */
export function askedSizeOf(deck: Deck): number {
  return Math.max(deck.bodySize, deck.askedSize ?? 0);
}

/** Sets the carousel's text size by hand. That size is then the one the owner asked for, so `askedSize` goes. */
export function resizeText(deck: Deck, bodySize: number): Deck {
  return withAsked({ ...deck, bodySize }, bodySize);
}

/** A heading as a pasted story holds it: one line that is bold from its first character to its last. */
const HEADING_LINE = /^\*\*(?:[^*]|\*(?!\*))+\*\*$/u;

/**
 * Whether a slide holds text a new split keeps: a line that is neither blank nor a forced break (`---`). A text
 * slide without one (empty, only break lines, only a pull quote) is gone after the split.
 */
export function hasTextToSplit(slide: Slide): boolean {
  return slide.kind === "text" && slide.body.split("\n").some((line) => line.trim() !== "" && line.trim() !== SLIDE_BREAK);
}

/**
 * Joins the text of every text slide and splits it again at the deck's style and at the size the owner asked for:
 * `askedSize` when an earlier split made the text smaller, else the size the text has. The field is set again
 * when this split comes out smaller too and goes away when the text is at the asked size, so a carousel that was
 * saved, opened again or brought back by Undo still returns to that size.
 *
 * A paragraph that runs over several slides is one paragraph again before the split. Forced breaks (`---`)
 * survive as slide boundaries; pull quotes and the slides' own photos, sizes and styles are dropped. Text that no
 * longer fits comes back in `rest`. With `slides` the text is spread over that many text slides and `count` says
 * whether it could be.
 *
 * Covers are kept as they are and stay on their side of the text: a cover that closes the carousel still closes
 * it. A cover that stood between two text slides goes after the text, since the text is split as one story. The
 * closing slide is kept too, always last, and every slide that is not a text slide counts toward the slide limit.
 */
export function resplitDeck(deck: Deck, measureFor: MeasureFor, options: { slides?: number } = {}): { deck: Deck; truncated: boolean; rest: string[]; count?: SlideCount } {
  const textSlides = deck.slides.filter((slide): slide is TextSlide => slide.kind === "text");
  // A slide that opens with a heading (a line that is bold and nothing else) opens a slide after the new split too.
  const story = textSlides.reduce((joined, slide) => {
    const heading = joined !== "" && slide.continues !== true && HEADING_LINE.test(firstLine(slide.body).trim());
    return joinBodies(heading ? `${joined}\n${SLIDE_BREAK}` : joined, slide.body, slide.continues === true);
  }, "");
  const paragraphs = story.split("\n").map((line) => line.trim()).filter(Boolean);
  // Covers and the closing slide: every slide that is not a text slide is kept and takes a place of the 20.
  const covers = deck.slides.filter((slide) => slide.kind !== "text");
  const height = slideHeight(deck);
  const asked = askedSizeOf(deck);
  const { bodies, size, truncated, continues, rest, count } = paginateStory(paragraphs, { size: asked, measureFor, maxSlides: MAX_SLIDES - covers.length, height: splitHeight(height), maxHeight: contentMax(height), style: textStyle(deck), slides: options.slides });
  // The covers in front of the first slide with text to split open the carousel as before; any other cover closes
  // it. A text slide the split drops is no border: a cover behind it still opens the carousel.
  const firstText = deck.slides.findIndex(hasTextToSplit);
  const opening = firstText < 0 ? covers : deck.slides.slice(0, firstText).filter((slide) => slide.kind !== "text");
  const slides = pinClosingLast([...opening, ...bodies.map((body, index) => continuing(emptyTextSlide(body), continues[index])), ...covers.slice(opening.length)]);
  // A carousel with no cover and no text would be left with no slide at all, which no deck may be: it keeps one.
  return { deck: withAsked({ ...deck, bodySize: size, slides: slides.length ? slides : [emptyTextSlide()] }, asked), truncated, rest, ...(count ? { count } : {}) };
}

/**
 * Changes a slide's fields.
 *
 * `continues` says that a text slide's first paragraph is the rest of the last paragraph of the text slide before
 * it. A hand edit of a body keeps the flag while that can still be true and drops it for good when it cannot:
 * - the edited slide keeps its own flag while its first paragraph is still the old one (see `stillParagraph`); a
 *   new first paragraph or an empty body drops it;
 * - the text slide after it keeps its flag while the edited slide's last paragraph is still the old one.
 * A change that sets `continues` itself is taken as given. Moving, adding and removing slides follow
 * `settleContinues`.
 *
 * A slide that is no longer in the deck changes nothing and the same deck comes back, so Undo gets no empty step.
 * That happens when an upload ends after Undo or Delete took its slide away.
 */
export function updateSlide(deck: Deck, id: string, change: Partial<Slide>): Deck {
  const index = deck.slides.findIndex((slide) => slide.id === id);
  if (index < 0) return deck;
  const old = deck.slides[index];
  const slides = deck.slides.map((slide) => (slide.id === id ? ({ ...slide, ...change } as Slide) : slide));
  const edited = slides[index];
  if (old?.kind === "text" && edited?.kind === "text" && edited.body !== old.body) {
    const lines = edited.body.split("\n").map((line) => line.trim()).filter(Boolean);
    if (edited.continues && !("continues" in change) && !stillParagraph(firstLine(old.body), lines[0] ?? "", lines[1] ?? "", "first")) slides[index] = continuing(edited, false);
    const next = slides[index + 1];
    if (next?.kind === "text" && next.continues && !stillParagraph(lastLine(old.body), lines[lines.length - 1] ?? "", lines[lines.length - 2] ?? "", "last")) slides[index + 1] = continuing(next, false);
  }
  return { ...deck, slides };
}

export function insertTextSlide(deck: Deck, afterId: string, body = ""): { deck: Deck; id: string | null } {
  if (deck.slides.length >= MAX_SLIDES) return { deck, id: null };
  const slide = emptyTextSlide(body);
  const index = deck.slides.findIndex((item) => item.id === afterId);
  const slides = [...deck.slides];
  // The closing slide stays last: a slide asked for after it, or at the end, goes just before it.
  const closing = deck.slides.findIndex((item) => item.kind === "closing");
  const at = index < 0 ? slides.length : index + 1;
  slides.splice(closing >= 0 ? Math.min(at, closing) : at, 0, slide);
  return { deck: { ...deck, slides: settleContinues(deck.slides, slides) }, id: slide.id };
}

export function duplicateSlide(deck: Deck, id: string): { deck: Deck; id: string | null } {
  const index = deck.slides.findIndex((item) => item.id === id);
  // A carousel has one closing slide, so it is never copied.
  if (index < 0 || deck.slides.length >= MAX_SLIDES || deck.slides[index].kind === "closing") return { deck, id: null };
  const copy = { ...deck.slides[index], id: newId() };
  const slides = [...deck.slides];
  slides.splice(index + 1, 0, copy);
  return { deck: { ...deck, slides: settleContinues(deck.slides, slides) }, id: copy.id };
}

export function removeSlide(deck: Deck, id: string): Deck {
  if (deck.slides.length <= 1) return deck;
  return { ...deck, slides: settleContinues(deck.slides, deck.slides.filter((slide) => slide.id !== id)) };
}

export function moveSlide(deck: Deck, id: string, by: -1 | 1): Deck {
  const index = deck.slides.findIndex((slide) => slide.id === id);
  const target = index + by;
  if (index < 0 || target < 0 || target >= deck.slides.length) return deck;
  // The closing slide stays last: it does not move, and no slide trades places with it.
  if (deck.slides[index].kind === "closing" || deck.slides[target].kind === "closing") return deck;
  const slides = [...deck.slides];
  [slides[index], slides[target]] = [slides[target], slides[index]];
  return { ...deck, slides: settleContinues(deck.slides, slides) };
}

/** One slide gives the text it cannot hold to the slide after it. "stuck": it holds too much and there is nowhere to put it. */
function overflowStep(deck: Deck, index: number, measureFor: MeasureFor): { deck: Deck; state: "fits" | "moved" | "stuck" } {
  const slide = deck.slides[index];
  if (!slide || slide.kind !== "text") return { deck, state: "fits" };
  const size = slide.size ?? deck.bodySize;
  const { head, tail, continues } = splitOverflow(slide.body, size, measureFor, bodyRoom(slide, deck, measureFor), textStyle(deck, slide));
  if (!tail || !head) return { deck, state: "fits" };
  const slides = [...deck.slides];
  slides[index] = { ...slide, body: head };
  const next = slides[index + 1];
  const joined = next?.kind === "text" ? joinBodies(tail, next.body, next.continues === true) : null;
  // A next slide that cannot take the text (a body holds 2,000 characters) is left alone and a slide is added.
  if (next?.kind === "text" && joined !== null && joined.length <= MAX_BODY_CHARS) slides[index + 1] = continuing({ ...next, body: joined }, continues);
  else if (slides.length < MAX_SLIDES) slides.splice(index + 1, 0, continuing(emptyTextSlide(tail), continues));
  else return { deck, state: "stuck" };
  return { deck: { ...deck, slides }, state: "moved" };
}

/**
 * Moves the part of a text slide that does not fit at the deck size to the start of the next text slide, or to a
 * new slide after it. A paragraph cut by the move stays one paragraph: the slide that takes its end is marked as
 * continuing, and text moved in front of a slide that continued this one joins it after a space. Returns the deck
 * unchanged when everything fits, and when the moved text has nowhere to go.
 */
export function moveOverflow(deck: Deck, id: string, measureFor: MeasureFor): Deck {
  return overflowStep(deck, deck.slides.findIndex((slide) => slide.id === id), measureFor).deck;
}

/**
 * Moves overflow onward through the carousel. Every text slide from the first (or from `fromId`) to the last gives
 * the text it cannot hold to the slide after it, which may then have to pass text on in turn; a slide is added
 * where there is none to take it. `moved` counts the slides that gave text away. `truncated` is true when a slide
 * still holds more than fits because the carousel is full.
 */
export function moveOverflowOnward(deck: Deck, measureFor: MeasureFor, fromId?: string): { deck: Deck; moved: number; truncated: boolean } {
  let current = deck;
  let moved = 0;
  let truncated = false;
  for (let index = fromId ? Math.max(0, deck.slides.findIndex((slide) => slide.id === fromId)) : 0; index < current.slides.length; index += 1) {
    const step = overflowStep(current, index, measureFor);
    current = step.deck;
    if (step.state === "moved") moved += 1;
    if (step.state === "stuck") truncated = true;
  }
  return { deck: current, moved, truncated };
}

/** Moves a slide to a new position (drag and drop). */
export function moveSlideTo(deck: Deck, id: string, to: number): Deck {
  const from = deck.slides.findIndex((slide) => slide.id === id);
  // The closing slide is not dragged; it stays last.
  if (from < 0 || deck.slides[from].kind === "closing") return deck;
  const slides = [...deck.slides];
  const [slide] = slides.splice(from, 1);
  // A slide dragged to the end lands just before the closing slide.
  const closing = slides.findIndex((item) => item.kind === "closing");
  const target = Math.max(0, Math.min(closing >= 0 ? closing : slides.length, to));
  if (target === from) return deck;
  slides.splice(target, 0, slide);
  return { ...deck, slides: settleContinues(deck.slides, slides) };
}

/** Removes several slides; at least one slide always stays. */
export function removeSlides(deck: Deck, ids: ReadonlySet<string>): Deck {
  const slides = deck.slides.filter((slide) => !ids.has(slide.id));
  return slides.length ? { ...deck, slides: settleContinues(deck.slides, slides) } : { ...deck, slides: [deck.slides[0]] };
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

/** The slide with another slide's own logo switch and colour; one the other slide does not have is removed. */
function withLogoSettings<T extends Slide>(slide: T, source: Slide): T {
  const next = { ...slide };
  if (source.showLogo === undefined) delete next.showLogo;
  else next.showLogo = source.showLogo;
  if (source.logoInk === undefined) delete next.logoInk;
  else next.logoInk = source.logoInk;
  return next;
}

/**
 * Copies a slide's look to other slides of its kind: style, size and band for text; style, band, title size and
 * the look of the instant photos for a cover, never the photos themselves, which are content. Every kind also
 * passes on its own logo switch and logo colour.
 */
export function copyFormat(deck: Deck, fromId: string, ids: ReadonlyArray<string>): Deck {
  const source = deck.slides.find((slide) => slide.id === fromId);
  if (!source) return deck;
  const set = new Set(ids);
  return {
    ...deck,
    slides: deck.slides.map((slide) => {
      if (!set.has(slide.id) || slide.id === source.id || slide.kind !== source.kind) return slide;
      if (source.kind === "text" && slide.kind === "text") return withLogoSettings({ ...slide, style: source.style ? { ...source.style } : undefined, size: source.size, band: source.band }, source);
      if (source.kind === "cover" && slide.kind === "cover") {
        const cover: CoverSlide = { ...slide, style: source.style ? { ...source.style } : undefined, band: source.band, titleSize: source.titleSize };
        if (source.instantLook) cover.instantLook = { ...source.instantLook };
        else delete cover.instantLook;
        return withLogoSettings(cover, source);
      }
      return withLogoSettings(slide, source);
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
 * Whether a text slide can be split at a caret. "full": the carousel already holds as many slides as it may.
 * "edge": there is no text before the caret or none after it, so there is nothing to split. A caret inside a mark
 * counts as standing in front of it, where the split is made (see `splitSlideAt`).
 */
export function canSplitAt(deck: Deck, id: string, offset: number): "ok" | "full" | "edge" {
  const slide = deck.slides.find((item) => item.id === id);
  if (!slide || slide.kind !== "text") return "edge";
  if (deck.slides.length >= MAX_SLIDES) return "full";
  const at = outsideMarks(slide.body, offset);
  return slide.body.slice(0, at).trim() && slide.body.slice(at).trim() ? "ok" : "edge";
}

/**
 * Splits a text slide at a character offset of its body: the text after the caret moves to a new slide right
 * after it. Formatting open at the caret is closed on this slide and opened again on the new one. A caret between
 * the two characters of a mark, or between a backslash and the mark it escapes, splits in front of them, so no
 * half of a mark is left on either slide. When the slide cannot be split, `id` is null and `reason` says why (see
 * `canSplitAt`).
 */
export function splitSlideAt(deck: Deck, id: string, caret: number): { deck: Deck; id: string | null; reason?: "full" | "edge" } {
  const check = canSplitAt(deck, id, caret);
  if (check !== "ok") return { deck, id: null, reason: check };
  const index = deck.slides.findIndex((slide) => slide.id === id);
  const slide = deck.slides[index] as TextSlide;
  const offset = outsideMarks(slide.body, caret);
  const head = slide.body.slice(0, offset).trimEnd();
  const tail = slide.body.slice(offset).trimStart();
  // Marks are paired within a paragraph, so the open ones are those of the paragraph the caret is in.
  const lineStart = slide.body.lastIndexOf("\n", offset - 1) + 1;
  const lineEnd = slide.body.indexOf("\n", offset);
  const line = slide.body.slice(lineStart, lineEnd < 0 ? undefined : lineEnd);
  const [open] = marksOpenAt(line, [offset - lineStart]);
  // A caret inside a paragraph leaves its end on the new slide, so joining the two again gives the paragraph back.
  const inside = line.slice(0, offset - lineStart).trim() !== "" && line.slice(offset - lineStart).trim() !== "";
  const next = slideLike(slide, wrapOpenMarks(tail, open, []), inside);
  const slides = [...deck.slides];
  slides[index] = { ...slide, body: wrapOpenMarks(head, [], open) };
  slides.splice(index + 1, 0, next);
  return { deck: { ...deck, slides }, id: next.id };
}

/**
 * Why two text slides are not joined. "long": together they are longer than a body may be (2,000 characters).
 * "quotes": both have a pull quote and a slide shows one, so the second would be lost.
 */
export type JoinRefusal = "long" | "quotes";

/**
 * Joins the text slide at `index` with the text slide after it. `at` is where the second one's text starts.
 * Null when the two are not text slides side by side; `refused` when they are and cannot be joined.
 */
function mergeAt(deck: Deck, index: number): { deck: Deck; at: number; refused?: undefined } | { refused: JoinRefusal } | null {
  const slide = deck.slides[index];
  const next = deck.slides[index + 1];
  if (!slide || slide.kind !== "text" || next?.kind !== "text") return null;
  if (slide.quote.trim() && next.quote.trim()) return { refused: "quotes" };
  const { body, at } = joinAt(slide.body, next.body, next.continues === true);
  if (body.length > MAX_BODY_CHARS) return { refused: "long" };
  const slides = [...deck.slides];
  // The one quote between the two stays; a quote of spaces alone is none.
  slides[index] = { ...slide, body, quote: slide.quote.trim() ? slide.quote : next.quote };
  slides.splice(index + 1, 1);
  return { deck: { ...deck, slides }, at };
}

/**
 * Joins a text slide with the next text slide; the joined text keeps both slides' paragraphs. A paragraph that was
 * cut across the two is one paragraph again. Returns the deck unchanged when the two cannot be joined (see
 * `JoinRefusal`).
 */
export function mergeWithNext(deck: Deck, id: string): Deck {
  const merged = mergeAt(deck, deck.slides.findIndex((slide) => slide.id === id));
  return merged && !merged.refused ? merged.deck : deck;
}

/**
 * Joins a text slide into the text slide before it, as Backspace at the start of its text does. `id` is the slide
 * that now holds both texts and `offset` is where the joined text starts in its body: the place for the caret.
 * `id` is null and the deck unchanged when there is no text slide right before it, or when the two cannot be
 * joined; `reason` then says why (see `JoinRefusal`).
 */
export function mergeUp(deck: Deck, id: string): { deck: Deck; id: string | null; offset: number; reason?: JoinRefusal } {
  const index = deck.slides.findIndex((slide) => slide.id === id);
  const merged = index > 0 ? mergeAt(deck, index - 1) : null;
  if (!merged) return { deck, id: null, offset: 0 };
  if (merged.refused) return { deck, id: null, offset: 0, reason: merged.refused };
  return { deck: merged.deck, id: deck.slides[index - 1].id, offset: merged.at };
}

/** A new text slide with the look of another one, its own logo switch and colour included, as a split makes it. */
function slideLike(slide: TextSlide, body: string, continues: boolean): TextSlide {
  return continuing(withLogoSettings({ ...emptyTextSlide(body), style: slide.style ? { ...slide.style } : undefined, size: slide.size, band: slide.band }, slide), continues);
}

/** Whether a text slide holds its text at its size without shrinking. */
function holds(deck: Deck, slide: Slide, measureFor: MeasureFor): boolean {
  return slide.kind !== "text" || !splitOverflow(slide.body, slide.size ?? deck.bodySize, measureFor, bodyRoom(slide, deck, measureFor), textStyle(deck, slide)).tail;
}

/**
 * Moves one sentence between a text slide and the text slide after it. "push" sends this slide's last sentence to
 * the start of the next slide, or to a new slide when no text slide follows. "pull" brings the next slide's first
 * sentence to the end of this one, and takes the next slide away when that was all it held. Formatting open at
 * the cut is closed on one slide and opened again on the other, and a paragraph cut by the move stays one
 * paragraph. `moved` is false and the deck unchanged when there is nothing to move: this slide holds a single
 * sentence (push), no text slide follows (pull), the carousel is full, a body would pass 2,000 characters, or the
 * pull would take the next slide away with a pull quote this slide has no place for.
 * With `measureFor`, `fits` tells whether the slide that took the sentence still holds its text at its size.
 */
export function shiftSentence(deck: Deck, id: string, direction: "push" | "pull", measureFor?: MeasureFor): { deck: Deck; moved: boolean; fits: boolean } {
  const index = deck.slides.findIndex((slide) => slide.id === id);
  const slide = deck.slides[index];
  const next = deck.slides[index + 1];
  const none = { deck, moved: false, fits: true };
  if (!slide || slide.kind !== "text") return none;
  const done = (result: Deck, taker: number) => ({ deck: result, moved: true, fits: !measureFor || holds(result, result.slides[taker], measureFor) });
  const slides = [...deck.slides];
  if (direction === "push") {
    const { head, tail, continues } = cutBody(slide.body, -1);
    if (!head || !tail) return none;
    slides[index] = { ...slide, body: head };
    if (next?.kind === "text") {
      const body = joinBodies(tail, next.body, next.continues === true);
      if (body.length > MAX_BODY_CHARS) return none;
      slides[index + 1] = continuing({ ...next, body }, continues);
    } else if (slides.length < MAX_SLIDES) slides.splice(index + 1, 0, slideLike(slide, tail, continues));
    else return none;
    return done({ ...deck, slides }, index + 1);
  }
  if (next?.kind !== "text") return none;
  const { head, tail, continues } = cutBody(next.body, 1);
  if (!head) return none;
  if (!tail) {
    const merged = mergeAt(deck, index);
    return merged && !merged.refused ? done(merged.deck, index) : none;
  }
  const body = joinBodies(slide.body, head, next.continues === true);
  if (body.length > MAX_BODY_CHARS) return none;
  slides[index] = { ...slide, body };
  slides[index + 1] = continuing({ ...next, body: tail }, continues);
  return done({ ...deck, slides }, index);
}

/** The characters marks are written with, and spaces: a new split puts them elsewhere, so a place in the text is counted without them. */
const NOT_COUNTED = /[\s*_~=]/u;

function counted(text: string): number {
  let count = 0;
  for (const char of text) if (!NOT_COUNTED.test(char)) count += 1;
  return count;
}

/**
 * The place right after the `count`-th counted character of the bodies read in order, and after the marks that
 * close there. `closing` is the marks the text before the place ended with: they are not counted, and the place is
 * behind them, not inside the formatted run or between a backslash and the mark it escapes.
 */
function placeAfter(bodies: string[], count: number, closing = ""): { index: number; offset: number } {
  let left = count;
  for (let index = 0; index < bodies.length; index += 1) {
    const here = counted(bodies[index]);
    if (left <= here || index === bodies.length - 1) {
      const body = bodies[index];
      let offset = 0;
      let seen = 0;
      // By whole characters, as `counted` does: an emoji is two units of the string and one character.
      for (const char of body) {
        if (seen >= left) break;
        offset += char.length;
        if (!NOT_COUNTED.test(char)) seen += 1;
      }
      for (const char of closing) {
        if (body[offset] !== char) break;
        offset += 1;
      }
      return { index, offset };
    }
    left -= here;
  }
  return { index: 0, offset: 0 };
}

/** A break line at the very end of a text. */
const TRAILING_BREAK = new RegExp(`(?:^|\\n)${SLIDE_BREAK}\\s*$`, "u");

export type PasteResult = { deck: Deck; added: number; truncated: boolean; caret: { slideId: string; offset: number } };

/**
 * Pastes text into a text slide in place of the selection `start` to `end`. The pasted text is cleaned the way a
 * new story is. Text that fits stays on the slide. Text that does not is split the way a new story is, at the
 * slide's own size: this slide keeps the first part and new slides right after it, with its look, take the rest.
 *
 * `added` is how many slides were added and `caret` the place right after the pasted text. `truncated` is true
 * when the carousel could not take all of it: then as many whole sentences of the pasted text as fit are kept
 * and the rest of it is left out. The text the slide held before is never cut. When nothing of the pasted text
 * fits, the deck is returned unchanged.
 */
export function pasteIntoSlide(deck: Deck, id: string, start: number, end: number, text: string, measureFor: MeasureFor): PasteResult {
  const index = deck.slides.findIndex((slide) => slide.id === id);
  const slide = deck.slides[index];
  const length = slide?.kind === "text" ? slide.body.length : 0;
  const from = Math.max(0, Math.min(length, Math.min(start, end)));
  const to = Math.max(0, Math.min(length, Math.max(start, end)));
  const nothing = (truncated: boolean): PasteResult => ({ deck, added: 0, truncated, caret: { slideId: id, offset: to } });
  if (!slide || slide.kind !== "text") return nothing(false);
  const pasted = normalizeStoryText(text).join("\n");
  if (!pasted) return nothing(false);
  const before = slide.body.slice(0, from);
  const after = slide.body.slice(to);
  // White space around the copied text says how it joins the text around the caret; the cleaning took it away.
  const lead = !before || /\s$/u.test(before) ? "" : /^[^\S\n]*\n/u.test(text) ? "\n" : /^\s/u.test(text) ? " " : "";
  const trail = !after || /^\s/u.test(after) ? "" : /\n[^\S\n]*$/u.test(text) ? "\n" : /\s$/u.test(text) ? " " : "";
  // Marks pair up within a paragraph. Pasted paragraphs between the two halves of a formatted run would break it,
  // so the run is closed at the end of the paragraph the caret is in and opened again in the last pasted one.
  const lineStart = slide.body.lastIndexOf("\n", from - 1) + 1;
  const lineEnd = slide.body.indexOf("\n", from);
  const [open] = marksOpenAt(slide.body.slice(lineStart, lineEnd < 0 ? undefined : lineEnd), [from - lineStart]);
  const size = slide.size ?? deck.bodySize;
  const style = textStyle(deck, slide);
  const room = bodyRoom(slide, deck, measureFor);
  const total = cutBody(pasted, 0).sentences;
  const attempt = (count: number): { bodies: string[]; continues: boolean[]; caret: { index: number; offset: number }; first: string; last: string } | null => {
    // A paste cut off right at a break line ends without it: the break has no slide left to start, and the text
    // after the caret would follow the dashes on their line.
    const insert = `${lead}${count === total ? pasted : cutBody(pasted, count).head.replace(TRAILING_BREAK, "")}${trail}`;
    const joined = `${before}${insert}`;
    const firstBreak = joined.indexOf("\n", before.length);
    const lastBreak = joined.lastIndexOf("\n");
    const head = open.length && firstBreak >= 0 ? `${wrapOpenMarks(joined.slice(0, firstBreak), [], open)}${joined.slice(firstBreak, lastBreak + 1)}${wrapOpenMarks(joined.slice(lastBreak + 1), open, [])}` : joined;
    const body = `${head}${after}`;
    const lines = body.split("\n").map((line) => line.trim()).filter(Boolean);
    // The first and the last paragraph of the whole text, before the split deals their parts out over the slides.
    const edges = { first: lines[0] ?? "", last: lines[lines.length - 1] ?? "" };
    if (!lines.includes(SLIDE_BREAK) && body.length <= MAX_BODY_CHARS && !splitOverflow(body, size, measureFor, room, style).tail) {
      return { bodies: [body], continues: [false], caret: { index: 0, offset: head.length }, ...edges };
    }
    const plan = paginateStory(lines, { size, minSize: size, measureFor, height: Math.min(splitHeight(slideHeight(deck)), room), maxHeight: room, maxSlides: MAX_SLIDES - deck.slides.length + 1, style });
    // A break line is a slide boundary after the split and no text, so the caret is counted without it.
    const kept = head.split("\n").filter((line) => line.trim() !== SLIDE_BREAK).join("\n");
    return plan.truncated ? null : { bodies: plan.bodies, continues: plan.continues, caret: placeAfter(plan.bodies, counted(kept), /([*_~=]*)\s*$/u.exec(kept)?.[1] ?? ""), ...edges };
  };
  let count = total;
  let fitted = attempt(total);
  if (!fitted) {
    // The most sentences of the pasted text that still fit, found by halving.
    let low = 0;
    let high = total - 1;
    while (low < high) {
      const middle = Math.ceil((low + high) / 2);
      if (attempt(middle)) low = middle;
      else high = middle - 1;
    }
    count = low;
    fitted = count > 0 ? attempt(count) : null;
  }
  if (!fitted) return nothing(true);
  // The flags follow from where the paste went. Text kept in front of it means the slide still starts with its old
  // paragraph, and text kept after it means the next slide still continues this one, however many paragraphs were
  // pasted between. Only a paste at the very start or the very end of the text is compared with the old paragraph:
  // words added to it keep the flag, a paragraph put in its place drops it. Marks alone are no text kept: a paste
  // right inside the marks a body opens or ends with is a paste at that edge.
  const first = continuing({ ...slide, body: fitted.bodies[0] }, slide.continues === true && (counted(before) > 0 || sameParagraph(firstLine(slide.body), fitted.first)));
  const added = fitted.bodies.slice(1).map((body, at) => slideLike(slide, body, fitted.continues[at + 1]));
  const slides = [...deck.slides];
  slides.splice(index, 1, first, ...added);
  const follower = slides[index + fitted.bodies.length];
  if (follower?.kind === "text" && follower.continues && counted(after) === 0 && !sameParagraph(lastLine(slide.body), fitted.last)) slides[index + fitted.bodies.length] = continuing(follower, false);
  return {
    deck: { ...deck, slides },
    added: added.length,
    truncated: count < total,
    caret: { slideId: fitted.caret.index === 0 ? slide.id : added[fitted.caret.index - 1].id, offset: fitted.caret.offset },
  };
}

export type Match = { slideId: string; field: "title" | "subtitle" | "body" | "quote" | "footer"; count: number };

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
    const fields: Array<[Match["field"], string]> = slide.kind === "closing" ? [["title", slide.heading], ["body", slide.caption], ["footer", slide.footer ?? ""]] : slide.kind === "cover" ? [["title", slide.title], ["subtitle", slide.subtitle]] : [["body", slide.body], ["quote", slide.quote]];
    for (const [field, value] of fields) {
      const count = value.match(pattern)?.length ?? 0;
      if (count) matches.push({ slideId: slide.id, field, count });
    }
  }
  return matches;
}

/** A cover's title and subtitle and a text slide's pull quote hold this many characters; a body holds `MAX_BODY_CHARS`. */
const MAX_TITLE_CHARS = 80;
const MAX_QUOTE_CHARS = 200;

/** Replaces a text everywhere in the carousel's slides (or only in the listed slides); see `replaceInDeckCounted`. */
export function replaceInDeck(deck: Deck, query: string, replacement: string, matchCase = false, ids?: ReadonlyArray<string>): Deck {
  return replaceInDeckCounted(deck, query, replacement, matchCase, ids).deck;
}

/**
 * Replaces a text everywhere in the carousel's slides (or only in the listed slides) and counts the matches.
 * A field the replacement would make longer than it may be is left as it was, so no text is cut off at its end:
 * `skipped` counts the matches in such fields and `replaced` the ones that were replaced.
 */
export function replaceInDeckCounted(deck: Deck, query: string, replacement: string, matchCase = false, ids?: ReadonlyArray<string>): { deck: Deck; replaced: number; skipped: number } {
  const pattern = finder(query, matchCase);
  if (!pattern) return { deck, replaced: 0, skipped: 0 };
  const set = ids ? new Set(ids) : null;
  const counts = { replaced: 0, skipped: 0 };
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
  const swap = (value: string, max: number) => {
    let matches = 0;
    const next = value.replace(pattern, (found) => {
      matches += 1;
      return cased(found);
    });
    const fits = next.length <= max;
    counts[fits ? "replaced" : "skipped"] += matches;
    return fits ? next : value;
  };
  const slides = deck.slides.map((slide) => {
    if (set && !set.has(slide.id)) return slide;
    // The closing slide's heading and lines keep their own limits; its shop names are not searched. A slide saved
    // before the line under the logos gets none.
    if (slide.kind === "closing") {
      const footer = slide.footer === undefined ? {} : { footer: swap(slide.footer, CLOSING_CAPTION_MAX) };
      return { ...slide, heading: swap(slide.heading, CLOSING_HEADING_MAX), caption: swap(slide.caption, CLOSING_CAPTION_MAX), ...footer };
    }
    if (slide.kind === "cover") return { ...slide, title: swap(slide.title, MAX_TITLE_CHARS), subtitle: swap(slide.subtitle, MAX_TITLE_CHARS) } satisfies CoverSlide;
    return { ...slide, body: swap(slide.body, MAX_BODY_CHARS), quote: swap(slide.quote, MAX_QUOTE_CHARS) } satisfies TextSlide;
  });
  return { deck: { ...deck, slides }, ...counts };
}
