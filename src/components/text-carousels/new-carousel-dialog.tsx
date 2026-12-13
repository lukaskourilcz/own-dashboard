"use client";

import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useLang } from "@/lib/i18n";
import { textCarousels } from "@/lib/i18n/sections/text-carousels";
import { createDeck } from "@/lib/text-carousels/deck";
import { MAX_SOURCE_CHARS, type Carousel } from "@/lib/text-carousels/model";
import type { CarouselStore } from "./use-carousel-store";
import type { StudioRenderer } from "./use-studio-renderer";

/** Pasting a story: the cover's title and subtitle, the text, and an optional name for the list. */
export function NewCarouselDialog({ open, onOpenChange, store, renderer, onCreated }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  store: CarouselStore;
  renderer: StudioRenderer;
  onCreated: (carousel: Carousel, truncated: boolean) => void;
}) {
  const { lang } = useLang();
  const strings = textCarousels[lang];
  const t = strings.create;
  const id = useId();
  const [name, setName] = useState("");
  const [title, setTitle] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!text.trim()) {
      setError(t.needText);
      return;
    }
    if (!renderer.measureFor) return;
    setBusy(true);
    setError(null);
    try {
      const { deck, truncated } = createDeck({ text, title, subtitle }, renderer.measureFor);
      const carousel = await store.create((name.trim() || title.trim() || strings.untitled).slice(0, 200), deck);
      setName("");
      setTitle("");
      setSubtitle("");
      setText("");
      onOpenChange(false);
      onCreated(carousel, truncated);
    } catch {
      setError(t.failed);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl" data-testid="new-carousel-dialog">
        <DialogHeader>
          <DialogTitle>{t.heading}</DialogTitle>
          <DialogDescription>{t.help}</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor={`${id}-title`}>{t.titleLabel}</Label>
              <Input id={`${id}-title`} value={title} maxLength={80} placeholder={t.titlePlaceholder} onChange={(event) => setTitle(event.target.value)} />
            </div>
            <div className="space-y-1">
              <Label htmlFor={`${id}-subtitle`}>{t.subtitleLabel}</Label>
              <Input id={`${id}-subtitle`} value={subtitle} maxLength={80} placeholder={t.subtitlePlaceholder} onChange={(event) => setSubtitle(event.target.value)} />
            </div>
          </div>
          <div className="space-y-1">
            <Label htmlFor={`${id}-text`}>{t.text}</Label>
            <Textarea id={`${id}-text`} value={text} maxLength={MAX_SOURCE_CHARS} rows={12} placeholder={t.textPlaceholder} aria-describedby={`${id}-count`} className="min-h-[16rem] resize-y" onChange={(event) => setText(event.target.value)} />
            <p id={`${id}-count`} className="text-right text-xs tabular-nums text-foreground-muted">{t.characters(text.length, MAX_SOURCE_CHARS)}</p>
          </div>
          <div className="space-y-1">
            <Label htmlFor={`${id}-name`}>{t.name}</Label>
            <Input id={`${id}-name`} value={name} maxLength={200} placeholder={t.namePlaceholder} onChange={(event) => setName(event.target.value)} />
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>{strings.cancel}</Button>
            <Button type="submit" disabled={busy || !renderer.measureFor}>{busy ? t.working : t.submit}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
