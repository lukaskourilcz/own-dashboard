"use client";

import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  ArrowUpRight,
  Check,
  Copy,
  FileText,
  MapPin,
  Search,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SimpleSelect } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/ui/toast";
import { useConfirmation } from "@/components/ui/confirmation-dialog";
import { useLang } from "@/lib/i18n";
import { createClient } from "@/lib/supabase/client";
import { qk } from "@/lib/queries/keys";
import {
  RESEARCH_JOBS,
  RESEARCHED_ON,
  RESEARCH_PREVIEW_COUNT,
  STRONG_MATCH,
  appliedResearchKeys,
  compareResearchJobs,
  isAiRole,
  isAppliedResearchJob,
  isContractRole,
  isPriorityRole,
  isRemoteRole,
  researchForUrl,
  researchScore,
  researchIsStale,
  type ResearchJob,
} from "@/lib/jobs/research";
import type { JobApplication, SavedJobPosition, Updater } from "@/lib/types";
import { cn } from "@/lib/utils";

type Props = {
  activated: boolean;
  onActivate: () => Promise<void>;
  isPreview: boolean;
  userId: string;
  savedPositions: SavedJobPosition[];
  setSavedPositions: Updater<SavedJobPosition[]>;
  applications: JobApplication[];
  onPrepare: (position: SavedJobPosition) => void;
};

