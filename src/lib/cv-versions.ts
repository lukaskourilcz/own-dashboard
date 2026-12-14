import { createClient } from "@/lib/supabase/client";
import { readCvContent, type CvContent } from "@/lib/cv-content";

/**
 * CV (owner request, 13 December 2026; editor 14 December 2026): one CV version per role and language. A version
 * holds the CV itself as JSON (`content`, edited in the dashboard and turned into a PDF in the browser) and, as an
 * optional reference, the link to the owner's original in Google Docs. No Google API is called.
 */

export type CvLanguage = "en" | "cs";
export const CV_LANGUAGES: readonly CvLanguage[] = ["en", "cs"];

export type CvVersion = {
  id: string;
  role: string;
  language: CvLanguage;
  /** Optional reference to the original in Google Docs. */
  doc_url: string | null;
  /** The CV as stored (`jsonb`), null when the version has none yet. Read it with `readCvContent`. */
  content: unknown;
  note: string;
  sort_order: number;
  created_at: string;
  updated_at: string;
};

/** A handful of roles in two languages; the limit only bounds the read. */
export const CV_READ_LIMIT = 200;
export const CV_ROLE_MAX = 80;
export const CV_NOTE_MAX = 500;
const COLUMNS = "id,role,language,doc_url,content,note,sort_order,created_at,updated_at";

export async function fetchCvVersions(): Promise<CvVersion[]> {
  const { data, error } = await createClient()
    .from("cv_versions")
    .select(COLUMNS)
    .order("sort_order", { ascending: true })
    .order("role", { ascending: true })
    .limit(CV_READ_LIMIT);
  if (error) throw error;
  return (data ?? []) as CvVersion[];
}

/** A version's details. They never carry `content`, so editing the details cannot overwrite the CV. */
export type CvInput = { role: string; language: CvLanguage; doc_url: string | null; note: string; sort_order: number };
export type CvCreateInput = CvInput & { content: CvContent | null };

/** Inserts a version's details, or updates the one with `id`. Returns the stored row. */
export async function saveCvVersion(input: CvInput, id?: string): Promise<CvVersion> {
  const table = createClient().from("cv_versions");
  const query = id ? table.update(input).eq("id", id) : table.insert(input);
  const { data, error } = await query.select(COLUMNS).single();
  if (error || !data) throw error ?? new Error("no-data");
  return data as CvVersion;
}

/** Thrown when content is not a valid CV; nothing was sent. */
export class CvInvalidContent extends Error {
  constructor() {
    super("cv-invalid-content");
  }
}

/** Thrown when the row changed elsewhere after it was loaded; nothing was written. */
export class CvSaveConflict extends Error {
  constructor() {
    super("cv-changed-elsewhere");
  }
}

/** Inserts a new version with its content (an empty template, a copy or the editor's content). */
export async function createCvVersion(input: CvCreateInput): Promise<CvVersion> {
  if (input.content !== null && !readCvContent(input.content).ok) throw new CvInvalidContent();
  const { data, error } = await createClient().from("cv_versions").insert(input).select(COLUMNS).single();
  if (error || !data) throw error ?? new Error("no-data");
  return data as CvVersion;
}

/**
 * Saves a version's content, only when the row still has the `updated_at` it was loaded with, so a save from the
 * phone never silently overwrites one from the desktop. `expectedUpdatedAt` null overwrites ("Save mine over it").
 */
export async function saveCvContent(id: string, content: CvContent, expectedUpdatedAt: string | null): Promise<CvVersion> {
  if (!readCvContent(content).ok) throw new CvInvalidContent();
  const update = createClient().from("cv_versions").update({ content }).eq("id", id);
  const { data, error } = await (expectedUpdatedAt ? update.eq("updated_at", expectedUpdatedAt) : update).select(COLUMNS).maybeSingle();
  if (error) throw error;
  if (!data) throw new CvSaveConflict();
  return data as CvVersion;
}

/** Removes the version and its content; an original in Google Docs stays there. */
export async function deleteCvVersion(id: string): Promise<void> {
  const { error } = await createClient().from("cv_versions").delete().eq("id", id);
  if (error) throw error;
}

/** Postgres error code of a unique violation: this role already has this language. */
export function isDuplicateCvError(error: unknown): boolean {
  return !!error && typeof error === "object" && (error as { code?: unknown }).code === "23505";
}

const DOC_ID = /^[A-Za-z0-9_-]{20,}$/;

