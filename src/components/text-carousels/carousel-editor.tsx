"use client";

import { useCallback, useDeferredValue, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent as ReactMouseEvent } from "react";
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowUpToLine,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  ClipboardCopy,
  ClipboardPaste,
  Copy,
  Download,
  Eye,
  EyeOff,
  Grid3x3,
  Keyboard,
  Maximize2,
  Merge,
  Minus,
  Paintbrush,
  Plus,
  Redo2,
  RefreshCw,
  Replace,
  Scissors,
  SquareSplitVertical,
  Trash2,
  TriangleAlert,
  Undo2,
  X,
  ImageOff,
  Image as ImageIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useConfirmation } from "@/components/ui/confirmation-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip } from "@/components/ui/tooltip";
import { useLang } from "@/lib/i18n";
import { textCarousels } from "@/lib/i18n/sections/text-carousels";
import {
  applyPhoto,
  clearPhoto,
  copyFormat,
  duplicateSlide,
  hasTextToSplit,
  insertTextSlide,
  makeDefaultStyle,
  mergeUp,
  moveOverflowOnward,
  moveSlide,
  moveSlideTo,
  removeSlide,
  removeSlides,
  pasteIntoSlide,
  resizeText,
  resplitDeck,
  shiftSentence,
  splitSlideAt,
  updateSlide,
} from "@/lib/text-carousels/deck";
import { eitherPhoto, logoContrastWarning, readUnderLogo } from "@/lib/text-carousels/canvas";
import { appendClosing, slideImages } from "@/lib/text-carousels/closing";
import { instantAt } from "@/lib/text-carousels/instant-layout";
import { ACCENT_LAYERS, markColorOf } from "@/lib/text-carousels/layout";
import { applyLook, bandInScope, resetOwnLooks, styleInScope, type LookScope } from "@/lib/text-carousels/looks";
import {
  CHANGED_ELSEWHERE,
  ACCENTS,
  BAND_POSITIONS,
  BODY_SIZE_MAX,
  BODY_SIZE_MIN,
  CAPTION_MAX,
  coverStyle,
  FORMATS,
  MAX_BODY_CHARS,
  MAX_SLIDES,
  SLIDE_WIDTH,
  slideHeight,
  slidePhoto,
  textStyle,
  THREADS_CAPTION_MAX,
  uploadPaths,
  type Accent,
  type Carousel,
  type CoverSlide,
  type CoverStyle,
  type Deck,
  type DeckStyle,
  type Photo,
  type Slide,
  type TextSlide,
  type TextStyle,
} from "@/lib/text-carousels/model";
import { cn } from "@/lib/utils";
import { CaptionPreview } from "./caption-preview";
import { CarouselCanvas, useSlideLayout } from "./carousel-canvas";
import { makeClosingSlide } from "./closing-actions";
import { ClosingFields } from "./closing-fields";
import { scrollShift, slideAfterHistoryStep, unusedUploads } from "./editor-helpers";
import { ExportDialog, hashtagCount, type ExportScope } from "./export-dialog";
import { FindDialog } from "./find-dialog";
import { FormattedField, type FormattedFieldHandle } from "./formatted-field";
import { InstantFields, instantNoteId } from "./instant-fields";
import { LogoFields, SlideLogoFields, type AutoPick } from "./logo-fields";
import { findBetterSlidePhoto } from "@/lib/text-carousels/auto-photos";
import { applyCreativeMode } from "@/lib/text-carousels/creative-modes";
import { LookPresets, LookScopeSwitch } from "./look-presets";
import { OutlineEditor } from "./outline-editor";
import { PhotoLibrary } from "./photo-library";
import { ProofDialog } from "./proof-dialog";
import { ReplaceTextDialog } from "./replace-text-dialog";
import { ResplitDialog } from "./resplit-dialog";
import { ShortcutsDialog } from "./shortcuts-dialog";
import { issuesBySlide, slideIssues, warningLevel, warningText } from "./slide-issues";
import { slideLabel, slidePositions, SlideStrip, type StripView } from "./slide-strip";
import { Choice, CoverBandOpacity, CoverStyleControls, Legend, SwitchField, TextStyleControls } from "./style-controls";
import { useDeckHistory } from "./use-deck-history";
import type { CarouselStore } from "./use-carousel-store";
import type { StudioRenderer } from "./use-studio-renderer";

type SaveState = "saved" | "dirty" | "saving" | "failed" | "conflict";
type Tab = "text" | "look" | "photos" | "carousel" | "caption";
const TABS: Tab[] = ["text", "look", "photos", "carousel", "caption"];
const SAVE_DELAY_MS = 800;
type Strings = (typeof textCarousels)["en"];

/** The two things a save writes. Decks are never changed in place, so the same deck object means the same deck. */
type Snapshot = { title: string; deck: Deck };

function sameSnapshot(a: Snapshot, b: Snapshot): boolean {
  return a.title === b.title && a.deck === b.deck;
}

/**
 * A line about the last action, shown for a few seconds. A line about an edit belongs to the deck that edit
 * made and offers Undo; the line about the slide limit belongs to the slide count it was said at. Either goes
 * away as soon as the deck or the count is another one.
 */
type Said = { text: string } & ({ deck: Deck } | { slides: number });
const SAID_MS = 6_000;
/** A paste this long, or one with a line break, is placed by the editor so it can flow on to more slides. */
const PASTE_FLOW_CHARS = 280;
const LINE_BREAK = /[\n\r\u2028\u2029]/;

/**
 * Where focus goes once the editor has drawn the change that asked for it: into the open slide's text (with the
 * caret at a character, if given) or onto a slide's thumbnail. `late` waits for a closing dialog to leave the page.
 */
type FocusRequest = ({ where: "text"; caret?: number } | { where: "thumb"; id: string }) & { late?: boolean };

const GUIDES_KEY = "ods.text-carousels.guides";

/** The grid over the preview is on unless the owner turned it off; the choice is remembered in this browser. */
function readGuides(): boolean {
  try {
    return window.localStorage.getItem(GUIDES_KEY) !== "off";
  } catch {
    return true;
  }
}

function saveGuides(on: boolean) {
  try {
    window.localStorage.setItem(GUIDES_KEY, on ? "on" : "off");
  } catch {
    // A browser that blocks storage just forgets the choice.
  }
}

type PreviewSize = "s" | "m" | "l";
const PREVIEW_SIZES: PreviewSize[] = ["s", "m", "l"];
const PREVIEW_WIDTH: Record<PreviewSize, string> = { s: "22rem", m: "30rem", l: "38rem" };
const PREVIEW_KEY = "ods.text-carousels.preview-size";

function readPreviewSize(): PreviewSize {
  try {
    const stored = window.localStorage.getItem(PREVIEW_KEY);
    return stored === "s" || stored === "l" ? stored : "m";
  } catch {
    return "m";
  }
}

/** Keys with their own meaning in the focused control, so one-key shortcuts and slide arrows leave them alone. */
const TYPING = 'input, textarea, select, [contenteditable="true"], [role="tablist"], [role="slider"], [role="radiogroup"], [role="listbox"]';
const PRESSABLE = 'button, a, [role="button"], [role="checkbox"], [role="switch"], [role="tab"]';
/** Text in a field is 16 px on a phone: iOS zooms the page in on a field with smaller text. */
const PHONE_TEXT = "max-md:text-base";
/** An open dialog; the app's dialogs leave the page when they close. */
const DIALOG = '[role="dialog"], [role="alertdialog"]';

function IconButton({ label, onClick, disabled, pressed, children }: { label: string; onClick: () => void; disabled?: boolean; pressed?: boolean; children: React.ReactNode }) {
  return (
    <Tooltip content={label}>
      <Button variant="ghost" size="icon-sm" className="shrink-0" aria-label={label} aria-pressed={pressed} disabled={disabled} onClick={onClick}>{children}</Button>
    </Tooltip>
  );
}

