"use client";

import { CareerDocuments } from "@/components/panels/career-documents";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format, formatDistanceToNow } from "date-fns";
import {
  AlertTriangle,
  BriefcaseBusiness,
  Bookmark,
  Check,
  ExternalLink,
  Plus,
  RefreshCw,
  Search,
  Star,
  Target,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { useConfirmation } from "@/components/ui/confirmation-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PageHeader } from "@/components/ui/page-header";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
  SimpleSelect,
} from "@/components/ui/select";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip } from "@/components/ui/tooltip";
import { useToast } from "@/components/ui/toast";
import { createClient } from "@/lib/supabase/client";
import { qk } from "@/lib/queries/keys";
import type { EntityStatus } from "@/lib/queries/entities";
import { useDateLocale, useDict, useLang } from "@/lib/i18n";
import { devJobs } from "@/lib/i18n/sections/dev-jobs";
import { jobSourceLabel } from "@/lib/jobs/meta";
import { JobSources } from "@/components/panels/job-sources";
import { compareByFit, matchListing, type JobMatch } from "@/lib/jobs/match";
import { BUILTIN_TEMPLATES, fillTemplate } from "@/lib/jobs/template";
import { dismissedOffers, unansweredOffers } from "@/lib/jobs/offers";
import type {
  CoverLetterTemplate,
  JobApplication,
  JobApplicationEvent,
  JobListing,
  JobRole,
  JobScrapeRun,
  JobUserState,
  JobUserStateValue,
  SavedJobPosition,
  Updater,
} from "@/lib/types";
import { cn } from "@/lib/utils";

import { isCareerRelevant, isPrague, careerSeniority } from "@/lib/jobs/filter";
import { CareerResearchWorkspace, CareerLetterReview, JobBoardLinks } from "./career-research-workspace";
import { careerPositionKey } from "@/lib/jobs/research";
import { CareerCompanies } from "./career-companies";
import { CareerLetterHelper } from "./career-letter-helper";
import { OfferList } from "@/components/career/offer-list";
import { SentApplications } from "@/components/career/sent-applications";
import {
  AddOfferView,
  DevJobsMore,
  DismissedOffersView,
  FindOffersTabs,
  MoreViewFrame,
  type FindTab,
  type MoreView,
} from "@/components/career/dev-jobs-more";
import type { Availability } from "@/lib/jobs/availability";
import type { LetterIntent } from "@/components/panels/cover-letters-panel";
import type { LetterLanguage } from "@/lib/jobs/letter-helper";

// Fit-level → badge tone. Warmer/greener = stronger match.
const FIT_TONE: Record<JobMatch["level"], string> = {
  strong: "bg-success/10 text-foreground border-success/30",
  good: "bg-primary/10 text-primary border-primary/25",
  partial: "bg-warning/10 text-foreground border-warning/25",
  weak: "bg-surface-muted text-foreground-muted border-border",
  unknown: "bg-surface text-foreground-subtle border-border",
};

// A listing counts as a "strong fit" (for the quick filter) at this score.
const STRONG_FIT_MIN = 50;

/** A board match as a saved offer's score: a whole number from 0 to 100, or null. */
function boardScore(score: number | null | undefined): number | null {
  return typeof score === "number" && Number.isFinite(score) ? Math.min(100, Math.max(0, Math.round(score))) : null;
}

type Props = {
  /** True after the job boards and letters data loaded in this page session. */
  activated: boolean;
  /** Fetch the job boards and letters data (on demand) and mark it active. */
  onActivate: () => Promise<void>;
  isPreview?: boolean;
  listings: JobListing[];
  userStates: JobUserState[];
  setUserStates: Updater<JobUserState[]>;
  savedPositions: SavedJobPosition[];
  setSavedPositions: Updater<SavedJobPosition[]>;
  /** Whether the saved offers and the applications hold real rows yet (they load with the route). */
  careerStatus: EntityStatus;
  applications: JobApplication[];
  setApplications: Updater<JobApplication[]>;
  /** The on-demand history store; the preview's fixture history feeds the Update dialog. */
  events: JobApplicationEvent[];
  templates: CoverLetterTemplate[];
  setTemplates: Updater<CoverLetterTemplate[]>;
  lastRun: JobScrapeRun | null;
  userId: string;
  /** Open Cover letters: the composer for an offer, or one letter. */
  onOpenLetters: (intent: LetterIntent) => void;
};

/**
 * Dev jobs (owner request, 13 December 2026): the offers not applied for yet, best chance first, then the sent
 * applications, then More. Job boards, research, companies and letters open from More in place of the lists.
 */
