"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { AlertTriangle, Check, CheckCircle2, ClipboardCopy, Download, EyeOff, Info, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import type { textCarousels } from "@/lib/i18n/sections/text-carousels";
import { archiveName, eitherPhoto, logoContrastWarning, photoKey, renderSlideBlob, slideFileName, type ExportType } from "@/lib/text-carousels/canvas";
import { closingPictures, pictureKey, shownPhoto, slideImages, slidesMissingLogo, slidesMissingPicture } from "@/lib/text-carousels/closing";
import { showsLogo } from "@/lib/text-carousels/logo";
import { layoutSlide, type SlidePosition } from "@/lib/text-carousels/layout";
import { CAPTION_MAX, instantPhotos, SLIDE_WIDTH, slideHeight, THREADS_CAPTION_MAX, type Deck, type Slide } from "@/lib/text-carousels/model";
import { holdsEveryVisible, scopeSlideIds, slideNumbers, slidesMissingInstant, slidesMissingPhoto, togglePicked, type SlideScope } from "@/lib/text-carousels/photo-edits";
import { zipStore } from "@/lib/text-carousels/zip";
import { cn } from "@/lib/utils";
import { CarouselCanvas, useSlideLayout } from "./carousel-canvas";
import { Choice } from "./style-controls";
import { warningLevel, warningText } from "./slide-issues";
import { slidePositions } from "./slide-strip";
import type { StudioRenderer } from "./use-studio-renderer";
import { useReturnFocus } from "@/lib/use-return-focus";

type Strings = (typeof textCarousels)["en"];
export type ExportScope = SlideScope;
const TYPE_KEY = "ods.text-carousels.export-type";
/** Width of a slide in the picker, in CSS pixels. */
const PICK_WIDTH = 56;

