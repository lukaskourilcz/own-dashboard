"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { ExternalLink } from "lucide-react";
import { CompanyLogo } from "@/components/career/company-logo";
import { MarkAppliedDialog } from "@/components/career/mark-applied-dialog";
import { useCoverLetterLinks } from "@/components/career/use-career-library";
import { useOfferTrack, useOfferVisibility } from "@/components/career/use-offer-visibility";
import { useTrackChoice } from "@/components/career/use-track-choice";
import type { LetterIntent } from "@/components/panels/cover-letters-panel";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { SimpleSelect } from "@/components/ui/select";
import { StatusBadge } from "@/components/ui/status-badge";
import { useLang } from "@/lib/i18n";
import { devJobs } from "@/lib/i18n/sections/dev-jobs";
import { formatOfferDate, formatScorePercent, offerNote, offerScore } from "@/lib/jobs/offers";
import { isGoogleLetterUrl } from "@/lib/jobs/pipeline";
import { OFFER_TRACKS, isOfferTrack, offerTrack, offersOfTrack, trackCounts, type OfferTrack } from "@/lib/jobs/tracks";
import type { EntityStatus } from "@/lib/queries/entities";
import type { JobApplication, SavedJobPosition, Updater } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Rows shown before "Show all". */
export const OFFER_PAGE = 10;

/**
 * The first card of Dev jobs: the saved offers the owner has not applied for, best chance first, each with its
 * logo, the ad link, the chance, its letter and the two decisions that remove it from the list. A toggle shows one
 * track at a time (Fullstack, Frontend or AI, owner request 14 December 2026), and each offer can move to another.
 */
