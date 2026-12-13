"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { drawSlide } from "@/lib/text-carousels/canvas";
import { layoutSlide, type SlideLayout, type SlidePosition } from "@/lib/text-carousels/layout";
import { SLIDE_WIDTH, slideHeight, type Deck, type Slide } from "@/lib/text-carousels/model";
import { cn } from "@/lib/utils";
import type { StudioRenderer } from "./use-studio-renderer";

/**
 * Layout of one slide once the carousel's faces have loaded. Only the deck fields a slide uses are dependencies,
 * so editing one slide redraws one.
 */
export function useSlideLayout(slide: Slide | undefined, deck: Deck, renderer: StudioRenderer, position?: SlidePosition): SlideLayout | null {
  const { photo, accent, bodySize, style, format } = deck;
  const { measureFor, fontsReady, ensureFonts } = renderer;
  const ready = fontsReady(deck);
  useEffect(() => {
    if (!ready) ensureFonts(deck).catch(() => undefined);
  }, [ready, deck, ensureFonts]);
  const index = position?.index;
  const total = position?.total;
  return useMemo(
    () => (measureFor && ready && slide ? layoutSlide(slide, { ...deck, photo, accent, bodySize, style, format }, measureFor, index === undefined || total === undefined ? undefined : { index, total }) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the layout reads only these deck fields
    [slide, photo, accent, bodySize, style, format, measureFor, ready, index, total],
  );
}

/** What the 3:4 profile grid cuts off each side of a slide this tall, as a share of the slide's width. */
export function gridCropSide(height: number): number {
  const visible = (height * 3) / 4;
  return Math.max(0, (SLIDE_WIDTH - visible) / 2 / SLIDE_WIDTH);
}

/**
 * One slide drawn on a canvas at the width of its container (or `width`), sharp on high-density screens. The
 * canvas is an image to assistive technology; `label` carries the slide's text.
 */
export function CarouselCanvas({ layout, renderer, label, width, className, decorative = false, format = "4:5", gridCrop = false }: {
  layout: SlideLayout | null;
  renderer: StudioRenderer;
  label: string;
  width?: number;
  className?: string;
  decorative?: boolean;
  /** The format to keep the box's shape while the layout is not ready yet. */
  format?: Deck["format"];
  /** Shades the parts of the slide the 3:4 profile grid crops away. */
  gridCrop?: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [measured, setMeasured] = useState(width ?? 0);
  const cssWidth = width ?? measured;
  const height = layout?.height ?? slideHeight({ format });
  const crop = gridCrop ? gridCropSide(height) : 0;

  useEffect(() => {
    if (width !== undefined) return;
    const canvas = ref.current;
    const parent = canvas?.parentElement;
    if (!parent || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => setMeasured(Math.round(entry.contentRect.width)));
    observer.observe(parent);
    return () => observer.disconnect();
  }, [width]);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !layout || cssWidth <= 0) return;
    const density = Math.min(2, window.devicePixelRatio || 1);
    const pixelWidth = Math.round(cssWidth * density);
    const pixelHeight = Math.round((pixelWidth * layout.height) / layout.width);
    if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
    if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
    const context = canvas.getContext("2d");
    if (!context) return;
    context.clearRect(0, 0, pixelWidth, pixelHeight);
    drawSlide(context, layout, renderer.photos, pixelWidth / layout.width);
  }, [layout, renderer.photos, renderer.version, cssWidth]);

  // The canvas always sits in the same wrapper, so turning the crop on or off never replaces the drawn canvas.
  return (
    <div className={cn("relative", width === undefined ? "w-full" : "w-fit")}>
      <canvas
        ref={ref}
        {...(decorative ? { "aria-hidden": true } : { role: "img", "aria-label": label })}
        className={cn("block h-auto rounded-md bg-surface-inset", width === undefined && "w-full", className)}
        style={{ aspectRatio: `${SLIDE_WIDTH} / ${height}`, ...(width !== undefined ? { width } : {}) }}
      />
      {crop > 0 && (
        <>
          <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-0 rounded-l-md bg-black/55" style={{ width: `${crop * 100}%` }} />
          <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 rounded-r-md bg-black/55" style={{ width: `${crop * 100}%` }} />
        </>
      )}
    </div>
  );
}
