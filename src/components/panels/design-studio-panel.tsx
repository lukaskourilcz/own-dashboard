"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { format } from "date-fns";
import { GalleryHorizontalEnd, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useConfirmation } from "@/components/ui/confirmation-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { CarouselCanvas, useSlideLayout } from "@/components/text-carousels/carousel-canvas";
import { CarouselEditor } from "@/components/text-carousels/carousel-editor";
import { NewCarouselDialog } from "@/components/text-carousels/new-carousel-dialog";
import { useCarouselStore } from "@/components/text-carousels/use-carousel-store";
import { useStudioRenderer, type StudioRenderer } from "@/components/text-carousels/use-studio-renderer";
import { useDateLocale, useLang } from "@/lib/i18n";
import { textCarousels } from "@/lib/i18n/sections/text-carousels";
import { slideImages } from "@/lib/text-carousels/closing";
import { MAX_SOURCE_CHARS, slideText, type Carousel } from "@/lib/text-carousels/model";

const PASTE_MIN_CHARS = 40;
/** A field that takes pasted text itself. */
const TYPING = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])';

/** Pasted plain text long enough to be a story, cut to the story limit. A word or a link is not a story. */
export function pastedStory(text: string): string | null {
  const story = text.trim();
  return story.length >= PASTE_MIN_CHARS ? story.slice(0, MAX_SOURCE_CHARS) : null;
}

const OPEN_KEY = "ods.text-carousels.open";

/** The carousel left open in this browser tab, so a reload or a visit to another section returns to it. */
function readOpenId(): string | null {
  try {
    return window.sessionStorage.getItem(OPEN_KEY);
  } catch {
    return null;
  }
}

function saveOpenId(id: string | null) {
  try {
    if (id) window.sessionStorage.setItem(OPEN_KEY, id);
    else window.sessionStorage.removeItem(OPEN_KEY);
  } catch {
    // A browser that blocks storage just starts from the list next time.
  }
}

/** Nothing else writes the key while the panel is shown, so there is nothing to listen to. */
const noStorageEvents = () => () => undefined;

function CoverThumbnail({ carousel, renderer }: { carousel: Carousel; renderer: StudioRenderer }) {
  const layout = useSlideLayout(carousel.deck.slides[0], carousel.deck, renderer);
  return <CarouselCanvas layout={layout} renderer={renderer} label="" width={96} format={carousel.deck.format} decorative tier="thumb" />;
}

/**
 * Design studio (owner request, 13 December 2026): text carousels for Instagram and Threads. The list of the
 * owner's carousels, a dialog that splits a pasted story into slides, and the editor of one carousel.
 */
