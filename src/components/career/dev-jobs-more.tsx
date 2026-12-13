"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { CompanyLogo } from "@/components/career/company-logo";
import { useOfferVisibility } from "@/components/career/use-offer-visibility";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/ui/toast";
import { useLang } from "@/lib/i18n";
import { devJobs } from "@/lib/i18n/sections/dev-jobs";
import { formatOfferDate, parseScoreInput, parseWebsiteInput } from "@/lib/jobs/offers";
import { careerPositionKey } from "@/lib/jobs/research";
import { qk } from "@/lib/queries/keys";
import { createClient } from "@/lib/supabase/client";
import type { SavedJobPosition, Updater } from "@/lib/types";
import { cn } from "@/lib/utils";

export type MoreView = "add" | "dismissed" | "find" | "letters";
export type FindTab = "research" | "boards" | "companies";

/**
 * The last card of Dev jobs: everything that is not an offer to answer. Each button opens its tool in place of the
 * lists; Back returns here and to the same button.
 */
export function DevJobsMore({
  dismissedCount,
  onOpen,
  returnTo,
}: {
  dismissedCount: number;
  onOpen: (view: MoreView) => void;
  /** The button to focus on mount, after Back. */
  returnTo: MoreView | null;
}) {
  const { lang } = useLang();
  const t = devJobs[lang];
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (returnTo) ref.current?.querySelector<HTMLElement>(`[data-more="${returnTo}"]`)?.focus();
  }, [returnTo]);
  const items: [MoreView, string][] = [
    ["add", t.moreAdd],
    ["dismissed", t.moreDismissed(dismissedCount)],
    ["find", t.moreFind],
    ["letters", t.moreLetters],
  ];
  return (
    <Card>
      <div className="px-4 py-3 sm:px-[18px]">
        <h2 className="text-sm font-semibold">{t.more}</h2>
        <div ref={ref} className="mt-2.5 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          {items.map(([view, label]) => (
            <Button key={view} data-more={view} variant="outline" size="sm" className="justify-start whitespace-normal text-left sm:justify-center" onClick={() => onOpen(view)}>
              {label}
            </Button>
          ))}
        </div>
      </div>
    </Card>
  );
}

/** A More tool in place of the lists, with Back and its own heading, which takes focus when it opens. */
export function MoreViewFrame({ title, onBack, children }: { title: string; onBack: () => void; children: ReactNode }) {
  const { lang } = useLang();
  const t = devJobs[lang];
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    headingRef.current?.focus();
  }, []);
  return (
    <section className="min-w-0 space-y-4">
      <div className="flex flex-col items-start gap-2">
        <Button variant="ghost" size="sm" className="-ml-2" onClick={onBack}>
          <ArrowLeft aria-hidden />
          {t.back}
        </Button>
        <h2 ref={headingRef} tabIndex={-1} className="text-base font-semibold outline-none">{title}</h2>
      </div>
      {children}
    </section>
  );
}

const EMPTY_FORM = { url: "", title: "", company: "", location: "", description: "", score: "", website: "" };

