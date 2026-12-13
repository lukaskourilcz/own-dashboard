"use client";

import { useEffect, useRef, useState } from "react";
import { ExternalLink } from "lucide-react";
import { CompanyLogo } from "@/components/career/company-logo";
import { MarkAppliedDialog } from "@/components/career/mark-applied-dialog";
import { useOfferVisibility } from "@/components/career/use-offer-visibility";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";
import { useLang } from "@/lib/i18n";
import { devJobs } from "@/lib/i18n/sections/dev-jobs";
import { formatOfferDate, formatScorePercent, offerNote, offerScore } from "@/lib/jobs/offers";
import { isGoogleLetterUrl } from "@/lib/jobs/pipeline";
import type { EntityStatus } from "@/lib/queries/entities";
import type { JobApplication, SavedJobPosition, Updater } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Rows shown before "Show all". */
export const OFFER_PAGE = 10;

/**
 * The first card of Dev jobs: the saved offers the owner has not applied for, best chance first, each with its
 * logo, the ad link, the chance and the two decisions that remove it from the list.
 */
export function OfferList({
  offers,
  status,
  onRetry,
  setSavedPositions,
  setApplications,
}: {
  /** Already filtered and sorted by `unansweredOffers`. */
  offers: SavedJobPosition[];
  status: EntityStatus;
  onRetry: () => void;
  setSavedPositions: Updater<SavedJobPosition[]>;
  setApplications: Updater<JobApplication[]>;
}) {
  const { lang } = useLang();
  const t = devJobs[lang];
  const [expanded, setExpanded] = useState(false);
  const [markFor, setMarkFor] = useState<SavedJobPosition | null>(null);
  const visibility = useOfferVisibility(setSavedPositions);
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
  }, [offers]);

  const visible = expanded ? offers : offers.slice(0, OFFER_PAGE);
  const loading = !status.ready && !status.failed;

  return (
    <Card>
      <div className="border-b border-border px-4 py-3 sm:px-[18px]">
        <h2 id="dev-jobs-offers-title" ref={headingRef} tabIndex={-1} className="text-sm font-semibold outline-none">
          {t.unansweredTitle(status.ready ? offers.length : 0)}
        </h2>
        <p className="mt-0.5 text-xs text-foreground-muted">{t.chanceNote}</p>
      </div>
      {loading ? (
        <p role="status" className="px-4 py-6 text-sm text-foreground-muted sm:px-[18px]">{t.loading}</p>
      ) : status.failed ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 px-4 py-6 text-sm sm:px-[18px]">
          <span>{t.loadFailed}</span>
          <Button variant="outline" size="sm" onClick={onRetry}>{t.retry}</Button>
        </div>
      ) : offers.length === 0 ? (
        <p className="px-4 py-6 text-sm text-foreground-muted sm:px-[18px]">{t.empty}</p>
      ) : (
        <>
          <ul ref={listRef} className="divide-y divide-border">
            {visible.map((offer, index) => (
              <OfferRow
                key={offer.id}
                offer={offer}
                dismissing={visibility.isPending && visibility.variables?.offer.id === offer.id}
                onMarkApplied={() => setMarkFor(offer)}
                onDismiss={() => {
                  // Set before the write: the list can re-render before a per-call success callback runs.
                  pendingFocus.current = index;
                  visibility.mutate({ offer, dismiss: true }, { onError: () => { pendingFocus.current = null; } });
                }}
              />
            ))}
          </ul>
          {offers.length > OFFER_PAGE && (
            <div className="border-t border-border px-4 py-2.5 sm:px-[18px]">
              <Button variant="ghost" size="sm" aria-expanded={expanded} onClick={() => setExpanded((open) => !open)}>
                {expanded ? t.showFewer : t.showAll(offers.length)}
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
        />
      )}
    </Card>
  );
}

function OfferRow({
  offer,
  dismissing,
  onMarkApplied,
  onDismiss,
}: {
  offer: SavedJobPosition;
  dismissing: boolean;
  onMarkApplied: () => void;
  onDismiss: () => void;
}) {
  const { lang } = useLang();
  const t = devJobs[lang];
  const score = offerScore(offer);
  const note = offerNote(offer.notes);
  const driveLetter = offer.cover_letter_url && isGoogleLetterUrl(offer.cover_letter_url) ? offer.cover_letter_url : null;
  const meta = [offer.company, offer.location, t.saved(formatOfferDate(offer.saved_at, lang))].filter(Boolean).join(" · ");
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
          {driveLetter && (
            <Button asChild variant="ghost" size="sm">
              <a href={driveLetter} target="_blank" rel="noreferrer" aria-label={t.driveLetterLabel(offer.title)}>
                {t.driveLetter}
                <ExternalLink aria-hidden />
              </a>
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={onMarkApplied} aria-label={t.markAppliedLabel(offer.title)}>
            {t.markApplied}
          </Button>
          <Button variant="ghost" size="sm" onClick={onDismiss} disabled={dismissing} aria-label={t.dismissLabel(offer.title)}>
            {t.dismiss}
          </Button>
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
