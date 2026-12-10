/**
 * Filter data from IndiaMART's public search response (the same request as product
 * search). Everything here is read from that response: price ranges, cities with
 * listing counts, business types, supplier credentials, related categories and the
 * category's spec attributes (ISQ). Nothing is invented; a group the response does
 * not contain is simply absent. The MCAT configuration is not used.
 */

export type FilterKind =
  | "price"
  | "spec"
  | "city"
  | "business"
  | "credential"
  | "turnover"
  | "gst-years"
  | "category"
  /** Only in designs: a filter other sites offer that IndiaMART search has no data for. */
  | "suggested";

export interface FilterOption {
  label: string;
  /** Number of listings, when IndiaMART reports it (cities). */
  count?: number;
  /** IndiaMART's picture for the option (related categories), when it has one. */
  image?: string;
}

export interface FilterGroup {
  id: string;
  kind: FilterKind;
  label: string;
  options: FilterOption[];
  /** Spec groups: IndiaMART asks buyers this attribute in enquiries (buyer ISQ). */
  buyerAsked?: boolean;
  /** Spec groups: how many of the returned listings state this attribute. */
  listingsWithSpec?: number;
  /** Suggested groups: benchmarked sites that offer this filter. */
  suggestedBy?: string[];
  /** From IndiaMART's response but not shown on today's page (category ISQ list, price data). */
  notOnPage?: boolean;
}

export interface SearchFilters {
  query: string;
  /** Total matching listings IndiaMART reported. */
  totalResults?: number | undefined;
  /** Category IndiaMART matched the search to, as named in the response. */
  categoryName: string;
  /** IndiaMART's top-level category group for the search (catname_top), e.g. "Building Materials". */
  topCategory: string;
  /** Unit of the price ranges, e.g. "Piece" or "Kg". */
  priceUnit: string;
  /** Listings returned on the first page (used for spec coverage). */
  listingCount: number;
  groups: FilterGroup[];
  /** Price distribution per unit, as IndiaMART's price filter draws it (histogram). */
  priceHistograms: PriceHistogram[];
  /** What today's m.indiamart.com search page shows above the listings for this search. */
  current: CurrentFilterArea;
}

/**
 * The filter area today's m.indiamart.com mobile search page renders, decided by the
 * same response fields im-lite's SearchList1 / UnifiedFilter use (Nov 2026):
 * row 1 cities (Near Me + All India selected), row 2 related categories (first
 * selected; hidden if only the query itself), then ONE of: inline ISQ dropdown chips
 * (`subcat_filters.isqs`), the inline price histogram (category id in
 * PRICE_INLINE_CATIDS), or nothing; plus the "Showing results for" strip
 * (`query_breakup` hero_query).
 */
export interface CurrentFilterArea {
  cities: string[];
  categories: string[];
  /** Small picture for each category (desktop shows them in the chips); "" when none. */
  categoryImages: string[];
  showCategoryRow: boolean;
  /** Inline ISQ dropdown chips, in response order. */
  inlineIsqs: { name: string; options: string[] }[];
  /** A "Price ▾" chip leads the ISQ chips (a raw price unit with buckets exists). */
  priceChip: boolean;
  /** The inline "Filter Price" histogram block is shown. */
  priceInline: boolean;
  /** "Showing results for" strip: the hero query and other removable parts. */
  heroQuery: { hero: string; others: string[] } | null;
  /** Category id IndiaMART used for the decision (catidSrch). */
  catid: string;
  /** MCAT id of the search's topmost category (picks the listing card layout). */
  topmostMcatId: string;
  /** IndiaMART's newer attribute filter UI replaces the area; not modelled. */
  attrFiltersUi: boolean;
}

/** im-lite src/modules/UnifiedFilter/utils/priceInline.js — categories with the inline price graph. */
export const PRICE_INLINE_CATIDS = ["178"];
const MAX_CURRENT_CATEGORIES = 20;