export function JobsPanel({
  activated,
  onActivate,
  isPreview = false,
  listings,
  userStates,
  setUserStates,
  savedPositions,
  setSavedPositions,
  careerStatus,
  applications,
  setApplications,
  events,
  templates,
  setTemplates,
  lastRun,
  userId,
  onOpenLetters,
}: Props) {
  const tj = useDict().jobs;
  const { lang } = useLang();
  const t = devJobs[lang];
  const qc = useQueryClient();
  const toast = useToast();
  const [view, setView] = useState<MoreView | null>(null);
  const [returnTo, setReturnTo] = useState<MoreView | null>(null);
  const [findTab, setFindTab] = useState<FindTab>("research");
  const [checking, setChecking] = useState(false);
  const [activationFailed, setActivationFailed] = useState(false);
  const relevantListings = useMemo(() => listings.filter(isCareerRelevant), [listings]);
  const offers = useMemo(() => unansweredOffers(savedPositions, applications), [savedPositions, applications]);
  const dismissed = useMemo(() => dismissedOffers(savedPositions, applications), [savedPositions, applications]);

  // Listings the owner already applied to, by listing id and by URL (a manual
  // log may match a scraped offer only by its link).
  const appliedListingIds = useMemo(
    () => new Set(applications.map((a) => a.listing_id).filter((x): x is string => !!x)),
    [applications],
  );
  const appliedUrls = useMemo(
    () => new Set(applications.filter((a) => !!a.url).map((a) => careerPositionKey(a.url))),
    [applications],
  );

  async function loadCareer() {
    setActivationFailed(false);
    try { await onActivate(); } catch { setActivationFailed(true); }
  }

  // Explicit feed refresh under Find offers, Job boards. The rate limit is
  // unchanged; nothing refreshes on a timer or focus.
  async function checkOffers() {
    setChecking(true);
    try {
      if (!isPreview) {
        const response = await fetch("/api/jobs/refresh", { method: "POST" }).catch(() => null);
        if (response?.status === 429) toast.err(tj.refreshRateLimited);
        else if (!response?.ok) toast.err(tj.refreshErr);
        else toast.ok(tj.refreshOk);
      }
      await onActivate();
      await Promise.all([
        qc.invalidateQueries({ queryKey: qk.jobLastRun }),
        qc.invalidateQueries({ queryKey: qk.jobAvailability }),
      ]);
    } catch {
      setActivationFailed(true);
      toast.err(tj.refreshErr);
    } finally {
      setChecking(false);
    }
  }

  function retryLists() {
    void qc.refetchQueries({ queryKey: qk.savedJobPositions });
    void qc.refetchQueries({ queryKey: qk.jobApplications });
  }

  function openView(next: MoreView) {
    setView(next);
    if (!activated && (next === "letters" || (next === "find" && findTab === "boards"))) void loadCareer();
  }

  function changeFindTab(next: FindTab) {
    setFindTab(next);
    if (next === "boards" && !activated) void loadCareer();
  }

  const onDemand = (content: React.ReactNode) =>
    activated ? content : (
      <Card className="px-4 py-5 sm:px-[18px]">
        <p role={activationFailed ? "alert" : "status"} className="text-sm">
          {activationFailed ? t.boardsFailed : t.boardsLoading}
        </p>
        {activationFailed && <Button variant="outline" size="sm" className="mt-3" onClick={() => void loadCareer()}>{t.retry}</Button>}
      </Card>
    );

  const titles: Record<MoreView, string> = {
    add: t.addTitle,
    dismissed: t.dismissedTitle,
    find: t.findTitle,
    letters: t.lettersTitle,
  };

  return (
    <div className="min-w-0">
      <PageHeader title={t.title} description={t.description} />
      {view ? (
        <MoreViewFrame
          title={view === "dismissed" ? `${titles.dismissed} (${dismissed.length})` : titles[view]}
          onBack={() => {
            setReturnTo(view);
            setView(null);
          }}
        >
          {view === "add" ? (
            <AddOfferView userId={userId} savedPositions={savedPositions} setSavedPositions={setSavedPositions} />
          ) : view === "dismissed" ? (
            <DismissedOffersView offers={dismissed} setSavedPositions={setSavedPositions} />
          ) : view === "find" ? (
            <FindOffersTabs
              tab={findTab}
              onTabChange={changeFindTab}
              panels={{
                research: (
                  <CareerResearchWorkspace
                    isPreview={isPreview}
                    userId={userId}
                    savedPositions={savedPositions}
                    setSavedPositions={setSavedPositions}
                    applications={applications}
                  />
                ),
                boards: (
                  <div className="space-y-4">
                    {onDemand(
                      <OpenPositionsView
                        isPreview={isPreview}
                        listings={relevantListings}
                        userStates={userStates}
                        setUserStates={setUserStates}
                        appliedListingIds={appliedListingIds}
                        appliedUrls={appliedUrls}
                        lastRun={lastRun}
                        userId={userId}
                        savedPositions={savedPositions}
                        setSavedPositions={setSavedPositions}
                        checking={checking}
                        onCheck={checkOffers}
                      />,
                    )}
                    <JobBoardLinks />
                  </div>
                ),
                companies: <CareerCompanies userId={userId} isPreview={isPreview} />,
              }}
            />
          ) : (
            onDemand(
              <>
                <CareerDocuments applications={applications} savedPositions={offers} cs={lang === "cs"} />
                <h2 className="mb-3 text-base font-semibold">{t.draftTitle}</h2>
                <CareerLetterReview />
                <LetterWorkspace templates={templates} setTemplates={setTemplates} userId={userId} applications={applications} />
              </>,
            )
          )}
        </MoreViewFrame>
      ) : (
        <div className="space-y-4">
          <OfferList
            offers={offers}
            status={careerStatus}
            onRetry={retryLists}
            setSavedPositions={setSavedPositions}
            setApplications={setApplications}
            isPreview={isPreview}
            onOpenLetters={onOpenLetters}
          />
          <SentApplications
            applications={applications}
            setApplications={setApplications}
            status={careerStatus}
            previewEvents={isPreview ? events : undefined}
          />
          <DevJobsMore dismissedCount={dismissed.length} onOpen={openView} returnTo={returnTo} />
        </div>
      )}
    </div>
  );
}

/* ========================================================================= *
 * Open positions                                                            *
 * ========================================================================= */

