"use client";

import { useRef } from "react";
import { DndContext, MouseSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, horizontalListSortingStrategy, rectSortingStrategy, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { EyeOff, GalleryHorizontal, LayoutGrid, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Tooltip } from "@/components/ui/tooltip";
import type { textCarousels } from "@/lib/i18n/sections/text-carousels";
import type { SlidePosition } from "@/lib/text-carousels/layout";
import { slideText, type Deck, type Slide } from "@/lib/text-carousels/model";
import { cn } from "@/lib/utils";
import { CarouselCanvas, useSlideLayout } from "./carousel-canvas";
import type { SlideIssue } from "./slide-issues";
import type { StudioRenderer } from "./use-studio-renderer";

type Strings = (typeof textCarousels)["en"];
export type StripView = "strip" | "grid";

const THUMB_WIDTH: Record<StripView, number> = { strip: 76, grid: 168 };

/** Where each slide sits among the slides that will be downloaded; hidden slides have no number. */
export function slidePositions(deck: Deck): Map<string, SlidePosition> {
  const visible = deck.slides.filter((slide) => !slide.hidden);
  return new Map(visible.map((slide, index) => [slide.id, { index, total: visible.length }]));
}

export function slideLabel(slide: Slide, deck: Deck, t: Strings, positions: Map<string, SlidePosition>): string {
  const text = slideText(slide).slice(0, 140);
  const position = positions.get(slide.id);
  return position ? t.editor.slideLabel(position.index + 1, position.total, text) : t.editor.hiddenLabel(text);
}

function Thumb({ slide, deck, renderer, position, label, number, width, active, checked, issue, onActivate, onCheck, t }: {
  slide: Slide;
  deck: Deck;
  renderer: StudioRenderer;
  position: SlidePosition | undefined;
  label: string;
  number: number;
  width: number;
  active: boolean;
  checked: boolean;
  issue: SlideIssue | undefined;
  onActivate: () => void;
  onCheck: (checked: boolean, range: boolean) => void;
  t: Strings;
}) {
  const layout = useSlideLayout(slide, deck, renderer, position);
  const { setNodeRef, listeners, transform, transition, isDragging } = useSortable({ id: slide.id });
  // Radix reports the new state without the click, so the Shift key is read from the click that precedes it.
  const shift = useRef(false);
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={cn("relative shrink-0", isDragging && "z-10 opacity-80")}>
      <button
        type="button"
        id={`carousel-thumb-${slide.id}`}
        aria-current={active ? "true" : undefined}
        aria-label={t.editor.editSlide(issue ? `${label}. ${issue.text}` : label)}
        onClick={onActivate}
        {...listeners}
        className={cn("block rounded-md border-2 p-0.5 focus-ring", active ? "border-primary" : "border-transparent hover:border-border-strong", slide.hidden && "opacity-50")}
      >
        <CarouselCanvas layout={layout} renderer={renderer} label="" width={width} format={deck.format} decorative />
      </button>
      <span aria-hidden="true" className="pointer-events-none absolute left-1.5 top-1.5 flex items-center gap-0.5 rounded bg-surface-elevated/90 px-1 text-[10px] font-medium tabular-nums text-foreground">
        {slide.hidden ? <EyeOff className="size-3" /> : number}
      </span>
      {issue && (
        <span
          aria-hidden="true"
          title={issue.text}
          className={cn("pointer-events-none absolute bottom-1.5 right-1.5 flex size-4 items-center justify-center rounded-full text-[11px] font-bold leading-none ring-2 ring-surface", issue.level === "error" ? "bg-destructive text-white" : "bg-warning text-black")}
        >
          !
        </span>
      )}
      <Checkbox
        checked={checked}
        onClick={(event) => { shift.current = event.shiftKey; }}
        onCheckedChange={(value) => onCheck(value === true, shift.current)}
        aria-label={t.editor.selectSlide(number)}
        className="absolute right-1 top-1 size-6 bg-surface/90"
      />
    </li>
  );
}

/**
 * The slides in order: click one to edit it, tick several for bulk actions (Shift ticks the whole range since the
 * last tick), drag one to move it. As a strip above the editor or as a grid large enough to read. Keyboard users
 * move the slide being edited with the buttons above the preview.
 */