export interface PriceHistogram {
  unit: string;
  productCount: number;
  min: number;
  max: number;
  /** Listing counts in equal-width price buckets, low to high. */
  buckets: number[];
}

const MAX_OPTIONS = 15;
const MAX_SPEC_GROUPS = 8;
const MAX_CITIES = 15;
const MAX_CATEGORIES = 12;

/** ISQ entries that are enquiry fields, not product attributes. */
const NOT_A_FILTER = /^(quantity|quantity unit|i am interested in)$/i;
const EMPTY_OPTION = /^(none|other|others|na|n\/a|-)$/i;

const str = (v: unknown) =>
  typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "";

const decode = (s: string) =>
  s
    .replace(/&#(\d{1,6});/g, (m, n: string) => {
      const code = Number(n);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : m;
    })
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();

const clean = (v: unknown, max = 80) => decode(str(v)).slice(0, max);

/** https image URL; IndiaMART's CDN (imimg.com) http links are served over https too. */
const imageUrl = (v: unknown) => {
  const u = str(v).replace(/^http:\/\/(([a-z0-9-]+\.)*imimg\.com\/)/i, "https://$1");
  return /^https:\/\//i.test(u) ? u : "";
};

function uniqueOptions(labels: string[], limit = MAX_OPTIONS): FilterOption[] {
  const seen = new Set<string>();
  const out: FilterOption[] = [];
  for (const label of labels) {
    const key = label.toLowerCase();
    if (!label || EMPTY_OPTION.test(label) || seen.has(key)) continue;
    seen.add(key);
    out.push({ label });
    if (out.length >= limit) break;
  }
  return out;
}

const records = (v: unknown): Record<string, unknown>[] =>
  Array.isArray(v)
    ? v.filter((x): x is Record<string, unknown> => typeof x === "object" && x !== null)
    : [];

const MAX_UNITS = 4;

/** `price_filter_data`: raw-price units with min, max and buckets (50 preferred, as im-lite). */
function priceHistograms(body: Record<string, unknown>): PriceHistogram[] {
  const out: PriceHistogram[] = [];
  for (const row of records(body["price_filter_data"])) {
    const unit = clean(row["unit"], 20);
    const min = Number(row["minPrice"]);
    const max = Number(row["maxPrice"]);
    const productCount = Number(row["productCount"]);
    if (str(row["priceSource"]) === "std") continue;
    const raw = records(row["buckets50"]).length > 0 ? row["buckets50"] : row["buckets20"];
    const buckets = records(raw).map((b) => Number(b["c"]));
    if (!unit || !Number.isFinite(min) || !Number.isFinite(max) || max <= min) continue;
    if (buckets.length === 0 || buckets.some((c) => !Number.isInteger(c) || c < 0)) continue;
    out.push({
      unit,
      min,
      max,
      productCount: Number.isInteger(productCount) && productCount > 0 ? productCount : 0,
      buckets,
    });
    if (out.length >= MAX_UNITS) break;
  }
  return out;
}

function priceGroup(body: Record<string, unknown>): { group: FilterGroup | null; unit: string } {
  const data = body["priceData"] as { filters?: unknown } | null | undefined;
  const rows = records(data?.filters).sort(
    (a, b) => (Number(a["order"]) || 0) - (Number(b["order"]) || 0),
  );
  const unit = rows.map((r) => clean(r["unit"], 20)).find(Boolean) ?? "";
  const options = uniqueOptions(rows.map((r) => clean(r["displayName"])));
  if (options.length === 0) return { group: null, unit };
  return {
    group: { id: "price", kind: "price", label: unit ? `Price (per ${unit})` : "Price", options },
    unit,
  };
}

