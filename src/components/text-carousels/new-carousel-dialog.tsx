"use client";

import { useDeferredValue, useEffect, useId, useMemo, useRef, useState } from "react";
import { ImageUp, Minus, Plus, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SimpleSelect } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useLang } from "@/lib/i18n";
import { textCarousels } from "@/lib/i18n/sections/text-carousels";
import { fillCarouselPhotos } from "@/lib/text-carousels/auto-photos";
import { eachLimited, prepareUpload } from "@/lib/text-carousels/canvas";
import { applyCreativeMode, CREATIVE_MODE_LIST } from "@/lib/text-carousels/creative-modes";
import { applyPhoto, createDeck } from "@/lib/text-carousels/deck";
import { newestLogo } from "@/lib/text-carousels/logo";
import { BODY_SIZE_DEFAULT, BODY_SIZE_MAX, BODY_SIZE_MIN, FORMATS, MAX_SLIDES, MAX_SOURCE_CHARS, type Carousel, type CreativeMode, type Deck, type Format, type Photo } from "@/lib/text-carousels/model";
import type { LineBreaks } from "@/lib/text-carousels/normalize";
import { DEFAULT_PHOTO_QUERY, PEXELS_QUERY_MAX, pexelsPhoto } from "@/lib/text-carousels/pexels";
import { cn } from "@/lib/utils";
import { copyLogo, type CopiedLogo } from "./logo-actions";
import type { CarouselStore } from "./use-carousel-store";
import { SlideCountField } from "./slide-count-field";
import { previewBodies, SplitPreview, type SplitState } from "./split-preview";
import { LINE_BREAKS, PREVIEW_DELAY_MS, SINGLE_BREAK, useSettled } from "./story-input";
import { Choice, Legend, SwitchField } from "./style-controls";
import { TextFileButton } from "./text-file-button";
import type { StudioRenderer } from "./use-studio-renderer";
import { useReturnFocus } from "@/lib/use-return-focus";

/**
 * Resolves once the browser has painted the current state, so a busy label shows before heavy work starts. A tab
 * in the background gets no frames, so a timer stands in for the frame there.
 */
function nextPaint(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => setTimeout(resolve, 0));
    setTimeout(resolve, 200);
  });
}

type Strings = (typeof textCarousels)["en"];
/** The split steps down two pixels at a time when a story is too long, so the asked size moves in the same steps. */
const SIZE_STEP = 2;

const CHOICES_KEY = "ods.text-carousels.new";
/** `logo`: whether a new carousel copies the logo of the newest carousel that has one. */
export type NewCarouselChoices = { format: Format; size: number; styleFrom: string; logo: boolean };
const DEFAULT_CHOICES: NewCarouselChoices = { format: "4:5", size: BODY_SIZE_DEFAULT, styleFrom: "", logo: true };

/**
 * What the browser stored as the last format, size, look and logo choice; anything unreadable or out of range is
 * the default. Choices stored before the logo existed copy it.
 */
export function parseChoices(raw: string | null): NewCarouselChoices {
  let stored: unknown;
  try {
    stored = raw ? JSON.parse(raw) : null;
  } catch {
    stored = null;
  }
  if (!stored || typeof stored !== "object") return DEFAULT_CHOICES;
  const { format, size, styleFrom, logo } = stored as Record<string, unknown>;
  return {
    format: FORMATS.find((item) => item === format) ?? DEFAULT_CHOICES.format,
    size: typeof size === "number" && Number.isFinite(size) ? Math.min(BODY_SIZE_MAX, Math.max(BODY_SIZE_MIN, Math.round(size / SIZE_STEP) * SIZE_STEP)) : DEFAULT_CHOICES.size,
    styleFrom: typeof styleFrom === "string" && styleFrom.length <= 64 ? styleFrom : "",
    logo: typeof logo === "boolean" ? logo : DEFAULT_CHOICES.logo,
  };
}