function OpenPositionsView({
  isPreview,
  listings,
  userStates,
  setUserStates,
  appliedListingIds,
  appliedUrls,
  lastRun,
  userId,
  savedPositions,
  setSavedPositions,
  checking,
  onCheck,
}: {
  checking: boolean;
  onCheck: () => Promise<void>;
  isPreview: boolean;
  listings: JobListing[];
  userStates: JobUserState[];
  setUserStates: Updater<JobUserState[]>;
  appliedListingIds: Set<string>;
  appliedUrls: Set<string>;
  lastRun: JobScrapeRun | null;
  userId: string;
  savedPositions: SavedJobPosition[];
  setSavedPositions: Updater<SavedJobPosition[]>;
}) {
  const t = useDict();
  const locale = useDateLocale();
  const toast = useToast();
  const qc = useQueryClient();
  const supabase = createClient();
  const confirm = useConfirmation();
  const savedListingIds = useMemo(
    () => new Set(savedPositions.map((position) => position.listing_id).filter(Boolean)),
    [savedPositions],
  );
  const savedUrls = useMemo(
    () => new Set(savedPositions.map((position) => careerPositionKey(position.url))),
    [savedPositions],
  );

  const { lang } = useLang();
  const cs = lang === "cs";
  const [detailId, setDetailId] = useState<string | null>(null);
  const [mobileDetail, setMobileDetail] = useState(false);
  const [workplace, setWorkplace] = useState("all");
  const [seniority, setSeniority] = useState("all");
  // Availability of listings is verified once per "Check for new offers"
  // press (the check invalidates this key); it never refetches on mount,
  // focus or an interval.
  const availability = useQuery({
    queryKey: [...qk.jobAvailability, userId],
    queryFn: async () => {
      if (isPreview)
        return {
          states: Object.fromEntries(
            listings.map((l) => [l.id, "open" as const]),
          ),
          checkedAt: new Date().toISOString(),
          candidates: listings.length,
          remaining: 0,
        };
      const response = await fetch("/api/jobs/available", {
        method: "POST",
        cache: "no-store",
      });
      if (!response.ok) throw new Error(String(response.status));
      return response.json() as Promise<{
        states: Record<string, Availability>;
        checkedAt: string;
        candidates: number;
        remaining: number;
      }>;
    },
    retry: false,
    staleTime: Infinity,
    gcTime: Infinity,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
  });
  const moreChecks = useMutation({
    mutationFn: async () => {
      const response = await fetch("/api/jobs/available", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          checkedIds: Object.keys(availability.data?.states ?? {}),
        }),
      });
      if (!response.ok) throw new Error("Availability check failed");
      return response.json() as Promise<NonNullable<typeof availability.data>>;
    },
    onSuccess: (result) =>
      qc.setQueryData([...qk.jobAvailability, userId], {
        ...result,
        states: { ...availability.data?.states, ...result.states },
      }),
    onError: () =>
      toast.err(
        cs
          ? "Další nabídky se nepodařilo ověřit."
          : "Could not check the next listings.",
      ),
  });
  const [query, setQuery] = useState("");
  const [role, setRole] = useState<"all" | JobRole>("all");
  const [source, setSource] = useState<string>("all");
  const [sortMode, setSortMode] = useState<
    "fit" | "fit-asc" | "newest" | "remote" | "location"
  >("fit");
  const [priorityOnly, setPriorityOnly] = useState(false);
  const [strongFitOnly, setStrongFitOnly] = useState(false);
  const [shortlistedOnly, setShortlistedOnly] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());

  const stateByListing = useMemo(() => {
    const m = new Map<string, JobUserState>();
    for (const s of userStates) m.set(s.listing_id, s);
    return m;
  }, [userStates]);

  // Compare every listing to the tech stack once. Keyed by id so the row and
  // the insight card share one computation.
  const matchById = useMemo(() => {
    const m = new Map<string, JobMatch>();
    for (const l of listings) m.set(l.id, matchListing(l));
    return m;
  }, [listings]);

  const sources = useMemo(
    () => [...new Set(listings.map((l) => l.source))].sort(),
    [listings],
  );

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const seen = new Set<string>();
    const rows = listings.filter((l) => {
      if (
        availability.isFetching ||
        availability.isError ||
        availability.data?.states[l.id] !== "open"
      )
        return false;
      if (workplace === "prague" && !isPrague(l.location)) return false;
      if (workplace === "remote" && !l.remote) return false;
      if (seniority !== "all" && careerSeniority(l) !== seniority) return false;
      const st = stateByListing.get(l.id)?.state;
      if (st === "deleted") return false;
      if (shortlistedOnly && st !== "shortlisted") return false;
      if (priorityOnly && l.role === "software") return false;
      if (role !== "all" && l.role !== role) return false;
      if (source !== "all" && l.source !== source) return false;
      if (strongFitOnly) {
        const s = matchById.get(l.id)?.score;
        if (s == null || s < STRONG_FIT_MIN) return false;
      }
      const duplicateKey = `${l.company?.trim().toLowerCase()}|${l.title.trim().toLowerCase()}|${l.location?.trim().toLowerCase()}`;
      if (seen.has(duplicateKey)) return false;
      seen.add(duplicateKey);
      if (!q) return true;
      return `${l.title}\n${l.company ?? ""}\n${l.location ?? ""}\n${l.tags.join(" ")}`
        .toLowerCase()
        .includes(q);
    });
    const isShortlisted = (l: JobListing) =>
      stateByListing.get(l.id)?.state === "shortlisted";
    if (sortMode === "newest") {
      // Shortlisted first, then newest finds.
      return rows.sort((a, b) => {
        const sa = isShortlisted(a) ? 0 : 1;
        const sb = isShortlisted(b) ? 0 : 1;
        if (sa !== sb) return sa - sb;
        return (b.posted_at ?? b.first_seen_at).localeCompare(
          a.posted_at ?? a.first_seen_at,
        );
      });
    }
    const empty: JobMatch = {
      score: null,
      level: "unknown",
      matched: [],
      missing: [],
      matchedWeight: 0,
    };
    const byFit = (a: JobListing, b: JobListing) =>
      compareByFit(
        {
          listing: a,
          match: matchById.get(a.id) ?? empty,
          shortlisted: isShortlisted(a),
        },
        {
          listing: b,
          match: matchById.get(b.id) ?? empty,
          shortlisted: isShortlisted(b),
        },
      );
    if (sortMode === "fit-asc") {
      return rows.sort((a, b) => {
        const aScore = matchById.get(a.id)?.score ?? Number.POSITIVE_INFINITY;
        const bScore = matchById.get(b.id)?.score ?? Number.POSITIVE_INFINITY;
        return aScore - bScore || a.title.localeCompare(b.title);
      });
    }
    if (sortMode === "remote") {
      return rows.sort(
        (a, b) => Number(b.remote) - Number(a.remote) || byFit(a, b),
      );
    }
    if (sortMode === "location") {
      return rows.sort(
        (a, b) =>
          (a.location ?? "").localeCompare(b.location ?? "") || byFit(a, b),
      );
    }
    return rows.sort(byFit);
  }, [
    listings,
    stateByListing,
    matchById,
    query,
    role,
    source,
    sortMode,
    priorityOnly,
    strongFitOnly,
    shortlistedOnly,
    availability.data,
    availability.isFetching,
    availability.isError,
    workplace,
    seniority,
  ]);

  // Set / replace / clear the per-listing triage state. Non-optimistic —
  // the returned row lands in the cache, then an invalidate reconciles.
  const stateMutation = useMutation({
    mutationFn: async (vars: {
      listing: JobListing;
      next: JobUserStateValue | null;
      existing: JobUserState | undefined;
    }) => {
      if (vars.next === null) {
        if (!vars.existing) return null;
        const { error } = await supabase
          .from("job_user_state")
          .delete()
          .eq("id", vars.existing.id);
        if (error) throw error;
        return null;
      }
      const { data, error } = await supabase
        .from("job_user_state")
        .upsert(
          {
            user_id: userId,
            listing_id: vars.listing.id,
            state: vars.next,
          },
          { onConflict: "user_id,listing_id" },
        )
        .select()
        .single();
      if (error || !data) throw error ?? new Error("no-data");
      return data as JobUserState;
    },
    onSuccess: (row, vars) => {
      setUserStates((prev) => {
        const rest = prev.filter((s) => s.listing_id !== vars.listing.id);
        return row ? [...rest, row] : rest;
      });
      void qc.invalidateQueries({ queryKey: qk.jobUserStates });
    },
    onError: () => toast.err(t.jobs.couldNotSave),
  });

  function toggleState(listing: JobListing, kind: JobUserStateValue) {
    const existing = stateByListing.get(listing.id);
    const next = existing?.state === kind ? null : kind;
    stateMutation.mutate({ listing, next, existing });
  }

  const saveMutation = useMutation({
    mutationFn: async (listing: JobListing) => {
      const existing = savedPositions.find(position => careerPositionKey(position.url) === careerPositionKey(listing.url));
      if (existing) return existing;
      const { data, error } = await supabase
        .from("saved_job_positions")
        .upsert(
          {
            user_id: userId,
            listing_id: listing.id,
            title: listing.title,
            company: listing.company,
            url: listing.url,
            source: listing.source,
            location: listing.location,
            description: listing.description,
            // The board's technology match becomes the offer's chance in Dev jobs.
            match_score: boardScore(matchById.get(listing.id)?.score),
            updated_at: new Date().toISOString(),
          },
          { onConflict: "user_id,url" },
        )
        .select()
        .single();
      if (error || !data) throw error ?? new Error("no-data");
      return data as SavedJobPosition;
    },
    onSuccess: (position) => {
      setSavedPositions((current) => [
        position,
        ...current.filter((row) => row.id !== position.id),
      ]);
      toast.ok(t.jobs.positionSaved);
      void qc.invalidateQueries({ queryKey: qk.savedJobPositions });
    },
    onError: () => toast.err(t.jobs.couldNotSave),
  });

  const deleteMutation = useMutation({
    mutationFn: async (rows: JobListing[]) => {
      const { data, error } = await supabase
        .from("job_user_state")
        .upsert(
          rows.map((listing) => ({
            user_id: userId,
            listing_id: listing.id,
            state: "deleted" as const,
          })),
          { onConflict: "user_id,listing_id" },
        )
        .select();
      if (error) throw error;
      return (data ?? []) as JobUserState[];
    },
    onSuccess: (rows) => {
      const deletedIds = new Set(rows.map((row) => row.listing_id));
      setUserStates((current) => [
        ...current.filter((row) => !deletedIds.has(row.listing_id)),
        ...rows,
      ]);
      setSelected(new Set());
      toast.ok(t.jobs.listingDeleted);
      void qc.invalidateQueries({ queryKey: qk.jobUserStates });
    },
    onError: () => toast.err(t.jobs.couldNotSave),
  });

  async function deleteListings(rows: JobListing[]) {
    if (rows.length === 0) return;
    const approved = await confirm({
      title: t.jobs.deleteListingsTitle,
      description: t.jobs.deleteListingsDescription(rows.length),
      confirmLabel: t.jobs.deleteSelected(rows.length),
      cancelLabel: t.common.cancel,
      destructive: true,
    });
    if (approved) deleteMutation.mutate(rows);
  }

  const lastRunAt = lastRun?.finished_at ?? lastRun?.started_at ?? null;
  const failedSources = Object.entries(lastRun?.sources ?? {}).filter(
    ([, o]) => o.error,
  );

  return (
    <div className="min-w-0">
      <div className="mb-4 border-l-2 border-primary pl-4 text-sm leading-relaxed">
        <p className="font-medium">React · TypeScript · Next.js · Node.js</p>
        <p className="text-foreground-muted">
          {cs
            ? "Frontend a fullstack. Praha nebo práce na dálku z Česka. Junior, medior i senior."
            : "Frontend and fullstack. Prague or remote from Czechia. Junior, medior and senior."}
        </p>
      </div>
      <div className="mb-4 flex flex-wrap gap-3">
        <SimpleSelect
          value={workplace}
          onValueChange={setWorkplace}
          className="w-full sm:w-48"
          aria-label={cs ? "Místo práce" : "Work location"}
          options={[
            { value: "all", label: cs ? "Praha i remote" : "Prague + remote" },
            { value: "prague", label: cs ? "Praha" : "Prague" },
            { value: "remote", label: "Remote" },
          ]}
        />
        <SimpleSelect
          value={seniority}
          onValueChange={setSeniority}
          className="w-full sm:w-48"
          aria-label={cs ? "Seniorita" : "Seniority"}
          options={[
            { value: "all", label: cs ? "Všechny úrovně" : "All levels" },
            { value: "junior", label: "Junior" },
            { value: "medior", label: "Medior" },
            { value: "senior", label: "Senior" },
            { value: "unspecified", label: cs ? "Neuvedeno" : "Not specified" },
          ]}
        />
      </div>
      {/* toolbar */}
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <div className="relative w-full max-w-xs">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-foreground-subtle" />
            <Input
              aria-label={t.jobs.searchPlaceholder}
              placeholder={t.jobs.searchPlaceholder}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="h-9 pl-8 text-sm"
            />
          </div>
          <SimpleSelect
            value={role}
            onValueChange={(v) => setRole(v as "all" | JobRole)}
            className="h-9 w-auto min-w-32 text-xs"
            aria-label={t.jobs.roleAll}
            options={[
              { value: "all", label: t.jobs.roleAll },
              { value: "frontend", label: t.jobs.roleFrontend },
              { value: "fullstack", label: t.jobs.roleFullstack },
              { value: "software", label: t.jobs.roleSoftware },
            ]}
          />
          <SimpleSelect
            value={source}
            onValueChange={setSource}
            className="h-9 w-auto min-w-32 text-xs"
            aria-label={t.jobs.sourceAll}
            options={[
              { value: "all", label: t.jobs.sourceAll },
              ...sources.map((s) => ({ value: s, label: jobSourceLabel(s) })),
            ]}
          />
          <SimpleSelect
            value={sortMode}
            onValueChange={(v) => setSortMode(v as typeof sortMode)}
            className="h-9 w-auto min-w-32 text-xs"
            aria-label={t.jobs.sortLabel}
            options={[
              { value: "fit", label: t.jobs.sortBestFit },
              { value: "fit-asc", label: t.jobs.sortLowestFit },
              { value: "newest", label: t.jobs.sortNewest },
              { value: "remote", label: t.jobs.sortRemote },
              { value: "location", label: t.jobs.sortLocation },
            ]}
          />
          <FilterToggle
            active={priorityOnly}
            onClick={() => setPriorityOnly((v) => !v)}
            icon={Target}
            label={t.jobs.priorityOnly}
          />
          <FilterToggle
            active={strongFitOnly}
            onClick={() => setStrongFitOnly((v) => !v)}
            icon={Check}
            label={t.jobs.strongFitOnly}
          />
          <FilterToggle
            active={shortlistedOnly}
            onClick={() => setShortlistedOnly((v) => !v)}
            icon={Star}
            label={t.jobs.shortlistedOnly}
          />
          {selected.size > 0 && (
            <>
              <span className="text-xs font-medium text-foreground-muted">
                {t.jobs.selectedListings(selected.size)}
              </span>
              <Button
                size="sm"
                variant="destructive"
                onClick={() =>
                  void deleteListings(
                    listings.filter((listing) => selected.has(listing.id)),
                  )
                }
                disabled={deleteMutation.isPending}
              >
                <Trash2 className="h-3.5 w-3.5" />
                {t.jobs.deleteSelected(selected.size)}
              </Button>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs text-foreground-muted">
          {failedSources.length > 0 && (
            <Tooltip
              content={`${t.jobs.sourceErrors}: ${failedSources
                .map(([s]) => jobSourceLabel(s))
                .join(", ")}`}
            >
              <span className="inline-flex items-center text-warning">
                <AlertTriangle className="h-3.5 w-3.5" />
              </span>
            </Tooltip>
          )}
          <span className="whitespace-nowrap">
            {t.jobs.lastChecked}:{" "}
            {lastRunAt
              ? formatDistanceToNow(new Date(lastRunAt), {
                  addSuffix: true,
                  locale,
                })
              : t.jobs.never}
          </span>
          <Button
            size="sm"
            variant="outline"
            onClick={() => void onCheck()}
            disabled={checking}
          >
            <RefreshCw
              className={cn("h-3.5 w-3.5", checking && "animate-spin")}
            />
            {checking ? t.jobs.checking : t.jobs.checkOffers}
          </Button>
        </div>
      </div>

      <JobSources lastRun={lastRun} />

      <div className="my-4 text-sm" role="status">
        {isPreview ? (
          cs ? (
            "Ukázková data. Dostupnost se zde neověřuje."
          ) : (
            "Demo data. Availability is not checked here."
          )
        ) : checking ? (
          cs ? (
            "Načítám aktuální nabídky ze zdrojů…"
          ) : (
            "Fetching current listings from sources…"
          )
        ) : availability.isFetching ? (
          cs ? (
            "Ověřuji dostupnost nabídek…"
          ) : (
            "Checking listing availability…"
          )
        ) : availability.isError ? (
          <span className="text-warning">
            {cs
              ? "Dostupnost se nepodařilo ověřit. Starší nabídky jsou skryté."
              : "Availability could not be checked. Older listings are hidden."}{" "}
            <Button
              variant="outline"
              onClick={() => void availability.refetch()}
            >
              {cs ? "Zkusit znovu" : "Try again"}
            </Button>
          </span>
        ) : cs ? (
          "Zobrazují se jen nabídky s ověřenou stránkou. Uzavřené, nedostupné a dosud neověřené nabídky jsou skryté."
        ) : (
          "Only listings with a verified page are shown. Closed, unavailable and unchecked listings are hidden."
        )}
      </div>
      {!!availability.data?.remaining && !availability.isFetching && (
        <Button
          variant="outline"
          className="mb-4"
          disabled={moreChecks.isPending}
          onClick={() => moreChecks.mutate()}
        >
          {moreChecks.isPending
            ? cs
              ? "Ověřuji…"
              : "Checking…"
            : cs
              ? `Ověřit další nabídky (${availability.data.remaining})`
              : `Check more listings (${availability.data.remaining})`}
        </Button>
      )}
      {listings.length === 0 ? (
        <Card className="p-0">
          <EmptyState
            icon={BriefcaseBusiness}
            title={t.jobs.noListingsYet}
            description={t.jobs.noListingsDescription}
            action={
              <Button size="sm" onClick={() => void onCheck()} disabled={checking}>
                <RefreshCw
                  className={cn("h-3.5 w-3.5", checking && "animate-spin")}
                />
                {checking ? t.jobs.checking : t.jobs.checkOffers}
              </Button>
            }
            className="py-16"
          />
        </Card>
      ) : visible.length === 0 ? (
        <EmptyState
          icon={Search}
          title={t.jobs.noMatches}
          description={t.jobs.noMatchesDescription}
          className="py-16"
        />
      ) : (
        <>
          <p className="mb-2 text-[11px] text-foreground-subtle tabular">
            {visible.length} {t.jobs.listingsShown}
          </p>
          <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(280px,2fr)_minmax(360px,3fr)]">
            <div className="min-w-0 divide-y divide-border rounded-md border border-border bg-surface">
              {visible.map((l) => (
                <ListingRow
                  key={l.id}
                  listing={l}
                  match={matchById.get(l.id)}
                  state={stateByListing.get(l.id)?.state}
                  applied={
                    appliedListingIds.has(l.id) || appliedUrls.has(careerPositionKey(l.url))
                  }
                  saved={savedListingIds.has(l.id) || savedUrls.has(careerPositionKey(l.url))}
                  selected={selected.has(l.id)}
                  onSelect={() =>
                    setSelected((old) => {
                      const next = new Set(old);
                      if (next.has(l.id)) next.delete(l.id);
                      else next.add(l.id);
                      return next;
                    })
                  }
                  onShortlist={() => toggleState(l, "shortlisted")}
                  onDelete={() => void deleteListings([l])}
                  onApply={() => saveMutation.mutate(l)}
                  onDetail={() => {
                    setDetailId(l.id);
                    if (window.matchMedia("(max-width: 1279px)").matches)
                      setMobileDetail(true);
                  }}
                  active={(detailId ?? visible[0]?.id) === l.id}
                />
              ))}
            </div>
            <div className="hidden min-w-0 xl:block">
              {(() => {
                const detail =
                  visible.find((l) => l.id === detailId) ?? visible[0];
                return detail ? (
                  <CareerJobDetails
                    listing={detail}
                    saved={savedListingIds.has(detail.id) || savedUrls.has(careerPositionKey(detail.url))}
                    onApply={() => saveMutation.mutate(detail)}
                  />
                ) : null;
              })()}
            </div>
            <Dialog open={mobileDetail} onOpenChange={setMobileDetail}>
              <DialogContent className="w-[calc(100%-2rem)] max-w-3xl">
                <DialogTitle>
                  {cs ? "Podrobnosti pozice" : "Position details"}
                </DialogTitle>
                {(() => {
                  const detail = visible.find((l) => l.id === detailId);
                  return detail ? (
                    <CareerJobDetails
                      listing={detail}
                      saved={savedListingIds.has(detail.id) || savedUrls.has(careerPositionKey(detail.url))}
                      onApply={() => {
                        setMobileDetail(false);
                        saveMutation.mutate(detail);
                      }}
                    />
                  ) : null;
                })()}
              </DialogContent>
            </Dialog>
          </div>
        </>
      )}
    </div>
  );
}

