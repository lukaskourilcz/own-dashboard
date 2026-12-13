"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { drawSlide, eitherPhoto, type PhotoTier } from "@/lib/text-carousels/canvas";
import { layoutSlide, type ClosingSlot, type SlideLayout, type SlidePosition } from "@/lib/text-carousels/layout";
import { SLIDE_WIDTH, slideHeight, type Deck, type Slide } from "@/lib/text-carousels/model";
import { cn } from "@/lib/utils";
import type { StudioRenderer } from "./use-studio-renderer";

/**
 * Layout of one slide once the carousel's faces have loaded. Only the deck fields a slide uses are dependencies,
 * so editing one slide redraws one.
 */
export function useSlideLayout(slide: Slide | undefined, deck: Deck, renderer: StudioRenderer, position?: SlidePosition): SlideLayout | null {
  const { photo, accent, bodySize, style, format, logo } = deck;
  const { measureFor, fontsReady, ensureFonts } = renderer;
  const ready = fontsReady(deck);
  useEffect(() => {
    if (!ready) ensureFonts(deck).catch(() => undefined);
  }, [ready, deck, ensureFonts]);
  const index = position?.index;
  const total = position?.total;
  return useMemo(
    () => (measureFor && ready && slide ? layoutSlide(slide, { ...deck, photo, accent, bodySize, style, format, logo }, measureFor, index === undefined || total === undefined ? undefined : { index, total }) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the layout reads only these deck fields
    [slide, photo, accent, bodySize, style, format, logo, measureFor, ready, index, total],
  );
}

/** What the 3:4 profile grid cuts off each side of a slide this tall, as a share of the slide's width. */
export function gridCropSide(height: number): number {
  const visible = (height * 3) / 4;
  return Math.max(0, (SLIDE_WIDTH - visible) / 2 / SLIDE_WIDTH);
}

/** One square of the guide grid, in slide pixels: 12 columns across the 1080 px width. */
export const GUIDE_STEP = SLIDE_WIDTH / 12;

/**
 * Guides over the preview, never drawn into downloads: a square grid, the thirds, the two lines through the
 * centre, and ruler ticks along the top and left edges. Lines are drawn twice, dark under light, so they show on
 * both bright and dark photos.
 */
function Guides({ height }: { height: number }) {
  const lines: Array<{ d: string; kind: "grid" | "third" | "centre" | "tick" }> = [];
  for (let x = GUIDE_STEP; x < SLIDE_WIDTH; x += GUIDE_STEP) if (Math.abs(x - SLIDE_WIDTH / 2) > 1) lines.push({ d: `M${x} 0V${height}`, kind: "grid" });
  for (let y = GUIDE_STEP; y < height; y += GUIDE_STEP) if (Math.abs(y - height / 2) > 1) lines.push({ d: `M0 ${y}H${SLIDE_WIDTH}`, kind: "grid" });
  for (const share of [1 / 3, 2 / 3]) {
    lines.push({ d: `M${SLIDE_WIDTH * share} 0V${height}`, kind: "third" });
    lines.push({ d: `M0 ${height * share}H${SLIDE_WIDTH}`, kind: "third" });
  }
  lines.push({ d: `M${SLIDE_WIDTH / 2} 0V${height}`, kind: "centre" }, { d: `M0 ${height / 2}H${SLIDE_WIDTH}`, kind: "centre" });
  // Ruler ticks every half square; longer at every square and longest at the centre.
  const half = GUIDE_STEP / 2;
  for (let x = half; x < SLIDE_WIDTH; x += half) {
    const length = Math.abs(x - SLIDE_WIDTH / 2) < 1 ? 44 : Math.round(x / half) % 2 === 0 ? 24 : 12;
    lines.push({ d: `M${x} 0V${length}`, kind: "tick" });
  }
  for (let y = half; y < height; y += half) {
    const length = Math.abs(y - height / 2) < 1 ? 44 : Math.round(y / half) % 2 === 0 ? 24 : 12;
    lines.push({ d: `M0 ${y}H${length}`, kind: "tick" });
  }
  const style = {
    grid: { light: "rgba(255,255,255,0.22)", dark: "rgba(0,0,0,0.18)", dash: undefined },
    third: { light: "rgba(255,255,255,0.45)", dark: "rgba(0,0,0,0.3)", dash: "6 6" },
    centre: { light: "#ff3fa4", dark: "rgba(0,0,0,0.45)", dash: undefined },
    tick: { light: "rgba(255,255,255,0.9)", dark: "rgba(0,0,0,0.55)", dash: undefined },
  } as const;
  return (
    <svg aria-hidden="true" data-testid="carousel-guides" viewBox={`0 0 ${SLIDE_WIDTH} ${height}`} preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full overflow-hidden rounded-md">
      {(["dark", "light"] as const).map((tone) => (
        <g key={tone} fill="none" transform={tone === "dark" ? "translate(1 1)" : undefined}>
          {lines.map((line, index) => (
            <path key={index} d={line.d} stroke={style[line.kind][tone]} strokeWidth={line.kind === "centre" ? 1.5 : 1} strokeDasharray={style[line.kind].dash} vectorEffect="non-scaling-stroke" />
          ))}
        </g>
      ))}
    </svg>
  );
}

/**
 * Dashed boxes where the covers go on a closing slide that has none yet, with their names. They sit over the
 * canvas and are never drawn into it, so they never reach a download. Each box is drawn dark on a light
 * background and light on a dark one, over a faint line in the other tone, so it shows on any background.
 */
function Slots({ slots, height, labels }: { slots: ClosingSlot[]; height: number; labels?: Record<ClosingSlot["part"], string> }) {
  return (
    <svg aria-hidden="true" data-testid="closing-slots" viewBox={`0 0 ${SLIDE_WIDTH} ${height}`} preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full overflow-hidden rounded-md">
      {slots.map((slot) => {
        const line = slot.light ? "rgba(17,17,17,0.6)" : "rgba(255,255,255,0.6)";
        const under = slot.light ? "rgba(255,255,255,0.45)" : "rgba(0,0,0,0.3)";
        const box = { x: slot.x, y: slot.y, width: slot.w, height: slot.h, rx: slot.radius, fill: "none", strokeDasharray: "12 10" };
        return (
          <g key={slot.part} data-part={slot.part}>
            <rect {...box} stroke={under} strokeWidth={8} />
            <rect {...box} stroke={line} strokeWidth={4} />
            {labels && (
              <text x={slot.x + slot.w / 2} y={slot.y + slot.h / 2} textAnchor="middle" dominantBaseline="middle" fill={line} fontSize={40} fontWeight={600} fontFamily="inherit">
                {labels[slot.part]}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

/**
 * One slide drawn on a canvas at the width of its container (or `width`), sharp on high-density screens. The
 * canvas is an image to assistive technology; `label` carries the slide's text.
 */
export function CarouselCanvas({ layout, renderer, label, width, className, decorative = false, format = "4:5", gridCrop = false, guides = false, tier = "full", slotLabels }: {
  layout: SlideLayout | null;
  renderer: StudioRenderer;
  label: string;
  width?: number;
  className?: string;
  /** A thumbnail: hidden from assistive technology, and without the boxes where a closing slide's covers go. */
  decorative?: boolean;
  /**
   * Which size of the photo this canvas draws first: "thumb" for a thumbnail, which a small copy fills as well as
   * the full photo does. Either way the other size is drawn while the wanted one is not loaded.
   */
  tier?: PhotoTier;
  /** The format to keep the box's shape while the layout is not ready yet. */
  format?: Deck["format"];
  /** Shades the parts of the slide the 3:4 profile grid crops away. */
  gridCrop?: boolean;
  /** Shows the grid, the centre lines and the rulers over the slide. */
  guides?: boolean;
  /** Names written in the boxes where a closing slide's missing covers go; without them the boxes are empty. */
  slotLabels?: Record<ClosingSlot["part"], string>;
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
    const photos = tier === "thumb" && renderer.thumbs ? eitherPhoto(renderer.thumbs, renderer.photos) : eitherPhoto(renderer.photos, renderer.thumbs);
    drawSlide(context, layout, photos, pixelWidth / layout.width);
  }, [layout, renderer.photos, renderer.thumbs, renderer.version, cssWidth, tier]);

  // The canvas always sits in the same wrapper, so turning the crop on or off never replaces the drawn canvas.
  return (
    <div className={cn("relative", width === undefined ? "w-full" : "w-fit")}>
      <canvas
        ref={ref}
        {...(decorative ? { "aria-hidden": true } : { role: "img", "aria-label": label })}
        className={cn("block h-auto rounded-md bg-surface-inset", width === undefined && "w-full", className)}
        style={{ aspectRatio: `${SLIDE_WIDTH} / ${height}`, ...(width !== undefined ? { width } : {}) }}
      />
      {!decorative && layout?.slots?.length ? <Slots slots={layout.slots} height={height} labels={slotLabels} /> : null}
      {guides && <Guides height={height} />}
      {crop > 0 && (
        <>
          <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-0 rounded-l-md bg-black/55" style={{ width: `${crop * 100}%` }} />
          <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 rounded-r-md bg-black/55" style={{ width: `${crop * 100}%` }} />
        </>
      )}
    </div>
  );
}
