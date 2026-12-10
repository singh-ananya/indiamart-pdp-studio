import type { FilterGroup, FilterKind, SearchFilters } from "@/lib/indiamart/search-filters";
import {
  countFilterPatterns,
  FILTER_PATTERNS,
  inspectedFilterEntries,
  type FilterBenchmarkFile,
  type FilterPatternId,
} from "./filter-benchmark";
import {
  PAGE_FILTER_PATTERNS,
  PAGE_FILTER_TYPES,
  pageFilterGroups,
  pageFilterTypes,
  typeOfKind,
  typeOfPattern,
  type PageFilterType,
} from "./page-filters";
import type { UiComponent, UiDevice, UiOpenView, UiPlacement } from "./ui-vocabulary";
import {
  bareDomain,
  COMPETITOR_LAYOUTS,
  isKeywordSite,
  sameSite,
  type LayoutSource,
} from "./competitor-layouts";

/**
 * Six search filter designs for every keyword (one with the filters open), each with a
 * mobile and a desktop layout taken from a real competitor screenshot
 * (`competitor-layouts.ts`), built around IndiaMART's four filter types only
 * — City and ISQ (most important), Price (medium), Related categories (low) — and only
 * those today's IndiaMART page shows for the keyword (`page-filters.ts`). No sort
 * option, no supplier switches, no filters IndiaMART does not show.
 *
 * Each design is also benchmarked against the competitor websites the research found
 * for the keyword: it lists the sites that offer the filters it uses, with the quotes
 * that show them. The MCAT configuration is not used. Ids and names are stable.
 */

/** Selected options, keyed `${groupId}|${label}`. Preview-only; nothing is re-searched. */
export type FilterSelection = ReadonlySet<string>;
export const selectionKey = (group: FilterGroup, label: string) => `${group.id}|${label}`;

export type FilterConceptId =
  "all-open" | "picture-circles" | "category-cards" | "two-row-chips" | "filter-bar" | "bottom-bar";

/** Every design should be referred from at least this many benchmarked websites. */
export const MIN_REFERENCES = 5;

/** A competitor page a design is taken from, with the quotes for the filters it uses. */
export interface ConceptReference {
  site: string;
  url: string;
  type: "b2b" | "ecommerce";
  evidence: { pattern: FilterPatternId; label: string; quote: string }[];
  /** The web search that found the page. */
  foundBy?: string | undefined;
  /** AI note on why the page is a relevant benchmark (shown labelled as such). */
  relevance?: string | undefined;
}

export interface FilterConcept {
  /** A fixed design id, or "ai-1"…"ai-5" for AI designs. */
  id: string;
  /** Fixed strategy, or designed by the AI from the benchmark. */
  source: "fixed" | "ai";
  name: string;
  summary: string;
  /** How it looks on this device. */
  layout: string;
  placement: UiPlacement;
  openView: UiOpenView;
  components: UiComponent[];
  /** The page's filter groups in this design's order. */
  groups: FilterGroup[];
  /** Filter shown as tiles (Visual Spec Picker). */
  lead: FilterGroup | null;
  /** Second filter, as a segmented control (Visual Spec Picker). */
  second: FilterGroup | null;
  rationale: string[];
  /** Competitor websites this design is taken from (empty without research). */
  references: ConceptReference[];
  /** AI designs: the researched competitor website whose filter UI the idea is taken from. */
  inspiredBy?: UiInspiration | undefined;
  /** The competitor layout (from a real screenshot) this device's layout is taken from. */
  layoutSource?: LayoutSource | undefined;
  /** AI designs: the model that designed it. */
  madeBy?: string | undefined;
}

/**
 * The competitor whose filter UI an AI design takes its idea from. `site`/`url` are a
 * researched page (checked); `idea` is the model's description of that site's filter UI
 * from its own knowledge — not checked on the page, and shown labelled as such.
 */
export interface UiInspiration {
  site: string;
  url: string;
  idea: string;
}

export interface DeviceLayout {
  layout: string;
  placement: UiPlacement;
  openView: UiOpenView;
  components: UiComponent[];
}

interface ConceptSpec {
  name: string;
  summary: string;
  mobile: DeviceLayout;
  desktop: DeviceLayout;
  /** Filter patterns this design is built on; null = all four filter types. */
  patterns: FilterPatternId[] | null;
  /** Filter types in this design's order. */
  order: PageFilterType[];
  /** The competitor layouts (real screenshots) each device's layout is taken from. */
  layoutFrom?:
    { mobile?: LayoutSource | undefined; desktop?: LayoutSource | undefined } | undefined;
}

