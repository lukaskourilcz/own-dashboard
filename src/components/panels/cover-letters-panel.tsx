"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { ArrowLeft, PenLine, Plus } from "lucide-react";
import { composerStart, LetterComposer } from "@/components/career/letter-composer";
import { clearDraft, draftHasContent, useStoredDraft, type ComposerDraft, type LetterForm } from "@/components/career/letter-draft";
import { emptyLetterForm, LetterEditor, letterToForm, universalLetterForm } from "@/components/career/letter-editor";
import { useCoverLetters } from "@/components/career/use-career-library";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useConfirmation } from "@/components/ui/confirmation-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PageHeader } from "@/components/ui/page-header";
import { useToast } from "@/components/ui/toast";
import { useLang } from "@/lib/i18n";
import { coverLetters as strings } from "@/lib/i18n/sections/cover-letters";
import { devJobs } from "@/lib/i18n/sections/dev-jobs";
import {
  countWords,
  isUniversalLetter,
  matchesSearch,
  paragraphKey,
  storedLetters,
  type CoverLetter,
  type LetterLanguage,
  type StoredLetter,
} from "@/lib/cover-letters";
import { formatOfferDate, unansweredOffers } from "@/lib/jobs/offers";
import { OFFER_TRACKS, type OfferTrack } from "@/lib/jobs/tracks";
import type { EntityStatus } from "@/lib/queries/entities";
import type { JobApplication, SavedJobPosition } from "@/lib/types";
import { cn } from "@/lib/utils";

/** What another section asks Cover letters to open with: the composer for an offer, or one letter. */
export type LetterIntent = { compose?: string; open?: string };

type View =
  | { kind: "list" }
  | { kind: "letter"; id: string }
  | { kind: "edit"; id: string | null; form: LetterForm; restored: boolean }
  | { kind: "compose"; start: ComposerDraft; restored: boolean };

type LanguageFilter = "all" | LetterLanguage;

/**
 * Cover letters (owner request, 13 December 2026): the three universal letters in English and Czech (14 December
 * 2026), the letters the owner wrote, one letter to read, copy, edit or delete, and the composer that builds a new
 * letter from their paragraphs. No model is called.
 */
