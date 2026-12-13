"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { canvasMeasureFor, deckFaces, loadFaces, loadPhoto, loadStudioFonts, photoKey, type PhotoImage, type PhotoTier } from "@/lib/text-carousels/canvas";
import type { MeasureFor } from "@/lib/text-carousels/layout";
import type { Deck, Photo } from "@/lib/text-carousels/model";

export type StudioRenderer = {
  status: "loading" | "ready" | "failed";
  measureFor: MeasureFor | null;
  /** Photos at full size, by key. The preview and the download draw these. */
  photos: ReadonlyMap<string, PhotoImage>;
  /**
   * Small copies of photos, by key, for thumbnails. A canvas may draw one while the full size is not loaded; a
   * download never does.
   */
  thumbs?: ReadonlyMap<string, PhotoImage>;
  /** Photos whose last load failed, at either size. */
  failedPhotos: ReadonlySet<string>;
  /** Changes whenever a photo or a font finishes loading, so canvases redraw. */
  version: number;
  /**
   * Starts loading the photos not loaded yet; resolves when each has loaded or failed. A photo that failed in the
   * last half minute is left alone. Photos are loaded at full size unless `tier` is "thumb", which asks for small
   * copies and loads nothing for a photo that is already there at full size.
   */
  ensure: (photos: ReadonlyArray<Photo | null | undefined>, tier?: PhotoTier) => Promise<void>;
  /** Forgets that the given photos failed and loads them again at once; for a "Try again" the owner presses. */
  retry?: (photos: ReadonlyArray<Photo | null | undefined>, tier?: PhotoTier) => Promise<void>;
  /** Whether every face the carousel draws with has loaded, so its text can be measured. */
  fontsReady: (deck: Deck) => boolean;
  /** Loads the faces the carousel draws with; rejects when one cannot be loaded. */
  ensureFonts: (deck: Deck) => Promise<void>;
};

/** How long a photo that failed to load is left alone, unless a retry is asked for. */
export const PHOTO_RETRY_MS = 30_000;

type Photos = ReadonlyArray<Photo | null | undefined>;
type Download = (path: string) => Promise<Blob>;

/**
 * Decoded photos by key, at full size and as small copies; each is loaded once. A photo that failed is not asked
 * for again for half a minute, so an offline or deleted photo is not requested on every edit of the carousel;
 * `retry` asks at once.
 */
export class PhotoCache {
  /** Photos at full size. Only these are drawn into a download; a small copy never lands here. */
  readonly images = new Map<string, PhotoImage>();
  /** Small copies for thumbnails. */
  readonly thumbs = new Map<string, PhotoImage>();
  readonly failed = new Set<string>();
  private readonly failedAt = new Map<string, number>();
  private readonly pending: Record<PhotoTier, Map<string, Promise<void>>> = { full: new Map(), thumb: new Map() };

  constructor(private readonly load: (photo: Photo, download: Download, tier: PhotoTier) => Promise<PhotoImage> = loadPhoto, private readonly now: () => number = Date.now) {}

  /**
   * `changed` runs when a photo arrives or fails for the first time. A failure that only repeats changes nothing
   * on screen, so it redraws nothing.
   */
  ensure(list: Photos, download: Download, changed: () => void, tier: PhotoTier = "full"): Promise<void> {
    const waits: Promise<void>[] = [];
    const loaded = tier === "full" ? this.images : this.thumbs;
    for (const photo of list) {
      if (!photo) continue;
      const key = photoKey(photo);
      // The full size serves a thumbnail too, so no small copy is loaded beside it or while it is on its way.
      if (this.images.has(key) || loaded.has(key)) continue;
      let wait = this.pending.full.get(key) ?? this.pending[tier].get(key);
      if (!wait) {
        const failedAt = this.failedAt.get(key);
        if (failedAt !== undefined && this.now() - failedAt < PHOTO_RETRY_MS) continue;
        wait = this.load(photo, download, tier).then(
          (image) => {
            this.pending[tier].delete(key);
            loaded.set(key, image);
            this.failed.delete(key);
            this.failedAt.delete(key);
            changed();
          },
          () => {
            this.pending[tier].delete(key);
            // A small copy that fails after the full photo arrived is no loss.
            if (this.images.has(key)) return;
            const known = this.failed.has(key);
            this.failed.add(key);
            this.failedAt.set(key, this.now());
            if (!known) changed();
          },
        );
        this.pending[tier].set(key, wait);
      }
      waits.push(wait);
    }
    return Promise.all(waits).then(() => undefined);
  }

  /** Forgets that the given photos failed and loads them again. */
  retry(list: Photos, download: Download, changed: () => void, tier: PhotoTier = "full"): Promise<void> {
    for (const photo of list) {
      if (!photo) continue;
      const key = photoKey(photo);
      this.failed.delete(key);
      this.failedAt.delete(key);
    }
    return this.ensure(list, download, changed, tier);
  }
}

/** Faces that have finished loading, by file. Text is measured only once its faces are in, or the widths would be wrong. */
class FaceCache {
  readonly loaded = new Set<string>();

  ready(deck: Deck): boolean {
    return deckFaces(deck).every((face) => this.loaded.has(face.url));
  }

  ensure(deck: Deck, changed: () => void): Promise<void> {
    const missing = deckFaces(deck).filter((face) => !this.loaded.has(face.url));
    if (!missing.length) return Promise.resolve();
    return loadFaces(missing).then(() => {
      for (const face of missing) this.loaded.add(face.url);
      changed();
    });
  }
}

/** Fonts, the canvas measurer and a cache of decoded photos, shared by every canvas of the studio. */
export function useStudioRenderer(download: (path: string) => Promise<Blob>): StudioRenderer {
  const [status, setStatus] = useState<StudioRenderer["status"]>("loading");
  const [measureFor, setMeasureFor] = useState<MeasureFor | null>(null);
  const [version, setVersion] = useState(0);
  const [cache] = useState(() => new PhotoCache());
  const [faces] = useState(() => new FaceCache());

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

  const bump = useCallback(() => setVersion((value) => value + 1), []);
  const ensure = useCallback((list: Photos, tier?: PhotoTier) => cache.ensure(list, download, bump, tier), [cache, download, bump]);
  const retry = useCallback((list: Photos, tier?: PhotoTier) => cache.retry(list, download, bump, tier), [cache, download, bump]);
  // `version` changes after a face loads, so the checker is new then and layouts waiting for a face run again.
  // eslint-disable-next-line react-hooks/exhaustive-deps -- version is the signal that `faces.loaded` grew
  const fontsReady = useCallback((deck: Deck) => faces.ready(deck), [faces, version]);
  const ensureFonts = useCallback((deck: Deck) => faces.ensure(deck, bump), [faces, bump]);

  return useMemo(
    () => ({ status, measureFor, photos: cache.images, thumbs: cache.thumbs, failedPhotos: cache.failed, version, ensure, retry, fontsReady, ensureFonts }),
    [status, measureFor, cache, version, ensure, retry, fontsReady, ensureFonts],
  );
}
