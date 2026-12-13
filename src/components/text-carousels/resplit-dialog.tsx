"use client";

import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { textCarousels } from "@/lib/i18n/sections/text-carousels";
import { askedSizeOf, resplitDeck } from "@/lib/text-carousels/deck";
import type { MeasureFor } from "@/lib/text-carousels/layout";
import { MAX_SLIDES, type Deck } from "@/lib/text-carousels/model";
import { useReturnFocus } from "@/lib/use-return-focus";
import { SlideCountField } from "./slide-count-field";

type Strings = (typeof textCarousels)["en"];

/**
 * Asks before the text of a carousel is split again, and into how many text slides. `initial` is the number the
 * dialog opens on: null for automatic. Focus goes back to the button that opened it.
 */
export function ResplitDialog({ open, onOpenChange, deck, measureFor, initial, onConfirm, t }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  deck: Deck;
  /** Null while the slide fonts are not loaded: the number of the automatic split is not shown then. */
  measureFor: MeasureFor | null;
  initial: number | null;
  /** The owner confirmed: the number of text slides, or null for automatic. */
  onConfirm: (slides: number | null) => void;
  t: Strings;
}) {
  const e = t.editor;
  const returnFocus = useReturnFocus(open);
  const [slides, setSlides] = useState(initial);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setSlides(initial);
  }
  // Covers and the closing slide stay through a split and take places of the 20.
  const covers = deck.slides.filter((slide) => slide.kind !== "text").length;
  // An earlier split made the text smaller: this one asks for the larger size again, and the question says so.
  const asked = askedSizeOf(deck);
  // The number the automatic split gives, for the field while the choice is automatic.
  const automatic = slides === null;
  const auto = useMemo(() => {
    if (!open || !automatic || !measureFor) return null;
    try {
      return resplitDeck(deck, measureFor).deck.slides.length - covers;
    } catch {
      return null;
    }
  }, [open, automatic, measureFor, deck, covers]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md" data-testid="carousel-resplit-dialog" onCloseAutoFocus={returnFocus}>
        <DialogHeader>
          <DialogTitle>{e.resplitTitle}</DialogTitle>
          <DialogDescription>{e.resplitBody}{asked > deck.bodySize ? ` ${e.resplitAsked(deck.bodySize, asked)}` : ""}</DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            onConfirm(slides);
          }}
        >
          <SlideCountField value={slides} onChange={setSlides} auto={auto} max={MAX_SLIDES - covers} t={t.count} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>{t.cancel}</Button>
            <Button type="submit">{e.resplitConfirm}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
