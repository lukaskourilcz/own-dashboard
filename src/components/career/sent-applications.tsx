"use client";

import { useMemo, useRef, useState } from "react";
import { ExternalLink } from "lucide-react";
import { CareerProgressDialog } from "@/components/panels/career-progress-dialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SimpleSelect } from "@/components/ui/select";
import { useLang } from "@/lib/i18n";
import { devJobs } from "@/lib/i18n/sections/dev-jobs";
import { isFollowUpDue } from "@/lib/jobs/board";
import { companyMonogram } from "@/lib/jobs/monogram";
import { formatOfferDate } from "@/lib/jobs/offers";
import { applicationStats } from "@/lib/jobs/stats";
import type { EntityStatus } from "@/lib/queries/entities";
import type { JobApplication, JobApplicationEvent, JobApplicationStatus, Updater } from "@/lib/types";
import { cn } from "@/lib/utils";
import { OFFER_PAGE } from "./offer-list";

/** One dot colour per stage. */
export const STAGE_DOT: Record<JobApplicationStatus, string> = {
  applied: "bg-information",
  interviewing: "bg-warning",
  offer: "bg-success",
  rejected: "bg-destructive",
  withdrawn: "bg-foreground-subtle",
};

const STAGES: JobApplicationStatus[] = ["applied", "interviewing", "offer", "rejected", "withdrawn"];

type StageFilter = "all" | JobApplicationStatus;

/** Newest sent first; the same day keeps the latest recorded on top. */
function byAppliedDesc(a: JobApplication, b: JobApplication): number {
  return b.applied_on.localeCompare(a.applied_on) || b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id);
}

/** Dev jobs, second card: the applications already sent, with one stage filter and an Update dialog per row. */
export function SentApplications({
  applications,
  setApplications,
  status,
  previewEvents,
}: {
  applications: JobApplication[];
  setApplications: Updater<JobApplication[]>;
  status: EntityStatus;
  /** /dev-preview only: the fixture history for the Update dialog. */
  previewEvents?: JobApplicationEvent[];
}) {
  const { lang } = useLang();
  const t = devJobs[lang];
  const [stage, setStage] = useState<StageFilter>("all");
  const [expanded, setExpanded] = useState(false);
  const [editing, setEditing] = useState<JobApplication | null>(null);
  const [now] = useState(() => new Date());
  const headingRef = useRef<HTMLHeadingElement>(null);
  const stats = useMemo(() => applicationStats(applications, now), [applications, now]);
  const rows = useMemo(
    () => applications.filter((app) => stage === "all" || app.status === stage).toSorted(byAppliedDesc),
    [applications, stage],
  );
  const visible = expanded ? rows : rows.slice(0, OFFER_PAGE);
  const loading = !status.ready && !status.failed;

  return (
    <Card>
      <div className="flex flex-col gap-3 border-b border-border px-4 py-3 sm:flex-row sm:items-start sm:justify-between sm:px-[18px]">
        <div className="min-w-0">
          <h2 ref={headingRef} tabIndex={-1} className="text-sm font-semibold outline-none">{t.sentTitle(status.ready ? applications.length : 0)}</h2>
          {status.ready && applications.length > 0 && (
            <p className="mt-0.5 text-xs text-foreground-muted">
              {t.sentSummary(stats.total, stats.last30, stats.responses, stats.overdueFollowUps)}
            </p>
          )}
        </div>
        {status.ready && applications.length > 0 && (
          <SimpleSelect
            value={stage}
            onValueChange={(value) => {
              setStage(value as StageFilter);
              setExpanded(false);
            }}
            aria-label={t.stage}
            className="w-full text-base sm:w-56 md:text-[13px]"
            options={[
              { value: "all", label: `${t.stage}: ${t.stageAll(stats.total)}` },
              ...STAGES.map((value) => ({
                value,
                label: `${t.stage}: ${t.stageOption(t.statuses[value], stats.byStatus[value])}`,
              })),
            ]}
          />
        )}
      </div>
      {loading ? (
        <p role="status" className="px-4 py-6 text-sm text-foreground-muted sm:px-[18px]">{t.loading}</p>
      ) : status.failed ? (
        <p role="alert" className="px-4 py-6 text-sm sm:px-[18px]">{t.sentLoadFailed}</p>
      ) : applications.length === 0 ? (
        <p className="px-4 py-6 text-sm text-foreground-muted sm:px-[18px]">{t.sentEmpty}</p>
      ) : rows.length === 0 ? (
        <p className="px-4 py-6 text-sm text-foreground-muted sm:px-[18px]">{t.stageEmpty}</p>
      ) : (
        <>
          <ul className="divide-y divide-border">
            {visible.map((app) => (
              <SentRow key={app.id} app={app} now={now} onUpdate={() => setEditing(app)} />
            ))}
          </ul>
          {rows.length > OFFER_PAGE && (
            <div className="border-t border-border px-4 py-2.5 sm:px-[18px]">
              <Button variant="ghost" size="sm" aria-expanded={expanded} onClick={() => setExpanded((open) => !open)}>
                {expanded ? t.showFewer : t.showAll(rows.length)}
              </Button>
            </div>
          )}
        </>
      )}
      {editing && (
        <CareerProgressDialog
          key={editing.id}
          app={applications.find((app) => app.id === editing.id) ?? editing}
          onClose={() => setEditing(null)}
          setApplications={setApplications}
          previewEvents={previewEvents}
          // After a delete, or a save that moved the row out of the stage filter, focus goes to the heading.
          onRowGone={() => headingRef.current?.focus()}
        />
      )}
    </Card>
  );
}

