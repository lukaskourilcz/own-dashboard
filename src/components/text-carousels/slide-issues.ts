import type { textCarousels } from "@/lib/i18n/sections/text-carousels";
import { logoContrastWarning, type PhotoSource } from "@/lib/text-carousels/canvas";
import { layoutSlide, type MeasureFor, type SlideWarning } from "@/lib/text-carousels/layout";
import type { Deck } from "@/lib/text-carousels/model";
import { slidePositions } from "./slide-strip";

type Strings = (typeof textCarousels)["en"];

/**
 * `error` stops a slide from being posted as it is (no text, text that runs off it, a closing slide without covers,
 * instant photos or a logo left out, a note that does not fit); `info` is worth a look.
 */
export type SlideIssue = { slideId: string; level: "error" | "info"; kind: SlideWarning["kind"]; text: string };

export function warningText(warning: SlideWarning, t: Strings["editor"]): string {
  const closing = t.closingWarnings;
  const instant = t.instantWarnings;
  const logo = t.logoWarnings;
  switch (warning.kind) {
    case "empty":
      return t.warnings.empty;
    case "shrunk":
      return t.warnings.shrunk(warning.size);
    case "overflow":
      return t.warnings.overflow;
    case "too-wide":
      return t.warnings.tooWide(warning.words.join(", "));
    case "covers-missing":
      return closing.coversMissing;
    case "cover-missing":
      return closing.coverMissing[warning.cover];
    case "too-long":
      return closing.tooLong[warning.part];
    case "soft":
      return closing.soft[warning.cover](warning.height);
    case "instant-small":
      return instant.small(warning.width);
    case "instant-no-room":
      return instant.noRoom;
    case "note-long":
      return instant.noteLong(warning.photo);
    case "logo-shrunk":
      return logo.shrunk(warning.width);
    case "logo-fitted":
      return logo.fitted(warning.width);
    case "logo-no-room":
      return logo.noRoom;
    case "logo-soft":
      // A file twice the drawn width, in whole hundreds, stays sharp.
      return logo.soft(warning.drawn, warning.file, Math.ceil((2 * warning.drawn) / 100) * 100);
    case "logo-grid":
      return logo.grid;
    case "logo-contrast":
      return logo.contrast(warning.ink, warning.ratio);
  }
}

const ERRORS: ReadonlySet<SlideWarning["kind"]> = new Set<SlideWarning["kind"]>(["empty", "overflow", "covers-missing", "too-long", "instant-no-room", "note-long", "logo-no-room"]);

/** How much a warning matters: an error stops a slide from being posted as it is. */
export function warningLevel(warning: SlideWarning): SlideIssue["level"] {
  return ERRORS.has(warning.kind) ? "error" : "info";
}

/**
 * Layout warnings of every slide that will be downloaded, in slide order. Hidden slides are not checked. With the
 * loaded photos, a logo that is hard to see on what lies under it is reported too.
 */
export function slideIssues(deck: Deck, measureFor: MeasureFor, t: Strings, photos?: PhotoSource): SlideIssue[] {
  const positions = slidePositions(deck);
  const issues: SlideIssue[] = [];
  for (const slide of deck.slides) {
    if (slide.hidden) continue;
    const layout = layoutSlide(slide, deck, measureFor, positions.get(slide.id));
    const contrast = photos ? logoContrastWarning(layout, photos) : null;
    for (const warning of contrast ? [...layout.warnings, contrast] : layout.warnings) {
      issues.push({ slideId: slide.id, level: warningLevel(warning), kind: warning.kind, text: warningText(warning, t.editor) });
    }
  }
  return issues;
}

/** The worst issue of each slide, for the mark on its thumbnail. */
export function issuesBySlide(issues: SlideIssue[]): Map<string, SlideIssue> {
  const bySlide = new Map<string, SlideIssue>();
  for (const issue of issues) {
    const known = bySlide.get(issue.slideId);
    if (!known || (known.level === "info" && issue.level === "error")) bySlide.set(issue.slideId, issue);
  }
  return bySlide;
}