export function CareerResearchWorkspace(props: Props) {
  const { lang } = useLang();
  const cs = lang === "cs";
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("priority");
  const [source, setSource] = useState("all");
  const [selected, setSelected] = useState<ResearchJob | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [dirty, setDirty] = useState(false);
  const confirm = useConfirmation();
  const trigger = useRef<HTMLButtonElement>(null);
  const [today] = useState(() => new Date());
  // The first page shows only the strongest roles; the owner opens the rest
  // for the current filter, search and source. Changing any of them collapses
  // the list again.
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const isPriority = (job: ResearchJob) => isPriorityRole(job, today);
  const needle = query.trim().toLocaleLowerCase();
  // Roles already applied for live only in Sent applications.
  const appliedKeys = appliedResearchKeys(props.applications);
  const unapplied = RESEARCH_JOBS.filter((job) => !isAppliedResearchJob(job, appliedKeys));
  const rows = unapplied.filter((job) => {
    if (
      needle &&
      !`${job.company} ${job.title} ${job.location} ${job.stack.join(" ")}`
        .toLocaleLowerCase()
        .includes(needle)
    )
      return false;
    if (source !== "all" && job.source !== source) return false;
    if (filter === "priority") return isPriority(job);
    if (filter === "remote") return isRemoteRole(job);
    if (filter === "prague") return /praha|prague/i.test(job.location);
    if (filter === "stretch") return !!job.stretch;
    if (filter === "ai") return isAiRole(job);
    if (filter === "contract") return isContractRole(job);
    if (filter === "barrier") return !!job.blocker;
    return true;
  }).sort((a, b) => compareResearchJobs(a, b, lang));
  const listKey = `${filter}|${source}|${needle}`;
  const expanded = expandedKey === listKey;
  const visibleRows = expanded ? rows : rows.slice(0, RESEARCH_PREVIEW_COUNT);
  const hiddenCount = rows.length - visibleRows.length;
  const sources = [...new Set(RESEARCH_JOBS.map((job) => job.source))].sort();
  const companies = new Set(unapplied.map((job) => job.company)).size;
  const saved = selected
    ? props.savedPositions.find(
        (row) => researchForUrl(row.url)?.id === selected.id,
      )
    : undefined;
  const applied = selected
    ? props.applications.find(
        (row) => researchForUrl(row.url)?.id === selected.id,
      )
    : undefined;

  async function open(job: ResearchJob) {
    setDirty(false);
    setSelected(job);
    setLoadError(false);
    if (props.activated || props.isPreview) return;
    setLoading(true);
    try {
      await props.onActivate();
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }

  return (
    <section
      className="space-y-6"
      aria-label={cs ? "Pracovní příležitosti v Česku" : "Opportunities in Czechia"}
    >
      <div className="career-overview grid gap-5 rounded-xl border border-border bg-surface p-5 sm:grid-cols-[1fr_auto] sm:p-6">
        <div>
          <p className="text-xs font-semibold tracking-wide text-primary">
            {cs ? "PRAHA · ČESKO" : "PRAGUE · CZECHIA"}
          </p>
          <h2 className="mt-2 text-2xl font-semibold tracking-tight">
            {cs ? "Další role v Česku." : "Your next role in Czechia."}
          </h2>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-foreground-muted">
            {cs
              ? "React, Next.js, TypeScript, Node.js a praktické AI integrace. Nejdřív pět rolí s největší šancí na nabídku, zbytek po načtení. Odeslané přihlášky tu nejsou, najdete je v Odeslaných přihláškách."
              : "React, Next.js, TypeScript, Node.js and practical AI integrations. The five roles with the best chance of an offer come first, the rest on request. Roles you applied for stay in Sent applications."}
          </p>
          <p className="mt-3 flex items-center gap-1.5 text-xs text-foreground-muted">
            <MapPin className="size-3.5" aria-hidden />
            {cs
              ? "Praha · práce na dálku z Česka · zaměstnání i B2B"
              : "Prague · remote from Czechia · employment or B2B"}
          </p>
        </div>
        <dl className="flex gap-6 sm:border-l sm:border-border sm:pl-6">
          <div>
            <dt className="text-xs text-foreground-muted">
              {cs ? "Prioritní shody" : "Priority matches"}
            </dt>
            <dd className="mt-1 text-3xl font-semibold tabular-nums tracking-tight">
              {unapplied.filter(isPriority).length}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-foreground-muted">
              {cs ? "Prověřené role" : "Researched roles"}
            </dt>
            <dd className="mt-1 text-3xl font-semibold tabular-nums tracking-tight">
              {unapplied.length}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-foreground-muted">
              {cs ? "Firmy" : "Companies"}
            </dt>
            <dd className="mt-1 text-3xl font-semibold tabular-nums tracking-tight">
              {companies}
            </dd>
          </div>
        </dl>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative min-w-0 flex-1 sm:max-w-md">
          <Search
            className="pointer-events-none absolute left-3 top-3 size-4 text-foreground-subtle"
            aria-hidden
          />
          <Input
            className="h-10 pl-9"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={
              cs
                ? "Firma, pozice, lokalita nebo technologie"
                : "Company, role, location or technology"
            }
            aria-label={cs ? "Hledat pozici" : "Search positions"}
          />
        </div>
        <div className="flex w-full flex-wrap gap-3 sm:w-auto">
          <SimpleSelect
            value={filter}
            onValueChange={setFilter}
            className="w-full sm:w-64"
            aria-label={cs ? "Výběr příležitostí" : "Opportunity filter"}
            options={[
              {
                value: "priority",
                label: cs
                  ? `Prioritní shody · ${STRONG_MATCH} % a více`
                  : `Priority matches · ${STRONG_MATCH}%+`,
              },
              {
                value: "all",
                label: cs ? "Všechny prověřené role" : "All researched roles",
              },
              { value: "prague", label: cs ? "Praha" : "Prague" },
              { value: "remote", label: cs ? "Na dálku" : "Remote" },
              {
                value: "contract",
                label: cs ? "B2B a kontrakty" : "B2B and contracts",
              },
              {
                value: "ai",
                label: cs ? "AI a automatizace" : "AI and automation",
              },
              {
                value: "stretch",
                label: cs ? "Seniornější příležitosti" : "Senior stretches",
              },
              {
                value: "barrier",
                label: cs ? "Role s překážkou" : "Roles with a barrier",
              },
            ]}
          />
          <SimpleSelect
            value={source}
            onValueChange={setSource}
            className="w-full sm:w-48"
            aria-label={cs ? "Zdroj nabídky" : "Listing source"}
            options={[
              { value: "all", label: cs ? "Všechny zdroje" : "All sources" },
              ...sources.map((value) => ({
                value,
                label: value === "Employer" ? (cs ? "Web zaměstnavatele" : "Employer site") : value,
              })),
            ]}
          />
        </div>
      </div>
      <p className="text-xs leading-relaxed text-foreground-muted">
        {cs
          ? "Procenta vyjadřují shodu s profilem, nikoli pravděpodobnost přijetí. Výzkum k "
          : "Percentages measure profile fit, not hiring probability. Researched "}
        {RESEARCHED_ON}
        {cs
          ? ". Dostupnost a podmínky před podáním znovu ověřte."
          : ". Recheck availability and requirements before applying."}
      </p>
      <div
        className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3"
        data-testid="career-job-grid"
      >
        {visibleRows.map((job) => {
          const letterPrepared = props.savedPositions.some(
            (s) => researchForUrl(s.url)?.id === job.id && !!s.cover_letter,
          );
          return (
            <button
              key={job.id}
              type="button"
              onClick={(event) => {
                trigger.current = event.currentTarget;
                void open(job);
              }}
              className="career-job-card focus-ring group flex min-h-52 flex-col rounded-lg border border-border bg-surface p-5 text-left shadow-card transition-[border-color,box-shadow,transform] hover:border-border-strong hover:shadow-soft active:scale-[0.99]"
              aria-label={`${job.company} · ${job.title} · ${researchScore(job)}% ${cs ? "shoda" : "match"}`}
            >
              <div className="flex w-full items-start justify-between gap-3">
                <span className="text-sm font-medium text-foreground-muted">
                  {job.company}
                </span>
                <ArrowUpRight
                  className="size-4 shrink-0 text-foreground-subtle transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                  aria-hidden
                />
              </div>
              <h3 className="mt-3 text-base font-semibold leading-snug tracking-tight">
                {job.title}
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-foreground-muted">
                {job.stack.slice(0, 3).join(" · ")}
              </p>
              <div className="mt-auto flex w-full items-end justify-between gap-3 pt-5">
                <span className="text-xs text-foreground-muted">
                  {job.location}
                  <span className="mt-1 block">
                    {researchIsStale(job, today)
                      ? cs
                        ? "Znovu ověřit"
                        : "Recheck"
                      : job.blocker
                        ? cs
                          ? "Překážka v požadavcích"
                          : "Requirement barrier"
                        : job.stretch
                          ? cs
                            ? "Seniornější role"
                            : "Stretch role"
                          : sourceLabel(job.source, cs)}
                  </span>
                </span>
                <span
                  className={cn(
                    "text-right",
                    researchScore(job) >= STRONG_MATCH && !job.blocker
                      ? "text-primary"
                      : "text-foreground-muted",
                  )}
                >
                  <strong className="text-2xl font-semibold tabular-nums tracking-tight">
                    {researchScore(job)}
                    <span className="text-sm">%</span>
                  </strong>
                  <span className="block text-[11px]">
                    {cs ? "shoda s profilem" : "profile match"}
                  </span>
                </span>
              </div>
              {letterPrepared && (
                <span className="mt-3 flex items-center gap-1 border-t border-border pt-3 text-xs text-foreground-muted">
                  <Check className="size-3.5" aria-hidden />
                  {cs ? "Dopis připraven" : "Letter prepared"}
                </span>
              )}
            </button>
          );
        })}
      </div>
      {hiddenCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-surface px-4 py-3">
          <p className="text-sm text-foreground-muted" role="status">
            {cs
              ? `Zobrazeno ${visibleRows.length} z ${rows.length} rolí s největší šancí.`
              : `Showing the ${visibleRows.length} of ${rows.length} roles with the best chance.`}
          </p>
          <Button
            variant="outline"
            className="min-h-11"
            onClick={() => setExpandedKey(listKey)}
          >
            {cs
              ? `Načíst další (${hiddenCount})`
              : `Load more (${hiddenCount})`}
          </Button>
        </div>
      )}
      {!rows.length && (
        <Card className="p-8 text-center">
          <p role="status">
            {cs
              ? "Žádná role neodpovídá filtru."
              : "No roles match this filter."}
          </p>
          <Button
            className="mt-3"
            variant="outline"
            onClick={() => {
              setQuery("");
              setFilter("all");
              setSource("all");
            }}
          >
            {cs ? "Zobrazit všechny role" : "Show all roles"}
          </Button>
        </Card>
      )}
      <details className="rounded-lg border border-border bg-surface px-4 py-3 text-sm">
        <summary className="cursor-pointer font-medium focus-ring">
          {cs
            ? "Jak vzniká skóre a co znamená stáří nabídky"
            : "How scoring and listing age work"}
        </summary>
        <div className="mt-3 space-y-2 leading-relaxed text-foreground-muted">
          <p>
            {cs
              ? "Technologie 40 bodů, zkušenost 25, doména 15, lokalita 10 a jazyk 10. Jde o ruční posouzení profilu z lukaskouril.dev. Povinný jazyk, který v profilu není (například němčina), omezuje výsledek na 49 %, jiná nevyřešená povinná podmínka (titul, prověrka, práce na místě mimo Prahu) na 59 %. Trh, konkurenci ani interní výběr firmy skóre nezná."
              : "Stack 40 points, experience 25, domain 15, location 10 and language 10. Scores are a manual assessment of the profile on lukaskouril.dev. A mandatory language outside the profile (German, for example) caps the result at 49%; another unresolved mandatory condition (degree, clearance, on-site outside Prague) caps it at 59%. The score cannot account for competition or employer decisions."}
          </p>
          <p>
            {cs
              ? "Z LinkedIn a portálů jsou zařazeny nabídky zveřejněné zhruba v posledních 6 týdnech; datum se uvádí jen tam, kde bylo vidět. U přímých kariérních webů může být aktivní inzerát starší. Po 35 dnech se výzkum přesune z priorit k opětovnému ověření; datum se při aktualizaci API nepřepisuje. B2B a kontrakty jsou v prioritách, protože pracujete i na IČO."
              : "Listings from LinkedIn and job boards were posted roughly within the last 6 weeks; a date is shown only where one was visible. An active employer-site vacancy may be older. After 35 days research leaves priorities for rechecking; API refresh does not reset its observation date. B2B and contract roles count as priorities because freelance work is an option."}
          </p>
        </div>
      </details>
      <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs">
        {JOB_BOARDS.map(([cz, en, url]) => (
          <a
            key={url}
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="focus-ring inline-flex min-h-8 items-center gap-1 text-primary underline-offset-4 hover:underline"
          >
            {cs ? cz : en}
            <ArrowUpRight className="size-3" aria-hidden />
          </a>
        ))}
      </div>
      <Dialog
        open={!!selected}
        onOpenChange={(open) => {
          if (open) return;
          if (!dirty) {
            setSelected(null);
            return;
          }
          void confirm({
            title: cs ? "Zahodit neuložené úpravy?" : "Discard unsaved edits?",
            description: cs
              ? "Dopis má neuložené změny. Vraťte se k němu a uložte je, nebo je zahoďte."
              : "This letter has unsaved changes. Return and save them, or discard the edits.",
            confirmLabel: cs ? "Zahodit úpravy" : "Discard edits",
            cancelLabel: cs ? "Pokračovat v úpravách" : "Keep editing",
            destructive: true,
          }).then((ok) => {
            if (ok) {
              setDirty(false);
              setSelected(null);
            }
          });
        }}
      >
        <DialogContent
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            trigger.current?.focus();
          }}
          className="w-[calc(100%-1.5rem)] max-w-4xl p-0"
          aria-describedby="career-role-description"
        >
          {selected && (
            <>
              <div className="border-b border-border px-5 pb-4 pt-6 sm:px-7">
                <p className="mb-2 text-xs font-medium text-primary">
                  {selected.company}
                </p>
                <DialogTitle className="pr-10 text-xl leading-snug tracking-tight">
                  {selected.title}
                </DialogTitle>
                <DialogDescription id="career-role-description" className="mt-2">
                  {selected.location} · {selected.arrangement}
                </DialogDescription>
              </div>
              <RoleResearch
                key={selected.id}
                job={selected}
                isPreview={props.isPreview}
              />
              {loading ? (
                <p className="px-5 pb-6 text-sm" role="status">
                  {cs
                    ? "Načítám soukromý dopis…"
                    : "Loading your private letter…"}
                </p>
              ) : loadError ? (
                <div className="px-5 pb-6" role="alert">
                  <p>
                    {cs
                      ? "Soukromý dopis se nepodařilo načíst."
                      : "Could not load your private letter."}
                  </p>
                  <Button onClick={() => void open(selected)}>
                    {cs ? "Zkusit znovu" : "Retry"}
                  </Button>
                </div>
              ) : (
                <RoleLetter
                  key={`${selected.id}:${saved?.id ?? "new"}`}
                  job={selected}
                  position={saved}
                  application={applied}
                  {...props}
                  onDirtyChange={setDirty}
                  onPrepare={(position) => {
                    setSelected(null);
                    props.onPrepare(position);
                  }}
                />
              )}
            </>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}

function RoleResearch({
  job,
  isPreview,
}: {
  job: ResearchJob;
  isPreview: boolean;
}) {
  const { lang } = useLang();
  const cs = lang === "cs";
  const [checking, setChecking] = useState(false);
  const [availability, setAvailability] = useState<
    "open" | "closed" | "unknown" | "error" | null
  >(null);
  async function check() {
    if (isPreview) {
      setAvailability("unknown");
      return;
    }
    setChecking(true);
    try {
      const response = await fetch("/api/jobs/research-availability", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: job.id }),
      });
      if (!response.ok) throw new Error("Check failed");
      const data = await response.json();
      setAvailability(
        ["open", "closed", "unknown"].includes(data.state)
          ? data.state
          : "unknown",
      );
    } catch {
      setAvailability("error");
    } finally {
      setChecking(false);
    }
  }
  const labels = cs
    ? ["Technologie", "Zkušenost", "Doména", "Lokalita", "Jazyk"]
    : ["Stack", "Experience", "Domain", "Location", "Language"];
  return (
    <div className="space-y-5 px-5 py-5 sm:px-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-sm">
          <strong className="mr-2 text-2xl tabular-nums text-primary">
            {researchScore(job)}%
          </strong>
          {cs ? "shoda s profilem" : "profile match"}
        </span>
        <Button asChild variant="outline">
          <a href={job.url} target="_blank" rel="noopener noreferrer">
            {cs ? "Otevřít původní nabídku" : "Open original listing"}
            <ArrowUpRight aria-hidden />
          </a>
        </Button>
      </div>
      <p className="text-sm leading-relaxed">{job.summary[lang]}</p>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="outline"
          disabled={checking}
          onClick={() => void check()}
        >
          {checking
            ? cs
              ? "Ověřuji…"
              : "Checking…"
            : cs
              ? "Ověřit dostupnost"
              : "Check availability"}
        </Button>
        {availability && (
          <p role="status" className="text-xs text-foreground-muted">
            {availability === "open"
              ? cs
                ? "Nabídka nyní obsahuje přihlášení."
                : "Listing currently exposes an application signal."
              : availability === "closed"
                ? cs
                  ? "Nabídka je uzavřená nebo po termínu. Neodesílejte bez dalšího ověření."
                  : "Listing is closed or expired. Recheck before applying."
                : availability === "error"
                  ? cs
                    ? "Kontrola se nezdařila. Zkuste to znovu nebo otevřete zdroj."
                    : "Check failed. Retry or open the source."
                  : cs
                    ? "Dostupnost se nepodařilo spolehlivě potvrdit; otevřete původní nabídku."
                    : "Availability could not be confirmed; open the original listing."}
          </p>
        )}
      </div>
      <dl className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-5">
        {job.points.map((point, i) => (
          <div key={labels[i]} className="rounded-md bg-surface-inset p-3">
            <dt className="text-foreground-muted">{labels[i]}</dt>
            <dd className="mt-1 font-semibold tabular-nums">
              {point} / {[40, 25, 15, 10, 10][i]}
            </dd>
          </div>
        ))}
      </dl>
      {job.blocker && (
        <p className="text-xs text-warning">
          {cs
            ? "Celkové skóre je omezeno nevyřešeným povinným požadavkem."
            : "The total is capped by an unresolved mandatory requirement."}
        </p>
      )}
      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <h3 className="text-sm font-semibold">
            {cs ? "Na čem stavět přihlášku" : "Evidence to lead with"}
          </h3>
          <p className="mt-2 text-sm leading-relaxed text-foreground-muted">
            {job.evidence[lang]}
          </p>
        </div>
        <div>
          <h3 className="text-sm font-semibold">
            {cs ? "Mezery a co ověřit" : "Gaps and checks"}
          </h3>
          <p className="mt-2 text-sm leading-relaxed text-foreground-muted">
            {job.gaps[lang]}
          </p>
        </div>
      </div>
      <p className="text-xs leading-relaxed text-foreground-muted">
        {job.salary && `${job.salary} · `}
        {job.deadline && `${cs ? "Termín" : "Deadline"}: ${job.deadline} · `}
        {job.postedLabel && `${job.postedLabel} · `}
        {cs ? "Zdroj" : "Source"}: {sourceLabel(job.source, cs)} ·{" "}
        {cs ? "ověřeno" : "checked"} {RESEARCHED_ON}
      </p>
      {job.aliases.length > 0 && (
        <div className="flex flex-wrap gap-3 text-xs">
          <span className="text-foreground-muted">
            {cs ? "Stejná nabídka také na:" : "Same listing also on:"}
          </span>
          {job.aliases.map((url) => (
              <a
                key={url}
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                className="focus-ring text-primary underline underline-offset-4"
              >
                {new URL(url).hostname.replace("www.", "")}
              </a>
            ))}
        </div>
      )}
    </div>
  );
}

