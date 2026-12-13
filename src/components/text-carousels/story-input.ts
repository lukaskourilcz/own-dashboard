"use client";

import { useEffect, useState } from "react";
import type { LineBreaks } from "@/lib/text-carousels/normalize";

/** What the dialogs that take a whole story share: the line-break choice and the quiet moment before a preview. */

export const LINE_BREAKS = ["auto", "join", "keep"] as const satisfies readonly LineBreaks[];
/** A line break with text right before and right after it: the story has lines that may be wraps. */
export const SINGLE_BREAK = /[^\n\r]\r?\n[^\n\r]/;

/** How long the story has to rest before it is split for the preview. */
export const PREVIEW_DELAY_MS = 200;

/**
 * The value once it has stopped changing for a moment. Splitting 20,000 characters can take over a second on a
 * slow device, so the preview is not computed for every key pressed.
 */
export function useSettled<T>(value: T, delay: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return settled;
}