/** Any design, fixed or AI: what `conceptFromSpec` turns into a previewable concept. */
export interface DesignSpec extends ConceptSpec {
  id: string;
  source: "fixed" | "ai";
  /** AI designs: IndiaMART group labels in the order to show them (wins over `order`). */
  groupOrder?: string[] | undefined;
  /** AI designs: the model's reasons, shown first in the rationale. */
  reasons?: string[] | undefined;
  /** AI designs: the competitor website the UI idea is taken from. */
  inspiredBy?: UiInspiration | undefined;
  /** AI designs: the model that designed it. */
  madeBy?: string | undefined;
}

/** The six fixed designs as specs (also used to fill in when the AI gives fewer). */
export function fixedSpecs(): DesignSpec[] {
  return FILTER_CONCEPT_IDS.map((id) => ({ id, source: "fixed", ...SPECS[id] }));
}

/** The fixed Filters Open design (most important filters visible, no tap to open). */
export function allOpenSpec(): DesignSpec {
  return { id: "all-open", source: "fixed", ...SPECS["all-open"] };
}

/** Rows kept open: City, the top two ISQs and Price (IndiaMART's importance). */
export function openRowGroups(groups: FilterGroup[]): { open: FilterGroup[]; more: FilterGroup[] } {
  const quota: Partial<Record<FilterGroup["kind"], number>> = { city: 1, spec: 2, price: 1 };
  const used: Partial<Record<FilterGroup["kind"], number>> = {};
  const open: FilterGroup[] = [];
  const more: FilterGroup[] = [];
  for (const g of groups) {
    const n = used[g.kind] ?? 0;
    if (n < (quota[g.kind] ?? 0)) {
      used[g.kind] = n + 1;
      open.push(g);
    } else more.push(g);
  }
  return { open, more };
}

/** A design that shows filters open (no tap needed to see the options). */
export const isAllOpen = (spec: { mobile: DeviceLayout }) =>
  spec.mobile.components.includes("open-rows");

const IMPORTANCE_ORDER: PageFilterType[] = ["city", "isq", "price", "related"];

