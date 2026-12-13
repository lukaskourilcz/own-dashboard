import { pinClosingLast } from "./closing";
import { askedSizeOf, createDeck, withAsked } from "./deck";
import { plainText } from "./inline";
import { contentMax, splitHeight, type MeasureFor } from "./layout";
import { MAX_SLIDES, MAX_SOURCE_CHARS, emptyTextSlide, slideHeight, type CoverSlide, type Deck, type Slide, type TextSlide } from "./model";
import { SLIDE_BREAK, storyShape, type LineBreaks } from "./normalize";
import { paginateStory, type Pagination, type SlideCount } from "./paginate";
import { cleanLines, leadingTitle, markdownInline, tidyParagraph } from "./tidy";

/**
 * A whole new text for a carousel that exists (owner request, 13 December 2026). The owner revised his story
 * elsewhere and pastes all of it again: the text slides get a new split, while the carousel keeps its look, its
 * photos and its caption.
 */

/** What the dialog holds: the text, the cover's title and subtitle, how to read line breaks, the number of slides. */
export type StoryInput = {
  text: string;
  /** With the title empty, a short first line of the text becomes the cover title, as in a new carousel. */
  title: string;
  subtitle: string;
  lineBreaks?: LineBreaks;
  /** How many text slides the text is split into. Left out, as many as it needs. */
  slides?: number;
};

export type ReplaceStoryResult = {
  deck: Deck;
  truncated: boolean;
  /** Text that did not fit the slide limit, as paragraphs. */
  rest: string[];
  /** How the split into the asked number of slides ended. Present only when `slides` was given. */
  count?: SlideCount;
  /** The cover title read from the first line, when the title was left empty. */
  detectedTitle: string | null;
  /** The cover subtitle read from the line under it, when the subtitle was left empty too. */
  detectedSubtitle: string | null;
  /** A title the text opens with that is not the title typed. It stays in the story. */
  otherTitle: string | null;
  /** How many paragraphs the text was read as, and whether its line breaks were read as wraps and joined. */
  paragraphs: number;
  wrapped: boolean;
  /** The text size the split used, and the size it was asked for. */
  size: number;
  asked: number;
};

/**
 * How many text slides the carousel has room for: 19 beside one cover, as a new carousel, and one fewer for every
 * other slide that is not a text slide, such as the closing slide.
 */
export function textRoom(deck: Deck): number {
  return Math.min(MAX_SLIDES - 1, MAX_SLIDES - deck.slides.filter((slide) => slide.kind !== "text").length);
}

/** Line ends as `cleanLines` reads them, so the raw lines and the cleaned ones keep the same numbers. */
const LINE_SPLIT = /\r\n?|[\n\u000b\u000c\u0085\u2028\u2029]/u;
/** A row of = or of four or more hyphens under a line makes that line a heading. */
const UNDERLINE = /^(?:={3,}|-{4,})$/u;
/** Any title keeps createDeck from taking a first line for a cover the carousel does not have. */
const NO_COVER = "-";

/** A line as the comparison sees it: cleaned as a cover title is, then letters and digits only, in lower case. */
function lineKey(line: string): string {
  return plainText(tidyParagraph(markdownInline(line)))
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLocaleLowerCase("cs")
    .replace(/[^\p{L}\p{N}]/gu, "");
}

/** Whether a line of the text says what a field says, whatever its case, spacing, marks and punctuation. */
function sameLine(line: string, field: string): boolean {
  const key = lineKey(field);
  return key !== "" && lineKey(line) === key;
}

/**
 * The text without the lines the cover already shows: a first line equal to the title (with the row that
 * underlines it) and the next line when it equals the subtitle. A text that would be left empty stays whole.
 */
function withoutCoverLines(text: string, title: string, subtitle: string): string {
  const raw = text.split(LINE_SPLIT);
  const lines = cleanLines(text);
  if (raw.length !== lines.length) return text;
  const filled = (from: number) => {
    let index = from;
    while (index < lines.length && !lines[index]) index += 1;
    return index;
  };
  const first = filled(0);
  if (first >= lines.length || !sameLine(lines[first], title)) return text;
  let end = first + 1;
  if (UNDERLINE.test(lines[end] ?? "")) end += 1;
  const next = filled(end);
  if (subtitle && next < lines.length && sameLine(lines[next], subtitle)) end = next + 1;
  return lines.slice(end).some(Boolean) ? raw.slice(end).join("\n") : text;
}

/** The text createDeck splits for a new carousel: without the title and subtitle lines it puts on the cover. */
function storyOf(text: string, title: string, subtitle: string): string {
  const lead = title.trim() ? null : leadingTitle(text);
  return !lead ? text : lead.subtitle && subtitle.trim() ? `${lead.subtitle}\n\n${lead.rest}` : lead.rest;
}

/**
 * Splits a whole new text into the carousel's text slides, the way a new carousel with this carousel's format,
 * style and text size would be split (`createDeck`). `size` is the text size asked for; it defaults to the size
 * the owner last asked for (`askedSizeOf`), so text an earlier split made smaller goes back to that size when the
 * new text fits. The new deck keeps `askedSize` while its text is smaller than the size asked for.
 *
 * The carousel keeps its format, accent, style, photo library, carousel photo, caption and logo. Every slide that is not
 * a text slide (the cover) keeps its look and its side of the text: one before the text stays first, one after it
 * stays last, one between text slides stays after as many of them as before. The closing slide always ends up last,
 * also in a carousel that had no text slide. The first cover takes the title and subtitle given. A carousel
 * without a cover gets none, and no line of its text is taken for a title.
 *
 * New text slide i keeps from old text slide i its id, its own photo with its framing, its own look, its band
 * place and its own logo switch and colour. Its text, pull quote, own size and hidden state come from the new split: empty quote, no own size, shown.
 * Added slides get new ids; old text slides left over go.
 *
 * A first line equal to the title (and a line under it equal to the subtitle) is not put into the story again, so
 * pasting the same story twice does not repeat the cover lines on the first slide. With the title empty, a short
 * first line becomes the title as in a new carousel. A text that gives no slide text returns the same deck.
 */
