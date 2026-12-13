"use client";

import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { textCarousels } from "@/lib/i18n/sections/text-carousels";
import { plainText } from "@/lib/text-carousels/inline";
import type { Deck } from "@/lib/text-carousels/model";
import type { SlideCount } from "@/lib/text-carousels/paginate";
import { cn } from "@/lib/utils";

type Strings = (typeof textCarousels)["en"]["create"];

/**
 * What the new-carousel dialog knows about the split of the story being pasted: nothing to split yet, waiting for
 * the slide font, splitting, a failure, or the slides with the size they were set at.
 */
export type SplitState =
  | { kind: "empty" | "fonts" | "fontsFailed" | "working" | "failed" }
  | {
      kind: "ready";
      /** Plain text of each text slide, in order. */
      bodies: string[];
      /** The size the story was set at, below `asked` when it had to shrink to fit the slide limit. */
      size: number;
      asked: number;
      truncated: boolean;
      /** The end of the story that did not fit, when it was cut. */
      rest: string;
      /** The story changed since this split and the next one is on its way. */
      stale: boolean;
      /** How a number of slides the owner chose came out; left out when the split was automatic. */
      count?: SlideCount;
    };

/** The text slides of a split as the preview lists them: marks like **bold** removed, paragraphs run together. */
export function previewBodies(deck: Deck): string[] {
  return deck.slides.flatMap((slide) => (slide.kind === "text" ? [plainText(slide.body).replace(/\s+/g, " ").trim()] : []));
}

function statusText(state: SplitState, t: Strings): string {
  switch (state.kind) {
    case "empty":
      return t.previewEmpty;
    case "fonts":
      return t.previewFonts;
    case "fontsFailed":
      return t.previewFontsFailed;
    case "working":
      return t.working;
    case "failed":
      return t.previewFailed;
    case "ready":
      return t.previewStatus(state.bodies.length, state.size);
  }
}

/**
 * How the pasted story splits, shown while it is still in the dialog: the slide count and text size, a warning
 * when the text had to shrink, was cut or could not have the chosen number of slides, and the text of every
 * slide. From the `lg` breakpoint it fills the column beside the form and its list scrolls; below it the list
 * opens with a button.
 */
export function SplitPreview({ state, t, className }: { state: SplitState; t: Strings; className?: string }) {
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  const [copied, setCopied] = useState<{ rest: string; ok: boolean } | null>(null);
  const ready = state.kind === "ready" ? state : null;
  const copyRest = (rest: string) => {
    navigator.clipboard.writeText(rest).then(() => setCopied({ rest, ok: true }), () => setCopied({ rest, ok: false }));
  };
  const problem = state.kind === "fontsFailed" || state.kind === "failed";
  return (
    <div className={cn("lg:relative", className)}>
      {/* Beside the form the panel takes the form's height and never adds its own, so a long list scrolls inside it. */}
      <div className="flex flex-col gap-2 rounded-md border border-border bg-surface p-3 lg:absolute lg:inset-0" aria-busy={state.kind === "working" || ready?.stale === true}>
        <h3 id={`${id}-heading`} className="text-xs font-medium text-foreground-muted">{t.preview}</h3>
        <p
          role="status"
          aria-live="polite"
          data-testid="new-carousel-split-status"
          className={cn("text-sm tabular-nums", ready ? "font-medium text-foreground" : problem ? "text-destructive" : "text-foreground-muted")}
        >
          {statusText(state, t)}
        </p>
        {ready && !ready.truncated && ready.size < ready.asked && <p className="text-xs text-warning">{t.shrunk(ready.size, ready.asked)}</p>}
        {ready && !ready.truncated && ready.count?.outcome === "more" && <p className="text-xs text-warning">{t.countMore(ready.count.asked, ready.bodies.length)}</p>}
        {ready && !ready.truncated && ready.count?.outcome === "fewer" && <p className="text-xs text-warning">{t.countFewer(ready.count.asked, ready.bodies.length)}</p>}
        {ready?.truncated && (
          <div className="space-y-1.5">
            <p role="alert" className="text-sm text-destructive">{t.previewTruncated(ready.rest.length)}</p>
            {ready.rest && (
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => copyRest(ready.rest)}>{t.copyRest}</Button>
                {/* The line belongs to the text that was copied; a changed story takes it away. */}
                {copied?.rest === ready.rest && <span role="status" className={cn("text-xs", copied.ok ? "text-success" : "text-destructive")}>{copied.ok ? t.restCopied : t.restCopyFailed}</span>}
              </div>
            )}
          </div>
        )}
        {ready && ready.bodies.length > 0 && (
          <>
            <Button type="button" variant="outline" size="sm" className="self-start lg:hidden" aria-expanded={expanded} aria-controls={`${id}-list`} onClick={() => setExpanded((value) => !value)}>
              {expanded ? t.hideSlides : t.showSlides}
            </Button>
            <div
              id={`${id}-list`}
              role="region"
              aria-labelledby={`${id}-heading`}
              tabIndex={0}
              className={cn("max-h-72 min-h-0 overflow-y-auto overscroll-contain rounded-sm transition-opacity duration-150 focus-ring motion-reduce:transition-none lg:block lg:max-h-none lg:flex-1", !expanded && "hidden", ready.stale && "opacity-60")}
            >
              <ol className="space-y-2 pr-1">
                {ready.bodies.map((body, index) => (
                  <li key={index} className="flex gap-2 text-xs">
                    <span className="w-5 shrink-0 text-right tabular-nums text-foreground-muted">{index + 1}</span>
                    <p className="line-clamp-3 min-w-0 flex-1 text-foreground">{body}</p>
                  </li>
                ))}
              </ol>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
