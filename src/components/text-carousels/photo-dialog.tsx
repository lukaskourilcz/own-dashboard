"use client";

import { useRef, useState } from "react";
import { ImageUp, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useLang } from "@/lib/i18n";
import { textCarousels } from "@/lib/i18n/sections/text-carousels";
import { prepareUpload } from "@/lib/text-carousels/canvas";
import type { Photo } from "@/lib/text-carousels/model";
import type { PexelsResult } from "@/lib/text-carousels/pexels";
import type { CarouselStore } from "./use-carousel-store";

type SearchState = { query: string; page: number; photos: PexelsResult[]; hasMore: boolean };

/** Picks a photo for the whole carousel or one slide: an upload of the owner's own picture or a Pexels photo. */
export function PhotoDialog({ open, onOpenChange, onPick, store, carouselId }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPick: (photo: Photo) => void;
  store: CarouselStore;
  carouselId: string;
}) {
  const { lang } = useLang();
  const t = textCarousels[lang].photo;
  const file = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<SearchState | null>(null);

  const pick = (photo: Photo) => {
    onPick(photo);
    onOpenChange(false);
  };

  const upload = async (chosen: File | undefined) => {
    if (!chosen) return;
    setUploading(true);
    setError(null);
    try {
      pick(await store.upload(carouselId, await prepareUpload(chosen)));
    } catch {
      setError(t.uploadFailed);
    } finally {
      setUploading(false);
      if (file.current) file.current.value = "";
    }
  };

  const search = async (query: string, page: number) => {
    setBusy(true);
    setError(null);
    try {
      const found = await store.search(query, page);
      setResults((current) => ({ query, page, hasMore: found.hasMore, photos: page > 1 && current ? [...current.photos, ...found.photos] : found.photos }));
    } catch (failure) {
      const code = failure instanceof Error ? failure.message : "";
      setError(code === "search-preview" ? t.searchPreview : code === "search-unavailable" ? t.searchUnavailable : t.searchFailed);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl" data-testid="carousel-photo-dialog">
        <DialogHeader>
          <DialogTitle>{t.dialogTitle}</DialogTitle>
          <DialogDescription>{t.dialogHelp}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div>
            <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(event) => void upload(event.target.files?.[0])} />
            <Button variant="outline" onClick={() => file.current?.click()} disabled={uploading}>
              <ImageUp aria-hidden="true" />{uploading ? t.uploading : t.upload}
            </Button>
          </div>
          <form
            className="space-y-2"
            role="search"
            onSubmit={(event) => {
              event.preventDefault();
              if (text.trim()) void search(text.trim(), 1);
            }}
          >
            <Label htmlFor="carousel-photo-search">{t.search}</Label>
            <div className="flex gap-2">
              <Input id="carousel-photo-search" value={text} onChange={(event) => setText(event.target.value)} placeholder={t.searchPlaceholder} maxLength={80} autoComplete="off" />
              <Button type="submit" variant="outline" disabled={busy || !text.trim()}>
                <Search aria-hidden="true" />{busy ? t.searching : t.searchSubmit}
              </Button>
            </div>
          </form>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          {results && (
            <div className="space-y-3">
              {results.photos.length === 0 ? (
                <p role="status" className="text-sm text-foreground-muted">{t.noResults}</p>
              ) : (
                <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4" aria-label={t.search}>
                  {results.photos.map((photo) => (
                    <li key={photo.id}>
                      <button
                        type="button"
                        className="group block w-full overflow-hidden rounded-md border border-border text-left focus-ring"
                        aria-label={t.pick(photo.photographer || "Pexels")}
                        onClick={() => pick({ kind: "pexels", id: photo.id, src: photo.src, page: photo.page, photographer: photo.photographer, alt: photo.alt, focus: { x: 0.5, y: 0.5 } })}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element -- Pexels serves its own sizes; next/image would proxy them */}
                        <img src={photo.thumb} alt={photo.alt} loading="lazy" referrerPolicy="no-referrer" className="aspect-[4/5] w-full object-cover transition-opacity group-hover:opacity-90" style={{ backgroundColor: photo.color }} />
                        <span className="block truncate px-2 py-1 text-[11px] text-foreground-muted">{photo.photographer}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2">
                {results.hasMore ? <Button variant="outline" size="sm" disabled={busy} onClick={() => void search(results.query, results.page + 1)}>{t.more}</Button> : <span />}
                <a href="https://www.pexels.com" target="_blank" rel="noreferrer noopener" className="text-xs text-foreground-muted underline-offset-4 hover:underline">{t.provided}</a>
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