function FilterToggle({
  active,
  onClick,
  icon: Icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: typeof Star;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "inline-flex h-9 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors focus-ring",
        active
          ? "border-border-strong bg-accent text-foreground"
          : "border-border bg-surface text-foreground-muted hover:text-foreground",
      )}
    >
      <Icon className="h-3.5 w-3.5" />
      {label}
    </button>
  );
}

/* --------------------------- Fit score + skills -------------------------- */

/** The fit-score pill next to a listing's role badge. */
function FitBadge({ match }: { match: JobMatch }) {
  const t = useDict();
  const label =
    match.score === null
      ? t.jobs.fitUnknown
      : `${match.score}% ${t.jobs.fitSuffix}`;
  const tip =
    match.score === null
      ? t.jobs.fitUnknownHint
      : t.jobs.fitHint(match.matched.length, match.missing.length);
  return (
    <Tooltip content={tip}>
      <span
        className={cn(
          "inline-flex items-center gap-1 rounded-full border px-2 py-[3px] text-[10px] font-semibold tabular",
          FIT_TONE[match.level],
        )}
      >
        <Target className="h-2.5 w-2.5" />
        {label}
      </span>
    </Tooltip>
  );
}

/** A single skill chip — green when it's in the stack, muted when it's a gap. */
function SkillChip({ label, kind }: { label: string; kind: "have" | "gap" }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded border px-[7px] py-[3px] text-[10px] font-medium",
        kind === "have"
          ? "border-success/30 bg-success/10 text-foreground"
          : "border-border bg-surface-muted text-foreground-muted line-through decoration-foreground-subtle/40",
      )}
    >
      {label}
    </span>
  );
}

