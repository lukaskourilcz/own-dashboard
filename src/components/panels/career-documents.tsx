"use client";

import { useMemo, useState } from "react";
import { ExternalLink, FileText, FileUser } from "lucide-react";
import { format } from "date-fns";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { useDateLocale } from "@/lib/i18n";
import { careerDocumentRows, careerDocumentSummary, type CareerDocumentRow, type LetterKind } from "@/lib/jobs/documents";
import { useCvLinks } from "@/lib/use-prefs";
import type { JobApplication, SavedJobPosition } from "@/lib/types";
import { cn } from "@/lib/utils";

type Filter = "all" | LetterKind;

/**
 * Career documents in one place: the two CVs and the cover letter of every
 * application, so it is clear what went out with which application and where
 * a letter is missing.
 */
export function CareerDocuments({
  applications,
  savedPositions,
  cs,
}: {
  applications: JobApplication[];
  savedPositions: SavedJobPosition[];
  cs: boolean;
}) {
  const { cs: cvCs, en: cvEn } = useCvLinks();
  const locale = useDateLocale();
  const rows = useMemo(() => careerDocumentRows(applications, savedPositions), [applications, savedPositions]);
  const summary = useMemo(() => careerDocumentSummary(rows), [rows]);
  const [filter, setFilter] = useState<Filter>("all");
  const [openId, setOpenId] = useState<string | null>(null);
  const visible = rows.filter((row) => filter === "all" || row.letter === filter);

  const filters: Array<{ key: Filter; label: string; count: number }> = [
    { key: "all", label: cs ? "Vše" : "All", count: summary.total },
    { key: "drive", label: "Google Drive", count: summary.drive },
    { key: "text", label: cs ? "Text u přihlášky" : "Text with the application", count: summary.text },
    { key: "missing", label: cs ? "Bez dopisu" : "No letter", count: summary.missing },
  ];
  const cvs: Array<{ key: string; label: string; url: string }> = [
    { key: "cs", label: cs ? "Životopis česky" : "CV in Czech", url: cvCs },
    { key: "en", label: cs ? "Životopis anglicky" : "CV in English", url: cvEn },
  ];

  return (
    <div className="mb-8 min-w-0 space-y-6">
      <section aria-labelledby="career-cv-heading">
        <h2 id="career-cv-heading" className="mb-3 text-base font-semibold">{cs ? "Životopisy" : "CVs"}</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {cvs.map((cv) => (
            <Card key={cv.key} className="flex min-w-0 items-center gap-3 px-4 py-3">
              <span aria-hidden className="inline-flex size-9 shrink-0 items-center justify-center rounded-md border border-border bg-surface-inset text-foreground-muted">
                <FileUser className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{cv.label}</p>
                <p className="truncate text-xs text-foreground-muted">
                  {cv.url ? hostOf(cv.url) : cs ? "Odkaz doplníte v Nastavení" : "Add the link in Settings"}
                </p>
              </div>
              {cv.url && (
                <Button asChild size="sm" variant="outline">
                  <a href={cv.url} target="_blank" rel="noopener noreferrer">
                    {cs ? "Otevřít" : "Open"}
                    <span className="sr-only">: {cv.label}</span>
                    <ExternalLink className="h-4 w-4" aria-hidden />
                  </a>
                </Button>
              )}
            </Card>
          ))}
        </div>
      </section>

      <section aria-labelledby="career-letters-heading">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 id="career-letters-heading" className="text-base font-semibold">{cs ? "Motivační dopisy" : "Cover letters"}</h2>
          <div role="group" aria-label={cs ? "Filtrovat dopisy" : "Filter letters"} className="flex min-w-0 flex-wrap gap-1 rounded-md border border-border bg-surface p-0.5">
            {filters.map(({ key, label, count }) => (
              <button
                key={key}
                type="button"
                aria-pressed={filter === key}
                onClick={() => setFilter(key)}
                className={cn(
                  "inline-flex min-h-11 items-center gap-2 rounded px-3 py-1.5 text-sm font-medium transition-colors focus-ring",
                  filter === key ? "bg-accent text-foreground" : "text-foreground-muted hover:text-foreground",
                )}
              >
                <span>{label}</span>
                <span className="tabular text-foreground-muted">{count}</span>
              </button>
            ))}
          </div>
        </div>
        <Card className="overflow-hidden p-0">
          {visible.length === 0 ? (
            <EmptyState
              icon={FileText}
              title={cs ? "Žádné dopisy" : "No letters"}
              description={cs ? "Dopis se tu objeví, jakmile ho uložíte k pozici nebo k odeslané přihlášce." : "A letter appears here once you save it with a position or a sent application."}
              className="py-12"
            />
          ) : (
            <ul className="divide-y divide-border" data-testid="career-documents">
              {visible.map((row) => (
                <DocumentRow key={`${row.stage}-${row.id}`} row={row} cs={cs} open={openId === row.id} onToggle={() => setOpenId(openId === row.id ? null : row.id)} date={format(new Date(`${row.date}T00:00:00`), "PP", { locale })} />
              ))}
            </ul>
          )}
        </Card>
      </section>
    </div>
  );
}

function DocumentRow({ row, cs, open, onToggle, date }: { row: CareerDocumentRow; cs: boolean; open: boolean; onToggle: () => void; date: string }) {
  const name = row.company ? `${row.company} · ${row.title}` : row.title;
  return (
    <li className="px-4 py-3">
      <div className="grid min-w-0 items-center gap-x-4 gap-y-2 md:grid-cols-[minmax(0,1fr)_6rem_7rem_19rem]">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium" title={row.title}>{row.title}</p>
          <p className="truncate text-xs text-foreground-muted">{row.company || (cs ? "Firma neuvedena" : "No company recorded")}</p>
        </div>
        <p className="text-xs text-foreground-muted">
          {row.stage === "sent" ? (cs ? "Odesláno" : "Sent") : cs ? "Připraveno" : "Prepared"}
        </p>
        <p className="text-xs tabular text-foreground-muted">{date}</p>
        <div className="flex flex-wrap items-center gap-2 md:justify-end">
          {row.letter === "drive" && row.letterUrl && (
            <Button asChild size="sm" variant="outline">
              <a href={row.letterUrl} target="_blank" rel="noopener noreferrer">
                Google Drive
                <span className="sr-only">: {name}</span>
                <ExternalLink className="h-4 w-4" aria-hidden />
              </a>
            </Button>
          )}
          {row.letterText && (
            <Button size="sm" variant="outline" aria-expanded={open} onClick={onToggle}>
              <FileText className="h-4 w-4" aria-hidden />
              {open ? (cs ? "Skrýt text" : "Hide text") : cs ? "Zobrazit text" : "Show text"}
              <span className="sr-only">: {name}</span>
            </Button>
          )}
          {row.letter === "missing" && (
            <span className="inline-flex min-h-6 items-center rounded-sm border border-dashed border-border px-2 text-xs text-foreground-muted">
              {cs ? "Bez dopisu" : "No letter"}
            </span>
          )}
          {row.url && (
            <Button asChild size="sm" variant="ghost">
              <a href={row.url} target="_blank" rel="noopener noreferrer">
                {cs ? "Inzerát" : "Advert"}
                <span className="sr-only">: {name}</span>
                <ExternalLink className="h-4 w-4" aria-hidden />
              </a>
            </Button>
          )}
        </div>
      </div>
      {open && row.letterText && (
        <p className="mt-3 max-w-prose whitespace-pre-wrap break-words rounded-md border border-border bg-surface-inset px-4 py-3 text-sm leading-relaxed">
          {row.letterText}
        </p>
      )}
    </li>
  );
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}