const SPECS: Record<FilterConceptId, ConceptSpec> = {
  "all-open": {
    name: "Filters Open",
    summary:
      "The most important filters are open above the listings — City (led by Near Me and All India), the top two ISQs and Price, each as one compact line of tappable options, the way TradeIndia and ExportersIndia show cities and categories. The rest are one tap away under More filters.",
    mobile: {
      layout:
        "One sideways-scrolling line per filter: City with Near Me and All India, two ISQs, Price; then a More filters chip.",
      placement: "inline-panel",
      openView: "bottom-sheet",
      components: ["open-rows", "near-me", "color-swatches", "applied-pills", "filter-count-badge"],
    },
    desktop: {
      layout:
        "A left sidebar with every section open: City, the ISQs and Related with tick boxes and counts, Price, a search box in long lists.",
      placement: "left-sidebar",
      openView: "full-screen-accordion",
      components: [
        "search-in-filter",
        "color-swatches",
        "price-slider",
        "applied-pills",
        "result-count",
      ],
    },
    patterns: null,
    order: IMPORTANCE_ORDER,
    layoutFrom: {
      mobile: {
        from: ["tradeindia-mobile", "exportersindia-mobile"],
        adapted:
          "Their open city row (Near Me, All India, cities) is kept; IndiaMART's top two ISQs and Price get one open row each, and the rest go under More filters.",
      },
      desktop: {
        from: ["myntra-desktop"],
        adapted:
          "Myntra's always-open sidebar with tick boxes, counts and a search box, filled with IndiaMART's City, ISQ, Price and Related; Myntra's one-choice Gender list is not used.",
      },
    },
  },
  "picture-circles": {
    name: "Picture Circles",
    summary:
      "Related categories as round pictures above the listings (IndiaMART's own category pictures), and a Filters bar fixed at the bottom that opens a full page of all filters. Very little above the first listing.",
    mobile: {
      layout:
        "A row of round category pictures; a Filters bar fixed at the bottom opens a full page (names left, options right).",
      placement: "bottom-bar",
      openView: "full-screen-split",
      components: ["picture-circles", "filter-count-badge", "applied-pills"],
    },
    desktop: {
      layout:
        "A left sidebar that starts with related categories as plain links, then City and the ISQs with tick boxes, then Price.",
      placement: "left-sidebar",
      openView: "full-screen-accordion",
      components: [
        "category-links",
        "color-swatches",
        "price-slider",
        "applied-pills",
        "result-count",
      ],
    },
    patterns: ["category-refine", "spec-filters", "brand-filter", "location-filter"],
    order: IMPORTANCE_ORDER,
    layoutFrom: {
      mobile: {
        from: ["myntra-mobile"],
        adapted:
          "Myntra's picture circles show IndiaMART's related categories with IndiaMART's pictures (no picture when IndiaMART has none); its bottom bar keeps only Filters (no Sort); its full filter page lists City, ISQ, Price and Related.",
      },
      desktop: {
        from: ["amazon-desktop"],
        adapted:
          "Amazon's “Popular Shopping Ideas” links become IndiaMART's related categories; its tick-box groups hold City and the ISQs. Delivery and Prime filters are not used.",
      },
    },
  },
  "category-cards": {
    name: "Category Cards + Dropdowns",
    summary:
      "Related categories as picture cards, then a filter icon and dropdown chips for City, the ISQs and Price — each chip opens its options; the icon opens every filter on a full page.",
    mobile: {
      layout:
        "Picture cards of related categories; a filter icon and dropdown chips (City ▾, ISQ ▾, Price ▾) under them.",
      placement: "chip-row",
      openView: "full-screen-split",
      components: [
        "picture-tiles",
        "filter-icon",
        "dropdown-chips",
        "color-swatches",
        "applied-pills",
      ],
    },
    desktop: {
      layout:
        "A “Refine by” sidebar: City and the first ISQ open with tick boxes and counts, the other sections folded; related category pictures above the listings.",
      placement: "left-sidebar",
      openView: "full-screen-accordion",
      components: [
        "first-two-open",
        "picture-tiles",
        "color-swatches",
        "applied-pills",
        "result-count",
      ],
    },
    patterns: [
      "category-refine",
      "spec-filters",
      "brand-filter",
      "location-filter",
      "price-filter",
      "price-min-max",
    ],
    order: IMPORTANCE_ORDER,
    layoutFrom: {
      mobile: {
        from: ["ajio-mobile", "exportersindia-mobile"],
        adapted:
          "Picture cards of related categories next to a filter icon (both screenshots show them), with IndiaMART's related categories and pictures; City, the ISQs and Price as dropdown chips (no Gender); the full filter page opens from the filter icon.",
      },
      desktop: {
        from: ["ajio-desktop"],
        adapted:
          "AJIO's sidebar with the first two sections open and the rest folded, filled with IndiaMART's City and ISQs first.",
      },
    },
  },
  "two-row-chips": {
    name: "Two-Row Chips",
    summary:
      "Two rows under the search bar: one-tap chips for the top city and ISQ values, then dropdown chips for the other filters. The filter icon opens a drawer with every filter open — tick boxes, colour swatches and IndiaMART's price ranges.",
    mobile: {
      layout:
        "Row 1: filter icon and one-tap value chips (cities, top ISQ). Row 2: dropdown chips (other ISQs, Price). The icon opens a drawer from the left.",
      placement: "chip-row",
      openView: "side-drawer",
      components: [
        "filter-icon",
        "quick-chips",
        "dropdown-chips",
        "color-swatches",
        "price-histogram",
        "applied-pills",
      ],
    },
    desktop: {
      layout:
        "A left sidebar led by a related-category list, then City and the ISQs with a search box in long lists; a price slider over IndiaMART's price bars.",
      placement: "left-sidebar",
      openView: "full-screen-accordion",
      components: [
        "category-links",
        "search-in-filter",
        "color-swatches",
        "price-slider",
        "price-histogram",
        "result-count",
      ],
    },
    patterns: ["location-filter", "spec-filters", "brand-filter", "price-filter", "price-min-max"],
    order: IMPORTANCE_ORDER,
    layoutFrom: {
      mobile: {
        from: ["amazon-mobile", "alibaba-mobile"],
        adapted:
          "The filter icon followed by one-tap chips shows IndiaMART's cities and top ISQ values (not ratings, Prime or Verified Supplier); a second row of dropdown chips holds the other ISQs and Price; the filter icon opens a drawer listing IndiaMART's filters, with swatches for colours.",
      },
      desktop: {
        from: ["flipkart-desktop"],
        adapted:
          "Flipkart's category tree becomes IndiaMART's related categories; its searchable Brand list becomes searchable City and ISQ lists.",
      },
    },
  },
  "filter-bar": {
    name: "One Filter Bar",
    summary:
      "A single full-width bar under the search bar — City ▾, the top ISQ ▾ and Filters. The smallest filter area above the listings.",
    mobile: {
      layout: "One bar: City ▾ | top ISQ ▾ | Filters; Filters opens a bottom sheet.",
      placement: "top-filter-bar",
      openView: "bottom-sheet",
      components: ["dropdown-chips", "filter-count-badge", "applied-pills"],
    },
    desktop: {
      layout: "A bar of dropdowns above the listings (City, ISQs, Price) with More filters.",
      placement: "top-filter-bar",
      openView: "dropdown",
      components: ["dropdown-chips", "color-swatches", "applied-pills", "result-count"],
    },
    patterns: ["location-filter", "spec-filters", "brand-filter"],
    order: IMPORTANCE_ORDER,
    layoutFrom: {
      mobile: {
        from: ["meesho-mobile", "flipkart-mobile", "made-in-china-mobile"],
        adapted:
          "The single bar under the search bar ends in Filters, as theirs does, and holds City ▾ and IndiaMART's top ISQ ▾; Sort, Gender and the Products | Suppliers tabs are dropped. Their filter screen was not captured, so Filters opens IndiaMART's bottom sheet.",
      },
      desktop: {
        from: ["myntra-desktop"],
        adapted:
          "The dropdown bar above Myntra's products (Bundles ▾, Size ▾…) holds IndiaMART's City, ISQs and Price, without Myntra's sidebar.",
      },
    },
  },
  "bottom-bar": {
    name: "Bottom Filter Bar",
    summary:
      "Nothing between the header and the listings — all filters sit in a bar fixed at the bottom of the screen (Related | Filters) that opens a full page. The first listing starts highest; buyers see the fewest filters.",
    mobile: {
      layout:
        "Result count only above the listings; a Related | Filters bar fixed at the bottom opens a full filter page.",
      placement: "bottom-bar",
      openView: "full-screen-split",
      components: ["result-count", "filter-count-badge"],
    },
    desktop: {
      layout:
        "A left sidebar of folded sections (City +, ISQ +, Price +, Related +); click to open.",
      placement: "left-sidebar",
      openView: "full-screen-accordion",
      components: [
        "folded-sections",
        "color-swatches",
        "price-slider",
        "applied-pills",
        "result-count",
      ],
    },
    patterns: null,
    order: IMPORTANCE_ORDER,
    layoutFrom: {
      mobile: {
        from: ["nykaa-mobile", "myntra-mobile", "ajio-mobile"],
        adapted:
          "Their bottom bar keeps Filters and, like AJIO's Category button, IndiaMART's related categories; Sort is dropped. Filters opens a full page like Myntra's and AJIO's.",
      },
      desktop: {
        from: ["nykaa-desktop"],
        adapted:
          "Nykaa's sidebar of folded sections, holding IndiaMART's four filters in importance order.",
      },
    },
  },
};

