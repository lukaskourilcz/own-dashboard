"use client";

import { useState, useSyncExternalStore } from "react";
import { companyLogoSources, isPlaceholderFavicon } from "@/lib/jobs/offers";
import { companyMonogram } from "@/lib/jobs/monogram";
import type { SavedJobPosition } from "@/lib/types";
import { cn } from "@/lib/utils";

type Props = Pick<SavedJobPosition, "company_website" | "logo_url"> & {
  /** Company name for the monogram; the title stands in when the company is unknown. */
  name: string;
  size?: 24 | 32;
  className?: string;
};

/**
 * An offer's company logo: the stored logo, then the favicon of the company's website, then the company's
 * initials. The initials tile sits underneath and the picture shows only once it has loaded as a real icon, so a
 * broken image or the favicon service's 16 px globe never stays on screen.
 */
export function CompanyLogo({ name, company_website, logo_url, size = 32, className }: Props) {
  const sources = companyLogoSources({ company_website, logo_url });
  const [index, setIndex] = useState(0);
  const [shown, setShown] = useState<string | null>(null);
  // The picture is created in the browser only: an image the server sent can finish loading before hydration,
  // and its load event would never reach the check below.
  const hydrated = useSyncExternalStore(noSubscription, () => true, () => false);
  const src = hydrated ? sources[index] : undefined;
  const box = size === 24 ? "size-6 text-[10px]" : "size-8 text-xs";
  return (
    <span
      aria-hidden
      data-testid="company-logo"
      className={cn("relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-md border border-border bg-surface-inset font-semibold text-foreground-muted", box, className)}
    >
      {companyMonogram(name)}
      {src && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={src}
          src={src}
          alt=""
          width={size}
          height={size}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={(event) => {
            if (isPlaceholderFavicon(src, event.currentTarget.naturalWidth)) setIndex((value) => value + 1);
            else setShown(src);
          }}
          onError={() => setIndex((value) => value + 1)}
          className={cn("absolute inset-0 size-full bg-surface object-contain p-0.5", shown === src ? "opacity-100" : "opacity-0")}
        />
      )}
    </span>
  );
}

const noSubscription = () => () => {};