export function DesignStudioPanel({ isPreview = false }: { isPreview?: boolean }) {
  const { lang } = useLang();
  const t = textCarousels[lang];
  const locale = useDateLocale();
  const confirm = useConfirmation();
  const store = useCarouselStore(isPreview);
  const renderer = useStudioRenderer(store.download);
  // Until the owner opens or closes a carousel here, the one remembered for this tab is shown. It is read after
  // hydration and counts only once the list holds it, so a deleted carousel falls back to the list.
  const storedId = useSyncExternalStore(noStorageEvents, readOpenId, () => null);
  const [chosenId, setChosenId] = useState<string | null | undefined>(undefined);
  const openId = chosenId === undefined ? storedId : chosenId;
  const show = (id: string | null) => {
    setChosenId(id);
    saveOpenId(id);
  };
  const [creating, setCreating] = useState(false);
  const [pasted, setPasted] = useState<string | undefined>(undefined);
  const [notice, setNotice] = useState<string | null>(null);
  const [deleteFailed, setDeleteFailed] = useState(false);
  /** Counts the times the owner took the server's version of the open carousel; each one opens the editor anew. */
  const [reloads, setReloads] = useState(0);
  const reloadEditor = useCallback(() => setReloads((count) => count + 1), []);
  const open = openId ? store.carousels.find((carousel) => carousel.id === openId) ?? null : null;

  const { ensure } = renderer;
  // Each list thumbnail draws the carousel's first slide: its photo, its instant photos and the logo where it shows.
  useEffect(() => {
    if (!open) void ensure(store.carousels.flatMap(({ deck }) => (deck.slides[0] ? slideImages(deck, deck.slides[0]) : [deck.photo])), "thumb");
  }, [open, store.carousels, ensure]);

  // A story pasted on the list, with no field in focus, opens the new-carousel dialog with that story filled in.
  const listShown = !open && !creating && !store.pending && !store.error;
  useEffect(() => {
    if (!listShown) return;
    const onPaste = (event: ClipboardEvent) => {
      const inField = (node: EventTarget | null) => node instanceof Element && node.closest(TYPING) !== null;
      // Text pasted into a field belongs to that field, and a dialog over the list (the delete question) takes no story.
      if (inField(event.target) || inField(document.activeElement) || document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
      const story = pastedStory(event.clipboardData?.getData("text/plain") ?? "");
      if (!story) return;
      event.preventDefault();
      setPasted(story);
      setCreating(true);
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, [listShown]);

  const remove = async (carousel: Carousel) => {
    const name = carousel.title || t.untitled;
    const ok = await confirm({ title: t.deleteTitle(name), description: t.deleteBody, confirmLabel: t.deleteCarousel, cancelLabel: t.cancel, destructive: true });
    if (!ok) return;
    setDeleteFailed(false);
    try {
      await store.remove(carousel.id);
    } catch {
      setDeleteFailed(true);
    }
  };

  return (
    <section data-testid="design-studio-panel" className="space-y-4">
      {/* Below lg an open carousel starts at the top of the screen: its own bar names it and leads back to the list. */}
      <div className={open ? "hidden lg:block" : undefined}>
        <PageHeader
          title={t.title}
          description={t.description}
          action={!open && <Button onClick={() => setCreating(true)} disabled={store.pending || store.error}><Plus aria-hidden="true" />{t.newCarousel}</Button>}
        />
      </div>
      {open ? (
        <CarouselEditor
          key={`${open.id}:${reloads}`}
          carousel={open}
          store={store}
          renderer={renderer}
          notice={notice}
          onBack={() => {
            show(null);
            setNotice(null);
          }}
          onReload={reloadEditor}
        />
      ) : store.pending ? (
        <p role="status" className="text-sm text-foreground-muted">{t.loading}</p>
      ) : store.error ? (
        <div role="alert" className="space-y-2 text-sm">
          <p>{t.unavailable}</p>
          <Button variant="outline" size="sm" onClick={store.refetch}>{t.retry}</Button>
        </div>
      ) : (
        <div className="space-y-3">
          {store.unreadable > 0 && <p role="status" className="text-sm text-warning">{t.unreadable(store.unreadable)}</p>}
          {deleteFailed && <p role="alert" className="text-sm text-destructive">{t.deleteFailed}</p>}
          {store.carousels.length === 0 ? (
            <EmptyState icon={GalleryHorizontalEnd} title={t.emptyTitle} description={t.emptyDescription} action={<Button onClick={() => setCreating(true)}><Plus aria-hidden="true" />{t.newCarousel}</Button>} />
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" data-testid="carousel-list">
              {store.carousels.map((carousel) => {
                const name = carousel.title || t.untitled;
                return (
                  <li key={carousel.id} className="flex gap-3 rounded-lg border border-border bg-surface p-3 shadow-soft">
                    <CoverThumbnail carousel={carousel} renderer={renderer} />
                    <div className="flex min-w-0 flex-1 flex-col justify-between gap-2">
                      <div className="min-w-0">
                        <button type="button" className="block max-w-full truncate text-left text-sm font-medium text-foreground underline-offset-4 hover:underline focus-ring" aria-label={t.open(name)} onClick={() => show(carousel.id)}>{name}</button>
                        <p className="mt-0.5 text-xs tabular-nums text-foreground-muted">{t.slides(carousel.deck.slides.length)} · {t.edited(format(new Date(carousel.updatedAt), "d. M. yyyy HH:mm", { locale }))}</p>
                        {store.unsaved(carousel.id) && <p className="mt-0.5 text-xs text-warning">{t.unsavedEdits}</p>}
                        <p className="mt-1 line-clamp-2 text-xs text-foreground-muted">{slideText(carousel.deck.slides[1] ?? carousel.deck.slides[0])}</p>
                      </div>
                      <div>
                        <Button variant="ghost" size="sm" onClick={() => void remove(carousel)} aria-label={`${t.deleteCarousel}: ${name}`}><Trash2 aria-hidden="true" />{t.deleteCarousel}</Button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="hidden text-xs text-foreground-muted md:block">{t.pasteHint}</p>
        </div>
      )}
      <NewCarouselDialog
        open={creating}
        onOpenChange={(next) => {
          setCreating(next);
          // The pasted story is used once: the same text pasted again later fills the dialog again.
          if (!next) setPasted(undefined);
        }}
        initialText={pasted}
        store={store}
        renderer={renderer}
        onCreated={(carousel, notices) => {
          setNotice(notices.length ? notices.join(" ") : null);
          show(carousel.id);
        }}
      />
    </section>
  );
}