function SentRow({ app, now, onUpdate }: { app: JobApplication; now: Date; onUpdate: () => void }) {
  const { lang } = useLang();
  const t = devJobs[lang];
  const kind = app.response_kind ? t.answerKinds[app.response_kind] : null;
  const answer = kind && app.responded_on ? t.answer(formatOfferDate(app.responded_on, lang), kind) : t.noAnswer;
  const followUp = isFollowUpDue(app, now) && app.next_follow_up_at ? formatOfferDate(app.next_follow_up_at.slice(0, 10), lang) : null;
  return (
    <li className="flex flex-col gap-2.5 px-4 py-3 sm:flex-row sm:items-center sm:gap-4 sm:px-[18px]" data-testid="dev-jobs-sent">
      <div className="flex min-w-0 flex-1 gap-3">
        <span aria-hidden className="mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-md border border-border bg-surface-inset text-xs font-semibold text-foreground-muted">
          {companyMonogram(app.company ?? app.title)}
        </span>
        <div className="min-w-0 flex-1">
          {app.url ? (
            <a
              href={app.url}
              target="_blank"
              rel="noreferrer"
              aria-label={t.openPosting(app.title)}
              className="focus-ring min-w-0 break-words rounded-sm text-sm font-semibold text-foreground hover:underline"
            >
              {app.title}
              {/* Inline, so the icon follows the last word when the title wraps. */}
              <ExternalLink className="ml-1 inline size-3.5 align-[-2px] text-foreground-subtle" aria-hidden />
            </a>
          ) : (
            <p className="break-words text-sm font-semibold">{app.title}</p>
          )}
          <p className="mt-0.5 break-words text-xs text-foreground-muted">
            {[app.company, t.sentOn(formatOfferDate(app.applied_on, lang))].filter(Boolean).join(" · ")}
          </p>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
            <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
              <span aria-hidden className={cn("size-2 rounded-full", STAGE_DOT[app.status])} />
              {t.statuses[app.status]}
            </span>
            <span className="text-foreground-muted">{answer}</span>
            {followUp && <span className="font-medium text-warning">{t.followUp(followUp)}</span>}
          </p>
        </div>
      </div>
      <div className="pl-11 sm:shrink-0 sm:pl-0">
        <Button variant="outline" size="sm" onClick={onUpdate} aria-label={t.updateLabel(app.title)}>
          {t.update}
        </Button>
      </div>
    </li>
  );
}
