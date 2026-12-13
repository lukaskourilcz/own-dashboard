"use client";

import { useId } from "react";
import { Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { textCarousels } from "@/lib/i18n/sections/text-carousels";
import { Legend } from "./style-controls";

type Strings = (typeof textCarousels)["en"]["count"];

/**
 * How many text slides a story is split into: automatic, or a number the owner picks with the buttons or types.
 * `value` null is automatic. On automatic the field shows, in muted text, the number the automatic split gives
 * once that is known, and the first press of a button counts on from it. An emptied field is automatic again.
 */
export function SlideCountField({ value, onChange, auto, waiting, max, t, className }: {
  value: number | null;
  onChange: (value: number | null) => void;
  /** The number of text slides the automatic split gives; null while it is not known. */
  auto: number | null;
  /** The automatic number is on its way: the two buttons are off until it is here, so they count on from it. */
  waiting?: boolean;
  /** The most text slides the carousel has room for. */
  max: number;
  t: Strings;
  className?: string;
}) {
  const id = useId();
  const held = (count: number) => Math.max(1, Math.min(max, count));
  const base = value ?? auto;
  return (
    <fieldset className={className}>
      <Legend>{t.label}</Legend>
      <div className="flex flex-wrap items-center gap-1">
        <Button type="button" variant={value === null ? "default" : "outline"} size="sm" aria-pressed={value === null} onClick={() => onChange(null)}>{t.auto}</Button>
        <Button type="button" variant="outline" size="icon-sm" aria-label={t.fewer} disabled={waiting || (base !== null && base <= 1)} onClick={() => onChange(held((base ?? 1) - 1))}><Minus aria-hidden="true" /></Button>
        <Input
          inputMode="numeric"
          autoComplete="off"
          aria-label={t.label}
          aria-describedby={`${id}-help`}
          className="w-14 px-1 text-center placeholder:text-foreground-muted max-md:text-base"
          value={value ?? ""}
          placeholder={auto === null ? "" : String(auto)}
          onChange={(event) => {
            const digits = event.target.value.replace(/\D/g, "").slice(0, 3);
            onChange(digits ? held(Number(digits)) : null);
          }}
        />
        <Button type="button" variant="outline" size="icon-sm" aria-label={t.more} disabled={waiting || (base !== null && base >= max)} onClick={() => onChange(held((base ?? 0) + 1))}><Plus aria-hidden="true" /></Button>
      </div>
      <p id={`${id}-help`} className="mt-1 text-xs text-foreground-muted">{value === null ? t.helpAuto : t.helpChosen}</p>
    </fieldset>
  );
}
