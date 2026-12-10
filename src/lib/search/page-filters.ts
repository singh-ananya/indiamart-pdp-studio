import type { FilterGroup, FilterKind, SearchFilters } from "@/lib/indiamart/search-filters";
import type { FilterPatternId } from "./filter-benchmark";

/**
 * IndiaMART's search page has four filter types, and designs are built around these
 * only — never a sort option, supplier switches or filters IndiaMART does not show:
 *
 *   City     — most important
 *   ISQ      — most important (the spec chips the page shows)
 *   Price    — medium
 *   Related  — low (related categories)
 *
 * Each type comes from what today's m.indiamart.com page shows for the keyword (the
 * same fields and im-lite rules as "Current IndiaMART"), else from the rest of
 * IndiaMART's own response for it — see `pageFilterGroups`.
 */

export type PageFilterType = "city" | "isq" | "price" | "related";
export type Importance = "high" | "medium" | "low";

export const PAGE_FILTER_TYPES: Record<
  PageFilterType,
  { label: string; importance: Importance; kind: FilterKind; patterns: FilterPatternId[] }
> = {
  city: { label: "City", importance: "high", kind: "city", patterns: ["location-filter"] },
  isq: {
    label: "ISQ (product specs)",
    importance: "high",
    kind: "spec",
    patterns: ["spec-filters", "brand-filter"],
  },
  price: {
    label: "Price",
    importance: "medium",
    kind: "price",
    patterns: ["price-filter", "price-min-max"],
  },
  related: {
    label: "Related categories",
    importance: "low",
    kind: "category",
    patterns: ["category-refine"],
  },
};

/** Most important first. */
export const PAGE_FILTER_ORDER: PageFilterType[] = ["city", "isq", "price", "related"];

/** The benchmark filter patterns that match IndiaMART's four filter types. */
export const PAGE_FILTER_PATTERNS: FilterPatternId[] = PAGE_FILTER_ORDER.flatMap(
  (t) => PAGE_FILTER_TYPES[t].patterns,
);

export const typeOfKind = (kind: FilterKind): PageFilterType | null =>
  PAGE_FILTER_ORDER.find((t) => PAGE_FILTER_TYPES[t].kind === kind) ?? null;

export const typeOfPattern = (pattern: string): PageFilterType | null =>
  PAGE_FILTER_ORDER.find((t) => (PAGE_FILTER_TYPES[t].patterns as string[]).includes(pattern)) ??
  null;

/** At most this many ISQ filters in a design. */
const MAX_ISQS = 6;

/**
 * IndiaMART's filters for this keyword, most important first. Each type comes from what
 * today's page shows; when the page does not show it, from the rest of IndiaMART's
 * response for the keyword (the user's choice, Dec 2026): ISQ from the category's ISQ
 * list (buyer-asked first), price from IndiaMART's price ranges / histogram. Those
 * groups are marked `notOnPage`. Nothing else is ever used.
 */
export function pageFilterGroups(filters: SearchFilters): FilterGroup[] {
  const cur = filters.current;
  const out: FilterGroup[] = [];

  const city = filters.groups.find((g) => g.kind === "city");
  if (city) out.push(city);
  else if (cur.cities.length > 0) {
    out.push({
      id: "city",
      kind: "city",
      label: "City",
      options: cur.cities.map((label) => ({ label })),
    });
  }

  const seen = new Set<string>();
  for (const isq of cur.inlineIsqs) {
    const key = isq.name.toLowerCase();
    if (seen.has(key) || seen.size >= MAX_ISQS) continue;
    seen.add(key);
    out.push({
      id: `isq:${key}`,
      kind: "spec",
      label: isq.name,
      options: [...new Set(isq.options)].map((label) => ({ label })),
    });
  }
  if (seen.size === 0) {
    for (const g of filters.groups.filter((g) => g.kind === "spec").slice(0, MAX_ISQS)) {
      out.push({ ...g, notOnPage: true });
    }
  }

  const price = filters.groups.find((g) => g.kind === "price");
  const unit = filters.priceHistograms[0]?.unit ?? filters.priceUnit;
  if (price || filters.priceHistograms.length > 0) {
    out.push({
      ...(price ?? {
        id: "price",
        kind: "price" as const,
        label: unit ? `Price (per ${unit})` : "Price",
        options: [],
      }),
      ...(cur.priceChip || cur.priceInline ? {} : { notOnPage: true }),
    });
  }

  // Related categories only when the page shows that row (hidden, it only repeats the query).
  if (cur.showCategoryRow && cur.categories.length > 0) {
    out.push({
      id: "category",
      kind: "category",
      label: "Related categories",
      options: cur.categories.map((label, i) => {
        const image = cur.categoryImages[i];
        return image ? { label, image } : { label };
      }),
    });
  }
  return out;
}

/**
 * Which of the four types IndiaMART has for this keyword (`present`), which of those
 * today's page does not show (`notOnPage`), and which have no data at all (`missing`).
 */
export function pageFilterTypes(filters: SearchFilters): {
  present: PageFilterType[];
  notOnPage: PageFilterType[];
  missing: PageFilterType[];
} {
  const groups = pageFilterGroups(filters);
  const present = PAGE_FILTER_ORDER.filter((t) =>
    groups.some((g) => g.kind === PAGE_FILTER_TYPES[t].kind),
  );
  const notOnPage = present.filter((t) =>
    groups.filter((g) => g.kind === PAGE_FILTER_TYPES[t].kind).every((g) => g.notOnPage),
  );
  return { present, notOnPage, missing: PAGE_FILTER_ORDER.filter((t) => !present.includes(t)) };
}
