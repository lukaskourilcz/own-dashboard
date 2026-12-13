"use client";

import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { ArrowLeft, ChevronLeft, ChevronRight, Copy, Download, FileArchive, Minus, Plus, Scissors, Share2, SquareSplitVertical, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useConfirmation } from "@/components/ui/confirmation-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SectionLabel } from "@/components/ui/page-header";
import { Textarea } from "@/components/ui/textarea";
import { useLang } from "@/lib/i18n";
import { textCarousels } from "@/lib/i18n/sections/text-carousels";
import { renderSlideBlob, slideFileName, fileStem } from "@/lib/text-carousels/canvas";
import { duplicateSlide, insertTextSlide, moveOverflow, moveSlide, removeSlide, resplitDeck, updateSlide } from "@/lib/text-carousels/deck";
import { ACCENT_LAYERS, type SlideWarning } from "@/lib/text-carousels/layout";
import { ACCENTS, BAND_POSITIONS, BODY_SIZE_MAX, BODY_SIZE_MIN, MAX_BODY_CHARS, MAX_SLIDES, slidePhoto, slideText, uploadPaths, type Carousel, type Deck, type Photo, type Slide, type TextSlide } from "@/lib/text-carousels/model";
import { zipStore } from "@/lib/text-carousels/zip";
import { cn } from "@/lib/utils";
import { CarouselCanvas, useSlideLayout } from "./carousel-canvas";
import { PhotoControl } from "./photo-control";
import type { CarouselStore } from "./use-carousel-store";
import type { StudioRenderer } from "./use-studio-renderer";

type SaveState = "saved" | "dirty" | "saving" | "failed";
const SAVE_DELAY_MS = 800;

function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function warningText(warning: SlideWarning, t: (typeof textCarousels)["en"]["editor"]): string {
  if (warning.kind === "empty") return t.warnings.empty;
  if (warning.kind === "shrunk") return t.warnings.shrunk(warning.size);
  if (warning.kind === "overflow") return t.warnings.overflow;
  return t.warnings.tooWide(warning.words.join(", "));
}

function Thumbnail({ slide, deck, renderer, index, total, selected, onSelect, label }: {
  slide: Slide; deck: Deck; renderer: StudioRenderer; index: number; total: number; selected: boolean; onSelect: () => void; label: string;
}) {
  const layout = useSlideLayout(slide, deck, renderer);
  return (
    <button
      type="button"
      role="tab"
      id={`carousel-tab-${slide.id}`}
      aria-selected={selected}
      aria-controls="carousel-slide-panel"
      tabIndex={selected ? 0 : -1}
      aria-label={label}
      onClick={onSelect}
      className={cn("relative shrink-0 rounded-md border-2 p-0.5 focus-ring", selected ? "border-primary" : "border-transparent hover:border-border-strong")}
    >
      <CarouselCanvas layout={layout} renderer={renderer} label="" width={72} decorative />
      <span aria-hidden="true" className="absolute left-1 top-1 rounded bg-surface-elevated/90 px-1 text-[10px] font-medium tabular-nums text-foreground">{index + 1}/{total}</span>
    </button>
  );
}

/**
 * Edits one carousel: the whole deck's photo, title shadow and text size; every slide's text, pull quote, band,
 * size and photo. Changes are saved on their own after a short pause. Downloads draw every slide again at full size.
 */
