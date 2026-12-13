"use client";

import { useEffect, useId, useLayoutEffect, useRef, type ClipboardEvent, type KeyboardEvent, type ReactNode } from "react";
import { Merge, Scissors, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip } from "@/components/ui/tooltip";
import type { textCarousels } from "@/lib/i18n/sections/text-carousels";
import { MAX_BODY_CHARS, MAX_SLIDES, type Deck, type TextSlide } from "@/lib/text-carousels/model";
import { cn } from "@/lib/utils";
import type { SlideIssue } from "./slide-issues";

type Strings = (typeof textCarousels)["en"];

/**
 * Makes text fields as tall as their text. All fields are measured in one pass, and each field's row keeps its
 * height while the field is measured, so the page neither jumps nor is laid out once per field.
 */
function fit(fields: HTMLTextAreaElement[]) {
  const rows = fields.map((field) => field.parentElement);
  const held = rows.map((row) => row?.offsetHeight ?? 0);
  rows.forEach((row, index) => { if (row) row.style.minHeight = `${held[index]}px`; });
  for (const field of fields) field.style.height = "auto";
  // The border is outside scrollHeight but inside the height of a border-box field.
  const heights = fields.map((field) => field.scrollHeight + field.offsetHeight - field.clientHeight);
  fields.forEach((field, index) => { field.style.height = `${heights[index]}px`; });
  for (const row of rows) if (row) row.style.minHeight = "";
}

function Chip({ number, active, className }: { number: number; active: boolean; className?: string }) {
  return (
    <span aria-hidden="true" className={cn("flex h-6 min-w-6 shrink-0 items-center justify-center rounded px-1 text-[11px] font-medium tabular-nums", active ? "bg-primary text-primary-foreground" : "bg-surface-muted text-foreground-muted", className)}>
      {number}
    </span>
  );
}

function Action({ label, hint, disabled, onClick, children }: { label: string; hint: string; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <Tooltip content={hint}>
      {/* The press does not take the focus, so the cursor stays where it is in the text. */}
      <Button type="button" variant="ghost" size="icon-sm" aria-label={label} disabled={disabled} onMouseDown={(event) => event.preventDefault()} onClick={onClick}>{children}</Button>
    </Tooltip>
  );
}

function TextRow({ slide, number, fieldId, active, issue, canSplit, canMergeUp, canRemove, onActivate, onChangeBody, onPasteText, onSplit, onMergeUp, onRemove, t }: {
  slide: TextSlide;
  number: number;
  fieldId: string;
  active: boolean;
  issue: SlideIssue | undefined;
  canSplit: boolean;
  canMergeUp: boolean;
  canRemove: boolean;
  onActivate: () => void;
  onChangeBody: (body: string) => void;
  /** A paste the editor may place itself. True when it took the paste. */
  onPasteText?: (text: string, start: number, end: number) => boolean;
  onSplit: (caret: number) => void;
  onMergeUp: () => void;
  onRemove: () => void;
  t: Strings;
}) {
  const o = t.outline;
  const field = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    if (field.current) fit([field.current]);
  }, [slide.body]);

  /** Splits only where text stays on both sides; otherwise there is nothing to make a new slide from. */
  const split = (caret: number): boolean => {
    if (!canSplit || !slide.body.slice(0, caret).trim() || !slide.body.slice(caret).trim()) return false;
    onSplit(caret);
    return true;
  };
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== "Enter" || !(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey) return;
    // Handled here, where the cursor is. The editor's own shortcut reads the cursor of its single text field.
    event.preventDefault();
    event.stopPropagation();
    split(event.currentTarget.selectionStart);
  };
  const splitAtCursor = () => {
    const element = field.current;
    // With the cursor at either end the field takes the focus, so the owner sees where to place it.
    if (element && !split(element.selectionStart)) element.focus();
  };
  // Left to the browser, a paste longer than the field is cut at the field's limit and is neither cleaned nor split.
  const onPaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    if (!onPasteText) return;
    const text = event.clipboardData.getData("text/plain");
    const { selectionStart, selectionEnd } = event.currentTarget;
    if (text && onPasteText(text, selectionStart, selectionEnd)) event.preventDefault();
  };

  return (
    <li aria-current={active ? "true" : undefined} className="group/row flex gap-2">
      <Chip number={number} active={active} className={cn("mt-2.5 md:mt-[7px]", slide.hidden && "opacity-50")} />
      <div className="min-w-0 flex-1">
        <Textarea
          ref={field}
          id={fieldId}
          rows={1}
          value={slide.body}
          maxLength={MAX_BODY_CHARS}
          aria-label={o.field(number)}
          aria-describedby={issue ? `${fieldId}-issue ${fieldId}-count` : `${fieldId}-count`}
          aria-invalid={issue?.level === "error" ? true : undefined}
          onChange={(event) => onChangeBody(event.target.value)}
          onFocus={onActivate}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
          className="min-h-11 overflow-hidden text-base md:min-h-0 md:text-[13px] md:leading-5"
        />
        <div className="flex flex-wrap items-center gap-x-2">
          <div className="min-w-0 flex-1 basis-40 py-0.5 text-xs">
            {issue && <p id={`${fieldId}-issue`} className={issue.level === "error" ? "text-destructive" : "text-foreground-muted"}>{issue.text}</p>}
            {slide.hidden && <p className="text-foreground-muted">{t.editor.hidden}</p>}
          </div>
          <span id={`${fieldId}-count`} className="text-[11px] tabular-nums text-foreground-muted">{slide.body.length} / {MAX_BODY_CHARS}</span>
          {/* Always there for touch and the keyboard; with a mouse they show once the row is pointed at or has the focus. */}
          <div className="flex gap-0.5 transition-opacity group-focus-within/row:opacity-100 group-hover/row:opacity-100 [@media(hover:hover)]:opacity-0">
            <Action label={o.splitSlide(number)} hint={o.split} disabled={!canSplit} onClick={splitAtCursor}><Scissors aria-hidden="true" /></Action>
            <Action label={o.mergeUpSlide(number)} hint={o.mergeUp} disabled={!canMergeUp} onClick={onMergeUp}><Merge aria-hidden="true" /></Action>
            <Action label={o.removeSlide(number)} hint={o.remove} disabled={!canRemove} onClick={onRemove}><Trash2 aria-hidden="true" /></Action>
          </div>
        </div>
      </div>
    </li>
  );
}