export const FILTER_CONCEPT_IDS = Object.keys(SPECS) as FilterConceptId[];

export function conceptName(id: FilterConceptId): string {
  return SPECS[id].name;
}

const shortLabel = (g: FilterGroup) => g.label.replace(/ \(per .*\)$/, "");
const typeLabel = (t: PageFilterType) => PAGE_FILTER_TYPES[t].label;

const patternsOf = (spec: { patterns: FilterPatternId[] | null }) =>
  (spec.patterns ?? PAGE_FILTER_PATTERNS).filter((p) => PAGE_FILTER_PATTERNS.includes(p));

function ordered(groups: FilterGroup[], order: PageFilterType[]): FilterGroup[] {
  const full = [...order, ...IMPORTANCE_ORDER.filter((t) => !order.includes(t))];
  const rank = (g: FilterGroup) => {
    const t = typeOfKind(g.kind);
    return t ? full.indexOf(t) : full.length;
  };
  return groups
    .map((g, i) => ({ g, i }))
    .sort((a, b) => rank(a.g) - rank(b.g) || a.i - b.i)
    .map(({ g }) => g);
}

/**
 * How many inspected pages each design would be referred from. Works on raw research
 * entries too, so the research can keep reading until every design has enough.
 */
export function designCoverage(
  entries: readonly { status?: unknown; observations?: unknown }[],
): Record<FilterConceptId, number> {
  const counts = Object.fromEntries(FILTER_CONCEPT_IDS.map((id) => [id, 0])) as Record<
    FilterConceptId,
    number
  >;
  for (const entry of entries) {
    if (entry.status !== "inspected" || !Array.isArray(entry.observations)) continue;
    const seen = new Set(
      entry.observations.map((o) => String((o as { pattern?: unknown }).pattern ?? "")),
    );
    for (const id of FILTER_CONCEPT_IDS) {
      const patterns = patternsOf(SPECS[id]);
      if (
        offersEnough(
          patterns,
          [...seen].filter((p) => (patterns as string[]).includes(p)),
        )
      ) {
        counts[id]++;
      }
    }
  }
  return counts;
}