export function CoverLettersPanel({
  isPreview = false,
  savedPositions,
  applications,
  careerStatus,
  intent,
  onIntentHandled,
}: {
  isPreview?: boolean;
  savedPositions: SavedJobPosition[];
  applications: JobApplication[];
  careerStatus: EntityStatus;
  intent?: LetterIntent | null;
  onIntentHandled?: () => void;
}) {
  const { lang } = useLang();
  const t = strings[lang];
  const toast = useToast();
  const confirm = useConfirmation();
  const library = useCoverLetters(isPreview);
  const draft = useStoredDraft();
  const offers = useMemo(() => unansweredOffers(savedPositions, applications), [savedPositions, applications]);
  const [view, setView] = useState<View>(() => {
    if (intent?.open) return { kind: "letter", id: intent.open };
    if (intent?.compose) {
      const offer = savedPositions.find((row) => row.id === intent.compose) ?? null;
      return { kind: "compose", start: composerStart(offer, lang), restored: false };
    }
    return { kind: "list" };
  });
  const [returnTo, setReturnTo] = useState<string | null>(null);
  // Until the open form is changed, an older draft can still be continued from the notice above it.
  const [fresh, setFresh] = useState(true);

  // The shell's request is used once, when the panel opens.
  useEffect(() => {
    if (intent) onIntentHandled?.();
  }, [intent, onIntentHandled]);

  // Only work that was changed here is the draft; leaving an untouched form keeps an older draft.
  async function leave(dirty: boolean, next: View = { kind: "list" }) {
    if (dirty) {
      const ok = await confirm({ title: t.discardTitle, description: t.discardBody, confirmLabel: t.discard, cancelLabel: t.cancel, destructive: true });
      if (!ok) return;
      clearDraft();
    }
    setFresh(true);
    setView(next);
  }

  function continueDraft() {
    if (!draft) return;
    setFresh(false);
    if (draft.kind === "compose") setView({ kind: "compose", start: draft, restored: true });
    else setView({ kind: "edit", id: draft.letterId, form: draft.form, restored: true });
  }

  // Universal letters have their own block; the list below holds the letters written for companies.
  const universal = useMemo(() => library.letters.filter(isUniversalLetter), [library.letters]);
  const written = useMemo(() => library.letters.filter((letter) => !isUniversalLetter(letter)), [library.letters]);

  function createUniversal(track: OfferTrack, language: LetterLanguage) {
    const title = t.universalLetterTitle(devJobs[lang].tracks[track], t.languageBadge[language]);
    setView({ kind: "edit", id: null, form: universalLetterForm(track, language, title), restored: false });
  }

  const offerChoices = (current: string | null) => {
    const extra = current ? savedPositions.find((row) => row.id === current && !offers.some((offer) => offer.id === row.id)) : undefined;
    return extra ? [...offers, extra] : offers;
  };

  const header = view.kind === "list" && !library.loading && !library.failed ? (
    <div className="flex flex-col-reverse gap-2 sm:flex-row">
      <Button variant="outline" onClick={() => setView({ kind: "edit", id: null, form: emptyLetterForm(lang), restored: false })}>
        <Plus aria-hidden />
        {t.add}
      </Button>
      <Button onClick={() => setView({ kind: "compose", start: composerStart(offers[0] ?? null, lang), restored: false })}>
        <PenLine aria-hidden />
        {t.compose}
      </Button>
    </div>
  ) : undefined;

  const showDraft = draftHasContent(draft) && (view.kind === "list" || ((view.kind === "compose" || view.kind === "edit") && !view.restored && fresh));
  const pendingDraft = showDraft ? (
    <Card role="status" className="mb-4 flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-[18px]">
      <p className="text-sm">{t.draftFound}</p>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" onClick={continueDraft}>{t.draftContinue}</Button>
        <Button variant="ghost" size="sm" onClick={() => clearDraft()}>{t.draftDiscard}</Button>
      </div>
    </Card>
  ) : null;

  let content: React.ReactNode;
  if (view.kind === "compose") {
    content = (
      <LetterComposer
        key={view.restored ? "restored" : "new"}
        offers={offers}
        allOffers={savedPositions}
        letters={library.letters}
        applications={applications}
        initial={view.start}
        restored={view.restored}
        onSave={(input) => library.save(input)}
        onSaved={(letter) => {
          clearDraft();
          setFresh(true);
          toast.ok(t.composeSaved);
          setView({ kind: "letter", id: letter.id });
        }}
        onCancel={(dirty) => void leave(dirty)}
        onTouched={() => setFresh(false)}
      />
    );
  } else if (view.kind === "edit") {
    const letter = view.id ? library.letters.find((item) => item.id === view.id) : undefined;
    content = (
      <LetterEditor
        key={`${view.id ?? "new"}:${view.restored}`}
        letter={letter}
        initialForm={view.form}
        restored={view.restored}
        offers={offerChoices(view.form.offerId)}
        onSave={(input, id) => library.save(input, id)}
        onSaved={(saved) => {
          clearDraft();
          setFresh(true);
          toast.ok(t.saved);
          setView({ kind: "letter", id: saved.id });
        }}
        onCancel={(dirty) => void leave(dirty, letter ? { kind: "letter", id: letter.id } : { kind: "list" })}
        onTouched={() => setFresh(false)}
      />
    );
  } else if (view.kind === "letter") {
    const letter = library.letters.find((item) => item.id === view.id);
    content = letter ? (
      <LetterView
        letter={letter}
        offer={letter.saved_position_id ? savedPositions.find((row) => row.id === letter.saved_position_id) : undefined}
        onBack={() => { setReturnTo(letter.id); setView({ kind: "list" }); }}
        onEdit={() => setView({ kind: "edit", id: letter.id, form: letterToForm(letter), restored: false })}
        onDelete={async () => {
          const ok = await confirm({ title: t.deleteTitle, description: t.deleteBody, confirmLabel: t.delete, cancelLabel: t.cancel, destructive: true });
          if (!ok) return;
          try {
            await library.remove(letter.id);
            toast.ok(t.deleted);
            setView({ kind: "list" });
          } catch {
            toast.err(t.deleteFailed);
          }
        }}
      />
    ) : library.loading ? (
      <Card className="px-4 py-6 sm:px-[18px]"><p role="status" className="text-sm text-foreground-muted">{t.loading}</p></Card>
    ) : (
      <LettersList
        letters={written}
        offers={savedPositions}
        loading={false}
        failed={library.failed}
        onRetry={() => void library.refetch()}
        onOpen={(id) => setView({ kind: "letter", id })}
        returnTo={null}
      />
    );
  } else {
    content = (
      <div className="space-y-4">
        {!library.loading && !library.failed && (
          <UniversalLetters
            letters={universal}
            returnTo={returnTo}
            onOpen={(id) => setView({ kind: "letter", id })}
            onEdit={(letter) => setView({ kind: "edit", id: letter.id, form: letterToForm(letter), restored: false })}
            onCreate={createUniversal}
          />
        )}
        <LettersList
          letters={written}
          offers={savedPositions}
          loading={library.loading}
          failed={library.failed}
          onRetry={() => void library.refetch()}
          onOpen={(id) => setView({ kind: "letter", id })}
          returnTo={returnTo}
        />
        {!library.loading && !library.failed && (
          <StoredLetters
            letters={library.letters}
            applications={applications}
            offers={savedPositions}
            status={careerStatus}
            onAdd={async (stored) => {
              try {
                await library.save({
                  title: stored.title || t.title,
                  company: stored.company,
                  role: stored.role,
                  language: stored.language,
                  body: stored.body.trim(),
                  saved_position_id: stored.offerId ?? null,
                  sent_on: stored.sentOn,
                  tags: [],
                  universal_track: null,
                });
                toast.ok(t.addedToLibrary);
              } catch {
                toast.err(t.saveFailed);
              }
            }}
          />
        )}
      </div>
    );
  }

  return (
    <div className="min-w-0">
      <PageHeader title={t.title} description={t.description} action={header} />
      {pendingDraft}
      {content}
    </div>
  );
}