/** Where the cursor goes once the carousel has changed: into the slide a split made, into a neighbour of a slide that is gone, or right after a pasted text. */
type FocusRequest =
  | { kind: "new"; after: string; known: ReadonlySet<string> }
  | { kind: "neighbour"; id: string | null; gone: string; caret: number | null }
  | { kind: "caret"; id: string; caret: number };

/**
 * Every slide's text in one scrolling column, to write and cut a story without opening slides one by one. The
 * cover and the closing slide are read-only rows with their title or heading; each text slide is a field that
 * grows with its text, with its issue and length under it and buttons to split it at the cursor, join it with the
 * slide above or delete it. Formatting marks stay as typed. After a split the cursor moves into the new slide,
 * after a join into the joined one, after a delete into a neighbour. A long paste, or one with line breaks, is
 * handed to the editor, which cleans it and lets it flow on to new slides as in the single slide's field.
 */
export function OutlineEditor({ deck, activeId, issues, onActivate, onChangeBody, onPasteText, onSplit, onMergeUp, onRemove, t }: {
  deck: Deck;
  activeId: string;
  /** The worst issue of each slide, as `issuesBySlide` returns them. */
  issues: ReadonlyMap<string, SlideIssue>;
  onActivate: (id: string) => void;
  onChangeBody: (id: string, body: string) => void;
  /**
   * A paste into a slide's text in place of the selection `start` to `end`. False: left to the browser. True: taken,
   * nothing changed. Otherwise the place right after the pasted text, which may be on a slide the paste added.
   */
  onPasteText?: (id: string, text: string, start: number, end: number) => boolean | { slideId: string; offset: number };
  /** Splits the slide at this offset of its text. */
  onSplit: (id: string, caret: number) => void;
  /** Joins the slide with the text slide right above it. */
  onMergeUp: (id: string) => void;
  onRemove: (id: string) => void;
  t: Strings;
}) {
  const o = t.outline;
  const base = useId();
  const list = useRef<HTMLOListElement>(null);
  const focusNext = useRef<FocusRequest | null>(null);
  const { slides } = deck;

  // A change of width wraps the text anew, so the fields are fitted again; also when the outline was hidden and shows.
  useEffect(() => {
    const element = list.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    let width = element.offsetWidth;
    let frame = 0;
    const observer = new ResizeObserver(() => {
      if (element.offsetWidth === width) return;
      width = element.offsetWidth;
      cancelAnimationFrame(frame);
      // Fitted in the next frame: resizing an observed element inside the observer's own callback is reported as a loop.
      frame = requestAnimationFrame(() => fit([...element.querySelectorAll("textarea")]));
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, []);

  useEffect(() => {
    const request = focusNext.current;
    if (!request) return;
    focusNext.current = null;
    let target: string | null;
    let caret: number | null;
    if (request.kind === "new") {
      const next = slides[slides.findIndex((slide) => slide.id === request.after) + 1];
      if (!next || next.kind !== "text" || request.known.has(next.id)) return;
      target = next.id;
      caret = 0;
    } else if (request.kind === "caret") {
      target = request.id;
      caret = request.caret;
    } else {
      if (slides.some((slide) => slide.id === request.gone)) return;
      target = request.id;
      caret = request.caret;
    }
    const field = target ? document.getElementById(`${base}-${target}`) : null;
    if (field instanceof HTMLTextAreaElement) {
      field.focus();
      if (caret !== null) field.setSelectionRange(caret, caret);
    } else {
      list.current?.focus();
    }
  }, [slides, base]);

  const characters = slides.reduce((total, slide) => total + (slide.kind === "text" ? slide.body.length : 0), 0);
  const full = slides.length >= MAX_SLIDES;

  return (
    <div className="space-y-2" data-testid="carousel-outline">
      <p className="text-xs text-foreground-muted">{o.help} {t.format.marksHelp}</p>
      <ol ref={list} tabIndex={-1} aria-label={o.list} className="space-y-1.5 rounded-md focus-ring">
        {slides.map((slide, index) => {
          const active = slide.id === activeId;
          const issue = issues.get(slide.id);
          if (slide.kind !== "text") {
            // The cover shows its title; the closing slide its heading, else its first line that has text.
            const title = slide.kind === "cover" ? slide.title.trim() : slide.heading.trim() || slide.caption.trim() || (slide.footer ?? "").trim();
            return (
              <li key={slide.id} aria-current={active ? "true" : undefined} className="flex flex-wrap items-center gap-x-2 gap-y-0.5 py-1">
                <Chip number={index + 1} active={active} className={slide.hidden ? "opacity-50" : undefined} />
                <p className="min-w-0 truncate text-[13px]">
                  <span className="text-foreground-muted">{slide.kind === "cover" ? t.editor.cover : t.closing.row} · </span>
                  <span className={title ? "font-medium text-foreground" : "text-foreground-subtle"}>{title || o.untitled}</span>
                </p>
                {issue && <p className={cn("text-xs", issue.level === "error" ? "text-destructive" : "text-foreground-muted")}>{issue.text}</p>}
              </li>
            );
          }
          const above = slides[index - 1];
          const neighbour = slides[index + 1] ?? above;
          return (
            <TextRow
              key={slide.id}
              slide={slide}
              number={index + 1}
              fieldId={`${base}-${slide.id}`}
              active={active}
              issue={issue}
              canSplit={!full}
              canMergeUp={above?.kind === "text"}
              canRemove={slides.length > 1}
              onActivate={() => { if (!active) onActivate(slide.id); }}
              onChangeBody={(body) => onChangeBody(slide.id, body)}
              onPasteText={onPasteText && ((text, start, end) => {
                const taken = onPasteText(slide.id, text, start, end);
                if (typeof taken === "object") focusNext.current = { kind: "caret", id: taken.slideId, caret: taken.offset };
                return taken !== false;
              })}
              onSplit={(caret) => {
                focusNext.current = { kind: "new", after: slide.id, known: new Set(slides.map((item) => item.id)) };
                onSplit(slide.id, caret);
              }}
              onMergeUp={() => {
                if (above?.kind !== "text") return;
                focusNext.current = { kind: "neighbour", id: above.id, gone: slide.id, caret: above.body.trim().length };
                onMergeUp(slide.id);
              }}
              onRemove={() => {
                focusNext.current = { kind: "neighbour", id: neighbour?.id ?? null, gone: slide.id, caret: null };
                onRemove(slide.id);
              }}
              t={t}
            />
          );
        })}
      </ol>
      <p className="text-xs tabular-nums text-foreground-muted">
        {o.totals(slides.length, characters)}
        {full && <> · {t.editor.full}</>}
      </p>
    </div>
  );
}
