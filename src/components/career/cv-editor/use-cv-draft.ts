"use client";

import { useEffect } from "react";
import { readCvDraftContent, type CvContent } from "@/lib/cv-content";

/**
 * Unsaved editor content, kept in this tab's `sessionStorage` so a reload or a closed dialog does not lose it. It
 * stays on this device and in this tab; nothing is sent anywhere. A draft may hold a field that is not valid yet
 * (the editor marks it); a draft that is not shaped like a CV is ignored.
 */
export type CvDraft = { baseUpdatedAt: string; content: CvContent };

const draftKey = (id: string) => `od.cvDraft.${id}`;

export function readCvDraft(id: string): CvDraft | null {
  try {
    const raw = window.sessionStorage.getItem(draftKey(id));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { baseUpdatedAt?: unknown; content?: unknown };
    const content = readCvDraftContent(parsed.content);
    if (typeof parsed.baseUpdatedAt !== "string" || !content) return null;
    return { baseUpdatedAt: parsed.baseUpdatedAt, content };
  } catch {
    return null;
  }
}

export function writeCvDraft(id: string, draft: CvDraft): void {
  try {
    window.sessionStorage.setItem(draftKey(id), JSON.stringify(draft));
  } catch {
    // Storage full or blocked: the draft is a convenience, the editor keeps working.
  }
}

export function clearCvDraft(id: string): void {
  try {
    window.sessionStorage.removeItem(draftKey(id));
  } catch {
    // Nothing to clear when storage is blocked.
  }
}

/** Writes dirty content 500 ms after the last change. */
export function useCvDraftWriter(id: string | null, content: CvContent | null, dirty: boolean, baseUpdatedAt: string | null): void {
  useEffect(() => {
    if (!id || !content || !dirty || baseUpdatedAt === null) return;
    const timer = window.setTimeout(() => writeCvDraft(id, { baseUpdatedAt, content }), 500);
    return () => window.clearTimeout(timer);
  }, [id, content, dirty, baseUpdatedAt]);
}
