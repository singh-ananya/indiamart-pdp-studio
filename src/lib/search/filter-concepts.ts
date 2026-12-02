import type { FilterGroup, FilterKind, SearchFilters } from "@/lib/indiamart/search-filters";
import {
  countFilterPatterns,
  FILTER_PATTERNS,
  inspectedFilterEntries,
  type FilterBenchmarkFile,
  type FilterPatternId,
} from "./filter-benchmark";
import type { UiComponent, UiDevice, UiOpenView, UiPlacement } from "./ui-vocabulary";

/**
 * Five search filter designs for every keyword, each a different interaction pattern
 * with a mobile and a desktop version, benchmarked against the competitor websites the
 * research found for that keyword: each design lists the sites that offer the filters
 * it leads with, with the quotes that show them. Research reads page text, not layout,
 * so the layout is the suggestion; the references show which sites offer the filters.
 *
 * Designs use only the filter groups and options IndiaMART's own search returned.
 * Filters competitors offer that IndiaMART has no data for are added as "Suggested"
 * groups — a label only, no options. The MCAT configuration is not used.
 * Ids and names are stable.
 */

/** Selected options, keyed `${groupId}|${label}`. Preview-only; nothing is re-searched. */
export type FilterSelection = ReadonlySet<string>;
export const selectionKey = (group: FilterGroup, label: string) => `${group.id}|${label}`;

export type FilterConceptId =
  "sort-filter-bar" | "quick-toggles" | "spec-tiles" | "supplier-finder" | "full-panel";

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

/** A one-tap on/off filter: one option of a real group, or a suggested filter. */
export interface FilterToggle {
  group: FilterGroup;
  /** The option it applies; empty for a suggested filter (no IndiaMART data). */
  option: string;
  label: string;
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
  /** All groups in this design's order (IndiaMART groups + suggested ones). */
  groups: FilterGroup[];
  /** Spec shown as tiles (Visual Spec Picker). */
  lead: FilterGroup | null;
  /** Second spec, as a segmented control (Visual Spec Picker). */
  second: FilterGroup | null;
  /** One-tap toggles (Quick Toggles, Supplier Finder). */
  toggles: FilterToggle[];
  rationale: string[];
  /** Competitor websites this design is taken from (empty without research). */
  references: ConceptReference[];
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
  /** Filter patterns this design is built on; null = all (Full Filter Panel). */
  patterns: FilterPatternId[] | null;
  order: FilterKind[];
}

/** Any design, fixed or AI: what `conceptFromSpec` turns into a previewable concept. */
export interface DesignSpec extends ConceptSpec {
  id: string;
  source: "fixed" | "ai";
  /** AI designs: IndiaMART group labels in the order to show them (wins over `order`). */
  groupOrder?: string[] | undefined;
  /** AI designs: the model's reasons, shown first in the rationale. */
  reasons?: string[] | undefined;
}

/** The five fixed designs as specs (also used to fill in when the AI gives fewer). */
export function fixedSpecs(): DesignSpec[] {
  return FILTER_CONCEPT_IDS.map((id) => ({ id, source: "fixed", ...SPECS[id] }));
}

