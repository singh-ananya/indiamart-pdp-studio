import { z } from "zod";
import { isIndiaMartUrl } from "@/lib/pdp/benchmark";
import { formatIssues } from "@/lib/pdp/schema";
import type { FilterKind } from "@/lib/indiamart/search-filters";

/**
 * Search-filter benchmark research: real search / category / listing pages of other
 * e-commerce and B2B sites, with the filters observed on each and quoted evidence.
 * Same rules as the PDP benchmark: IndiaMART pages are never benchmarks, pages that
 * could not be read are kept as "not-inspected" with the reason, nothing is invented.
 */

export const FILTER_BENCHMARK_APP = "pdp-genie-search-filter-benchmark";
export const MAX_FILTER_BENCHMARK_BYTES = 1_000_000;

/**
 * Filter patterns that can be seen in a listing page's text. `kind` is the IndiaMART
 * search filter group that carries it, or null when IndiaMART's search response has
 * no data for it (shown only as a suggested filter, never with invented options).
 */
export const FILTER_PATTERNS = {
  "price-filter": { label: "Price range filter", kind: "price" },
  "price-min-max": { label: "Min / max price input or slider", kind: "price" },
  "spec-filters": { label: "Attribute filters (material, size, grade…)", kind: "spec" },
  "brand-filter": { label: "Brand filter", kind: "spec" },
  "location-filter": { label: "Supplier location / city filter", kind: "city" },
  "business-type": { label: "Supplier type filter (manufacturer, trader…)", kind: "business" },
  "verified-supplier": { label: "Verified / trusted supplier filter", kind: "credential" },
  "category-refine": { label: "Related or sub-category links to narrow", kind: "category" },
  "moq-filter": { label: "Minimum order quantity filter", kind: null },
  "rating-filter": { label: "Rating filter", kind: null },
  "availability-filter": { label: "In stock / ready to ship / delivery filter", kind: null },
  "discount-filter": { label: "Discount or offer filter", kind: null },
  "sort-options": { label: "Sort options (price, relevance, newest…)", kind: null },
} as const satisfies Record<string, { label: string; kind: FilterKind | null }>;

export type FilterPatternId = keyof typeof FILTER_PATTERNS;
export const FILTER_PATTERN_IDS = Object.keys(FILTER_PATTERNS) as FilterPatternId[];

const httpUrl = z
  .string()
  .trim()
  .url("must be a valid URL")
  .refine((u) => /^https?:\/\//i.test(u), "must start with http:// or https://");
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}/, "must be a date like 2026-11-19");
const text = z.string().trim().min(1, "cannot be empty");

const ObservationSchema = z.object({
  pattern: z.enum([...(FILTER_PATTERN_IDS as [FilterPatternId, ...FilterPatternId[]]), "other"], {
    errorMap: () => ({ message: `must be one of: ${FILTER_PATTERN_IDS.join(", ")}, other` }),
  }),
  note: text,
  evidence: text,
});

const EntrySchema = z.discriminatedUnion("status", [
  z.object({
    site: text,
    type: z.enum(["b2b", "ecommerce"]),
    url: httpUrl,
    status: z.literal("inspected"),
    inspectedAt: isoDate,
    observations: z
      .array(ObservationSchema)
      .min(1, "an inspected page needs at least one observation"),
    applicability: text,
    /** The web search that found this page (in-app research). */
    foundBy: z.string().trim().min(1).optional(),
    /** Why this page is a relevant benchmark — an AI note, shown as such. */
    relevance: z.string().trim().min(1).optional(),
  }),
  z.object({
    site: text,
    type: z.enum(["b2b", "ecommerce", "unknown"]),
    url: httpUrl,
    status: z.literal("not-inspected"),
    reason: text,
    foundBy: z.string().trim().min(1).optional(),
  }),
]);