function AccentPicker({ value, onChange, t }: { value: Accent; onChange: (accent: Accent) => void; t: Strings }) {
  return (
    <fieldset>
      <Legend>{t.editor.accent}</Legend>
      <div className="flex gap-1">
        {ACCENTS.map((accent) => (
          <button
            key={accent}
            type="button"
            aria-pressed={value === accent}
            aria-label={t.editor.accents[accent]}
            title={t.editor.accents[accent]}
            onClick={() => onChange(accent)}
            className={cn("flex size-11 items-center justify-center rounded-md border-2 focus-ring md:size-8", value === accent ? "border-primary" : "border-border")}
          >
            <span aria-hidden="true" className="size-5 rounded-sm" style={{ background: `linear-gradient(135deg, ${ACCENT_LAYERS[accent][0]} 0 33%, ${ACCENT_LAYERS[accent][1]} 33% 66%, ${ACCENT_LAYERS[accent][2]} 66%)` }} />
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function SizeStepper({ legend, value, auto, onAuto, onChange, t }: { legend: string; value: number; auto?: boolean; onAuto?: () => void; onChange: (size: number) => void; t: Strings }) {
  return (
    <fieldset>
      <Legend>{legend}</Legend>
      <div className="flex items-center gap-1">
        {onAuto && <Button type="button" variant={auto ? "default" : "outline"} size="sm" aria-pressed={auto} onClick={onAuto}>{t.editor.sizeAuto}</Button>}
        <Button type="button" variant="outline" size="icon-sm" aria-label={t.editor.smaller} disabled={value <= BODY_SIZE_MIN} onClick={() => onChange(Math.max(BODY_SIZE_MIN, value - 1))}><Minus aria-hidden="true" /></Button>
        <span className="min-w-12 text-center text-xs tabular-nums">{t.editor.sizeFixed(value)}</span>
        <Button type="button" variant="outline" size="icon-sm" aria-label={t.editor.larger} disabled={value >= BODY_SIZE_MAX} onClick={() => onChange(Math.min(BODY_SIZE_MAX, value + 1))}><Plus aria-hidden="true" /></Button>
      </div>
    </fieldset>
  );
}

/**
 * Edits one carousel. The strip on top lists the slides: click one to edit it, tick several for bulk actions
 * (download, photo, look, hide, delete), drag to reorder. The preview shows the slide being edited exactly as it
 * downloads; the tabs beside it edit its text, its look, the photos, the whole carousel and the post caption.
 * Every change can be undone, and changes are saved on their own after a short pause.
 */
export function CarouselEditor({ carousel, store, renderer, onBack, onReload, notice }: {
  carousel: Carousel;
  store: CarouselStore;
  renderer: StudioRenderer;
  onBack: () => void;
  /** Opens the carousel again from the list, after the owner chose the version the server holds. */
  onReload: () => void;
  notice?: string | null;
}) {
  const { lang } = useLang();
  const t = textCarousels[lang];
  const e = t.editor;
  const confirm = useConfirmation();
  const fieldId = useId();
  // Edits of this carousel that an earlier editor did not get saved are picked up again, with the version they were made on.
  const [draft] = useState(() => store.unsaved(carousel.id));
  const start = draft ?? carousel;
  const [title, setTitle] = useState(start.title);
  const history = useDeckHistory(start.deck);
  const { deck, change, canUndo, canRedo } = history;
  const [activeId, setActiveId] = useState(start.deck.slides[0]?.id ?? "");
  const [checked, setChecked] = useState<ReadonlySet<string>>(new Set());
  const [tab, setTab] = useState<Tab>("text");
  const [saveState, setSaveState] = useState<SaveState>(draft ? "dirty" : "saved");
  /** The server's version these edits stand on, for the render; `base` below is the same value for the saves. */
  const [baseVersion, setBaseVersion] = useState(draft?.base ?? carousel.updatedAt);
  const [said, setSaid] = useState<Said | null>(null);
  const [formatNotice, setFormatNotice] = useState(false);
  const [gridCrop, setGridCrop] = useState(false);
  const [guides, setGuides] = useState(readGuides);
  const [previewSize, setPreviewSize] = useState<PreviewSize>(readPreviewSize);
  const [proofing, setProofing] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [view, setView] = useState<StripView>("strip");
  const [lookScope, setLookScope] = useState<LookScope>("slide");
  // The Text tab shows one slide's field or every slide's text in one column.
  const [outline, setOutline] = useState(false);
  const [exportScope, setExportScope] = useState<ExportScope | null>(null);
  const [finding, setFinding] = useState(false);
  const [fontError, setFontError] = useState(false);
  const [captionCopied, setCaptionCopied] = useState<"ok" | "failed" | null>(null);
  const [focusRequest, setFocusRequest] = useState<FocusRequest | null>(null);
  const body = useRef<FormattedFieldHandle>(null);
  const root = useRef<HTMLDivElement>(null);
  // The header wraps to more rows on a narrow window, so what sticks under it is placed by its measured height;
  // rounded down, so that no sliver of the page shows between the two.
  const header = useRef<HTMLDivElement>(null);
  const [headerHeight, setHeaderHeight] = useState(48);
  useEffect(() => {
    const element = header.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => setHeaderHeight(Math.floor(element.getBoundingClientRect().height)));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // Autosave: the latest values, one save at a time, and another pass when edits arrived during a save.
  const latest = useRef<Snapshot>({ title, deck });
  /** What the last save that worked wrote; until then the carousel as it was opened. Null while edits picked up from an earlier editor wait for their first save. */
  const stored = useRef<Snapshot | null>(draft ? null : { title: carousel.title, deck: carousel.deck });
  const isStored = useCallback(() => stored.current !== null && sameSnapshot(latest.current, stored.current), []);
  /** The server's version of the carousel these edits are made on; every save that works moves it on. */
  const base = useRef(draft?.base ?? carousel.updatedAt);
  /** The next save writes over a carousel changed elsewhere: the owner chose to keep his version. */
  const force = useRef(false);
  /** How the last save ended, for code that runs between renders. */
  const outcome = useRef<SaveState>("saved");
  /** The owner took the server's version: what this editor holds is not saved as it closes. */
  const abandoned = useRef(false);
  const running = useRef<Promise<boolean> | null>(null);
  const again = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Every upload this editor has seen: the ones in the carousel as it was opened and the ones added since. */
  const uploads = useRef(new Set([...uploadPaths(carousel.deck), ...uploadPaths(start.deck)]));
  const { save, discardUploads } = store;

  const flushRef = useRef<() => Promise<boolean>>(async () => true);
  const arm = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flushRef.current(), SAVE_DELAY_MS);
  }, []);

  /** Saves the latest values now; resolves to whether everything edited so far is saved. */
  const flush = useCallback((): Promise<boolean> => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (running.current) {
      again.current = true;
      return running.current;
    }
    setSaveState("saving");
    const settle = (state: SaveState) => {
      outcome.current = state;
      setSaveState(state);
    };
    const run = (async () => {
      try {
        let saved: Snapshot;
        do {
          again.current = false;
          saved = latest.current;
          const forced = force.current;
          force.current = false;
          base.current = await save(carousel.id, saved.title.trim().slice(0, 200), saved.deck, base.current, forced);
          stored.current = saved;
        } while (again.current && !sameSnapshot(latest.current, saved));
        // An edit made while the save was on its way is not saved yet: the status says so and the timer saves it.
        const done = sameSnapshot(latest.current, saved);
        setBaseVersion(base.current);
        settle(done ? "saved" : "dirty");
        if (!done && !timer.current) arm();
        return done;
      } catch (error) {
        settle(error instanceof Error && error.message === CHANGED_ELSEWHERE ? "conflict" : "failed");
        return false;
      } finally {
        running.current = null;
      }
    })();
    running.current = run;
    return run;
  }, [carousel.id, save, arm]);

  useEffect(() => {
    // Unchanged values (the first render, or an effect run again by Strict Mode) are not an edit.
    if (title === latest.current.title && deck === latest.current.deck) return;
    latest.current = { title, deck };
    // A carousel changed elsewhere is not saved again on its own: the owner says which version stays.
    if (outcome.current === "conflict") return;
    setSaveState((state) => (state === "saving" ? state : "dirty"));
    arm();
  }, [title, deck, arm]);
  // Edits picked up from an earlier editor are saved without waiting for a new one.
  useEffect(() => {
    if (draft) arm();
  }, [draft, arm]);
  // The list is read again when the window is used again. A version newer than the one this editor stands on was
  // written elsewhere: with nothing unsaved here the editor opens it, otherwise the owner says which one stays.
  const newerElsewhere = saveState !== "saving" && Date.parse(carousel.updatedAt) > Date.parse(baseVersion);
  const shownState: SaveState = newerElsewhere && saveState !== "saved" ? "conflict" : saveState;
  useEffect(() => {
    if (!newerElsewhere || saveState !== "saved") return;
    abandoned.current = true;
    onReload();
  }, [newerElsewhere, saveState, onReload]);

  // Unsaved edits are saved when the editor closes or the page is hidden, and the page warns before it is left with them.
  const pending = shownState !== "saved";
  const discardRef = useRef(discardUploads);
  useEffect(() => {
    flushRef.current = flush;
    discardRef.current = discardUploads;
  });
  // Closing the editor saves what is left and only then removes the uploads the carousel no longer uses. Until
  // then they stay in storage, because Undo can bring a removed photo back.
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    // One set for the editor's whole life; photos added later are in it by the time the editor closes.
    const seen = uploads.current;
    return () => {
      mounted.current = false;
      if (timer.current) clearTimeout(timer.current);
      // In development React takes a new component down for a moment and puts it back; that is not a close.
      queueMicrotask(() => {
        if (mounted.current || abandoned.current) return;
        void (async () => {
          const saved = running.current || !isStored() ? await flushRef.current() : true;
          const unused = saved ? unusedUploads(seen, latest.current.deck) : [];
          if (unused.length) void discardRef.current(unused);
        })();
      });
    };
  }, [isStored]);
  useEffect(() => {
    if (!pending) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [pending]);
  useEffect(() => {
    // A hidden page may never come back (a tab closed on a phone), so edits are saved as it hides.
    const onHide = () => {
      if (document.visibilityState === "hidden" && !isStored()) void flushRef.current();
    };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, [isStored]);

  const { ensure, ensureFonts } = renderer;
  // Every slide's pictures load as small copies for the thumbnails: its photo, its covers and shop logos, the photos
  // in its instant frames and the owner's logo where it shows. The full size loads for the open slide only.
  useEffect(() => {
    void ensure([deck.photo, ...deck.slides.flatMap((item) => [item.photo, ...slideImages(deck, item)])], "thumb");
  }, [deck, ensure]);
  useEffect(() => {
    ensureFonts(deck).then(() => setFontError(false), () => setFontError(true));
  }, [deck, ensureFonts]);

  const index = Math.max(0, deck.slides.findIndex((item) => item.id === activeId));
  const slide = deck.slides[index];
  const activePhoto = slidePhoto(deck, slide);
  // Asked again when a small copy arrives and on an edit: a full photo that failed once would otherwise never be
  // tried again while its slide stays open, and the preview would stay on the 400 px copy. A photo that is loaded,
  // loading or failed in the last half minute is skipped, so this does not loop.
  const photoVersion = renderer.version;
  useEffect(() => {
    void ensure([activePhoto, ...slideImages(deck, slide)]);
  }, [activePhoto, slide, deck, photoVersion, ensure]);
  const positions = slidePositions(deck);
  const layout = useSlideLayout(slide, deck, renderer, positions.get(slide.id));
  // What Auto draws and whether the logo is hard to see, read on what the preview shows: full photos, else small
  // copies. A slide that was never opened has only its small copies, so the strip's marks read those too.
  const previewPhotos = useMemo(() => eitherPhoto(renderer.photos, renderer.thumbs), [renderer]);
  const autoPick: AutoPick = useMemo(() => (layout?.logo ? readUnderLogo(layout, previewPhotos)?.auto ?? null : null), [layout, previewPhotos]);
  const logoContrast = useMemo(() => (layout ? logoContrastWarning(layout, previewPhotos) : null), [layout, previewPhotos]);
  const canMeasure = renderer.measureFor && renderer.fontsReady(deck) ? renderer.measureFor : null;
  // Every slide is laid out again to find the ones to fix; deferred, so typing in a long carousel stays quick.
  const checkedDeck = useDeferredValue(deck);
  const issues = useMemo(
    () => (renderer.measureFor && renderer.fontsReady(checkedDeck) ? slideIssues(checkedDeck, renderer.measureFor, t, previewPhotos) : []),
    [checkedDeck, renderer, previewPhotos, t],
  );
  const issueMarks = useMemo(() => issuesBySlide(issues), [issues]);
  /** How many slides hold more text than fits at their size. */
  const crowded = useMemo(() => new Set(issues.filter((issue) => issue.kind === "overflow" || issue.kind === "shrunk").map((issue) => issue.slideId)).size, [issues]);
  const selected = deck.slides.filter((item) => checked.has(item.id)).map((item) => item.id);
  const selectedSet = new Set(selected);
  const textSlide = slide.kind === "text" ? (slide as TextSlide) : null;
  const coverSlide = slide.kind === "cover" ? (slide as CoverSlide) : null;
  const closingSlide = slide.kind === "closing" ? slide : null;
  // The closing slide always stays last: it cannot move or be copied, and no slide moves past it.
  const beforeClosing = deck.slides[index + 1]?.kind === "closing";
  const next = deck.slides[index + 1];
  const canPush = textSlide !== null && shiftSentence(deck, slide.id, "push").moved;
  const canPull = textSlide !== null && shiftSentence(deck, slide.id, "pull").moved;

  const changeSlide = (next: Partial<Slide>, key?: string) => change((current) => updateSlide(current, slide.id, next), key ? `${slide.id}:${key}` : undefined);
  // With nothing ticked, "selected" has no slides of its own and falls back to the slide being edited.
  const scope: LookScope = lookScope === "selected" && !selected.length ? "slide" : lookScope;
  const changeStyle = (next: Partial<TextStyle>, key: string) => change((current) => styleInScope(current, scope, slide.id, selected, next), `style:${scope}:${slide.id}:${key}`);
  // The band place follows "Applies to" like the controls beside it.
  const changeBand = (band: TextSlide["band"]) => change((current) => bandInScope(current, scope, slide.id, selected, band));
  const changeDeckStyle = (next: Partial<DeckStyle>, key: string) => change((current) => ({ ...current, style: { ...current.style, ...next } }), `deck:${key}`);
  const changeCover = (next: Partial<CoverStyle>, key: string) => change((current) => {
    const cover = current.slides.find((item) => item.id === slide.id);
    if (cover?.kind !== "cover") return current;
    // A value of undefined clears the cover's own choice, so the cover follows the carousel there again. A cover
    // with nothing of its own left keeps no style.
    const style = Object.fromEntries(Object.entries({ ...cover.style, ...next }).filter(([, value]) => value !== undefined)) as Partial<CoverStyle>;
    return updateSlide(current, slide.id, { style: Object.keys(style).length ? style : undefined } as Partial<CoverSlide>);
  }, `cover:${slide.id}:${key}`);

  /** Applies an edit that makes a new slide and shows that slide; the edit is computed once, so its new id is known. */
  const withNew = (result: { deck: Deck; id: string | null; reason?: "full" | "edge" }) => {
    if (!result.id) {
      // No new slide: the carousel is full, or the caret is at an end of the text, where there is nothing to split off.
      if (result.reason === "edge") setSaid({ text: e.splitEdge, slides: deck.slides.length });
      else if (deck.slides.length >= MAX_SLIDES) setSaid({ text: e.full, slides: deck.slides.length });
      return;
    }
    change(() => result.deck);
    setActiveId(result.id);
    // The new slide is there to be written: its text opens with the caret at the start.
    setTab("text");
    setFocusRequest({ where: "text", caret: 0 });
  };
  const [closingBusy, setClosingBusy] = useState(false);
  const [refreshingSlideId, setRefreshingSlideId] = useState<string | null>(null);
  const [refreshNotice, setRefreshNotice] = useState<string | null>(null);
  const refreshPagesRef = useRef(new Map<string, number>());

  const refreshSlidePhoto = async (slideId: string) => {
    if (store.preview || refreshingSlideId) return;
    const target = deck.slides.find((item) => item.id === slideId);
    if (!target || target.kind === "closing") return;
    setRefreshingSlideId(slideId);
    setRefreshNotice(null);
    try {
      const startPage = refreshPagesRef.current.get(slideId) ?? 1;
      const found = await findBetterSlidePhoto(deck, target, {
        search: store.search,
        generatePhoto: store.generatePhoto,
        carouselId: carousel.id,
      }, startPage);
      if (!found) {
        setRefreshNotice(t.library.refreshNoPhoto);
        return;
      }
      refreshPagesRef.current.set(slideId, startPage >= 5 ? 1 : startPage + 1);
      if (found.photo.kind === "upload") recordUploads([found.photo]);
      change((current) => applyPhoto(current, found.photo, [slideId]));
      setRefreshNotice(t.library.refreshDone(found.query));
    } finally {
      setRefreshingSlideId(null);
    }
  };
  /**
   * Opens the closing slide, or adds one: a copy of the last closing slide of another carousel with its pictures
   * uploaded again here, or a new one. The copy takes a moment, and the owner may go on editing meanwhile, so
   * the slide joins the deck as it is then; when that deck is full or has a closing slide by now, nothing joins.
   */
  const addClosing = async () => {
    const existing = deck.slides.find((item) => item.kind === "closing");
    if (existing) {
      setActiveId(existing.id);
      setView("strip");
      setTab("text");
      return;
    }
    if (deck.slides.length >= MAX_SLIDES) return setSaid({ text: t.closing.full, slides: deck.slides.length });
    setClosingBusy(true);
    try {
      const made = await makeClosingSlide(store, carousel.id, t.closing.defaultCaption);
      // Uploads finished after the editor closed stay in the carousel's folder until the carousel is deleted.
      if (!mounted.current) return;
      recordUploads(made.uploads);
      const current = latest.current.deck;
      const result = appendClosing(current, made.slide);
      if (result === current) {
        if (current.slides.length >= MAX_SLIDES) setSaid({ text: t.closing.full, slides: current.slides.length });
        return;
      }
      change(() => result);
      setActiveId(made.slide.id);
      setView("strip");
      setTab("text");
      setFocusRequest({ where: "text", caret: 0 });
      if (made.failed) setSaid({ text: t.closing.copyFailed(made.failed), deck: result });
      else if (made.copied) setSaid({ text: t.closing.copied, deck: result });
    } catch {
      if (mounted.current) setSaid({ text: t.closing.uploadFailed, slides: latest.current.deck.slides.length });
    } finally {
      if (mounted.current) setClosingBusy(false);
    }
  };
  /** Says what an edit did, with Undo beside it, until the deck changes again or a few seconds pass. */
  const say = (text: string, result: Deck) => setSaid({ text, deck: result });
  const recordUploads = (photos: Photo[]) => {
    for (const photo of photos) if (photo.kind === "upload") uploads.current.add(photo.path);
  };
  /** Undo and Redo show the slide the step changed, so the editor never points at a slide that is gone. */
  const stepHistory = (target: Deck | null, step: () => void): string | null => {
    if (!target) return null;
    const shown = slideAfterHistoryStep(deck, target, slide.id);
    setActiveId(shown);
    setSaid(null);
    step();
    return shown;
  };
  const undo = () => stepHistory(history.undoDeck, history.undo);
  const redo = () => stepHistory(history.redoDeck, history.redo);
  /** Undo from the line about the last action. The button goes away with the line, so focus moves to the slide the step opened. */
  const undoSaid = () => {
    const shown = undo();
    if (shown) setFocusRequest({ where: "thumb", id: shown });
  };
  const go = (step: number) => {
    const next = deck.slides[Math.min(deck.slides.length - 1, Math.max(0, index + step))];
    if (next) setActiveId(next.id);
  };
  const setTicks = (ids: string[], on: boolean) => setChecked((current) => {
    const next = new Set(current);
    for (const id of ids) {
      if (on) next.add(id);
      else next.delete(id);
    }
    return next;
  });
  const selectAll = () => setChecked(new Set(deck.slides.map((item) => item.id)));
  /** Opens a slide for editing; from the overview that also means back to the strip with the editor under it. */
  const openSlide = (id: string) => {
    setActiveId(id);
    setView("strip");
  };
  /**
   * Opens a slide with the caret in its text: from "slides to fix", from Find and from the check before a
   * download. A dialog that closes at the same moment is still on the page then, so focus waits for it to go.
   */
  const editText = (id: string, afterDialog = false) => {
    openSlide(id);
    setTab("text");
    setFocusRequest({ where: "text", late: afterDialog });
  };
  /** The next slide after this one that has something to fix, wrapping round to the start. */
  const openNextIssue = () => {
    const order = [...deck.slides.slice(index + 1), ...deck.slides.slice(0, index + 1)];
    const target = order.find((item) => issueMarks.has(item.id));
    if (target) editText(target.id);
  };
  const openExport = (scope: ExportScope) => setExportScope(scope);

  const splitAtCaret = () => {
    const caret = body.current?.caret();
    if (caret !== null && caret !== undefined) withNew(splitSlideAt(deck, slide.id, caret));
  };
  /** Joins a text slide into the one before it and says why when the two cannot be joined. Returns the slide that holds both. */
  const joinUp = (id: string): { id: string; offset: number } | null => {
    const at = deck.slides.findIndex((item) => item.id === id);
    if (deck.slides[at]?.kind !== "text" || deck.slides[at - 1]?.kind !== "text") return null;
    const result = mergeUp(deck, id);
    if (!result.id) {
      setSaid({ text: result.reason === "quotes" ? e.mergeBothQuotes : e.mergeTooLong, slides: deck.slides.length });
      return null;
    }
    change(() => result.deck);
    setActiveId(result.id);
    return { id: result.id, offset: result.offset };
  };
  const joinNext = () => {
    if (textSlide && next?.kind === "text") joinUp(next.id);
  };
  /** Backspace at the start of the text joins the slide into the one before; Delete at the end takes in the next one. The caret stays at the join. */
  const joinAtEdge = (edge: "start" | "end"): boolean => {
    const lower = edge === "start" ? slide : next;
    const upper = edge === "start" ? deck.slides[index - 1] : slide;
    if (!textSlide || lower?.kind !== "text" || upper?.kind !== "text") return false;
    const joined = joinUp(lower.id);
    if (joined) setFocusRequest({ where: "text", caret: edge === "start" ? joined.offset : Math.max(0, Math.min(textSlide.body.length, joined.offset - 1)) });
    return true;
  };
  /**
   * A paste into the text of slide `id`. A long paste, or one with line breaks, is cleaned the way a new story is
   * and flows on to new slides when the slide cannot hold it. False: the paste is left to the browser, as a short
   * one on one line is. True: it was taken and nothing changed. Otherwise the place right after the pasted text.
   */
  const pasteInto = (id: string, text: string, start: number, end: number): boolean | { slideId: string; offset: number } => {
    const target = deck.slides.find((item) => item.id === id);
    if (target?.kind !== "text") return false;
    const fitsField = target.body.length - Math.abs(end - start) + text.length <= MAX_BODY_CHARS;
    if (!canMeasure) {
      // Nothing can be split before the font is there. The browser would cut a text longer than the field at the
      // field's limit and say nothing, so that paste is not made and a line says why.
      if (!fitsField) setSaid({ text: e.pasteNoFont, slides: deck.slides.length });
      return !fitsField;
    }
    if (fitsField && text.length < PASTE_FLOW_CHARS && !LINE_BREAK.test(text.trim())) return false;
    const result = pasteIntoSlide(deck, id, start, end, text, canMeasure);
    if (result.deck === deck) {
      // Nothing of it fits because the carousel is full; a paste of white space only is the browser's.
      if (result.truncated) setSaid({ text: e.pasteNoRoom, slides: deck.slides.length });
      return result.truncated;
    }
    change(() => result.deck);
    setActiveId(result.caret.slideId);
    if (result.truncated) say(e.pasteCut, result.deck);
    else if (result.added) say(e.pasteAdded(result.added), result.deck);
    return result.caret;
  };
  /** A paste into the open slide's text field; the caret goes right after the pasted text. True when the paste was taken. */
  const pasteText = (text: string, start: number, end: number): boolean => {
    const taken = pasteInto(slide.id, text, start, end);
    if (typeof taken === "object") setFocusRequest({ where: "text", caret: taken.offset });
    return taken !== false;
  };
  const moveSentence = (direction: "push" | "pull") => {
    const result = shiftSentence(deck, slide.id, direction);
    if (result.moved) change(() => result.deck);
  };
  /** Text a slide cannot hold moves on through the slides after it; without an id, through the whole carousel. */
  const passOverflowOn = (fromId?: string) => {
    if (!canMeasure) return;
    const result = moveOverflowOnward(deck, canMeasure, fromId);
    if (result.deck === deck) {
      if (result.truncated) setSaid({ text: e.movedOnFull, slides: deck.slides.length });
      return;
    }
    change(() => result.deck);
    say(result.truncated ? e.movedOnFull : e.movedOn(result.moved), result.deck);
    // The button pressed goes away with the warning it stood under; focus returns to the text.
    setFocusRequest({ where: "text" });
  };
  /** Deletes one slide without asking: the line that says so offers Undo. The last slide always stays. */
  const removeOne = (id: string): string | null => {
    const at = deck.slides.findIndex((item) => item.id === id);
    const result = removeSlide(deck, id);
    if (at < 0 || result === deck) return null;
    const open = id === slide.id ? (deck.slides[at + 1] ?? deck.slides[at - 1]).id : slide.id;
    change(() => result);
    setActiveId(open);
    say(e.slideDeleted(1), result);
    return open;
  };
  /** Delete on a thumbnail: that thumbnail goes away, so focus moves to the one of the slide now open. */
  const removeFromStrip = (id: string) => {
    const open = removeOne(id);
    if (open) setFocusRequest({ where: "thumb", id: open });
  };
  const removeChecked = async () => {
    const ok = await confirm({ title: e.removeSelectedTitle(selected.length), description: e.removeSelectedBody, confirmLabel: e.removeSelected(selected.length), cancelLabel: t.cancel, destructive: true });
    if (!ok) return;
    const result = removeSlides(deck, selectedSet);
    const stays = (item: Slide) => result.slides.includes(item);
    // The slide being edited stays open; when it was deleted, the nearest slide that is left takes its place.
    const open = stays(slide) ? slide : deck.slides.slice(index + 1).find(stays) ?? deck.slides.slice(0, index).reverse().find(stays) ?? result.slides[0];
    change(() => result);
    setChecked(new Set());
    setActiveId(open.id);
    say(e.slideDeleted(deck.slides.length - result.slides.length), result);
    // The bar with the Delete button goes away with the ticks; focus moves to the open slide instead of the page.
    setFocusRequest({ where: "thumb", id: open.id, late: true });
  };
  const setHidden = (ids: string[], hidden: boolean) => change((current) => ({ ...current, slides: current.slides.map((item) => (ids.includes(item.id) ? { ...item, hidden } : item)) }));

  /** The dialog that splits the text again, open on a number of text slides or on automatic (null). */
  const [resplitting, setResplitting] = useState<{ slides: number | null } | null>(null);
  /** Nothing to split: the slide font is still loading or no text slide has text a split would keep. Both buttons that open the dialog are off then. */
  const nothingToSplit = !canMeasure || !deck.slides.some(hasTextToSplit);
  /**
   * Splits the text again. A split that made the text smaller leaves the size the owner asked for in the deck
   * (`askedSize`) and the next split asks for it again. It travels with the deck, so that also works in a carousel
   * opened again and after Undo.
   */
  const resplit = (slides: number | null) => {
    setResplitting(null);
    if (!canMeasure) return;
    const { deck: next, truncated, rest, count: held } = resplitDeck(deck, canMeasure, { slides: slides ?? undefined });
    change(() => next);
    setActiveId(next.slides[0]?.id ?? "");
    setChecked(new Set());
    setFormatNotice(false);
    const count = next.slides.filter((item) => item.kind === "text").length;
    // Text that no longer fits the slide limit is out of the deck after the split; Undo is the way back to it.
    // A number of slides the text could not have is named too.
    const done = held?.outcome === "more" ? e.resplitMore(count, held.asked) : held?.outcome === "fewer" ? e.resplitFewer(count, held.asked) : e.resplitDone(count);
    // A text size the split changed is named too, so the owner does not have to find it out from the slides.
    const size = next.bodySize === deck.bodySize ? "" : ` ${e.resplitSize(next.bodySize, deck.bodySize)}`;
    say((truncated && rest.length ? e.resplitCut(count, rest.join("\n\n").length) : done) + size, next);
  };
  /** Replace all in the Find dialog; the line about it is still there, with Undo, when the dialog closes. */
  const replaceAll = (update: (deck: Deck) => Deck, count: number) => {
    const result = update(deck);
    change(() => result);
    say(t.find.replaced(count), result);
  };
  /** The dialog that loads a whole new text into the carousel. */
  const [replacing, setReplacing] = useState(false);
  /** The text was replaced: one step for Undo, the first text slide open, and a line that says what came out. */
  const replaceText = (next: Deck, notice: string) => {
    setReplacing(false);
    change(() => next);
    setActiveId((next.slides.find((item) => item.kind === "text") ?? next.slides[0]).id);
    setChecked(new Set());
    say(notice, next);
  };

  const line = said && ("deck" in said ? said.deck === deck : said.slides === deck.slides.length) ? said : null;
  useEffect(() => {
    // The Find dialog covers the line, so its few seconds start when the dialog has closed.
    if (!said || finding) return;
    const timeout = setTimeout(() => setSaid(null), SAID_MS);
    return () => clearTimeout(timeout);
  }, [said, finding]);

  /** Focuses the open slide's text: the slide text, or the title on a cover. */
  const focusText = useCallback((caret?: number) => {
    if (body.current) return body.current.focus(caret);
    const title = document.getElementById(`${fieldId}-title`);
    if (!(title instanceof HTMLInputElement)) return;
    title.focus();
    if (caret !== undefined) title.setSelectionRange(caret, caret);
  }, [fieldId]);
  /**
   * The instant photo of the open cover under a click on the preview, found with the canvas element's own box in
   * slide pixels; null off every frame and on other slides.
   */
  const instantUnder = (event: ReactMouseEvent<HTMLElement>): string | null => {
    if (!coverSlide || !layout) return null;
    const box = event.currentTarget.querySelector("canvas")?.getBoundingClientRect();
    if (!box?.width || !box.height) return null;
    return instantAt(layout.ops, ((event.clientX - box.left) / box.width) * SLIDE_WIDTH, ((event.clientY - box.top) / box.height) * layout.height);
  };
  useEffect(() => {
    if (!focusRequest) return;
    const apply = () => {
      if (focusRequest.where === "thumb") document.getElementById(`carousel-thumb-${focusRequest.id}`)?.focus();
      else focusText(focusRequest.caret);
    };
    if (!focusRequest.late) return apply();
    const timeout = setTimeout(apply, 0);
    return () => clearTimeout(timeout);
  }, [focusRequest, focusText]);

  const toggleGuides = () => {
    const next = !guides;
    setGuides(next);
    saveGuides(next);
  };
  const choosePreviewSize = (size: PreviewSize) => {
    setPreviewSize(size);
    try {
      window.localStorage.setItem(PREVIEW_KEY, size);
    } catch {
      // A browser that blocks storage just forgets the choice.
    }
  };

  /**
   * The shortcuts listed in `shortcuts-dialog.tsx`, heard on the window so they also work when focus has fallen
   * to the page: after a click on the preview, or when the focused button went away. Left alone are keys pressed
   * while a dialog is open, keys another control has already used, and keys typed into a field outside the editor.
   */
  const onShortcut = (event: globalThis.KeyboardEvent) => {
    const editor = root.current;
    // No box means the editor is hidden or no longer on the page.
    if (event.defaultPrevented || !editor || editor.getClientRects().length === 0) return;
    const target = event.target instanceof HTMLElement ? event.target : document.body;
    if (target.closest(DIALOG) || document.querySelector(DIALOG)) return;
    if (target.closest(TYPING) && !editor.contains(target)) return;
    const mod = event.metaKey || event.ctrlKey;
    const key = event.key;
    const letter = key.toLowerCase();
    const run = (action: () => void) => {
      event.preventDefault();
      action();
    };
    if (event.altKey && !mod && (key === "ArrowUp" || key === "ArrowDown")) {
      const step = key === "ArrowUp" ? -1 : 1;
      run(() => (event.shiftKey ? change((current) => moveSlide(current, slide.id, step)) : go(step)));
      return;
    }
    if (mod && !event.altKey) {
      // The name field keeps the browser's own undo.
      if (target.id === `${fieldId}-name` && letter !== "s") return;
      if (letter === "z" && !event.shiftKey) run(undo);
      else if ((letter === "z" && event.shiftKey) || letter === "y") run(redo);
      else if (key === "Enter" && event.shiftKey) run(joinNext);
      else if (key === "Enter") run(splitAtCaret);
      else if (letter === "d" && !event.shiftKey) run(() => withNew(duplicateSlide(deck, slide.id)));
      else if (letter === "a" && !event.shiftKey && !target.closest(TYPING)) run(selectAll);
      else if (letter === "f" && !event.shiftKey) run(() => setFinding(true));
      else if (letter === "s" && !event.shiftKey) run(() => void flush());
      else if (letter === "e" && event.shiftKey) run(() => openExport(selected.length ? "selected" : "all"));
      return;
    }
    if (event.altKey || target.closest(TYPING)) return;
    if (key === "ArrowLeft") run(() => go(-1));
    else if (key === "ArrowRight") run(() => go(1));
    else if (key === "?") run(() => setShortcutsOpen(true));
    // The shell arms its "g, then a letter" go-to chord on a plain g, so the grid takes Shift + G.
    else if (letter === "g" && event.shiftKey) run(toggleGuides);
    else if (key === "Escape" && selected.length) run(() => setChecked(new Set()));
    else if (key === " " && !target.closest(PRESSABLE)) run(() => setProofing(true));
  };
  // One listener for the editor's life; it calls the handler of the latest render.
  const shortcut = useRef(onShortcut);
  useLayoutEffect(() => {
    shortcut.current = onShortcut;
  });
  useEffect(() => {
    const listen = (event: globalThis.KeyboardEvent) => shortcut.current(event);
    window.addEventListener("keydown", listen);
    return () => window.removeEventListener("keydown", listen);
  }, []);
  const onTabKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const at = TABS.indexOf(tab);
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!step && event.key !== "Home" && event.key !== "End") return;
    event.preventDefault();
    const next = event.key === "Home" ? TABS[0] : event.key === "End" ? TABS[TABS.length - 1] : TABS[(at + step + TABS.length) % TABS.length];
    setTab(next);
    document.getElementById(`${fieldId}-tab-${next}`)?.focus();
  };
  // Where the tabs are one scrolling row, the open tab stays in view, also when a button elsewhere opened it.
  const tabList = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = tabList.current;
    const open = document.getElementById(`${fieldId}-tab-${tab}`);
    if (row && open) row.scrollLeft += scrollShift(row.getBoundingClientRect(), open.getBoundingClientRect());
  }, [tab, fieldId]);

  const status = shownState === "saving" ? e.saving : shownState === "dirty" ? e.unsaved : shownState === "failed" ? e.saveFailed : shownState === "conflict" ? e.saveConflict : e.saved;

  /** Back saves what is left first. When that does not work the owner is asked, because the edits then live in this page only. */
  const leave = async () => {
    let saved = running.current === null && isStored();
    // An edit made while a save was on its way needs one more save.
    for (let attempt = 0; !saved && attempt < 3; attempt += 1) {
      saved = await flush();
      if (!saved && (outcome.current === "failed" || outcome.current === "conflict")) break;
    }
    if (saved || (await confirm({ title: e.leaveUnsavedTitle, description: e.leaveUnsavedBody, confirmLabel: e.leaveUnsaved, cancelLabel: e.stay }))) onBack();
  };
  const keepMine = () => {
    force.current = true;
    void flush();
  };
  const loadOther = async () => {
    const ok = await confirm({ title: e.loadOtherTitle, description: e.loadOtherBody, confirmLabel: e.loadOther, cancelLabel: t.cancel, destructive: true });
    if (!ok) return;
    abandoned.current = true;
    if (timer.current) clearTimeout(timer.current);
    await store.reload(carousel.id).catch(() => undefined);
    onReload();
  };
  const warnings = logoContrast ? [...(layout?.warnings ?? []), logoContrast] : layout?.warnings ?? [];
  const label = slideLabel(slide, deck, t, positions);
  const look = textSlide ? textStyle(deck, textSlide) : null;
  const ownLook = Boolean(textSlide?.style && Object.keys(textSlide.style).length);
  const hashtags = hashtagCount(deck.caption);

  const copyCaption = async () => {
    try {
      await navigator.clipboard.writeText(deck.caption);
      setCaptionCopied("ok");
    } catch {
      setCaptionCopied("failed");
    }
  };

  return (
    // `--stuck-header` is how much of the window's top the header covers while the page scrolls: nothing on a
    // phone, where the header scrolls away, and its height from md up, where it sticks. The picture on a narrow
    // window and the thumbnails keep clear of it.
    <div ref={root} className={cn("space-y-4 [--stuck-header:0px] md:[--stuck-header:var(--editor-header)]", selected.length > 0 && "pb-16")} data-testid="carousel-editor" style={{ "--editor-header": `${headerHeight}px` } as CSSProperties}>
      <div ref={header} className="-mx-4 flex flex-wrap items-center gap-x-1.5 gap-y-1 border-b border-border bg-background/95 px-4 py-1.5 backdrop-blur md:sticky md:top-0 md:z-20 md:-mx-6 md:px-6">
        <IconButton label={e.back} onClick={() => void leave()}><ArrowLeft aria-hidden="true" /></IconButton>
        <Input
          id={`${fieldId}-name`}
          aria-label={e.name}
          value={title}
          maxLength={200}
          onChange={(event) => setTitle(event.target.value)}
          className="h-11 min-w-0 flex-1 basis-40 border-transparent bg-transparent px-2 text-sm font-semibold shadow-none hover:border-border focus-visible:border-border max-md:text-base sm:max-w-sm md:h-8"
        />
        {/* Autosave runs all the time, so its status is shown but not read out; only a save that failed is announced. */}
        {shownState === "failed" || shownState === "conflict" ? (
          <span role="alert" className="mr-auto text-xs text-destructive max-sm:order-last max-sm:basis-full">{status}</span>
        ) : (
          <span role="status" aria-live="off" className="mr-auto text-xs text-foreground-muted max-sm:order-last max-sm:basis-full">{status}</span>
        )}
        {shownState === "failed" && <Button variant="outline" size="sm" onClick={() => { void flush(); setFocusRequest({ where: "thumb", id: slide.id }); }}>{e.retrySave}</Button>}
        {shownState === "conflict" && (
          <>
            <Button variant="outline" size="sm" onClick={() => { keepMine(); setFocusRequest({ where: "thumb", id: slide.id }); }}>{e.keepMine}</Button>
            <Button variant="outline" size="sm" onClick={() => void loadOther()}>{e.loadOther}</Button>
          </>
        )}
        {issueMarks.size > 0 && (
          <Tooltip content={e.issuesHelp}>
            <Button variant="outline" size="sm" onClick={openNextIssue} data-testid="carousel-issues">
              <TriangleAlert aria-hidden="true" className={[...issueMarks.values()].some((issue) => issue.level === "error") ? "text-destructive" : "text-warning"} />{e.issues(issueMarks.size)}
            </Button>
          </Tooltip>
        )}
        <div className="flex flex-wrap items-center gap-1">
          <IconButton label={`${e.undo} (Cmd/Ctrl + Z)`} disabled={!canUndo} onClick={undo}><Undo2 aria-hidden="true" /></IconButton>
          <IconButton label={`${e.redo} (Cmd/Ctrl + Shift + Z)`} disabled={!canRedo} onClick={redo}><Redo2 aria-hidden="true" /></IconButton>
          <IconButton label={e.find} onClick={() => setFinding(true)}><Replace aria-hidden="true" /></IconButton>
          <IconButton label={e.shortcuts} onClick={() => setShortcutsOpen(true)}><Keyboard aria-hidden="true" /></IconButton>
          <Button size="sm" disabled={!renderer.measureFor} onClick={() => openExport(selected.length ? "selected" : "all")}><Download aria-hidden="true" />{selected.length ? e.downloadSelected(selected.length) : e.downloadAll}</Button>
        </div>
      </div>

      {store.preview && <p className="text-xs text-foreground-muted">{e.preview}</p>}
      {notice && <p role="alert" className="text-sm text-warning">{notice}</p>}
      {refreshNotice && <p role="status" className="text-sm text-foreground-muted">{refreshNotice}</p>}
      {renderer.status === "loading" && <p role="status" className="text-sm text-foreground-muted">{e.fonts}</p>}
      {(renderer.status === "failed" || fontError) && <p role="alert" className="text-sm text-destructive">{e.fontsFailed}</p>}

      <SlideStrip
        deck={deck}
        renderer={renderer}
        activeId={slide.id}
        selected={selectedSet}
        issues={issueMarks}
        view={view}
        onView={setView}
        onActivate={openSlide}
        onStep={setActiveId}
        onRemove={removeFromStrip}
        onSelect={setTicks}
        onSelectAll={selectAll}
        onAdd={() => { withNew(insertTextSlide(deck, deck.slides[deck.slides.length - 1].id)); setView("strip"); }}
        onMove={(id, to) => change((current) => moveSlideTo(current, id, to))}
        onChangeCount={() => setResplitting({ slides: Math.max(1, deck.slides.filter((item) => item.kind === "text").length) })}
        changeCountDisabled={nothingToSplit}
        onClosing={() => void addClosing()}
        closingBusy={closingBusy}
        onRefreshPhoto={store.preview ? undefined : (id) => void refreshSlidePhoto(id)}
        refreshingSlideId={refreshingSlideId}
        t={t}
      />
      {view === "grid" && <p className="text-xs text-foreground-muted">{e.viewGridHelp}</p>}

      {/* Two columns on a wide window: the preview stays put beside the fields. On a narrow one everything is one
          column and the left column's box is dropped (`contents`), so that the picture can stick to the top of
          the window for as long as the fields below it scroll. */}
      <div className={view === "grid" ? "hidden" : "lg:grid lg:grid-cols-[minmax(0,var(--preview-width))_minmax(22rem,1fr)] lg:gap-4"} style={{ "--preview-width": PREVIEW_WIDTH[previewSize] } as CSSProperties}>
        <div className="space-y-2 max-lg:contents lg:sticky lg:top-[calc(var(--editor-header)+0.5rem)] lg:self-start">
          <div role="toolbar" aria-label={e.slideActions} className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
            <div className="flex items-center gap-0.5">
              <IconButton label={e.previous} disabled={index === 0} onClick={() => go(-1)}><ChevronLeft aria-hidden="true" /></IconButton>
              <span className="min-w-12 text-center text-xs tabular-nums text-foreground-muted">{index + 1} / {deck.slides.length}</span>
              <IconButton label={e.next} disabled={index === deck.slides.length - 1} onClick={() => go(1)}><ChevronRight aria-hidden="true" /></IconButton>
            </div>
            <div className="flex flex-wrap items-center gap-0.5">
              <IconButton label={e.moveLeft} disabled={index === 0 || closingSlide !== null} onClick={() => change((current) => moveSlide(current, slide.id, -1))}><ChevronsLeft aria-hidden="true" /></IconButton>
              <IconButton label={e.moveRight} disabled={index === deck.slides.length - 1 || closingSlide !== null || beforeClosing} onClick={() => change((current) => moveSlide(current, slide.id, 1))}><ChevronsRight aria-hidden="true" /></IconButton>
              <IconButton label={e.addSlide} onClick={() => withNew(insertTextSlide(deck, slide.id))}><Plus aria-hidden="true" /></IconButton>
              <IconButton label={e.duplicate} disabled={closingSlide !== null} onClick={() => withNew(duplicateSlide(deck, slide.id))}><Copy aria-hidden="true" /></IconButton>
              {/* The split is made at the caret in the one-slide text field; the outline has a split button on every row. */}
              {textSlide && <IconButton label={e.splitHere} disabled={tab !== "text" || outline} onClick={splitAtCaret}><Scissors aria-hidden="true" /></IconButton>}
              {textSlide && <IconButton label={e.mergeNext} disabled={next?.kind !== "text"} onClick={joinNext}><Merge aria-hidden="true" /></IconButton>}
              <IconButton label={slide.hidden ? e.show : e.hide} onClick={() => setHidden([slide.id], !slide.hidden)}>{slide.hidden ? <Eye aria-hidden="true" /> : <EyeOff aria-hidden="true" />}</IconButton>
              {!store.preview && closingSlide === null && (
                <IconButton
                  label={t.library.refreshSlidePhoto}
                  disabled={refreshingSlideId !== null}
                  onClick={() => void refreshSlidePhoto(slide.id)}
                >
                  <RefreshCw className={cn(refreshingSlideId === slide.id && "animate-spin")} aria-hidden="true" />
                </IconButton>
              )}
              <IconButton label={e.downloadSlide} disabled={!renderer.measureFor} onClick={() => openExport("current")}><Download aria-hidden="true" /></IconButton>
              <IconButton label={e.remove} disabled={deck.slides.length <= 1} onClick={() => removeOne(slide.id)}><Trash2 aria-hidden="true" /></IconButton>
            </div>
          </div>
          {/* On a narrow window the picture sticks under `--stuck-header`, on a ground as wide as the page that hides
              what scrolls beneath it. Its own padding replaces the column's gaps there. */}
          <div className="max-lg:sticky max-lg:top-[var(--stuck-header)] max-lg:z-10 max-lg:-mt-2 max-lg:mb-0 max-lg:bg-background max-lg:py-2 max-md:-mx-4 max-md:px-4 md:max-lg:-mx-6 md:max-lg:px-6">
            {/* As wide as the column, but never taller than the window on a wide one, so the whole slide stays in
                view; on a narrow one at most 38 % of the window's height, so the fields keep the rest. A click on
                the picture puts the caret into its text, or into the note of the instant photo clicked; the
                keyboard reaches the fields with Tab. */}
            <div
              className="mx-auto w-full max-w-[var(--canvas-narrow)] lg:max-w-[var(--canvas-wide)]"
              style={{
                "--canvas-narrow": `calc(38dvh * ${SLIDE_WIDTH} / ${slideHeight(deck)})`,
                "--canvas-wide": `max(16rem, calc((100dvh - 15rem) * ${SLIDE_WIDTH} / ${slideHeight(deck)}))`,
              } as CSSProperties}
              onClick={(event) => {
                if (tab !== "text") return;
                const frame = instantUnder(event);
                const note = frame ? document.getElementById(instantNoteId(fieldId, frame)) : null;
                if (note) note.focus();
                else focusText();
              }}
            >
              <CarouselCanvas layout={layout} renderer={renderer} label={label} format={deck.format} gridCrop={gridCrop} guides={guides} slotLabels={{ book: t.closing.slotBook, audiobook: t.closing.slotAudiobook }} />
            </div>
          </div>
          {slide.hidden && <p className="text-center text-xs text-foreground-muted">{e.hiddenNote}</p>}
          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2 border-t border-border pt-2">
            <Tooltip content={`${e.guidesHelp} (Shift + G)`}>
              <Button variant={guides ? "default" : "outline"} size="sm" aria-describedby={`${fieldId}-guides-help`} onClick={toggleGuides}>
                <Grid3x3 aria-hidden="true" />{guides ? e.guidesHide : e.guidesShow}
              </Button>
            </Tooltip>
            <p id={`${fieldId}-guides-help`} className="sr-only">{e.guidesHelp}</p>
            <div role="group" aria-label={e.previewSize} className="hidden items-center gap-0.5 lg:flex">
              {PREVIEW_SIZES.map((size) => (
                <Button key={size} variant={previewSize === size ? "default" : "outline"} size="sm" aria-pressed={previewSize === size} aria-label={e.previewSizes[size]} title={e.previewSizes[size]} onClick={() => choosePreviewSize(size)} className="min-w-8 px-2 uppercase">{size}</Button>
              ))}
            </div>
            <Tooltip content={`${e.proof} (Space)`}>
              <Button variant="outline" size="sm" onClick={() => setProofing(true)}><Maximize2 aria-hidden="true" />{e.proofShort}</Button>
            </Tooltip>
            <SwitchField label={e.gridCrop} help={e.gridCropHelp} checked={gridCrop} onChange={setGridCrop} />
          </div>
        </div>

        {/* On a narrow window the picture sticks over these fields, so a control that Tab scrolls to stops below
            the picture (its height and padding, and where it sticks), not behind it. */}
        <Card className="max-lg:mt-4 max-lg:[&_:is(a,button,input,select,textarea,[tabindex])]:scroll-mt-[calc(38dvh+1.5rem+var(--stuck-header))]">
          <CardContent className="space-y-4 pt-3">
            {/* One row that scrolls sideways on a narrow window; the padding keeps the focus ring, which a
                scrolling box cuts off at its edge, in view. On a wide window the tabs wrap. */}
            <div ref={tabList} role="tablist" aria-label={e.deckSettings} className="flex gap-1 border-b border-border pb-2 max-lg:-mx-1 max-lg:-mt-1 max-lg:overflow-x-auto max-lg:px-1 max-lg:pt-1 lg:flex-wrap" onKeyDown={onTabKey}>
              {TABS.map((key) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  id={`${fieldId}-tab-${key}`}
                  aria-selected={tab === key}
                  aria-controls={`${fieldId}-panel`}
                  tabIndex={tab === key ? 0 : -1}
                  onClick={() => setTab(key)}
                  className={cn("min-h-11 shrink-0 whitespace-nowrap rounded-md px-3 text-[13px] font-medium focus-ring md:min-h-8", tab === key ? "bg-accent text-foreground" : "text-foreground-muted hover:bg-surface-hover hover:text-foreground")}
                >
                  {e.tabs[key]}
                </button>
              ))}
            </div>

            <div role="tabpanel" id={`${fieldId}-panel`} aria-labelledby={`${fieldId}-tab-${tab}`} className="space-y-4">
              {tab === "text" && (
                <Button variant="outline" size="sm" onClick={() => setReplacing(true)}><ClipboardPaste aria-hidden="true" />{t.replaceText.open}</Button>
              )}
              {tab === "text" && (
                <Choice legend={t.outline.view} options={["slide", "outline"] as const} value={outline ? "outline" : "slide"} labels={t.outline.views} onChange={(next) => setOutline(next === "outline")} />
              )}
              {tab === "text" && outline && (
                <OutlineEditor
                  deck={deck}
                  activeId={slide.id}
                  issues={issueMarks}
                  onActivate={setActiveId}
                  onChangeBody={(id, text) => change((current) => updateSlide(current, id, { body: text }), `${id}:body`)}
                  onSplit={(id, caret) => withNew(splitSlideAt(deck, id, caret))}
                  onMergeUp={(id) => void joinUp(id)}
                  onPasteText={pasteInto}
                  onRemove={(id) => void removeOne(id)}
                  t={t}
                />
              )}
              {tab === "text" && !outline && (
                <>
                  {warnings.length > 0 && (
                    <ul className="space-y-1 text-sm" aria-live="polite">
                      {warnings.map((warning, position) => <li key={position} className={warningLevel(warning) === "error" ? "text-destructive" : "text-foreground-muted"}>{warningText(warning, e)}</li>)}
                    </ul>
                  )}
                  {textSlide && canMeasure && warnings.some((warning) => warning.kind === "overflow" || warning.kind === "shrunk") && (
                    <div className="flex flex-wrap gap-1.5">
                      <Button variant="outline" size="sm" onClick={() => passOverflowOn(slide.id)}><Scissors aria-hidden="true" />{e.moveOverflow}</Button>
                      {/* Offered when other slides are crowded too, such as after a change of size or font. */}
                      {crowded > 1 && <Button variant="outline" size="sm" onClick={() => passOverflowOn()}>{e.moveOverflowAll}</Button>}
                    </div>
                  )}
                  {coverSlide ? (
                    <>
                      <div className="space-y-1">
                        <Label htmlFor={`${fieldId}-title`}>{e.titleLabel}</Label>
                        <Input id={`${fieldId}-title`} value={coverSlide.title} maxLength={80} className={PHONE_TEXT} onChange={(event) => changeSlide({ title: event.target.value }, "title")} />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor={`${fieldId}-subtitle`}>{e.subtitleLabel}</Label>
                        <Input id={`${fieldId}-subtitle`} value={coverSlide.subtitle} maxLength={80} className={PHONE_TEXT} onChange={(event) => changeSlide({ subtitle: event.target.value }, "subtitle")} />
                      </div>
                      <CoverBandOpacity slide={coverSlide} look={coverStyle(deck, coverSlide)} carousel={deck.style.bandOpacity} onStyle={changeCover} t={t} />
                      <InstantFields deck={deck} slide={coverSlide} onChange={change} onUploaded={recordUploads} store={store} renderer={renderer} carouselId={carousel.id} fieldId={fieldId} t={t} />
                    </>
                  ) : textSlide ? (
                    <>
                      <div className="space-y-1">
                        <Label htmlFor={`${fieldId}-body`}>{e.bodyLabel}</Label>
                        <FormattedField
                          ref={body}
                          id={`${fieldId}-body`}
                          value={textSlide.body}
                          maxLength={MAX_BODY_CHARS}
                          multiline
                          rows={12}
                          describedBy={`${fieldId}-body-help`}
                          onChange={(value, kind) => changeSlide({ body: value }, kind === "format" ? undefined : "body")}
                          onPasteText={pasteText}
                          onEdge={joinAtEdge}
                          footer={<span className="px-1 text-[11px] tabular-nums text-foreground-muted">{textSlide.body.length} / {MAX_BODY_CHARS}</span>}
                        />
                        <p id={`${fieldId}-body-help`} className="text-xs text-foreground-muted">{e.bodyHelp} {t.format.marksHelp}</p>
                        <div role="group" aria-label={e.sentenceMoves} className="flex flex-wrap gap-1.5 pt-1">
                          <Button variant="outline" size="sm" disabled={!canPush} onClick={() => moveSentence("push")}><ArrowDownToLine aria-hidden="true" />{e.pushSentence}</Button>
                          <Button variant="outline" size="sm" disabled={!canPull} onClick={() => moveSentence("pull")}><ArrowUpToLine aria-hidden="true" />{e.pullSentence}</Button>
                        </div>
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor={`${fieldId}-quote`}>{e.quoteLabel}</Label>
                        <Input id={`${fieldId}-quote`} value={textSlide.quote} maxLength={200} className={PHONE_TEXT} aria-describedby={`${fieldId}-quote-help`} onChange={(event) => changeSlide({ quote: event.target.value }, "quote")} />
                        <p id={`${fieldId}-quote-help`} className="text-xs text-foreground-muted">{e.quoteHelp}</p>
                      </div>
                    </>
                  ) : closingSlide ? (
                    <ClosingFields slide={closingSlide} deck={deck} fieldId={fieldId} store={store} carouselId={carousel.id} renderer={renderer} onChange={changeSlide} onUploaded={recordUploads} t={t} />
                  ) : null}
                </>
              )}

              {tab === "look" && <SlideLogoFields deck={deck} slide={slide} autoPick={autoPick} onChange={change} t={t} />}
              {tab === "look" && (
                <LookPresets
                  deck={deck}
                  onApply={(preset) => change((current) => applyLook(current, preset))}
                  onApplyCreativeMode={(mode) => change((current) => applyCreativeMode(current, mode))}
                  onResetOwn={() => change(resetOwnLooks)}
                  t={t}
                />
              )}
              {tab === "look" && textSlide && look && (
                <div className="space-y-4 border-t border-border pt-4">
                  <LookScopeSwitch value={scope} onChange={setLookScope} selected={selected.length} t={t} />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-foreground">{t.style.slideLook}</h3>
                    {ownLook && <p className="text-xs text-foreground-muted">{t.style.own}</p>}
                  </div>
                  <div className="flex flex-wrap gap-x-6 gap-y-3">
                    <SizeStepper legend={e.slideSize} value={textSlide.size ?? deck.bodySize} auto={textSlide.size === null} onAuto={() => changeSlide({ size: null })} onChange={(size) => changeSlide({ size }, "size")} t={t} />
                    <Choice legend={e.band} options={BAND_POSITIONS} value={textSlide.band} labels={e.bands} onChange={changeBand} />
                  </div>
                  <TextStyleControls value={look} onChange={changeStyle} markFallback={markColorOf({ ...deck, style: { ...deck.style, markColor: null } }, { ...look, markColor: null })} t={t} />
                  <div className="space-y-1 border-t border-border pt-3">
                    <div className="flex flex-wrap gap-1.5">
                      <Button variant="outline" size="sm" disabled={!selected.filter((id) => id !== slide.id).length} onClick={() => change((current) => copyFormat(current, slide.id, selected))}><Paintbrush aria-hidden="true" />{t.style.applySelected(selected.filter((id) => id !== slide.id).length)}</Button>
                      <Button variant="outline" size="sm" disabled={!ownLook} onClick={() => change((current) => makeDefaultStyle(current, slide.id))}>{t.style.makeDefault}</Button>
                      <Button variant="ghost" size="sm" disabled={!ownLook} onClick={() => changeSlide({ style: undefined } as Partial<TextSlide>)}>{t.style.reset}</Button>
                    </div>
                    {!selected.length && <p className="text-xs text-foreground-muted">{t.style.applySelectedHelp}</p>}
                  </div>
                </div>
              )}

              {tab === "look" && closingSlide && <p className="border-t border-border pt-4 text-xs text-foreground-muted">{t.closing.lookHelp}</p>}
              {tab === "look" && coverSlide && (
                <div className="space-y-4 border-t border-border pt-4">
                  <h3 className="text-sm font-semibold text-foreground">{t.style.coverLook}</h3>
                  <CoverStyleControls slide={coverSlide} look={coverStyle(deck, coverSlide)} onSlide={(next, key) => changeSlide(next, key)} onStyle={changeCover} t={t} />
                  <AccentPicker value={deck.accent} onChange={(accent) => change((current) => ({ ...current, accent }))} t={t} />
                  <div className="flex flex-wrap gap-1.5 border-t border-border pt-3">
                    <Button variant="ghost" size="sm" disabled={!coverSlide.style && !coverSlide.band && !coverSlide.titleSize} onClick={() => changeSlide({ style: undefined, band: undefined, titleSize: undefined } as Partial<CoverSlide>)}>{t.style.reset}</Button>
                  </div>
                </div>
              )}

              {tab === "photos" && (
                <PhotoLibrary
                  deck={deck}
                  slide={slide}
                  selected={selected}
                  onChange={change}
                  onUploaded={recordUploads}
                  store={store}
                  renderer={renderer}
                  carouselId={carousel.id}
                  onRefreshSlidePhoto={store.preview ? undefined : () => void refreshSlidePhoto(slide.id)}
                  refreshingPhoto={refreshingSlideId === slide.id}
                  t={t}
                />
              )}

              {tab === "carousel" && (
                <div className="space-y-5">
                  <div className="space-y-2">
                    <Choice legend={t.deck.format} options={FORMATS} value={deck.format} labels={t.formats} onChange={(format) => { change((current) => ({ ...current, format })); setFormatNotice(true); }} />
                    {formatNotice && <p role="status" className="text-xs text-foreground-muted">{t.deck.formatChanged}</p>}
                  </div>
                  <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
                    <div className="space-y-1">
                      <Label htmlFor={`${fieldId}-handle`}>{t.deck.handle}</Label>
                      <Input id={`${fieldId}-handle`} value={deck.style.handle} maxLength={40} className={PHONE_TEXT} placeholder={t.deck.handlePlaceholder} aria-describedby={`${fieldId}-handle-help`} onChange={(event) => changeDeckStyle({ handle: event.target.value }, "handle")} />
                      <p id={`${fieldId}-handle-help`} className="text-xs text-foreground-muted">{t.deck.handleHelp}</p>
                    </div>
                    <div className="space-y-3">
                      <SwitchField label={t.deck.numbering} help={t.deck.numberingHelp} checked={deck.style.numbering} onChange={(numbering) => changeDeckStyle({ numbering }, "numbering")} />
                      <SwitchField label={t.deck.swipe} checked={deck.style.swipe} onChange={(swipe) => changeDeckStyle({ swipe }, "swipe")} />
                    </div>
                    <AccentPicker value={deck.accent} onChange={(accent) => change((current) => ({ ...current, accent }))} t={t} />
                    <SizeStepper legend={e.bodySize} value={deck.bodySize} onChange={(bodySize) => change((current) => resizeText(current, bodySize), "deck:bodySize")} t={t} />
                  </div>
                  <LogoFields deck={deck} carouselId={carousel.id} store={store} renderer={renderer} autoPick={autoPick} onChange={change} onUploaded={recordUploads} t={t} />
                  <div className="space-y-3 border-t border-border pt-4">
                    <h3 className="text-sm font-semibold text-foreground">{t.style.deckLook}</h3>
                    <TextStyleControls value={deck.style} onChange={changeDeckStyle} markFallback={ACCENT_LAYERS[deck.accent][0]} t={t} />
                  </div>
                  <div className="flex flex-wrap gap-1.5 border-t border-border pt-4">
                    <Button variant="outline" size="sm" disabled={nothingToSplit} onClick={() => setResplitting({ slides: null })}><SquareSplitVertical aria-hidden="true" />{e.resplit}</Button>
                    <Button variant="outline" size="sm" onClick={() => setReplacing(true)}><ClipboardPaste aria-hidden="true" />{t.replaceText.open}</Button>
                  </div>
                </div>
              )}

              {tab === "caption" && (
                <div className="space-y-2">
                  <Label htmlFor={`${fieldId}-caption`}>{e.caption}</Label>
                  <Textarea id={`${fieldId}-caption`} value={deck.caption} maxLength={CAPTION_MAX} rows={10} className={cn("min-h-[12rem] resize-y", PHONE_TEXT)} aria-describedby={`${fieldId}-caption-help ${fieldId}-caption-count`} onChange={(event) => { setCaptionCopied(null); change((current) => ({ ...current, caption: event.target.value }), "caption"); }} />
                  <p id={`${fieldId}-caption-help`} className="text-xs text-foreground-muted">{e.captionHelp}</p>
                  <p id={`${fieldId}-caption-count`} className="flex flex-wrap gap-x-3 text-xs tabular-nums text-foreground-muted">
                    <span>{e.captionCount(deck.caption.length)}</span>
                    <span className={deck.caption.length > THREADS_CAPTION_MAX ? "text-warning" : undefined}>{e.captionThreads(THREADS_CAPTION_MAX)}</span>
                    <span>{e.captionInstagram(CAPTION_MAX)}</span>
                    <span className={hashtags > 30 ? "text-destructive" : undefined}>{e.hashtags(hashtags)}</span>
                  </p>
                  {hashtags > 30 && <p role="alert" className="text-xs text-destructive">{e.hashtagsOver}</p>}
                  <div className="flex items-center gap-2">
                    <Button variant="outline" size="sm" disabled={!deck.caption} onClick={() => void copyCaption()}><ClipboardCopy aria-hidden="true" />{e.copyCaption}</Button>
                    {captionCopied && <span role="status" className={cn("text-xs", captionCopied === "ok" ? "text-success" : "text-destructive")}>{captionCopied === "ok" ? e.copied : e.copyFailed}</span>}
                  </div>
                  <CaptionPreview deck={deck} renderer={renderer} t={t} />
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* What floats over the bottom of the editor: the line about the last action, then the bar for the ticked slides.
          The line's element is always on the page, as a screen reader only reads out changes inside one it already
          knows; with nothing to show the block has no height and gives back the gap above it. On a phone it floats
          above the app's navigation, which is fixed to the bottom of the window (its row, then the safe area). */}
      <div className={cn("pointer-events-none sticky bottom-[calc(4rem+max(0.5rem,env(safe-area-inset-bottom)))] z-20 flex flex-col items-center gap-2 md:bottom-3", !line && selected.length === 0 && "-mt-4")}>
        <div
          role="status"
          aria-live="polite"
          data-testid="carousel-notice"
          className={line ? "pointer-events-auto flex min-h-9 max-w-full items-center gap-2 rounded-xl border border-border-strong bg-surface-elevated px-3 text-xs text-foreground shadow-elevated" : "sr-only"}
        >
          {line && (
            <>
              <span>{line.text}</span>
              {"deck" in line && <Button variant="ghost" size="sm" className="-mr-2 shrink-0" onClick={undoSaid}><Undo2 aria-hidden="true" />{e.undo}</Button>}
            </>
          )}
        </div>
        {selected.length > 0 && (
          <div role="group" aria-label={e.bulk} className="pointer-events-auto flex max-w-full items-center gap-1 overflow-x-auto rounded-xl border border-border-strong bg-surface-elevated px-1.5 py-1 shadow-elevated" data-testid="carousel-bulk-bar">
            <IconButton label={e.selectNone} onClick={() => { setChecked(new Set()); setFocusRequest({ where: "thumb", id: slide.id }); }}><X aria-hidden="true" /></IconButton>
            <span className="whitespace-nowrap px-1 text-xs font-medium tabular-nums text-foreground">{e.selection(selected.length, deck.slides.length)}</span>
            <Button variant="ghost" size="sm" className="shrink-0" onClick={selectAll} disabled={selected.length === deck.slides.length}>{e.selectAll}</Button>
            <span aria-hidden="true" className="mx-0.5 h-5 w-px shrink-0 bg-border" />
            <Button variant="ghost" size="sm" className="shrink-0" onClick={() => openExport("selected")}><Download aria-hidden="true" />{e.downloadSelected(selected.length)}</Button>
            <Button variant="ghost" size="sm" className="shrink-0" onClick={() => { setView("strip"); setTab("photos"); }}><ImageIcon aria-hidden="true" />{e.photoSelected(selected.length)}</Button>
            <Button variant="ghost" size="sm" className="shrink-0" onClick={() => change((current) => clearPhoto(current, selected))}><ImageOff aria-hidden="true" />{e.noPhotoSelected}</Button>
            <Button variant="ghost" size="sm" className="shrink-0" onClick={() => change((current) => copyFormat(current, slide.id, selected))}><Paintbrush aria-hidden="true" />{e.copyFormatSelected(selected.length)}</Button>
            <Button variant="ghost" size="sm" className="shrink-0" onClick={() => setHidden(selected, true)}><EyeOff aria-hidden="true" />{e.hideSelected}</Button>
            <Button variant="ghost" size="sm" className="shrink-0" onClick={() => setHidden(selected, false)}><Eye aria-hidden="true" />{e.showSelected}</Button>
            <Button variant="ghost" size="sm" className="shrink-0" onClick={() => void removeChecked()}><Trash2 aria-hidden="true" />{e.removeSelected(selected.length)}</Button>
          </div>
        )}
      </div>

      {exportScope !== null && (
        <ExportDialog
          open
          onOpenChange={(open) => { if (!open) setExportScope(null); }}
          deck={deck}
          name={title || carousel.title}
          activeId={slide.id}
          selected={selectedSet}
          renderer={renderer}
          initialScope={exportScope}
          onJump={(id) => { editText(id, true); setExportScope(null); }}
          t={t}
        />
      )}
      <ReplaceTextDialog open={replacing} onOpenChange={setReplacing} deck={deck} measureFor={canMeasure} fontsFailed={renderer.status === "failed" || fontError} onConfirm={replaceText} t={t} />
      <ShortcutsDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} t={t} />
      {proofing && <ProofDialog open onOpenChange={setProofing} deck={deck} slideId={slide.id} onStep={go} renderer={renderer} guides={guides} t={t} />}
      <FindDialog open={finding} onOpenChange={setFinding} deck={deck} selected={selectedSet} onReplace={replaceAll} onJump={(id) => { editText(id, true); setFinding(false); }} t={t} />
      <ResplitDialog open={resplitting !== null} onOpenChange={(next) => { if (!next) setResplitting(null); }} deck={deck} measureFor={canMeasure} initial={resplitting?.slides ?? null} onConfirm={resplit} t={t} />
    </div>
  );
}

