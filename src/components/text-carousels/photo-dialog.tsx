"use client";

import { useRef, useState } from "react";
import { Check, ImageUp, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useLang } from "@/lib/i18n";
import { textCarousels } from "@/lib/i18n/sections/text-carousels";
import { eachLimited, prepareUpload } from "@/lib/text-carousels/canvas";
import type { Photo } from "@/lib/text-carousels/model";
import { pexelsPhoto, type PexelsResult } from "@/lib/text-carousels/pexels";
import { cn } from "@/lib/utils";
import type { CarouselStore } from "./use-carousel-store";
import { useReturnFocus } from "@/lib/use-return-focus";

type SearchState = { query: string; page: number; photos: PexelsResult[]; hasMore: boolean };
/** Files shrunk and sent side by side. Each is decoded at full size first, so only a few go at a time. */
const UPLOADS_AT_ONCE = 3;

/**
 * Adds photos to a carousel: uploads of the owner's own pictures (several at once) and Pexels photos. The dialog
 * stays open, so several photos can be added in one go.
 */
export function PhotoDialog({ open, onOpenChange, onAdd, store, carouselId, added }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAdd: (photos: Photo[]) => void;
  store: CarouselStore;
  carouselId: string;
  /** Pexels sources already in the carousel, marked as added. */
  added: ReadonlySet<string>;
}) {
  const { lang } = useLang();
  const t = textCarousels[lang].photo;
  const returnFocus = useReturnFocus(open);
  const file = useRef<HTMLInputElement>(null);
  /** How many of the picked files are through, while an upload runs. */
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const uploading = progress !== null;
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<SearchState | null>(null);
  const [uploaded, setUploaded] = useState(0);

  /**
   * Uploads the picked files a few at a time. The photos join the carousel together at the end, in the order
   * they were picked; a file that fails is counted and the others still go through.
   */
  const upload = async (chosen: FileList | null) => {
    const files = [...(chosen ?? [])];
    if (!files.length) return;
    setError(null);
    setProgress({ done: 0, total: files.length });
    try {
      const sent = await eachLimited(
        files,
        UPLOADS_AT_ONCE,
        async (item) => store.upload(carouselId, await prepareUpload(item)),
        () => setProgress((current) => current && { ...current, done: current.done + 1 }),
      );
      const photos = sent.filter((photo): photo is Photo => photo !== null);
      const failed = files.length - photos.length;
      if (failed) setError(files.length === 1 ? t.uploadFailed : t.uploadSomeFailed(failed));
      if (photos.length) onAdd(photos);
      setUploaded((count) => count + photos.length);
    } finally {
      // Whatever happened, the dialog can be closed again.
      setProgress(null);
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
    // The dialog stays open while files upload: closed, it could leave a file in storage that no carousel uses.
    <Dialog open={open} onOpenChange={(next) => { if (!uploading) onOpenChange(next); }}>
      <DialogContent className="max-w-3xl" data-testid="carousel-photo-dialog" onCloseAutoFocus={returnFocus}>
        <DialogHeader>
          <DialogTitle>{t.dialogTitle}</DialogTitle>
          <DialogDescription>{t.dialogHelp}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div>
            <input ref={file} type="file" multiple accept="image/jpeg,image/png,image/webp" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(event) => void upload(event.target.files)} />
            <Button variant="outline" onClick={() => file.current?.click()} disabled={uploading}>
              <ImageUp aria-hidden="true" />{progress ? (progress.total > 1 ? t.uploadingCount(progress.done, progress.total) : t.uploading) : t.upload}
            </Button>
            {uploaded > 0 && <p role="status" className="mt-1 text-xs text-foreground-muted">{t.uploadedCount(uploaded)}</p>}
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
              <Input id="carousel-photo-search" value={text} onChange={(event) => setText(event.target.value)} placeholder={t.searchPlaceholder} maxLength={80} autoComplete="off" className="max-md:text-base" />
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
                  {results.photos.map((photo) => {
                    const chosen = pexelsPhoto(photo);
                    const isAdded = chosen.kind === "pexels" && added.has(chosen.src);
                    return (
                      <li key={photo.id}>
                        <button
                          type="button"
                          className={cn("group relative block w-full overflow-hidden rounded-md border-2 text-left focus-ring", isAdded ? "border-primary" : "border-border")}
                          aria-label={photo.alt ? `${t.pick(photo.photographer || "Pexels")}: ${photo.alt}` : t.pick(photo.photographer || "Pexels")}
                          aria-pressed={isAdded}
                          disabled={isAdded}
                          onClick={() => onAdd([chosen])}
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element -- Pexels serves its own sizes; next/image would proxy them */}
                          <img src={photo.thumb} alt={photo.alt} loading="lazy" referrerPolicy="no-referrer" className="aspect-[4/5] w-full object-cover transition-opacity group-hover:opacity-90" style={{ backgroundColor: photo.color }} />
                          {isAdded && <span className="absolute right-1 top-1 flex items-center gap-1 rounded bg-primary px-1.5 py-0.5 text-[11px] font-medium text-primary-foreground"><Check aria-hidden="true" className="size-3" />{t.added}</span>}
                          <span className="block truncate px-2 py-1 text-[11px] text-foreground-muted">{photo.photographer}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2">
                {results.hasMore ? <Button variant="outline" size="sm" disabled={busy} onClick={() => void search(results.query, results.page + 1)}>{t.more}</Button> : <span />}
                <a href="https://www.pexels.com" target="_blank" rel="noreferrer noopener" className="text-xs text-foreground-muted underline-offset-4 hover:underline">{t.provided}</a>
              </div>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button disabled={uploading} onClick={() => onOpenChange(false)}>{t.done}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