function LettersList({
  letters,
  offers,
  loading,
  failed,
  onRetry,
  onOpen,
  returnTo,
}: {
  letters: CoverLetter[];
  offers: SavedJobPosition[];
  loading: boolean;
  failed: boolean;
  onRetry: () => void;
  onOpen: (id: string) => void;
  /** The letter to focus after Back. */
  returnTo: string | null;
}) {
  const { lang } = useLang();
  const t = strings[lang];
  const ids = useId();
  const [query, setQuery] = useState("");
  const [language, setLanguage] = useState<LanguageFilter>("all");
  const listRef = useRef<HTMLUListElement>(null);
  useEffect(() => {
    if (returnTo) listRef.current?.querySelector<HTMLElement>(`[data-letter="${returnTo}"]`)?.focus();
  }, [returnTo]);

  const visible = useMemo(
    () => letters
      .filter((letter) => language === "all" || letter.language === language)
      .filter((letter) => matchesSearch(query, [letter.title, letter.company, letter.role, letter.tags.join(" "), letter.body]))
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at)),
    [letters, language, query],
  );

  if (loading) return <Card className="px-4 py-6 sm:px-[18px]"><p role="status" className="text-sm text-foreground-muted">{t.loading}</p></Card>;
  if (failed) {
    return (
      <Card role="alert" className="flex flex-wrap items-center gap-3 px-4 py-6 text-sm sm:px-[18px]">
        <span>{t.loadFailed}</span>
        <Button variant="outline" size="sm" onClick={onRetry}>{t.retry}</Button>
      </Card>
    );
  }
  const filters: [LanguageFilter, string][] = [["all", t.languageAll], ["en", t.languageNames.en], ["cs", t.languageNames.cs]];
  return (
    <Card>
      <div className="flex flex-col gap-3 border-b border-border px-4 py-3 sm:flex-row sm:items-end sm:px-[18px]">
        <div className="min-w-0 flex-1 space-y-1.5">
          <Label htmlFor={`${ids}-search`}>{t.search}</Label>
          <Input id={`${ids}-search`} type="search" placeholder={t.searchPlaceholder} value={query} onChange={(event) => setQuery(event.target.value)} className="text-base md:text-[13px]" />
        </div>
        <div className="space-y-1.5">
          <p id={`${ids}-language`} className="text-xs font-medium leading-none text-foreground-muted">{t.languageFilter}</p>
          <div role="group" aria-labelledby={`${ids}-language`} className="flex h-11 rounded-md border border-border bg-surface p-0.5 md:h-8">
            {filters.map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={language === value}
                onClick={() => setLanguage(value)}
                className={cn(
                  "flex-1 rounded px-3 text-sm font-medium transition-colors focus-ring sm:flex-none md:text-[13px]",
                  language === value ? "bg-accent text-foreground" : "text-foreground-muted hover:text-foreground",
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>
      {letters.length === 0 ? (
        <p className="px-4 py-6 text-sm text-foreground-muted sm:px-[18px]" data-testid="letters-empty">{t.empty}</p>
      ) : visible.length === 0 ? (
        <p className="px-4 py-6 text-sm text-foreground-muted sm:px-[18px]">{t.emptyFiltered}</p>
      ) : (
        <>
          <p className="px-4 pt-3 text-xs text-foreground-muted sm:px-[18px]">{t.count(visible.length)}</p>
          <ul ref={listRef} className="divide-y divide-border">
            {visible.map((letter) => (
              <li key={letter.id} className="px-4 py-3 sm:px-[18px]" data-testid="cover-letter-row">
                <button
                  type="button"
                  data-letter={letter.id}
                  onClick={() => onOpen(letter.id)}
                  className="focus-ring min-h-11 rounded-sm text-left text-sm font-semibold text-foreground hover:underline md:min-h-0"
                >
                  <span className="break-words">{letter.title}</span>
                </button>
                <LetterMeta letter={letter} offer={letter.saved_position_id ? offers.find((row) => row.id === letter.saved_position_id) : undefined} />
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}

function LetterMeta({ letter, offer }: { letter: CoverLetter; offer?: SavedJobPosition }) {
  const { lang } = useLang();
  const t = strings[lang];
  const track = letter.universal_track;
  const subtitle = [letter.company, letter.role].filter(Boolean).join(" · ");
  // A title made of the company and role is not repeated under itself.
  const showSubtitle = !!subtitle && subtitle !== letter.title;
  return (
    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-foreground-muted">
      {showSubtitle && <span className="break-words">{subtitle}</span>}
      <span className="rounded border border-border px-1.5 py-px font-medium tabular-nums text-foreground" title={t.languageNames[letter.language]}>
        <span aria-hidden>{t.languageBadge[letter.language]}</span>
        <span className="sr-only">{t.languageNames[letter.language]}</span>
      </span>
      {/* A universal letter is never sent; it says which track it is for. */}
      <span>{track ? t.universalShort(devJobs[lang].tracks[track]) : letter.sent_on ? t.sent(formatOfferDate(letter.sent_on, lang)) : t.notSent}</span>
      {letter.saved_position_id && <span>{offer ? `${t.forOffer}: ${offer.title}` : t.forOffer}</span>}
    </div>
  );
}

function LetterView({
  letter,
  offer,
  onBack,
  onEdit,
  onDelete,
}: {
  letter: CoverLetter;
  offer?: SavedJobPosition;
  onBack: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const { lang } = useLang();
  const t = strings[lang];
  const toast = useToast();
  const [copied, setCopied] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => { headingRef.current?.focus(); }, [letter.id]);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(letter.body);
      setCopied(true);
      toast.ok(t.copyDone);
    } catch {
      toast.err(t.copyFailed);
    }
  }

  return (
    <section className="min-w-0 space-y-4">
      <div className="flex flex-col items-start gap-2">
        <Button variant="ghost" size="sm" className="-ml-2" onClick={onBack}>
          <ArrowLeft aria-hidden />
          {t.back}
        </Button>
        <h2 ref={headingRef} tabIndex={-1} className="break-words text-base font-semibold outline-none">{letter.title}</h2>
        <LetterMeta letter={letter} offer={offer} />
        {letter.tags.length > 0 && <p className="text-xs text-foreground-muted">{t.tags}: {letter.tags.join(", ")}</p>}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => void copy()}>{copied ? t.copied : t.copy}</Button>
        <Button variant="outline" onClick={onEdit}>{t.edit}</Button>
        <Button variant="ghost" onClick={onDelete}>{t.delete}</Button>
      </div>
      <Card className="px-4 py-4 sm:px-[18px]">
        <p className="max-w-prose whitespace-pre-wrap break-words text-sm leading-relaxed" data-testid="cover-letter-body">{letter.body}</p>
      </Card>
    </section>
  );
}

/**
 * The three universal letters (owner request, 14 December 2026): one row per track with its English and Czech letter,
 * each to open, copy or edit, or to create when it is missing.
 */
function UniversalLetters({
  letters,
  returnTo,
  onOpen,
  onEdit,
  onCreate,
}: {
  letters: CoverLetter[];
  /** The letter to focus after Back. */
  returnTo: string | null;
  onOpen: (id: string) => void;
  onEdit: (letter: CoverLetter) => void;
  onCreate: (track: OfferTrack, language: LetterLanguage) => void;
}) {
  const { lang } = useLang();
  const t = strings[lang];
  const tracks = devJobs[lang].tracks;
  const toast = useToast();
  const headingId = useId();
  const listRef = useRef<HTMLUListElement>(null);
  useEffect(() => {
    if (returnTo) listRef.current?.querySelector<HTMLElement>(`[data-universal-letter="${returnTo}"]`)?.focus();
  }, [returnTo]);

  async function copy(letter: CoverLetter) {
    try {
      await navigator.clipboard.writeText(letter.body);
      toast.ok(t.copyDone);
    } catch {
      toast.err(t.copyFailed);
    }
  }

  return (
    <Card aria-labelledby={headingId} role="region" data-testid="universal-letters">
      <div className="border-b border-border px-4 py-3 sm:px-[18px]">
        <h2 id={headingId} className="text-sm font-semibold">{t.universalTitle}</h2>
        <p className="mt-0.5 text-xs text-foreground-muted">{t.universalHint}</p>
      </div>
      <ul ref={listRef} className="divide-y divide-border">
        {OFFER_TRACKS.map((track) => (
          <li key={track} className="grid gap-x-6 gap-y-3 px-4 py-3 sm:px-[18px] lg:grid-cols-[7rem_minmax(0,1fr)_minmax(0,1fr)]" data-testid="universal-track">
            <h3 className="text-sm font-semibold lg:pt-0.5">{tracks[track]}</h3>
            {(["en", "cs"] as const).map((language) => {
              const letter = letters.find((item) => item.universal_track === track && item.language === language);
              const label = (action: string) => t.universalActionLabel(action, tracks[track], t.languageNames[language]);
              return (
                <div key={language} className="min-w-0 space-y-1.5" data-testid={`universal-${track}-${language}`}>
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-foreground-muted">
                    <span className="rounded border border-border px-1.5 py-px font-medium tabular-nums text-foreground" title={t.languageNames[language]}>
                      <span aria-hidden>{t.languageBadge[language]}</span>
                      <span className="sr-only">{t.languageNames[language]}</span>
                    </span>
                    {letter ? (
                      <span>
                        <span className="tabular-nums">{t.words(countWords(letter.body))}</span> · {t.universalUpdated(formatOfferDate(letter.updated_at, lang))}
                      </span>
                    ) : (
                      <span>{t.universalMissing}</span>
                    )}
                  </p>
                  {letter && <p className="line-clamp-2 break-words text-xs text-foreground-muted">{letter.body}</p>}
                  <div className="flex flex-wrap gap-1.5">
                    {letter ? (
                      <>
                        <Button variant="outline" size="sm" data-universal-letter={letter.id} onClick={() => onOpen(letter.id)} aria-label={label(t.open)}>{t.open}</Button>
                        <Button variant="ghost" size="sm" onClick={() => void copy(letter)} aria-label={label(t.copy)}>{t.copy}</Button>
                        <Button variant="ghost" size="sm" onClick={() => onEdit(letter)} aria-label={label(t.edit)}>{t.edit}</Button>
                      </>
                    ) : (
                      <Button variant="outline" size="sm" onClick={() => onCreate(track, language)} aria-label={label(t.create)}>
                        <Plus aria-hidden />
                        {t.create}
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** The letters stored with applications and offers, read only, each with Add to my letters. Collapsed by default. */
function StoredLetters({
  letters,
  applications,
  offers,
  status,
  onAdd,
}: {
  letters: CoverLetter[];
  applications: JobApplication[];
  offers: SavedJobPosition[];
  status: EntityStatus;
  onAdd: (stored: StoredLetter) => Promise<void>;
}) {
  const { lang } = useLang();
  const t = strings[lang];
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState<string | null>(null);
  const stored = useMemo(() => storedLetters(applications, offers, lang), [applications, offers, lang]);
  const inLibrary = useMemo(() => new Set(letters.map((letter) => paragraphKey(letter.body))), [letters]);
  if (!status.ready || stored.length === 0) return null;
  return (
    <Card>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
        className="focus-ring flex min-h-11 w-full items-center gap-2 rounded-lg px-4 py-3 text-left text-sm font-semibold sm:px-[18px]"
      >
        <span aria-hidden className={cn("text-foreground-subtle transition-transform motion-reduce:transition-none", open && "rotate-90")}>›</span>
        {t.storedTitle(stored.length)}
      </button>
      {open && (
        <div id={panelId} className="border-t border-border">
          <p className="px-4 pt-3 text-xs text-foreground-muted sm:px-[18px]">{t.storedHint}</p>
          <ul className="divide-y divide-border">
            {stored.map((item) => {
              const known = inLibrary.has(paragraphKey(item.body));
              return (
                <li key={item.key} className="space-y-2 px-4 py-3 sm:px-[18px]" data-testid="stored-letter">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0">
                      <p className="break-words text-sm font-medium">{item.title}</p>
                      <p className="text-xs text-foreground-muted">
                        {[t.languageBadge[item.language], item.date ? (item.kind === "application" ? t.storedSent(formatOfferDate(item.date, lang)) : t.storedSaved(formatOfferDate(item.date, lang))) : null].filter(Boolean).join(" · ")}
                      </p>
                    </div>
                    {known ? (
                      <p className="shrink-0 text-xs text-foreground-muted">{t.inLibrary}</p>
                    ) : (
                      <Button
                        variant="outline"
                        size="sm"
                        className="shrink-0 self-start"
                        disabled={adding === item.key}
                        aria-label={t.addToLibraryLabel(item.title)}
                        onClick={async () => {
                          setAdding(item.key);
                          await onAdd(item);
                          setAdding(null);
                        }}
                      >
                        {t.addToLibrary}
                      </Button>
                    )}
                  </div>
                  <details className="group text-sm">
                    <summary className="focus-ring inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 rounded-sm text-xs font-medium text-foreground-muted md:min-h-0 [&::-webkit-details-marker]:hidden">
                      <span aria-hidden className="text-foreground-subtle transition-transform group-open:rotate-90 motion-reduce:transition-none">›</span>
                      {t.showText}
                    </summary>
                    <p className="mt-2 max-w-prose whitespace-pre-wrap break-words leading-relaxed">{item.body}</p>
                  </details>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </Card>
  );
}
