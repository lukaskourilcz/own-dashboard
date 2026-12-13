"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, CodeXml, ListChecks } from "lucide-react";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { EntityBadge } from "@/components/ui/status-badge";
import { CompanyLogo } from "@/components/career/company-logo";
import { GrowthToday } from "@/components/growth/growth-today";
import { PREVIEW_BACKLOG } from "@/components/panels/backlog-panel";
import { fetchBacklogItems } from "@/lib/backlog";
import { qk } from "@/lib/queries/keys";
import type { EntityStatus } from "@/lib/queries/entities";
import { homeApplications, homeBacklog } from "@/lib/home-execution";
import { formatScorePercent, offerScore } from "@/lib/jobs/offers";
import { useLang } from "@/lib/i18n";
import { devJobs } from "@/lib/i18n/sections/dev-jobs";
import type { JobApplication, SavedJobPosition } from "@/lib/types";

export function ExecutionHome({ positions, applications, careerStatus, onBacklog, onCareer, onGrowth, isPreview = false }: {
  positions: SavedJobPosition[]; applications: JobApplication[]; careerStatus: EntityStatus;
  onBacklog: () => void; onCareer: () => void; onGrowth: () => void; isPreview?: boolean;
}) {
  const { lang } = useLang();
  const cs = lang === "cs";
  const d = devJobs[lang];
  const backlog = useQuery({ queryKey: qk.backlog, queryFn: fetchBacklogItems, enabled: !isPreview, staleTime: 30_000 });
  const tasks = homeBacklog(isPreview ? PREVIEW_BACKLOG : backlog.data ?? []);
  const jobs = homeApplications(positions, applications);
  return <section data-testid="execution-home" className="space-y-4">
    <p className="text-sm text-foreground-muted">{d.homeIntro}</p>
    <GrowthToday isPreview={isPreview} onOpen={onGrowth} />
    <div className="grid min-w-0 gap-4 xl:grid-cols-2">
      <Card className="min-w-0 overflow-hidden p-0">
        <CardHeader className="flex-row items-center justify-between gap-2 border-b border-border"><CardTitle><ListChecks className="size-4" />{cs ? "Prvních 5 z backlogu" : "First 5 from Backlog"}</CardTitle><Button variant="ghost" size="sm" onClick={onBacklog}>{cs ? "Celý backlog" : "All backlog"}<ArrowUpRight className="size-4" aria-hidden /></Button></CardHeader>
        {!isPreview && backlog.isPending ? <p role="status" className="p-4 text-sm">{cs ? "Načítám backlog…" : "Loading backlog…"}</p>
          : !isPreview && backlog.isError ? <div role="alert" className="space-y-2 p-4 text-sm"><p>{cs ? "Backlog se nepodařilo načíst." : "Backlog could not be loaded."}</p><Button variant="outline" size="sm" onClick={() => void backlog.refetch()}>{cs ? "Zkusit znovu" : "Retry"}</Button></div>
          : tasks.length === 0 ? <p className="p-4 text-sm text-foreground-muted">{cs ? "V backlogu nejsou žádné nedokončené úkoly." : "No unfinished backlog tasks."}</p>
          : <ol className="divide-y divide-border" aria-label={cs ? "Úkoly z backlogu" : "Backlog tasks"}>{tasks.map((item, index) => <li key={item.id} className="flex gap-3 p-4"><span className="pt-0.5 text-xs tabular-nums text-foreground-subtle">{index + 1}</span><div className="min-w-0 flex-1 space-y-2"><p className="break-words text-sm font-medium">{item.title}</p><div className="flex flex-wrap gap-1.5"><EntityBadge>{item.project}</EntityBadge><EntityBadge>{item.executor === "me" ? "JA" : "AI"}</EntityBadge></div></div></li>)}</ol>}
      </Card>
      <Card className="min-w-0 overflow-hidden p-0">
        <CardHeader className="flex-row items-center justify-between gap-2 border-b border-border"><CardTitle><CodeXml className="size-4" />{d.homeTitle}</CardTitle><Button variant="ghost" size="sm" onClick={onCareer}>{d.homeOpen}<ArrowUpRight className="size-4" aria-hidden /></Button></CardHeader>
        {careerStatus.failed ? <p role="alert" className="p-4 text-sm">{d.homeFailed}</p>
          : !careerStatus.ready ? <p role="status" className="p-4 text-sm">{d.loading}</p>
          : jobs.length === 0 ? <p className="p-4 text-sm text-foreground-muted">{d.homeEmpty}</p>
          : <ol className="divide-y divide-border" aria-label={d.homeList}>{jobs.map((job) => {
            const score = offerScore(job);
            const percent = score === null ? null : formatScorePercent(score, lang);
            return <li key={job.id} className="flex gap-3 p-4">
              <CompanyLogo name={job.company ?? job.title} company_website={job.company_website} logo_url={job.logo_url} size={24} className="mt-2.5" />
              <div className="min-w-0 flex-1">
                {/* Inline, so the arrow follows the last word when the title wraps; the padding keeps a 44 px target. */}
                <a href={job.url} target="_blank" rel="noreferrer" className="focus-ring inline-block min-h-11 break-words py-3 text-sm font-medium hover:underline">{job.title}<ArrowUpRight className="ml-1.5 inline size-4 align-[-3px]" aria-hidden /><span className="sr-only">{d.newTab}</span></a>
                <p className="break-words text-xs text-foreground-muted">{[job.company, job.location].filter(Boolean).join(" · ")}</p>
              </div>
              <p className={percent === null ? "shrink-0 pt-3 text-xs text-foreground-muted" : "shrink-0 pt-3 text-sm font-semibold tabular-nums"} title={percent === null ? d.noScoreHint : d.chanceHint(percent)}>
                <span aria-hidden>{percent === null ? d.noScore : d.chance(percent)}</span>
                <span className="sr-only">{percent === null ? d.noScoreHint : d.chanceHint(percent)}</span>
              </p>
            </li>;
          })}</ol>}
      </Card>
    </div>
  </section>;
}