/** The dialog starts from the format, size and look used last; the choice is remembered in this browser. */
function readChoices(): NewCarouselChoices {
  try {
    return parseChoices(window.localStorage.getItem(CHOICES_KEY));
  } catch {
    return DEFAULT_CHOICES;
  }
}

function saveChoices(choices: NewCarouselChoices) {
  try {
    window.localStorage.setItem(CHOICES_KEY, JSON.stringify(choices));
  } catch {
    // A browser that blocks storage just forgets the choice.
  }
}

/** The body text size the story is split at; a long story may still end up smaller. */
function SizeStepper({ value, onChange, t }: { value: number; onChange: (size: number) => void; t: Strings["create"] }) {
  return (
    <fieldset>
      <Legend>{t.size}</Legend>
      <div className="flex items-center gap-1">
        <Button type="button" variant="outline" size="icon-sm" aria-label={t.sizeSmaller} disabled={value <= BODY_SIZE_MIN} onClick={() => onChange(Math.max(BODY_SIZE_MIN, value - SIZE_STEP))}><Minus aria-hidden="true" /></Button>
        <span className="min-w-12 text-center text-xs tabular-nums">{t.sizeValue(value)}</span>
        <Button type="button" variant="outline" size="icon-sm" aria-label={t.sizeLarger} disabled={value >= BODY_SIZE_MAX} onClick={() => onChange(Math.min(BODY_SIZE_MAX, value + SIZE_STEP))}><Plus aria-hidden="true" /></Button>
      </div>
    </fieldset>
  );
}

/** What the automatic number of slides depends on: every field the split reads but the chosen number. */
const AUTO_FIELDS = ["text", "title", "subtitle", "sourceDeck", "format", "size", "lineBreaks"] as const;

/** The look a story is split at: another carousel's, or the format and size picked in the dialog. */
function lookOf(sourceDeck: Deck | null, format: Format, size: number) {
  return sourceDeck ? { format: sourceDeck.format, accent: sourceDeck.accent, size: sourceDeck.bodySize, style: sourceDeck.style } : { format, size };
}

/**
 * Pasting a story: the number of slides and the text first, then the cover's title and subtitle, the look and an
 * optional name for the list. Beside the form (under the story on a narrow screen) the split is shown before the
 * carousel exists.
 */
