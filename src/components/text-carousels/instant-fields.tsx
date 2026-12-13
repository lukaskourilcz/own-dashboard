"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { ArrowLeft, ArrowRight, ImagePlus, ImageUp, SlidersHorizontal, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tooltip } from "@/components/ui/tooltip";
import type { textCarousels } from "@/lib/i18n/sections/text-carousels";
import { photoKey } from "@/lib/text-carousels/canvas";
import { addToLibrary } from "@/lib/text-carousels/deck";
import { addInstants, fanAngle, instantLookOf, moveInstant, removeInstant, replaceInstantPhoto, setInstantLook, updateInstant, type InstantPhotoChange } from "@/lib/text-carousels/instants";
import { INSTANT_INKS, INSTANT_NOTE_MAX, INSTANT_SHAPES, INSTANT_SIZES, INSTANT_TILT_MAX, MAX_INSTANTS, MAX_LIBRARY, newId, samePhoto, type CoverSlide, type Deck, type InstantPhoto, type Photo } from "@/lib/text-carousels/model";
import { cn } from "@/lib/utils";
import { PhotoDialog } from "./photo-dialog";
import { PhotoThumb } from "./photo-library";
import { Choice, RangeField, SwitchField } from "./style-controls";
import type { CarouselStore } from "./use-carousel-store";
import type { StudioRenderer } from "./use-studio-renderer";

type Strings = (typeof textCarousels)["en"];
/** The inline picker: adding frames, or putting another photo into one frame. */
type Picker = { mode: "add" } | { mode: "replace"; id: string };
/** A focus that waits until the element it names is on the page, for at most this many renders. */
const FOCUS_TRIES = 4;

/** The id of a frame's note input, so the editor can focus it after a click on the preview. */
export const instantNoteId = (fieldId: string, id: string) => `${fieldId}-instant-${id}-note`;

/** The ids of a frame's own controls. */
const rowId = (fieldId: string, id: string, part: "left" | "right" | "edit" | "remove" | "panel" | "replace" | "tilt") => `${fieldId}-instant-${id}-${part}`;

function IconButton({ id, label, onClick, disabled, expanded, controls, children }: {
  id: string;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  expanded?: boolean;
  controls?: string;
  children: React.ReactNode;
}) {
  return (
    <Tooltip content={label}>
      <Button id={id} type="button" variant="ghost" size="icon-sm" className="shrink-0" aria-label={label} aria-expanded={expanded} aria-controls={controls} disabled={disabled} onClick={onClick}>{children}</Button>
    </Tooltip>
  );
}

/** A frame's photo as it can be set: an adjustment at its default value is stored as no key. */
function photoChange(change: { zoom?: number; darken?: number; blur?: number; gray?: boolean }): InstantPhotoChange {
  const result: InstantPhotoChange = {};
  if ("zoom" in change) result.zoom = change.zoom === undefined || change.zoom <= 1 ? undefined : change.zoom;
  if ("darken" in change) result.darken = change.darken ? change.darken : undefined;
  if ("blur" in change) result.blur = change.blur ? change.blur : undefined;
  if ("gray" in change) result.gray = change.gray ? true : undefined;
  return result;
}

/**
 * The instant photos of the cover, on its Text tab: up to three photos above the title, each in an instant print
 * frame with a note written by hand. Each row has the note, a counter and buttons to move, edit and remove the
 * frame; the edit panel opens under its row and sets the frame, the tilt and the photo's crop and look. Photos come
 * from the carousel's library or a new upload through the photo dialog; a new photo joins the library and the cover
 * in one change. Every press is one step of the history, typing and a slider drag merge by key.
 */
