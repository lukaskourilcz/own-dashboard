"use client";

import { useCallback, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchGrowthChecks, setGrowthCheck } from "@/lib/growth-plan-checks";
import { qk } from "@/lib/queries/keys";

/**
 * The ticked plan tasks, shared by Home and the Growth plans section through one query. A tick shows at once and is
 * rolled back when the write fails. On /dev-preview nothing is read or written; the ticks live in component state.
 */
export function useGrowthChecks(isPreview: boolean) {
  const client = useQueryClient();
  const query = useQuery({ queryKey: qk.growthChecks, queryFn: fetchGrowthChecks, enabled: !isPreview, staleTime: 30_000 });
  const [preview, setPreview] = useState<string[]>([]);
  const [failed, setFailed] = useState(false);
  const mutation = useMutation({
    mutationFn: ({ id, done }: { id: string; done: boolean }) => setGrowthCheck(id, done),
    onMutate: async ({ id, done }) => {
      setFailed(false);
      await client.cancelQueries({ queryKey: qk.growthChecks });
      const before = client.getQueryData<string[]>(qk.growthChecks) ?? [];
      client.setQueryData<string[]>(qk.growthChecks, done ? [...before.filter((item) => item !== id), id] : before.filter((item) => item !== id));
      return { before };
    },
    onError: (_error, _input, context) => { if (context) client.setQueryData(qk.growthChecks, context.before); setFailed(true); },
    onSettled: () => void client.invalidateQueries({ queryKey: qk.growthChecks }),
  });
  const ids = isPreview ? preview : query.data;
  const done = useMemo(() => new Set(ids ?? []), [ids]);
  const mutate = mutation.mutate;
  const toggle = useCallback((id: string, next: boolean) => {
    if (isPreview) setPreview((current) => (next ? [...current.filter((item) => item !== id), id] : current.filter((item) => item !== id)));
    else mutate({ id, done: next });
  }, [isPreview, mutate]);
  return { done, toggle, failed, pending: !isPreview && query.isPending, error: !isPreview && query.isError, refetch: query.refetch };
}
