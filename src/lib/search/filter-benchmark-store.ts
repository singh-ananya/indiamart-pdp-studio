import { getSupabaseClient } from "@/lib/pdp/mcat-config-store";
import { categoryKey, validateFilterBenchmark, type FilterBenchmarkFile } from "./filter-benchmark";

/**
 * Search-filter research files, shared through the Supabase table
 * search_filter_benchmarks (supabase/migrations/*_search_filter_benchmarks.sql).
 * The newest valid file per category is used; rows are validated again on read.
 * No sign-in is needed in Search (user request Dec 2026): anyone can read and add
 * research. The uploader's email (uploaded_by; "anonymous" when not signed in) is
 * readable only by signed-in @indiamart.com users, so it is requested only then
 * (`withUploader`) and is "" otherwise.
 */

export interface StoredFilterBenchmark {
  id: number;
  uploadedBy: string;
  uploadedAt: string;
  file: FilterBenchmarkFile;
}

export interface FilterBenchmarkRemote {
  readonly configured: boolean;
  listLatest(withUploader?: boolean): Promise<{ sets: StoredFilterBenchmark[]; skipped: string[] }>;
  upload(file: FilterBenchmarkFile, withUploader?: boolean): Promise<StoredFilterBenchmark>;
}

interface Row {
  id: number;
  category_key: string;
  category: string;
  data: unknown;
  uploaded_by?: string;
  uploaded_at: string;
}

/**
 * Newest valid row per category (rows newest first). Invalid rows are reported and
 * skipped, so a broken newer row never hides the last good research.
 */
export function newestValidPerCategory(rows: Row[]): {
  sets: StoredFilterBenchmark[];
  skipped: string[];
} {
  const seen = new Set<string>();
  const sets: StoredFilterBenchmark[] = [];
  const skipped: string[] = [];
  for (const row of rows) {
    if (seen.has(row.category_key)) continue;
    const parsed = validateFilterBenchmark(row.data);
    if (parsed.ok) {
      seen.add(row.category_key);
      sets.push({
        id: row.id,
        uploadedBy: row.uploaded_by ?? "",
        uploadedAt: row.uploaded_at,
        file: parsed.file,
      });
    } else {
      skipped.push(
        `Saved filter research for ${row.category} (#${row.id}) no longer passes validation and is skipped: ${parsed.errors[0]}.`,
      );
    }
  }
  return { sets, skipped };
}

const COLUMNS = "id, category_key, category, data, uploaded_by, uploaded_at";
/** Columns anyone may read (migration *_search_filter_benchmarks_public_read.sql). */
const PUBLIC_COLUMNS = "id, category_key, category, data, uploaded_at";

export function createSupabaseFilterBenchmarkRemote(): FilterBenchmarkRemote {
  const supabase = getSupabaseClient();
  const required = () => {
    if (!supabase) throw new Error("Supabase is not configured for this build");
    return supabase;
  };
  return {
    configured: supabase !== null,
    async listLatest(withUploader = true) {
      const { data, error } = await required()
        .from("search_filter_benchmarks")
        .select(withUploader ? COLUMNS : PUBLIC_COLUMNS)
        .order("uploaded_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(200)
        .returns<Row[]>();
      if (error) throw new Error(error.message);
      return newestValidPerCategory(data ?? []);
    },
    async upload(file, withUploader = true) {
      const { data, error } = await required()
        .from("search_filter_benchmarks")
        .insert({
          category_key: categoryKey(file.category),
          category: file.category,
          entry_count: file.entries.length,
          data: file,
        })
        .select(withUploader ? COLUMNS : PUBLIC_COLUMNS)
        .single<Row>();
      if (error) throw new Error(error.message);
      return { id: data!.id, uploadedBy: data!.uploaded_by ?? "", uploadedAt: data!.uploaded_at, file };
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
    async listLatest(withUploader = true) {
      const seen = new Set<string>();
      const sets = [...rows]
        .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt) || b.id - a.id)
        .filter((s) => {
          const key = categoryKey(s.file.category);
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        })
        .map((s) => (withUploader ? s : { ...s, uploadedBy: "" }));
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