const SPECS: Record<FilterConceptId, ConceptSpec> = {
  "sort-filter-bar": {
    name: "Sort & Filter Bar",
    summary:
      "Two large buttons under the search bar — Sort and Filter (with a count) — that open a full-screen filter page with a group list on the left and options on the right.",
    mobile: {
      layout:
        "Sort | Filter bar with selected filters as pills; Filter opens a full-screen split page.",
      placement: "sort-filter-bar",
      openView: "full-screen-split",
      components: ["sort-control", "filter-count-badge", "applied-pills"],
    },
    desktop: {
      layout: "Left sidebar with every group and counts; Sort menu above the results.",
      placement: "left-sidebar",
      openView: "full-screen-split",
      components: ["sort-control", "applied-pills", "result-count"],
    },
    patterns: ["sort-options", "spec-filters", "price-filter", "brand-filter"],
    order: ["price", "spec", "city", "business", "credential", "turnover", "gst-years", "category"],
  },
  "quick-toggles": {
    name: "Quick Toggles + Price Range",
    summary:
      "The most useful yes/no filters as one-tap switches, and a min–max price range right above the listings — no sheet needed for the common cases.",
    mobile: {
      layout: "Filter button, then on/off switches and a price range above the listings.",
      placement: "filter-button",
      openView: "bottom-sheet",
      components: ["toggle-switches", "price-slider", "applied-pills", "filter-count-badge"],
    },
    desktop: {
      layout: "Top bar of filter dropdowns with the switches and min/max price beside it.",
      placement: "top-filter-bar",
      openView: "dropdown",
      components: ["toggle-switches", "price-inputs", "applied-pills"],
    },
    patterns: [
      "price-min-max",
      "price-filter",
      "availability-filter",
      "rating-filter",
      "discount-filter",
    ],
    order: [
      "suggested",
      "credential",
      "business",
      "price",
      "spec",
      "city",
      "turnover",
      "gst-years",
      "category",
    ],
  },
  "spec-tiles": {
    name: "Visual Spec Picker",
    summary:
      "The spec buyers ask about most is shown as large tappable tiles, the next one as a segmented control — the buyer narrows by product type before anything else.",
    mobile: {
      layout: "Spec tiles and a segmented control above the listings; all filters on a split page.",
      placement: "filter-button",
      openView: "full-screen-split",
      components: ["text-tiles", "segmented-control", "filter-count-badge"],
    },
    desktop: {
      layout: "Top bar of dropdowns with the spec tiles below it.",
      placement: "top-filter-bar",
      openView: "dropdown",
      components: ["text-tiles", "applied-pills"],
    },
    patterns: ["spec-filters", "brand-filter"],
    order: ["spec", "price", "business", "city", "credential", "turnover", "gst-years", "category"],
  },
  "supplier-finder": {
    name: "Supplier Finder",
    summary:
      "A B2B panel that filters suppliers, not products: city, verified/GST age, manufacturer only and minimum order, as switches.",
    mobile: {
      layout: "City selector and supplier switches above the listings; all filters in a sheet.",
      placement: "filter-button",
      openView: "bottom-sheet",
      components: ["location-selector", "toggle-switches", "filter-count-badge"],
    },
    desktop: {
      layout: "Left sidebar led by a Supplier section (switches, searchable city list).",
      placement: "left-sidebar",
      openView: "full-screen-accordion",
      components: ["toggle-switches", "search-in-filter", "applied-pills"],
    },
    patterns: ["location-filter", "verified-supplier", "business-type", "moq-filter"],
    order: [
      "city",
      "credential",
      "business",
      "gst-years",
      "turnover",
      "suggested",
      "price",
      "spec",
      "category",
    ],
  },
  "full-panel": {
    name: "Full Filter Panel",
    summary:
      "Every filter the benchmarked sites offer, in the order they most often offer them, in collapsible sections — with a search box inside long lists and selected filters as pills.",
    mobile: {
      layout:
        "Chips for the top groups and selected pills; Filters opens a full-screen page of collapsible sections.",
      placement: "chip-row",
      openView: "full-screen-accordion",
      components: ["dropdown-chips", "applied-pills", "search-in-filter", "filter-count-badge"],
    },
    desktop: {
      layout: "Left sidebar of collapsible sections with search inside long lists.",
      placement: "left-sidebar",
      openView: "full-screen-accordion",
      components: ["search-in-filter", "applied-pills", "result-count"],
    },
    patterns: null,
    order: ["price", "spec", "city", "business", "credential", "turnover", "gst-years", "category"],
  },
};

export const FILTER_CONCEPT_IDS = Object.keys(SPECS) as FilterConceptId[];

export function conceptName(id: FilterConceptId): string {
  return SPECS[id].name;
}

/** Short labels for suggested filters (no IndiaMART data, so no options). */
const SUGGESTED_LABEL: Partial<Record<FilterPatternId, string>> = {
  "moq-filter": "Min. order",
  "availability-filter": "In stock / Ready to ship",
  "rating-filter": "Rating",
  "discount-filter": "Offers",
  "sort-options": "Sort",
};

/** Full Filter Panel suggests a filter when at least this share of inspected pages show it. */
const SUGGEST_SHARE = 0.25;
const SUGGEST_MIN_SITES = 2;

const shortLabel = (g: FilterGroup) => g.label.replace(/ \(per .*\)$/, "");

