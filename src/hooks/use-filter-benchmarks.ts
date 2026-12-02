import { useCallback, useEffect, useState } from "react";
import { categoryKey, parseFilterBenchmarkText } from "@/lib/search/filter-benchmark";
import {
  createSupabaseFilterBenchmarkRemote,
  type FilterBenchmarkRemote,
  type StoredFilterBenchmark,
} from "@/lib/search/filter-benchmark-store";

export type FilterBenchmarkImportResult =
  { ok: true; set: StoredFilterBenchmark; warnings: string[] } | { ok: false; errors: string[] };

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

/**
 * Shared search-filter research (newest per category), loaded once a permitted user
 * is signed in. Imports are fully validated before storing; a failure changes nothing.
 */
export function useFilterBenchmarks(signedIn: boolean, remote?: FilterBenchmarkRemote) {
  const [store] = useState(() => remote ?? createSupabaseFilterBenchmarkRemote());
  const [sets, setSets] = useState<StoredFilterBenchmark[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!store.configured || !signedIn) {
      setSets([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    store
      .listLatest()
      .then(({ sets: loaded, skipped }) => {
        if (cancelled) return;
        setSets(loaded);
        setErrors(skipped);
      })
      .catch((error: unknown) => {
        if (!cancelled) setErrors([`Could not load search filter research: ${message(error)}`]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [store, signedIn]);

  const importText = useCallback(
    async (text: string): Promise<FilterBenchmarkImportResult> => {
      const parsed = parseFilterBenchmarkText(text);
      if (!parsed.ok) return parsed;
      let stored: StoredFilterBenchmark;
      try {
        stored = await store.upload(parsed.file);
      } catch (error) {
        return { ok: false, errors: [`Could not save it: ${message(error)}`] };
      }
      const key = categoryKey(stored.file.category);
      setSets((prev) => [stored, ...prev.filter((s) => categoryKey(s.file.category) !== key)]);
      return { ok: true, set: stored, warnings: parsed.warnings };
    },
    [store],
  );

  return { configured: store.configured, sets, errors, loading, importText };
}