export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function hashtagCount(caption: string): number {
  return caption.match(/(^|\s)#[\p{L}\p{N}_]+/gu)?.length ?? 0;
}

function savedType(): ExportType {
  if (typeof window === "undefined") return "png";
  try {
    return window.localStorage.getItem(TYPE_KEY) === "jpeg" ? "jpeg" : "png";
  } catch {
    return "png";
  }
}

type Issue = { level: "error" | "info"; text: string; slideId?: string };
type Action = "download" | "share" | "copy";
/** Why no picture came out; `again` is the action "Try again" repeats. */
type Failure = { text: string; again: Action | null };

/**
 * Whether a slide draws something that did not load: its photo, a cover or logo of a closing slide, the photo of
 * an instant frame, or the carousel's logo where the slide shows it.
 */
function failedPicture(deck: Deck, slide: Slide, failed: ReadonlySet<string>): { photo: boolean; picture: boolean; instant: boolean; logo: boolean } {
  const photo = shownPhoto(deck, slide);
  return {
    photo: photo !== null && failed.has(photoKey(photo)),
    picture: closingPictures(slide).some((picture) => failed.has(pictureKey(picture))),
    instant: instantPhotos(slide).some((framed) => failed.has(photoKey(framed))),
    logo: Boolean(deck.logo && showsLogo(deck, slide) && failed.has(pictureKey(deck.logo.picture))),
  };
}

const stuck = (failed: ReturnType<typeof failedPicture>) => failed.photo || failed.picture || failed.instant || failed.logo;

/**
 * What to fix before posting: a photo, cover, logo or instant photo that did not load, slides that overflow or are
 * empty, a closing slide without covers, a slide left without a photo, a logo hard to see, caption limits. A slide carries the number it has
 * in the strip, the pager and Find (hidden slides counted), so "Slide 4" is the fourth thumbnail.
 */
export function checkDeck(deck: Deck, slides: Slide[], renderer: Pick<StudioRenderer, "measureFor" | "fontsReady" | "failedPhotos" | "photos" | "thumbs">, t: Strings): Issue[] {
  const issues: Issue[] = [];
  const positions = slidePositions(deck);
  const numbers = slideNumbers(deck);
  // The closing slide's background is its own choice, so it neither counts as a slide with a photo nor is told it has none.
  const withPhoto = deck.slides.filter((slide) => !slide.hidden && slide.kind !== "closing" && shownPhoto(deck, slide)).length;
  // Text is measured only once its faces are in; a missing photo is known without them.
  const measureFor = renderer.measureFor && renderer.fontsReady(deck) ? renderer.measureFor : null;
  // A slide that was never opened has only the small copies of its photos, so the logo is judged on those.
  const previewPhotos = eitherPhoto(renderer.photos, renderer.thumbs);
  for (const slide of slides) {
    const number = numbers.get(slide.id) ?? 0;
    const photo = shownPhoto(deck, slide);
    const failed = failedPicture(deck, slide, renderer.failedPhotos);
    if (failed.photo) issues.push({ level: "error", text: t.exporter.checkSlide(number, t.exporter.photoFailed), slideId: slide.id });
    if (failed.picture) issues.push({ level: "error", text: t.exporter.checkSlide(number, t.closing.pictureFailed), slideId: slide.id });
    if (failed.instant) issues.push({ level: "error", text: t.exporter.checkSlide(number, t.instants.photoFailed), slideId: slide.id });
    if (failed.logo) issues.push({ level: "error", text: t.exporter.checkSlide(number, t.logo.failed), slideId: slide.id });
    if (!measureFor) continue;
    const layout = layoutSlide(slide, deck, measureFor, positions.get(slide.id));
    // A logo hard to see over the photo is only information: the owner may want it faint.
    const contrast = logoContrastWarning(layout, previewPhotos);
    for (const warning of contrast ? [...layout.warnings, contrast] : layout.warnings) {
      issues.push({ level: warningLevel(warning), text: t.exporter.checkSlide(number, warningText(warning, t.editor)), slideId: slide.id });
    }
    if (withPhoto > 0 && !photo && slide.kind !== "closing") issues.push({ level: "info", text: t.exporter.checkSlide(number, t.exporter.noPhoto), slideId: slide.id });
  }
  if (deck.caption.length > CAPTION_MAX) issues.push({ level: "error", text: t.exporter.captionLong });
  else if (deck.caption.length > THREADS_CAPTION_MAX) issues.push({ level: "info", text: t.exporter.captionThreads });
  if (hashtagCount(deck.caption) > 30) issues.push({ level: "error", text: t.exporter.hashtags });
  return issues;
}

/** One slide of the download dialog's picker: a small picture that ticks or unticks the slide. */
function PickThumb({ slide, deck, renderer, position, number, picked, tabStop, onToggle, onFocus, t }: {
  slide: Slide;
  deck: Deck;
  renderer: StudioRenderer;
  position: SlidePosition | undefined;
  /** The slide's number in the strip. */
  number: number;
  picked: boolean;
  /** Whether Tab stops here; the arrow keys reach the other slides. */
  tabStop: boolean;
  onToggle: () => void;
  onFocus: () => void;
  t: Strings;
}) {
  const layout = useSlideLayout(slide, deck, renderer, position);
  const hidden = Boolean(slide.hidden);
  return (
    <button
      type="button"
      aria-pressed={picked}
      aria-label={hidden ? t.exporter.pickHidden(number) : t.exporter.pickSlide(number)}
      disabled={hidden}
      tabIndex={tabStop ? 0 : -1}
      onClick={onToggle}
      onFocus={onFocus}
      className={cn("relative block rounded-md border-2 p-0.5 focus-ring disabled:cursor-not-allowed", picked ? "border-primary" : "border-border hover:border-border-strong", hidden && "opacity-50")}
    >
      <CarouselCanvas layout={layout} renderer={renderer} label="" width={PICK_WIDTH} format={deck.format} decorative tier="thumb" />
      <span aria-hidden="true" className="pointer-events-none absolute left-1 top-1 flex items-center rounded bg-surface-elevated/90 px-1 text-[10px] font-medium tabular-nums text-foreground">
        {hidden ? <EyeOff className="size-3" /> : number}
      </span>
      {picked && (
        <span aria-hidden="true" className="pointer-events-none absolute right-1 top-1 flex size-4 items-center justify-center rounded-full bg-primary text-primary-foreground">
          <Check className="size-3" strokeWidth={3} />
        </span>
      )}
    </button>
  );
}

/**
 * Downloads the whole carousel, the ticked slides or the slide being edited, as PNG or JPG; one slide comes as a
 * picture, several as a ZIP with the files numbered in posting order. The three buttons are quick choices; the
 * small pictures under them tick single slides. Lists what to fix before posting; a slide's line opens that
 * slide. Mounted afresh each time it opens, so it starts from `initialScope`.
 */
export function ExportDialog({ open, onOpenChange, deck, name, activeId, selected, renderer, initialScope, onJump, t }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  deck: Deck;
  name: string;
  activeId: string;
  selected: ReadonlySet<string>;
  renderer: StudioRenderer;
  initialScope: ExportScope;
  onJump: (slideId: string) => void;
  t: Strings;
}) {
  // Focus goes back to what opened the dialog, unless a jump to a slide has taken it in the meantime.
  const returnFocus = useReturnFocus(open);
  const returnFocusIfLost = (event: Event) => {
    if (!document.activeElement || document.activeElement === document.body) returnFocus(event);
  };
  const e = t.exporter;
  // The three buttons fill `picked`; ticking a thumbnail by hand leaves no button pressed.
  const [scope, setScope] = useState<ExportScope | "custom">(initialScope);
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set(scopeSlideIds(deck, initialScope, activeId, selected)));
  /** The slide of the picker that Tab stops at: the one focused last. */
  const [cursor, setCursor] = useState<string | null>(null);
  const [type, setType] = useState<ExportType>(savedType);
  const [withCaption, setWithCaption] = useState(true);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [copied, setCopied] = useState(false);
  /** Pictures drawn for sharing and what they were drawn from; they are offered only while that still holds. */
  const [shareable, setShareable] = useState<{ key: string; files: File[] } | null>(null);
  const shareButton = useRef<HTMLButtonElement>(null);
  const cancelled = useRef(false);
  /** Ends the wait for fonts and photos when Stop is pressed; the loads go on in the background. */
  const stopWaiting = useRef<() => void>(() => undefined);

  // Kept between renders, so the chosen slides and their check are not worked out again on every progress tick.
  const visible = useMemo(() => deck.slides.filter((slide) => !slide.hidden), [deck.slides]);
  const chosen = useMemo(() => deck.slides.filter((slide) => picked.has(slide.id)), [deck.slides, picked]);
  const positions = useMemo(() => slidePositions(deck), [deck]);
  const hiddenCount = deck.slides.filter((slide) => slide.hidden && (scope === "all" || (scope === "selected" && selected.has(slide.id)))).length;
  const chooseScope = (next: ExportScope) => {
    setScope(next);
    setPicked(new Set(scopeSlideIds(deck, next, activeId, selected)));
  };
  const toggle = (slideId: string) => {
    setScope("custom");
    setPicked((current) => togglePicked(deck, current, slideId));
  };
  // The picker is one stop for Tab, however many slides it holds; the arrow keys, Home and End move inside it.
  const tabStop = visible.some((slide) => slide.id === cursor) ? cursor : visible[0]?.id;
  const onPickKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 0;
    if (!step && event.key !== "Home" && event.key !== "End") return;
    const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")];
    const at = buttons.findIndex((button) => button === document.activeElement);
    if (at < 0) return;
    event.preventDefault();
    const to = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1 : Math.min(buttons.length - 1, Math.max(0, at + step));
    buttons[to].focus();
  };
  const issues = useMemo(() => (open ? checkDeck(deck, chosen, renderer, t) : []), [open, deck, chosen, renderer, t]);
  const blocking = issues.some((issue) => issue.level === "error");
  // A photo, cover, logo or instant photo that did not load cannot be downloaded "anyway": the press tries it
  // again and stops if it fails.
  const photoStuck = chosen.some((slide) => stuck(failedPicture(deck, slide, renderer.failedPhotos)));
  const caption = deck.caption.trim();
  const zipped = chosen.length > 1 || (withCaption && caption.length > 0 && chosen.length > 0 && scope !== "current");
  const canShare = typeof navigator !== "undefined" && typeof navigator.canShare === "function" && typeof File !== "undefined" && navigator.canShare({ files: [new File([""], "a.png", { type: "image/png" })] });
  const canCopy = typeof window !== "undefined" && "ClipboardItem" in window && typeof navigator.clipboard?.write === "function";
  const shareKey = `${type}:${chosen.map((slide) => slide.id).join(",")}`;
  const readyToShare = shareable?.key === shareKey ? shareable.files : null;

  // The second press of sharing is one key away: the button that hands the pictures over takes the focus.
  useEffect(() => {
    if (shareable) shareButton.current?.focus();
  }, [shareable]);

  const chooseType = (next: ExportType) => {
    setType(next);
    try {
      window.localStorage.setItem(TYPE_KEY, next);
    } catch {
      // A browser that blocks storage just forgets the choice.
    }
  };

  /**
   * Draws the chosen slides at full size, one at a time, so the progress shows and Stop works between slides.
   * Stops before drawing when a photo, cover, logo or instant photo did not load: a slide never comes out with the
   * dark ground, an empty box or an empty frame in its place.
   */
  const render = async (as: ExportType, action: Action): Promise<Array<{ name: string; blob: Blob }> | null> => {
    const measureFor = renderer.measureFor;
    if (!measureFor || !chosen.length) return null;
    cancelled.current = false;
    setFailure(null);
    setCopied(false);
    setProgress({ done: 0, total: chosen.length });
    try {
      // The owner asked for the pictures, so a photo that failed a moment ago is tried again at once.
      const loaded = renderer.ensureFonts(deck).then(() => (renderer.retry ?? renderer.ensure)(chosen.flatMap((slide) => slideImages(deck, slide))));
      // A photo that never arrives must not hold the dialog: Stop ends the wait.
      const stopped = new Promise<void>((resolve) => { stopWaiting.current = resolve; });
      await Promise.race([loaded, stopped]);
      if (cancelled.current) {
        // What still loads lands in the cache for the next download; a load that fails then has no one to tell.
        loaded.catch(() => undefined);
        return null;
      }
      // A closing slide with a generated or plain background does not draw its photo, so that photo is not waited for.
      const missing = slidesMissingPhoto(deck, chosen.filter((slide) => shownPhoto(deck, slide)), renderer.photos);
      const numbers = slideNumbers(deck);
      if (missing.length) {
        setFailure({ text: e.photosMissing(missing.map((slide) => numbers.get(slide.id) ?? 0)), again: action });
        return null;
      }
      const missingPictures = slidesMissingPicture(chosen, renderer.photos);
      if (missingPictures.length) {
        setFailure({ text: t.closing.picturesMissing(missingPictures.map((slide) => numbers.get(slide.id) ?? 0)), again: action });
        return null;
      }
      const missingInstants = slidesMissingInstant(chosen, renderer.photos);
      if (missingInstants.length) {
        setFailure({ text: t.instants.photosMissing(missingInstants.map((slide) => numbers.get(slide.id) ?? 0)), again: action });
        return null;
      }
      const missingLogo = slidesMissingLogo(deck, chosen, renderer.photos);
      if (missingLogo.length) {
        setFailure({ text: t.logo.missing(missingLogo.map((slide) => numbers.get(slide.id) ?? 0)), again: action });
        return null;
      }
      const files: Array<{ name: string; blob: Blob }> = [];
      for (const slide of chosen) {
        if (cancelled.current) return null;
        const position: SlidePosition | undefined = positions.get(slide.id);
        const number = position?.index ?? deck.slides.indexOf(slide);
        files.push({ name: slideFileName(name, number, as), blob: await renderSlideBlob(slide, deck, measureFor, renderer.photos, position, as) });
        setProgress({ done: files.length, total: chosen.length });
        // Lets the progress paint before the next slide is drawn.
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
      return files;
    } catch {
      setFailure({ text: t.editor.exportFailed, again: null });
      return null;
    } finally {
      setProgress(null);
    }
  };

  const download = async () => {
    const files = await render(type, "download");
    if (!files) return;
    if (!zipped) {
      downloadBlob(files[0].blob, files[0].name);
      onOpenChange(false);
      return;
    }
    const entries = await Promise.all(files.map(async (file) => ({ name: file.name, data: new Uint8Array(await file.blob.arrayBuffer()) })));
    if (withCaption && caption) entries.push({ name: e.captionFile, data: new TextEncoder().encode(`${deck.caption}\n`) });
    downloadBlob(new Blob([zipStore(entries) as BlobPart], { type: "application/zip" }), archiveName(name, files.length, holdsEveryVisible(deck, picked)));
    onOpenChange(false);
  };

  /**
   * Sharing takes two presses. A browser opens its share sheet only straight from a click, and drawing the slides
   * takes longer than a click lasts: the first press draws the pictures, the second one hands them over.
   */
  const prepareShare = async () => {
    const key = shareKey;
    const files = await render(type, "share");
    if (!files) return;
    setShareable({ key, files: files.map((file) => new File([file.blob], file.name, { type: type === "jpeg" ? "image/jpeg" : "image/png" })) });
  };
  const share = () => {
    if (!readyToShare) return;
    setFailure(null);
    navigator.share({ files: readyToShare }).catch((reason: unknown) => {
      // Closing the share sheet without sharing is not a failure.
      if (!(reason instanceof DOMException && reason.name === "AbortError")) setFailure({ text: t.editor.exportFailed, again: null });
    });
  };

  /**
   * The clipboard item is made inside the click and holds a promise of the picture: Safari refuses a clipboard
   * write that starts after an await.
   */
  const copy = () => {
    let drawn = false;
    const picture = render("png", "copy").then((files) => {
      if (!files?.[0]) throw new Error("no-picture");
      drawn = true;
      return files[0].blob;
    });
    // A stop or a missing photo is reported by `render` itself.
    picture.catch(() => undefined);
    let written: Promise<void>;
    try {
      written = navigator.clipboard.write([new ClipboardItem({ "image/png": picture })]);
    } catch {
      // A browser whose clipboard item takes only a finished picture.
      written = picture.then((blob) => navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]));
    }
    written.then(() => setCopied(true), () => { if (drawn) setFailure({ text: t.editor.exportFailed, again: null }); });
  };
  const run = (action: Action) => {
    if (action === "download") void download();
    else if (action === "share") void prepareShare();
    else copy();
  };

  const busy = progress !== null;
  const scopes: ExportScope[] = ["all", "selected", "current"];
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!busy) onOpenChange(next); }}>
      <DialogContent className="max-w-lg" data-testid="carousel-export-dialog" onCloseAutoFocus={returnFocusIfLost}>
        <DialogHeader>
          <DialogTitle>{e.title}</DialogTitle>
          <DialogDescription className="sr-only">{e.which}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <fieldset>
            <legend className="mb-1 text-xs font-medium text-foreground-muted">{e.which}</legend>
            <div className="flex flex-wrap gap-1">
              {scopes.map((option) => (
                <Button
                  key={option}
                  type="button"
                  size="sm"
                  variant={scope === option ? "default" : "outline"}
                  aria-pressed={scope === option}
                  disabled={option === "selected" && selected.size === 0}
                  onClick={() => chooseScope(option)}
                >
                  {option === "all" ? e.all(visible.length) : option === "selected" ? e.selected(visible.filter((slide) => selected.has(slide.id)).length) : e.current}
                </Button>
              ))}
            </div>
            <div role="toolbar" aria-label={e.pick} className="mt-2 flex flex-wrap gap-1.5" onKeyDown={onPickKey}>
              {deck.slides.map((slide, index) => (
                <PickThumb
                  key={slide.id}
                  slide={slide}
                  deck={deck}
                  renderer={renderer}
                  position={positions.get(slide.id)}
                  number={index + 1}
                  picked={picked.has(slide.id)}
                  tabStop={slide.id === tabStop}
                  onToggle={() => toggle(slide.id)}
                  onFocus={() => setCursor(slide.id)}
                  t={t}
                />
              ))}
            </div>
            {hiddenCount > 0 && <p className="mt-1 text-xs text-foreground-muted">{e.hiddenSkipped(hiddenCount)}</p>}
          </fieldset>
          <Choice legend={e.type} options={["png", "jpeg"] as const} value={type} labels={e.types} onChange={chooseType} />
          {caption && scope !== "current" && (
            <div className="flex items-center gap-2">
              <Checkbox id="carousel-export-caption" className="size-6" checked={withCaption} onCheckedChange={(value) => setWithCaption(value === true)} />
              <Label htmlFor="carousel-export-caption">{e.caption}</Label>
            </div>
          )}
          <section aria-labelledby="carousel-export-check" className="space-y-1.5 rounded-md border border-border bg-surface-inset/60 p-3">
            <h3 id="carousel-export-check" className="text-xs font-semibold text-foreground">{e.check}</h3>
            {issues.length === 0 ? (
              <p className="flex items-center gap-1.5 text-xs text-success"><CheckCircle2 aria-hidden="true" className="size-4" />{e.checkOk}</p>
            ) : (
              <ul className="max-h-40 space-y-1 overflow-y-auto text-xs">
                {issues.map((issue, index) => (
                  <li key={index} className={issue.level === "error" ? "flex gap-1.5 text-destructive" : "flex gap-1.5 text-foreground-muted"}>
                    {issue.level === "error" ? <AlertTriangle aria-hidden="true" className="mt-px size-3.5 shrink-0" /> : <Info aria-hidden="true" className="mt-px size-3.5 shrink-0" />}
                    {issue.slideId ? (
                      <button type="button" className="min-h-6 rounded text-left underline decoration-dotted underline-offset-2 hover:decoration-solid focus-ring" onClick={() => onJump(issue.slideId!)}>{issue.text}</button>
                    ) : (
                      <span>{issue.text}</span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
          {chosen.length === 0 ? (
            <p role="status" className="text-sm text-foreground-muted">{e.nothing}</p>
          ) : (
            <p className="text-xs tabular-nums text-foreground-muted" data-testid="carousel-export-summary">{e.summary(chosen.length, type === "jpeg" ? "JPG" : "PNG", `${SLIDE_WIDTH} × ${slideHeight(deck)}`, zipped)}</p>
          )}
          {progress && <p role="status" className="text-sm tabular-nums text-foreground-muted">{e.progress(Math.min(progress.total, progress.done + 1), progress.total)}</p>}
          {failure && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <p role="alert" className="text-sm text-destructive">{failure.text}</p>
              {failure.again && <Button variant="outline" size="sm" onClick={() => run(failure.again!)}>{e.tryAgain}</Button>}
            </div>
          )}
          {copied && <p role="status" className="text-sm text-success">{e.copied}</p>}
          {readyToShare && !busy && <p role="status" className="text-sm text-foreground-muted">{e.shareHelp}</p>}
        </div>
        <DialogFooter className="flex-wrap gap-2">
          {busy ? (
            <Button variant="outline" onClick={() => { cancelled.current = true; stopWaiting.current(); }}>{e.cancel}</Button>
          ) : (
            <>
              {canCopy && chosen.length === 1 && <Button variant="outline" disabled={!renderer.measureFor} onClick={copy}><ClipboardCopy aria-hidden="true" />{e.copy}</Button>}
              {canShare && (readyToShare ? (
                <Button ref={shareButton} variant="outline" onClick={share}><Share2 aria-hidden="true" />{e.shareReady(readyToShare.length)}</Button>
              ) : (
                <Button variant="outline" disabled={!renderer.measureFor || !chosen.length} onClick={() => void prepareShare()}><Share2 aria-hidden="true" />{e.share}</Button>
              ))}
              <Button disabled={!renderer.measureFor || !chosen.length} onClick={() => void download()}><Download aria-hidden="true" />{blocking && !photoStuck ? e.downloadAnyway : e.download}</Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
