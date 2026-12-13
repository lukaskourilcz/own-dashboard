"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, ImageUp, Palette, Plus, RotateCcw, Trash2, Type, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tooltip } from "@/components/ui/tooltip";
import { textCarousels } from "@/lib/i18n/sections/text-carousels";
import { addLogo, BUILT_IN_LOGOS, logoIndex, moveLogo } from "@/lib/text-carousels/closing";
import { layoutClosing } from "@/lib/text-carousels/layout";
import {
  BACKGROUND_KINDS,
  BACKGROUND_STYLES,
  BACKGROUND_VARIANT_MAX,
  CLOSING_CAPTION_MAX,
  CLOSING_COVERS,
  CLOSING_HEADING_MAX,
  CLOSING_SCALE_MAX,
  CLOSING_SCALE_MIN,
  COVER_SHIFT_MAX,
  LOGO_NAME_MAX,
  MAX_LOGOS,
  pictureKey,
  picturePhoto,
  type BackgroundStyle,
  type ClosingCover,
  type ClosingPart,
  type ClosingSlide,
  type Deck,
  type Photo,
  type Picture,
} from "@/lib/text-carousels/model";
import { extractPalette, type Pixels } from "@/lib/text-carousels/palette";
import { useReturnFocus } from "@/lib/use-return-focus";
import { cn } from "@/lib/utils";
import { CarouselCanvas, useSlideLayout } from "./carousel-canvas";
import { COVER_ACCEPT, COVER_SIDE, imageSample, LOGO_ACCEPT, LOGO_SIDE, NOT_IMAGE, preparePicture, type PreparedCover, type PreparedPicture } from "./picture-upload";
import { BAND_SWATCHES, Choice, Legend, RangeField, SwitchField } from "./style-controls";
import type { CarouselStore } from "./use-carousel-store";
import type { StudioRenderer } from "./use-studio-renderer";

type Strings = (typeof textCarousels)["en"];
/** Text in a field is 16 px on a phone: iOS zooms the page in on a field with smaller text. */
const PHONE_TEXT = "max-md:text-base";
/** Styles the "Other colours" button changes; the blurred cover and the one colour have no variants. */
const VARIED: ReadonlySet<BackgroundStyle> = new Set(["glow", "linear", "mist"]);

type Busy = "preparing" | "uploading";
/** A cover picked and prepared that stood on a plain backdrop: the owner checks the cut before it is uploaded. */
type Draft = { cover: ClosingCover; prepared: PreparedCover & { cut: PreparedPicture }; original: string; cut: string; ground: string };

/** The stored shape of an uploaded picture. */
function toPicture(path: string, prepared: PreparedPicture): Picture {
  return { path, width: prepared.width, height: prepared.height, ...(prepared.alpha ? { alpha: true } : {}) };
}

/** The darkest colour of a palette, by the sum of its channels. */
function darkest(palette: ReadonlyArray<string>): string | undefined {
  const sum = (hex: string) => [1, 3, 5].reduce((total, at) => total + parseInt(hex.slice(at, at + 2), 16), 0);
  return [...palette].sort((a, b) => sum(a) - sum(b))[0];
}

/** One background style as a small button: the slide drawn in that style by the real layout. */
function StylePreview({ slide, deck, renderer, style, active, disabled, describedBy, onPick, t }: {
  slide: ClosingSlide;
  deck: Deck;
  renderer: StudioRenderer;
  style: BackgroundStyle;
  active: boolean;
  disabled: boolean;
  describedBy?: string;
  onPick: () => void;
  t: Strings;
}) {
  const preview = useMemo<ClosingSlide>(() => ({ ...slide, background: { ...slide.background, kind: "generated", style } }), [slide, style]);
  const layout = useSlideLayout(preview, deck, renderer);
  return (
    <button
      type="button"
      aria-pressed={active}
      disabled={disabled}
      aria-describedby={describedBy}
      title={t.closing.styleHelp[style]}
      onClick={onPick}
      className={cn("flex min-w-0 flex-col gap-1 rounded-md border-2 p-0.5 text-left focus-ring disabled:cursor-not-allowed disabled:opacity-50", active ? "border-primary" : "border-border hover:border-border-strong")}
    >
      <CarouselCanvas layout={layout} renderer={renderer} label="" format={deck.format} decorative tier="thumb" />
      <span className="hyphens-auto break-words px-0.5 pb-0.5 text-[11px] leading-tight text-foreground">{t.closing.styles[style]}</span>
    </button>
  );
}

