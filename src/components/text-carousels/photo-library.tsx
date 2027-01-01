"use client";

import { useEffect, useRef, useState } from "react";
import { ImagePlus, RefreshCw, Shuffle, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { photoKey, type PhotoImage } from "@/lib/text-carousels/canvas";
import { addToLibrary, adjustPhoto, applyPhoto, clearPhoto, distributePhotos, inheritPhoto, removeFromLibrary, type PhotoChange } from "@/lib/text-carousels/deck";
import { MAX_LIBRARY, samePhoto, slidePhoto, type Deck, type Photo, type Slide } from "@/lib/text-carousels/model";
import type { textCarousels } from "@/lib/i18n/sections/text-carousels";
import { cn } from "@/lib/utils";
import { PhotoDialog } from "./photo-dialog";
import { Choice, RangeField, SwitchField } from "./style-controls";
import type { CarouselStore } from "./use-carousel-store";
import type { StudioRenderer } from "./use-studio-renderer";

type Strings = (typeof textCarousels)["en"];
export const HEADING = "text-[11px] font-semibold uppercase tracking-wider text-foreground-muted";

/** A small preview of a photo, cut to fill its box. */
export function PhotoThumb({ image, className }: { image: PhotoImage | undefined; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context || !image) return;
    const width = image instanceof HTMLImageElement ? image.naturalWidth : image.width;
    const height = image instanceof HTMLImageElement ? image.naturalHeight : image.height;
    if (!width || !height) return;
    canvas.width = 160;
    canvas.height = 200;
    const scale = Math.max(160 / width, 200 / height);
    context.drawImage(image, (160 - width * scale) / 2, (200 - height * scale) / 2, width * scale, height * scale);
  }, [image]);
  return <canvas ref={ref} aria-hidden="true" className={cn("block aspect-[4/5] w-full rounded bg-surface-inset", className)} />;
}

function usage(deck: Deck, photo: Photo): number {
  return deck.slides.filter((slide) => samePhoto(slidePhoto(deck, slide), photo)).length;
}

/**
 * The photos of a carousel: add them once, then put the chosen one on every slide, on the ticked slides or on
 * the slide being edited; deal them out over the slides; and adjust the photo of the slide being edited.
 */
