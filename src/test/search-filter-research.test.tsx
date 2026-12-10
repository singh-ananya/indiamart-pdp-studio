import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PdpStudio } from "@/components/pdp/studio";
import {
  coverageSummary,
  discoveryQueries,
  MAX_PAGES,
  runFilterResearch,
  TOP_SITES,
  topSiteQuery,
} from "@/lib/ai/filter-research";
import { mapSearchResults, type SearchResult } from "@/lib/indiamart/product";
import { mapSearchFilters } from "@/lib/indiamart/search-filters";
import { createMemoryCache, createMemoryRemote } from "@/lib/pdp/mcat-config-store";
import {
  FILTER_BENCHMARK_APP,
  validateFilterBenchmark,
  type FilterBenchmarkFile,
} from "@/lib/search/filter-benchmark";
import { createMemoryFilterBenchmarkRemote } from "@/lib/search/filter-benchmark-store";
import {
  designShownOn,
  fixedSpecs,
  generateFilterConcepts,
  keywordSites,
} from "@/lib/search/filter-concepts";
import { groupById } from "@/lib/search/competitors";
import fixture from "./fixtures-search-led-tv.json";
import { pageFixture } from "./search-page-fixture";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const PAGES: Record<string, { title: string; content: string }> = {
  "https://shop.example/limestone": {
    title: "Limestone - shop",
    content:
      "Filter by Price: Under ₹500, ₹500 - ₹1000. Customer Ratings: 4★ & above. Free delivery available.",
  },
  "https://b2b.example/limestone-suppliers": {
    title: "Limestone suppliers",
    content:
      "Supplier Location: Rajasthan, Gujarat. Price Range: ₹1000 - ₹5000. Min. Order: 10 Tons. Verified Supplier. Business Type: Manufacturer.",
  },
  "https://b2b2.example/stone": {
    title: "Stone wholesale",
    content: "Min. Order: 5 Tons. Ready to Ship. Material: Limestone, Sandstone.",
  },
  "https://blog.example/limestone-guide": {
    title: "Guide",
    content: "What is limestone used for?",
  },
  "https://empty.example/list": { title: "Empty", content: "" },
  "https://m.indiamart.com/impcat/limestone.html": { title: "IndiaMART", content: "never used" },
};

const ANALYSIS: Record<string, unknown> = {
  "shop.example": {
    isListingPage: true,
    type: "ecommerce",
    observations: [
      { pattern: "price-filter", note: "Price ranges", evidence: "Filter by Price: Under ₹500" },
      { pattern: "rating-filter", note: "Ratings", evidence: "Customer Ratings: 4★ & above" },
      { pattern: "availability-filter", note: "Delivery", evidence: "Free delivery available" },
      // Not on the page: must be dropped.
      { pattern: "location-filter", note: "Invented", evidence: "Trusted Seller Program" },
    ],
    applicability: "Rating filter could help.",
    relevance: "Same category, consumer price filters.",
  },
  "b2b.example": {
    isListingPage: true,
    type: "b2b",
    observations: [
      { pattern: "location-filter", note: "States", evidence: "Supplier Location: Rajasthan" },
      { pattern: "price-filter", note: "Price", evidence: "Price Range: ₹1000 - ₹5000" },
      { pattern: "moq-filter", note: "MOQ", evidence: "Min. Order: 10 Tons" },
      { pattern: "verified-supplier", note: "Verified", evidence: "Verified Supplier" },
      { pattern: "business-type", note: "Type", evidence: "Business Type: Manufacturer" },
    ],
    applicability: "MOQ filter fits B2B.",
  },
  "b2b2.example": {
    isListingPage: true,
    type: "b2b",
    observations: [
      { pattern: "moq-filter", note: "MOQ", evidence: "Min. Order: 5 Tons" },
      { pattern: "availability-filter", note: "Ready", evidence: "Ready to Ship" },
      { pattern: "spec-filters", note: "Material", evidence: "Material: Limestone" },
    ],
    applicability: "Material filter.",
  },
  "blog.example": { isListingPage: false },
};

/**
 * Two marketplaces whose layouts are in the screenshot library (TradeIndia, ExportersIndia
 * mobile), for keywords where they are among the top websites.
 */
