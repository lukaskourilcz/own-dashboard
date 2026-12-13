"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { drawSlide } from "@/lib/text-carousels/canvas";
import { layoutSlide, type SlideLayout } from "@/lib/text-carousels/layout";
import { SLIDE_HEIGHT, SLIDE_WIDTH, type Deck, type Slide } from "@/lib/text-carousels/model";
import { cn } from "@/lib/utils";
import type { StudioRenderer } from "./use-studio-renderer";

/** Layout of one slide; only the deck fields a slide uses are dependencies, so editing one slide redraws one. */
export function useSlideLayout(slide: Slide, deck: Deck, renderer: StudioRenderer): SlideLayout | null {
  const { photo, accent, bodySize } = deck;
  const measureFor = renderer.measureFor;
  return useMemo(
    () => (measureFor ? layoutSlide(slide, { ...deck, photo, accent, bodySize }, measureFor) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the layout reads only these deck fields
    [slide, photo, accent, bodySize, measureFor],
  );
}

/**
 * One slide drawn on a canvas at the width of its container (or `width`), sharp on high-density screens. The
 * canvas is an image to assistive technology; `label` carries the slide's text.
 */
export function CarouselCanvas({ layout, renderer, label, width, className, decorative = false }: {
  layout: SlideLayout | null;
  renderer: StudioRenderer;
  label: string;
  width?: number;
  className?: string;
  decorative?: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [measured, setMeasured] = useState(width ?? 0);
  const cssWidth = width ?? measured;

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
    const pixelHeight = Math.round((pixelWidth * SLIDE_HEIGHT) / SLIDE_WIDTH);
    if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
    if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
    const context = canvas.getContext("2d");
    if (!context) return;
    context.clearRect(0, 0, pixelWidth, pixelHeight);
    drawSlide(context, layout, renderer.photos, pixelWidth / SLIDE_WIDTH);
  }, [layout, renderer.photos, renderer.version, cssWidth]);

  return (
    <canvas
      ref={ref}
      {...(decorative ? { "aria-hidden": true } : { role: "img", "aria-label": label })}
      className={cn("block aspect-[4/5] h-auto rounded-md bg-surface-inset", width === undefined && "w-full", className)}
      style={width !== undefined ? { width } : undefined}
    />
  );
}
