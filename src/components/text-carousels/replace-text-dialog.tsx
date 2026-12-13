"use client";

import { useDeferredValue, useId, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { textCarousels } from "@/lib/i18n/sections/text-carousels";
import type { MeasureFor } from "@/lib/text-carousels/layout";
import { MAX_SOURCE_CHARS, type CoverSlide, type Deck } from "@/lib/text-carousels/model";
import type { LineBreaks } from "@/lib/text-carousels/normalize";
import { replaceStory, textRoom, type ReplaceStoryResult } from "@/lib/text-carousels/replace-story";
import { useReturnFocus } from "@/lib/use-return-focus";
import { SlideCountField } from "./slide-count-field";
import { previewBodies, SplitPreview, type SplitState } from "./split-preview";
import { LINE_BREAKS, PREVIEW_DELAY_MS, SINGLE_BREAK, useSettled } from "./story-input";
import { Choice } from "./style-controls";
import { TextFileButton } from "./text-file-button";

type Strings = (typeof textCarousels)["en"];

/** What the automatic number of slides depends on: every field the split reads but the chosen number. */
const AUTO_FIELDS = ["text", "title", "subtitle", "lineBreaks", "deck", "measureFor", "size"] as const;

/**
 * The line the editor shows once the text is replaced: how many text slides came out, then what the preview
 * warned about (text cut off, text smaller than asked, a number of slides the text could not have).
 */
export function replacedNotice(result: ReplaceStoryResult, t: Strings): string {
  const r = t.replaceText;
  const count = result.deck.slides.filter((slide) => slide.kind === "text").length;
  const warning = result.truncated ? r.cut(result.rest.join("\n\n").length) : result.size < result.asked ? r.shrunk(result.size, result.asked) : "";
  const held = result.truncated || !result.count ? "" : result.count.outcome === "more" ? r.more(result.count.asked) : result.count.outcome === "fewer" ? r.fewer(result.count.asked) : "";
  return [r.done(count), warning, held].filter(Boolean).join(" ");
}

/**
 * Loads a whole new text into a carousel that exists: the number of slides, the text (pasted or read from a file),
 * the cover's title and subtitle when there is a cover, and beside them the split as it will come out. The fields
 * start empty, on automatic and with the cover's own title and subtitle each time the dialog opens. Focus goes back
 * to the button that opened it.
 */
export function ReplaceTextDialog({ open, onOpenChange, deck, measureFor, fontsFailed = false, size, onConfirm, t }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  deck: Deck;
  /** Null while the slide fonts are not loaded: nothing is split then. */
  measureFor: MeasureFor | null;
  fontsFailed?: boolean;
  /** The text size asked for; the carousel's own when left out. */
  size?: number;
  /** The owner confirmed: the new deck and the line that says what came out. */
  onConfirm: (deck: Deck, notice: string) => void;
  t: Strings;
}) {
  const c = t.create;
  const r = t.replaceText;
  const id = useId();
  const returnFocus = useReturnFocus(open);
  const story = useRef<HTMLTextAreaElement>(null);
  const cover = deck.slides.find((slide): slide is CoverSlide => slide.kind === "cover") ?? null;
  const [text, setText] = useState("");
  const [title, setTitle] = useState(cover?.title ?? "");
  const [subtitle, setSubtitle] = useState(cover?.subtitle ?? "");
  // How this paste's line breaks are read and how many text slides it gets (null is automatic): choices for one text.
  const [lineBreaks, setLineBreaks] = useState<LineBreaks>("auto");
  const [slides, setSlides] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setText("");
      setTitle(cover?.title ?? "");
      setSubtitle(cover?.subtitle ?? "");
      setLineBreaks("auto");
      setSlides(null);
      setError(null);
    }
  }
  const hasLines = useMemo(() => SINGLE_BREAK.test(text), [text]);

  // The split is previewed from a settled, deferred copy of the form, so typing and pasting stay quick; the same
  // copy is never split twice. A closed dialog holds no deck, so edits in the editor split nothing here.
  const draft = useMemo(() => ({ text, title, subtitle, lineBreaks, slides, deck: open ? deck : null, measureFor, size }), [text, title, subtitle, lineBreaks, slides, open, deck, measureFor, size]);
  const shown = useDeferredValue(useSettled(draft, PREVIEW_DELAY_MS));
  const split = useMemo(() => {
    if (!shown.deck || !shown.measureFor || !shown.text.trim()) return null;
    try {
      return replaceStory(shown.deck, { text: shown.text, title: shown.title, subtitle: shown.subtitle, lineBreaks: shown.lineBreaks, slides: shown.slides ?? undefined }, shown.measureFor, { size: shown.size });
    } catch {
      return "failed" as const;
    }
  }, [shown]);
  const made = split && split !== "failed" ? split : null;
  // A text that gives no slide text (a lone slide break, spacer characters) leaves the deck as it is: nothing to
  // preview and nothing to confirm.
  const nothing = made !== null && made.deck === shown.deck;
  const ready = nothing ? null : made;
  const bodies = useMemo(() => (ready ? previewBodies(ready.deck) : []), [ready]);
  // With the title field empty, a short first line becomes the cover title; a typed title that the text does not
  // open with leaves that line in the story, and the dialog says so.
  const detectedTitle = cover && ready && text.trim() && !title.trim() ? ready.detectedTitle : null;
  const detectedSubtitle = detectedTitle && ready && !subtitle.trim() ? ready.detectedSubtitle : null;
  const otherTitle = cover && ready && title.trim() ? ready.otherTitle : null;
  // What the split made of the line breaks, shown under the choice once the split has caught up with the form.
  const lines = hasLines && ready && shown === draft ? { paragraphs: ready.paragraphs, wrapped: ready.wrapped } : null;
  // The number the automatic split gives, for the count field, kept with the form it was counted for.
  const autoNow = ready && shown.slides === null ? bodies.length : null;
  const [lastAuto, setLastAuto] = useState<{ of: typeof draft; count: number } | null>(null);
  if (autoNow !== null && (lastAuto?.of !== shown || lastAuto.count !== autoNow)) setLastAuto({ of: shown, count: autoNow });
  const autoSlides = autoNow ?? (lastAuto && AUTO_FIELDS.every((key) => lastAuto.of[key] === draft[key]) ? lastAuto.count : null);
  const countWaiting = slides === null && autoSlides === null && text.trim() !== "" && !nothing && split !== "failed" && !fontsFailed;
  const preview: SplitState = !text.trim() || nothing
    ? { kind: "empty" }
    : fontsFailed
      ? { kind: "fontsFailed" }
      : split === "failed"
        ? { kind: "failed" }
        : ready
          ? { kind: "ready", bodies, size: ready.size, asked: ready.asked, truncated: ready.truncated, rest: ready.rest.join("\n\n"), stale: shown !== draft, count: ready.count }
          : { kind: measureFor ? "working" : "fonts" };
  // The preview's count names the cover; a carousel without one gets the line without it.
  const previewStrings = useMemo(() => (cover ? c : { ...c, previewStatus: r.previewStatus }), [cover, c, r]);

  const confirm = () => {
    if (!text.trim() || !measureFor) return;
    try {
      // The preview's split is used when it is of this very form; otherwise the text is split now.
      const result = ready && shown === draft ? ready : replaceStory(deck, { text, title, subtitle, lineBreaks, slides: slides ?? undefined }, measureFor, { size });
      // The same deck back means no slide text: nothing changes, so there is no step for Undo either.
      if (result.deck === deck) return;
      onConfirm(result.deck, replacedNotice(result, t));
    } catch {
      setError(c.previewFailed);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-w-2xl lg:max-w-5xl"
        data-testid="carousel-replace-dialog"
        onCloseAutoFocus={returnFocus}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          story.current?.focus();
        }}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || !(event.metaKey || event.ctrlKey) || !event.currentTarget.contains(event.target as Node)) return;
          event.preventDefault();
          confirm();
        }}
      >
        <DialogHeader>
          <DialogTitle>{r.heading}</DialogTitle>
          <DialogDescription>{r.help}</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            confirm();
          }}
        >
          {/* As in the new-carousel dialog: one column on a narrow screen, the preview as a second column from lg. */}
          <div className="grid gap-x-6 gap-y-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
            <SlideCountField className="lg:col-start-1 lg:row-start-1" value={slides} onChange={setSlides} auto={autoSlides} waiting={countWaiting} max={Math.max(1, textRoom(deck))} t={t.count} />
            <div className="space-y-1 lg:col-start-1 lg:row-start-2">
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                <Label htmlFor={`${id}-text`}>{c.text}</Label>
                <TextFileButton max={MAX_SOURCE_CHARS} onLoad={(loaded) => { setText(loaded); story.current?.focus(); }} t={r.file} />
              </div>
              <Textarea ref={story} id={`${id}-text`} value={text} maxLength={MAX_SOURCE_CHARS} rows={12} placeholder={c.textPlaceholder} aria-describedby={`${id}-text-help ${id}-count`} className="min-h-[16rem] resize-y max-md:text-base" onChange={(event) => setText(event.target.value)} />
              <div className="flex flex-wrap justify-between gap-x-3 text-xs text-foreground-muted">
                <p id={`${id}-text-help`} className="min-w-0 flex-1 basis-60">{c.breakHelp}<span className="hidden md:inline"> {r.submitHint}</span></p>
                <p id={`${id}-count`} className="shrink-0 tabular-nums">{c.characters(text.length, MAX_SOURCE_CHARS)}</p>
              </div>
              {hasLines && (
                <div className="space-y-1 pt-1" data-testid="carousel-replace-line-breaks">
                  <Choice legend={c.lineBreaks} options={LINE_BREAKS} value={lineBreaks} labels={c.lineBreakChoices} onChange={setLineBreaks} />
                  <p role="status" className="min-h-4 text-xs text-foreground-muted">{lines ? (lines.wrapped ? c.linesJoined(lines.paragraphs) : c.linesKept(lines.paragraphs)) : ""}</p>
                </div>
              )}
            </div>
            <SplitPreview className={cover ? "lg:col-start-2 lg:row-span-3 lg:row-start-1" : "lg:col-start-2 lg:row-span-2 lg:row-start-1"} state={preview} t={previewStrings} />
            {cover && (
              <div className="grid gap-3 sm:grid-cols-2 lg:col-start-1 lg:row-start-3">
                <div className="space-y-1">
                  <Label htmlFor={`${id}-title`}>{c.titleLabel}</Label>
                  <Input id={`${id}-title`} className="max-md:text-base" value={title} maxLength={80} placeholder={c.titlePlaceholder} aria-describedby={detectedTitle || otherTitle ? `${id}-title-note` : undefined} onChange={(event) => setTitle(event.target.value)} />
                  {(detectedTitle || otherTitle) && <p id={`${id}-title-note`} className="break-words text-xs text-foreground-muted">{detectedTitle ? c.detectedTitle(detectedTitle) : r.otherTitle(otherTitle ?? "")}</p>}
                </div>
                <div className="space-y-1">
                  <Label htmlFor={`${id}-subtitle`}>{c.subtitleLabel}</Label>
                  <Input id={`${id}-subtitle`} className="max-md:text-base" value={subtitle} maxLength={80} placeholder={c.subtitlePlaceholder} aria-describedby={detectedSubtitle ? `${id}-subtitle-detected` : undefined} onChange={(event) => setSubtitle(event.target.value)} />
                  {detectedSubtitle && <p id={`${id}-subtitle-detected`} className="break-words text-xs text-foreground-muted">{c.detectedSubtitle(detectedSubtitle)}</p>}
                </div>
              </div>
            )}
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>{t.cancel}</Button>
            <Button type="submit" disabled={!text.trim() || !measureFor || nothing}>{r.submit}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
