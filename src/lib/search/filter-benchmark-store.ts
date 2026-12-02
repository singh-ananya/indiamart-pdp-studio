import { getSupabaseClient } from "@/lib/pdp/mcat-config-store";
import { categoryKey, validateFilterBenchmark, type FilterBenchmarkFile } from "./filter-benchmark";

/**
 * Search-filter research files, shared through the Supabase table
 * search_filter_benchmarks (supabase/migrations/*_search_filter_benchmarks.sql).
 * The newest valid file per category is used; rows are validated again on read.
 */

export interface StoredFilterBenchmark {
  id: number;
  uploadedBy: string;
  uploadedAt: string;
  file: FilterBenchmarkFile;
}

export interface FilterBenchmarkRemote {
  readonly configured: boolean;
  listLatest(): Promise<{ sets: StoredFilterBenchmark[]; skipped: string[] }>;
  upload(file: FilterBenchmarkFile): Promise<StoredFilterBenchmark>;
}

interface Row {
  id: number;
  category_key: string;
  category: string;
  data: unknown;
  uploaded_by: string;
  uploaded_at: string;
}

/** Newest row per category only (rows newest first); an invalid newest row is reported. */
export function newestValidPerCategory(rows: Row[]): {
  sets: StoredFilterBenchmark[];
  skipped: string[];
} {
  const seen = new Set<string>();
  const sets: StoredFilterBenchmark[] = [];
  const skipped: string[] = [];
  for (const row of rows) {
    if (seen.has(row.category_key)) continue;
    seen.add(row.category_key);
    const parsed = validateFilterBenchmark(row.data);
    if (parsed.ok) {
      sets.push({
        id: row.id,
        uploadedBy: row.uploaded_by,
        uploadedAt: row.uploaded_at,
        file: parsed.file,
      });
    } else {
      skipped.push(
        `Saved filter research for ${row.category} (#${row.id}) no longer passes validation and is hidden: ${parsed.errors[0]}.`,
      );
    }
  }
  return { sets, skipped };
}

const COLUMNS = "id, category_key, category, data, uploaded_by, uploaded_at";

export function createSupabaseFilterBenchmarkRemote(): FilterBenchmarkRemote {
  const supabase = getSupabaseClient();
  const required = () => {
    if (!supabase) throw new Error("Supabase is not configured for this build");
    return supabase;
  };
  return {
    configured: supabase !== null,
    async listLatest() {
      const { data, error } = await required()
        .from("search_filter_benchmarks")
        .select(COLUMNS)
        .order("uploaded_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(200)
        .returns<Row[]>();
      if (error) throw new Error(error.message);
      return newestValidPerCategory(data ?? []);
    },
    async upload(file) {
      const { data, error } = await required()
        .from("search_filter_benchmarks")
        .insert({
          category_key: categoryKey(file.category),
          category: file.category,
          entry_count: file.entries.length,
          data: file,
        })
        .select(COLUMNS)
        .single<Row>();
      if (error) throw new Error(error.message);
      return { id: data!.id, uploadedBy: data!.uploaded_by, uploadedAt: data!.uploaded_at, file };
    },
  };
}

/** In-memory version for tests. */
export function createMemoryFilterBenchmarkRemote(
  options: { sets?: StoredFilterBenchmark[]; failUpload?: boolean } = {},
) {
  let rows = [...(options.sets ?? [])];
  return {
    configured: true,
    get rows() {
      return rows;
    },
    async listLatest() {
      const seen = new Set<string>();
      const sets = [...rows]
        .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt) || b.id - a.id)
        .filter((s) => {
          const key = categoryKey(s.file.category);
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        });
      return { sets, skipped: [] as string[] };
    },
    async upload(file: FilterBenchmarkFile) {
      if (options.failUpload) throw new Error("permission denied");
      const set: StoredFilterBenchmark = {
        id: rows.length + 1,
        uploadedBy: "tester@indiamart.com",
        uploadedAt: new Date(Date.UTC(2026, 10, 19, 12, rows.length)).toISOString(),
        file,
      };
      rows = [...rows, set];
      return set;
    },
  };
}