export function NewCarouselDialog({ open, onOpenChange, store, renderer, onCreated, initialText }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  store: CarouselStore;
  renderer: StudioRenderer;
  onCreated: (carousel: Carousel, notices: string[]) => void;
  /** A story pasted before the dialog opened; it fills the story field each time it changes. */
  initialText?: string;
}) {
  const { lang } = useLang();
  const strings = textCarousels[lang];
  const t = strings.create;
  const id = useId();
  const returnFocus = useReturnFocus(open);
  const [name, setName] = useState("");
  const [title, setTitle] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [text, setText] = useState(initialText?.slice(0, MAX_SOURCE_CHARS) ?? "");
  const [filledFrom, setFilledFrom] = useState(initialText);
  if (initialText !== filledFrom) {
    setFilledFrom(initialText);
    if (initialText) setText(initialText.slice(0, MAX_SOURCE_CHARS));
  }
  const [photoQuery, setPhotoQuery] = useState("");
  const [creativeMode, setCreativeMode] = useState<CreativeMode | null>(null);
  const [queuedFiles, setQueuedFiles] = useState<File[]>([]);
  const [uploadingPhotos, setUploadingPhotos] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  // How this paste's line breaks are read; a choice for one story, so it is not remembered.
  const [lineBreaks, setLineBreaks] = useState<LineBreaks>("auto");
  const hasLines = useMemo(() => SINGLE_BREAK.test(text), [text]);
  // How many text slides the story is split into; null is automatic. A choice for one story: every opening of
  // the dialog starts on automatic.
  const [slides, setSlides] = useState<number | null>(null);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setSlides(null);
  }
  const [choices, setChoices] = useState(readChoices);
  const { format, size } = choices;
  const choose = (change: Partial<NewCarouselChoices>) => {
    const next = { ...choices, ...change };
    setChoices(next);
    saveChoices(next);
  };
  // A remembered look whose carousel was deleted since counts as the default look.
  const source = store.carousels.find((carousel) => carousel.id === choices.styleFrom) ?? null;
  const sourceDeck = source?.deck ?? null;
  const [busy, setBusy] = useState(false);
  /** The carousel is made and its logo is being copied into it. */
  const [copying, setCopying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The switch shows only when there is a logo to copy.
  const logoSource = newestLogo(store.carousels, "");
  const story = useRef<HTMLTextAreaElement>(null);
  // State is one render late for a second Cmd/Ctrl + Enter pressed right after the first.
  const submitting = useRef(false);

  // A look taken from another carousel is measured with that carousel's faces, so they load while the dialog is open.
  const { measureFor: measurer, fontsReady, ensureFonts } = renderer;
  const [failedFonts, setFailedFonts] = useState<Deck | null>(null);
  useEffect(() => {
    if (!open || !sourceDeck) return;
    let live = true;
    // A failed load is tried again the next time the dialog opens, and a load that then works clears the failure.
    ensureFonts(sourceDeck).then(
      () => { if (live) setFailedFonts((failed) => (failed === sourceDeck ? null : failed)); },
      () => { if (live) setFailedFonts(sourceDeck); },
    );
    return () => { live = false; };
  }, [open, sourceDeck, ensureFonts]);

  // The split is previewed from a settled, deferred copy of the form, so typing and pasting stay quick; the same
  // copy is never split twice.
  const draft = useMemo(() => ({ open, text, title, subtitle, sourceDeck, format, size, lineBreaks, slides }), [open, text, title, subtitle, sourceDeck, format, size, lineBreaks, slides]);
  const shown = useDeferredValue(useSettled(draft, PREVIEW_DELAY_MS));
  const shownMeasure = measurer && (!shown.sourceDeck || fontsReady(shown.sourceDeck)) ? measurer : null;
  const split = useMemo(() => {
    if (!shown.open || !shownMeasure || !shown.text.trim()) return null;
    try {
      const made = createDeck({ text: shown.text, title: shown.title, subtitle: shown.subtitle, photo: null, lineBreaks: shown.lineBreaks, slides: shown.slides ?? undefined, ...lookOf(shown.sourceDeck, shown.format, shown.size) }, shownMeasure);
      return { bodies: previewBodies(made.deck), size: made.deck.bodySize, truncated: made.truncated, rest: made.rest.join("\n\n"), detectedTitle: made.detectedTitle, detectedSubtitle: made.detectedSubtitle, paragraphs: made.paragraphs, wrapped: made.wrapped, count: made.count };
    } catch {
      return "failed" as const;
    }
  }, [shown, shownMeasure]);
  // With the title field empty, a short first line of the story becomes the cover title; typing a title overrides it.
  const detectedTitle = split && split !== "failed" && text.trim() && !title.trim() ? split.detectedTitle : null;
  const detectedSubtitle = detectedTitle && split && split !== "failed" && !subtitle.trim() ? split.detectedSubtitle : null;
  // What the split made of the line breaks, shown under the choice once the split has caught up with the form.
  const lines = hasLines && split && split !== "failed" && shown === draft ? { paragraphs: split.paragraphs, wrapped: split.wrapped } : null;
  // The number the automatic split gives, for the count field: known once a split without a chosen number is in.
  const autoNow = split && split !== "failed" && shown.slides === null ? split.bodies.length : null;
  // It is kept with the form it was counted for, so the buttons count on from it while a chosen number is previewed.
  const [lastAuto, setLastAuto] = useState<{ of: typeof draft; count: number } | null>(null);
  if (autoNow !== null && (lastAuto?.of !== shown || lastAuto.count !== autoNow)) setLastAuto({ of: shown, count: autoNow });
  const autoSlides = autoNow ?? (lastAuto && AUTO_FIELDS.every((key) => lastAuto.of[key] === draft[key]) ? lastAuto.count : null);
  const fontsFailed = renderer.status === "failed" || (sourceDeck !== null && failedFonts === sourceDeck);
  // A story is in and its automatic number is on its way: the buttons wait for it instead of starting from one slide.
  const countWaiting = slides === null && autoSlides === null && text.trim() !== "" && split !== "failed" && !fontsFailed;
  const preview: SplitState = !text.trim()
    ? { kind: "empty" }
    : fontsFailed
      ? { kind: "fontsFailed" }
      : split === "failed"
        ? { kind: "failed" }
        : split
          ? { kind: "ready", bodies: split.bodies, size: split.size, asked: shown.sourceDeck?.bodySize ?? shown.size, truncated: split.truncated, rest: split.rest, stale: shown !== draft, count: split.count }
          : { kind: measurer && (!sourceDeck || fontsReady(sourceDeck)) ? "working" : "fonts" };

  const submit = async () => {
    if (submitting.current) return;
    if (!text.trim()) {
      setError(t.needText);
      return;
    }
    const measureFor = measurer;
    if (!measureFor) return;
    submitting.current = true;
    setBusy(true);
    setError(null);
    try {
      await nextPaint();
      // A look taken from another carousel needs its faces loaded before the story is split at that look.
      if (sourceDeck) await ensureFonts(sourceDeck);
      const { deck: rawDeck, truncated, rest, detectedTitle: lead, count } = createDeck({ text, title, subtitle, photo: null, lineBreaks, slides: slides ?? undefined, ...lookOf(sourceDeck, format, size) }, measureFor);
      const deck = !sourceDeck && creativeMode ? applyCreativeMode(rawDeck, creativeMode) : rawDeck;

      // Fast path when no multi-photo upload and no creative mode: preserve original single-search behavior
      // while still extracting smart keywords when photoQuery is empty.
      let initialDeck = deck;
      let hadPhoto = false;
      if (queuedFiles.length === 0 && !creativeMode) {
        const photo: Photo | null = store.preview
          ? null
          : await store.search(photoQuery.trim() || DEFAULT_PHOTO_QUERY, 1).then((found) => (found.photos[0] ? pexelsPhoto(found.photos[0]) : null), () => null);
        if (photo) {
          initialDeck = applyPhoto(deck, photo, "all");
          hadPhoto = true;
        }
      }

      const created = await store.create((name.trim() || title.trim() || lead || strings.untitled).slice(0, 200), initialDeck);
      // The carousel exists from here on, so nothing below may end in the dialog's error: it opens either way.
      let carousel = created;

      // When user uploaded own photos or picked a creative mode, distribute uploads across slides
      // and auto-fill missing slides by per-slide text keywords (stock libraries -> Fal AI fallback).
      if (queuedFiles.length > 0 || creativeMode) {
        setUploadingPhotos(true);
        try {
          const uploaded = queuedFiles.length > 0
            ? (await eachLimited(queuedFiles, 3, async (file) => store.upload(created.id, await prepareUpload(file)))).filter((item): item is Photo => item !== null)
            : [];
          const filled = store.preview
            ? await fillCarouselPhotos(carousel.deck, uploaded, photoQuery, {
                search: async () => ({ photos: [], hasMore: false }),
                carouselId: created.id,
              })
            : await fillCarouselPhotos(carousel.deck, uploaded, photoQuery, {
                search: store.search,
                generatePhoto: store.generatePhoto,
                carouselId: created.id,
              });
          if (filled.deck !== carousel.deck) {
            hadPhoto = filled.deck.photo !== null || filled.deck.library.length > 0;
            try {
              carousel = {
                ...carousel,
                deck: filled.deck,
                updatedAt: await store.save(carousel.id, carousel.title, filled.deck, carousel.updatedAt),
              };
            } catch {
              carousel = { ...carousel, deck: filled.deck };
            }
          }
        } finally {
          setUploadingPhotos(false);
        }
      }
      let logoFailed = false;
      if (choices.logo && newestLogo(store.carousels, created.id)) {
        setCopying(true);
        let copied: CopiedLogo | null = null;
        try {
          copied = await copyLogo(store, created.id);
        } catch {
          logoFailed = true;
        }
        if (copied) {
          const withLogo = { ...carousel.deck, logo: copied.logo };
          try {
            carousel = { ...carousel, deck: withLogo, updatedAt: await store.save(carousel.id, carousel.title, withLogo, carousel.updatedAt) };
          } catch {
            // The store keeps the deck with the logo as a draft, and the editor opens that draft and saves it again.
            // So the copied file stays: deleting it here would leave the draft pointing at nothing.
            carousel = { ...carousel, deck: withLogo };
          }
        }
      }
      setName("");
      setTitle("");
      setSubtitle("");
      setText("");
      setPhotoQuery("");
      setQueuedFiles([]);
      setCreativeMode(null);
      setLineBreaks("auto");
      onOpenChange(false);
      // The editor repeats what the preview warned about: a cut story, text set smaller than asked for, or a
      // number of slides the story could not have.
      const asked = sourceDeck?.bodySize ?? size;
      const made = previewBodies(deck).length;
      onCreated(carousel, [
        ...(truncated ? [t.truncated(rest.join("\n\n").length)] : deck.bodySize < asked ? [t.shrunk(deck.bodySize, asked)] : []),
        ...(truncated || !count ? [] : count.outcome === "more" ? [t.countMore(count.asked, made)] : count.outcome === "fewer" ? [t.countFewer(count.asked, made)] : []),
        ...(!hadPhoto && !store.preview ? [t.noPhoto] : []),
        ...(logoFailed ? [strings.logo.copyFailed] : []),
      ]);
    } catch {
      setError(t.failed);
    } finally {
      submitting.current = false;
      setBusy(false);
      setCopying(false);
      setUploadingPhotos(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        // The carousel is still being created: Cancel, Esc and a click outside wait for it.
        if (!next && busy) return;
        onOpenChange(next);
      }}
    >
      <DialogContent
        className="max-w-2xl lg:max-w-5xl"
        data-testid="new-carousel-dialog"
        onCloseAutoFocus={returnFocus}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          story.current?.focus();
        }}
        onKeyDown={(event) => {
          // Keys pressed in a menu drawn outside the dialog (the look select) are not meant for the form.
          if (event.key !== "Enter" || !(event.metaKey || event.ctrlKey) || !event.currentTarget.contains(event.target as Node)) return;
          event.preventDefault();
          void submit();
        }}
      >
        <DialogHeader>
          <DialogTitle>{t.heading}</DialogTitle>
          <DialogDescription>{t.help}</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          {/* One column on a narrow screen: number of slides, story, preview, the other fields. From lg the preview is a second column as tall as the form. */}
          <div className="grid gap-x-6 gap-y-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
            <SlideCountField className="lg:col-start-1 lg:row-start-1" value={slides} onChange={setSlides} auto={autoSlides} waiting={countWaiting} max={MAX_SLIDES - 1} t={strings.count} />
            <div className="space-y-1 lg:col-start-1 lg:row-start-2">
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                <Label htmlFor={`${id}-text`}>{t.text}</Label>
                <TextFileButton max={MAX_SOURCE_CHARS} onLoad={(loaded) => { setText(loaded); story.current?.focus(); }} t={strings.replaceText.file} />
              </div>
              <Textarea ref={story} id={`${id}-text`} value={text} maxLength={MAX_SOURCE_CHARS} rows={12} placeholder={t.textPlaceholder} aria-describedby={`${id}-text-help ${id}-count`} className="min-h-[16rem] resize-y max-md:text-base" onChange={(event) => setText(event.target.value)} />
              <div className="flex flex-wrap justify-between gap-x-3 text-xs text-foreground-muted">
                {/* The help wraps inside its own space, so the count stays on the first line. The shortcut is for keyboards. */}
                <p id={`${id}-text-help`} className="min-w-0 flex-1 basis-60">{t.breakHelp}<span className="hidden md:inline"> {t.submitHint}</span></p>
                <p id={`${id}-count`} className="shrink-0 tabular-nums">{t.characters(text.length, MAX_SOURCE_CHARS)}</p>
              </div>
              {/* Only a story with single line breaks has a choice to make: a wrapped paste or lines meant as they are. */}
              {hasLines && (
                <div className="space-y-1 pt-1" data-testid="new-carousel-line-breaks">
                  <Choice legend={t.lineBreaks} options={LINE_BREAKS} value={lineBreaks} labels={t.lineBreakChoices} onChange={setLineBreaks} />
                  <p role="status" className="min-h-4 text-xs text-foreground-muted">{lines ? (lines.wrapped ? t.linesJoined(lines.paragraphs) : t.linesKept(lines.paragraphs)) : ""}</p>
                </div>
              )}
            </div>
            <SplitPreview className="lg:col-start-2 lg:row-span-3 lg:row-start-1" state={preview} t={t} />
            <div className="space-y-3 lg:col-start-1 lg:row-start-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor={`${id}-title`}>{t.titleLabel}</Label>
                  <Input id={`${id}-title`} className="max-md:text-base" value={title} maxLength={80} placeholder={t.titlePlaceholder} aria-describedby={detectedTitle ? `${id}-title-detected` : undefined} onChange={(event) => setTitle(event.target.value)} />
                  {detectedTitle && <p id={`${id}-title-detected`} className="break-words text-xs text-foreground-muted">{t.detectedTitle(detectedTitle)}</p>}
                </div>
                <div className="space-y-1">
                  <Label htmlFor={`${id}-subtitle`}>{t.subtitleLabel}</Label>
                  <Input id={`${id}-subtitle`} className="max-md:text-base" value={subtitle} maxLength={80} placeholder={t.subtitlePlaceholder} aria-describedby={detectedSubtitle ? `${id}-subtitle-detected` : undefined} onChange={(event) => setSubtitle(event.target.value)} />
                  {detectedSubtitle && <p id={`${id}-subtitle-detected`} className="break-words text-xs text-foreground-muted">{t.detectedSubtitle(detectedSubtitle)}</p>}
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {store.carousels.length > 0 && (
                  <div className="space-y-1">
                    <Label htmlFor={`${id}-style`}>{t.styleFrom}</Label>
                    <SimpleSelect
                      id={`${id}-style`}
                      value={source ? choices.styleFrom : ""}
                      onValueChange={(styleFrom) => choose({ styleFrom })}
                      aria-describedby={`${id}-style-help`}
                      options={[{ value: "", label: t.styleFromNone }, ...store.carousels.map((carousel) => ({ value: carousel.id, label: carousel.title || strings.untitled }))]}
                    />
                    <p id={`${id}-style-help`} className="text-xs text-foreground-muted">{t.styleFromHelp}</p>
                  </div>
                )}
                {!source && (
                  <div className={store.carousels.length > 0 ? "space-y-2" : "space-y-2 sm:col-span-2"}>
                    <div className="space-y-1.5">
                      <Legend>
                        <span className="inline-flex items-center gap-1">
                          <Sparkles className="size-3" aria-hidden="true" />
                          {t.creativeMode}
                        </span>
                      </Legend>
                      <div className="grid gap-2 sm:grid-cols-3">
                        {CREATIVE_MODE_LIST.map((mode) => {
                          const selected = creativeMode === mode.id;
                          const copy = t.creativeModes[mode.id];
                          return (
                            <button
                              key={mode.id}
                              type="button"
                              aria-pressed={selected}
                              onClick={() => setCreativeMode(selected ? null : mode.id)}
                              className={cn(
                                "focus-ring flex flex-col items-start gap-1.5 rounded-lg border p-2.5 text-left transition-colors",
                                selected
                                  ? "border-primary bg-primary/5 ring-1 ring-primary/30"
                                  : "border-border bg-surface hover:border-border-strong",
                              )}
                            >
                              <div
                                aria-hidden="true"
                                className="flex h-7 w-full items-end rounded p-1"
                                style={{ backgroundColor: mode.swatches.bg }}
                              >
                                <span
                                  className="h-2.5 w-3/4 rounded-xs"
                                  style={{ backgroundColor: mode.swatches.card, borderLeft: `3px solid ${mode.swatches.accent}` }}
                                />
                              </div>
                              <span className="text-xs font-semibold text-foreground">{copy.name}</span>
                              <span className="line-clamp-2 text-[11px] leading-snug text-foreground-muted">{copy.hint}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-start gap-x-6 gap-y-3 pt-1">
                      <Choice legend={t.format} options={FORMATS} value={format} labels={strings.formats} onChange={(next) => choose({ format: next })} />
                      <SizeStepper value={size} onChange={(next) => choose({ size: next })} t={t} />
                    </div>
                    <p className="text-xs text-foreground-muted">{t.formatHelp}</p>
                  </div>
                )}
              </div>
              <div className="space-y-1.5 rounded-lg border border-border bg-surface-inset/40 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Label htmlFor={`${id}-upload-photos`}>{t.uploadPhotos}</Label>
                  <div className="flex items-center gap-2">
                    <input
                      ref={fileInputRef}
                      id={`${id}-upload-photos`}
                      type="file"
                      multiple
                      accept="image/jpeg,image/png,image/webp"
                      className="sr-only"
                      onChange={(event) => {
                        const picked = [...(event.target.files ?? [])];
                        if (picked.length) setQueuedFiles((prev) => [...prev, ...picked].slice(0, MAX_SLIDES));
                        event.target.value = "";
                      }}
                    />
                    <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => fileInputRef.current?.click()}>
                      <ImageUp aria-hidden="true" />
                      {t.uploadPhotosButton}
                    </Button>
                    {queuedFiles.length > 0 && (
                      <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => setQueuedFiles([])}>
                        <X aria-hidden="true" className="size-3.5" />
                        {t.uploadPhotosClear}
                      </Button>
                    )}
                  </div>
                </div>
                {queuedFiles.length > 0 && (
                  <p role="status" className="text-xs font-medium text-foreground">
                    {t.uploadPhotosCount(queuedFiles.length)}
                  </p>
                )}
                <p className="text-xs text-foreground-muted">{t.uploadPhotosHelp}</p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor={`${id}-photo`}>{t.photo}</Label>
                  <Input id={`${id}-photo`} className="max-md:text-base" value={photoQuery} maxLength={PEXELS_QUERY_MAX} placeholder={t.photoPlaceholder} aria-describedby={`${id}-photo-help`} autoComplete="off" onChange={(event) => setPhotoQuery(event.target.value)} />
                  <p id={`${id}-photo-help`} className="text-xs text-foreground-muted">{store.preview ? t.photoPreview : t.photoHelp}</p>
                </div>
                <div className="space-y-1">
                  <Label htmlFor={`${id}-name`}>{t.name}</Label>
                  <Input id={`${id}-name`} className="max-md:text-base" value={name} maxLength={200} placeholder={t.namePlaceholder} onChange={(event) => setName(event.target.value)} />
                </div>
              </div>
              {logoSource && <SwitchField label={strings.logo.newDialog} checked={choices.logo} help={strings.logo.newDialogHelp} onChange={(logo) => choose({ logo })} />}
            </div>
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={() => onOpenChange(false)}>{strings.cancel}</Button>
            <Button type="submit" disabled={busy || !measurer}>
              {uploadingPhotos ? t.uploadingPhotos : copying ? strings.logo.copying : busy ? t.working : t.submit}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
