"use client";

import { useMemo, useState } from "react";
import { ChevronDown, ExternalLink, Search } from "lucide-react";
import { LinkAvatar, PricingMark } from "@/components/links/link-marks";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { SimpleSelect } from "@/components/ui/select";
import { useLang } from "@/lib/i18n";
import { publicLinks as strings } from "@/lib/i18n/sections/public-links";
import {
  countPublicLinks, filterPublicLinks, publicLinkHost, PUBLIC_PRICING,
  type PublicLink, type PublicLinkCategory, type PublicLinkSort, type PublicPricingFilter,
} from "@/lib/public-links-model";

type Strings = (typeof strings)["en"];

/**
 * The public link library, laid out like the owner's private Links section: one card per category in up to four
 * columns, each link with its logo and a pricing dot, the description behind a toggle, and filters for words,
 * category, pricing and order. It gets only the public fields from the server (`fetchPublicLinks`); `categories`
 * is null when the read failed.
 */
export function PublicLinkLibrary({ categories }: { categories: PublicLinkCategory[] | null }) {
  const { lang } = useLang();
  const t = strings[lang];
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [pricing, setPricing] = useState<PublicPricingFilter>("all");
  const [sort, setSort] = useState<PublicLinkSort>("name");
  const [expanded, setExpanded] = useState<ReadonlySet<number>>(new Set());

  const all = useMemo(() => categories ?? [], [categories]);
  const shown = useMemo(() => filterPublicLinks(all, { query, category, pricing, sort }), [all, query, category, pricing, sort]);
  const total = countPublicLinks(all);
  const found = countPublicLinks(shown);
  const filtering = Boolean(query.trim()) || category !== "" || pricing !== "all";
  const hasUnknown = all.some((group) => group.links.some((link) => link.pricing === null));
  const pricingLabel = (value: PublicLink["pricing"]) => t.pricing[value ?? "unknown"];
  // One category alone would sit in the first of four columns, so its links take the four columns instead.
  const single = shown.length === 1;

  const toggle = (rank: number) => setExpanded((current) => {
    const next = new Set(current);
    if (!next.delete(rank)) next.add(rank);
    return next;
  });
  const reset = () => { setQuery(""); setCategory(""); setPricing("all"); };

  return (
    <main id="top" data-testid="public-links" className="min-h-dvh bg-background text-foreground">
      <div className="mx-auto w-full max-w-[1680px] px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
        <header className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4 pb-5">
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold tracking-[-0.02em] sm:text-3xl">{t.title}</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-foreground-muted">{t.intro}</p>
            {total > 0 && <p className="mt-1 text-xs tabular-nums text-foreground-muted">{t.count(total, all.length)}</p>}
          </div>
          {total > 0 && (
            <ul aria-label={t.legend} className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-foreground-muted">
              {PUBLIC_PRICING.map((value) => <li key={value} className="inline-flex items-center gap-1.5"><PricingMark pricing={value} label={t.pricing[value]} />{t.pricing[value]}</li>)}
              {hasUnknown && <li className="inline-flex items-center gap-1.5"><PricingMark pricing={null} label={t.pricing.unknown} />{t.pricing.unknown}</li>}
            </ul>
          )}
        </header>

        {categories === null ? <p role="alert" className="border-t border-border py-8 text-sm">{t.unavailable}</p>
          : total === 0 ? <p className="border-t border-border py-8 text-sm text-foreground-muted">{t.empty}</p>
          : <>
            <div className="-mx-4 border-y border-border bg-background px-4 py-3 sm:-mx-6 sm:px-6 lg:sticky lg:top-0 lg:z-10 lg:-mx-8 lg:px-8">
              <div role="search" aria-label={t.search} className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-[minmax(16rem,2fr)_minmax(12rem,1.2fr)_minmax(10rem,1fr)_minmax(10rem,1fr)]">
                <div className="relative col-span-2 min-w-0 sm:col-span-3 lg:col-span-1">
                  <Search aria-hidden="true" className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-foreground-muted" />
                  <Input type="search" aria-label={t.search} placeholder={t.searchPlaceholder} value={query} onChange={(event) => setQuery(event.target.value)} className="pl-8" autoComplete="off" />
                </div>
                <SimpleSelect aria-label={t.category} className="col-span-2 sm:col-span-1" value={category} onValueChange={setCategory} options={[{ value: "", label: t.allCategories }, ...all.map((group) => ({ value: group.name, label: `${group.name} (${group.links.length})` }))]} />
                <SimpleSelect aria-label={t.pricingFilter} value={pricing} onValueChange={(value) => setPricing(value as PublicPricingFilter)} options={[{ value: "all", label: t.allPricing }, ...PUBLIC_PRICING.map((value) => ({ value, label: t.pricing[value] })), ...(hasUnknown ? [{ value: "unknown", label: t.pricing.unknown }] : [])]} />
                <SimpleSelect aria-label={t.sort} value={sort} onValueChange={(value) => setSort(value as PublicLinkSort)} options={[{ value: "name", label: t.sortName }, { value: "newest", label: t.sortNewest }]} />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 py-3">
              <p role="status" className="text-xs tabular-nums text-foreground-muted">{t.result(found, total)}</p>
              <div className="flex flex-wrap gap-2">
                {filtering && <Button variant="ghost" size="sm" onClick={reset}>{t.clear}</Button>}
                <Button variant="outline" size="sm" onClick={() => setExpanded(new Set(shown.flatMap((group) => group.links.map((link) => link.rank))))} disabled={found === 0}>{t.expandAll}</Button>
                <Button variant="outline" size="sm" onClick={() => setExpanded(new Set())} disabled={expanded.size === 0}>{t.collapseAll}</Button>
              </div>
            </div>

            {found === 0 ? <EmptyState icon={Search} title={t.none} description={t.noneHint} className="py-16" />
              : (
                <div className={single ? undefined : "columns-1 gap-4 sm:columns-2 lg:columns-3 xl:columns-4"}>
                  {shown.map((group) => (
                    <Card key={group.name} data-testid="public-category" className="mb-4 inline-flex w-full break-inside-avoid flex-col overflow-hidden p-0 align-top">
                      <h2 className="flex items-center gap-2 border-b border-border bg-surface-muted/40 px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-foreground-muted">
                        {group.name}<span className="text-[11px] font-normal tabular-nums">{group.links.length}</span>
                      </h2>
                      <ul data-testid="public-category-links" className={single ? "-mb-px -mr-px grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" : "divide-y divide-border/60"}>
                        {group.links.map((link) => <LinkRow key={link.rank} link={link} expanded={expanded.has(link.rank)} onToggle={() => toggle(link.rank)} pricingLabel={pricingLabel(link.pricing)} t={t} className={single ? "border-b border-r border-border/60" : undefined} />)}
                      </ul>
                    </Card>
                  ))}
                </div>
              )}
            <p className="border-t border-border pt-5 text-xs"><a href="#top" className="rounded text-foreground-muted underline underline-offset-2 focus-ring">{t.top}</a></p>
          </>}
      </div>
    </main>
  );
}

