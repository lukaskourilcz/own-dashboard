"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

export type SegmentedOption<T extends string> = {
  value: T;
  label: string;
  /** A short value shown after the label, such as a count, in tabular figures. */
  badge?: React.ReactNode;
  /** What a screen reader hears after the label in place of the badge, such as "3 offers". */
  badgeLabel?: string;
};

/**
 * A horizontal choice of one option from two to five, the macOS segmented control: a radio group whose selected
 * segment is raised, outlined and bold, so it is told apart without colour. Arrow keys move and select, Home and End
 * jump to the first and last option, and Tab enters and leaves the group at the selected segment. On phones the
 * segments share the full width equally with 44 px targets.
 */
export function SegmentedControl<T extends string>({
  value,
  onValueChange,
  options,
  className,
  id,
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledBy,
  "aria-describedby": ariaDescribedBy,
}: {
  value: T;
  onValueChange: (value: T) => void;
  options: readonly SegmentedOption<T>[];
  className?: string;
  id?: string;
  "aria-label"?: string;
  "aria-labelledby"?: string;
  "aria-describedby"?: string;
}) {
  const refs = React.useRef<(HTMLButtonElement | null)[]>([]);
  const selected = options.findIndex((option) => option.value === value);

  function move(event: React.KeyboardEvent<HTMLButtonElement>, index: number) {
    const last = options.length - 1;
    let next: number;
    switch (event.key) {
      case "ArrowRight":
      case "ArrowDown":
        next = index === last ? 0 : index + 1;
        break;
      case "ArrowLeft":
      case "ArrowUp":
        next = index === 0 ? last : index - 1;
        break;
      case "Home":
        next = 0;
        break;
      case "End":
        next = last;
        break;
      default:
        return;
    }
    event.preventDefault();
    onValueChange(options[next].value);
    refs.current[next]?.focus();
  }

  return (
    <div
      id={id}
      role="radiogroup"
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      aria-describedby={ariaDescribedBy}
      className={cn("flex w-full rounded-md border border-border bg-surface-muted p-0.5 sm:inline-flex sm:w-auto", className)}
    >
      {options.map((option, index) => {
        const checked = index === selected;
        return (
          <button
            key={option.value}
            ref={(element) => { refs.current[index] = element; }}
            type="button"
            role="radio"
            aria-checked={checked}
            // One tab stop: the selected segment, or the first when none is selected.
            tabIndex={checked || (selected < 0 && index === 0) ? 0 : -1}
            onClick={() => onValueChange(option.value)}
            onKeyDown={(event) => move(event, index)}
            className={cn(
              "focus-ring inline-flex min-h-11 min-w-0 flex-1 basis-0 items-center justify-center gap-1 rounded border px-1 text-sm transition-colors duration-150 motion-reduce:transition-none sm:min-w-24 sm:flex-none sm:basis-auto sm:gap-1.5 sm:px-2.5 md:min-h-8 md:text-[13px]",
              checked
                ? "border-border-strong bg-surface font-semibold text-foreground shadow-soft"
                : "border-transparent font-medium text-foreground-muted hover:text-foreground",
            )}
          >
            <span className="truncate">{option.label}</span>
            {option.badge !== undefined && (
              <span aria-hidden className={cn("tabular-nums", checked ? "text-foreground" : "text-foreground-subtle")}>{option.badge}</span>
            )}
            {option.badgeLabel && <span className="sr-only">, {option.badgeLabel}</span>}
          </button>
        );
      })}
    </div>
  );
}
