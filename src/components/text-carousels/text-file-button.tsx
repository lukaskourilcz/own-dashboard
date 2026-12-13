"use client";

import { useRef, useState } from "react";
import { FileUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { textCarousels } from "@/lib/i18n/sections/text-carousels";
import { cn } from "@/lib/utils";

type Strings = (typeof textCarousels)["en"]["replaceText"]["file"];

/** The files the picker offers. Any other file the owner picks is read too, and refused when it is not text. */
const ACCEPT = ".txt,.md,.markdown,text/plain,text/markdown";
/** UTF-8 spends at most three bytes on a character of a JavaScript string, so this many bytes per character are read. */
const BYTES_PER_CHAR = 3;

export type TextFile = { text: string; cut: boolean } | { problem: "notText" | "empty" | "failed" };

/**
 * Reads a text file in the browser; nothing is uploaded. At most `max` characters are kept and `cut` says that the
 * file held more. A file that is not UTF-8 text is refused: one with a NUL character (a binary file, or text saved
 * as UTF-16) or with bytes UTF-8 does not allow (a picture, a PDF, a legacy code page).
 */
export async function readTextFile(file: Blob, max: number): Promise<TextFile> {
  let bytes: ArrayBuffer;
  try {
    bytes = await file.slice(0, max * BYTES_PER_CHAR).arrayBuffer();
  } catch {
    return { problem: "failed" };
  }
  const more = file.size > bytes.byteLength;
  let text: string;
  try {
    // A character cut at the end of the bytes read is left out instead of failing the file.
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes, { stream: more });
  } catch {
    return { problem: "notText" };
  }
  if (text.includes(String.fromCharCode(0))) return { problem: "notText" };
  // Windows and old Mac line ends become one character, as in a paste, so they do not count twice toward `max`.
  text = text.replace(/\r\n?/g, "\n");
  if (!text.trim()) return { problem: "empty" };
  let kept = text.slice(0, max);
  // The first half of a pair that makes one character (an emoji) is no character on its own.
  const last = kept.charCodeAt(kept.length - 1);
  if (kept.length < text.length && last >= 0xd800 && last <= 0xdbff) kept = kept.slice(0, -1);
  return { text: kept, cut: more || text.length > max };
}

/**
 * A button that puts the text of a .txt or .md file into a story field. It returns the button and a line for what
 * went wrong or was cut; in a wrapping flex row the line takes a row of its own under the button.
 */
export function TextFileButton({ onLoad, max, t, className }: {
  /** The text of the file, at most `max` characters. */
  onLoad: (text: string) => void;
  max: number;
  t: Strings;
  className?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ text: string; problem: boolean } | null>(null);
  const load = async (files: FileList | null) => {
    const file = files?.[0];
    // Cleared, so that the same file can be picked again after it was changed.
    if (input.current) input.current.value = "";
    if (!file) return;
    setBusy(true);
    const read = await readTextFile(file, max);
    setBusy(false);
    if ("problem" in read) {
      setSaid({ text: t[read.problem], problem: true });
      return;
    }
    setSaid(read.cut ? { text: t.cut(max), problem: false } : null);
    onLoad(read.text);
  };
  return (
    <>
      <input ref={input} type="file" accept={ACCEPT} className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(event) => void load(event.target.files)} />
      <Button type="button" variant="outline" size="sm" className={className} disabled={busy} onClick={() => input.current?.click()}>
        <FileUp aria-hidden="true" />{t.button}
      </Button>
      {/* Always on the page, so a screen reader reads out what comes into it; with nothing to say it takes no room. */}
      <p role="status" className={said ? cn("basis-full text-xs", said.problem ? "text-destructive" : "text-warning") : "sr-only"}>{said?.text}</p>
    </>
  );
}