export function InstantFields({ deck, slide, onChange, onUploaded, store, renderer, carouselId, fieldId, t }: {
  deck: Deck;
  slide: CoverSlide;
  /** The editor's history `change`. */
  onChange: (update: (deck: Deck) => Deck, key?: string) => void;
  /** The editor's record of uploads. */
  onUploaded: (photos: Photo[]) => void;
  store: CarouselStore;
  renderer: Pick<StudioRenderer, "photos" | "thumbs" | "ensure">;
  carouselId: string;
  /** The editor's field id; every id in this section starts with it. */
  fieldId: string;
  t: Strings;
}) {
  const i = t.instants;
  const l = t.library;
  const instants = slide.instants ?? [];
  const count = instants.length;
  const room = Math.max(0, MAX_INSTANTS - count);
  const look = instantLookOf(slide);
  const [editing, setEditing] = useState<string | null>(null);
  const [picker, setPicker] = useState<Picker | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [dialog, setDialog] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const addId = `${fieldId}-instant-add`;
  const pickerId = `${fieldId}-instant-picker`;
  /** The button the picker returns focus to when it closes. */
  const opener = useRef<string | null>(null);
  /**
   * How many frames the cover has, counting adds sent but not drawn yet. An upload ends after the owner may have
   * changed the cover, so the room it finds is read here and not from the render it started in.
   */
  const frames = useRef(count);
  /** The carousel's photos as the latest change left them, read the same way: the library may fill up meanwhile. */
  const library = useRef(deck.library);
  // Every render brings the true values back, also after an add that the deck did not take.
  useEffect(() => {
    frames.current = count;
    library.current = deck.library;
  });

  // Focus that waits for the element it names: a new row's note, the next row after a removal, a moved button.
  const focusTarget = useRef<{ id: string; tries: number } | null>(null);
  const focusSoon = (id: string) => {
    focusTarget.current = { id, tries: FOCUS_TRIES };
  };
  useEffect(() => {
    const target = focusTarget.current;
    if (!target) return;
    const element = document.getElementById(target.id);
    if (element && !(element as HTMLButtonElement).disabled) {
      focusTarget.current = null;
      element.focus();
      return;
    }
    // An edit that changed nothing never brings the element; the wish is dropped instead of moving focus later.
    target.tries -= 1;
    if (target.tries <= 0) focusTarget.current = null;
  });

  const { ensure } = renderer;
  // The row thumbnails are small, so small copies do; the open slide loads the frames at full size itself.
  const shownPhotos = slide.instants;
  useEffect(() => {
    if (shownPhotos?.length) void ensure(shownPhotos.map((instant) => instant.photo), "thumb");
  }, [shownPhotos, ensure]);
  useEffect(() => {
    if (picker) void ensure(deck.library, "thumb");
  }, [picker, deck.library, ensure]);

  const thumbOf = (photo: Photo) => renderer.thumbs?.get(photoKey(photo)) ?? renderer.photos.get(photoKey(photo));
  const key = (id: string, part: string) => `${slide.id}:instant:${id}:${part}`;
  const update = (id: string, change: Parameters<typeof updateInstant>[3], part?: string) => onChange((current) => updateInstant(current, slide.id, id, change), part ? key(id, part) : undefined);

  const openPicker = (next: Picker, from: string) => {
    opener.current = from;
    setPicker(next);
    setPicked([]);
    setNote(null);
    focusSoon(deck.library.length ? `${pickerId}-tile-0` : `${pickerId}-upload`);
  };
  const closePicker = (returnFocus = true) => {
    setPicker(null);
    setPicked([]);
    if (returnFocus && opener.current) focusSoon(opener.current);
  };

  /**
   * Adds `photos` to the library as the latest change left it, as the deck change does, and returns how many of
   * `others` it did not take. The library takes new photos only while it has fewer than `MAX_LIBRARY`.
   */
  const notKept = (photos: Photo[], others: Photo[]) => {
    const next = addToLibrary({ ...deck, library: library.current }, photos).library;
    library.current = next;
    return others.filter((photo) => !next.some((item) => samePhoto(item, photo))).length;
  };

  /**
   * Adds photos to the cover after the frames it has by then, and says when not all of them fit. The new ids are
   * made here, once, so the update gives the same frames however often React runs it. Returns the first new id.
   */
  const addToCover = (photos: Photo[], withLibrary: boolean): string | null => {
    const ids = photos.map(() => newId());
    const added = Math.min(Math.max(0, MAX_INSTANTS - frames.current), photos.length);
    frames.current += added;
    // Photos picked from the library are in it already; only new ones can find it full.
    const lost = withLibrary ? notKept(photos, photos.slice(added)) : 0;
    onChange((current) => addInstants(withLibrary ? addToLibrary(current, photos) : current, slide.id, photos, ids).deck);
    // Photos that fit neither on the cover nor in the full library are gone, so the note never says they are kept.
    setNote(lost ? `${i.full(MAX_INSTANTS)} ${l.full(MAX_LIBRARY)}` : added === 0 ? i.full(MAX_INSTANTS) : added < photos.length ? i.addedSome(added, photos.length) : null);
    return added > 0 ? ids[0] : null;
  };

  const confirmPick = () => {
    const photos = picked.map((chosen) => deck.library.find((photo) => photoKey(photo) === chosen)).filter((photo): photo is Photo => Boolean(photo));
    if (!picker || !photos.length) return;
    if (picker.mode === "replace") {
      const target = picker.id;
      onChange((current) => replaceInstantPhoto(current, slide.id, target, photos[0]));
      closePicker();
      return;
    }
    const first = addToCover(photos, false);
    closePicker(!first);
    if (first) focusSoon(instantNoteId(fieldId, first));
  };

  /**
   * Photos uploaded or found in the photo dialog. They are recorded as uploads first, then join the library and,
   * in the same change, the cover or the frame being replaced. The dialog keeps the `onAdd` of the render it opened
   * in, so the room on the cover and in the library is read from `frames` and `library`, and the deck from the
   * update.
   */
  const fromDialog = (photos: Photo[]) => {
    if (!photos.length) return;
    onUploaded(photos);
    if (picker?.mode === "replace") {
      const target = picker.id;
      const lost = notKept(photos, photos.slice(1));
      onChange((current) => replaceInstantPhoto(addToLibrary(current, photos), slide.id, target, photos[0]));
      setNote(lost ? l.full(MAX_LIBRARY) : null);
      setDialog(false);
      closePicker();
      return;
    }
    addToCover(photos, true);
  };

  const remove = (id: string, index: number) => {
    const neighbour = instants[index + 1] ?? instants[index - 1];
    onChange((current) => removeInstant(current, slide.id, id));
    if (editing === id) setEditing(null);
    if (picker?.mode === "replace" && picker.id === id) closePicker(false);
    focusSoon(neighbour ? instantNoteId(fieldId, neighbour.id) : addId);
  };

  const move = (id: string, index: number, by: -1 | 1) => {
    onChange((current) => moveInstant(current, slide.id, id, by));
    const to = index + by;
    // The row moves under the pressed button, which keeps focus; at the end it moved to, that button turns off and
    // the other one of the row takes focus.
    const atEnd = by === -1 ? to === 0 : to === count - 1;
    focusSoon(rowId(fieldId, id, atEnd ? (by === -1 ? "right" : "left") : by === -1 ? "left" : "right"));
  };

  const closePanel = (id: string) => {
    setEditing(null);
    focusSoon(rowId(fieldId, id, "edit"));
  };

  /** Escape closes the panel or picker it was pressed in; the editor's own shortcuts leave it alone. */
  const escape = (event: KeyboardEvent, close: () => void) => {
    if (event.key !== "Escape" || event.nativeEvent.isComposing) return;
    event.preventDefault();
    close();
  };

  const added = new Set(deck.library.flatMap((photo) => (photo.kind === "pexels" ? [photo.src] : [])));
  const replacing = picker?.mode === "replace" ? instants.findIndex((instant) => instant.id === picker.id) : -1;
  const most = picker?.mode === "replace" ? 1 : room;

  const panel = (instant: InstantPhoto, index: number) => {
    const photo = instant.photo;
    const tilt = instant.tilt ?? fanAngle(index, count);
    return (
      <div id={rowId(fieldId, instant.id, "panel")} role="group" aria-label={i.edit(index + 1)} className="mt-2 space-y-3 border-t border-border pt-3" onKeyDown={(event) => escape(event, () => closePanel(instant.id))}>
        <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
          <Choice legend={i.shape} options={INSTANT_SHAPES} value={instant.shape ?? "square"} labels={i.shapes} onChange={(shape) => update(instant.id, { shape })} />
          <div id={rowId(fieldId, instant.id, "tilt")} className="space-y-1">
            <RangeField label={i.tilt} value={tilt} min={-INSTANT_TILT_MAX} max={INSTANT_TILT_MAX} step={1} display={i.tiltValue(tilt)} help={i.tiltHelp} onChange={(next) => update(instant.id, { tilt: next }, "tilt")} />
            {instant.tilt !== undefined && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="-ml-2"
                onClick={() => {
                  update(instant.id, { tilt: null });
                  // The button goes away once the frame follows the fan; the slider it belongs to takes focus.
                  document.getElementById(rowId(fieldId, instant.id, "tilt"))?.querySelector<HTMLElement>('input[type="range"]')?.focus();
                }}
              >
                {i.tiltReset}
              </Button>
            )}
          </div>
          <RangeField label={t.photo.focusX} value={Math.round(photo.focus.x * 100)} min={0} max={100} step={1} display={`${Math.round(photo.focus.x * 100)} %`} onChange={(x) => update(instant.id, { photo: { focus: { ...photo.focus, x: x / 100 } } }, "focusX")} />
          <RangeField label={t.photo.focusY} value={Math.round(photo.focus.y * 100)} min={0} max={100} step={1} display={`${Math.round(photo.focus.y * 100)} %`} onChange={(y) => update(instant.id, { photo: { focus: { ...photo.focus, y: y / 100 } } }, "focusY")} />
          <RangeField label={l.zoom} value={photo.zoom ?? 1} min={1} max={3} step={0.05} display={`${(photo.zoom ?? 1).toFixed(2)}×`} onChange={(zoom) => update(instant.id, { photo: photoChange({ zoom }) }, "zoom")} />
          <RangeField label={l.darken} value={Math.round((photo.darken ?? 0) * 100)} min={0} max={85} step={1} display={`${Math.round((photo.darken ?? 0) * 100)} %`} onChange={(darken) => update(instant.id, { photo: photoChange({ darken: darken / 100 }) }, "darken")} />
          <RangeField label={l.blur} value={photo.blur ?? 0} min={0} max={24} step={1} display={`${photo.blur ?? 0} px`} onChange={(blur) => update(instant.id, { photo: photoChange({ blur }) }, "blur")} />
          <SwitchField label={l.gray} checked={photo.gray ?? false} onChange={(gray) => update(instant.id, { photo: photoChange({ gray }) })} />
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Button id={rowId(fieldId, instant.id, "replace")} type="button" variant="outline" size="sm" onClick={() => openPicker({ mode: "replace", id: instant.id }, rowId(fieldId, instant.id, "replace"))}>
            <ImageUp aria-hidden="true" />{i.replace}
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => closePanel(instant.id)}>{i.done}</Button>
        </div>
      </div>
    );
  };

  return (
    <section aria-labelledby={`${fieldId}-instants-title`} className="space-y-3 border-t border-border pt-4" data-testid="instant-fields">
      <div>
        <h3 id={`${fieldId}-instants-title`} className="text-sm font-semibold text-foreground">{i.title}</h3>
        <p className="text-xs text-foreground-muted">{i.help}</p>
      </div>

      {count === 0 ? (
        <p className="text-sm text-foreground-muted">{i.empty}</p>
      ) : (
        <>
          <ol className="space-y-2" aria-label={i.title}>
            {instants.map((instant, index) => {
              const noteId = instantNoteId(fieldId, instant.id);
              const open = editing === instant.id;
              return (
                <li key={instant.id} className="rounded-md border border-border p-2">
                  <div role="group" aria-label={i.photo(index + 1)} className="flex flex-wrap items-end gap-2">
                    <PhotoThumb image={thumbOf(instant.photo)} className={cn("w-14 shrink-0", instant.photo.gray && "grayscale")} />
                    <div className="min-w-40 flex-1 space-y-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <Label htmlFor={noteId}>{i.note(index + 1)}</Label>
                        <span id={`${noteId}-count`} className="text-xs tabular-nums text-foreground-muted">{i.noteCount(instant.note.length, INSTANT_NOTE_MAX)}</span>
                      </div>
                      <Input id={noteId} value={instant.note} maxLength={INSTANT_NOTE_MAX} placeholder={i.notePlaceholder} autoComplete="off" aria-describedby={`${noteId}-count`} className="max-md:text-base" onChange={(event) => update(instant.id, { note: event.target.value }, "note")} />
                    </div>
                    <div className="ml-auto flex gap-1">
                      <IconButton id={rowId(fieldId, instant.id, "left")} label={i.moveLeft(index + 1)} disabled={index === 0} onClick={() => move(instant.id, index, -1)}><ArrowLeft aria-hidden="true" /></IconButton>
                      <IconButton id={rowId(fieldId, instant.id, "right")} label={i.moveRight(index + 1)} disabled={index === count - 1} onClick={() => move(instant.id, index, 1)}><ArrowRight aria-hidden="true" /></IconButton>
                      <IconButton id={rowId(fieldId, instant.id, "edit")} label={i.edit(index + 1)} expanded={open} controls={open ? rowId(fieldId, instant.id, "panel") : undefined} onClick={() => setEditing(open ? null : instant.id)}><SlidersHorizontal aria-hidden="true" /></IconButton>
                      <IconButton id={rowId(fieldId, instant.id, "remove")} label={i.remove(index + 1)} onClick={() => remove(instant.id, index)}><Trash2 aria-hidden="true" /></IconButton>
                    </div>
                  </div>
                  {open && panel(instant, index)}
                </li>
              );
            })}
          </ol>
          {count > 1 && <p className="text-xs text-foreground-muted">{i.order}</p>}
        </>
      )}

      <div className="space-y-1">
        <Button id={addId} type="button" variant="outline" size="sm" disabled={count >= MAX_INSTANTS} aria-expanded={picker?.mode === "add"} aria-controls={picker ? pickerId : undefined} onClick={() => (picker?.mode === "add" ? closePicker() : openPicker({ mode: "add" }, addId))}>
          <ImagePlus aria-hidden="true" />{i.add}
        </Button>
        {count >= MAX_INSTANTS && <p className="text-xs text-foreground-muted">{i.full(MAX_INSTANTS)}</p>}
      </div>

      {picker && (
        <div id={pickerId} role="group" aria-labelledby={`${pickerId}-title`} className="space-y-3 rounded-md border border-border bg-surface-inset/60 p-3" onKeyDown={(event) => escape(event, () => closePicker())}>
          <div>
            <p id={`${pickerId}-title`} className="text-sm font-medium text-foreground">{picker.mode === "replace" ? i.replaceTitle(replacing + 1) : i.pickTitle}</p>
            <p className="text-xs text-foreground-muted">{i.pickHelp}</p>
            {picker.mode === "add" && <p className="text-xs text-foreground-muted">{room > 0 ? i.left(room) : i.full(MAX_INSTANTS)}</p>}
          </div>
          <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4" aria-label={l.title}>
            {deck.library.map((photo, index) => {
              const tile = photoKey(photo);
              const on = picked.includes(tile);
              const onCover = instants.some((instant) => samePhoto(instant.photo, photo));
              return (
                <li key={tile}>
                  <button
                    id={`${pickerId}-tile-${index}`}
                    type="button"
                    aria-pressed={on}
                    aria-label={l.choose(l.photo(index + 1))}
                    aria-describedby={onCover ? `${pickerId}-tile-${index}-on` : undefined}
                    disabled={!on && picker.mode === "add" && picked.length >= most}
                    onClick={() => setPicked((current) => (on ? current.filter((item) => item !== tile) : picker.mode === "replace" ? [tile] : [...current, tile].slice(0, most)))}
                    className={cn("relative block w-full rounded-md border-2 p-0.5 text-left focus-ring disabled:cursor-not-allowed disabled:opacity-50", on ? "border-primary" : "border-transparent hover:border-border-strong")}
                  >
                    <PhotoThumb image={thumbOf(photo)} className={cn(photo.gray && "grayscale")} />
                    {onCover && <span id={`${pickerId}-tile-${index}-on`} className="absolute left-1 top-1 rounded bg-surface-elevated/90 px-1 text-[10px] font-medium text-foreground">{i.onCover}</span>}
                  </button>
                </li>
              );
            })}
            <li>
              <button
                id={`${pickerId}-upload`}
                type="button"
                onClick={() => setDialog(true)}
                className="flex aspect-[4/5] w-full flex-col items-center justify-center gap-1 rounded-md border-2 border-dashed border-border p-1 text-center text-[11px] leading-tight text-foreground-muted focus-ring hover:border-border-strong hover:text-foreground"
              >
                <ImageUp aria-hidden="true" className="size-4" />{i.newPhotos}
              </button>
            </li>
          </ul>
          <div className="flex flex-wrap gap-1.5">
            <Button type="button" size="sm" disabled={!picked.length} onClick={confirmPick}>{picker.mode === "replace" ? i.replace : i.pick(picked.length)}</Button>
            <Button type="button" variant="outline" size="sm" onClick={() => closePicker()}>{i.close}</Button>
          </div>
        </div>
      )}
      <p role="status" className="text-xs text-foreground-muted">{note}</p>

      {count > 0 && (
        <div role="group" aria-labelledby={`${fieldId}-instants-look`} className="space-y-3 border-t border-border pt-3">
          <p id={`${fieldId}-instants-look`} className="text-xs font-semibold text-foreground">{i.look}</p>
          <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
            <Choice legend={i.size} options={INSTANT_SIZES} value={look.size} labels={i.sizes} onChange={(size) => onChange((current) => setInstantLook(current, slide.id, { size }))} />
            <Choice legend={i.ink} options={INSTANT_INKS} value={look.ink} labels={i.inks} onChange={(ink) => onChange((current) => setInstantLook(current, slide.id, { ink }))} />
            <SwitchField label={i.film} checked={look.film} help={i.filmHelp} onChange={(film) => onChange((current) => setInstantLook(current, slide.id, { film }))} />
          </div>
        </div>
      )}

      <PhotoDialog open={dialog} onOpenChange={setDialog} onAdd={fromDialog} store={store} carouselId={carouselId} added={added} />
    </section>
  );
}