export function PhotoLibrary({ deck, slide, selected, onChange, onUploaded, store, renderer, carouselId, onRefreshSlidePhoto, refreshingPhoto = false, t }: {
  deck: Deck;
  slide: Slide;
  selected: string[];
  onChange: (update: (deck: Deck) => Deck, key?: string) => void;
  onUploaded: (photos: Photo[]) => void;
  store: CarouselStore;
  renderer: StudioRenderer;
  carouselId: string;
  onRefreshSlidePhoto?: () => void;
  refreshingPhoto?: boolean;
  t: Strings;
}) {
  const l = t.library;
  const [adding, setAdding] = useState(false);
  const [scope, setScope] = useState<"slide" | "everywhere">("slide");
  const current = slidePhoto(deck, slide);
  const [chosenKey, setChosenKey] = useState<string | null>(null);
  const chosen = deck.library.find((photo) => photoKey(photo) === chosenKey) ?? deck.library.find((photo) => samePhoto(photo, current)) ?? deck.library[0] ?? null;
  const { ensure } = renderer;
  const [retrying, setRetrying] = useState(false);

  // The tiles are small, so small copies do: up to 40 photos at full size would take hundreds of megabytes.
  useEffect(() => {
    void ensure(deck.library, "thumb");
  }, [deck.library, ensure]);

  /** Loads a photo that failed again, now, without waiting until it is due for another try. */
  const retryPhoto = (photo: Photo) => {
    setRetrying(true);
    void (renderer.retry ?? ensure)([photo]).finally(() => setRetrying(false));
  };

  const add = (photos: Photo[]) => {
    onUploaded(photos);
    onChange((value) => addToLibrary(value, photos));
    if (photos[0]) setChosenKey(photoKey(photos[0]));
  };
  const added = new Set(deck.library.flatMap((photo) => (photo.kind === "pexels" ? [photo.src] : [])));
  const mode = slide.photo === undefined ? "inherit" : slide.photo === null ? "none" : "own";
  const adjust = (change: PhotoChange, key: string) => onChange((value) => adjustPhoto(value, slide.id, change, scope), `photo:${slide.id}:${scope}:${key}`);

  return (
    <div className="space-y-5">
      <section className="space-y-3" aria-labelledby="carousel-library-title">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 id="carousel-library-title" className={HEADING}>{l.title}</h3>
            <p className="text-xs text-foreground-muted">{l.help}</p>
          </div>
          <Button variant="outline" size="sm" disabled={deck.library.length >= MAX_LIBRARY} onClick={() => setAdding(true)}><ImagePlus aria-hidden="true" />{l.add}</Button>
        </div>
        {deck.library.length >= MAX_LIBRARY && <p role="status" className="text-xs text-foreground-muted">{l.full(MAX_LIBRARY)}</p>}
        {deck.library.length === 0 ? (
          <p className="text-sm text-foreground-muted">{l.empty}</p>
        ) : (
          <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4 xl:grid-cols-5" aria-label={l.title}>
            {deck.library.map((photo, index) => {
              const key = photoKey(photo);
              const isChosen = chosen ? samePhoto(chosen, photo) : false;
              const count = usage(deck, photo);
              const label = photo.kind === "pexels" ? `${l.photo(index + 1)} (${photo.photographer || "Pexels"})` : l.photo(index + 1);
              return (
                <li key={key}>
                  <button
                    type="button"
                    aria-pressed={isChosen}
                    aria-label={l.choose(label)}
                    onClick={() => setChosenKey(key)}
                    className={cn("relative block w-full rounded-md border-2 p-0.5 text-left focus-ring", isChosen ? "border-primary" : "border-transparent hover:border-border-strong")}
                  >
                    <PhotoThumb image={renderer.thumbs?.get(key) ?? renderer.photos.get(key)} className={cn(photo.gray && "grayscale")} />
                    {samePhoto(deck.photo, photo) && <span className="absolute left-1 top-1 rounded bg-surface-elevated/90 px-1 text-[10px] font-medium text-foreground">{l.main}</span>}
                    <span className="mt-0.5 block truncate text-[11px] tabular-nums text-foreground-muted">{l.usage(count)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {chosen && (
          <div className="space-y-2 rounded-md border border-border bg-surface-inset/60 p-3">
            <p className="text-xs text-foreground-muted">
              {chosen.kind === "pexels" ? <a href={chosen.page} target="_blank" rel="noreferrer noopener" className="underline-offset-4 hover:underline">{t.photo.by(chosen.photographer || "Pexels")}</a> : l.uploaded}
            </p>
            <div className="flex flex-wrap gap-1.5">
              <Button size="sm" onClick={() => onChange((value) => applyPhoto(value, chosen, "all"))}>{l.toAll}</Button>
              <Button variant="outline" size="sm" disabled={!selected.length} onClick={() => onChange((value) => applyPhoto(value, chosen, selected))}>{l.toSelected(selected.length)}</Button>
              <Button variant="outline" size="sm" onClick={() => onChange((value) => applyPhoto(value, chosen, [slide.id]))}>{l.toSlide}</Button>
              <Button variant="ghost" size="sm" onClick={() => { onChange((value) => removeFromLibrary(value, chosen)); setChosenKey(null); }}><Trash2 aria-hidden="true" />{l.removeFromLibrary}</Button>
            </div>
            {!selected.length && <p className="text-xs text-foreground-muted">{l.selectedHint}</p>}
          </div>
        )}
        {deck.library.length > 1 && (
          <div className="space-y-1">
            <div className="flex flex-wrap gap-1.5">
              <Button variant="outline" size="sm" onClick={() => onChange((value) => distributePhotos(value))}><Shuffle aria-hidden="true" />{l.distribute}</Button>
              {selected.length > 1 && <Button variant="outline" size="sm" onClick={() => onChange((value) => distributePhotos(value, selected))}><Shuffle aria-hidden="true" />{l.distributeSelected}</Button>}
            </div>
            <p className="text-xs text-foreground-muted">{l.distributeHelp}</p>
          </div>
        )}
      </section>

      <section className="space-y-3" aria-labelledby="carousel-slide-photo-title">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id="carousel-slide-photo-title" className={HEADING}>{l.slidePhoto}</h3>
          {onRefreshSlidePhoto && slide.kind !== "closing" && (
            <Button type="button" variant="outline" size="sm" disabled={refreshingPhoto} onClick={onRefreshSlidePhoto}>
              <RefreshCw className={cn("size-3.5", refreshingPhoto && "animate-spin")} aria-hidden="true" />
              {refreshingPhoto ? l.refreshingPhoto : l.refreshSlidePhoto}
            </Button>
          )}
        </div>
        <Choice
          legend={t.editor.slidePhoto}
          options={(mode === "own" ? ["inherit", "own", "none"] : ["inherit", "none"]) as Array<"inherit" | "own" | "none">}
          value={mode}
          labels={{ inherit: l.inherit, own: l.own, none: l.none }}
          onChange={(next) => onChange((value) => (next === "inherit" ? inheritPhoto(value, [slide.id]) : next === "none" ? clearPhoto(value, [slide.id]) : value))}
        />
        {current && renderer.failedPhotos.has(photoKey(current)) && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <p role="alert" className="text-xs text-destructive">{t.photo.loadFailed}</p>
            <Button variant="outline" size="sm" disabled={retrying} onClick={() => retryPhoto(current)}>{t.photo.tryAgain}</Button>
          </div>
        )}
        {current && (
          <fieldset className="space-y-3">
            <legend className="text-xs font-medium text-foreground-muted">{l.adjust}</legend>
            <Choice legend={l.scope} options={["slide", "everywhere"] as const} value={scope} labels={l.scopes} onChange={setScope} />
            <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
              <RangeField label={t.photo.focusX} value={Math.round(current.focus.x * 100)} min={0} max={100} step={1} display={`${Math.round(current.focus.x * 100)} %`} onChange={(x) => adjust({ focus: { ...current.focus, x: x / 100 } }, "x")} />
              <RangeField label={t.photo.focusY} value={Math.round(current.focus.y * 100)} min={0} max={100} step={1} display={`${Math.round(current.focus.y * 100)} %`} onChange={(y) => adjust({ focus: { ...current.focus, y: y / 100 } }, "y")} />
              <RangeField label={l.zoom} value={current.zoom ?? 1} min={1} max={3} step={0.05} display={`${(current.zoom ?? 1).toFixed(2)}×`} onChange={(zoom) => adjust({ zoom }, "zoom")} />
              <RangeField label={l.darken} value={Math.round((current.darken ?? 0) * 100)} min={0} max={85} step={1} display={`${Math.round((current.darken ?? 0) * 100)} %`} onChange={(darken) => adjust({ darken: darken / 100 }, "darken")} />
              <RangeField label={l.blur} value={current.blur ?? 0} min={0} max={24} step={1} display={`${current.blur ?? 0} px`} onChange={(blur) => adjust({ blur }, "blur")} />
              <SwitchField label={l.gray} checked={current.gray ?? false} onChange={(gray) => adjust({ gray }, "gray")} />
            </div>
          </fieldset>
        )}
      </section>

      <PhotoDialog open={adding} onOpenChange={setAdding} onAdd={add} store={store} carouselId={carouselId} added={added} />
    </div>
  );
}