export function OfferList({
  offers,
  status,
  onRetry,
  setSavedPositions,
  setApplications,
  isPreview = false,
  onOpenLetters,
}: {
  /** Already filtered and sorted by `unansweredOffers`. */
  offers: SavedJobPosition[];
  status: EntityStatus;
  onRetry: () => void;
  setSavedPositions: Updater<SavedJobPosition[]>;
  setApplications: Updater<JobApplication[]>;
  isPreview?: boolean;
  /** Opens Cover letters; without it the rows show no letter control of their own. */
  onOpenLetters?: (intent: LetterIntent) => void;
}) {
  const { lang } = useLang();
  const t = devJobs[lang];
  const [expanded, setExpanded] = useState(false);
  const [markFor, setMarkFor] = useState<SavedJobPosition | null>(null);
  const visibility = useOfferVisibility(setSavedPositions);
  const trackChange = useOfferTrack(setSavedPositions);
  const [track, setTrack] = useTrackChoice();
  const counts = useMemo(() => trackCounts(offers), [offers]);
  const shown = useMemo(() => offersOfTrack(offers, track), [offers, track]);
  // Where the last moved offer went, said once and shown until the track changes.
  const [moved, setMoved] = useState("");
  // Only which offers have letters, never the letters' text (owner's letters stay in Cover letters).
  const links = useCoverLetterLinks(isPreview);
  const lettersByOffer = useMemo(() => {
    const map = new Map<string, { count: number; newest: { id: string; updated_at: string } }>();
    for (const link of links) {
      if (!link.saved_position_id) continue;
      const entry = map.get(link.saved_position_id);
      if (!entry) map.set(link.saved_position_id, { count: 1, newest: link });
      else {
        entry.count += 1;
        if (link.updated_at > entry.newest.updated_at) entry.newest = link;
      }
    }
    return map;
  }, [links]);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  // Where focus goes once a row leaves the list: the row that takes its place, else the heading.
  const pendingFocus = useRef<number | null>(null);
  useEffect(() => {
    const index = pendingFocus.current;
    if (index === null) return;
    pendingFocus.current = null;
    const links = listRef.current?.querySelectorAll<HTMLElement>("[data-offer-title]");
    const target = links && links.length > 0 ? links[Math.min(index, links.length - 1)] : headingRef.current;
    target?.focus();
  }, [shown]);

  const visible = expanded ? shown : shown.slice(0, OFFER_PAGE);
  const loading = !status.ready && !status.failed;
  const showTracks = status.ready && offers.length > 0;

  function chooseTrack(next: OfferTrack) {
    setTrack(next);
    setExpanded(false);
    setMoved("");
  }

  return (
    <Card>
      <div className="flex flex-col gap-3 border-b border-border px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-[18px]">
        <div className="min-w-0">
          <h2 id="dev-jobs-offers-title" ref={headingRef} tabIndex={-1} className="text-sm font-semibold outline-none">
            {t.unansweredTitle(status.ready ? offers.length : 0)}
          </h2>
          <p className="mt-0.5 text-xs text-foreground-muted">{t.chanceNote}</p>
        </div>
        {showTracks && (
          <SegmentedControl
            aria-label={t.trackChoice}
            value={track}
            onValueChange={chooseTrack}
            options={OFFER_TRACKS.map((value) => ({ value, label: t.tracks[value], badge: counts[value], badgeLabel: t.trackOffers(counts[value]) }))}
            className="sm:shrink-0"
          />
        )}
      </div>
      {/* Always present once the list is there, so the move is announced. */}
      {showTracks && (
        <p role="status" className={moved ? "border-b border-border px-4 py-2 text-xs text-foreground-muted sm:px-[18px]" : "sr-only"}>{moved}</p>
      )}
      {loading ? (
        <p role="status" className="px-4 py-6 text-sm text-foreground-muted sm:px-[18px]">{t.loading}</p>
      ) : status.failed ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 px-4 py-6 text-sm sm:px-[18px]">
          <span>{t.loadFailed}</span>
          <Button variant="outline" size="sm" onClick={onRetry}>{t.retry}</Button>
        </div>
      ) : offers.length === 0 ? (
        <p className="px-4 py-6 text-sm text-foreground-muted sm:px-[18px]">{t.empty}</p>
      ) : shown.length === 0 ? (
        <p className="px-4 py-6 text-sm text-foreground-muted sm:px-[18px]" data-testid="dev-jobs-track-empty">{t.trackEmpty(t.tracks[track])}</p>
      ) : (
        <>
          <ul ref={listRef} className="divide-y divide-border">
            {visible.map((offer, index) => (
              <OfferRow
                key={offer.id}
                offer={offer}
                dismissing={visibility.isPending && visibility.variables?.offer.id === offer.id}
                moving={trackChange.isPending && trackChange.variables?.offer.id === offer.id}
                letters={lettersByOffer.get(offer.id)}
                onOpenLetters={onOpenLetters}
                onMarkApplied={() => setMarkFor(offer)}
                onDismiss={() => {
                  // Set before the write: the list can re-render before a per-call success callback runs.
                  pendingFocus.current = index;
                  visibility.mutate({ offer, dismiss: true }, { onError: () => { pendingFocus.current = null; } });
                }}
                onTrackChange={(next) => {
                  if (next === offerTrack(offer)) return;
                  // The offer leaves this track: focus goes to the row that takes its place.
                  pendingFocus.current = index;
                  trackChange.mutate({ offer, track: next }, {
                    onSuccess: () => setMoved(t.trackMoved(offer.title, t.tracks[next])),
                    onError: () => { pendingFocus.current = null; },
                  });
                }}
              />
            ))}
          </ul>
          {shown.length > OFFER_PAGE && (
            <div className="border-t border-border px-4 py-2.5 sm:px-[18px]">
              <Button variant="ghost" size="sm" aria-expanded={expanded} onClick={() => setExpanded((open) => !open)}>
                {expanded ? t.showFewer : t.showAll(shown.length)}
              </Button>
            </div>
          )}
        </>
      )}
      {markFor && (
        <MarkAppliedDialog
          key={markFor.id}
          offer={markFor}
          onClose={() => setMarkFor(null)}
          onSaved={() => {
            const index = visible.findIndex((row) => row.id === markFor.id);
            pendingFocus.current = index < 0 ? 0 : index;
          }}
          setApplications={setApplications}
          setSavedPositions={setSavedPositions}
          isPreview={isPreview}
        />
      )}
    </Card>
  );
}