const MARKETPLACE_PAGES: typeof PAGES = {
  "https://www.tradeindia.com/manufacturers/led-tv.html": {
    title: "LED TV manufacturers",
    content: "Supplier City: Delhi, Mumbai. Screen Size: 32 inch, 43 inch. Trusted Seller.",
  },
  "https://www.exportersindia.com/indian-suppliers/led-tv.htm": {
    title: "LED TV suppliers",
    content: "Near Me All India Delhi Pune. Category: LED TV, Smart TV.",
  },
};
const MARKETPLACE_ANALYSIS: Record<string, unknown> = {
  "www.tradeindia.com": {
    isListingPage: true,
    type: "b2b",
    observations: [
      { pattern: "location-filter", note: "Cities", evidence: "Supplier City: Delhi, Mumbai" },
      { pattern: "spec-filters", note: "Size", evidence: "Screen Size: 32 inch, 43 inch" },
    ],
    applicability: "City and size filters.",
  },
  "www.exportersindia.com": {
    isListingPage: true,
    type: "b2b",
    observations: [
      { pattern: "location-filter", note: "Cities", evidence: "Near Me All India Delhi Pune" },
      { pattern: "category-refine", note: "Categories", evidence: "Category: LED TV, Smart TV" },
    ],
    applicability: "City row and categories.",
  },
};

function fakeOpenRouter(withMarketplaces = false) {
  const pages = withMarketplaces ? { ...PAGES, ...MARKETPLACE_PAGES } : PAGES;
  const analysis = withMarketplaces ? { ...ANALYSIS, ...MARKETPLACE_ANALYSIS } : ANALYSIS;
  const searches: string[] = [];
  const domainsUsed: string[][] = [];
  const fetchImpl = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
    if (!init?.body) return json({ data: [] });
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    const messages = body["messages"] as { role: string; content: unknown }[];
    if (Array.isArray(body["plugins"])) {
      searches.push(String(messages[messages.length - 1]!.content));
      domainsUsed.push(
        (body["plugins"] as { include_domains?: string[] }[])[0]!.include_domains ?? [],
      );
      return json({
        choices: [
          {
            message: {
              content: "Also see https://invented.example/filters",
              annotations: Object.entries(pages).map(([url, page]) => ({
                type: "url_citation",
                url_citation: { url, title: page.title, content: page.content },
              })),
            },
          },
        ],
        usage: { cost: 0.01 },
      });
    }
    const prompt = String(messages[0]!.content);
    const host = Object.keys(analysis).find((h) => prompt.includes(`https://${h}/`));
    return json({
      choices: [{ message: { content: JSON.stringify(host ? analysis[host] : {}) } }],
      usage: { cost: 0.002 },
    });
  });
  return { fetchImpl: fetchImpl as unknown as typeof fetch, searches, domainsUsed };
}

const settings = {
  apiKey: "sk-or-v1-test",
  model: "test/model",
  baseUrl: "https://openrouter.ai/api/v1",
};

async function researchFile(withMarketplaces = false) {
  const { fetchImpl } = fakeOpenRouter(withMarketplaces);
  const result = await runFilterResearch({
    provider: "openrouter",
    settings,
    category: "Limestone",
    fetchImpl,
  });
  const parsed = validateFilterBenchmark(result.file);
  if (!parsed.ok) throw new Error(parsed.errors.join("; "));
  return { result, file: parsed.file };
}

