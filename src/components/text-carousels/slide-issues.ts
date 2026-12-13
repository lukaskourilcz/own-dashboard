import type { textCarousels } from "@/lib/i18n/sections/text-carousels";
import { layoutSlide, type MeasureFor, type SlideWarning } from "@/lib/text-carousels/layout";
import type { Deck } from "@/lib/text-carousels/model";
import { slidePositions } from "./slide-strip";

type Strings = (typeof textCarousels)["en"];

/** `error` stops a slide from being posted as it is (no text, or text that runs off it); `info` is worth a look. */
export type SlideIssue = { slideId: string; level: "error" | "info"; kind: SlideWarning["kind"]; text: string };

export function warningText(warning: SlideWarning, t: Strings["editor"]): string {
  if (warning.kind === "empty") return t.warnings.empty;
  if (warning.kind === "shrunk") return t.warnings.shrunk(warning.size);
  if (warning.kind === "overflow") return t.warnings.overflow;
  return t.warnings.tooWide(warning.words.join(", "));
}

/** Layout warnings of every slide that will be downloaded, in slide order. Hidden slides are not checked. */
export function slideIssues(deck: Deck, measureFor: MeasureFor, t: Strings): SlideIssue[] {
  const positions = slidePositions(deck);
  const issues: SlideIssue[] = [];
  for (const slide of deck.slides) {
    if (slide.hidden) continue;
    for (const warning of layoutSlide(slide, deck, measureFor, positions.get(slide.id)).warnings) {
      issues.push({ slideId: slide.id, level: warning.kind === "empty" || warning.kind === "overflow" ? "error" : "info", kind: warning.kind, text: warningText(warning, t.editor) });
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