/** Add one offer from a job ad link: the dashboard reads the page's title fields, the owner checks them and saves. */
export function AddOfferView({
  userId,
  savedPositions,
  setSavedPositions,
}: {
  userId: string;
  savedPositions: SavedJobPosition[];
  setSavedPositions: Updater<SavedJobPosition[]>;
}) {
  const { lang } = useLang();
  const t = devJobs[lang];
  const toast = useToast();
  const qc = useQueryClient();
  const ids = useId();
  const [form, setForm] = useState(EMPTY_FORM);
  const [showFields, setShowFields] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const field = (key: keyof typeof EMPTY_FORM) => (event: { target: { value: string } }) =>
    setForm((current) => ({ ...current, [key]: event.target.value }));
  const score = parseScoreInput(form.score);
  const website = parseWebsiteInput(form.website);

  const enrich = useMutation({
    mutationFn: async (url: string) => {
      const response = await fetch("/api/jobs/enrich", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      const result = (await response.json()) as Partial<Record<"url" | "title" | "company" | "location" | "description", string>> & { error?: string };
      if (!response.ok) throw new Error(result.error ?? "enrich-failed");
      return result;
    },
    onSuccess: (result) =>
      setForm((current) => ({
        ...current,
        ...Object.fromEntries(Object.entries(result).filter(([key, value]) => key !== "error" && typeof value === "string")),
      })),
    onError: () => toast.err(t.readFailed),
  });

  function readAd(url: string) {
    if (!url.trim()) return;
    setShowFields(true);
    enrich.mutate(url.trim());
  }

  const save = useMutation({
    mutationFn: async () => {
      const url = form.url.trim();
      const existing = savedPositions.find((row) => careerPositionKey(row.url) === careerPositionKey(url));
      // The new columns are sent only when they carry a value, so saving keeps working before the Dev jobs
      // migration is applied.
      const row: Record<string, unknown> = {
        user_id: userId,
        title: form.title.trim(),
        company: form.company.trim() || null,
        url,
        source: "manual",
        location: form.location.trim() || null,
        description: form.description.trim() || null,
        updated_at: new Date().toISOString(),
      };
      if (score !== null && score !== undefined) row.match_score = score;
      if (website) row.company_website = website;
      // Adding a dismissed offer again by hand brings it back.
      if (existing?.dismissed_at) row.dismissed_at = null;
      const { data, error } = await createClient()
        .from("saved_job_positions")
        .upsert(row, { onConflict: "user_id,url" })
        .select()
        .single();
      if (error || !data || Array.isArray(data)) throw error ?? new Error("no-data");
      return data as SavedJobPosition;
    },
    onSuccess: (position) => {
      setSavedPositions((current) => [position, ...current.filter((row) => row.id !== position.id)]);
      setForm(EMPTY_FORM);
      setShowFields(false);
      setAttempted(false);
      toast.ok(t.offerSaved);
      void qc.invalidateQueries({ queryKey: qk.savedJobPositions });
    },
    onError: () => toast.err(t.offerSaveFailed),
  });

  const inputClass = "text-base md:text-[13px]";
  return (
    <Card className="space-y-3 px-4 py-4 sm:px-[18px]">
      <p className="text-sm text-foreground-muted">{t.addDescription}</p>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <div className="min-w-0 flex-1 space-y-1.5">
          <Label htmlFor={`${ids}-url`}>{t.link}</Label>
          <Input
            id={`${ids}-url`}
            type="url"
            inputMode="url"
            value={form.url}
            onChange={field("url")}
            onPaste={(event) => {
              const url = event.clipboardData.getData("text").trim();
              if (url) queueMicrotask(() => readAd(url));
            }}
            placeholder="https://…"
            className={inputClass}
          />
        </div>
        <Button type="button" variant="outline" onClick={() => readAd(form.url)} disabled={!form.url.trim() || enrich.isPending}>
          {enrich.isPending ? t.reading : t.readAd}
        </Button>
      </div>
      {showFields && (
        <form
          noValidate
          className="space-y-3 border-t border-border pt-3"
          onSubmit={(event) => {
            event.preventDefault();
            setAttempted(true);
            if (!form.url.trim() || !form.title.trim() || score === undefined || website === undefined || save.isPending) return;
            save.mutate();
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor={`${ids}-title`}>{t.position}</Label>
              <Input id={`${ids}-title`} required value={form.title} onChange={field("title")} className={inputClass} aria-invalid={attempted && !form.title.trim()} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`${ids}-company`}>{t.company}</Label>
              <Input id={`${ids}-company`} value={form.company} onChange={field("company")} className={inputClass} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`${ids}-location`}>{t.location}</Label>
              <Input id={`${ids}-location`} value={form.location} onChange={field("location")} className={inputClass} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`${ids}-score`}>{t.score}</Label>
              <Input
                id={`${ids}-score`}
                inputMode="numeric"
                value={form.score}
                onChange={field("score")}
                className={inputClass}
                aria-invalid={attempted && score === undefined}
                aria-describedby={attempted && score === undefined ? `${ids}-score-error` : undefined}
              />
              {attempted && score === undefined && <p id={`${ids}-score-error`} className="text-xs text-destructive">{t.scoreInvalid}</p>}
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor={`${ids}-website`}>{t.website}</Label>
              <Input
                id={`${ids}-website`}
                type="url"
                inputMode="url"
                placeholder="https://"
                value={form.website}
                onChange={field("website")}
                className={inputClass}
                aria-invalid={attempted && website === undefined}
                aria-describedby={attempted && website === undefined ? `${ids}-website-error` : `${ids}-website-hint`}
              />
              {attempted && website === undefined
                ? <p id={`${ids}-website-error`} className="text-xs text-destructive">{t.websiteInvalid}</p>
                : <p id={`${ids}-website-hint`} className="text-xs text-foreground-muted">{t.websiteHint}</p>}
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`${ids}-description`}>{t.jobDescription}</Label>
            <Textarea id={`${ids}-description`} rows={6} value={form.description} onChange={field("description")} className="text-base md:text-sm" />
          </div>
          <div className="flex justify-end">
            <Button type="submit" disabled={!form.url.trim() || !form.title.trim() || save.isPending}>
              {save.isPending ? t.saving : t.saveOffer}
            </Button>
          </div>
        </form>
      )}
    </Card>
  );
}