function IconButton({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <Tooltip content={label}>
      <Button type="button" variant="ghost" size="icon-sm" className="shrink-0" aria-label={label} disabled={disabled} onClick={onClick}>{children}</Button>
    </Tooltip>
  );
}

type ChangeSlide = (next: Partial<ClosingSlide>, key?: string) => void;

/**
 * The font size of one of the closing slide's texts, as a share of the size the layout gives it, with a button
 * back to 100 %. A drag merges into one Undo step; going back is a step of its own.
 */
function TextSize({ part, name, slide, onChange, t }: { part: ClosingPart; name: string; slide: ClosingSlide; onChange: ChangeSlide; t: Strings }) {
  const c = t.closing;
  const key = `${part}Scale` as const;
  const percent = Math.round((slide[key] ?? 1) * 100);
  return (
    <div className="flex items-end gap-1 pt-1">
      <div className="min-w-0 flex-1">
        <RangeField label={c.textSize} name={c.sizeOf(name)} value={percent} min={Math.round(CLOSING_SCALE_MIN * 100)} max={Math.round(CLOSING_SCALE_MAX * 100)} step={5} display={t.style.percent(percent)} onChange={(next) => onChange({ [key]: next / 100 }, key)} />
      </div>
      <IconButton label={c.sizeBack(name)} disabled={percent === 100} onClick={() => onChange({ [key]: undefined }, `${key}Reset`)}><RotateCcw aria-hidden="true" /></IconButton>
    </div>
  );
}

/**
 * Shows a prepared cover with and without its plain backdrop before it is uploaded. The cut is offered first,
 * unless it fell apart into separate shapes, as a cover file on a white ground does.
 */