/**
 * A website counts for a design only if it offers enough of the filter types the design
 * uses: at least two when the design uses two or more (e.g. Filters Open), else the one.
 */
function offersEnough(designPatterns: readonly string[], offered: readonly string[]): boolean {
  const typesUsed = new Set(designPatterns.map(typeOfPattern).filter(Boolean));
  const typesOffered = new Set(offered.map(typeOfPattern).filter(Boolean));
  return typesOffered.size >= Math.min(2, typesUsed.size) && typesOffered.size > 0;
}

/** Pages found by searching a known competitor (e.g. on myntra.com) come first. */
const fromKnownCompetitor = (foundBy: string | undefined) =>
  !!foundBy && !/ on the web$/.test(foundBy);

function referencesFor(
  file: FilterBenchmarkFile | null,
  patterns: FilterPatternId[],
): ConceptReference[] {
  const refs: ConceptReference[] = [];
  for (const entry of inspectedFilterEntries(file)) {
    const evidence = entry.observations
      .filter(
        (o): o is typeof o & { pattern: FilterPatternId } =>
          o.pattern !== "other" && patterns.includes(o.pattern),
      )
      .map((o) => ({
        pattern: o.pattern,
        label: FILTER_PATTERNS[o.pattern].label,
        quote: o.evidence,
      }));
    if (
      evidence.length > 0 &&
      offersEnough(
        patterns,
        evidence.map((e) => e.pattern),
      )
    ) {
      refs.push({
        site: entry.site,
        url: entry.url,
        type: entry.type,
        evidence,
        foundBy: entry.foundBy,
        relevance: entry.relevance,
      });
    }
  }
  const types = (r: ConceptReference) =>
    new Set(r.evidence.map((e) => typeOfPattern(e.pattern))).size;
  return refs.sort(
    (a, b) =>
      types(b) - types(a) ||
      Number(fromKnownCompetitor(b.foundBy)) - Number(fromKnownCompetitor(a.foundBy)) ||
      b.evidence.length - a.evidence.length,
  );
}

/** The five fixed designs for this search. */
export function generateFilterConcepts(
  filters: SearchFilters,
  benchmark: FilterBenchmarkFile | null = null,
  device: UiDevice = "mobile",
): FilterConcept[] {
  return fixedSpecs().map((spec) => conceptFromSpec(filters, benchmark, device, spec));
}

