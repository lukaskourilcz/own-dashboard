import { createClient } from "@/lib/supabase/client";

/**
 * CV (owner request, 13 December 2026): links to the owner's own CV copies in Google Docs, one per role and
 * language. The dashboard stores and shows links only; it calls no Google API. Open and Download PDF are plain
 * browser navigations under the owner's own Google sign-in.
 */

export type CvLanguage = "en" | "cs";
export const CV_LANGUAGES: readonly CvLanguage[] = ["en", "cs"];

export type CvVersion = {
  id: string;
  role: string;
  language: CvLanguage;
  doc_url: string;
  note: string;
  sort_order: number;
  created_at: string;
  updated_at: string;
};

/** A handful of roles in two languages; the limit only bounds the read. */
export const CV_READ_LIMIT = 200;
export const CV_ROLE_MAX = 80;
export const CV_NOTE_MAX = 500;
const COLUMNS = "id,role,language,doc_url,note,sort_order,created_at,updated_at";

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

export type CvInput = { role: string; language: CvLanguage; doc_url: string; note: string; sort_order: number };

/** Inserts a version, or updates the one with `id`. Returns the stored row. */
export async function saveCvVersion(input: CvInput, id?: string): Promise<CvVersion> {
  const table = createClient().from("cv_versions");
  const query = id ? table.update(input).eq("id", id) : table.insert(input);
  const { data, error } = await query.select(COLUMNS).single();
  if (error || !data) throw error ?? new Error("no-data");
  return data as CvVersion;
}

/** Removes only the link; the document stays in Google Docs. */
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

const docUrl = (stored: string, suffix: string) => {
  const id = googleDocId(stored);
  return id ? `https://docs.google.com/document/d/${id}/${suffix}` : null;
};

/** Opens the document for editing. */
export const cvEditUrl = (stored: string) => docUrl(stored, "edit");
/** Google exports the document as PDF under the owner's sign-in. */
export const cvPdfUrl = (stored: string) => docUrl(stored, "export?format=pdf");
/** Google's own "Copy document" page, the start of a new role or language version. */
export const cvCopyUrl = (stored: string) => docUrl(stored, "copy");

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

export type CvFormErrors = { role?: "missing" | "long"; link?: "invalid"; duplicate?: CvLanguage; note?: "long" };

/** The form's checks, the same as the database's, so a refused save is rare. */
export function validateCvForm(
  form: { role: string; language: CvLanguage; link: string; note: string },
  versions: readonly CvVersion[],
  editingId?: string,
): CvFormErrors {
  const errors: CvFormErrors = {};
  const role = form.role.trim();
  if (!role) errors.role = "missing";
  else if (role.length > CV_ROLE_MAX) errors.role = "long";
  if (!normalizeDocUrl(form.link)) errors.link = "invalid";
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
  const used = new Set(versions.map((version) => googleDocId(version.doc_url)).filter(Boolean));
  return CV_LANGUAGES.flatMap((language) => {
    const url = normalizeDocUrl(links[language] ?? "");
    const id = url ? googleDocId(url) : null;
    return url && id && !used.has(id) ? [{ language, url }] : [];
  });
}