function ListingRow({
  listing,
  match,
  state,
  applied,
  saved,
  selected,
  onSelect,
  onShortlist,
  onDelete,
  onApply,
  onDetail,
  active,
}: {
  listing: JobListing;
  match: JobMatch | undefined;
  state: JobUserStateValue | undefined;
  applied: boolean;
  saved: boolean;
  selected: boolean;
  onSelect: () => void;
  onShortlist: () => void;
  onDelete: () => void;
  onApply: () => void;
  onDetail: () => void;
  active: boolean;
}) {
  const t = useDict();
  return (
    <article className={cn("min-w-0 p-4", active && "bg-accent/50")}>
      <div className="flex items-start gap-3">
        <Checkbox
          checked={selected}
          onCheckedChange={onSelect}
          aria-label={listing.title}
        />
        <div className="min-w-0 flex-1">
          <button
            type="button"
            onClick={onDetail}
            aria-pressed={active}
            className="focus-ring min-h-11 break-words text-left text-base font-semibold hover:underline"
          >
            {listing.title}
          </button>
          <p className="text-sm text-foreground-muted">
            {listing.company} · {listing.location}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {match && <FitBadge match={match} />}
            <span className="text-sm">
              {listing.seniority ||
                (careerSeniority(listing) === "unspecified"
                  ? "—"
                  : careerSeniority(listing))}
              {listing.salary ? ` · ${listing.salary}` : ""}
            </span>
          </div>
          <p className="mt-2 text-sm text-foreground-muted">
            {jobSourceLabel(listing.source)}
            {saved ? ` · ${t.jobs.savedBadge}` : ""}
            {applied ? ` · ${t.jobs.appliedBadge}` : ""}
          </p>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant="outline"
          onClick={onShortlist}
          aria-pressed={state === "shortlisted"}
          aria-label={
            state === "shortlisted" ? t.jobs.unshortlist : t.jobs.shortlist
          }
        >
          <Star
            className="h-4 w-4"
            fill={state === "shortlisted" ? "currentColor" : "none"}
          />
          {t.jobs.shortlist}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={onDelete}
          aria-label={t.jobs.deleteListing}
        >
          <Trash2 className="h-4 w-4" />
        </Button>
        <Button size="sm" className="ml-auto" onClick={onApply} disabled={saved || applied}>
          <Bookmark className="h-4 w-4" />
          {saved ? t.jobs.savedBadge : t.jobs.savePosition}
        </Button>
      </div>
    </article>
  );
}

