"use client";

import { useMemo, useState } from "react";
import { ArrowUpRight, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { EntityBadge } from "@/components/ui/status-badge";
import { useLang } from "@/lib/i18n";
import { publicLinks as strings } from "@/lib/i18n/sections/public-links";
import { filterPublicLinks, publicLinkHost, type PublicLinkCategory } from "@/lib/public-links-model";

const anchor = (name: string) => `c-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`;

/**
 * The public link library: every published link by category with its public description. It gets only the public
 * fields from the server (`fetchPublicLinks`); `categories` is null when the read failed.
 */
export function PublicLinkLibrary({ categories }: { categories: PublicLinkCategory[] | null }) {
  const { lang } = useLang();
  const t = strings[lang];
  const [query, setQuery] = useState("");
  const all = useMemo(() => categories ?? [], [categories]);
  const shown = useMemo(() => filterPublicLinks(all, query), [all, query]);
  const total = all.reduce((sum, category) => sum + category.links.length, 0);
  const found = shown.reduce((sum, category) => sum + category.links.length, 0);

  return (
    <main id="top" data-testid="public-links" className="min-h-dvh bg-background text-foreground">
      <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 sm:py-12">
        <header className="border-b border-border pb-6">
          <h1 className="text-2xl font-semibold tracking-[-0.02em] sm:text-3xl">{t.title}</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-foreground-muted">{t.intro}</p>
          {total > 0 && <p className="mt-2 text-xs tabular-nums text-foreground-muted">{t.count(total, all.length)}</p>}
        </header>

        {categories === null ? <p role="alert" className="py-8 text-sm">{t.unavailable}</p>
          : total === 0 ? <p className="py-8 text-sm text-foreground-muted">{t.empty}</p>
          : <>
            <div className="sticky top-0 z-10 -mx-4 border-b border-border bg-background px-4 py-3 sm:-mx-6 sm:px-6">
              <label htmlFor="public-links-search" className="sr-only">{t.search}</label>
              <div className="relative">
                <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-foreground-muted" />
                <Input id="public-links-search" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t.searchPlaceholder} className="pl-9" autoComplete="off" />
              </div>
              <p role="status" className="mt-1.5 min-h-4 text-xs tabular-nums text-foreground-muted">{query.trim() ? t.found(found) : ""}</p>
            </div>

            {!query.trim() && (
              <nav aria-label={t.categories} className="py-5">
                <ul className="flex flex-wrap gap-1.5">
                  {all.map((category) => (
                    <li key={category.name}>
                      <a href={`#${anchor(category.name)}`} className="inline-flex min-h-7 items-center gap-1.5 rounded-sm border border-border bg-surface px-2 py-1 text-xs text-foreground hover:border-border-strong focus-ring">
                        {category.name}<span className="tabular-nums text-foreground-muted">{category.links.length}</span>
                      </a>
                    </li>
                  ))}
                </ul>
              </nav>
            )}

            {shown.length === 0 ? <p className="py-8 text-sm text-foreground-muted">{t.none}</p>
              : shown.map((category) => (
                <section key={category.name} id={anchor(category.name)} aria-labelledby={`${anchor(category.name)}-h`} className="scroll-mt-28 py-5">
                  <h2 id={`${anchor(category.name)}-h`} className="flex items-baseline gap-2 text-base font-semibold">
                    {category.name}<span className="text-xs font-normal tabular-nums text-foreground-muted">{category.links.length}</span>
                  </h2>
                  <ul className="mt-3 grid gap-3 sm:grid-cols-2">
                    {category.links.map((link) => (
                      <li key={link.url} data-testid="public-link" className="rounded-lg border border-border bg-surface p-4 shadow-card">
                        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                          <a href={link.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-w-0 items-center gap-1 text-sm font-semibold underline-offset-2 hover:underline focus-ring">
                            <span className="truncate">{link.title}</span><ArrowUpRight aria-hidden className="size-3.5 shrink-0 text-foreground-muted" /><span className="sr-only">({t.opens})</span>
                          </a>
                          {link.pricing && <EntityBadge>{t.pricing[link.pricing]}</EntityBadge>}
                        </div>
                        <p className="mt-0.5 truncate text-xs text-foreground-muted">{publicLinkHost(link.url)}</p>
                        <p className="mt-2 text-sm leading-6">{link.description}</p>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            <p className="border-t border-border pt-5 text-xs"><a href="#top" className="text-foreground-muted underline underline-offset-2 focus-ring">{t.top}</a></p>
          </>}
      </div>
    </main>
  );
}
