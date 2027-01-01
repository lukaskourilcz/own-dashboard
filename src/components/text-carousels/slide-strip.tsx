"use client";

import { useEffect, useId, useRef, type KeyboardEvent } from "react";
import { DndContext, MouseSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, horizontalListSortingStrategy, rectSortingStrategy, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { BookOpen, EyeOff, GalleryHorizontal, LayoutGrid, Plus, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Tooltip } from "@/components/ui/tooltip";
import type { textCarousels } from "@/lib/i18n/sections/text-carousels";
import type { SlidePosition } from "@/lib/text-carousels/layout";
import { slideText, type Deck, type Slide } from "@/lib/text-carousels/model";
import { cn } from "@/lib/utils";
import { CarouselCanvas, useSlideLayout } from "./carousel-canvas";
import { scrollShift } from "./editor-helpers";
import type { SlideIssue } from "./slide-issues";
import type { StudioRenderer } from "./use-studio-renderer";

type Strings = (typeof textCarousels)["en"];
export type StripView = "strip" | "grid";

const THUMB_WIDTH: Record<StripView, number> = { strip: 76, grid: 168 };
/** The id of a slide's thumbnail button is this and the slide's id; the editor focuses thumbnails by it. */
const THUMB_ID = "carousel-thumb-";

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

function Thumb({ slide, deck, renderer, position, label, number, width, active, checked, issue, onActivate, onCheck, onKey, onRefreshPhoto, refreshing, t }: {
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
  onKey: (event: KeyboardEvent<HTMLButtonElement>) => void;
  onRefreshPhoto?: () => void;
  refreshing?: boolean;
  t: Strings;
}) {
  const layout = useSlideLayout(slide, deck, renderer, position);
  // The closing slide always stays last, so it cannot be dragged.
  const { setNodeRef, listeners, transform, transition, isDragging } = useSortable({ id: slide.id, disabled: slide.kind === "closing" });
  // Radix reports the new state without the click, so the Shift key is read from the click that precedes it.
  const shift = useRef(false);
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={cn("relative shrink-0", isDragging && "z-10 opacity-80")}>
      <button
        type="button"
        id={`${THUMB_ID}${slide.id}`}
        // Only the open slide's thumbnail is a Tab stop; the arrow keys reach the others from it.
        tabIndex={active ? 0 : -1}
        aria-current={active ? "true" : undefined}
        aria-label={t.editor.editSlide(issue ? `${label}. ${issue.text}` : label)}
        onClick={onActivate}
        {...listeners}
        onKeyDown={onKey}
        // A button is pressed when Space is let go; here Space ticks the slide and has done so on the way down.
        onKeyUp={(event) => { if (event.key === " ") event.preventDefault(); }}
        // A thumbnail that focus scrolls to stops below the editor's header where that sticks, not behind it.
        className={cn("block scroll-mt-[calc(var(--stuck-header,0px)+0.5rem)] rounded-md border-2 p-0.5 focus-ring", active ? "border-primary" : "border-transparent hover:border-border-strong", slide.hidden && "opacity-50")}
      >
        <CarouselCanvas layout={layout} renderer={renderer} label="" width={width} format={deck.format} decorative tier={width > 100 ? "full" : "thumb"} />
      </button>
      <span aria-hidden="true" className="pointer-events-none absolute left-1.5 top-1.5 flex items-center gap-0.5 rounded bg-surface-elevated/90 px-1 text-[10px] font-medium tabular-nums text-foreground">
        {slide.hidden ? <EyeOff className="size-3" /> : number}
      </span>
      {onRefreshPhoto && slide.kind !== "closing" && (
        <Tooltip content={t.library.refreshSlidePhoto}>
          <button
            type="button"
            tabIndex={active ? 0 : -1}
            disabled={refreshing}
            aria-label={t.library.refreshSlidePhoto}
            onClick={(event) => {
              event.stopPropagation();
              onRefreshPhoto();
            }}
            className="focus-ring absolute bottom-1.5 left-1.5 flex size-6 items-center justify-center rounded-full bg-surface-elevated/90 text-foreground shadow-xs transition-colors hover:bg-primary hover:text-primary-foreground disabled:opacity-60"
          >
            <RefreshCw className={cn("size-3", refreshing && "animate-spin")} aria-hidden="true" />
          </button>
        </Tooltip>
      )}
      {issue && (
        <span
          aria-hidden="true"
          title={issue.text}
          className={cn("pointer-events-none absolute bottom-1.5 right-1.5 flex size-4 items-center justify-center rounded-full text-[11px] font-bold leading-none ring-2 ring-surface", issue.level === "error" ? "bg-destructive text-background" : "bg-warning text-background")}
        >
          !
        </span>
      )}
      <Checkbox
        checked={checked}
        tabIndex={active ? 0 : -1}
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
 * last tick), drag one to move it. As a strip above the editor or as a grid large enough to read.
 *
 * From the keyboard the thumbnails are one Tab stop, on the slide being edited. On a thumbnail the left and right
 * arrows, Home and End open another slide, Space ticks the slide (with Shift the range) and Delete or Backspace
 * removes it. The tick box of the slide being edited is the next Tab stop. A slide is moved with the buttons
 * above the preview.
 */
export function SlideStrip({ deck, renderer, activeId, selected, issues, view, onView, onActivate, onStep, onRemove, onSelect, onSelectAll, onAdd, onMove, onChangeCount, changeCountDisabled, onClosing, closingBusy = false, onRefreshPhoto, refreshingSlideId, t }: {
  deck: Deck;
  renderer: StudioRenderer;
  activeId: string;
  selected: ReadonlySet<string>;
  issues: ReadonlyMap<string, SlideIssue>;
  view: StripView;
  onView: (view: StripView) => void;
  /** A click or Enter on a thumbnail: open that slide in the editor. */
  onActivate: (id: string) => void;
  /** An arrow key on a thumbnail: make that slide the one being edited, in the view that is open. */
  onStep: (id: string) => void;
  /** Delete on a thumbnail: remove that slide. */
  onRemove: (id: string) => void;
  /** Ticks or unticks the given slides. */
  onSelect: (ids: string[], checked: boolean) => void;
  onSelectAll: () => void;
  onAdd: () => void;
  onMove: (id: string, to: number) => void;
  /** Opens the dialog that splits the text into another number of slides. Left out, the header has no button for it. */
  onChangeCount?: () => void;
  changeCountDisabled?: boolean;
  /**
   * Adds the closing slide, or opens it when the carousel has one. Left out, the header has no button for it.
   */
  onClosing?: () => void;
  /** The closing slide is being copied from the last one; the button says so and waits. */
  closingBusy?: boolean;
  /** Finds a fresh photo for a single slide based on its text keywords. */
  onRefreshPhoto?: (slideId: string) => void;
  refreshingSlideId?: string | null;
  t: Strings;
}) {
  const e = t.editor;
  const hasClosing = deck.slides.some((slide) => slide.kind === "closing");
  // The "+" tile adds a slide at the end, which is before the closing slide when that is last.
  const addLabel = deck.slides[deck.slides.length - 1]?.kind === "closing" ? t.closing.addBefore : e.addSlideEnd;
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
  const onThumbKey = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    // Keys with Alt, Ctrl or Cmd are the editor's shortcuts.
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const slide = deck.slides[index];
    const last = deck.slides.length - 1;
    const to = event.key === "ArrowRight" ? Math.min(last, index + 1) : event.key === "ArrowLeft" ? Math.max(0, index - 1) : event.key === "Home" ? 0 : event.key === "End" ? last : null;
    if (to !== null) {
      event.preventDefault();
      if (to !== index) onStep(deck.slides[to].id);
    } else if (event.key === " ") {
      event.preventDefault();
      check(slide.id, !selected.has(slide.id), event.shiftKey);
    } else if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      onRemove(slide.id);
    }
  };
  // While focus is on a thumbnail it follows the slide being edited, however that slide was chosen, so the arrow
  // keys always start from the slide in the editor.
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const thumb = document.getElementById(`${THUMB_ID}${activeId}`);
    const focused = document.activeElement;
    if (thumb && focused !== thumb && focused instanceof HTMLElement && focused.id.startsWith(THUMB_ID) && list.current?.contains(focused)) thumb.focus();
  }, [activeId]);
  // The thumbnail of the slide being edited stays in view: when another slide is opened and when the open one is
  // moved along the row. In the strip only the strip scrolls, never the page, so stepping through slides from the
  // text field leaves the field where it is.
  const scroller = useRef<HTMLDivElement>(null);
  const activeAt = deck.slides.findIndex((slide) => slide.id === activeId);
  useEffect(() => {
    const thumb = document.getElementById(`${THUMB_ID}${activeId}`);
    const box = scroller.current;
    if (!thumb || !box) return;
    if (view === "grid") thumb.scrollIntoView({ block: "nearest", inline: "nearest" });
    else box.scrollLeft += scrollShift(box.getBoundingClientRect(), thumb.getBoundingClientRect());
  }, [activeId, activeAt, view]);
  const helpId = useId();
  const grid = view === "grid";
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <p className="text-xs font-medium tabular-nums text-foreground">{e.slideCount(deck.slides.length)}</p>
        {onChangeCount && <Button variant="ghost" size="sm" onClick={onChangeCount} disabled={changeCountDisabled}>{e.changeCount}</Button>}
        <Button variant="ghost" size="sm" onClick={onSelectAll} disabled={selected.size === deck.slides.length}>{e.selectAll}</Button>
        {onClosing && (
          <Button variant="ghost" size="sm" onClick={onClosing} disabled={closingBusy} aria-busy={closingBusy || undefined}>
            <BookOpen aria-hidden="true" />{closingBusy ? t.closing.copying : hasClosing ? t.closing.open : t.closing.add}
          </Button>
        )}
        {/* Not shown on screen (owner request): it still tells screen reader users how to use the slide list. */}
        <p id={helpId} className="sr-only">{e.selectionHelp}</p>
        {/* Empty while nothing is ticked, so adding or deleting a slide does not read out "0 of N selected". */}
        <p className="sr-only" aria-live="polite">{selected.size ? e.selection(selected.size, deck.slides.length) : ""}</p>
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
          <div ref={scroller} className={cn("flex", grid ? "flex-wrap gap-3" : "gap-1.5 overflow-x-auto pb-1")}>
            <ol ref={list} aria-label={e.slideList} aria-describedby={helpId} className={grid ? "contents" : "flex gap-1.5"}>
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
                  onKey={(event) => onThumbKey(event, index)}
                  onRefreshPhoto={onRefreshPhoto ? () => onRefreshPhoto(slide.id) : undefined}
                  refreshing={refreshingSlideId === slide.id}
                  t={t}
                />
              ))}
            </ol>
            <Tooltip content={addLabel}>
              <button
                type="button"
                aria-label={addLabel}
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