function OfferRow({
  offer,
  dismissing,
  moving,
  letters,
  onOpenLetters,
  onMarkApplied,
  onDismiss,
  onTrackChange,
}: {
  offer: SavedJobPosition;
  dismissing: boolean;
  /** Its track change is being saved. */
  moving: boolean;
  /** The offer's letters in Cover letters: how many, and the newest to open. */
  letters?: { count: number; newest: { id: string } };
  onOpenLetters?: (intent: LetterIntent) => void;
  onMarkApplied: () => void;
  onDismiss: () => void;
  onTrackChange: (track: OfferTrack) => void;
}) {
  const { lang } = useLang();
  const t = devJobs[lang];
  const trackId = useId();
  const score = offerScore(offer);
  const note = offerNote(offer.notes);
  const driveLetter = offer.cover_letter_url && isGoogleLetterUrl(offer.cover_letter_url) ? offer.cover_letter_url : null;
  const meta = [offer.company, offer.location, t.saved(formatOfferDate(offer.saved_at, lang))].filter(Boolean).join(" · ");
  // One letter control: letters in Cover letters, else the Drive link, else Write letter.
  const letterControl = letters && onOpenLetters ? (
    <Button variant="ghost" size="sm" onClick={() => onOpenLetters({ open: letters.newest.id })} aria-label={t.linkedLettersLabel(letters.count, offer.title)}>
      {t.linkedLetters(letters.count)}
    </Button>
  ) : driveLetter ? (
    <Button asChild variant="ghost" size="sm">
      <a href={driveLetter} target="_blank" rel="noreferrer" aria-label={t.driveLetterLabel(offer.title)}>
        {t.driveLetter}
        <ExternalLink aria-hidden />
      </a>
    </Button>
  ) : onOpenLetters ? (
    <Button variant="ghost" size="sm" onClick={() => onOpenLetters({ compose: offer.id })} aria-label={t.writeLetterLabel(offer.title)}>
      {t.writeLetter}
    </Button>
  ) : null;

  return (
    <li className="flex flex-col gap-2.5 px-4 py-3.5 sm:flex-row sm:items-start sm:gap-4 sm:px-[18px]" data-testid="dev-jobs-offer">
      <div className="flex min-w-0 flex-1 gap-3">
        <CompanyLogo name={offer.company ?? offer.title} company_website={offer.company_website} logo_url={offer.logo_url} className="mt-0.5" />
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-start gap-3">
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
              <a
                data-offer-title
                href={offer.url}
                target="_blank"
                rel="noreferrer"
                aria-label={t.openAd(offer.title, offer.company)}
                className="focus-ring min-w-0 break-words rounded-sm text-sm font-semibold text-foreground hover:underline"
              >
                {offer.title}
                {/* Inline, so the icon follows the last word when the title wraps. */}
                <ExternalLink className="ml-1 inline size-3.5 align-[-2px] text-foreground-subtle" aria-hidden />
              </a>
              {offer.readiness === "needs_review" && <StatusBadge value="needs_review" label={t.needsCheck} tone="warning" />}
            </div>
            {/* Phones: the chance sits on the title line, so it is read with the title. */}
            <Chance score={score} className="pt-px sm:hidden" />
          </div>
          <p className="mt-0.5 break-words text-xs text-foreground-muted">{meta}</p>
          {note && <p className="mt-1.5 line-clamp-2 break-words text-xs text-foreground-muted">{note}</p>}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 pl-11 sm:shrink-0 sm:flex-col sm:items-end sm:pl-0">
        <Chance score={score} className="hidden sm:block" />
        <div className="flex flex-wrap items-center gap-1.5 sm:justify-end">
          {/* On a phone the letter control takes its own line, so Mark as applied and Dismiss always sit together. */}
          {letterControl && <div className="flex basis-full sm:basis-auto">{letterControl}</div>}
          <Button variant="outline" size="sm" onClick={onMarkApplied} aria-label={t.markAppliedLabel(offer.title)}>
            {t.markApplied}
          </Button>
          <Button variant="ghost" size="sm" onClick={onDismiss} disabled={dismissing} aria-label={t.dismissLabel(offer.title)}>
            {t.dismiss}
          </Button>
          <div className="flex items-center gap-1.5">
            <label htmlFor={trackId} className="text-xs text-foreground-muted">{t.trackLabel}</label>
            <SimpleSelect
              id={trackId}
              aria-label={t.trackSelectLabel(offer.title)}
              value={offerTrack(offer)}
              // Not disabled while the move saves: a disabled select drops keyboard focus, and a failed save keeps
              // the offer here. A second pick during the save is ignored.
              onValueChange={(value) => { if (!moving && isOfferTrack(value)) onTrackChange(value); }}
              options={OFFER_TRACKS.map((value) => ({ value, label: t.tracks[value] }))}
              className="w-auto min-w-[6.75rem] text-base md:h-7 md:text-xs"
            />
          </div>
        </div>
      </div>
    </li>
  );
}

/** The offer's chance as a percentage with its word, and the full sentence for screen readers and on hover. */
function Chance({ score, className }: { score: number | null; className?: string }) {
  const { lang } = useLang();
  const t = devJobs[lang];
  const percent = score === null ? null : formatScorePercent(score, lang);
  return (
    <p
      className={cn(
        "shrink-0 whitespace-nowrap",
        score === null ? "text-xs text-foreground-muted" : "text-sm font-semibold tabular-nums text-foreground",
        className,
      )}
      title={percent === null ? t.noScoreHint : t.chanceHint(percent)}
    >
      <span aria-hidden>{percent === null ? t.noScore : t.chance(percent)}</span>
      <span className="sr-only">{percent === null ? t.noScoreHint : t.chanceHint(percent)}</span>
    </p>
  );
}
