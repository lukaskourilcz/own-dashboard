"use client";

import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { textCarousels } from "@/lib/i18n/sections/text-carousels";
import { findInDeck, replaceInDeck, replaceInDeckCounted } from "@/lib/text-carousels/deck";
import type { Deck } from "@/lib/text-carousels/model";
import { useReturnFocus } from "@/lib/use-return-focus";

type Strings = (typeof textCarousels)["en"];

/** Finds a word across every slide and replaces it everywhere or only in the ticked slides. */
export function FindDialog({ open, onOpenChange, deck, selected, onReplace, onJump, t }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  deck: Deck;
  selected: ReadonlySet<string>;
  /** The edit to make and how many matches it replaces. */
  onReplace: (update: (deck: Deck) => Deck, count: number) => void;
  onJump: (slideId: string) => void;
  t: Strings;
}) {
  const f = t.find;
  const id = useId();
  // Focus goes back to what opened the dialog, unless a jump to a slide has taken it in the meantime.
  const returnFocus = useReturnFocus(open);
  const returnFocusIfLost = (event: Event) => {
    if (!document.activeElement || document.activeElement === document.body) returnFocus(event);
  };
  const [query, setQuery] = useState("");
  const [replacement, setReplacement] = useState("");
  const [matchCase, setMatchCase] = useState(false);
  const [onlySelected, setOnlySelected] = useState(false);
  const [done, setDone] = useState<{ replaced: number; skipped: number } | null>(null);
  const scope = onlySelected && selected.size ? [...selected] : undefined;
  const matches = findInDeck(deck, query, matchCase).filter((match) => !scope || selected.has(match.slideId));
  const total = matches.reduce((sum, match) => sum + match.count, 0);

  return (
    <Dialog open={open} onOpenChange={(next) => { onOpenChange(next); if (!next) setDone(null); }}>
      <DialogContent className="max-w-lg" data-testid="carousel-find-dialog" onCloseAutoFocus={returnFocusIfLost}>
        <DialogHeader>
          <DialogTitle>{f.title}</DialogTitle>
          <DialogDescription className="sr-only">{f.title}</DialogDescription>
        </DialogHeader>
        {/* Enter in a field only searches, which typing already did: replacing every match takes a press of its button. */}
        <form className="space-y-3" onSubmit={(event) => event.preventDefault()}>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor={`${id}-query`}>{f.query}</Label>
              <Input id={`${id}-query`} value={query} autoComplete="off" className="max-md:text-base" onChange={(event) => { setQuery(event.target.value); setDone(null); }} />
            </div>
            <div className="space-y-1">
              <Label htmlFor={`${id}-replacement`}>{f.replacement}</Label>
              <Input id={`${id}-replacement`} value={replacement} autoComplete="off" className="max-md:text-base" onChange={(event) => { setReplacement(event.target.value); setDone(null); }} />
            </div>
          </div>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            <div className="flex items-center gap-2">
              <Checkbox id={`${id}-case`} className="size-6" checked={matchCase} onCheckedChange={(value) => setMatchCase(value === true)} />
              <Label htmlFor={`${id}-case`}>{f.matchCase}</Label>
            </div>
            {selected.size > 0 && (
              <div className="flex items-center gap-2">
                <Checkbox id={`${id}-selected`} className="size-6" checked={onlySelected} onCheckedChange={(value) => setOnlySelected(value === true)} />
                <Label htmlFor={`${id}-selected`}>{f.onlySelected(selected.size)}</Label>
              </div>
            )}
          </div>
          {query && (
            <div className="space-y-1">
              <p role="status" className="text-sm text-foreground-muted">{done !== null ? `${f.replaced(done.replaced)}${done.skipped ? ` ${f.skipped(done.skipped)}` : ""}` : f.matches(total)}</p>
              {done === null && matches.length > 0 && (
                <ul className="max-h-40 space-y-0.5 overflow-y-auto text-sm">
                  {matches.map((match) => (
                    <li key={`${match.slideId}-${match.field}`}>
                      <button type="button" className="min-h-6 text-left text-foreground underline-offset-4 hover:underline focus-ring" onClick={() => onJump(match.slideId)}>
                        {f.where(deck.slides.findIndex((slide) => slide.id === match.slideId) + 1, f.fields[match.field], match.count)}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>{f.close}</Button>
            <Button
              type="button"
              disabled={!total}
              onClick={() => {
                // A field the replacement would make too long is left as it was; its matches are counted apart.
                const { replaced, skipped } = replaceInDeckCounted(deck, query, replacement, matchCase, scope);
                if (replaced) onReplace((value) => replaceInDeck(value, query, replacement, matchCase, scope), replaced);
                setDone({ replaced, skipped });
              }}
            >
              {f.replaceAll}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
