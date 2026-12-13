"use client";

import { useId, useState } from "react";
import { ImagePlus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useLang } from "@/lib/i18n";
import { textCarousels } from "@/lib/i18n/sections/text-carousels";
import { photoKey } from "@/lib/text-carousels/canvas";
import type { Photo } from "@/lib/text-carousels/model";
import { PhotoDialog } from "./photo-dialog";
import type { CarouselStore } from "./use-carousel-store";
import type { StudioRenderer } from "./use-studio-renderer";

/** The chosen photo with its credit, buttons to change or remove it, and where the crop sits. */
export function PhotoControl({ photo, onChange, store, renderer, carouselId, removable = true }: {
  photo: Photo | null;
  onChange: (photo: Photo | null) => void;
  store: CarouselStore;
  renderer: StudioRenderer;
  carouselId: string;
  removable?: boolean;
}) {
  const { lang } = useLang();
  const t = textCarousels[lang].photo;
  const [open, setOpen] = useState(false);
  const id = useId();
  const failed = photo ? renderer.failedPhotos.has(photoKey(photo)) : false;
  const focus = (axis: "x" | "y", value: number) => { if (photo) onChange({ ...photo, focus: { ...photo.focus, [axis]: value / 100 } }); };

  return (
    <div className="space-y-2">
      <p className="text-xs text-foreground-muted">
        {!photo ? t.none : photo.kind === "pexels" ? <a href={photo.page} target="_blank" rel="noreferrer noopener" className="underline-offset-4 hover:underline">{t.by(photo.photographer || "Pexels")}</a> : t.upload}
      </p>
      {failed && <p role="alert" className="text-xs text-destructive">{t.loadFailed}</p>}
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={() => setOpen(true)}><ImagePlus aria-hidden="true" />{photo ? t.change : t.choose}</Button>
        {photo && removable && <Button variant="ghost" size="sm" onClick={() => onChange(null)}><X aria-hidden="true" />{t.remove}</Button>}
      </div>
      {photo && (
        <div className="grid gap-2 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor={`${id}-x`}>{t.focusX}</Label>
            <input id={`${id}-x`} type="range" min={0} max={100} step={1} value={Math.round(photo.focus.x * 100)} onChange={(event) => focus("x", Number(event.target.value))} className="w-full accent-primary" />
          </div>
          <div className="space-y-1">
            <Label htmlFor={`${id}-y`}>{t.focusY}</Label>
            <input id={`${id}-y`} type="range" min={0} max={100} step={1} value={Math.round(photo.focus.y * 100)} onChange={(event) => focus("y", Number(event.target.value))} className="w-full accent-primary" />
          </div>
        </div>
      )}
      <PhotoDialog open={open} onOpenChange={setOpen} onPick={onChange} store={store} carouselId={carouselId} />
    </div>
  );
}