export function CarouselEditor({ carousel, store, renderer, onBack, notice }: {
  carousel: Carousel;
  store: CarouselStore;
  renderer: StudioRenderer;
  onBack: () => void;
  notice?: string | null;
}) {
  const { lang } = useLang();
  const strings = textCarousels[lang];
  const t = strings.editor;
  const confirm = useConfirmation();
  const fieldId = useId();
  const [title, setTitle] = useState(carousel.title);
  const [deck, setDeck] = useState<Deck>(carousel.deck);
  const [selectedId, setSelectedId] = useState(carousel.deck.slides[0]?.id ?? "");
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState(false);
  const [limitNotice, setLimitNotice] = useState(false);

  // Autosave: the latest values, one save at a time, and another pass when edits arrived during a save.
  const latest = useRef({ title, deck });
  const saving = useRef(false);
  const again = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const savedUploads = useRef(uploadPaths(carousel.deck));
  const sessionUploads = useRef(new Set<string>());
  const { save, discardUploads } = store;

  const flush = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (saving.current) {
      again.current = true;
      return;
    }
    saving.current = true;
    setSaveState("saving");
    try {
      do {
        again.current = false;
        const { title: name, deck: current } = latest.current;
        await save(carousel.id, name.trim().slice(0, 200), current);
        const used = uploadPaths(current);
        const orphaned = [...new Set([...savedUploads.current, ...sessionUploads.current])].filter((path) => !used.has(path));
        savedUploads.current = used;
        for (const path of orphaned) sessionUploads.current.delete(path);
        void discardUploads(orphaned);
      } while (again.current);
      setSaveState("saved");
    } catch {
      setSaveState("failed");
    } finally {
      saving.current = false;
    }
  }, [carousel.id, save, discardUploads]);

  useEffect(() => {
    // Unchanged values (the first render, or an effect run again by Strict Mode) are not an edit.
    if (title === latest.current.title && deck === latest.current.deck) return;
    latest.current = { title, deck };
    setSaveState((state) => (state === "saving" ? state : "dirty"));
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), SAVE_DELAY_MS);
  }, [title, deck, flush]);

  // Unsaved edits are saved when the editor closes, and the page warns before it is left with them.
  const pending = saveState === "dirty" || saveState === "saving" || saveState === "failed";
  const flushRef = useRef(flush);
  const pendingRef = useRef(pending);
  useEffect(() => {
    flushRef.current = flush;
    pendingRef.current = pending;
  });
  useEffect(() => () => { if (pendingRef.current) void flushRef.current(); }, []);
  useEffect(() => {
    if (!pending) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [pending]);

  const { ensure } = renderer;
  useEffect(() => {
    void ensure([deck.photo, ...deck.slides.map((slide) => slide.photo)]);
  }, [deck.photo, deck.slides, ensure]);

  const index = Math.max(0, deck.slides.findIndex((slide) => slide.id === selectedId));
  const slide = deck.slides[index];
  const layout = useSlideLayout(slide, deck, renderer);
  const measureFor = renderer.measureFor;

  const change = (next: Partial<Slide>) => setDeck((current) => updateSlide(current, slide.id, next));
  const choosePhoto = (photo: Photo | null) => {
    if (photo?.kind === "upload") sessionUploads.current.add(photo.path);
  };
  const withNew = (result: { deck: Deck; id: string | null }) => {
    if (!result.id) {
      setLimitNotice(true);
      return;
    }
    setLimitNotice(false);
    setDeck(result.deck);
    setSelectedId(result.id);
  };

  const exportAll = async (): Promise<Array<{ name: string; blob: Blob }> | null> => {
    if (!measureFor) return null;
    setExporting(true);
    setExportError(false);
    try {
      await ensure([deck.photo, ...deck.slides.map((item) => item.photo)]);
      const files: Array<{ name: string; blob: Blob }> = [];
      for (const [position, item] of deck.slides.entries()) files.push({ name: slideFileName(title || carousel.title, position), blob: await renderSlideBlob(item, deck, measureFor, renderer.photos) });
      return files;
    } catch {
      setExportError(true);
      return null;
    } finally {
      setExporting(false);
    }
  };

  const downloadZip = async () => {
    const files = await exportAll();
    if (!files) return;
    const entries = await Promise.all(files.map(async (file) => ({ name: file.name, data: new Uint8Array(await file.blob.arrayBuffer()) })));
    downloadBlob(new Blob([zipStore(entries) as BlobPart], { type: "application/zip" }), `${fileStem(title || carousel.title)}.zip`);
  };

  const downloadOne = async () => {
    if (!measureFor) return;
    setExportError(false);
    try {
      await ensure([slidePhoto(deck, slide)]);
      downloadBlob(await renderSlideBlob(slide, deck, measureFor, renderer.photos), slideFileName(title || carousel.title, index));
    } catch {
      setExportError(true);
    }
  };

  const canShare = typeof navigator !== "undefined" && typeof navigator.canShare === "function" && typeof File !== "undefined" && navigator.canShare({ files: [new File([""], "a.png", { type: "image/png" })] });
  const share = async () => {
    const files = await exportAll();
    if (!files) return;
    try {
      await navigator.share({ files: files.map((file) => new File([file.blob], file.name, { type: "image/png" })) });
    } catch (failure) {
      if (!(failure instanceof DOMException && failure.name === "AbortError")) setExportError(true);
    }
  };

  const resplit = async () => {
    if (!measureFor) return;
    const ok = await confirm({ title: t.resplitTitle, description: t.resplitBody, confirmLabel: t.resplitConfirm, cancelLabel: strings.cancel });
    if (!ok) return;
    const { deck: next } = resplitDeck(deck, measureFor);
    setDeck(next);
    setSelectedId(next.slides[0]?.id ?? "");
  };

  const onTabKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : event.key === "Home" ? -index : event.key === "End" ? deck.slides.length - 1 - index : 0;
    if (!step) return;
    event.preventDefault();
    const next = deck.slides[Math.min(deck.slides.length - 1, Math.max(0, index + step))];
    setSelectedId(next.id);
    document.getElementById(`carousel-tab-${next.id}`)?.focus();
  };

  const status = saveState === "saving" ? t.saving : saveState === "dirty" ? t.unsaved : saveState === "failed" ? t.saveFailed : t.saved;
  const warnings = layout?.warnings ?? [];
  const textSlide = slide.kind === "text" ? (slide as TextSlide) : null;
  const ownPhoto = slide.photo === undefined ? "inherit" : slide.photo === null ? "none" : "own";
  const label = (item: Slide, position: number) => t.slideLabel(position + 1, deck.slides.length, slideText(item).slice(0, 140));

  return (
    <div className="space-y-4" data-testid="carousel-editor">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-end">
          <Button variant="ghost" size="sm" onClick={onBack} className="self-start"><ArrowLeft aria-hidden="true" />{t.back}</Button>
          <div className="min-w-0 flex-1 space-y-1 sm:max-w-md">
            <Label htmlFor={`${fieldId}-name`}>{t.name}</Label>
            <Input id={`${fieldId}-name`} value={title} maxLength={200} onChange={(event) => setTitle(event.target.value)} />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span role="status" aria-live="polite" className={cn("text-xs", saveState === "failed" ? "text-destructive" : "text-foreground-muted")}>{status}</span>
          {saveState === "failed" && <Button variant="outline" size="sm" onClick={() => void flush()}>{t.retrySave}</Button>}
          <Button variant="outline" size="sm" disabled={!measureFor || exporting} onClick={() => void downloadZip()}><FileArchive aria-hidden="true" />{exporting ? t.exporting : t.downloadAll}</Button>
          {canShare && <Button variant="outline" size="sm" disabled={!measureFor || exporting} onClick={() => void share()}><Share2 aria-hidden="true" />{t.share}</Button>}
        </div>
      </div>

      {store.preview && <p className="text-xs text-foreground-muted">{t.preview}</p>}
      {notice && <p role="alert" className="text-sm text-warning">{notice}</p>}
      {exportError && <p role="alert" className="text-sm text-destructive">{t.exportFailed}</p>}
      {renderer.status === "loading" && <p role="status" className="text-sm text-foreground-muted">{t.fonts}</p>}
      {renderer.status === "failed" && <p role="alert" className="text-sm text-destructive">{t.fontsFailed}</p>}

      <div role="tablist" aria-label={t.slideList} aria-orientation="horizontal" className="flex gap-1.5 overflow-x-auto pb-1" onKeyDown={onTabKey}>
        {deck.slides.map((item, position) => (
          <Thumbnail key={item.id} slide={item} deck={deck} renderer={renderer} index={position} total={deck.slides.length} selected={item.id === slide.id} onSelect={() => setSelectedId(item.id)} label={label(item, position)} />
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] 2xl:grid-cols-[minmax(0,28rem)_minmax(0,1fr)]">
        <div id="carousel-slide-panel" role="tabpanel" aria-labelledby={`carousel-tab-${slide.id}`} className="space-y-2 lg:sticky lg:top-0 lg:self-start">
          <div className="mx-auto w-full max-w-[28rem]">
            <CarouselCanvas layout={layout} renderer={renderer} label={label(slide, index)} />
          </div>
          <div className="flex flex-wrap justify-center gap-1">
            <Button variant="ghost" size="icon-sm" aria-label={t.moveLeft} disabled={index === 0} onClick={() => setDeck((current) => moveSlide(current, slide.id, -1))}><ChevronLeft aria-hidden="true" /></Button>
            <Button variant="ghost" size="icon-sm" aria-label={t.moveRight} disabled={index === deck.slides.length - 1} onClick={() => setDeck((current) => moveSlide(current, slide.id, 1))}><ChevronRight aria-hidden="true" /></Button>
            <Button variant="ghost" size="sm" onClick={() => withNew(insertTextSlide(deck, slide.id))}><Plus aria-hidden="true" />{t.addSlide}</Button>
            <Button variant="ghost" size="sm" onClick={() => withNew(duplicateSlide(deck, slide.id))}><Copy aria-hidden="true" />{t.duplicate}</Button>
            <Button variant="ghost" size="sm" disabled={!measureFor} onClick={() => void downloadOne()}><Download aria-hidden="true" />{t.downloadSlide}</Button>
            <Button variant="ghost" size="sm" disabled={deck.slides.length <= 1} onClick={() => { const next = deck.slides[index + 1] ?? deck.slides[index - 1]; setDeck((current) => removeSlide(current, slide.id)); if (next) setSelectedId(next.id); }}><Trash2 aria-hidden="true" />{t.remove}</Button>
          </div>
          {limitNotice && <p role="status" className="text-center text-xs text-foreground-muted">{t.full} ({MAX_SLIDES})</p>}
        </div>

        <div className="space-y-4">
          <Card>
            <CardContent className="space-y-3 pt-4">
              {warnings.length > 0 && (
                <ul className="space-y-1 text-sm" aria-live="polite">
                  {warnings.map((warning, position) => <li key={position} className={warning.kind === "overflow" ? "text-destructive" : "text-foreground-muted"}>{warningText(warning, t)}</li>)}
                </ul>
              )}
              {textSlide && measureFor && warnings.some((warning) => warning.kind === "overflow" || warning.kind === "shrunk") && (
                <Button variant="outline" size="sm" onClick={() => setDeck((current) => moveOverflow(current, slide.id, measureFor))}><Scissors aria-hidden="true" />{t.moveOverflow}</Button>
              )}
              {slide.kind === "cover" ? (
                <>
                  <div className="space-y-1">
                    <Label htmlFor={`${fieldId}-title`}>{t.titleLabel}</Label>
                    <Input id={`${fieldId}-title`} value={slide.title} maxLength={80} onChange={(event) => change({ title: event.target.value })} />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`${fieldId}-subtitle`}>{t.subtitleLabel}</Label>
                    <Input id={`${fieldId}-subtitle`} value={slide.subtitle} maxLength={80} onChange={(event) => change({ subtitle: event.target.value })} />
                  </div>
                </>
              ) : textSlide ? (
                <>
                  <div className="space-y-1">
                    <Label htmlFor={`${fieldId}-body`}>{t.bodyLabel}</Label>
                    <Textarea id={`${fieldId}-body`} value={textSlide.body} maxLength={MAX_BODY_CHARS} rows={12} className="min-h-[14rem] resize-y" aria-describedby={`${fieldId}-body-help`} onChange={(event) => change({ body: event.target.value })} />
                    <p id={`${fieldId}-body-help`} className="text-xs text-foreground-muted">{t.bodyHelp}</p>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`${fieldId}-quote`}>{t.quoteLabel}</Label>
                    <Input id={`${fieldId}-quote`} value={textSlide.quote} maxLength={200} aria-describedby={`${fieldId}-quote-help`} onChange={(event) => change({ quote: event.target.value })} />
                    <p id={`${fieldId}-quote-help`} className="text-xs text-foreground-muted">{t.quoteHelp}</p>
                  </div>
                  <div className="flex flex-wrap gap-x-6 gap-y-3">
                    <fieldset className="space-y-1">
                      <legend className="text-xs font-medium text-foreground-muted">{t.slideSize}</legend>
                      <div className="flex items-center gap-1">
                        <Button variant={textSlide.size === null ? "default" : "outline"} size="sm" aria-pressed={textSlide.size === null} onClick={() => change({ size: null })}>{t.sizeAuto}</Button>
                        <Button variant="outline" size="icon-sm" aria-label={t.smaller} onClick={() => change({ size: Math.max(BODY_SIZE_MIN, (textSlide.size ?? deck.bodySize) - 1) })}><Minus aria-hidden="true" /></Button>
                        <span className="min-w-12 text-center text-xs tabular-nums">{t.sizeFixed(textSlide.size ?? deck.bodySize)}</span>
                        <Button variant="outline" size="icon-sm" aria-label={t.larger} onClick={() => change({ size: Math.min(BODY_SIZE_MAX, (textSlide.size ?? deck.bodySize) + 1) })}><Plus aria-hidden="true" /></Button>
                      </div>
                    </fieldset>
                    <fieldset className="space-y-1">
                      <legend className="text-xs font-medium text-foreground-muted">{t.band}</legend>
                      <div className="flex gap-1">
                        {BAND_POSITIONS.map((position) => (
                          <Button key={position} variant={textSlide.band === position ? "default" : "outline"} size="sm" aria-pressed={textSlide.band === position} onClick={() => change({ band: position })}>{t.bands[position]}</Button>
                        ))}
                      </div>
                    </fieldset>
                  </div>
                </>
              ) : null}
              <fieldset className="space-y-2">
                <legend className="text-xs font-medium text-foreground-muted">{t.slidePhoto}</legend>
                <div className="flex flex-wrap gap-1">
                  <Button variant={ownPhoto === "inherit" ? "default" : "outline"} size="sm" aria-pressed={ownPhoto === "inherit"} onClick={() => change({ photo: undefined })}>{t.photoInherit}</Button>
                  <Button variant={ownPhoto === "own" ? "default" : "outline"} size="sm" aria-pressed={ownPhoto === "own"} onClick={() => { if (ownPhoto !== "own") change({ photo: deck.photo ?? null }); }}>{t.photoOwn}</Button>
                  <Button variant={ownPhoto === "none" ? "default" : "outline"} size="sm" aria-pressed={ownPhoto === "none"} onClick={() => change({ photo: null })}>{t.photoNone}</Button>
                </div>
                {ownPhoto === "own" && (
                  <PhotoControl photo={slide.photo ?? null} removable={false} store={store} renderer={renderer} carouselId={carousel.id} onChange={(photo) => { choosePhoto(photo); change({ photo: photo ?? null }); }} />
                )}
              </fieldset>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="space-y-4 pt-4">
              <SectionLabel>{t.deckSettings}</SectionLabel>
              <fieldset className="space-y-2">
                <legend className="text-xs font-medium text-foreground-muted">{t.deckPhoto}</legend>
                <PhotoControl photo={deck.photo} store={store} renderer={renderer} carouselId={carousel.id} onChange={(photo) => { choosePhoto(photo); setDeck((current) => ({ ...current, photo })); }} />
              </fieldset>
              <div className="flex flex-wrap gap-x-6 gap-y-3">
                <fieldset className="space-y-1">
                  <legend className="text-xs font-medium text-foreground-muted">{t.accent}</legend>
                  <div className="flex gap-1">
                    {ACCENTS.map((accent) => (
                      <button
                        key={accent}
                        type="button"
                        aria-pressed={deck.accent === accent}
                        aria-label={t.accents[accent]}
                        title={t.accents[accent]}
                        onClick={() => setDeck((current) => ({ ...current, accent }))}
                        className={cn("flex size-11 items-center justify-center rounded-md border-2 focus-ring md:size-8", deck.accent === accent ? "border-primary" : "border-border")}
                      >
                        <span aria-hidden="true" className="size-5 rounded-sm" style={{ background: `linear-gradient(135deg, ${ACCENT_LAYERS[accent][0]} 0 33%, ${ACCENT_LAYERS[accent][1]} 33% 66%, ${ACCENT_LAYERS[accent][2]} 66%)` }} />
                      </button>
                    ))}
                  </div>
                </fieldset>
                <fieldset className="space-y-1">
                  <legend className="text-xs font-medium text-foreground-muted">{t.bodySize}</legend>
                  <div className="flex items-center gap-1">
                    <Button variant="outline" size="icon-sm" aria-label={t.smaller} disabled={deck.bodySize <= BODY_SIZE_MIN} onClick={() => setDeck((current) => ({ ...current, bodySize: Math.max(BODY_SIZE_MIN, current.bodySize - 1) }))}><Minus aria-hidden="true" /></Button>
                    <span className="min-w-12 text-center text-xs tabular-nums">{t.sizeFixed(deck.bodySize)}</span>
                    <Button variant="outline" size="icon-sm" aria-label={t.larger} disabled={deck.bodySize >= BODY_SIZE_MAX} onClick={() => setDeck((current) => ({ ...current, bodySize: Math.min(BODY_SIZE_MAX, current.bodySize + 1) }))}><Plus aria-hidden="true" /></Button>
                  </div>
                </fieldset>
              </div>
              <Button variant="outline" size="sm" disabled={!measureFor} onClick={() => void resplit()}><SquareSplitVertical aria-hidden="true" />{t.resplit}</Button>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
