"use client";

import { useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  deleteCoverLetter,
  fetchCoverLetterLinks,
  fetchCoverLetters,
  saveCoverLetter,
  type CoverLetter,
  type CoverLetterInput,
  type CoverLetterLink,
} from "@/lib/cover-letters";
import type { CvContent } from "@/lib/cv-content";
import {
  CvInvalidContent,
  CvSaveConflict,
  createCvVersion,
  deleteCvVersion,
  fetchCvVersions,
  saveCvContent,
  saveCvVersion,
  type CvCreateInput,
  type CvInput,
  type CvVersion,
} from "@/lib/cv-versions";
import { readCvContent } from "@/lib/cv-content";
import { previewCoverLetters, previewCvVersions } from "@/lib/demo/career-letters-demo";
import { qk } from "@/lib/queries/keys";

/**
 * The owner's cover letters and CV versions, read through his session when a Career section opens. On /dev-preview
 * the synthetic rows are the cache's starting data and writes change only the cache, so nothing is sent anywhere
 * and the change survives switching sections.
 */

const previewTime = () => new Date().toISOString();
const newId = () => globalThis.crypto.randomUUID();

export function useCoverLetters(isPreview: boolean) {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: qk.coverLetters,
    // A refetch on the preview keeps what was changed there instead of going back to the synthetic rows.
    queryFn: isPreview ? () => client.getQueryData<CoverLetter[]>(qk.coverLetters) ?? previewCoverLetters : fetchCoverLetters,
    initialData: isPreview ? previewCoverLetters : undefined,
    staleTime: isPreview ? Infinity : 60_000,
  });

  const settle = useCallback((change: (rows: CoverLetter[]) => CoverLetter[]) => {
    client.setQueryData<CoverLetter[]>(qk.coverLetters, (rows = []) => change(rows));
    // The preview has no server copy to compare with; its links and offer letters read the cache.
    if (!isPreview) void client.invalidateQueries({ queryKey: qk.coverLetters });
    else {
      void client.invalidateQueries({ queryKey: qk.coverLetterLinks });
      void client.invalidateQueries({ queryKey: qk.coverLettersForOffer });
    }
  }, [client, isPreview]);

  const save = useCallback(async (input: CoverLetterInput, id?: string): Promise<CoverLetter> => {
    let row: CoverLetter;
    if (isPreview) {
      const before = client.getQueryData<CoverLetter[]>(qk.coverLetters)?.find((item) => item.id === id);
      const now = previewTime();
      row = { ...(before ?? { id: newId(), created_at: now }), ...input, updated_at: now } as CoverLetter;
    } else {
      row = await saveCoverLetter(input, id);
    }
    settle((rows) => [row, ...rows.filter((item) => item.id !== row.id)]);
    return row;
  }, [client, isPreview, settle]);

  const remove = useCallback(async (id: string) => {
    if (!isPreview) await deleteCoverLetter(id);
    settle((rows) => rows.filter((item) => item.id !== id));
  }, [isPreview, settle]);

  return {
    letters: query.data ?? [],
    loading: query.isPending,
    failed: query.isError,
    refetch: query.refetch,
    save,
    remove,
  };
}

/** Which saved offers have letters, for Dev jobs: ids only on the live app, the preview cache on /dev-preview. */
export function useCoverLetterLinks(isPreview: boolean): CoverLetterLink[] {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: qk.coverLetterLinks,
    queryFn: isPreview
      ? () => (client.getQueryData<CoverLetter[]>(qk.coverLetters) ?? previewCoverLetters)
        .filter((letter) => letter.saved_position_id)
        .map(({ id, saved_position_id, updated_at }) => ({ id, saved_position_id, updated_at }))
      : fetchCoverLetterLinks,
    staleTime: 60_000,
    // Dev jobs works without letters; a failed read only hides the letter links.
    retry: 1,
  });
  return query.data ?? [];
}

export function useCvVersions(isPreview: boolean) {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: qk.cvVersions,
    queryFn: isPreview ? () => client.getQueryData<CvVersion[]>(qk.cvVersions) ?? previewCvVersions : fetchCvVersions,
    initialData: isPreview ? previewCvVersions : undefined,
    staleTime: isPreview ? Infinity : 60_000,
  });

  const settle = useCallback((change: (rows: CvVersion[]) => CvVersion[]) => {
    client.setQueryData<CvVersion[]>(qk.cvVersions, (rows = []) => change(rows));
    if (!isPreview) void client.invalidateQueries({ queryKey: qk.cvVersions });
  }, [client, isPreview]);

  const save = useCallback(async (input: CvInput, id?: string): Promise<CvVersion> => {
    let row: CvVersion;
    if (isPreview) {
      const before = client.getQueryData<CvVersion[]>(qk.cvVersions)?.find((item) => item.id === id);
      const now = previewTime();
      row = { ...(before ?? { id: newId(), created_at: now }), ...input, updated_at: now } as CvVersion;
    } else {
      row = await saveCvVersion(input, id);
    }
    settle((rows) => [...rows.filter((item) => item.id !== row.id), row]);
    return row;
  }, [client, isPreview, settle]);

  /** A new version with its content. On the preview the row lives only in the cache. */
  const create = useCallback(async (input: CvCreateInput): Promise<CvVersion> => {
    let row: CvVersion;
    if (isPreview) {
      if (input.content !== null && !readCvContent(input.content).ok) throw new CvInvalidContent();
      const now = previewTime();
      row = { id: newId(), created_at: now, updated_at: now, ...input };
    } else {
      row = await createCvVersion(input);
    }
    settle((rows) => [...rows.filter((item) => item.id !== row.id), row]);
    return row;
  }, [isPreview, settle]);

  /**
   * Saves the CV of a version, only when the row still has `expectedUpdatedAt` (null overwrites). On the preview the
   * cache row stands in for the database, so the conflict check works there too.
   */
  const saveContent = useCallback(async (id: string, content: CvContent, expectedUpdatedAt: string | null): Promise<CvVersion> => {
    let row: CvVersion;
    if (isPreview) {
      if (!readCvContent(content).ok) throw new CvInvalidContent();
      const before = client.getQueryData<CvVersion[]>(qk.cvVersions)?.find((item) => item.id === id);
      if (!before || (expectedUpdatedAt !== null && before.updated_at !== expectedUpdatedAt)) throw new CvSaveConflict();
      // Strictly later than the loaded stamp, also when two saves land in the same millisecond.
      const now = new Date(Math.max(Date.now(), Date.parse(before.updated_at) + 1)).toISOString();
      row = { ...before, content: structuredClone(content), updated_at: now };
    } else {
      row = await saveCvContent(id, content, expectedUpdatedAt);
    }
    settle((rows) => rows.map((item) => (item.id === row.id ? row : item)));
    return row;
  }, [client, isPreview, settle]);

  const remove = useCallback(async (id: string) => {
    if (!isPreview) await deleteCvVersion(id);
    settle((rows) => rows.filter((item) => item.id !== id));
  }, [isPreview, settle]);

  return {
    versions: query.data ?? [],
    loading: query.isPending,
    failed: query.isError,
    refetch: query.refetch,
    save,
    create,
    saveContent,
    remove,
  };
}