export function replaceStory(deck: Deck, input: StoryInput, measureFor: MeasureFor, options: { size?: number } = {}): ReplaceStoryResult {
  const asked = options.size ?? askedSizeOf(deck);
  const oldText = deck.slides.filter((slide): slide is TextSlide => slide.kind === "text");
  const cover = deck.slides.find((slide): slide is CoverSlide => slide.kind === "cover") ?? null;
  const room = textRoom(deck);
  const unchanged: ReplaceStoryResult = { deck, truncated: false, rest: [], detectedTitle: null, detectedSubtitle: null, otherTitle: null, paragraphs: 0, wrapped: false, size: deck.bodySize, asked };
  if (!cleanLines(input.text).some(Boolean)) return unchanged;

  const title = cover ? input.title.trim() : "";
  const subtitle = cover ? input.subtitle.trim() : "";
  const text = title ? withoutCoverLines(input.text, title, subtitle) : input.text;
  // A title typed by hand and a different short first line: the line stays in the story and the dialog says so.
  const opening = title && text === input.text ? leadingTitle(text) : null;
  // With the title left empty, a detected subtitle line equal to the subtitle field goes to the cover as a new
  // carousel's would, instead of back into the story.
  const lead = cover && !title && subtitle ? leadingTitle(text) : null;
  const splitTitle = cover ? title : NO_COVER;
  const splitSubtitle = lead?.subtitle && sameLine(lead.subtitle, subtitle) ? "" : subtitle;
  const slides = input.slides === undefined || room < 1 ? undefined : Math.max(1, Math.min(room, Math.round(input.slides)));
  const made = createDeck({ text, title: splitTitle, subtitle: splitSubtitle, format: deck.format, accent: deck.accent, style: deck.style, size: asked, lineBreaks: input.lineBreaks, slides }, measureFor);
  const madeText = made.deck.slides.filter((slide): slide is TextSlide => slide.kind === "text");
  let split: Pagination = { bodies: madeText.map((slide) => slide.body), continues: madeText.map((slide) => slide.continues === true), size: made.deck.bodySize, truncated: made.truncated, rest: made.rest, ...(made.count ? { count: made.count } : {}) };
  if (split.bodies.length > room) {
    // More slides than this carousel has room for beside the slides it keeps: the same text, split into fewer.
    const shape = storyShape(storyOf(text, splitTitle, splitSubtitle), { lineBreaks: input.lineBreaks });
    const height = slideHeight(deck);
    split =
      room < 1
        ? { bodies: [], continues: [], size: asked, truncated: true, rest: shape.paragraphs.filter((paragraph) => paragraph !== SLIDE_BREAK) }
        : paginateStory(shape.paragraphs, { size: asked, measureFor, height: splitHeight(height), maxHeight: contentMax(height), style: made.deck.style, slides, maxSlides: room });
  }

  const fresh = split.bodies.map((body, index): TextSlide => {
    const old = oldText[index];
    const slide: TextSlide = old
      ? {
          id: old.id,
          kind: "text",
          body,
          quote: "",
          size: null,
          band: old.band,
          ...(old.style ? { style: { ...old.style } } : {}),
          ...(old.photo !== undefined ? { photo: old.photo } : {}),
          // The slide's own logo switch and colour stay with it, as its band and look do.
          ...(old.showLogo !== undefined ? { showLogo: old.showLogo } : {}),
          ...(old.logoInk !== undefined ? { logoInk: old.logoInk } : {}),
        }
      : emptyTextSlide(body);
    return split.continues[index] ? { ...slide, continues: true } : slide;
  });
  // A text that gives no slide text (a lone slide break, spacer characters) would leave only the cover.
  if (!fresh.length) return unchanged;
  const coverTitle = (title || made.detectedTitle || "").slice(0, 80);
  const coverSubtitle = (subtitle || made.detectedSubtitle || "").slice(0, 80);
  // Where each kept slide goes: after as many new text slides as it stood after; after the last one, at the end.
  const placed = new Map<number, Slide[]>();
  let seen = 0;
  for (const slide of deck.slides) {
    if (slide.kind === "text") {
      seen += 1;
      continue;
    }
    const at = seen > 0 && seen === oldText.length ? fresh.length : Math.min(seen, fresh.length);
    placed.set(at, [...(placed.get(at) ?? []), slide === cover ? { ...cover, title: coverTitle, subtitle: coverSubtitle } : slide]);
  }
  const ordered: Slide[] = [];
  for (let index = 0; index <= fresh.length; index += 1) {
    ordered.push(...(placed.get(index) ?? []));
    if (index < fresh.length) ordered.push(fresh[index]);
  }

  return {
    deck: withAsked({ ...deck, bodySize: split.size, source: input.text.slice(0, MAX_SOURCE_CHARS), slides: pinClosingLast(ordered) }, asked),
    truncated: split.truncated,
    rest: split.rest,
    ...(split.count ? { count: split.count } : {}),
    detectedTitle: cover && !title ? made.detectedTitle : null,
    detectedSubtitle: cover && !title && !subtitle ? made.detectedSubtitle : null,
    otherTitle: opening && !sameLine(opening.title, title) ? opening.title : null,
    paragraphs: made.paragraphs,
    wrapped: made.wrapped,
    size: split.size,
    asked,
  };
}
