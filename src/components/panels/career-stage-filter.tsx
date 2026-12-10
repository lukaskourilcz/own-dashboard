"use client";

import { cn } from "@/lib/utils";
import type { ApplicationStats } from "@/lib/jobs/stats";
import type { JobApplicationStatus } from "@/lib/types";

export type StageFilter = "all" | JobApplicationStatus;

/** One dot colour per stage, shared by the filter and the application rows. */
export const STAGE_DOT: Record<JobApplicationStatus, string> = {
  applied: "bg-information",
  interviewing: "bg-warning",
  offer: "bg-success",
  rejected: "bg-destructive",
  withdrawn: "bg-foreground-subtle",
};

/**
 * The stages of sent applications as one row of counted filters, the way an
 * applicant tracker shows its pipeline. Replaces a grid of eight stat tiles.
 */
export function CareerStageFilter({
  stats,
  value,
  onChange,
  statuses,
  statusLabel,
  cs,
}: {
  stats: ApplicationStats;
  value: StageFilter;
  onChange: (value: StageFilter) => void;
  statuses: JobApplicationStatus[];
  statusLabel: Record<JobApplicationStatus, string>;
  cs: boolean;
}) {
  const stages: Array<{ key: StageFilter; label: string; count: number }> = [
    { key: "all", label: cs ? "Vše" : "All", count: stats.total },
    ...statuses.map((status) => ({ key: status as StageFilter, label: statusLabel[status], count: stats.byStatus[status] })),
  ];
  return (
    <div
      role="group"
      aria-label={cs ? "Filtrovat podle fáze" : "Filter by stage"}
      className="flex min-w-0 flex-wrap gap-1 rounded-md border border-border bg-surface p-0.5"
    >
      {stages.map(({ key, label, count }) => (
        <button
          key={key}
          type="button"
          aria-pressed={value === key}
          aria-label={`${cs ? "Fáze" : "Stage"}: ${label} (${count})`}
          onClick={() => onChange(key)}
          className={cn(
            "inline-flex min-h-11 items-center gap-2 rounded px-3 py-1.5 text-sm font-medium transition-colors focus-ring",
            value === key ? "bg-accent text-foreground" : "text-foreground-muted hover:text-foreground",
          )}
        >
          {key !== "all" && <span aria-hidden className={cn("size-2 rounded-full", STAGE_DOT[key])} />}
          <span>{label}</span>
          <span className="tabular text-foreground-muted">{count}</span>
        </button>
      ))}
    </div>
  );
}

/** The response numbers as one quiet line under the stage filter. */
export function CareerResponseMetrics({ stats, cs }: { stats: ApplicationStats; cs: boolean }) {
  const metrics: Array<[string, string | number]> = [
    [cs ? "Posledních 7 dní" : "Last 7 days", stats.last7],
    [cs ? "Posledních 30 dní" : "Last 30 days", stats.last30],
    [cs ? "Aktivní" : "Active", stats.active],
    [cs ? "Odpovědi" : "Responses", stats.responses],
    [cs ? "Podíl odpovědí" : "Response rate", stats.responseRate === null ? "—" : `${stats.responseRate}%`],
    [cs ? "Medián dnů do odpovědi" : "Median days to response", stats.medianResponseDays ?? "—"],
    [cs ? "K připomenutí" : "Follow-ups due", stats.overdueFollowUps],
  ];
  return (
    <dl className="grid grid-cols-2 gap-x-6 gap-y-3 rounded-md border border-border bg-surface px-4 py-3 sm:grid-cols-4 xl:grid-cols-7">
      {metrics.map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className="truncate text-[11px] font-medium uppercase tracking-wider text-foreground-subtle" title={label}>{label}</dt>
          <dd className="mt-0.5 text-base font-semibold tabular">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
