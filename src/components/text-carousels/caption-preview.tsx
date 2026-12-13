"use client";

import { useId } from "react";
import type { textCarousels } from "@/lib/i18n/sections/text-carousels";
import { captionFold } from "@/lib/text-carousels/looks";
import type { Deck } from "@/lib/text-carousels/model";
import { cn } from "@/lib/utils";
import { CarouselCanvas, useSlideLayout } from "./carousel-canvas";
import type { StudioRenderer } from "./use-studio-renderer";

type Strings = (typeof textCarousels)["en"];

/**
 * Roughly how the post shows in the Instagram feed, drawn here and sent nowhere: the handle, the first slide
 * that will be downloaded with one dot per such slide, the part of the caption the feed shows before "… more",
 * and under it the part readers see only after they tap. Where the caption folds is an estimate (`captionFold`).
 */
export function CaptionPreview({ deck, renderer, t }: { deck: Deck; renderer: StudioRenderer; t: Strings }) {
  const c = t.captionPreview;
  const id = useId();
  const visible = deck.slides.filter((slide) => !slide.hidden);
  const first = visible[0];
  const layout = useSlideLayout(first, deck, renderer, { index: 0, total: visible.length });
  const { head, rest } = captionFold(deck.caption);
  // The feed shows the account name without the at sign.
  const handle = deck.style.handle.trim().replace(/^@/, "");

  return (
    <section aria-labelledby={`${id}-title`} data-testid="carousel-caption-preview" className="rounded-md border border-border bg-surface-muted/40 p-3">
      <h3 id={`${id}-title`} className="text-xs font-medium text-foreground-muted">{c.title}</h3>
      <div className="mt-2 flex gap-3">
        {first && (
          <div className="w-24 shrink-0">
            <CarouselCanvas layout={layout} renderer={renderer} label="" width={96} format={deck.format} decorative />
            <div aria-hidden="true" className="mt-1.5 flex flex-wrap justify-center gap-1">
              {visible.map((slide, index) => <span key={slide.id} className={cn("size-1.5 rounded-full", index === 0 ? "bg-foreground" : "bg-foreground/25")} />)}
            </div>
          </div>
        )}
        <div className="min-w-0 flex-1 space-y-2">
          {(handle || head) && (
            <p className="whitespace-pre-wrap break-words text-[13px] text-foreground">
              {handle && <span className="font-semibold">{handle} </span>}
              {head}
              {rest && <span className="text-foreground-muted">{c.more}</span>}
            </p>
          )}
          {!head && <p className="text-xs text-foreground-muted">{c.empty}</p>}
          {rest && (
            <div>
              <p className="text-[11px] font-medium text-foreground-muted">{c.hidden}</p>
              <p className="whitespace-pre-wrap break-words text-xs text-foreground-muted">{rest}</p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