/** One link: logo, name and pricing dot; the name toggles the description, the host line opens the site. */
function LinkRow({ link, expanded, onToggle, pricingLabel, t, className }: { link: PublicLink; expanded: boolean; onToggle: () => void; pricingLabel: string; t: Strings; className?: string }) {
  const details = `public-link-${link.rank}`;
  return (
    <li data-testid="public-link" className={className ? `min-w-0 ${className}` : "min-w-0"}>
      <div className="flex items-center gap-2 px-3 py-2 transition-colors hover:bg-surface-hover/50">
        <div className="min-w-0 flex-1">
          <button type="button" onClick={onToggle} aria-expanded={expanded} aria-controls={details} aria-label={`${expanded ? t.hide : t.show}: ${link.title}`} title={link.title} className="focus-ring flex min-h-11 w-full min-w-0 items-center gap-2 rounded-md text-left sm:min-h-8 lg:scroll-mt-24">
            <LinkAvatar key={`${link.url} ${link.icon ?? ""}`} url={link.url} title={link.title} icon={link.icon} />
            <span className="min-w-0 truncate text-sm font-medium">{link.title}</span>
            <ChevronDown aria-hidden="true" className={`h-3.5 w-3.5 shrink-0 text-foreground-muted transition-transform motion-reduce:transition-none ${expanded ? "rotate-180" : ""}`} />
          </button>
          <a href={link.url} target="_blank" rel="noopener noreferrer" aria-label={`${t.visit}: ${link.title} (${t.opens})`} title={link.url} className="focus-ring ml-8 flex min-h-7 w-fit max-w-[calc(100%-2rem)] min-w-0 items-center gap-1 rounded text-xs text-foreground-muted hover:text-foreground hover:underline lg:scroll-mt-24">
            <span className="truncate">{publicLinkHost(link.url)}</span><ExternalLink aria-hidden="true" className="h-3 w-3 shrink-0" />
          </a>
        </div>
        <PricingMark pricing={link.pricing} label={pricingLabel} />
      </div>
      <div id={details} hidden={!expanded} className="space-y-2 border-t border-border/60 bg-surface-muted/30 px-3 py-3 text-xs text-foreground-muted">
        <p className="text-[13px] leading-5 text-foreground [overflow-wrap:anywhere]">{link.description}</p>
        <p className="flex items-center gap-2"><PricingMark pricing={link.pricing} label={pricingLabel} />{pricingLabel}</p>
        <a href={link.url} target="_blank" rel="noopener noreferrer" className="focus-ring inline-flex min-h-11 max-w-full items-center gap-1 rounded text-foreground underline [overflow-wrap:anywhere] sm:min-h-8 lg:scroll-mt-24">{link.url}<ExternalLink aria-hidden="true" className="h-3 w-3 shrink-0" /><span className="sr-only">({t.opens})</span></a>
      </div>
    </li>
  );
}
