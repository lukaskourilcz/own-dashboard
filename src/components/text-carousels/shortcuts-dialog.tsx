"use client";

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { textCarousels } from "@/lib/i18n/sections/text-carousels";
import { useReturnFocus } from "@/lib/use-return-focus";

type Strings = (typeof textCarousels)["en"];
type ShortcutKey = keyof Strings["shortcuts"]["actions"];

/** Keys as shown to the owner. The editor's key handler in `carousel-editor.tsx` implements the same list. */
export const SHORTCUT_KEYS: Record<ShortcutKey, string> = {
  previous: "Alt + ↑",
  next: "Alt + ↓",
  moveEarlier: "Alt + Shift + ↑",
  moveLater: "Alt + Shift + ↓",
  arrows: "← →",
  split: "Cmd/Ctrl + Enter",
  merge: "Cmd/Ctrl + Shift + Enter",
  joinAbove: "Backspace",
  joinBelow: "Delete",
  duplicate: "Cmd/Ctrl + D",
  selectAll: "Cmd/Ctrl + A",
  thumbStep: "← → Home End",
  thumbTick: "Space",
  thumbDelete: "Delete",
  bold: "Cmd/Ctrl + B",
  italic: "Cmd/Ctrl + I",
  underline: "Cmd/Ctrl + U",
  strike: "Cmd/Ctrl + Shift + X",
  highlight: "Cmd/Ctrl + Shift + H",
  undo: "Cmd/Ctrl + Z",
  redo: "Cmd/Ctrl + Shift + Z",
  find: "Cmd/Ctrl + F",
  save: "Cmd/Ctrl + S",
  download: "Cmd/Ctrl + Shift + E",
  guides: "Shift + G",
  proof: "Space",
  clear: "Esc",
  help: "?",
};

const GROUPS: Array<{ group: keyof Strings["shortcuts"]["groups"]; keys: ShortcutKey[] }> = [
  { group: "slides", keys: ["previous", "next", "arrows", "moveEarlier", "moveLater", "split", "merge", "joinAbove", "joinBelow", "duplicate", "selectAll", "thumbStep", "thumbTick", "thumbDelete"] },
  { group: "text", keys: ["bold", "italic", "underline", "strike", "highlight", "undo", "redo", "find"] },
  { group: "view", keys: ["guides", "proof", "download", "save", "clear", "help"] },
];

/** The editor's keyboard shortcuts in three groups. */
export function ShortcutsDialog({ open, onOpenChange, t }: { open: boolean; onOpenChange: (open: boolean) => void; t: Strings }) {
  const s = t.shortcuts;
  const returnFocus = useReturnFocus(open);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl" data-testid="carousel-shortcuts-dialog" onCloseAutoFocus={returnFocus}>
        <DialogHeader>
          <DialogTitle>{s.title}</DialogTitle>
          <DialogDescription>{s.help}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-x-6 gap-y-4 sm:grid-cols-3">
          {GROUPS.map(({ group, keys }) => (
            <section key={group} aria-label={s.groups[group]}>
              <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-foreground-muted">{s.groups[group]}</h3>
              <dl className="space-y-1.5">
                {keys.map((key) => (
                  <div key={key} className="flex items-baseline justify-between gap-3 text-[13px]">
                    <dt className="text-foreground">{s.actions[key]}</dt>
                    <dd><kbd className="whitespace-nowrap rounded border border-border bg-surface-inset px-1.5 py-0.5 font-sans text-[11px] text-foreground-muted">{SHORTCUT_KEYS[key]}</kbd></dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
