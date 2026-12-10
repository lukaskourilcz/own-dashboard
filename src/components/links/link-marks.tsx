"use client";

import { useState } from "react";
import { linkIconSources } from "@/lib/link-library";
import type { AiPricing } from "@/lib/types";

/**
 * The site's logo: the stored icon when the link has one, then the favicon service by host name, then the title's
 * first letter when neither loads.
 */
export function LinkAvatar({ url, title, icon }: { url: string; title: string; icon?: string | null }) {
  const sources = linkIconSources(url, icon);
  const [failed, setFailed] = useState(0);
  const src = sources[failed];
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" width={24} height={24} loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed((count) => count + 1)} className="h-6 w-6 shrink-0 rounded-md bg-surface-muted object-contain p-0.5" />
  ) : <span aria-hidden="true" className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-surface-muted text-xs font-semibold text-foreground-muted">{title.charAt(0).toUpperCase()}</span>;
}

const PRICING_COLOR: Record<AiPricing, string> = { free: "bg-[var(--mac-green)]", freemium: "bg-[var(--mac-yellow)]", paid: "bg-[var(--mac-red)]" };

/** Green for fully free, yellow for a free tier next to paid plans, red for paid only, hollow when not checked. */
export function PricingMark({ pricing, label }: { pricing: AiPricing | null; label: string }) {
  return <span role="img" aria-label={label} title={label} className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full border border-foreground/30 ${pricing ? PRICING_COLOR[pricing] : "bg-transparent"}`} />;
}