function ordered(groups: FilterGroup[], order: FilterKind[]): FilterGroup[] {
  const rank = (g: FilterGroup) => {
    const i = order.indexOf(g.kind);
    return i === -1 ? order.length : i;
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
      const patterns = SPECS[id].patterns;
      const hit = patterns
        ? patterns.some((p) => seen.has(p))
        : [...seen].some((p) => p && p !== "other");
      if (hit) counts[id]++;
    }
  }
  return counts;
}

interface BenchmarkSummary {
  inspected: number;
  byKind: Map<FilterKind, string[]>;
  byPattern: Map<FilterPatternId, string[]>;
  threshold: number;
}

function summarizeBenchmark(file: FilterBenchmarkFile | null): BenchmarkSummary | null {
  const inspected = inspectedFilterEntries(file).length;
  if (!file || inspected === 0) return null;
  const byKind = new Map<FilterKind, string[]>();
  const byPattern = new Map<FilterPatternId, string[]>();
  for (const { pattern, sites } of countFilterPatterns(file)) {
    byPattern.set(pattern, sites);
    const kind = FILTER_PATTERNS[pattern].kind;
    if (kind && sites.length > (byKind.get(kind)?.length ?? 0)) byKind.set(kind, sites);
  }
  return {
    inspected,
    byKind,
    byPattern,
    threshold: Math.max(SUGGEST_MIN_SITES, Math.ceil(inspected * SUGGEST_SHARE)),
  };
}

function suggestedGroup(pattern: FilterPatternId, sites: string[]): FilterGroup {
  return {
    id: `suggested:${pattern}`,
    kind: "suggested",
    label: SUGGESTED_LABEL[pattern] ?? FILTER_PATTERNS[pattern].label,
    options: [],
    suggestedBy: sites,
  };
}