/** Spec attributes, buyer-asked first, then by how many listings state them. */
function specGroups(body: Record<string, unknown>, listings: Record<string, unknown>[]) {
  const top = body["topmost_mcat"] as { isq?: unknown } | null | undefined;
  const merged = new Map<
    string,
    { label: string; options: string[]; buyerAsked: boolean; index: number }
  >();
  records(top?.isq).forEach((row, index) => {
    const label = clean(row["name"], 60);
    if (!label || NOT_A_FILTER.test(label)) return;
    const options = Array.isArray(row["options"]) ? row["options"].map((o) => clean(o)) : [];
    const key = label.toLowerCase();
    const entry = merged.get(key) ?? { label, options: [], buyerAsked: false, index };
    entry.options.push(...options);
    if (row["is_buyer_isq"] === true) entry.buyerAsked = true;
    merged.set(key, entry);
  });

  // Coverage: listing ISQ rows look like "Screen Size==32 inch".
  const coverage = new Map<string, number>();
  for (const listing of listings) {
    const names = new Set(
      (Array.isArray(listing["isq"]) ? listing["isq"] : [])
        .map((row) => clean(row, 200).split("==")[0]!.trim().toLowerCase())
        .filter(Boolean),
    );
    for (const name of names) coverage.set(name, (coverage.get(name) ?? 0) + 1);
  }

  return [...merged.entries()]
    .map(([key, e]) => ({
      group: {
        id: `spec:${key}`,
        kind: "spec" as const,
        label: e.label,
        options: uniqueOptions(e.options),
        buyerAsked: e.buyerAsked,
        listingsWithSpec: coverage.get(key) ?? 0,
      },
      index: e.index,
    }))
    .filter(({ group }) => group.options.length > 1)
    .sort(
      (a, b) =>
        Number(b.group.buyerAsked) - Number(a.group.buyerAsked) ||
        b.group.listingsWithSpec - a.group.listingsWithSpec ||
        a.index - b.index,
    )
    .slice(0, MAX_SPEC_GROUPS)
    .map(({ group }) => group);
}

/** `city` is a flat list: ["Delhi", "3899", "Mumbai", "1278", …]. */
function cityGroup(body: Record<string, unknown>): FilterGroup | null {
  const flat = Array.isArray(body["city"]) ? body["city"] : [];
  const options: FilterOption[] = [];
  for (let i = 0; i + 1 < flat.length && options.length < MAX_CITIES; i += 2) {
    const label = clean(flat[i], 40);
    const count = Number(str(flat[i + 1]));
    if (!label || /^\d+$/.test(label)) continue;
    options.push(Number.isInteger(count) && count > 0 ? { label, count } : { label });
  }
  return options.length > 0 ? { id: "city", kind: "city", label: "City", options } : null;
}

function simpleGroup(
  id: string,
  kind: FilterKind,
  label: string,
  rows: Record<string, unknown>[],
  field: string,
  limit = MAX_OPTIONS,
): FilterGroup | null {
  const options = uniqueOptions(
    rows.map((r) => clean(r[field])).filter((l) => l.toLowerCase() !== "all"),
    limit,
  );
  return options.length > 0 ? { id, kind, label, options } : null;
}

