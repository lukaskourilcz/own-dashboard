"use client";

import { createContext, useContext, type KeyboardEvent, type ReactNode } from "react";
import { ChevronDown, ChevronUp, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { CvIssue } from "@/lib/cv-content";
import { cvFieldId, normalizeTyped, type CvAction } from "@/lib/cv-edit";
import type { CvEditorStrings } from "@/lib/i18n/sections/cv-editor";
import { cn } from "@/lib/utils";

/** What every part of the form needs: strings, the reducer, errors and focus. */
export type CvFormApi = {
  t: CvEditorStrings;
  dispatch: (action: CvAction) => void;
  errorFor: (path: string) => string | null;
  touch: (path: string) => void;
  announce: (text: string) => void;
  confirm: (options: { title: string; description: string; confirmLabel: string; cancelLabel: string; destructive?: boolean }) => Promise<boolean>;
  expanded: ReadonlySet<string>;
  toggle: (blockId: string, open?: boolean) => void;
  /** Focuses an element by id after React has committed the change. */
  focusLater: (id: string, options?: { end?: boolean }) => void;
};

export const CvFormContext = createContext<CvFormApi | null>(null);

export function useCvForm(): CvFormApi {
  const api = useContext(CvFormContext);
  if (!api) throw new Error("useCvForm outside CvFormContext");
  return api;
}

/** The text of a validation issue for the field it belongs to. */
export function issueMessage(issue: CvIssue, t: CvEditorStrings): string {
  switch (issue.code) {
    case "tooLong":
      return t.tooLong(issue.max ?? 0);
    case "link":
      return t.linkInvalid;
    case "email":
      return t.emailInvalid;
    case "inlineLink":
      return t.inlineLinkInvalid(issue.value ?? "");
    case "tooMany":
      return t.issue.tooMany(issue.max ?? 0);
    case "version":
      return t.issue.version(issue.value ?? "");
    default:
      return t.issue[issue.code];
  }
}

/** The input an issue is shown under: an e-mail is typed once and stored as text and `mailto:` link. */
export const fieldPathOf = (issuePath: string) => (issuePath === "header.email.href" ? "header.email.text" : issuePath);

export const FIELD_TEXT = "text-base md:text-[13px]";

/** A labelled input or growing textarea for one content path, with its hint and its error. */
export function CvField({
  path,
  label,
  hint,
  value,
  onValue,
  maxLength,
  multiline = false,
  rows = 1,
  type,
  inputMode,
  autoComplete = "off",
  onKeyDown,
  className,
}: {
  path: string;
  label: string;
  hint?: string;
  value: string;
  onValue: (value: string) => void;
  maxLength: number;
  multiline?: boolean;
  rows?: number;
  type?: string;
  inputMode?: "text" | "email" | "tel" | "url";
  autoComplete?: string;
  onKeyDown?: (event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => void;
  className?: string;
}) {
  const { errorFor, touch } = useCvForm();
  const id = cvFieldId(path);
  const error = errorFor(path);
  const describedBy = [error ? `${id}-error` : null, hint ? `${id}-hint` : null].filter(Boolean).join(" ") || undefined;
  const common = {
    id,
    value,
    maxLength,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": describedBy,
    onBlur: () => touch(path),
    onKeyDown,
  };
  return (
    <div className={cn("min-w-0 space-y-1.5", className)}>
      <Label htmlFor={id}>{label}</Label>
      {multiline ? (
        <Textarea
          {...common}
          rows={rows}
          onChange={(event) => onValue(normalizeTyped(event.target.value, { multiline: true }))}
          className={cn(FIELD_TEXT, "min-h-11 md:min-h-8 [field-sizing:content]")}
        />
      ) : (
        <Input
          {...common}
          type={type}
          inputMode={inputMode}
          autoComplete={autoComplete}
          spellCheck={type === "url" || type === "email" ? false : undefined}
          onChange={(event) => onValue(normalizeTyped(event.target.value))}
          className={FIELD_TEXT}
        />
      )}
      {error && <p id={`${id}-error`} className="text-xs text-destructive">{error}</p>}
      {hint && <p id={`${id}-hint`} className="text-xs text-foreground-muted">{hint}</p>}
    </div>
  );
}

/**
 * Move up, Move down and Remove for one item of a list. `idBase` is stable across moves (a key or an id), so focus
 * can follow the item: a move keeps it on the same button, or on the other one when that button becomes disabled.
 */
export function ItemControls({
  idBase,
  name,
  index,
  count,
  onMove,
  onRemove,
  className,
}: {
  idBase: string;
  name: string;
  index: number;
  count: number;
  onMove: (delta: -1 | 1) => void;
  onRemove: () => void;
  className?: string;
}) {
  const { t } = useCvForm();
  return (
    <div className={cn("flex shrink-0 items-center", className)}>
      <Button id={`${idBase}-up`} type="button" variant="ghost" size="icon-sm" aria-label={t.moveUp(name)} disabled={index === 0} onClick={() => onMove(-1)}>
        <ChevronUp aria-hidden />
      </Button>
      <Button id={`${idBase}-down`} type="button" variant="ghost" size="icon-sm" aria-label={t.moveDown(name)} disabled={index >= count - 1} onClick={() => onMove(1)}>
        <ChevronDown aria-hidden />
      </Button>
      <Button id={`${idBase}-remove`} type="button" variant="ghost" size="icon-sm" aria-label={t.removeItem(name)} onClick={onRemove}>
        <Trash2 aria-hidden />
      </Button>
    </div>
  );
}

/** Where focus goes after a move: the same button, or the other one at the first or last place. */
export function focusAfterMove(api: CvFormApi, idBase: string, index: number, delta: -1 | 1, count: number) {
  const target = index + delta;
  if (target < 0 || target >= count) return;
  const edge = (delta === -1 && target === 0) || (delta === 1 && target === count - 1);
  api.focusLater(`${idBase}-${delta === -1 ? (edge ? "down" : "up") : edge ? "up" : "down"}`);
}

/** After a removal: the same control of the next item, else of the previous one, else the list's Add button. */
export function focusAfterRemove(api: CvFormApi, idBases: readonly string[], index: number, addId: string) {
  const next = idBases[index + 1] ?? idBases[index - 1];
  api.focusLater(next ? `${next}-remove` : addId);
}

export function AddButton({ id, onClick, disabled, children }: { id?: string; onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <Button id={id} type="button" variant="outline" size="sm" onClick={onClick} disabled={disabled}>
      {children}
    </Button>
  );
}

/**
 * Under a list's Add button: its limit once the list is full, or, after a save attempt, that it holds too many. It
 * carries the list's field id, so Save and Download can move focus to it like to any marked field.
 */
export function ListLimit({ path, count, max, text }: { path: string; count: number; max: number; text: string }) {
  const { errorFor, t } = useCvForm();
  const error = errorFor(path) !== null;
  if (count < max && !error) return null;
  return (
    <p id={cvFieldId(path)} tabIndex={-1} className={cn("focus-ring rounded-sm text-xs", error ? "text-destructive" : "text-foreground-muted")}>
      {error ? `${text} ${t.removeExtra}` : text}
    </p>
  );
}