describe("Search filter benchmark research", () => {
  it("competitors are web-found sites with a listing page; the group is not needed when there are 5", async () => {
    const { fetchImpl, domainsUsed } = fakeOpenRouter(true);
    const group = groupById("construction");
    const result = await runFilterResearch({
      provider: "openrouter",
      settings,
      category: "Limestone",
      group,
      fetchImpl,
    });
    // Only the web-found websites are searched: 5 of them have a listing page.
    const site = domainsUsed.filter((d) => d.length > 0).map((d) => d[0]);
    expect(site).toEqual(result.topSites.map((t) => t.site));
    expect(result.competitors).toEqual([
      "shop.example",
      "b2b.example",
      "b2b2.example",
      "tradeindia.com",
      "exportersindia.com",
    ]);
    expect(result.groupAdded).toEqual([]);
    const parsed = validateFilterBenchmark(result.file);
    if (!parsed.ok) throw new Error(parsed.errors.join("; "));
    expect(parsed.file.group).toEqual({ id: "construction", label: group.label, kind: "B2B" });
    expect(parsed.file.competitors).toBeUndefined();
    // Every web-found website is listed as a competitor, in rank order.
    expect(keywordSites(parsed.file)).toEqual(result.topSites.map((t) => t.site));
    expect(parsed.file.method).toContain("The group's websites were not needed");
  });

  it("adds the category group's websites when the web search finds fewer than 5 competitors", async () => {
    const { fetchImpl, domainsUsed } = fakeOpenRouter();
    const group = groupById("construction");
    const result = await runFilterResearch({
      provider: "openrouter",
      settings,
      category: "Limestone",
      group,
      fetchImpl,
    });
    // 3 web competitors (shop, b2b, b2b2): the group's five websites are searched after.
    const site = domainsUsed.filter((d) => d.length > 0).map((d) => d[0]);
    expect(site).toEqual([...result.topSites.map((t) => t.site), ...group.domains]);
    expect(result.groupAdded).toEqual(group.domains);
    const parsed = validateFilterBenchmark(result.file);
    if (!parsed.ok) throw new Error(parsed.errors.join("; "));
    expect(parsed.file.competitors).toEqual(group.domains);
    // The web-found websites in rank order, then the group's backup websites.
    expect(keywordSites(parsed.file)).toEqual([
      ...result.topSites.map((t) => t.site),
      ...group.domains,
    ]);
    expect(parsed.file.method).toContain(
      "The web search found fewer than 5 competitors, so the group's websites",
    );
  });

  it("finds the keyword's top websites, benchmarks only them, and keeps only quoted filters", async () => {
    const { fetchImpl, searches, domainsUsed } = fakeOpenRouter();
    const result = await runFilterResearch({
      provider: "openrouter",
      settings,
      category: " Limestone ",
      fetchImpl,
    });
    // 1. The search model finds the top websites on the open web (IndiaMART dropped);
    // the searches go on only while fewer than 10 are found. 2. One search on each.
    const top = ["shop.example", "b2b.example", "b2b2.example", "blog.example", "empty.example"];
    expect(result.topSites.map((t) => [t.rank, t.site])).toEqual(top.map((t, i) => [i + 1, t]));
    expect(result.topSites[0]).toMatchObject({
      url: "https://shop.example/limestone",
      foundBy: `“${discoveryQueries("Limestone")[0]}” on the web (test/model)`,
    });
    // No other websites: no known-competitor list, no extra open-web searches.
    expect(searches).toEqual([
      ...discoveryQueries("Limestone"),
      ...top.map(() => topSiteQuery("Limestone")),
    ]);
    expect(domainsUsed).toEqual([...discoveryQueries("x").map(() => []), ...top.map((d) => [d])]);

    const parsed = validateFilterBenchmark(result.file);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const urls = parsed.file.entries.map((e) => e.url);
    expect(urls).not.toContain("https://m.indiamart.com/impcat/limestone.html");
    expect(urls).not.toContain("https://invented.example/filters");
    // A top website is always checked: its article is listed as not a listing page.
    expect(
      parsed.file.entries.find((e) => e.url === "https://blog.example/limestone-guide"),
    ).toMatchObject({
      status: "not-inspected",
      reason:
        "Website checked, but this page is not a search or listing page (a product page or article).",
    });
    expect(parsed.file.topSites?.map((t) => t.site)).toEqual(top);
    expect(parsed.file.topSitesModel).toBe("test/model");
    expect(parsed.file.entries.find((e) => e.url === "https://empty.example/list")).toMatchObject({
      status: "not-inspected",
    });
    const shop = parsed.file.entries.find((e) => e.url === "https://shop.example/limestone");
    // Only IndiaMART's four filter types are recorded; ratings and delivery are ignored.
    expect(shop?.status === "inspected" && shop.observations.map((o) => o.pattern)).toEqual([
      "price-filter",
    ]);
    const b2b = parsed.file.entries.find(
      (e) => e.url === "https://b2b.example/limestone-suppliers",
    );
    expect(b2b?.status === "inspected" && b2b.observations.map((o) => o.pattern)).toEqual([
      "location-filter",
      "price-filter",
    ]);
    expect(shop).toMatchObject({
      foundBy: `“${discoveryQueries("Limestone")[0]}” on the web (test/model)`,
      relevance: "Same category, consumer price filters.",
    });
    expect(result.droppedObservations).toBe(1);
    expect(parsed.file.competitors).toBeUndefined();
    expect(result.cost).toBeCloseTo(0.01 * searches.length + 0.002 * 4);
    // Competitor websites per design (3 inspected pages here, so none reaches 5).
    // Every design uses two or more filter types, so a site must offer at least two.
    expect(result.coverage).toEqual({
      "all-open": 1,
      "picture-circles": 0,
      "category-cards": 1,
      "two-row-chips": 1,
      "filter-bar": 0,
      "bottom-bar": 1,
    });
    expect(coverageSummary(result.coverage)).toContain(
      "One Filter Bar: only 0 competitor websites offer these filters — could not reach 5.",
    );
  });

  it("takes only the top 20 websites, in the search model's order", async () => {
    const result = await runFilterResearch({
      provider: "openrouter",
      settings,
      category: "Limestone",
      fetchImpl: manyPages(25, [
        { pattern: "location-filter", evidence: "Supplier Location: Rajasthan" },
        { pattern: "spec-filters", evidence: "Material: Limestone" },
      ]),
    });
    expect(result.topSites.map((t) => t.site)).toEqual(
      Array.from({ length: TOP_SITES }, (_, i) => `site${i}.example`),
    );
    // The first search already found 20, so the others are not run.
    expect(result.file["method"]).toContain(`"${discoveryQueries("Limestone")[0]}";`);
    expect(result.file["method"]).not.toContain(discoveryQueries("Limestone")[1]!);
    const sites = (result.file["entries"] as { site: string }[]).map((e) => e.site);
    expect(new Set(sites).size).toBe(TOP_SITES);
    expect(sites).not.toContain("site20.example");
  });

  it("rejects IndiaMART pages and duplicate URLs", () => {
    const base = {
      app: FILTER_BENCHMARK_APP,
      version: 1,
      category: "Limestone",
      researchedAt: "2026-11-19",
      method: "test",
    };
    const entry = (url: string) => ({
      site: "x",
      type: "b2b",
      url,
      status: "not-inspected",
      reason: "blocked",
    });
    expect(
      validateFilterBenchmark({
        ...base,
        entries: [entry("https://dir.indiamart.com/impcat/limestone.html")],
      }).ok,
    ).toBe(false);
    expect(
      validateFilterBenchmark({
        ...base,
        entries: [entry("https://a.example/x"), entry("https://a.example/x/")],
      }).ok,
    ).toBe(false);
  });

  it("each of the six designs is built on IndiaMART's four filters and lists its competitor websites", async () => {
    const { file } = await researchFile();
    const filters = mapSearchFilters(pageFixture, "Limestone");
    const designs = generateFilterConcepts(filters, file as FilterBenchmarkFile);
    expect(designs.map((d) => d.name)).toEqual([
      "Filters Open",
      "Picture Circles",
      "Category Cards + Dropdowns",
      "Two-Row Chips",
      "One Filter Bar",
      "Bottom Filter Bar",
    ]);
    const [open, circles, cards, rows, bar, bottom] = designs;
    // Filters Open: City, two ISQs and Price open; the rest under More filters.
    expect(open!.components).toContain("open-rows");
    expect(open!.groups.map((g) => g.label)).toEqual(bottom!.groups.map((g) => g.label));
    expect(open!.rationale.join(" ")).toMatch(
      /Filters open: City, Screen Size, Smart TV, Price are open as one line each/,
    );
    expect(open!.rationale.join(" ")).toMatch(/The other filter is under More filters/);
    // A design using several filter types is taken only from sites offering at least two.
    const sites = (c: typeof open) => c!.references.map((r) => r.site);
    expect(sites(open)).toEqual(["b2b.example"]);
    expect(sites(circles)).toEqual([]);
    expect(sites(cards)).toEqual(["b2b.example"]);
    expect(sites(rows)).toEqual(["b2b.example"]);
    expect(sites(bar)).toEqual([]);
    expect(sites(bottom)).toEqual(["b2b.example"]);
    // Only City, ISQ, Price and Related, by importance; no sort, no supplier filters.
    expect(bottom!.groups.map((g) => g.label)).toEqual([
      "City",
      "Screen Size",
      "Smart TV",
      "Price (per Piece)",
      "Related categories",
    ]);
    // References carry the exact quotes and how each site was found.
    expect(rows!.references[0]).toMatchObject({
      foundBy: `“${discoveryQueries("Limestone")[0]}” on the web (test/model)`,
    });
    expect(rows!.references[0]!.evidence.map((e) => e.quote)).toEqual([
      "Supplier Location: Rajasthan",
      "Price Range: ₹1000 - ₹5000",
    ]);
    // Amazon is not one of this keyword's top websites: its layout is not used, and the
    // design is not shown (only designs with a top website's layout are).
    expect(rows!.layoutSource).toBeUndefined();
    expect(designShownOn(fixedSpecs()[3]!, "mobile", file as FilterBenchmarkFile)).toBe(false);
    expect(designShownOn(fixedSpecs()[3]!, "mobile", null)).toBe(true);
    expect(rows!.rationale[0]).toBe(
      "IndiaMART's filters for “Limestone”: City, ISQ (product specs), Price, Related categories.",
    );
    expect(rows!.rationale.join(" ")).toMatch(/Taken from 1 of 3 competitor websites/);
    expect(rows!.rationale.join(" ")).toMatch(/fewer than the 5/);
    expect(rows!.rationale.join(" ")).toMatch(/No sort option/);
    expect(bar!.rationale.join(" ")).toMatch(
      /None of the 3 competitor websites offers the filters this design uses/,
    );
  });

  it("without ISQ chips on the page, uses the category's ISQ list and price data, marked as such", async () => {
    const { file } = await researchFile();
    // The plain fixture's page shows only cities and related categories.
    const filters = mapSearchFilters(fixture, "led tv");
    const designs = generateFilterConcepts(filters, file as FilterBenchmarkFile);
    const categoryIsqs = filters.groups.filter((g) => g.kind === "spec").slice(0, 6);
    for (const d of designs) {
      expect(new Set(d.groups.map((g) => g.kind))).toEqual(
        new Set(["city", "spec", "price", "category"]),
      );
      // Never anything but the four types: no business type, credentials, turnover, GST.
      expect(d.groups.filter((g) => g.kind === "spec").map((g) => g.label)).toEqual(
        categoryIsqs.map((g) => g.label),
      );
    }
    const cards = designs.find((d) => d.id === "category-cards")!;
    expect(cards.groups.filter((g) => g.kind === "spec").every((g) => g.notOnPage)).toBe(true);
    expect(cards.rationale.join(" ")).toMatch(
      /Today's page does not show ISQ \(product specs\) or Price for this keyword; the ISQ filters come from the category's ISQ list/,
    );
    expect(cards.groups[0]!.kind).toBe("city");
  });

  it("each design has its own mobile and desktop layout, from competitor screenshots", () => {
    const filters = mapSearchFilters(fixture, "Limestone");
    const mobile = generateFilterConcepts(filters, null, "mobile");
    const desktop = generateFilterConcepts(filters, null, "desktop");
    expect(mobile.map((d) => d.placement)).toEqual([
      "inline-panel",
      "bottom-bar",
      "chip-row",
      "chip-row",
      "top-filter-bar",
      "bottom-bar",
    ]);
    expect(desktop.map((d) => d.placement)).toEqual([
      "left-sidebar",
      "left-sidebar",
      "left-sidebar",
      "left-sidebar",
      "top-filter-bar",
      "left-sidebar",
    ]);
    // Not yet checked against benchmark websites: no "Layout taken from" is shown.
    expect(mobile.every((d) => d.layoutSource === undefined)).toBe(true);
    const layoutOf = (id: string, device: "mobile" | "desktop") =>
      fixedSpecs().find((s) => s.id === id)!.layoutFrom![device]!.from[0];
    expect(mobile.map((d) => layoutOf(d.id, "mobile"))).toEqual([
      "tradeindia-mobile",
      "myntra-mobile",
      "ajio-mobile",
      "amazon-mobile",
      "meesho-mobile",
      "nykaa-mobile",
    ]);
    expect(desktop.map((d) => layoutOf(d.id, "desktop"))).toEqual([
      "myntra-desktop",
      "amazon-desktop",
      "ajio-desktop",
      "flipkart-desktop",
      "myntra-desktop",
      "nykaa-desktop",
    ]);
    // Same designs (ids) on both, so a tab stays open when switching device.
    expect(desktop.map((d) => d.id)).toEqual(mobile.map((d) => d.id));
    // Without research the designs still show, and say research adds the websites.
    expect(mobile[0]!.references).toEqual([]);
    expect(mobile[0]!.rationale.join(" ")).toMatch(/No benchmark research/);
  });
});