/** Compact fit breakdown in the job board details, with the skills that match and the gaps. */
function ApplyFitSummary({ listing }: { listing: JobListing }) {
  const t = useDict();
  const match = useMemo(() => matchListing(listing), [listing]);
  if (match.matched.length === 0 && match.missing.length === 0) return null;
  return (
    <div className="mt-3 rounded-lg border border-border bg-surface-muted/40 p-3">
      <div className="flex items-center gap-2">
        <FitBadge match={match} />
        <span className="text-[11px] text-foreground-muted">
          {t.jobs.fitHint(match.matched.length, match.missing.length)}
        </span>
      </div>
      {match.matched.length > 0 && (
        <div className="mt-2">
          <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-foreground-subtle">
            {t.jobs.fitYouHave}
          </p>
          <div className="flex flex-wrap gap-1">
            {match.matched.map((s) => (
              <SkillChip key={s.name} label={s.name} kind="have" />
            ))}
          </div>
        </div>
      )}
      {match.missing.length > 0 && (
        <div className="mt-2">
          <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-foreground-subtle">
            {t.jobs.fitGaps}
          </p>
          <div className="flex flex-wrap gap-1">
            {match.missing.map((name) => (
              <SkillChip key={name} label={name} kind="gap" />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Cover letter textarea + template loader + "save as template", in the letter
 * workspace under Dev jobs, More, Letters and documents.
 */
function CoverLetterField({
  value,
  onChange,
  templates,
  setTemplates,
  vars,
  userId,
  id = "job-cover-letter",
  description,
}: {
  value: string;
  onChange: (v: string) => void;
  templates: CoverLetterTemplate[];
  setTemplates: Updater<CoverLetterTemplate[]>;
  vars: {
    position?: string | null;
    company?: string | null;
    source?: string | null;
  };
  userId: string;
  id?: string;
  description?: string;
}) {
  const t = useDict();
  const { lang } = useLang();
  const [letterLanguage, setLetterLanguage] = useState<LetterLanguage>(lang);
  const [draftName, setDraftName] = useState("");
  const locale = useDateLocale();
  const toast = useToast();
  const qc = useQueryClient();
  const supabase = createClient();

  function loadTemplate(key: string) {
    if (!key) return;
    let body: string | null = null;
    if (key.startsWith("builtin:")) {
      const tpl = BUILTIN_TEMPLATES.find((b) => `builtin:${b.id}` === key);
      body = tpl ? tpl.body[letterLanguage] : null;
    } else {
      const tpl = templates.find((x) => `tpl:${x.id}` === key);
      body = tpl?.body ?? null;
    }
    if (body == null) return;
    if (value.trim() && !window.confirm(t.jobs.overwriteLetterConfirm)) return;
    onChange(
      fillTemplate(body, {
        ...vars,
        date: format(new Date(), "PPP", { locale }),
      }),
    );
  }

  const saveTemplateMutation = useMutation({
    mutationFn: async (vars2: { name: string; body: string }) => {
      const { data, error } = await supabase
        .from("cover_letter_templates")
        .insert({ user_id: userId, name: vars2.name, body: vars2.body })
        .select()
        .single();
      if (error || !data) throw error ?? new Error("no-data");
      return data as CoverLetterTemplate;
    },
    onSuccess: (tpl) => {
      setTemplates((prev) => [...prev, tpl]);
      toast.ok(t.jobs.templateSaved);
      void qc.invalidateQueries({ queryKey: qk.coverLetterTemplates });
    },
    onError: () => toast.err(t.jobs.couldNotSave),
  });

  function saveAsTemplate() {
    if (!value.trim()) return;
    const name =
      draftName.trim() ||
      `[${letterLanguage.toUpperCase()}] ${vars.company || (lang === "cs" ? "Firma" : "Company")} · ${vars.position || (lang === "cs" ? "Dopis" : "Letter")} · ${new Date().toISOString().slice(0, 10)}`;
    saveTemplateMutation.mutate({ name, body: value });
  }

  return (
    <div className="space-y-4">
      <CareerLetterHelper
        key={description ?? id}
        position={vars.position ?? ""}
        company={vars.company ?? ""}
        description={description}
        value={value}
        onChange={onChange}
        language={letterLanguage}
        onLanguageChange={setLetterLanguage}
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Label htmlFor={id}>{t.jobs.coverLetter}</Label>
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <Select
            value=""
            onValueChange={(v) => {
              if (v) loadTemplate(v);
            }}
          >
            <SelectTrigger
              className="h-7 w-auto min-w-36 text-[11px]"
              aria-label={t.jobs.loadTemplate}
            >
              <SelectValue placeholder={t.jobs.loadTemplate} />
            </SelectTrigger>
            <SelectContent>
              {templates.length > 0 && (
                <SelectGroup>
                  <SelectLabel>{t.jobs.savedTemplatesGroup}</SelectLabel>
                  {templates.map((tpl) => (
                    <SelectItem key={tpl.id} value={`tpl:${tpl.id}`}>
                      {tpl.name}
                    </SelectItem>
                  ))}
                </SelectGroup>
              )}
              <SelectGroup>
                <SelectLabel>{t.jobs.builtinTemplatesGroup}</SelectLabel>
                {BUILTIN_TEMPLATES.map((b) => (
                  <SelectItem key={b.id} value={`builtin:${b.id}`}>
                    {b.name[lang]}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
          <Input
            value={draftName}
            onChange={(e) => setDraftName(e.target.value)}
            maxLength={150}
            className="w-full sm:w-52"
            aria-label={
              lang === "cs" ? "Název uloženého dopisu" : "Saved letter name"
            }
            placeholder={
              lang === "cs"
                ? "Název dopisu (volitelné)"
                : "Letter name (optional)"
            }
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-h-11 text-sm"
            onClick={saveAsTemplate}
            disabled={!value.trim() || saveTemplateMutation.isPending}
          >
            <Plus className="h-3 w-3" />
            {t.jobs.saveAsTemplate}
          </Button>
        </div>
      </div>
      <Textarea
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={t.jobs.coverLetterPlaceholder}
        rows={9}
        className="text-base leading-relaxed"
      />
      <div className="flex flex-wrap gap-3">
        <Button
          type="button"
          variant="outline"
          disabled={!value.trim()}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(value);
              toast.ok(lang === "cs" ? "Dopis zkopírován" : "Letter copied");
            } catch {
              toast.err(
                lang === "cs"
                  ? "Kopírování selhalo. Vyberte text ručně."
                  : "Copy failed. Select the text manually.",
              );
            }
          }}
        >
          {lang === "cs" ? "Kopírovat dopis" : "Copy letter"}
        </Button>
        <span className="self-center text-sm text-foreground-muted">
          {value.trim().split(/\s+/).filter(Boolean).length}{" "}
          {lang === "cs" ? "slov" : "words"}
        </span>
      </div>
    </div>
  );
}

function LetterWorkspace({
  templates,
  setTemplates,
  applications,
  userId,
}: {
  templates: CoverLetterTemplate[];
  setTemplates: Updater<CoverLetterTemplate[]>;
  applications: JobApplication[];
  userId: string;
}) {
  const { lang } = useLang();
  const cs = lang === "cs";
  const [position, setPosition] = useState("");
  const [company, setCompany] = useState("");
  const [letter, setLetter] = useState("");
  return (
    <div className="grid min-w-0 gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(240px,1fr)]">
      <section className="min-w-0 space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="space-y-2 text-sm">
            <span>{cs ? "Pozice" : "Position"}</span>
            <Input
              value={position}
              onChange={(e) => setPosition(e.target.value)}
            />
          </label>
          <label className="space-y-2 text-sm">
            <span>{cs ? "Firma" : "Company"}</span>
            <Input
              value={company}
              onChange={(e) => setCompany(e.target.value)}
            />
          </label>
        </div>
        <CoverLetterField
          value={letter}
          onChange={setLetter}
          templates={templates}
          setTemplates={setTemplates}
          vars={{ position, company }}
          userId={userId}
        />
        <p className="text-sm text-foreground-muted">
          {cs
            ? "Rozpracovaný dopis uložte jako pojmenovanou šablonu. Odeslaný dopis připojte k žádosti v sekci Přihlášky."
            : "Save an unfinished letter as a named template. Record a sent letter with its application in Applications."}
        </p>
      </section>
      <aside className="min-w-0 space-y-4">
        <h2 className="text-base font-semibold">
          {cs ? "Předchozí dopisy" : "Previous letters"}
        </h2>
        {applications
          .filter((a) => a.cover_letter.trim())
          .map((a) => (
            <details key={a.id} className="border-b border-border pb-3">
              <summary className="cursor-pointer break-words text-sm font-medium">
                {a.company} · {a.title}
                <span className="block text-foreground-muted">
                  {a.applied_on}
                </span>
              </summary>
              <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-relaxed">
                {a.cover_letter}
              </p>
              <Button
                variant="outline"
                className="mt-3"
                onClick={() => {
                  if (
                    !letter.trim() ||
                    window.confirm(
                      cs
                        ? "Nahradit aktuální návrh?"
                        : "Replace the current draft?",
                    )
                  )
                    setLetter(a.cover_letter);
                }}
              >
                {cs ? "Použít jako základ" : "Use as starting point"}
              </Button>
            </details>
          ))}
        {!applications.some((a) => a.cover_letter.trim()) && (
          <p className="text-sm text-foreground-muted">
            {cs
              ? "Uložené dopisy k žádostem se objeví zde."
              : "Letters saved with applications will appear here."}
          </p>
        )}
      </aside>
    </div>
  );
}

function CareerJobDetails({
  listing: detail,
  onApply,
  saved,
}: {
  listing: JobListing;
  onApply: () => void;
  saved: boolean;
}) {
  const { lang } = useLang();
  const cs = lang === "cs";
  const t = useDict();
  return (
    <section
      className="min-w-0 rounded-md border border-border bg-surface p-5"
      aria-label={cs ? "Podrobnosti pozice" : "Position details"}
    >
      <p className="mb-2 text-sm text-foreground-muted">
        {detail.company} · {detail.location}
      </p>
      <h2 className="break-words text-xl font-semibold">{detail.title}</h2>
      <p className="mt-2 text-sm text-foreground-muted">
        {detail.salary || (cs ? "Mzda neuvedena" : "Salary not specified")}
      </p>
      <div className="my-4 flex flex-wrap gap-2">
        <Button onClick={onApply} disabled={saved}>
          <Bookmark className="h-4 w-4" />
          {saved ? t.jobs.savedBadge : t.jobs.savePosition}
        </Button>
        <Button asChild variant="outline">
          <a href={detail.url} target="_blank" rel="noopener noreferrer">
            {t.jobs.openOriginal}
            <ExternalLink className="h-4 w-4" />
          </a>
        </Button>
      </div>
      <ApplyFitSummary listing={detail} />
      <p className="my-3 text-sm text-foreground-muted">
        {cs
          ? "Shoda technologií není pravděpodobnost přijetí. Ověřte požadovanou praxi a podmínky práce na dálku."
          : "Technology overlap is not a hiring probability. Check experience requirements and remote eligibility."}
      </p>
      <h3 className="mb-2 font-medium">
        {cs ? "Popis pozice" : "Job description"}
      </h3>
      <p className="whitespace-pre-wrap break-words text-base leading-relaxed">
        {detail.description ||
          (cs
            ? "Zdroj neposkytl popis. Otevřete inzerát a vložte text do průvodce dopisem."
            : "This source did not provide a description. Open the posting and paste it into the letter helper.")}
      </p>
      <p className="mt-4 text-sm text-foreground-muted">
        {jobSourceLabel(detail.source)} ·{" "}
        {cs
          ? "Dostupnost ověřena při načtení"
          : "Availability checked on this visit"}
      </p>
    </section>
  );
}
