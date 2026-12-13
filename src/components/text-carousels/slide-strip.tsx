"use client";

import { DndContext, MouseSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, horizontalListSortingStrategy, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import type { textCarousels } from "@/lib/i18n/sections/text-carousels";
import type { SlidePosition } from "@/lib/text-carousels/layout";
import { slideText, type Deck, type Slide } from "@/lib/text-carousels/model";
import { cn } from "@/lib/utils";
import { CarouselCanvas, useSlideLayout } from "./carousel-canvas";
import type { StudioRenderer } from "./use-studio-renderer";

type Strings = (typeof textCarousels)["en"];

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

function Thumb({ slide, deck, renderer, position, label, number, active, checked, onActivate, onCheck, t }: {
  slide: Slide;
  deck: Deck;
  renderer: StudioRenderer;
  position: SlidePosition | undefined;
  label: string;
  number: number;
  active: boolean;
  checked: boolean;
  onActivate: () => void;
  onCheck: (checked: boolean) => void;
  t: Strings;
}) {
  const layout = useSlideLayout(slide, deck, renderer, position);
  const { setNodeRef, listeners, transform, transition, isDragging } = useSortable({ id: slide.id });
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={cn("relative shrink-0", isDragging && "z-10 opacity-80")}>
      <button
        type="button"
        id={`carousel-thumb-${slide.id}`}
        aria-current={active ? "true" : undefined}
        aria-label={t.editor.editSlide(label)}
        onClick={onActivate}
        {...listeners}
        className={cn("block rounded-md border-2 p-0.5 focus-ring", active ? "border-primary" : "border-transparent hover:border-border-strong", slide.hidden && "opacity-50")}
      >
        <CarouselCanvas layout={layout} renderer={renderer} label="" width={76} format={deck.format} decorative />
      </button>
      <span aria-hidden="true" className="pointer-events-none absolute left-1.5 top-1.5 flex items-center gap-0.5 rounded bg-surface-elevated/90 px-1 text-[10px] font-medium tabular-nums text-foreground">
        {slide.hidden ? <EyeOff className="size-3" /> : number}
      </span>
      <Checkbox
        checked={checked}
        onCheckedChange={(value) => onCheck(value === true)}
        aria-label={t.editor.selectSlide(number)}
        className="absolute right-1.5 top-1.5 size-5 bg-surface/90 md:size-4"
      />
    </li>
  );
}

/**
 * The slides in order: click one to edit it, tick several for bulk actions, drag one to move it. Keyboard users
 * move the slide being edited with the buttons under the preview.
 */
export function SlideStrip({ deck, renderer, activeId, selected, onActivate, onSelect, onSelectAll, onClear, onMove, t }: {
  deck: Deck;
  renderer: StudioRenderer;
  activeId: string;
  selected: ReadonlySet<string>;
  onActivate: (id: string) => void;
  onSelect: (id: string, checked: boolean) => void;
  onSelectAll: () => void;
  onClear: () => void;
  onMove: (id: string, to: number) => void;
  t: Strings;
}) {
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 6 } }),
  );
  const positions = slidePositions(deck);
  const onDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    onMove(String(active.id), deck.slides.findIndex((slide) => slide.id === over.id));
  };
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <p className="text-xs tabular-nums text-foreground-muted" aria-live="polite">{t.editor.selection(selected.size, deck.slides.length)}</p>
        <Button variant="ghost" size="sm" onClick={onSelectAll} disabled={selected.size === deck.slides.length}>{t.editor.selectAll}</Button>
        <Button variant="ghost" size="sm" onClick={onClear} disabled={selected.size === 0}>{t.editor.selectNone}</Button>
        <p className="hidden text-xs text-foreground-muted lg:block">{t.editor.selectionHelp}</p>
      </div>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={deck.slides.map((slide) => slide.id)} strategy={horizontalListSortingStrategy}>
          <ol aria-label={t.editor.slideList} className="flex gap-1.5 overflow-x-auto pb-1">
            {deck.slides.map((slide, index) => (
              <Thumb
                key={slide.id}
                slide={slide}
                deck={deck}
                renderer={renderer}
                position={positions.get(slide.id)}
                label={slideLabel(slide, deck, t, positions)}
                number={index + 1}
                active={slide.id === activeId}
                checked={selected.has(slide.id)}
                onActivate={() => onActivate(slide.id)}
                onCheck={(checked) => onSelect(slide.id, checked)}
                t={t}
              />
            ))}
          </ol>
        </SortableContext>
      </DndContext>
    </div>
  );
}