/** Fake OpenRouter returning `count` listing pages that each offer the given filters. */
function manyPages(count: number, observations: { pattern: string; evidence: string }[]) {
  const pages = Array.from({ length: count }, (_, i) => ({
    url: `https://site${i}.example/list`,
    content: observations.map((o) => o.evidence).join(". "),
  }));
  const fetchImpl = (async (_url: RequestInfo | URL, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    if (Array.isArray(body["plugins"])) {
      return json({
        choices: [
          {
            message: {
              content: "",
              annotations: pages.map((p) => ({
                type: "url_citation",
                url_citation: { url: p.url, title: "List", content: p.content },
              })),
            },
          },
        ],
      });
    }
    return json({
      choices: [
        {
          message: {
            content: JSON.stringify({
              isListingPage: true,
              type: "b2b",
              observations: observations.map((o) => ({ ...o, note: "seen" })),
              applicability: "x",
            }),
          },
        },
      ],
    });
  }) as typeof fetch;
  return fetchImpl;
}

describe("Research keeps reading until every design has 5 competitor websites", () => {
  it("reads every top website, and stops when their pages run out", async () => {
    const result = await runFilterResearch({
      provider: "openrouter",
      settings,
      category: "Limestone",
      fetchImpl: manyPages(45, [
        { pattern: "sort-options", evidence: "Sort by: Price low to high" },
        { pattern: "price-min-max", evidence: "Min price Max price" },
        { pattern: "spec-filters", evidence: "Material: Limestone" },
        { pattern: "location-filter", evidence: "Supplier Location: Rajasthan" },
      ]),
    });
    // One listing page on each of the 10 top websites; nothing beyond them.
    expect((result.file["entries"] as unknown[]).length).toBe(TOP_SITES);
    expect(Object.values(result.coverage).every((n) => n >= 5)).toBe(true);
  });

  it("says which designs could not reach 5 of the top websites", async () => {
    const result = await runFilterResearch({
      provider: "openrouter",
      settings,
      category: "Limestone",
      fetchImpl: manyPages(45, [
        { pattern: "location-filter", evidence: "Supplier Location: Rajasthan" },
        { pattern: "price-filter", evidence: "Price Range: Under ₹500" },
      ]),
    });
    expect((result.file["entries"] as unknown[]).length).toBe(TOP_SITES);
    expect((result.file["entries"] as unknown[]).length).toBeLessThanOrEqual(MAX_PAGES);
    expect(result.coverage["all-open"]).toBe(TOP_SITES);
    // City and ISQ only: sites with City and Price alone do not count.
    expect(result.coverage["filter-bar"]).toBe(0);
    expect(coverageSummary(result.coverage)).toContain(
      "One Filter Bar: only 0 competitor websites offer these filters — could not reach 5.",
    );
  });
});

