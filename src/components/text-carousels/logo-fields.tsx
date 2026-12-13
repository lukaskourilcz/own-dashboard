"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ArrowDown, ArrowDownLeft, ArrowDownRight, ArrowDownToLine, ArrowUp, ArrowUpLeft, ArrowUpRight, Heading, ImagePlus, Replace, Trash2, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tooltip } from "@/components/ui/tooltip";
import type { textCarousels } from "@/lib/i18n/sections/text-carousels";
import { inkedCopy, type PhotoImage } from "@/lib/text-carousels/canvas";
import { NEAR_BLACK, WHITE } from "@/lib/text-carousels/color";
import { deckLogoBox, largestLogoSize, newDeckLogo, newestLogo, showsLogo, withLogoPicture } from "@/lib/text-carousels/logo";
import { LOGO_INKS, LOGO_SIZE_MIN, LOGO_SIZE_STEP, pictureKey, picturePhoto, type Deck, type LogoInk, type LogoKind, type LogoPlace, type Photo, type Picture, type Slide } from "@/lib/text-carousels/model";
import { copyLogo, LOGO_PLACES, removeLogo, setLogoInk, setLogoSpot, setSlideLogo } from "./logo-actions";
import { LOGO_ACCEPT, NOT_IMAGE, prepareLogo, type PreparedLogo, type PreparedPicture } from "./picture-upload";
import { Choice, Legend, RangeField, SwitchField } from "./style-controls";
import type { CarouselStore } from "./use-carousel-store";
import type { StudioRenderer } from "./use-studio-renderer";

type Strings = (typeof textCarousels)["en"];
/** What Auto draws on the open slide; null when that slide does not show the logo or nothing can be read yet. */
export type AutoPick = "white" | "black" | null;
type Prepared = PreparedPicture & { mono: boolean };
type Busy = "preparing" | "uploading" | "copying";
/** A logo whose plain background was taken away, waiting for the owner to check it before it is uploaded. */
type Draft = { cut: Prepared; original: Prepared; cutUrl: string; originalUrl: string };

/** The grounds the logo is shown on: the slide's dark band colour and a light paper colour. */
const DARK = "#24222f";
const LIGHT = "#f5efe6";
/** How tall a swatch's canvas is drawn, in device pixels: twice its 48 px on screen. */
const SWATCH_HEIGHT = 96;
const KINDS: readonly LogoKind[] = ["cover", "text", "closing"];
const PLACE_ICONS: Record<LogoPlace, LucideIcon> = {
  "top-left": ArrowUpLeft,
  "top-center": ArrowUp,
  "top-right": ArrowUpRight,
  "above-title": Heading,
  "bottom-left": ArrowDownLeft,
  "bottom-center": ArrowDown,
  "bottom-right": ArrowDownRight,
  "under-shops": ArrowDownToLine,
};

/** The stored shape of an uploaded logo. A logo that kept its background has no `alpha` key. */
function toPicture(path: string, prepared: PreparedPicture): Picture {
  return { path, width: prepared.width, height: prepared.height, ...(prepared.alpha ? { alpha: true } : {}) };
}

/**
 * The flat colour a logo takes on one ground, as the slide draws it; null for its own colours. A logo that kept its
 * background is never tinted. Auto is white on the dark ground and near-black on the light one.
 */
export function swatchInk(ink: LogoInk, alpha: boolean, ground: "dark" | "light"): string | null {
  if (!alpha || ink === "own") return null;
  if (ink === "white") return WHITE;
  if (ink === "black") return NEAR_BLACK;
  return ground === "dark" ? WHITE : NEAR_BLACK;
}

/** The colours the choice offers: Own colours only for a mark of several colours, or when it is chosen already. */
function inkOptions(mono: boolean, chosen: LogoInk | undefined): LogoInk[] {
  return LOGO_INKS.filter((ink) => ink !== "own" || !mono || chosen === "own");
}

/** The colour labels, with Auto saying what it picked on the open slide. */
function inkLabels(t: Strings, autoPick: AutoPick): Record<LogoInk, string> {
  return { ...t.logo.inks, auto: autoPick ? t.logo.autoPicked(autoPick) : t.logo.inks.auto };
}

function sizeOf(image: PhotoImage): { width: number; height: number } {
  return image instanceof HTMLImageElement ? { width: image.naturalWidth, height: image.naturalHeight } : { width: image.width, height: image.height };
}

