"use client";

import { useEffect } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { textCarousels } from "@/lib/i18n/sections/text-carousels";
import { slideHeight, SLIDE_WIDTH, type Deck } from "@/lib/text-carousels/model";
import { CarouselCanvas, useSlideLayout } from "./carousel-canvas";
import { slideLabel, slidePositions } from "./slide-strip";
import type { StudioRenderer } from "./use-studio-renderer";
import { useReturnFocus } from "@/lib/use-return-focus";

type Strings = (typeof textCarousels)["en"];

/**
 * One slide as large as the window allows, to judge line ends and last lines before downloading. Left and right
 * arrows step through the carousel; the grid follows the editor's switch.
 */
export function ProofDialog({ open, onOpenChange, deck, slideId, onStep, renderer, guides, t }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  deck: Deck;
  slideId: string;
  onStep: (step: -1 | 1) => void;
  renderer: StudioRenderer;
  guides: boolean;
  t: Strings;
}) {
  const index = Math.max(0, deck.slides.findIndex((slide) => slide.id === slideId));
  const slide = deck.slides[index];
  const positions = slidePositions(deck);
  const layout = useSlideLayout(slide, deck, renderer, positions.get(slide.id));
  const height = slideHeight(deck);
  const returnFocus = useReturnFocus(open);
  // Heard on the window: at the first and the last slide the focused arrow button goes disabled and focus falls to
  // the page, where a handler on the dialog would no longer hear the keys.
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.altKey || event.metaKey || event.ctrlKey) return;
      if (event.key === "ArrowLeft") onStep(-1);
      else if (event.key === "ArrowRight") onStep(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onStep]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="w-auto max-w-[96vw] p-3"
        data-testid="carousel-proof-dialog"
        onCloseAutoFocus={returnFocus}
      >
        <DialogHeader className="mb-2">
          <DialogTitle className="text-sm">{t.proof.title(index + 1, deck.slides.length)}</DialogTitle>
          <DialogDescription className="text-xs">{t.proof.help}</DialogDescription>
        </DialogHeader>
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="icon-sm" aria-label={t.editor.previous} disabled={index === 0} onClick={() => onStep(-1)}><ChevronLeft aria-hidden="true" /></Button>
          {/* As wide as the window allows without the slide growing taller than it. */}
          <div style={{ width: `min(calc(96vw - 8rem), ${SLIDE_WIDTH}px, calc((90dvh - 7rem) * ${SLIDE_WIDTH} / ${height}))` }}>
            <CarouselCanvas layout={layout} renderer={renderer} label={slideLabel(slide, deck, t, positions)} format={deck.format} guides={guides} slotLabels={{ book: t.closing.slotBook, audiobook: t.closing.slotAudiobook }} />
          </div>
          <Button variant="ghost" size="icon-sm" aria-label={t.editor.next} disabled={index === deck.slides.length - 1} onClick={() => onStep(1)}><ChevronRight aria-hidden="true" /></Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