describe("Search research in the app", () => {
  beforeEach(() => window.localStorage.clear());

  it("runs research and shows the five designs with the competitor websites they come from", async () => {
    const remote = createMemoryFilterBenchmarkRemote();
    // TradeIndia and ExportersIndia come up among the top websites for this keyword.
    const openRouter = fakeOpenRouter(true);
    const search = vi.fn(async (query: string): Promise<SearchResult> => ({
      ok: true,
      matches: mapSearchResults(pageFixture),
      filters: mapSearchFilters(pageFixture, query),
    }));
    render(
      <PdpStudio
        productSearch={search}
        aiFetch={openRouter.fetchImpl}
        filterBenchmarkRemote={remote}
        mcatStorage={{
          remote: createMemoryRemote({ email: "tester@indiamart.com" }),
          cache: createMemoryCache(),
        }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Search", pressed: false }));
    fireEvent.change(screen.getByLabelText("Category"), { target: { value: "Limestone" } });
    fireEvent.click(screen.getByRole("button", { name: "Read IndiaMART filters" }));
    await screen.findByText("Step 2 — Benchmark other sites’ filters");
    // Step 1 lists IndiaMART's four filter types and what the page shows.
    const pageFilters = screen.getByLabelText("IndiaMART filters on this page");
    expect(pageFilters).toHaveTextContent("CityMost important");
    expect(pageFilters).toHaveTextContent("Screen Size (3), Smart TV (2)");
    expect(pageFilters).toHaveTextContent("Related categoriesLow");
    // The fixture's matched category is "LED TV": research uses it, not the typed keyword.
    expect(
      screen.getByText(/Researched as “LED TV”, the category IndiaMART matched “Limestone” to/),
    ).toBeInTheDocument();

    // Only the keyword's top websites are benchmarked: no known-competitor list.
    expect(screen.queryByRole("region", { name: "Competitor websites" })).not.toBeInTheDocument();

    // The keyword "Limestone" puts the search in Building & construction, whose B2B
    // websites (TradeIndia, ExportersIndia, …) are benchmarked first; the user can change it.
    const groupSelect = screen.getByLabelText("Category group (backup competitors)");
    expect(groupSelect).toHaveValue("construction");
    expect(
      screen.getByText(/Matched from the keyword: B2B websites tradeindia.com, exportersindia.com/),
    ).toBeInTheDocument();
    fireEvent.change(groupSelect, { target: { value: "electronics" } });
    expect(screen.getByText(/Chosen by you: E-commerce websites amazon.in/)).toBeInTheDocument();
    fireEvent.change(groupSelect, { target: { value: "construction" } });

    const runner = screen.getByLabelText("Benchmark research");
    await waitFor(() => expect(runner).toHaveTextContent("Enter your OpenRouter key"));
    fireEvent.change(screen.getByLabelText("OpenRouter key"), {
      target: { value: "sk-or-v1-test" },
    });
    await act(async () => {
      fireEvent.click(within(runner).getByRole("button", { name: "Run benchmark research" }));
    });
    expect(
      await within(runner).findByText("Research saved — anyone can open it from Saved searches"),
    ).toBeInTheDocument();
    expect(runner).toHaveTextContent("could not reach 5");
    expect(remote.rows).toHaveLength(1);
    expect(remote.rows[0]!.file.category).toBe("LED TV");
    // Each web-found website is searched for its listing page; 5 are competitors, so the
    // group's websites are not needed.
    expect(openRouter.searches).toEqual([
      ...discoveryQueries("LED TV"),
      ...Array.from({ length: 7 }, () => topSiteQuery("LED TV")),
    ]);
    expect(remote.rows[0]!.file.group).toEqual({
      id: "construction",
      label: "Building & construction",
      kind: "B2B",
    });
    expect(runner).toHaveTextContent(
      "Search or listing page read on: shop.example, b2b.example, b2b2.example, tradeindia.com, exportersindia.com.",
    );
    expect(runner).toHaveTextContent("Building & construction websites not needed");
    // Step 2 lists the competitors and asks for the screenshots the library lacks.
    const topSites = screen.getByRole("region", { name: "Top websites for this keyword" });
    // Every web-found website is listed under Competitors; no separate list.
    expect(topSites).toHaveTextContent("Competitors for “LED TV” (7)");
    expect(topSites).not.toHaveTextContent("not competitors");
    expect(within(topSites).getAllByText("1 listing page read")).toHaveLength(5);
    expect(topSites).toHaveTextContent("Its websites were not needed");
    expect(within(topSites).getAllByText("No mobile screenshot")).toHaveLength(5);
    expect(within(topSites).getAllByText("Mobile screenshot in library")).toHaveLength(2);
    expect(within(topSites).getAllByText("No desktop screenshot")).toHaveLength(7);
    expect(within(topSites).queryByRole("note")).not.toBeInTheDocument();

    // Only designs whose layout comes from a competitor's screenshot are shown.
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual([
      "Current IndiaMART",
      "Filters Open",
      "Category Cards + Dropdowns",
    ]);
    const notShown = screen.getByRole("note", { name: "Designs not shown" });
    expect(notShown).toHaveTextContent("4 designs not shown on mobile");
    expect(notShown).toHaveTextContent("Picture Circles (myntra.com)");
    expect(notShown).toHaveTextContent("Two-Row Chips (amazon.in, alibaba.com)");
    expect(notShown).not.toHaveTextContent("Filters Open");

    // Design: Suggested UI, its layout source, and the top websites offering its filters.
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Category Cards + Dropdowns" }), {
      button: 0,
      ctrlKey: false,
    });
    const cardsRefs = screen.getByRole("region", { name: "Benchmarks it is taken from" });
    const cardsLayout = within(cardsRefs).getByRole("region", { name: "Layout taken from" });
    // From ExportersIndia only: AJIO is not one of this keyword's top websites.
    expect(cardsLayout).toHaveTextContent("exportersindia.com");
    expect(cardsLayout).not.toHaveTextContent("ajio.com");
    expect(cardsLayout).toHaveTextContent("One of this keyword’s benchmark websites");
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Filters Open" }), {
      button: 0,
      ctrlKey: false,
    });
    const results = screen.getByRole("region", { name: "Filters Open — mobile results" });
    expect(within(results).queryByText(/Sort/)).not.toBeInTheDocument();
    expect(within(results).queryByRole("switch")).not.toBeInTheDocument();
    const refs = screen.getByRole("region", { name: "Benchmarks it is taken from" });
    const layout = within(refs).getByRole("region", { name: "Layout taken from" });
    expect(layout).toHaveTextContent("tradeindia.com");
    expect(layout).toHaveTextContent("exportersindia.com");
    expect(refs).toHaveTextContent("3 competitor websites for this keyword offer these filters");
    expect(refs).not.toHaveTextContent("Fewer than 5");
    expect(within(refs).queryByRole("img")).not.toBeInTheDocument();
    expect(refs).toHaveTextContent("Why this website");
    expect(refs).toHaveTextContent("“LED TV India” on the web (x-ai/grok-4.7)");
    expect(refs).toHaveTextContent("Price range filter: “Price Range: ₹1000 - ₹5000”");
    // The shop site offers only a price filter, not two of the design's types.
    expect(refs).not.toHaveTextContent("Filter by Price: Under ₹500");

    // Filters Open: City, two ISQs and Price open as one line each; the rest under More filters.
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Filters Open" }), {
      button: 0,
      ctrlKey: false,
    });
    const openPage = screen.getByRole("region", { name: "Filters Open — mobile results" });
    const rows = within(openPage).getByLabelText("Filters open");
    expect(within(rows).getByLabelText("City options")).toHaveTextContent("Delhi");
    expect(within(rows).getByLabelText("Screen Size options")).toHaveTextContent("43 inch");
    expect(within(rows).getByLabelText("Price options")).toBeInTheDocument();
    expect(within(rows).queryByLabelText("Related categories options")).not.toBeInTheDocument();
    expect(rows).toHaveTextContent(/More filters \(1\)/);
    fireEvent.click(within(rows).getByRole("button", { name: "43 inch" }));
    expect(within(openPage).getByRole("button", { name: "43 inch ✕" })).toBeInTheDocument();
    fireEvent.click(within(openPage).getByRole("button", { name: "43 inch ✕" }));

    // Desktop: no competitor has a desktop screenshot yet, so the six general templates
    // are shown, labelled as such, with no "Layout taken from".
    fireEvent.click(screen.getByRole("button", { name: "Desktop" }));
    expect(screen.getAllByRole("tab")).toHaveLength(7);
    expect(screen.getByRole("note", { name: "General templates" })).toHaveTextContent(
      "General templates — no desktop design from “LED TV”’s competitors yet.",
    );
    expect(screen.queryByRole("note", { name: "Designs not shown" })).not.toBeInTheDocument();
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Two-Row Chips" }), {
      button: 0,
      ctrlKey: false,
    });
    expect(screen.queryByRole("region", { name: "Layout taken from" })).not.toBeInTheDocument();
  }, 60_000);

  it("shows saved searches to signed-out users, without who saved them", async () => {
    const { file } = await researchFile(true);
    const remote = createMemoryFilterBenchmarkRemote({
      sets: [
        {
          id: 7,
          uploadedBy: "colleague@indiamart.com",
          uploadedAt: "2026-11-25T10:00:00Z",
          file: file as FilterBenchmarkFile,
        },
      ],
    });
    const search = vi.fn(async (query: string): Promise<SearchResult> => ({
      ok: true,
      matches: mapSearchResults(fixture),
      filters: mapSearchFilters(fixture, query),
    }));
    render(
      <PdpStudio
        productSearch={search}
        filterBenchmarkRemote={remote}
        mcatStorage={{ remote: createMemoryRemote(), cache: createMemoryCache() }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Search", pressed: false }));
    fireEvent.click(await screen.findByRole("button", { name: "Saved searches (1)" }));
    const list = await screen.findByRole("list", { name: "Saved searches" });
    expect(list).toHaveTextContent("Limestone");
    expect(list).not.toHaveTextContent("colleague@indiamart.com");
    fireEvent.click(within(list).getByRole("button", { name: "Open Limestone" }));
    await waitFor(() => expect(search).toHaveBeenCalledWith("Limestone"));
    expect(await screen.findByText(/Viewing it needs no AI key/)).toBeInTheDocument();
  });

  it("reopens a saved search without an AI key and without any AI call", async () => {
    const { file } = await researchFile(true);
    const remote = createMemoryFilterBenchmarkRemote({
      sets: [
        {
          id: 7,
          uploadedBy: "colleague@indiamart.com",
          uploadedAt: "2026-11-25T10:00:00Z",
          file: file as FilterBenchmarkFile,
        },
      ],
    });
    const aiFetch = vi.fn(async () => json({ data: [] }));
    const search = vi.fn(async (query: string): Promise<SearchResult> => ({
      ok: true,
      matches: mapSearchResults(fixture),
      filters: mapSearchFilters(fixture, query),
    }));
    render(
      <PdpStudio
        productSearch={search}
        aiFetch={aiFetch as unknown as typeof fetch}
        filterBenchmarkRemote={remote}
        mcatStorage={{
          remote: createMemoryRemote({ email: "tester@indiamart.com" }),
          cache: createMemoryCache(),
        }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Search", pressed: false }));
    fireEvent.click(await screen.findByRole("button", { name: "Saved searches (1)" }));
    const list = await screen.findByRole("list", { name: "Saved searches" });
    expect(list).toHaveTextContent("Limestone");
    expect(list).toHaveTextContent("colleague@indiamart.com");
    expect(list).toHaveTextContent("0 of 6 designs with 5+ sites");
    fireEvent.click(within(list).getByRole("button", { name: "Open Limestone" }));

    // IndiaMART's public search is read again (no key); the saved research is used even
    // though IndiaMART now matches the fixture to "LED TV".
    await waitFor(() => expect(search).toHaveBeenCalledWith("Limestone"));
    expect(await screen.findByText(/Viewing it needs no AI key/)).toBeInTheDocument();
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Filters Open" }), {
      button: 0,
      ctrlKey: false,
    });
    expect(screen.getByRole("region", { name: "Benchmarks it is taken from" })).toHaveTextContent(
      "b2b.example",
    );
    // Only the model list may be fetched by the key panel; no chat / research call.
    for (const call of aiFetch.mock.calls as unknown as [unknown, RequestInit | undefined][]) {
      expect(call[1]?.body).toBeUndefined();
    }
  });
});
