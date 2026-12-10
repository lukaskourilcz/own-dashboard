"use client";

import { useState } from "react";
import { resourceKey } from "@/lib/link-library";
import type { AiPricing } from "@/lib/types";

function hostOf(url: string) {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return url; }
}

/** The site's logo from its favicon, or the title's first letter when the site has none or the address is unusable. */
export function LinkAvatar({ url, title }: { url: string; title: string }) {
  const [failed, setFailed] = useState(false);
  const host = resourceKey(url) ? hostOf(url) : null;
  return host && !failed ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={`https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=64`} alt="" width={24} height={24} loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} className="h-6 w-6 shrink-0 rounded-md bg-surface-muted object-contain p-0.5" />
  ) : <span aria-hidden="true" className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-surface-muted text-xs font-semibold text-foreground-muted">{title.charAt(0).toUpperCase()}</span>;
}

const PRICING_COLOR: Record<AiPricing, string> = { free: "bg-[var(--mac-green)]", freemium: "bg-[var(--mac-yellow)]", paid: "bg-[var(--mac-red)]" };

/** Green for fully free, yellow for a free tier next to paid plans, red for paid only, hollow when not checked. */
export function PricingMark({ pricing, label }: { pricing: AiPricing | null; label: string }) {
  return <span role="img" aria-label={label} title={label} className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full border border-foreground/30 ${pricing ? PRICING_COLOR[pricing] : "bg-transparent"}`} />;
}
