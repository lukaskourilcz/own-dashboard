"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { canvasMeasureFor, loadPhoto, loadStudioFonts, photoKey, type PhotoImage } from "@/lib/text-carousels/canvas";
import type { MeasureFor } from "@/lib/text-carousels/layout";
import type { Photo } from "@/lib/text-carousels/model";

export type StudioRenderer = {
  status: "loading" | "ready" | "failed";
  measureFor: MeasureFor | null;
  photos: ReadonlyMap<string, PhotoImage>;
  failedPhotos: ReadonlySet<string>;
  /** Changes whenever a photo finishes loading, so canvases redraw. */
  version: number;
  /** Starts loading the photos not loaded yet; resolves when each has loaded or failed. */
  ensure: (photos: ReadonlyArray<Photo | null | undefined>) => Promise<void>;
};

/** Decoded photos by key; a photo is loaded once and a failed one is tried again the next time it is asked for. */
class PhotoCache {
  readonly images = new Map<string, PhotoImage>();
  readonly failed = new Set<string>();
  private readonly pending = new Map<string, Promise<void>>();

  ensure(list: ReadonlyArray<Photo | null | undefined>, download: (path: string) => Promise<Blob>, changed: () => void): Promise<void> {
    const waits: Promise<void>[] = [];
    for (const photo of list) {
      if (!photo) continue;
      const key = photoKey(photo);
      if (this.images.has(key)) continue;
      let wait = this.pending.get(key);
      if (!wait) {
        this.failed.delete(key);
        wait = loadPhoto(photo, download)
          .then((image) => { this.images.set(key, image); })
          .catch(() => { this.failed.add(key); })
          .finally(() => {
            this.pending.delete(key);
            changed();
          });
        this.pending.set(key, wait);
      }
      waits.push(wait);
    }
    return Promise.all(waits).then(() => undefined);
  }
}

/** Figtree, the canvas measurer and a cache of decoded photos, shared by every canvas of the studio. */
export function useStudioRenderer(download: (path: string) => Promise<Blob>): StudioRenderer {
  const [status, setStatus] = useState<StudioRenderer["status"]>("loading");
  const [measureFor, setMeasureFor] = useState<MeasureFor | null>(null);
  const [version, setVersion] = useState(0);
  const [cache] = useState(() => new PhotoCache());

  useEffect(() => {
    let live = true;
    loadStudioFonts()
      .then(() => {
        if (!live) return;
        setMeasureFor(() => canvasMeasureFor());
        setStatus("ready");
      })
      .catch(() => { if (live) setStatus("failed"); });
    return () => { live = false; };
  }, []);

  const ensure = useCallback(
    (list: ReadonlyArray<Photo | null | undefined>) => cache.ensure(list, download, () => setVersion((value) => value + 1)),
    [cache, download],
  );

  return useMemo(() => ({ status, measureFor, photos: cache.images, failedPhotos: cache.failed, version, ensure }), [status, measureFor, cache, version, ensure]);
}