/** The logo on one ground, tinted with `ink` the way the slide tints it, or in its own colours. */
function LogoSwatch({ image, ink, ground }: { image: PhotoImage | undefined; ink: string | null; ground: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const { width, height } = image ? sizeOf(image) : { width: 0, height: 0 };
    const context = image && width && height ? canvas.getContext("2d") : null;
    if (!image || !context) {
      // A new picture that has not loaded, or failed to, leaves the swatch empty, never showing the one before.
      canvas.width = 0;
      canvas.height = 0;
      return;
    }
    const scale = Math.min(SWATCH_HEIGHT / height, (SWATCH_HEIGHT * 6) / width);
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    context.imageSmoothingQuality = "high";
    // The copy keeps every pixel's alpha and takes the ink, so the ground shows through around the mark.
    context.drawImage((ink && inkedCopy(image, ink)) || image, 0, 0, canvas.width, canvas.height);
  }, [image, ink]);
  return (
    <div className="flex h-16 min-w-0 flex-1 items-center justify-center rounded-md border border-border p-2" style={{ backgroundColor: ground }}>
      <canvas ref={ref} width={0} height={0} aria-hidden="true" className="block max-h-full max-w-full" />
    </div>
  );
}

function IconButton({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <Tooltip content={label}>
      <Button type="button" variant="ghost" size="icon-sm" className="shrink-0" aria-label={label} disabled={disabled} onClick={onClick}>{children}</Button>
    </Tooltip>
  );
}

/**
 * Shows a logo without its plain background before it is uploaded: on the dark ground in its own colours, and on
 * the light ground as Auto would draw it there. The owner can keep the file as it is instead. On close, focus goes
 * to `returnTo`: the button that opened the check was off while the file was read, so the browser had moved focus
 * to the page and cannot bring it back by itself.
 */
function LogoCheck({ draft, onUse, onCancel, returnTo, t }: { draft: Draft | null; onUse: (cut: boolean) => void; onCancel: () => void; returnTo: () => HTMLButtonElement | null; t: Strings }) {
  const l = t.logo;
  const open = draft !== null;
  const [cut, setCut] = useState(true);
  // Each new logo starts with its background removed, whatever the owner chose for the one before.
  const [shown, setShown] = useState<Draft | null>(null);
  if (draft !== shown) {
    setShown(draft);
    if (draft) setCut(true);
  }
  const url = draft ? (cut ? draft.cutUrl : draft.originalUrl) : "";
  // A one-colour mark is near-black on the light ground; a CSS filter shows that without drawing it first.
  const flat = Boolean(draft && cut && draft.cut.mono);
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onCancel(); }}>
      <DialogContent
        className="max-w-lg"
        data-testid="logo-check"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          // After Use the buttons are off while the file uploads; the section moves focus once they are on again.
          const target = returnTo();
          if (target && !target.disabled) target.focus();
        }}
      >
        <DialogHeader>
          <DialogTitle>{l.check}</DialogTitle>
          <DialogDescription>{l.checkHelp}</DialogDescription>
        </DialogHeader>
        {draft && (
          <div className="space-y-3">
            <div role="img" aria-label={l.preview} className="grid gap-2 sm:grid-cols-2">
              {([[DARK, false], [LIGHT, flat]] as const).map(([ground, tinted]) => (
                <div key={ground} className="flex h-32 items-center justify-center rounded-md border border-border p-4" style={{ backgroundColor: ground }}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- a local object URL of a picture not uploaded yet */}
                  <img src={url} alt="" data-ground={ground === DARK ? "dark" : "light"} className="max-h-full max-w-full object-contain" style={tinted ? { filter: "brightness(0) invert(0.067)" } : undefined} />
                </div>
              ))}
            </div>
            <SwitchField label={l.removeBackdrop} checked={cut} onChange={setCut} help={l.removeBackdropHelp} />
          </div>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onCancel}>{t.cancel}</Button>
          <Button type="button" onClick={() => onUse(cut)}>{l.use}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * The owner's logo on the Carousel tab: add one (its plain background taken away, checked first), copy the one of
 * the newest carousel that has one, or replace and remove it; its colour; and for the cover, the text slides and
 * the closing slide whether it shows, where and how large. Every press is one change of the deck, and a slider drag
 * one step of the history. Uploads are reported with `onUploaded`, so the editor removes files the carousel stops
 * using.
 */