function currentArea(
  b: Record<string, unknown>,
  query: string,
  hasPrice: boolean,
): CurrentFilterArea {
  const flat = Array.isArray(b["city"]) ? b["city"] : [];
  const cities: string[] = [];
  for (let i = 0; i < flat.length; i += 2) {
    const name = clean(flat[i], 40);
    if (name && !/^\d+$/.test(name)) cities.push(name);
  }
  const seen = new Set<string>();
  const categoryRows = records(b["categoryNames"])
    .map((r) => ({ name: clean(r["name"], 60), image: imageUrl(r["smallimg"]) }))
    .filter((c) => c.name && !seen.has(c.name.toLowerCase()) && (seen.add(c.name.toLowerCase()), true))
    .slice(0, MAX_CURRENT_CATEGORIES);
  const categories = categoryRows.map((c) => c.name);
  const subcat = b["subcat_filters"] as { isqs?: unknown } | null | undefined;
  const inlineIsqs = records(subcat?.isqs)
    .map((r) => ({
      name: clean(r["name"], 60),
      options: (Array.isArray(r["values"]) ? r["values"] : [])
        .map((v) =>
          typeof v === "object" && v !== null
            ? clean(
                (v as Record<string, unknown>)["value"] ??
                  (v as Record<string, unknown>)["label"] ??
                  (v as Record<string, unknown>)["name"],
              )
            : clean(v),
        )
        .filter(Boolean),
    }))
    .filter((r) => r.name);
  const breakup = records(b["query_breakup"]);
  const hero = breakup.find((r) => str(r["attr_name"]) === "hero_query");
  const heroText = hero ? clean(hero["attr_value"]) || clean(hero["matched_text"]) : "";
  const attr = b["Attr_Filters"] as { filters?: unknown } | null | undefined;
  const top = (b["guess"] as { guess?: { topmost_mcat?: { catid?: unknown } } } | null)?.guess;
  const catid = str(b["catidSrch"]) || str(top?.topmost_mcat?.catid);
  return {
    cities,
    categories,
    categoryImages: categoryRows.map((c) => c.image),
    showCategoryRow:
      categories.length > 1 ||
      (categories.length === 1 && categories[0]!.toLowerCase() !== query.trim().toLowerCase()),
    inlineIsqs,
    priceChip: inlineIsqs.length > 0 && hasPrice,
    priceInline: PRICE_INLINE_CATIDS.includes(catid) && hasPrice,
    heroQuery: heroText
      ? {
          hero: heroText,
          others: breakup
            .filter((r) => r !== hero)
            .map((r) => clean(r["attr_value"]) || clean(r["matched_text"]))
            .filter(Boolean),
        }
      : null,
    catid,
    topmostMcatId: str((b["topmost_mcat"] as { id?: unknown } | null | undefined)?.id),
    attrFiltersUi: Array.isArray(attr?.filters) && attr.filters.length > 0,
  };
}

/** Map the search response to filter groups. Unknown shapes give no groups. */
export function mapSearchFilters(body: unknown, query: string): SearchFilters {
  const b = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;
  const listings = records(b["results"]).map(
    (r) => ((r["fields"] as Record<string, unknown> | undefined) ?? r) as Record<string, unknown>,
  );
  const total = Number(b["total_results"]);
  const { group: price, unit } = priceGroup(b);
  const top = b["topmost_mcat"] as { name?: unknown } | null | undefined;
  const credentials = (b["filterData"] as { businessCredentials?: { options?: unknown } } | null)
    ?.businessCredentials?.options;

  const groups = [
    price,
    ...specGroups(b, listings),
    cityGroup(b),
    simpleGroup("business", "business", "Business type", records(b["bizData"]), "NAME"),
    simpleGroup(
      "credential",
      "credential",
      "Business credentials",
      records(credentials),
      "displayName",
    ),
    simpleGroup(
      "turnover",
      "turnover",
      "Annual turnover",
      records(b["annualTurnover"]),
      "displayName",
    ),
    simpleGroup(
      "gst-years",
      "gst-years",
      "GST registered",
      records(b["gstRegistrationYears"]),
      "displayName",
    ),
    simpleGroup(
      "category",
      "category",
      "Related categories",
      records(b["categoryNames"]),
      "name",
      MAX_CATEGORIES,
    ),
  ].filter((g): g is FilterGroup => g !== null);

  const histograms = priceHistograms(b);
  return {
    query: query.slice(0, 120),
    totalResults: Number.isInteger(total) && total >= 0 ? total : undefined,
    categoryName: clean(b["mcatname"]) || clean(top?.name),
    topCategory: clean(b["catname_top"], 160),
    priceUnit: unit,
    listingCount: listings.length,
    groups,
    priceHistograms: histograms,
    current: currentArea(b, query, histograms.length > 0),
  };
}