function referencesFor(
  file: FilterBenchmarkFile | null,
  patterns: FilterPatternId[] | null,
): ConceptReference[] {
  const refs: ConceptReference[] = [];
  for (const entry of inspectedFilterEntries(file)) {
    const evidence = entry.observations
      .filter(
        (o): o is typeof o & { pattern: FilterPatternId } =>
          o.pattern !== "other" && (patterns === null || patterns.includes(o.pattern)),
      )
      .map((o) => ({
        pattern: o.pattern,
        label: FILTER_PATTERNS[o.pattern].label,
        quote: o.evidence,
      }));
    if (evidence.length > 0) {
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
  return refs.sort((a, b) => b.evidence.length - a.evidence.length);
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
  const summary = summarizeBenchmark(benchmark);
  const specs = filters.groups.filter((g) => g.kind === "spec");
  const find = (kind: FilterKind) => filters.groups.find((g) => g.kind === kind);
  const credential = find("credential");
  const business = find("business");
  const manufacturer = business?.options.find((o) => /manufacturer/i.test(o.label));
  const missing = (["price", "spec", "city", "business", "credential"] as FilterKind[]).filter(
    (k) => !find(k),
  );
  const id = spec.id;
  {
    const look = spec[device];
    const references = referencesFor(benchmark, spec.patterns);

    // Suggested filters: this design's patterns IndiaMART has no data for, seen on any
    // benchmarked site; for the Full Filter Panel, every such pattern over the threshold.
    let suggested: FilterGroup[] = [];
    if (summary) {
      suggested = (spec.patterns ?? [...summary.byPattern.keys()])
        .filter((p) => FILTER_PATTERNS[p].kind === null && summary.byPattern.has(p))
        .filter(
          (p) => spec.patterns !== null || summary.byPattern.get(p)!.length >= summary.threshold,
        )
        .sort((a, b) => summary.byPattern.get(b)!.length - summary.byPattern.get(a)!.length)
        .map((p) => suggestedGroup(p, summary.byPattern.get(p)!));
    }
    const sitesFor = (g: FilterGroup) =>
      g.kind === "suggested" ? (g.suggestedBy ?? []) : (summary?.byKind.get(g.kind) ?? []);

    let groups = ordered([...filters.groups, ...suggested], spec.order);
    if (spec.groupOrder && spec.groupOrder.length > 0) {
      const rank = (g: FilterGroup) => {
        const i = spec.groupOrder!.findIndex((l) => l.toLowerCase() === g.label.toLowerCase());
        return i === -1 ? spec.groupOrder!.length : i;
      };
      groups = groups
        .map((g, i) => ({ g, i }))
        .sort((a, b) => rank(a.g) - rank(b.g) || a.i - b.i)
        .map(({ g }) => g);
    } else if (spec.patterns === null && summary) {
      groups = groups
        .map((g, i) => ({ g, i }))
        .sort((a, b) => sitesFor(b.g).length - sitesFor(a.g).length || a.i - b.i)
        .map(({ g }) => g);
    }

    const groupSpecs = groups.filter((g) => g.kind === "spec");
    const tileSource = groupSpecs.length > 0 ? groupSpecs : specs;
    const lead = look.components.includes("text-tiles") ? (tileSource[0] ?? null) : null;
    const second = look.components.includes("segmented-control")
      ? (tileSource.find((g) => g !== lead) ?? null)
      : null;
    const toggles: FilterToggle[] = [];
    if (look.components.includes("toggle-switches")) {
      for (const g of suggested) {
        if (g.id !== "suggested:sort-options") {
          toggles.push({ group: g, option: "", label: g.label });
        }
      }
      for (const o of credential?.options ?? []) {
        toggles.push({ group: credential!, option: o.label, label: o.label });
      }
      if (business && manufacturer) {
        toggles.push({ group: business, option: manufacturer.label, label: "Manufacturer only" });
      }
    }

    const rationale: string[] = [...(spec.reasons ?? [])];
    if (!summary) {
      rationale.push(
        "No benchmark research for this keyword yet — run it in Step 2 to see which competitor websites this design is taken from.",
      );
    } else if (spec.patterns === null) {
      rationale.push(
        `Section order = how many of the ${summary.inspected} competitor listing pages offer each filter: ${groups
          .slice(0, 4)
          .map((g) => `${shortLabel(g)} ${sitesFor(g).length}/${summary.inspected}`)
          .join(", ")}.`,
      );
    } else {
      const parts = (spec.patterns ?? []).map(
        (p) =>
          `${FILTER_PATTERNS[p].label} ${summary.byPattern.get(p)?.length ?? 0}/${summary.inspected}`,
      );
      rationale.push(
        references.length > 0
          ? `Taken from ${references.length} of ${summary.inspected} competitor websites — ${parts.join(", ")}.`
          : `None of the ${summary.inspected} competitor websites offers these filters (${parts.join(", ")}); this design rests on IndiaMART's data only.`,
      );
    }
    if (summary && references.length > 0 && references.length < MIN_REFERENCES) {
      rationale.push(
        `Only ${references.length} competitor website${references.length === 1 ? " offers" : "s offer"} these filters — fewer than the ${MIN_REFERENCES} this design should be taken from. Treat it as a weaker suggestion.`,
      );
    }
    if (suggested.length > 0) {
      rationale.push(
        `Suggested (competitors offer these; IndiaMART search has no data, so no options are shown): ${suggested
          .map((g) => `${g.label} — ${g.suggestedBy?.length ?? 0} sites`)
          .join("; ")}.`,
      );
    }
    if (lead) {
      rationale.push(
        `Tiles: "${lead.label}"${lead.buyerAsked ? " — IndiaMART asks buyers this in enquiries" : ""}${
          lead.listingsWithSpec
            ? `; ${lead.listingsWithSpec} of ${filters.listingCount} listings state it`
            : ""
        }.`,
      );
    }
    if (look.components.includes("text-tiles") && !lead) {
      rationale.push("IndiaMART returned no spec attributes, so there are no tiles.");
    }
    if (look.components.includes("toggle-switches") && toggles.length === 0) {
      rationale.push("No yes/no filters in the data or the benchmark, so there are no switches.");
    }
    if (summary) {
      rationale.push(
        "Research reads competitor pages' text, not their layout: the websites below show which competitors offer these filters; the layout itself is the suggestion.",
      );
    }
    if (missing.length > 0) {
      rationale.push(`Not in IndiaMART's search response, so not shown: ${missing.join(", ")}.`);
    }

    return {
      id,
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
      toggles,
      rationale,
      references,
    };
  }
}