/**
 * The document id of a Google Docs link, or null. Accepts `/document/d/<id>/...` with or without an account
 * segment (`/document/u/0/d/<id>`), any path after the id and a query string. Drive file links, other hosts,
 * `http:` and short ids are refused, as the database refuses them.
 */
export function googleDocId(input: string): string | null {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.hostname !== "docs.google.com" || url.username || url.password || url.port) return null;
  const match = /^\/document(?:\/u\/\d+)?\/d\/([^/]+)(?:\/|$)/.exec(url.pathname);
  if (!match || !DOC_ID.test(match[1])) return null;
  return match[1];
}

/** The stored form of a link: `https://docs.google.com/document/d/<id>/edit`, or null when it is not a Docs link. */
export function normalizeDocUrl(input: string): string | null {
  const id = googleDocId(input);
  return id ? `https://docs.google.com/document/d/${id}/edit` : null;
}

const docUrl = (stored: string | null, suffix: string) => {
  const id = stored ? googleDocId(stored) : null;
  return id ? `https://docs.google.com/document/d/${id}/${suffix}` : null;
};

/** The original in Google Docs, or null when no link is stored. */
export const cvEditUrl = (stored: string | null) => docUrl(stored, "edit");

/** The role as the database compares it: `lower(btrim(role))`. */
export function foldRole(role: string): string {
  return role.trim().toLowerCase();
}

export type CvRole = { key: string; role: string; sortOrder: number; versions: Partial<Record<CvLanguage, CvVersion>> };

/** One entry per role (folded), each with its English and Czech version, by the smallest sort order, then name. */
export function groupCvByRole(versions: readonly CvVersion[]): CvRole[] {
  const groups = new Map<string, CvRole>();
  for (const version of versions) {
    const key = foldRole(version.role);
    const group = groups.get(key) ?? { key, role: version.role.trim(), sortOrder: version.sort_order, versions: {} };
    group.sortOrder = Math.min(group.sortOrder, version.sort_order);
    // The English row names the role when both exist, so the card title does not depend on load order.
    if (version.language === "en") group.role = version.role.trim();
    if (!group.versions[version.language]) group.versions[version.language] = version;
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => a.sortOrder - b.sortOrder || a.role.localeCompare(b.role));
}

/** A new role goes last; the second language of a role takes the role's place. */
export function nextSortOrder(versions: readonly CvVersion[], role: string): number {
  const key = foldRole(role);
  const same = versions.filter((version) => foldRole(version.role) === key);
  if (same.length > 0) return Math.min(...same.map((version) => version.sort_order));
  return versions.length > 0 ? Math.max(...versions.map((version) => version.sort_order)) + 1 : 0;
}

export type CvFormErrors = { role?: "missing" | "long"; link?: "invalid" | "missing"; duplicate?: CvLanguage; note?: "long" };

/**
 * The form's checks, the same as the database's, so a refused save is rare. `linkRequired`: the row has no content,
 * so the link is all it holds (`cv_versions_link_or_content`).
 */
export function validateCvForm(
  form: { role: string; language: CvLanguage; link: string; note: string; linkRequired?: boolean },
  versions: readonly CvVersion[],
  editingId?: string,
): CvFormErrors {
  const errors: CvFormErrors = {};
  const role = form.role.trim();
  if (!role) errors.role = "missing";
  else if (role.length > CV_ROLE_MAX) errors.role = "long";
  // The link is an optional reference; when given, it must be a Google Docs document.
  if (form.link.trim() && !normalizeDocUrl(form.link)) errors.link = "invalid";
  else if (!form.link.trim() && form.linkRequired) errors.link = "missing";
  if (form.note.length > CV_NOTE_MAX) errors.note = "long";
  if (role && versions.some((version) => version.id !== editingId && version.language === form.language && foldRole(version.role) === foldRole(role))) {
    errors.duplicate = form.language;
  }
  return errors;
}

/**
 * The CV links Settings used to hold (`cv_url_en`, `cv_url_cs`) that no version uses yet, so the CV section can
 * offer to add them as versions. Links that are not Google Docs documents are left out.
 */
export function unusedSettingsCvLinks(links: Partial<Record<CvLanguage, string>>, versions: readonly CvVersion[]): { language: CvLanguage; url: string }[] {
  const used = new Set(versions.map((version) => (version.doc_url ? googleDocId(version.doc_url) : null)).filter(Boolean));
  return CV_LANGUAGES.flatMap((language) => {
    const url = normalizeDocUrl(links[language] ?? "");
    const id = url ? googleDocId(url) : null;
    return url && id && !used.has(id) ? [{ language, url }] : [];
  });
}