function RoleLetter({
  job,
  position,
  application,
  isPreview,
  userId,
  setSavedPositions,
  onPrepare,
  onDirtyChange,
}: Pick<Props, "isPreview" | "userId" | "setSavedPositions" | "onPrepare"> & {
  job: ResearchJob;
  position?: SavedJobPosition;
  application?: JobApplication;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const cs = useLang().lang === "cs";
  const toast = useToast();
  const qc = useQueryClient();
  const [letter, setLetter] = useState(
    position?.cover_letter ?? application?.cover_letter ?? "",
  );
  const [notes, setNotes] = useState(position?.notes ?? "");
  const [readiness, setReadiness] = useState(
    position?.readiness ?? (job.blocker ? "needs_review" : "draft"),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const dirty =
    letter !== (position?.cover_letter ?? application?.cover_letter ?? "") ||
    notes !== (position?.notes ?? "") ||
    readiness !==
      (position?.readiness ?? (job.blocker ? "needs_review" : "draft"));
  useEffect(() => {
    onDirtyChange(dirty);
  }, [dirty, onDirtyChange]);
  async function save() {
    setBusy(true);
    setError("");
    try {
      if (isPreview) {
        toast.ok(
          cs
            ? "Náhled: změny se neukládají do účtu."
            : "Preview: changes are not written to your account.",
        );
        return;
      }
      const client = createClient();
      const payload = {
        user_id: userId,
        title: job.title,
        company: job.company,
        url: job.url,
        source: job.source,
        location: job.location,
        description: job.summary.en,
        cover_letter: letter,
        notes: notes.trim() || null,
        readiness,
        updated_at: new Date().toISOString(),
      };
      const response = position
        ? await client
            .from("saved_job_positions")
            .update(payload)
            .eq("id", position.id)
            .eq("user_id", userId)
            .select()
            .single()
        : await client
            .from("saved_job_positions")
            .insert(payload)
            .select()
            .single();
      if (response.error || !response.data)
        throw response.error ?? new Error("Missing saved row");
      const row = response.data as SavedJobPosition;
      setSavedPositions((current) => [
        row,
        ...current.filter((value) => value.id !== row.id),
      ]);
      void qc.invalidateQueries({ queryKey: qk.savedJobPositions });
      toast.ok(cs ? "Koncept uložen." : "Draft saved.");
    } catch {
      setError(
        cs
          ? "Dopis se nepodařilo uložit. Text zůstává v dialogu; zkuste to znovu."
          : "Could not save the letter. Your text remains in this dialog; please retry.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-4 border-t border-border bg-surface-secondary px-5 py-5 sm:px-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 text-sm font-semibold">
          <FileText className="size-4" aria-hidden />
          {cs ? "Průvodní dopis" : "Cover letter"}
        </h3>
        {position?.cover_letter_url && (
          <a
            href={position.cover_letter_url}
            target="_blank"
            rel="noopener noreferrer"
            className="focus-ring text-xs text-primary underline underline-offset-4"
          >
            Google Docs ↗
          </a>
        )}
      </div>
      {application && (
        <p className="text-sm text-success">
          {cs
            ? "Přihláška již zaznamenána jako odeslaná."
            : "Application already recorded as sent."}
        </p>
      )}
      {isPreview && (
        <p className="text-xs text-foreground-muted">
          {cs
            ? "Náhled nezobrazuje soukromé dopisy. Ve vašem účtu se načtou po otevření pozice."
            : "Preview does not expose private letters. Your account loads them when a role opens."}
        </p>
      )}
      <Label htmlFor="career-letter" className="sr-only">
        {cs ? "Text průvodního dopisu" : "Cover letter text"}
      </Label>
      <Textarea
        id="career-letter"
        value={letter}
        onChange={(e) => setLetter(e.target.value)}
        rows={13}
        className="bg-surface text-sm leading-7"
        placeholder={
          cs
            ? "Zde bude váš uložený dopis. Nový koncept můžete napsat a uložit."
            : "Your saved letter appears here. You can write and save a new draft."
        }
      />
      <div>
        <Label htmlFor="career-letter-notes">
          {cs ? "Poznámky k přihlášce" : "Application notes"}
        </Label>
        <Textarea
          id="career-letter-notes"
          className="mt-2 bg-surface"
          rows={2}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
      </div>
      <SimpleSelect
        value={readiness}
        onValueChange={(value) => {
          if (
            value === "draft" ||
            value === "ready" ||
            value === "needs_review"
          )
            setReadiness(value);
        }}
        aria-label={cs ? "Připravenost dopisu" : "Letter readiness"}
        options={[
          { value: "draft", label: cs ? "Rozpracováno" : "Draft" },
          { value: "ready", label: cs ? "Připraveno" : "Ready" },
          {
            value: "needs_review",
            label: cs ? "Nejdřív zkontrolovat" : "Review first",
          },
        ]}
      />
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          disabled={busy || !letter.trim() || (!dirty && !!position)}
          onClick={() => void save()}
        >
          {busy
            ? cs
              ? "Ukládám…"
              : "Saving…"
            : cs
              ? "Uložit koncept"
              : "Save draft"}
        </Button>
        <Button
          variant="outline"
          disabled={!letter.trim()}
          onClick={() =>
            navigator.clipboard
              .writeText(letter)
              .then(() => toast.ok(cs ? "Dopis zkopírován." : "Letter copied."))
              .catch(() =>
                toast.err(cs ? "Kopírování se nezdařilo." : "Could not copy."),
              )
          }
        >
          <Copy aria-hidden />
          {cs ? "Kopírovat dopis" : "Copy letter"}
        </Button>
        {position && !application && (
          <Button
            variant="outline"
            disabled={busy || dirty}
            onClick={() => onPrepare(position)}
          >
            {cs ? "Zaznamenat odeslání…" : "Record application…"}
          </Button>
        )}
      </div>
      <p className="text-xs leading-relaxed text-foreground-muted">
        {cs
          ? "Dopis před odesláním zkontrolujte. Odkaz nabídky otevře formulář zaměstnavatele; aplikace sama nic neodesílá. Odeslání zaznamenejte až po skutečném podání."
          : "Review the letter before sending. The listing link opens the employer's form; this app does not submit applications. Record sending only after actually applying."}
      </p>
    </div>
  );
}

export function CareerLetterReview() {
  const cs = useLang().lang === "cs";
  const tips: [string, string][] = [
    [
      "Zachovat osobní oslovení, nadšení pro programování a konkrétní vazbu na produkt firmy. devShark, NAVIGYM nebo DNESKAi ukazují samostatnou produktovou práci lépe než obecné věty.",
      "Keep the personal greeting, enthusiasm for programming and a concrete link to the company's product. devShark, NAVIGYM or DNESKAi show independent product work better than generic statements.",
    ],
    [
      "Vést 2–3 důkazy podle role: bankovní BFF, micro-frontendy a testy v EmbedITu; vedení frontendu a přístupnost ve Web Integratoru; validovaná AI analýza PDF v Ersilii; rezervace a platby v NAVIGYMu.",
      "Lead with 2–3 examples matched to the role: banking BFFs, micro-frontends and tests at EmbedIT; frontend leadership and accessibility at Web Integrator; validated AI PDF analysis at Ersilia; bookings and payments at NAVIGYM.",
    ],
    [
      "Psát v jazyce inzerátu. Český inzerát dostane český dopis, anglický nebo mezinárodní tým anglický. Tón ponechat věcný a krátký.",
      "Write in the listing's language: a Czech advert gets a Czech letter, an English or international team gets English. Keep the tone factual and short.",
    ],
    [
      "Odstranit starou zmínku o stěhování do Osla. Uvést Prahu jako bydliště, aktuální dostupnost a zda dáváte přednost HPP, nebo B2B. Sazbu či mzdu uvádět, jen když o ni inzerát žádá.",
      "Remove the old Oslo relocation wording. State Prague as your base, your current availability and whether you prefer employment or B2B. Give a rate or salary only when the listing asks.",
    ],
    [
      "Nedoplňovat roky, titul ani expertizu, které profil nedokládá. „Integrace LLM“ je přesnější než vývoj či trénování modelů; C#, Java, Python nebo Angular popsat jako oblast k učení.",
      "Do not invent years, degrees or expertise. “LLM integration” is more accurate than model development or training; describe C#, Java, Python or Angular as learning areas.",
    ],
  ];
  return (
    <Card className="mb-5 p-5">
      <h2 className="text-base font-semibold">
        {cs
          ? "Dopisy: zachovat váš hlas, zpřesnit důkazy"
          : "Cover letters: keep your voice, sharpen the evidence"}
      </h2>
      <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-foreground-muted">
        {tips.map(([czech, english]) => (
          <li key={english}>{cs ? czech : english}</li>
        ))}
      </ul>
    </Card>
  );
}

function sourceLabel(source: ResearchJob["source"], cs: boolean): string {
  if (source === "Employer") return cs ? "Web zaměstnavatele" : "Employer site";
  if (source === "Other") return cs ? "Jiný portál" : "Other board";
  return source;
}

/** Manual browsing destinations. They are links, not scrape integrations. */
const JOB_BOARDS: [string, string, string][] = [
  [
    "LinkedIn · Praha · 30 dní",
    "LinkedIn · Prague · 30 days",
    "https://www.linkedin.com/jobs/search/?keywords=react%20typescript&location=Prague%2C%20Czechia&f_TPR=r2592000",
  ],
  [
    "LinkedIn · Česko na dálku",
    "LinkedIn · Czechia remote",
    "https://www.linkedin.com/jobs/search/?keywords=frontend%20fullstack%20typescript&location=Czechia&f_WT=2&f_TPR=r2592000",
  ],
  [
    "StartupJobs · React",
    "StartupJobs · React",
    "https://www.startupjobs.cz/nabidky?superinput=react",
  ],
  [
    "Jobs.cz · React Praha",
    "Jobs.cz · React Prague",
    "https://www.jobs.cz/prace/praha/?q%5B%5D=react",
  ],
  [
    "Prace.cz · React Praha",
    "Prace.cz · React Prague",
    "https://www.prace.cz/nabidky/praha/?q=react",
  ],
  ["Cocuma · IT", "Cocuma · IT", "https://www.cocuma.cz/jobs/"],
  ["JobStack · Praha", "JobStack · Prague", "https://www.jobstack.it/it-jobs/praha"],
];
