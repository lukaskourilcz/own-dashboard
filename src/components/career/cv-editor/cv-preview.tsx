"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Maximize2, Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { CvRenderInput } from "@/components/career/cv-pdf/render";
import type { CvEditorStrings } from "@/lib/i18n/sections/cv-editor";
import { cn } from "@/lib/utils";
import { drawPdfPages } from "./pdfjs";

/** Fit width, then actual size (A4 at 96 dpi) and two enlargements. */
const ZOOMS = ["fit", 1, 1.5, 2] as const;
type Zoom = (typeof ZOOMS)[number];
const A4_CSS_WIDTH = (595.28 / 72) * 96;
const DELAY_MS = 250;

/**
 * The PDF exactly as it downloads, drawn by pdf.js onto one canvas per page. It renders 250 ms after the last change,
 * one render at a time; a change during a render queues exactly one more. The pages are built off screen and swapped
 * in at once, so the preview never flashes blank while typing.
 */
export function CvPreview({ input, render, t }: { input: CvRenderInput; render: (input: CvRenderInput) => Promise<{ blob: Blob }>; t: CvEditorStrings }) {
  // The input last drawn (or failed); the preview is up to date when it is the current one.
  const [done, setDone] = useState<{ input: CvRenderInput | null; failed: boolean }>({ input: null, failed: false });
  const status = done.input === input ? (done.failed ? "failed" : "ready") : "updating";
  const [zoom, setZoom] = useState<Zoom>("fit");
  const [attempt, setAttempt] = useState(0);
  const scroller = useRef<HTMLDivElement>(null);
  const pagesRef = useRef<HTMLDivElement>(null);
  const latest = useRef(input);
  const bytes = useRef<Uint8Array | null>(null);
  const running = useRef(false);
  const queued = useRef(false);
  const zoomRef = useRef<Zoom>(zoom);
  const labels = useRef(t);
  useEffect(() => {
    labels.current = t;
  }, [t]);

  const cssWidth = useCallback(() => {
    const current = zoomRef.current;
    if (current !== "fit") return A4_CSS_WIDTH * current;
    const available = (scroller.current?.clientWidth ?? 0) - 32;
    return available > 120 ? available : A4_CSS_WIDTH;
  }, []);

  const draw = useCallback(async () => {
    if (!bytes.current || !pagesRef.current) return;
    const canvases = await drawPdfPages(bytes.current, cssWidth());
    const target = pagesRef.current;
    if (!target) return;
    const figures = canvases.map((canvas, index) => {
      const figure = document.createElement("div");
      figure.className = "flex flex-col items-center gap-1.5";
      if (index > 0) {
        const label = document.createElement("p");
        label.className = "text-xs font-medium text-foreground-muted";
        label.textContent = labels.current.pageLabel(index + 1);
        figure.append(label);
      }
      canvas.setAttribute("role", "img");
      canvas.setAttribute("aria-label", labels.current.previewLabel(index + 1, canvases.length));
      canvas.className = "block max-w-none border border-border bg-white shadow-soft";
      canvas.dataset.testid = "cv-preview-page";
      figure.append(canvas);
      return figure;
    });
    target.replaceChildren(...figures);
  }, [cssWidth]);

  const run = useCallback(async () => {
    if (running.current) {
      queued.current = true;
      return;
    }
    running.current = true;
    let used = latest.current;
    try {
      do {
        queued.current = false;
        used = latest.current;
        const { blob } = await render(used);
        bytes.current = new Uint8Array(await blob.arrayBuffer());
        if (!queued.current) await draw();
      } while (queued.current);
      setDone({ input: used, failed: false });
    } catch {
      setDone({ input: used, failed: true });
    } finally {
      running.current = false;
    }
  }, [draw, render]);

  useEffect(() => {
    latest.current = input;
    const timer = window.setTimeout(() => void run(), DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [input, run, attempt]);

  // A new zoom or a new width (the Preview tab shown, the window resized) redraws the last PDF.
  useEffect(() => {
    zoomRef.current = zoom;
    void draw().catch(() => setDone({ input: latest.current, failed: true }));
  }, [zoom, draw]);
  useEffect(() => {
    const element = scroller.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    let width = element.clientWidth;
    const observer = new ResizeObserver(() => {
      if (zoomRef.current !== "fit" || Math.abs(element.clientWidth - width) < 2) return;
      width = element.clientWidth;
      void draw().catch(() => setDone({ input: latest.current, failed: true }));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [draw]);

  const index = ZOOMS.indexOf(zoom);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-end gap-1 border-b border-border px-3 py-1.5" role="group" aria-label={t.zoomControls}>
        <span className="mr-auto text-xs tabular text-foreground-muted" aria-hidden>{zoom === "fit" ? t.fitWidth : t.zoom(zoom * 100)}</span>
        <Button type="button" variant="ghost" size="icon-sm" aria-label={t.zoomOut} disabled={index <= 0} onClick={() => setZoom(ZOOMS[Math.max(0, index - 1)])}>
          <Minus aria-hidden />
        </Button>
        <Button type="button" variant="ghost" size="icon-sm" aria-label={t.zoomIn} disabled={index >= ZOOMS.length - 1} onClick={() => setZoom(ZOOMS[Math.min(ZOOMS.length - 1, index + 1)])}>
          <Plus aria-hidden />
        </Button>
        <Button type="button" variant="ghost" size="icon-sm" aria-label={t.fitWidth} aria-pressed={zoom === "fit"} onClick={() => setZoom("fit")}>
          <Maximize2 aria-hidden />
        </Button>
      </div>
      <p className="sr-only" role="status" aria-live="polite" data-testid="cv-preview-status">
        {status === "ready" ? t.previewReady : status === "updating" ? t.previewUpdating : ""}
      </p>
      {status === "failed" && (
        <div role="alert" className="flex flex-wrap items-center gap-3 border-b border-border bg-destructive-soft px-4 py-2.5 text-sm">
          <span>{t.previewFailed}</span>
          <Button type="button" variant="outline" size="sm" onClick={() => {
            setDone({ input: null, failed: false });
            setAttempt((value) => value + 1);
          }}>{t.retry}</Button>
        </div>
      )}
      {/* The pages scroll, so the keyboard can reach and scroll them too. */}
      <div ref={scroller} tabIndex={0} role="region" aria-label={t.tabPreview} className={cn("focus-ring min-h-0 flex-1 overflow-auto bg-surface-inset p-4", status === "updating" && "cursor-progress")}>
        <div ref={pagesRef} className={cn("flex w-max min-w-full flex-col items-center gap-4 transition-opacity", status === "updating" && "opacity-90")} />
      </div>
    </div>
  );
}