/** Offers the owner dismissed, newest dismissal first, each with Restore. */
export function DismissedOffersView({
  offers,
  setSavedPositions,
}: {
  offers: SavedJobPosition[];
  setSavedPositions: Updater<SavedJobPosition[]>;
}) {
  const { lang } = useLang();
  const t = devJobs[lang];
  const visibility = useOfferVisibility(setSavedPositions);
  if (offers.length === 0) {
    return (
      <Card className="px-4 py-6 sm:px-[18px]">
        <p className="text-sm text-foreground-muted">{t.dismissedEmpty}</p>
      </Card>
    );
  }
  return (
    <Card>
      <ul className="divide-y divide-border">
        {offers.map((offer) => (
          <li key={offer.id} className="flex flex-col gap-2.5 px-4 py-3 sm:flex-row sm:items-center sm:gap-4 sm:px-[18px]">
            <div className="flex min-w-0 flex-1 gap-3">
              <CompanyLogo name={offer.company ?? offer.title} company_website={offer.company_website} logo_url={offer.logo_url} className="mt-0.5" />
              <div className="min-w-0 flex-1">
                <a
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
                <p className="mt-0.5 break-words text-xs text-foreground-muted">
                  {[offer.company, offer.dismissed_at ? t.dismissedOn(formatOfferDate(offer.dismissed_at, lang)) : null].filter(Boolean).join(" · ")}
                </p>
              </div>
            </div>
            <div className="pl-11 sm:shrink-0 sm:pl-0">
              <Button
                variant="outline"
                size="sm"
                aria-label={t.restoreLabel(offer.title)}
                disabled={visibility.isPending && visibility.variables?.offer.id === offer.id}
                onClick={() => visibility.mutate({ offer, dismiss: false })}
              >
                {t.restore}
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** Find offers: three tabs, one panel at a time. Arrow keys, Home and End move between the tabs. */
export function FindOffersTabs({
  tab,
  onTabChange,
  panels,
}: {
  tab: FindTab;
  onTabChange: (tab: FindTab) => void;
  panels: Record<FindTab, ReactNode>;
}) {
  const { lang } = useLang();
  const t = devJobs[lang];
  const ids = useId();
  const tabs: [FindTab, string][] = [
    ["research", t.tabResearch],
    ["boards", t.tabBoards],
    ["companies", t.tabCompanies],
  ];
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const index = tabs.findIndex(([value]) => value === tab);
    const next =
      event.key === "ArrowRight" ? (index + 1) % tabs.length
      : event.key === "ArrowLeft" ? (index - 1 + tabs.length) % tabs.length
      : event.key === "Home" ? 0
      : event.key === "End" ? tabs.length - 1
      : null;
    if (next === null) return;
    event.preventDefault();
    onTabChange(tabs[next][0]);
    event.currentTarget.querySelector<HTMLElement>(`[data-tab="${tabs[next][0]}"]`)?.focus();
  }
  return (
    <div className="min-w-0 space-y-4">
      <div role="tablist" aria-label={t.findTabs} onKeyDown={onKeyDown} className="flex max-w-full flex-wrap gap-1 rounded-md border border-border bg-surface p-0.5 sm:w-fit">
        {tabs.map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="tab"
            data-tab={value}
            id={`${ids}-${value}-tab`}
            // Only the shown panel exists, so only its tab points at it.
            aria-controls={tab === value ? `${ids}-${value}-panel` : undefined}
            aria-selected={tab === value}
            tabIndex={tab === value ? 0 : -1}
            onClick={() => onTabChange(value)}
            className={cn(
              "min-h-11 flex-1 rounded px-3 py-1.5 text-sm font-medium transition-colors focus-ring md:min-h-8 sm:flex-none",
              tab === value ? "bg-accent text-foreground" : "text-foreground-muted hover:text-foreground",
            )}
          >
            {label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`${ids}-${tab}-panel`} aria-labelledby={`${ids}-${tab}-tab`} className="min-w-0">
        {panels[tab]}
      </div>
    </div>
  );
}