/** Turn a design spec (fixed or AI) into a concept for one device. */
export function conceptFromSpec(
  filters: SearchFilters,
  benchmark: FilterBenchmarkFile | null,
  device: UiDevice,
  spec: DesignSpec,
): FilterConcept {
  const look = spec[device];
  const { present, notOnPage, missing } = pageFilterTypes(filters);
  const inspected = inspectedFilterEntries(benchmark).length;
  const counts = new Map(countFilterPatterns(benchmark).map((c) => [c.pattern, c.sites]));

  // Only patterns of filter types IndiaMART has for this keyword: a design is taken from
  // the sites that offer filters it actually uses.
  const allPatterns = patternsOf(spec);
  const patterns = allPatterns.filter((p) => present.includes(typeOfPattern(p)!));
  const references = referencesFor(benchmark, patterns);

  let groups = ordered(pageFilterGroups(filters), spec.order);
  if (spec.groupOrder && spec.groupOrder.length > 0) {
    const rank = (g: FilterGroup) => {
      const i = spec.groupOrder!.findIndex((l) => l.toLowerCase() === g.label.toLowerCase());
      return i === -1 ? spec.groupOrder!.length : i;
    };
    groups = groups
      .map((g, i) => ({ g, i }))
      .sort((a, b) => rank(a.g) - rank(b.g) || a.i - b.i)
      .map(({ g }) => g);
  }

  // Tiles: ISQ first; without any ISQ, cities (never price or related).
  const isqs = groups.filter((g) => g.kind === "spec");
  const city = groups.find((g) => g.kind === "city");
  const tileSource = isqs.length > 0 ? isqs : city ? [city] : [];
  const lead = look.components.includes("text-tiles") ? (tileSource[0] ?? null) : null;
  const second = look.components.includes("segmented-control")
    ? (isqs.find((g) => g !== lead) ?? null)
    : null;

  // A competitor layout is named only once it is checked against this keyword's benchmark
  // websites (user request, Dec 2026: no unchecked "Layout taken from").
  const layoutSource = benchmarkSitesKnown(benchmark)
    ? layoutForKeyword(spec, device, benchmark)
    : undefined;
  const rationale: string[] = [...(spec.reasons ?? [])];
  if (layoutSource) {
    rationale.push(
      `Layout taken from ${layoutSource.from
        .map((id) => COMPETITOR_LAYOUTS[id].site)
        .join(
          ", ",
        )} (${device} screenshots): ${layoutSource.adapted} Always in IndiaMART's colours.`,
    );
  }
  rationale.push(
    present.length > 0
      ? `IndiaMART's filters for “${filters.query}”: ${present.map(typeLabel).join(", ")}${
          missing.length > 0 ? ` (no data, so not used: ${missing.map(typeLabel).join(", ")})` : ""
        }.`
      : `IndiaMART has none of the four filters for “${filters.query}”, so this design has nothing to show.`,
  );
  if (notOnPage.length > 0) {
    rationale.push(
      `Today's page does not show ${notOnPage.map(typeLabel).join(" or ")} for this keyword; ${
        notOnPage.includes("isq")
          ? "the ISQ filters come from the category's ISQ list (buyer-asked first)"
          : ""
      }${notOnPage.includes("isq") && notOnPage.includes("price") ? " and " : ""}${
        notOnPage.includes("price") ? "the price filter from IndiaMART's price ranges" : ""
      } in IndiaMART's own search response — real options, newly surfaced.`,
    );
  }
  rationale.push(
    "Order follows IndiaMART's importance: City and ISQ most important, Price medium, Related categories low. No sort option.",
  );
  const leadType = spec.order[0];
  const firstGroup = groups[0];
  if (leadType && !present.includes(leadType) && firstGroup && !spec.groupOrder?.length) {
    rationale.push(
      `This design leads with ${typeLabel(leadType)}, which IndiaMART has no data for here — it leads with ${shortLabel(firstGroup)} instead.`,
    );
  }

  if (inspected === 0) {
    rationale.push(
      "No benchmark research for this keyword yet — run it in Step 2 to see which competitor websites this design is taken from.",
    );
  } else {
    const parts = allPatterns.map(
      (p) => `${FILTER_PATTERNS[p].label} ${counts.get(p)?.length ?? 0}/${inspected}`,
    );
    rationale.push(
      references.length > 0
        ? `Taken from ${references.length} of ${inspected} competitor websites — ${parts.join(", ")}.`
        : `None of the ${inspected} competitor websites offers the filters this design uses (${parts.join(", ")}).`,
    );
    if (references.length > 0 && references.length < MIN_REFERENCES) {
      rationale.push(
        `Only ${references.length} competitor website${references.length === 1 ? " offers" : "s offer"} these filters — fewer than the ${MIN_REFERENCES} this design should be taken from. Treat it as a weaker suggestion.`,
      );
    }
    rationale.push(
      layoutSource
        ? "The websites below are this keyword's competitors that offer these filters (from their page text); the layout comes from the competitor screenshots under “Layout taken from”."
        : "Research reads competitor pages' text, not their layout: the websites below show which competitors offer these filters; the layout itself is the suggestion.",
    );
  }
  if (look.components.includes("open-rows")) {
    const { open } = openRowGroups(groups);
    const rest = groups.length - open.length;
    const more =
      rest === 0
        ? ""
        : `${rest === 1 ? "The other filter is" : `The other ${rest} filters are`} under More filters, so the area stays compact (about a quarter of the first screen). `;
    rationale.push(
      `Filters open: ${open.map(shortLabel).join(", ")} are open as one line each — ${open.reduce((n, g) => n + g.options.length, 0)} options visible without a tap, built for the most buyer clicks. ${more}It extends what today's IndiaMART page already does for cities and related categories.`,
      "Trade-off: the first listing starts a little lower than with closed filters — compare the px line under the preview.",
    );
  }
  if (lead) {
    rationale.push(
      lead.kind === "spec"
        ? `Tiles: “${lead.label}”, an IndiaMART ISQ filter.`
        : `Tiles: ${lead.label} — IndiaMART has no ISQ filter for this keyword.`,
    );
  } else if (look.components.includes("text-tiles")) {
    rationale.push("IndiaMART has no ISQ or city filter here, so there are no tiles.");
  }
  if (
    (look.components.includes("price-slider") || look.components.includes("price-inputs")) &&
    !present.includes("price")
  ) {
    rationale.push("IndiaMART has no price data for this keyword, so there is no price range.");
  }

  return {
    id: spec.id,
    source: spec.source,
    name: spec.name,
    summary: spec.summary,
    layout: look.layout,
    placement: look.placement,
    openView: look.openView,
    components: look.components,
    groups,
    lead,
    second,
    rationale,
    references,
    ...(spec.inspiredBy ? { inspiredBy: spec.inspiredBy } : {}),
    ...(layoutSource ? { layoutSource } : {}),
    ...(spec.madeBy ? { madeBy: spec.madeBy } : {}),
  };
}

