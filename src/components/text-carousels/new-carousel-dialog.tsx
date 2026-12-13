"use client";

import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SimpleSelect } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useLang } from "@/lib/i18n";
import { textCarousels } from "@/lib/i18n/sections/text-carousels";
import { createDeck } from "@/lib/text-carousels/deck";
import { FORMATS, MAX_SOURCE_CHARS, type Carousel, type Format, type Photo } from "@/lib/text-carousels/model";
import { DEFAULT_PHOTO_QUERY, PEXELS_QUERY_MAX, pexelsPhoto } from "@/lib/text-carousels/pexels";
import type { CarouselStore } from "./use-carousel-store";
import { Choice } from "./style-controls";
import type { StudioRenderer } from "./use-studio-renderer";

/** Pasting a story: the cover's title and subtitle, the text, and an optional name for the list. */
export function NewCarouselDialog({ open, onOpenChange, store, renderer, onCreated }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  store: CarouselStore;
  renderer: StudioRenderer;
  onCreated: (carousel: Carousel, notices: string[]) => void;
}) {
  const { lang } = useLang();
  const strings = textCarousels[lang];
  const t = strings.create;
  const id = useId();
  const [name, setName] = useState("");
  const [title, setTitle] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [text, setText] = useState("");
  const [photoQuery, setPhotoQuery] = useState("");
  const [format, setFormat] = useState<Format>("4:5");
  const [styleFrom, setStyleFrom] = useState("");
  const source = store.carousels.find((carousel) => carousel.id === styleFrom) ?? null;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!text.trim()) {
      setError(t.needText);
      return;
    }
    const measureFor = renderer.measureFor;
    if (!measureFor) return;
    setBusy(true);
    setError(null);
    try {
      // Every slide starts with a photo: the first Pexels result for the owner's words or a dark texture.
      let photo: Photo | null = null;
      if (!store.preview) {
        try {
          const first = (await store.search(photoQuery.trim() || DEFAULT_PHOTO_QUERY, 1)).photos[0];
          if (first) photo = pexelsPhoto(first);
        } catch {
          photo = null;
        }
      }
      // A look taken from another carousel needs its faces loaded before the story is split at that look.
      const look = source ? { format: source.deck.format, accent: source.deck.accent, size: source.deck.bodySize, style: source.deck.style } : { format };
      if (source) await renderer.ensureFonts(source.deck);
      const { deck, truncated } = createDeck({ text, title, subtitle, photo, ...look }, measureFor);
      const carousel = await store.create((name.trim() || title.trim() || strings.untitled).slice(0, 200), deck);
      setName("");
      setTitle("");
      setSubtitle("");
      setText("");
      setPhotoQuery("");
      setStyleFrom("");
      onOpenChange(false);
      onCreated(carousel, [...(truncated ? [t.truncated] : []), ...(!photo && !store.preview ? [t.noPhoto] : [])]);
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
            <div className="flex flex-wrap justify-between gap-x-3 text-xs text-foreground-muted">
              <p>{t.breakHelp}</p>
              <p id={`${id}-count`} className="tabular-nums">{t.characters(text.length, MAX_SOURCE_CHARS)}</p>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {store.carousels.length > 0 && (
              <div className="space-y-1">
                <Label htmlFor={`${id}-style`}>{t.styleFrom}</Label>
                <SimpleSelect
                  id={`${id}-style`}
                  value={styleFrom}
                  onValueChange={setStyleFrom}
                  aria-describedby={`${id}-style-help`}
                  options={[{ value: "", label: t.styleFromNone }, ...store.carousels.map((carousel) => ({ value: carousel.id, label: carousel.title || strings.untitled }))]}
                />
                <p id={`${id}-style-help`} className="text-xs text-foreground-muted">{t.styleFromHelp}</p>
              </div>
            )}
            {!source && (
              <div className="space-y-1">
                <Choice legend={t.format} options={FORMATS} value={format} labels={strings.formats} onChange={setFormat} />
                <p className="text-xs text-foreground-muted">{t.formatHelp}</p>
              </div>
            )}
          </div>
          <div className="space-y-1">
            <Label htmlFor={`${id}-photo`}>{t.photo}</Label>
            <Input id={`${id}-photo`} value={photoQuery} maxLength={PEXELS_QUERY_MAX} placeholder={t.photoPlaceholder} aria-describedby={`${id}-photo-help`} autoComplete="off" onChange={(event) => setPhotoQuery(event.target.value)} />
            <p id={`${id}-photo-help`} className="text-xs text-foreground-muted">{store.preview ? t.photoPreview : t.photoHelp}</p>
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