const FileSchema = z.object({
  app: z.literal(FILTER_BENCHMARK_APP, {
    errorMap: () => ({
      message: `must be "${FILTER_BENCHMARK_APP}" — is this a search filter benchmark file?`,
    }),
  }),
  version: z.literal(1, { errorMap: () => ({ message: "unsupported file version" }) }),
  /** The category / search term the research is for, e.g. "Limestone". */
  category: text,
  /** Competitor websites the research was limited to (in-app research). */
  competitors: z.array(z.string().trim().min(1)).max(50).optional(),
  /** The category group whose benchmark websites (`competitors`) were researched. */
  group: z
    .object({
      id: text,
      label: text,
      kind: z.enum(["B2B", "E-commerce", "Mixed", "Listings"]),
    })
    .optional(),
  researchedAt: isoDate,
  method: text,
  /**
   * The keyword's top websites, in the order the search model's web search ranked them
   * (URLs from its url_citation annotations only; IndiaMART excluded).
   */
  topSites: z
    .array(
      z.object({
        rank: z.number().int().min(1),
        site: text,
        url: httpUrl,
        foundBy: text,
      }),
    )
    .max(20)
    .optional(),
  /** The model whose web search found `topSites`. */
  topSitesModel: z.string().trim().min(1).optional(),
  entries: z.array(EntrySchema).min(1, "needs at least one entry").max(50, "at most 50 entries"),
  /** "Generate 5 AI Designs" result, saved with the research so it shows again without a key. */
  aiDesign: z
    .object({
      model: text,
      generatedAt: isoDate,
      designs: z.array(z.record(z.unknown())).min(1).max(12),
      corrections: z.array(z.string()).max(60),
      /** The models that designed (each design names its own in "madeBy"). */
      models: z.array(text).max(5).optional(),
      /** The one design the recommendation model picked, with its reasons. */
      recommendation: z
        .object({
          model: text,
          id: text,
          name: text,
          reasons: z.array(text).min(1).max(5),
        })
        .optional(),
    })
    .optional(),
  /** Screenshot readings from an earlier version of the research; kept so those files stay valid, not used. */
  uiCaptures: z.array(z.unknown()).max(50).optional(),
});

export type FilterBenchmarkFile = z.output<typeof FileSchema>;
export type FilterBenchmarkEntry = FilterBenchmarkFile["entries"][number];
export type InspectedFilterEntry = Extract<FilterBenchmarkEntry, { status: "inspected" }>;

export type FilterBenchmarkParse =
  { ok: true; file: FilterBenchmarkFile; warnings: string[] } | { ok: false; errors: string[] };

const urlKey = (url: string) =>
  url
    .replace(/[#?].*$/, "")
    .replace(/\/$/, "")
    .toLowerCase();

export const categoryKey = (category: string) => category.trim().replace(/\s+/g, " ").toLowerCase();

export function validateFilterBenchmark(raw: unknown): FilterBenchmarkParse {
  const result = FileSchema.safeParse(raw);
  if (!result.success) return { ok: false, errors: formatIssues(result.error) };
  const file = result.data;

  const seen = new Set<string>();
  const duplicates = file.entries
    .map((e) => urlKey(e.url))
    .filter((u) => (seen.has(u) ? true : (seen.add(u), false)));
  if (duplicates.length > 0) {
    return { ok: false, errors: duplicates.map((u) => `entries: duplicate URL ${u}`) };
  }
  const own = [...file.entries, ...(file.topSites ?? [])].filter((e) => isIndiaMartUrl(e.url));
  if (own.length > 0) {
    return {
      ok: false,
      errors: own.map(
        (e) => `entries: ${e.url} is an IndiaMART page — benchmarks must come from other sites`,
      ),
    };
  }
  const warnings: string[] = [];
  const inspected = file.entries.filter((e) => e.status === "inspected").length;
  if (file.entries.length < 20)
    warnings.push(`${file.entries.length} pages listed; the brief asks for 20.`);
  if (inspected < file.entries.length) {
    warnings.push(`${file.entries.length - inspected} page(s) could not be inspected.`);
  }
  return { ok: true, file, warnings };
}

export function parseFilterBenchmarkText(value: string): FilterBenchmarkParse {
  if (new Blob([value]).size > MAX_FILTER_BENCHMARK_BYTES) {
    return { ok: false, errors: ["File is larger than 1 MB"] };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch (error) {
    return {
      ok: false,
      errors: [`Not valid JSON: ${error instanceof Error ? error.message : "parse error"}`],
    };
  }
  return validateFilterBenchmark(parsed);
}

export function inspectedFilterEntries(file: FilterBenchmarkFile | null): InspectedFilterEntry[] {
  return file
    ? file.entries.filter((e): e is InspectedFilterEntry => e.status === "inspected")
    : [];
}

export interface FilterPatternCount {
  pattern: FilterPatternId;
  /** Sites (inspected pages) where the pattern was observed, once per page. */
  sites: string[];
}

/** How many inspected pages show each filter pattern, most common first. */
export function countFilterPatterns(file: FilterBenchmarkFile | null): FilterPatternCount[] {
  const bySite = new Map<FilterPatternId, string[]>();
  for (const entry of inspectedFilterEntries(file)) {
    const onPage = new Set(
      entry.observations.map((o) => o.pattern).filter((p): p is FilterPatternId => p !== "other"),
    );
    for (const p of onPage) bySite.set(p, [...(bySite.get(p) ?? []), entry.site]);
  }
  return [...bySite]
    .map(([pattern, sites]) => ({ pattern, sites }))
    .sort(
      (a, b) =>
        b.sites.length - a.sites.length ||
        FILTER_PATTERN_IDS.indexOf(a.pattern) - FILTER_PATTERN_IDS.indexOf(b.pattern),
    );
}