export function LogoFields({ deck, carouselId, store, renderer, autoPick, onChange, onUploaded, t }: {
  deck: Deck;
  carouselId: string;
  store: Pick<CarouselStore, "carousels" | "download" | "upload">;
  renderer: Pick<StudioRenderer, "photos" | "thumbs" | "ensure">;
  /** What Auto draws on the open slide; null when that slide does not show the logo or nothing can be read yet. */
  autoPick: AutoPick;
  onChange: (update: (deck: Deck) => Deck, key?: string) => void;
  onUploaded: (photos: Photo[]) => void;
  t: Strings;
}) {
  const l = t.logo;
  const id = useId();
  const logo = deck.logo ?? null;
  const input = useRef<HTMLInputElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const replaceButton = useRef<HTMLButtonElement>(null);
  const copyButton = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState<Busy | null>(null);
  const [pressed, setPressed] = useState<"add" | "copy" | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const draftRef = useRef<Draft | null>(null);
  /**
   * Where focus goes once the section has changed shape, or once its buttons are on again: the button that took the
   * place of the one pressed, or the pressed one itself after a failure. A browser moves focus to the page when the
   * focused button turns off, and does not bring it back.
   */
  const focusNext = useRef<"add" | "replace" | "copy" | null>(null);
  const source = logo ? null : newestLogo(store.carousels, carouselId);
  const { ensure } = renderer;
  const picture = logo?.picture ?? null;
  const image = picture ? renderer.photos.get(pictureKey(picture)) ?? renderer.thumbs?.get(pictureKey(picture)) : undefined;

  // The swatches are small, so a small copy does; the slides that show the logo load it at full size themselves.
  useEffect(() => {
    if (picture) void ensure([picturePhoto(picture)], "thumb");
  }, [picture, ensure]);

  useEffect(() => {
    // While a file is read or sent the buttons are off, and while the check is open it holds focus.
    if (busy || draft) return;
    const next = focusNext.current;
    if (!next) return;
    focusNext.current = null;
    const target = next === "add" ? addButton.current : next === "replace" ? replaceButton.current : copyButton.current;
    // Only focus that fell to the page moves; a press elsewhere in the meantime keeps its place.
    if (target && (!document.activeElement || document.activeElement === document.body)) target.focus();
  }, [logo, busy, draft]);

  const showDraft = (next: Draft | null) => {
    const previous = draftRef.current;
    if (previous) {
      URL.revokeObjectURL(previous.cutUrl);
      URL.revokeObjectURL(previous.originalUrl);
    }
    draftRef.current = next;
    setDraft(next);
  };
  useEffect(() => () => {
    const left = draftRef.current;
    if (left) {
      URL.revokeObjectURL(left.cutUrl);
      URL.revokeObjectURL(left.originalUrl);
    }
  }, []);

  /** Uploads the chosen file and puts it in the deck as it is by then: a new logo, or the old one with this picture. */
  const upload = async (chosen: Prepared) => {
    setBusy("uploading");
    try {
      const photo = await store.upload(carouselId, chosen.blob);
      if (photo.kind !== "upload") throw new Error("upload-not-stored");
      onUploaded([photo]);
      const next = toPicture(photo.path, chosen);
      focusNext.current = "replace";
      onChange((current) => ({ ...current, logo: current.logo ? withLogoPicture(current.logo, next, chosen.mono) : newDeckLogo(next, chosen.mono) }));
    } catch {
      setNote(l.uploadFailed);
    } finally {
      setBusy(null);
      setPressed(null);
    }
  };

  const pick = () => {
    if (!input.current) return;
    setPressed("add");
    input.current.value = "";
    input.current.click();
  };

  const takeFile = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    // Add logo or Replace turns off now; whatever happens next, focus comes back to it or to what took its place.
    focusNext.current = logo ? "replace" : "add";
    setNote(null);
    setBusy("preparing");
    let prepared: PreparedLogo;
    try {
      prepared = await prepareLogo(file);
    } catch (error) {
      setBusy(null);
      setPressed(null);
      setNote(error instanceof Error && error.message === NOT_IMAGE ? l.notImage : l.uploadFailed);
      return;
    }
    if (prepared.status === "removed" && prepared.cut) {
      setBusy(null);
      showDraft({ cut: prepared.cut, original: prepared.original, cutUrl: URL.createObjectURL(prepared.cut.blob), originalUrl: URL.createObjectURL(prepared.original.blob) });
      return;
    }
    if (prepared.status === "kept") setNote(l.backdropKept);
    await upload(prepared.original);
  };

  const takeDraft = (cut: boolean) => {
    const chosen = draftRef.current;
    showDraft(null);
    if (chosen) void upload(cut ? chosen.cut : chosen.original);
    else setPressed(null);
  };

  const copy = async () => {
    focusNext.current = "copy";
    setNote(null);
    setPressed("copy");
    setBusy("copying");
    try {
      const copied = await copyLogo(store, carouselId);
      if (!copied) return;
      onUploaded(copied.uploads);
      focusNext.current = "replace";
      onChange((current) => ({ ...current, logo: copied.logo }));
    } catch {
      setNote(l.copyFailed);
    } finally {
      setBusy(null);
      setPressed(null);
    }
  };

  const remove = () => {
    setNote(null);
    focusNext.current = "add";
    onChange(removeLogo);
  };

  const busyText = busy === "preparing" ? l.preparing : busy === "uploading" ? l.uploading : busy === "copying" ? l.copying : null;
  const hasClosing = deck.slides.some((slide) => slide.kind === "closing");
  const alpha = Boolean(picture?.alpha);

  return (
    <section aria-labelledby={`${id}-title`} className="space-y-3 border-t border-border pt-4" data-testid="logo-fields">
      <div>
        <h3 id={`${id}-title`} className="text-sm font-semibold text-foreground">{l.title}</h3>
        <p className="text-xs text-foreground-muted">{l.help}</p>
      </div>
      <input ref={input} type="file" accept={LOGO_ACCEPT} className="sr-only" tabIndex={-1} aria-hidden="true" data-testid="logo-file" onChange={(event) => void takeFile(event.target.files)} />

      {!logo || !picture ? (
        <div className="space-y-2">
          <div className="space-y-1">
            <Button ref={addButton} type="button" variant="outline" size="sm" disabled={busy !== null} aria-busy={pressed === "add" && busy ? true : undefined} aria-describedby={`${id}-types`} onClick={pick}>
              <ImagePlus aria-hidden="true" />{pressed === "add" && busyText ? busyText : l.add}
            </Button>
            <p id={`${id}-types`} className="text-xs text-foreground-muted">{l.types}</p>
          </div>
          {source && (
            <Button ref={copyButton} type="button" variant="ghost" size="sm" className="-ml-2 max-w-full" disabled={busy !== null} aria-busy={pressed === "copy" && busy ? true : undefined} onClick={() => void copy()}>
              <span className="truncate">{pressed === "copy" && busyText ? busyText : l.reuse(source.title || t.untitled)}</span>
            </Button>
          )}
        </div>
      ) : (
        <>
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <div role="img" aria-label={l.preview} className="flex min-w-0 flex-1 basis-56 gap-2">
                <LogoSwatch image={image} ground={DARK} ink={swatchInk(logo.ink, alpha, "dark")} />
                <LogoSwatch image={image} ground={LIGHT} ink={swatchInk(logo.ink, alpha, "light")} />
              </div>
              <div className="flex items-center gap-1">
                <span className="px-1 text-xs tabular-nums text-foreground-muted">{l.fileSize(picture.width, picture.height)}</span>
                <Tooltip content={l.replace}>
                  <Button ref={replaceButton} type="button" variant="ghost" size="icon-sm" className="shrink-0" aria-label={l.replace} aria-busy={busy ? true : undefined} disabled={busy !== null} onClick={pick}><Replace aria-hidden="true" /></Button>
                </Tooltip>
                <IconButton label={l.remove} disabled={busy !== null} onClick={remove}><Trash2 aria-hidden="true" /></IconButton>
              </div>
            </div>
          </div>

          {/* A logo that kept its background stays a box in its own colours, so the whole choice is off. */}
          <fieldset disabled={!alpha} className="min-w-0 space-y-1" aria-describedby={`${id}-ink-help`}>
            <Choice legend={l.color} options={inkOptions(logo.mono, logo.ink)} value={logo.ink} labels={inkLabels(t, autoPick)} onChange={(ink) => onChange((current) => setLogoInk(current, ink))} />
            <p id={`${id}-ink-help`} className="text-xs text-foreground-muted">{!alpha ? l.inkOff : logo.mono || logo.ink === "own" ? l.inkHelp : l.inkHelpMulti}</p>
          </fieldset>

          {KINDS.filter((kind) => kind !== "closing" || hasClosing).map((kind) => {
            const spot = logo[kind];
            const box = deckLogoBox(logo, kind);
            // The slider ends where the place stops the logo growing, so every step changes it.
            const largest = largestLogoSize(logo, kind);
            const atLargest = spot.size >= largest - 1e-9;
            return (
              <fieldset key={kind} className="min-w-0 space-y-3 rounded-md border border-border p-3" data-testid={`logo-${kind}`}>
                <Legend>{l.kinds[kind]}</Legend>
                <SwitchField label={l.show} checked={spot.on} help={kind === "text" ? l.textShowHelp : undefined} onChange={(on) => onChange((current) => setLogoSpot(current, kind, { on }))} />
                {/* Place and size stay where they are while the logo is off, so nothing jumps. */}
                <fieldset disabled={!spot.on} className="min-w-0 space-y-3">
                  <Choice<LogoPlace> legend={l.place} options={LOGO_PLACES[kind]} value={spot.place} labels={l.places} icons={PLACE_ICONS} onChange={(place) => onChange((current) => setLogoSpot(current, kind, { place }))} />
                  <RangeField label={l.size} value={Math.min(spot.size, largest)} min={LOGO_SIZE_MIN} max={largest} step={LOGO_SIZE_STEP} disabled={largest <= LOGO_SIZE_MIN} display={l.sizeValue(box.w)} help={atLargest ? l.sizeLargest : l.sizeHelp} onChange={(size) => onChange((current) => setLogoSpot(current, kind, { size }), `logo:${kind}:size`)} />
                </fieldset>
              </fieldset>
            );
          })}
        </>
      )}

      <p role="status" className="text-xs text-foreground-muted">{logo && busyText ? busyText : note}</p>
      <LogoCheck draft={draft} onUse={takeDraft} onCancel={() => { showDraft(null); setPressed(null); }} returnTo={() => replaceButton.current ?? addButton.current} t={t} />
    </section>
  );
}