/**
 * Whether the research says which websites are this keyword's benchmarks (it has a
 * category group or a top-websites list). Older files and no research: not checked.
 */
export function benchmarkSitesKnown(benchmark: FilterBenchmarkFile | null): boolean {
  return !!benchmark?.group || (benchmark?.topSites?.length ?? 0) > 0;
}

/**
 * This keyword's competitors (research stage 1): every website the web search found, in
 * its rank order (user request, Dec 2026: list them all under Competitors), then the
 * category group's websites added as a backup. [] when the research does not say (see
 * `benchmarkSitesKnown`).
 */
export function keywordSites(benchmark: FilterBenchmarkFile | null): string[] {
  if (!benchmark) return [];
  const found = (benchmark.topSites ?? []).map((t) => bareDomain(t.site));
  const group = (benchmark.group ? (benchmark.competitors ?? []) : [])
    .map(bareDomain)
    .filter((site) => !found.some((f) => sameSite(f, site)));
  return [...new Set([...found, ...group])];
}

/**
 * The design's layout for this device, limited to screenshots of the keyword's top
 * websites (user request, Dec 2026: e.g. Nykaa must not shape a design for
 * “prefabricated structures”). Without a top-20 list it is the layout as specified;
 * with one, only the top websites' layouts remain, and none means undefined.
 */
export function layoutForKeyword(
  spec: DesignSpec,
  device: UiDevice,
  benchmark: FilterBenchmarkFile | null,
): LayoutSource | undefined {
  const source = spec.layoutFrom?.[device];
  if (!source || !benchmarkSitesKnown(benchmark)) return source;
  const top = keywordSites(benchmark);
  const from = source.from.filter((id) => isKeywordSite(id, top));
  return from.length > 0 ? { ...source, from } : undefined;
}

/**
 * Whether a design is shown on this device: always before the top 20 are known;
 * afterwards only when its layout comes from a screenshot of one of them.
 */
export function designShownOn(
  spec: DesignSpec,
  device: UiDevice,
  benchmark: FilterBenchmarkFile | null,
): boolean {
  return !benchmarkSitesKnown(benchmark) || !!layoutForKeyword(spec, device, benchmark);
}

/** The sites a design's layout for this device is taken from (as specified). */
export function layoutSitesOf(spec: DesignSpec, device: UiDevice): string[] {
  return (spec.layoutFrom?.[device]?.from ?? []).map((id) => COMPETITOR_LAYOUTS[id].site);
}
