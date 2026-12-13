"use client";

import { forwardRef, useImperativeHandle, useLayoutEffect, useRef, type ClipboardEvent, type KeyboardEvent, type ReactNode } from "react";
import { Bold, Highlighter, Italic, RemoveFormatting, Strikethrough, Underline, type LucideIcon } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip } from "@/components/ui/tooltip";
import { useLang } from "@/lib/i18n";
import { textCarousels } from "@/lib/i18n/sections/text-carousels";
import { clearMarks, toggleMark, type Edit, type InlineMark } from "@/lib/text-carousels/inline";
import { cn } from "@/lib/utils";

const TOOLS: Array<{ mark: InlineMark; icon: LucideIcon; key: string; shift: boolean }> = [
  { mark: "bold", icon: Bold, key: "b", shift: false },
  { mark: "italic", icon: Italic, key: "i", shift: false },
  { mark: "underline", icon: Underline, key: "u", shift: false },
  { mark: "strike", icon: Strikethrough, key: "x", shift: true },
  { mark: "mark", icon: Highlighter, key: "h", shift: true },
];

export type FormattedFieldHandle = {
  caret: () => number | null;
  /** Focuses the field; with `caret`, also puts the caret at that character. */
  focus: (caret?: number) => void;
};

/**
 * A text field with a formatting toolbar. Formatting is kept in the text as marks (`**bold**` and so on), so it
 * survives copying and the slide draws it; the toolbar and the shortcuts only add or remove the marks around the
 * selection and keep the selection on the same words.
 */
export const FormattedField = forwardRef<FormattedFieldHandle, {
  id: string;
  value: string;
  /** `format` marks a change made by the toolbar or a shortcut, so it is its own Undo step. */
  onChange: (value: string, kind: "type" | "format") => void;
  maxLength: number;
  multiline?: boolean;
  rows?: number;
  describedBy?: string;
  className?: string;
  footer?: ReactNode;
  /** A paste the owner of the field may place itself, such as a long text that flows on to more slides. True when it took the paste. */
  onPasteText?: (text: string, start: number, end: number) => boolean;
  /** Backspace at the very start of the text or Delete at its very end, with nothing selected. True when it was acted on. */
  onEdge?: (edge: "start" | "end") => boolean;
}>(function FormattedField({ id, value, onChange, maxLength, multiline = false, rows, describedBy, className, footer, onPasteText, onEdge }, ref) {
  const { lang } = useLang();
  const t = textCarousels[lang].format;
  const field = useRef<HTMLTextAreaElement & HTMLInputElement>(null);
  const selection = useRef<{ start: number; end: number } | null>(null);

  useImperativeHandle(ref, () => ({
    caret: () => field.current?.selectionStart ?? null,
    focus: (caret?: number) => {
      const element = field.current;
      if (!element) return;
      element.focus();
      if (caret === undefined) return;
      element.setSelectionRange(caret, caret);
      // A caret set from code does not scroll a long text to itself; the start of the text is at the top.
      if (caret === 0) element.scrollTop = 0;
    },
  }));

  useLayoutEffect(() => {
    const element = field.current;
    const pending = selection.current;
    if (!element || !pending) return;
    selection.current = null;
    element.focus();
    element.setSelectionRange(pending.start, pending.end);
  }, [value]);

  const apply = (edit: (value: string, start: number, end: number) => Edit) => {
    const element = field.current;
    if (!element) return;
    const next = edit(value, element.selectionStart ?? value.length, element.selectionEnd ?? value.length);
    if (next.value.length > maxLength || next.value === value) return;
    selection.current = { start: next.start, end: next.end };
    onChange(next.value, "format");
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement | HTMLInputElement>) => {
    // A key held down stops at the edge: only a fresh press there is passed on, so holding Backspace never eats into the slide before.
    if (onEdge && (event.key === "Backspace" || event.key === "Delete") && !event.repeat && !event.nativeEvent.isComposing && !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey) {
      const { selectionStart, selectionEnd } = event.currentTarget;
      const atEdge = selectionStart === selectionEnd && (event.key === "Backspace" ? selectionStart === 0 : selectionStart === value.length);
      if (atEdge && onEdge(event.key === "Backspace" ? "start" : "end")) event.preventDefault();
      return;
    }
    if (!(event.metaKey || event.ctrlKey) || event.altKey) return;
    const tool = TOOLS.find((item) => item.key === event.key.toLowerCase() && item.shift === event.shiftKey);
    if (!tool) return;
    event.preventDefault();
    apply((text, start, end) => toggleMark(text, start, end, tool.mark));
  };

  const common = {
    id,
    ref: field,
    value,
    maxLength,
    "aria-describedby": describedBy,
    onKeyDown,
    onPaste: (event: ClipboardEvent<HTMLTextAreaElement | HTMLInputElement>) => {
      if (!onPasteText) return;
      const text = event.clipboardData.getData("text/plain");
      const { selectionStart, selectionEnd } = event.currentTarget;
      if (text && onPasteText(text, selectionStart ?? value.length, selectionEnd ?? value.length)) event.preventDefault();
    },
    onChange: (event: { target: { value: string } }) => onChange(event.target.value, "type"),
  };

  return (
    <div className={cn("overflow-hidden rounded-md border border-border-strong bg-surface focus-within:border-foreground/40 focus-within:ring-2 focus-within:ring-ring", className)}>
      <div role="toolbar" aria-label={t.toolbar} aria-controls={id} className="flex flex-wrap items-center gap-0.5 border-b border-border bg-surface-muted/60 px-1 py-0.5">
        {TOOLS.map(({ mark, icon: Icon }) => (
          <Tooltip key={mark} content={t[mark]}>
            <button
              type="button"
              aria-label={t[mark]}
              className="flex size-11 items-center justify-center rounded text-foreground-muted hover:bg-surface-hover hover:text-foreground focus-ring md:size-7"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => apply((text, start, end) => toggleMark(text, start, end, mark))}
            >
              <Icon aria-hidden="true" className={cn("size-4", mark === "mark" && "text-warning")} />
            </button>
          </Tooltip>
        ))}
        <span aria-hidden="true" className="mx-1 h-4 w-px bg-border" />
        <Tooltip content={t.clear}>
          <button
            type="button"
            aria-label={t.clear}
            className="flex size-11 items-center justify-center rounded text-foreground-muted hover:bg-surface-hover hover:text-foreground focus-ring md:size-7"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => apply(clearMarks)}
          >
            <RemoveFormatting aria-hidden="true" className="size-4" />
          </button>
        </Tooltip>
        {footer && <div className="ml-auto flex items-center gap-1">{footer}</div>}
      </div>
      {/* 16 px on a phone: iOS zooms the page in on a field with smaller text. */}
      {multiline ? (
        <Textarea {...common} rows={rows} className="min-h-[14rem] resize-y rounded-none border-0 shadow-none focus-visible:ring-0 max-md:text-base" />
      ) : (
        <Input {...common} className="rounded-none border-0 shadow-none focus-visible:ring-0 max-md:text-base" />
      )}
    </div>
  );
});