/**
 * The logo on one slide, at the top of its Look tab: shown or hidden here whatever the carousel says, and its
 * colour here. "Follow the carousel" takes the slide's own choice away. Nothing while the carousel has no logo.
 */
export function SlideLogoFields({ deck, slide, autoPick, onChange, t }: {
  deck: Deck;
  slide: Slide;
  autoPick: AutoPick;
  onChange: (update: (deck: Deck) => Deck, key?: string) => void;
  t: Strings;
}) {
  const l = t.logo;
  const id = useId();
  const group = useRef<HTMLDivElement>(null);
  const logo = deck.logo;
  if (!logo) return null;
  const own = slide.showLogo !== undefined;
  const shown = showsLogo(deck, slide);
  const follow = () => {
    onChange((current) => setSlideLogo(current, slide.id, { showLogo: null }));
    // The button goes away with the slide's own choice, so focus moves to the switch it was about.
    group.current?.querySelector<HTMLElement>('[role="switch"]')?.focus();
  };
  type SlideInk = LogoInk | "follow";
  const options: SlideInk[] = ["follow", ...inkOptions(logo.mono, slide.logoInk)];
  return (
    <section aria-labelledby={`${id}-title`} className="space-y-3 border-b border-border pb-4" data-testid="slide-logo-fields">
      <h3 id={`${id}-title`} className="text-sm font-semibold text-foreground">{l.title}</h3>
      <div ref={group} className="space-y-1">
        <SwitchField label={l.slide} checked={shown} help={own ? l.slideOwn : l.slideFollows(shown)} onChange={(on) => onChange((current) => setSlideLogo(current, slide.id, { showLogo: on }))} />
        {own && <Button type="button" variant="ghost" size="sm" className="-ml-2" onClick={follow}>{l.slideReset}</Button>}
      </div>
      {shown && logo.picture.alpha && (
        <Choice<SlideInk>
          legend={l.slideInk}
          options={options}
          value={slide.logoInk ?? "follow"}
          labels={{ follow: l.slideInkFollow, ...inkLabels(t, autoPick) }}
          onChange={(ink) => onChange((current) => setSlideLogo(current, slide.id, { logoInk: ink === "follow" ? null : ink }))}
        />
      )}
    </section>
  );
}