export function SlideStrip({ deck, renderer, activeId, selected, issues, view, onView, onActivate, onSelect, onSelectAll, onAdd, onMove, t }: {
  deck: Deck;
  renderer: StudioRenderer;
  activeId: string;
  selected: ReadonlySet<string>;
  issues: ReadonlyMap<string, SlideIssue>;
  view: StripView;
  onView: (view: StripView) => void;
  onActivate: (id: string) => void;
  /** Ticks or unticks the given slides. */
  onSelect: (ids: string[], checked: boolean) => void;
  onSelectAll: () => void;
  onAdd: () => void;
  onMove: (id: string, to: number) => void;
  t: Strings;
}) {
  const e = t.editor;
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 6 } }),
  );
  const positions = slidePositions(deck);
  const lastChecked = useRef<string | null>(null);
  const onDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    onMove(String(active.id), deck.slides.findIndex((slide) => slide.id === over.id));
  };
  const check = (id: string, checked: boolean, range: boolean) => {
    const from = deck.slides.findIndex((slide) => slide.id === lastChecked.current);
    const to = deck.slides.findIndex((slide) => slide.id === id);
    lastChecked.current = id;
    if (!range || from < 0 || to < 0) return onSelect([id], checked);
    onSelect(deck.slides.slice(Math.min(from, to), Math.max(from, to) + 1).map((slide) => slide.id), checked);
  };
  const grid = view === "grid";
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <p className="text-xs font-medium tabular-nums text-foreground">{e.slideCount(deck.slides.length)}</p>
        <Button variant="ghost" size="sm" onClick={onSelectAll} disabled={selected.size === deck.slides.length}>{e.selectAll}</Button>
        <p className="hidden min-w-0 flex-1 truncate text-xs text-foreground-muted lg:block">{e.selectionHelp}</p>
        <p className="sr-only" aria-live="polite">{e.selection(selected.size, deck.slides.length)}</p>
        <div role="group" aria-label={e.view} className="ml-auto flex items-center gap-0.5">
          <Tooltip content={e.viewStrip}>
            <Button variant={grid ? "ghost" : "outline"} size="icon-sm" aria-label={e.viewStrip} aria-pressed={!grid} onClick={() => onView("strip")}><GalleryHorizontal aria-hidden="true" /></Button>
          </Tooltip>
          <Tooltip content={e.viewGrid}>
            <Button variant={grid ? "outline" : "ghost"} size="icon-sm" aria-label={e.viewGrid} aria-pressed={grid} onClick={() => onView("grid")}><LayoutGrid aria-hidden="true" /></Button>
          </Tooltip>
        </div>
      </div>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={deck.slides.map((slide) => slide.id)} strategy={grid ? rectSortingStrategy : horizontalListSortingStrategy}>
          <div className={cn("flex", grid ? "flex-wrap gap-3" : "gap-1.5 overflow-x-auto pb-1")}>
            <ol aria-label={e.slideList} className={grid ? "contents" : "flex gap-1.5"}>
              {deck.slides.map((slide, index) => (
                <Thumb
                  key={slide.id}
                  slide={slide}
                  deck={deck}
                  renderer={renderer}
                  position={positions.get(slide.id)}
                  label={slideLabel(slide, deck, t, positions)}
                  number={index + 1}
                  width={THUMB_WIDTH[view]}
                  active={slide.id === activeId}
                  checked={selected.has(slide.id)}
                  issue={issues.get(slide.id)}
                  onActivate={() => onActivate(slide.id)}
                  onCheck={(checked, range) => check(slide.id, checked, range)}
                  t={t}
                />
              ))}
            </ol>
            <Tooltip content={e.addSlideEnd}>
              <button
                type="button"
                aria-label={e.addSlideEnd}
                onClick={onAdd}
                style={{ width: THUMB_WIDTH[view] + 8 }}
                className="flex shrink-0 items-center justify-center self-stretch rounded-md border-2 border-dashed border-border-strong text-foreground-muted transition-colors hover:text-foreground focus-ring"
              >
                <Plus aria-hidden="true" className="size-5" />
              </button>
            </Tooltip>
          </div>
        </SortableContext>
      </DndContext>
    </div>
  );
}