function BackdropCheck({ draft, onUse, onCancel, t }: { draft: Draft | null; onUse: (cut: boolean) => void; onCancel: () => void; t: Strings }) {
  const c = t.closing;
  const open = draft !== null;
  const returnFocus = useReturnFocus(open);
  const pieces = Boolean(draft?.prepared.cutInPieces);
  const [cut, setCut] = useState(true);
  // Each new picture starts with the choice it suggests, whatever the owner chose for the one before.
  const [shown, setShown] = useState<Draft | null>(null);
  if (draft !== shown) {
    setShown(draft);
    if (draft) setCut(!pieces);
  }
  const name = draft ? c[draft.cover] : "";
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onCancel(); }}>
      <DialogContent className="max-w-lg" data-testid="closing-backdrop-check" onCloseAutoFocus={returnFocus}>
        <DialogHeader>
          <DialogTitle>{c.check}</DialogTitle>
          <DialogDescription>{c.checkHelp}</DialogDescription>
        </DialogHeader>
        {draft && (
          <div className="space-y-3">
            {/* The picture over a ground in the covers' darkest colour, as on the slide, so a leftover edge shows. */}
            <div className="flex h-64 items-center justify-center rounded-md border border-border p-4 max-md:h-52" style={{ backgroundColor: draft.ground }}>
              {/* eslint-disable-next-line @next/next/no-img-element -- a local object URL of a picture not uploaded yet */}
              <img src={cut ? draft.cut : draft.original} alt={c.preview(name)} className="max-h-full max-w-full object-contain" />
            </div>
            <SwitchField label={c.removeBackdrop} checked={cut} onChange={setCut} help={pieces ? c.removeBackdropPiecesHelp : c.removeBackdropHelp} />
          </div>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onCancel}>{t.cancel}</Button>
          <Button type="button" onClick={() => onUse(cut)}>{c.usePicture}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * The closing slide's fields on the Text tab, in the order the slide shows them: the heading, the two covers,
 * the line under them, the shops and apps, the line under those, and the background. Each text has a font size
 * and each cover a shift left or right. Covers and logos are prepared in the browser and
 * uploaded into the carousel's folder; each upload is reported with `onUploaded`, so the editor can remove the
 * files the carousel stops using. A cover on a plain backdrop is shown cut out first, and the owner chooses.
 */
export function ClosingFields({ slide, deck, fieldId, store, carouselId, renderer, onChange, onUploaded, t }: {
  slide: ClosingSlide;
  deck: Deck;
  /** The editor's field id; the heading's input is `${fieldId}-title`, where a new slide puts the caret. */
  fieldId: string;
  store: Pick<CarouselStore, "upload">;
  carouselId: string;
  renderer: StudioRenderer;
  /** Changes the slide. Typing in one field with the same key is one step of the history. */
  onChange: ChangeSlide;
  onUploaded: (photos: Photo[]) => void;
  t: Strings;
}) {
  const c = t.closing;
  // An upload ends after the owner may have changed the slide, so it builds on the slide as it is then.
  const latest = useRef(slide);
  useEffect(() => {
    latest.current = slide;
  });
  /** Small copies of the covers, by path, for the palette. */
  const samples = useRef(new Map<string, Pixels>());
  const [busy, setBusyState] = useState<Record<string, Busy | undefined>>({});
  const setBusy = (key: string, value: Busy | null) => setBusyState((current) => ({ ...current, [key]: value ?? undefined }));
  const [coverNote, setCoverNote] = useState<string | null>(null);
  const [logoNote, setLogoNote] = useState<string | null>(null);
  const [other, setOther] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const draftRef = useRef<Draft | null>(null);
  const coverInput = useRef<HTMLInputElement>(null);
  const logoInput = useRef<HTMLInputElement>(null);
  const coverTarget = useRef<ClosingCover | null>(null);
  const logoTarget = useRef<string | null>(null);

  const showDraft = (next: Draft | null) => {
    const previous = draftRef.current;
    if (previous) {
      URL.revokeObjectURL(previous.original);
      URL.revokeObjectURL(previous.cut);
    }
    draftRef.current = next;
    setDraft(next);
  };
  useEffect(() => () => {
    const left = draftRef.current;
    if (left) {
      URL.revokeObjectURL(left.original);
      URL.revokeObjectURL(left.cut);
    }
  }, []);

  const failed = (picture: Picture | null | undefined) => Boolean(picture && renderer.failedPhotos.has(pictureKey(picture)));
  const retry = (picture: Picture) => void (renderer.retry ?? renderer.ensure)([picturePhoto(picture)]).catch(() => undefined);

  /** A cover's small copy: kept from its upload, or read from the picture the preview has loaded. */
  const sampleOf = (picture: Picture): Pixels | null => {
    const kept = samples.current.get(picture.path);
    if (kept) return kept;
    const image = renderer.photos.get(pictureKey(picture)) ?? renderer.thumbs?.get(pictureKey(picture));
    const read = image ? imageSample(image) : null;
    if (read) samples.current.set(picture.path, read);
    return read;
  };

  /**
   * The palette of the covers a slide has. With no cover it is empty, so the slide takes the carousel's colours.
   * When no cover's pixels can be read, the palette stays as it was.
   */
  const paletteOf = (next: ClosingSlide): string[] => {
    const covers = CLOSING_COVERS.map((cover) => next[cover]).filter((picture): picture is Picture => Boolean(picture));
    if (!covers.length) return [];
    const found = covers.map(sampleOf).filter((sample): sample is Pixels => sample !== null);
    const palette = found.length ? extractPalette(found) : [];
    return palette.length ? palette : next.background.palette;
  };

  const setCover = (cover: ClosingCover, picture: Picture | null) => {
    const next = { ...latest.current, [cover]: picture };
    onChange({ [cover]: picture, background: { ...next.background, palette: paletteOf(next) } });
  };

  const uploadCover = async (cover: ClosingCover, prepared: PreparedPicture) => {
    setBusy(cover, "uploading");
    try {
      const photo = await store.upload(carouselId, prepared.blob);
      if (photo.kind !== "upload") throw new Error("upload-not-stored");
      onUploaded([photo]);
      samples.current.set(photo.path, prepared.sample);
      setCover(cover, toPicture(photo.path, prepared));
    } catch {
      setCoverNote(c.uploadFailed);
    } finally {
      setBusy(cover, null);
    }
  };

  const pickCover = (cover: ClosingCover) => {
    coverTarget.current = cover;
    if (!coverInput.current) return;
    coverInput.current.value = "";
    coverInput.current.click();
  };

  const coverFile = async (files: FileList | null) => {
    const cover = coverTarget.current;
    const file = files?.[0];
    if (!cover || !file) return;
    setCoverNote(null);
    setBusy(cover, "preparing");
    let prepared: PreparedCover;
    try {
      prepared = await preparePicture(file, COVER_SIDE, { backdrop: true });
    } catch (error) {
      setBusy(cover, null);
      setCoverNote(error instanceof Error && error.message === NOT_IMAGE ? c.notImage : c.uploadFailed);
      return;
    }
    if (prepared.cut) {
      setBusy(cover, null);
      const other = latest.current[cover === "book" ? "audiobook" : "book"];
      const otherSample = other ? sampleOf(other) : null;
      const ground = darkest(extractPalette(otherSample ? [prepared.cut.sample, otherSample] : prepared.cut.sample)) ?? BAND_SWATCHES[0];
      showDraft({ cover, prepared: { ...prepared, cut: prepared.cut }, original: URL.createObjectURL(prepared.blob), cut: URL.createObjectURL(prepared.cut.blob), ground });
      return;
    }
    if (prepared.backdropFailed) setCoverNote(c.backdropFailed);
    await uploadCover(cover, prepared);
  };

  const takeDraft = (cut: boolean) => {
    const chosen = draftRef.current;
    showDraft(null);
    if (!chosen) return;
    if (cut) setCoverNote(c.backdropRemoved);
    void uploadCover(chosen.cover, cut ? chosen.prepared.cut : chosen.prepared);
  };

  const pickLogo = (name: string) => {
    logoTarget.current = name;
    if (!logoInput.current) return;
    logoInput.current.value = "";
    logoInput.current.click();
  };

  const logoFile = async (files: FileList | null) => {
    const name = logoTarget.current;
    const file = files?.[0];
    if (!name || !file) return;
    const key = `logo:${name}`;
    setLogoNote(null);
    setBusy(key, "preparing");
    try {
      const prepared = await preparePicture(file, LOGO_SIDE, { svg: true });
      setBusy(key, "uploading");
      const photo = await store.upload(carouselId, prepared.blob);
      if (photo.kind !== "upload") throw new Error("upload-not-stored");
      onUploaded([photo]);
      const logos = latest.current.logos;
      const index = logoIndex(logos, name);
      // Removed while it uploaded: the file is recorded, so the editor removes it on close.
      if (index < 0) return;
      onChange({ logos: logos.map((logo, at) => (at === index ? { ...logo, picture: toPicture(photo.path, prepared) } : logo)) });
    } catch (error) {
      setLogoNote(error instanceof Error && error.message === NOT_IMAGE ? c.notImage : c.uploadFailed);
    } finally {
      setBusy(key, null);
    }
  };

  const full = slide.logos.length >= MAX_LOGOS;
  const refuse = (refused: ReturnType<typeof addLogo>["refused"]) => setLogoNote(refused === "duplicate" ? c.duplicate : refused === "full" ? c.logosFull : null);

  const toggleBuiltIn = (name: string) => {
    const index = logoIndex(slide.logos, name);
    setLogoNote(null);
    if (index >= 0) return onChange({ logos: slide.logos.filter((_, at) => at !== index) });
    const result = addLogo(slide.logos, name);
    if (result.refused) return refuse(result.refused);
    onChange({ logos: result.logos });
  };

  const addOther = () => {
    const result = addLogo(slide.logos, other);
    if (result.refused) return refuse(result.refused);
    setLogoNote(null);
    setOther("");
    onChange({ logos: result.logos });
  };

  const hasCover = Boolean(slide.book || slide.audiobook);
  const background = slide.background;
  // How far each cover can move: the layout knows where it stands and how wide it is drawn. Text is measured only
  // once the carousel's faces are in, as everywhere else: the measurer keeps every width it returns.
  const measureFor = renderer.measureFor && renderer.fontsReady(deck) ? renderer.measureFor : null;
  const shifts = useMemo(() => (measureFor ? layoutClosing(slide, deck, measureFor).shifts : undefined), [slide, deck, measureFor]);

  return (
    <div className="space-y-5">
      <p className="text-xs text-foreground-muted">{c.staysLast}</p>

      <div className="space-y-1">
        <Label htmlFor={`${fieldId}-title`}>{c.heading}</Label>
        <Input id={`${fieldId}-title`} value={slide.heading} maxLength={CLOSING_HEADING_MAX} className={PHONE_TEXT} aria-describedby={`${fieldId}-title-help`} onChange={(event) => onChange({ heading: event.target.value }, "heading")} />
        <p id={`${fieldId}-title-help`} className="text-xs text-foreground-muted">{c.headingHelp}</p>
        <TextSize part="heading" name={c.heading} slide={slide} onChange={onChange} t={t} />
      </div>

      <fieldset className="space-y-2">
        <Legend>{c.covers}</Legend>
        <input ref={coverInput} type="file" accept={COVER_ACCEPT} className="sr-only" tabIndex={-1} aria-hidden="true" data-testid="closing-cover-file" onChange={(event) => void coverFile(event.target.files)} />
        {CLOSING_COVERS.map((cover) => {
          const picture = slide[cover];
          const state = busy[cover];
          const broken = !state && failed(picture);
          // A missing cover keeps its shift but cannot be moved. A shift that no longer fits shows where it stops.
          const key = `${cover}Shift` as const;
          const stored = slide[key] ?? 0;
          const range = shifts?.[cover] ?? { min: -COVER_SHIFT_MAX, max: COVER_SHIFT_MAX };
          const shift = picture ? Math.min(range.max, Math.max(range.min, stored)) : stored;
          return (
            <div key={cover} role="group" aria-label={c[cover]} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-border px-3 py-2">
              <div className="flex min-w-0 basis-full items-baseline gap-2 md:basis-0 md:flex-1">
                <span className="shrink-0 text-sm font-medium text-foreground">{c[cover]}</span>
                <span className={cn("truncate text-xs tabular-nums", broken ? "text-destructive" : "text-foreground-muted")}>
                  {state === "preparing" ? c.preparing : state === "uploading" ? c.uploading : !picture ? c.missing : broken ? c.failed : c.size(picture.width, picture.height)}
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <Button type="button" variant="outline" size="sm" disabled={Boolean(state)} aria-busy={state ? true : undefined} onClick={() => pickCover(cover)}>
                  <ImageUp aria-hidden="true" />{picture ? c.change : c.upload}
                </Button>
                {broken && picture && <Button type="button" variant="outline" size="sm" onClick={() => retry(picture)}><RotateCcw aria-hidden="true" />{c.retry}</Button>}
                {picture && <Button type="button" variant="ghost" size="sm" disabled={Boolean(state)} onClick={() => setCover(cover, null)}><Trash2 aria-hidden="true" />{c.remove}</Button>}
              </div>
              <div className="flex basis-full items-end gap-1 pt-1">
                <div className="min-w-0 flex-1">
                  <RangeField label={c.shift} name={c.shiftOf(c[cover])} value={shift} min={range.min} max={range.max} step={1} display={c.shiftValue(shift)} disabled={!picture} onChange={(next) => onChange({ [key]: next }, key)} />
                </div>
                <IconButton label={c.shiftBack(c[cover])} disabled={!picture || stored === 0} onClick={() => onChange({ [key]: undefined }, `${key}Reset`)}><RotateCcw aria-hidden="true" /></IconButton>
              </div>
            </div>
          );
        })}
        <p className="text-xs text-foreground-muted">{c.shiftHelp}</p>
        <p aria-live="polite" className="text-xs text-foreground-muted">{coverNote}</p>
      </fieldset>

      <div className="space-y-1">
        <Label htmlFor={`${fieldId}-caption`}>{c.caption}</Label>
        <Input id={`${fieldId}-caption`} value={slide.caption} maxLength={CLOSING_CAPTION_MAX} className={PHONE_TEXT} aria-describedby={`${fieldId}-caption-help`} onChange={(event) => onChange({ caption: event.target.value }, "caption")} />
        <p id={`${fieldId}-caption-help`} className="text-xs text-foreground-muted">{c.captionHelp}</p>
        <TextSize part="caption" name={c.caption} slide={slide} onChange={onChange} t={t} />
      </div>

      <fieldset className="space-y-3">
        <Legend>{c.logos}</Legend>
        <p id={`${fieldId}-logos-help`} className="text-xs text-foreground-muted">{c.logosHelp}</p>
        <div role="group" aria-describedby={`${fieldId}-logos-help`} aria-label={c.logos} className="flex flex-wrap gap-1.5">
          {BUILT_IN_LOGOS.map((name) => {
            const on = logoIndex(slide.logos, name) >= 0;
            return (
              <Button key={name} type="button" variant={on ? "default" : "outline"} size="sm" aria-pressed={on} disabled={!on && full} onClick={() => toggleBuiltIn(name)}>{name}</Button>
            );
          })}
        </div>
        <input ref={logoInput} type="file" accept={LOGO_ACCEPT} className="sr-only" tabIndex={-1} aria-hidden="true" data-testid="closing-logo-file" onChange={(event) => void logoFile(event.target.files)} />
        {slide.logos.length > 0 && (
          <ol className="space-y-1.5" aria-label={c.logos}>
            {slide.logos.map((logo, index) => {
              const picture = logo.picture;
              const state = busy[`logo:${logo.name}`];
              const broken = !state && failed(picture);
              return (
                <li key={logo.name} className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-md border border-border py-1 pl-3 pr-1">
                  <div className="flex min-w-0 basis-full items-baseline gap-2 md:basis-0 md:flex-1">
                    <span className="truncate text-sm font-medium text-foreground">{logo.name}</span>
                    <span className={cn("truncate text-xs tabular-nums", broken ? "text-destructive" : "text-foreground-muted")}>
                      {state === "preparing" ? c.preparing : state === "uploading" ? c.uploading : !picture ? c.nameOnly : broken ? c.failed : c.size(picture.width, picture.height)}
                    </span>
                  </div>
                  <div role="group" aria-label={logo.name} className="flex flex-wrap gap-1">
                    <IconButton label={picture ? c.changeLogo(logo.name) : c.uploadLogo(logo.name)} disabled={Boolean(state)} onClick={() => pickLogo(logo.name)}><ImageUp aria-hidden="true" /></IconButton>
                    {broken && picture && <IconButton label={c.retry} onClick={() => retry(picture)}><RotateCcw aria-hidden="true" /></IconButton>}
                    {picture && <IconButton label={c.dropLogo(logo.name)} disabled={Boolean(state)} onClick={() => onChange({ logos: slide.logos.map((item, at) => (at === index ? { name: item.name } : item)) })}><Type aria-hidden="true" /></IconButton>}
                    <IconButton label={c.up(logo.name)} disabled={index === 0} onClick={() => onChange({ logos: moveLogo(slide.logos, index, -1) })}><ArrowUp aria-hidden="true" /></IconButton>
                    <IconButton label={c.down(logo.name)} disabled={index === slide.logos.length - 1} onClick={() => onChange({ logos: moveLogo(slide.logos, index, 1) })}><ArrowDown aria-hidden="true" /></IconButton>
                    <IconButton label={c.removeLogo(logo.name)} onClick={() => onChange({ logos: slide.logos.filter((_, at) => at !== index) })}><X aria-hidden="true" /></IconButton>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
        <div className="space-y-1">
          <Label htmlFor={`${fieldId}-other`}>{c.other}</Label>
          <div className="flex gap-1.5">
            <Input
              id={`${fieldId}-other`}
              value={other}
              maxLength={LOGO_NAME_MAX}
              disabled={full}
              className={cn("min-w-0 flex-1", PHONE_TEXT)}
              onChange={(event) => setOther(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
                event.preventDefault();
                addOther();
              }}
            />
            <Button type="button" variant="outline" size="sm" className="max-md:h-11" disabled={full || !other.trim()} onClick={addOther}><Plus aria-hidden="true" />{c.addOther}</Button>
          </div>
        </div>
        <p aria-live="polite" className="text-xs text-foreground-muted">
          <span className="tabular-nums">{c.count(slide.logos.length, MAX_LOGOS)}</span>
          {full && <> · {c.logosFull}</>}
          {logoNote && logoNote !== c.logosFull && <> · {logoNote}</>}
        </p>
        <SwitchField label={c.plates} checked={slide.plates} onChange={(plates) => onChange({ plates })} help={c.platesHelp} />
      </fieldset>

      <div className="space-y-1">
        <Label htmlFor={`${fieldId}-footer`}>{c.footer}</Label>
        <Input id={`${fieldId}-footer`} value={slide.footer ?? ""} maxLength={CLOSING_CAPTION_MAX} className={PHONE_TEXT} aria-describedby={`${fieldId}-footer-help`} onChange={(event) => onChange({ footer: event.target.value }, "footer")} />
        <p id={`${fieldId}-footer-help`} className="text-xs text-foreground-muted">{c.footerHelp}</p>
        <TextSize part="footer" name={c.footer} slide={slide} onChange={onChange} t={t} />
      </div>

      <div className="space-y-3 border-t border-border pt-4">
        <Choice legend={c.background} options={BACKGROUND_KINDS} value={background.kind} labels={c.kinds} onChange={(kind) => onChange({ background: { ...background, kind } })} />
        <p className="text-xs text-foreground-muted">{background.kind === "generated" ? c.backgroundHelp : c.kindHelp[background.kind]}</p>
        {background.kind === "generated" && (
          <>
            <div role="group" aria-label={c.kinds.generated} className="grid grid-cols-3 gap-1.5 sm:grid-cols-5">
              {BACKGROUND_STYLES.map((style) => (
                <StylePreview
                  key={style}
                  slide={slide}
                  deck={deck}
                  renderer={renderer}
                  style={style}
                  active={background.style === style}
                  disabled={style === "blur" && !hasCover}
                  describedBy={style === "blur" && !hasCover ? `${fieldId}-blur-help` : undefined}
                  onPick={() => onChange({ background: { ...background, style } })}
                  t={t}
                />
              ))}
            </div>
            <p className="text-xs text-foreground-muted">{c.styleHelp[background.style]}</p>
            {!hasCover && <p id={`${fieldId}-blur-help`} className="text-xs text-foreground-muted">{c.blurNeedsCover}</p>}
            <Button type="button" variant="outline" size="sm" disabled={!VARIED.has(background.style)} onClick={() => onChange({ background: { ...background, variant: (background.variant + 1) % (BACKGROUND_VARIANT_MAX + 1) } })}>
              <Palette aria-hidden="true" />{c.otherColours}
            </Button>
          </>
        )}
      </div>

      <BackdropCheck draft={draft} onUse={takeDraft} onCancel={() => showDraft(null)} t={t} />
    </div>
  );
}
