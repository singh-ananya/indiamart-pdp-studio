import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PdpStudio } from "@/components/pdp/studio";
import {
  buildFilterQueries,
  competitorQuery,
  coverageSummary,
  discoveryQueries,
  MAX_PAGES,
  runFilterResearch,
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
import { generateFilterConcepts } from "@/lib/search/filter-concepts";
import fixture from "./fixtures-search-led-tv.json";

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
      "Supplier Location: Rajasthan, Gujarat. Min. Order: 10 Tons. Verified Supplier. Business Type: Manufacturer.",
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
      { pattern: "verified-supplier", note: "Invented", evidence: "Trusted Seller Program" },
    ],
    applicability: "Rating filter could help.",
    relevance: "Same category, consumer price filters.",
  },
  "b2b.example": {
    isListingPage: true,
    type: "b2b",
    observations: [
      { pattern: "location-filter", note: "States", evidence: "Supplier Location: Rajasthan" },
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

function fakeOpenRouter() {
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
              annotations: Object.entries(PAGES).map(([url, page]) => ({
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
    const host = Object.keys(ANALYSIS).find((h) => prompt.includes(`https://${h}/`));
    return json({
      choices: [{ message: { content: JSON.stringify(host ? ANALYSIS[host] : {}) } }],
      usage: { cost: 0.002 },
    });
  });
  return { fetchImpl: fetchImpl as unknown as typeof fetch, searches, domainsUsed };
}

/** Known competitors listed in Step 2 (the fake pages' sites). */
const COMPETITORS = ["shop.example", "b2b.example"];

const settings = {
  apiKey: "sk-or-v1-test",
  model: "test/model",
  baseUrl: "https://openrouter.ai/api/v1",
};

async function researchFile() {
  const { fetchImpl } = fakeOpenRouter();
  const result = await runFilterResearch({
    provider: "openrouter",
    settings,
    category: "Limestone",
    competitors: COMPETITORS,
    fetchImpl,
  });
  const parsed = validateFilterBenchmark(result.file);
  if (!parsed.ok) throw new Error(parsed.errors.join("; "));
  return { result, file: parsed.file };
}

describe("Search filter benchmark research", () => {
  it("finds competitors from the web search for the keyword and keeps only quoted filters", async () => {
    const { fetchImpl, searches, domainsUsed } = fakeOpenRouter();
    const result = await runFilterResearch({
      provider: "openrouter",
      settings,
      category: " Limestone ",
      competitors: COMPETITORS,
      fetchImpl,
    });
    // The whole web first (the sites that come up are the competitors), then each known one.
    const web = [...discoveryQueries("Limestone"), ...buildFilterQueries("Limestone")];
    expect(searches).toEqual([...web, ...COMPETITORS.map(() => competitorQuery("Limestone"))]);
    expect(domainsUsed.slice(0, web.length)).toEqual(web.map(() => []));
    expect(domainsUsed.slice(web.length)).toEqual(COMPETITORS.map((d) => [d]));

    const parsed = validateFilterBenchmark(result.file);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const urls = parsed.file.entries.map((e) => e.url);
    expect(urls).not.toContain("https://m.indiamart.com/impcat/limestone.html");
    expect(urls).not.toContain("https://invented.example/filters");
    // The article is skipped; the empty page is kept as not inspected.
    expect(urls).not.toContain("https://blog.example/limestone-guide");
    expect(parsed.file.entries.find((e) => e.url === "https://empty.example/list")).toMatchObject({
      status: "not-inspected",
    });
    const shop = parsed.file.entries.find((e) => e.url === "https://shop.example/limestone");
    expect(shop?.status === "inspected" && shop.observations.map((o) => o.pattern)).toEqual([
      "price-filter",
      "rating-filter",
      "availability-filter",
    ]);
    expect(shop).toMatchObject({
      foundBy: `“${discoveryQueries("Limestone")[0]}” on the web`,
      relevance: "Same category, consumer price filters.",
    });
    expect(result.droppedObservations).toBe(1);
    expect(parsed.file.competitors).toEqual(COMPETITORS);
    expect(result.cost).toBeCloseTo(0.01 * (web.length + COMPETITORS.length) + 0.002 * 4);
    // Competitor websites per design (3 inspected pages here, so none reaches 5).
    expect(result.coverage).toEqual({
      "sort-filter-bar": 2,
      "quick-toggles": 2,
      "spec-tiles": 1,
      "supplier-finder": 2,
      "full-panel": 3,
    });
    expect(coverageSummary(result.coverage)).toContain(
      "Visual Spec Picker: only 1 competitor website offer these filters — could not reach 5.",
    );
  });

  it("works with no known competitors: the web search alone finds them", async () => {
    const { fetchImpl, searches } = fakeOpenRouter();
    const result = await runFilterResearch({
      provider: "openrouter",
      settings,
      category: "Limestone",
      competitors: [],
      fetchImpl,
    });
    expect(searches).toHaveLength(discoveryQueries("x").length + buildFilterQueries("x").length);
    expect(validateFilterBenchmark(result.file).ok).toBe(true);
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

  it("each of the five designs lists the competitor websites it is taken from", async () => {
    const { file } = await researchFile();
    const filters = mapSearchFilters(fixture, "Limestone");
    const designs = generateFilterConcepts(filters, file as FilterBenchmarkFile);
    expect(designs.map((d) => d.name)).toEqual([
      "Sort & Filter Bar",
      "Quick Toggles + Price Range",
      "Visual Spec Picker",
      "Supplier Finder",
      "Full Filter Panel",
    ]);
    const [sortBar, quick, tiles, supplier, panel] = designs;
    const sites = (c: typeof quick) => c!.references.map((r) => r.site);
    expect(sites(sortBar)).toEqual(["shop.example", "b2b2.example"]);
    expect(sites(quick)).toEqual(["shop.example", "b2b2.example"]);
    expect(sites(tiles)).toEqual(["b2b2.example"]);
    expect(sites(supplier)).toEqual(["b2b.example", "b2b2.example"]);
    expect(panel!.references).toHaveLength(3);
    // References carry the exact quotes and how each site was found.
    expect(quick!.references[0]).toMatchObject({
      foundBy: `“${discoveryQueries("Limestone")[0]}” on the web`,
      relevance: "Same category, consumer price filters.",
    });
    expect(quick!.references[0]!.evidence.map((e) => e.quote)).toEqual([
      "Filter by Price: Under ₹500",
      "Customer Ratings: 4★ & above",
      "Free delivery available",
    ]);
    expect(quick!.rationale[0]).toMatch(/Taken from 2 of 3 competitor websites/);
    expect(quick!.rationale.join(" ")).toMatch(/fewer than the 5/);
    // Filters IndiaMART has no data for become label-only Suggested toggles.
    expect(quick!.toggles.slice(0, 2).map((t) => [t.label, t.group.options.length])).toEqual([
      ["In stock / Ready to ship", 0],
      ["Rating", 0],
    ]);
    expect(supplier!.toggles[0]).toMatchObject({ label: "Min. order", option: "" });
    // Full Filter Panel: only filters seen on at least 2 sites are suggested.
    expect(
      panel!.groups.filter((g) => g.kind === "suggested").map((g) => [g.label, g.suggestedBy]),
    ).toEqual([
      ["Min. order", ["b2b.example", "b2b2.example"]],
      ["In stock / Ready to ship", ["shop.example", "b2b2.example"]],
    ]);
    expect(panel!.groups.find((g) => g.kind === "price")!.options).toHaveLength(4);
  });

  it("each design has its own mobile and desktop layout", () => {
    const filters = mapSearchFilters(fixture, "Limestone");
    const mobile = generateFilterConcepts(filters, null, "mobile");
    const desktop = generateFilterConcepts(filters, null, "desktop");
    expect(mobile.map((d) => d.placement)).toEqual([
      "sort-filter-bar",
      "filter-button",
      "filter-button",
      "filter-button",
      "chip-row",
    ]);
    expect(desktop.map((d) => d.placement)).toEqual([
      "left-sidebar",
      "top-filter-bar",
      "top-filter-bar",
      "left-sidebar",
      "left-sidebar",
    ]);
    // Same designs (ids) on both, so a tab stays open when switching device.
    expect(desktop.map((d) => d.id)).toEqual(mobile.map((d) => d.id));
    // Without research the designs still show, and say research adds the websites.
    expect(mobile[0]!.references).toEqual([]);
    expect(mobile[0]!.rationale[0]).toMatch(/No benchmark research/);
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
  it("stops at 20 pages once every design is covered", async () => {
    const result = await runFilterResearch({
      provider: "openrouter",
      settings,
      category: "Limestone",
      competitors: [],
      fetchImpl: manyPages(45, [
        { pattern: "sort-options", evidence: "Sort by: Price low to high" },
        { pattern: "price-min-max", evidence: "Min price Max price" },
        { pattern: "spec-filters", evidence: "Material: Limestone" },
        { pattern: "location-filter", evidence: "Supplier Location: Rajasthan" },
      ]),
    });
    expect((result.file["entries"] as unknown[]).length).toBe(20);
    expect(Object.values(result.coverage).every((n) => n >= 5)).toBe(true);
  });

  it("reads up to 40 pages when some designs stay under 5, and says so", async () => {
    const result = await runFilterResearch({
      provider: "openrouter",
      settings,
      category: "Limestone",
      competitors: [],
      fetchImpl: manyPages(45, [
        { pattern: "location-filter", evidence: "Supplier Location: Rajasthan" },
      ]),
    });
    expect((result.file["entries"] as unknown[]).length).toBe(MAX_PAGES);
    expect(result.coverage["supplier-finder"]).toBe(40);
    expect(result.coverage["spec-tiles"]).toBe(0);
    expect(coverageSummary(result.coverage)).toContain(
      "Visual Spec Picker: only 0 competitor websites offer these filters — could not reach 5.",
    );
  });
});

describe("Search research in the app", () => {
  beforeEach(() => window.localStorage.clear());

  it("runs research and shows the five designs with the competitor websites they come from", async () => {
    const remote = createMemoryFilterBenchmarkRemote();
    const openRouter = fakeOpenRouter();
    const search = vi.fn(async (query: string): Promise<SearchResult> => ({
      ok: true,
      matches: mapSearchResults(fixture),
      filters: mapSearchFilters(fixture, query),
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
    // The fixture's matched category is "LED TV": research uses it, not the typed keyword.
    expect(
      screen.getByText(/Researched as “LED TV”, the category IndiaMART matched “Limestone” to/),
    ).toBeInTheDocument();

    // Known competitors from the keyword and IndiaMART's category; IndiaMART can't be added.
    const picker = screen.getByRole("region", { name: "Competitor websites" });
    for (const d of ["infra.market", "croma.com", "alibaba.com", "tradeindia.com"]) {
      expect(picker).toHaveTextContent(d);
    }
    fireEvent.change(within(picker).getByLabelText("Add competitor website"), {
      target: { value: "dir.indiamart.com" },
    });
    fireEvent.click(within(picker).getByRole("button", { name: "Add" }));
    expect(picker).toHaveTextContent("IndiaMART itself cannot be a competitor");

    const runner = screen.getByLabelText("Benchmark research");
    await waitFor(() => expect(runner).toHaveTextContent("Enter your OpenRouter key"));
    fireEvent.change(screen.getByLabelText("OpenRouter key"), {
      target: { value: "sk-or-v1-test" },
    });
    await act(async () => {
      fireEvent.click(within(runner).getByRole("button", { name: "Run benchmark research" }));
    });
    expect(
      await within(runner).findByText("Research saved — shared with everyone signed in"),
    ).toBeInTheDocument();
    expect(runner).toHaveTextContent(
      "Quick Toggles + Price Range: only 2 competitor websites offer these filters — could not reach 5.",
    );
    expect(remote.rows).toHaveLength(1);
    expect(remote.rows[0]!.file.category).toBe("LED TV");
    expect(openRouter.searches.slice(0, 7)).toEqual([
      ...discoveryQueries("LED TV"),
      ...buildFilterQueries("LED TV"),
    ]);

    // Design: Suggested UI, rationale, and the competitor websites it is taken from.
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Quick Toggles + Price Range" }), {
      button: 0,
      ctrlKey: false,
    });
    const results = screen.getByRole("region", {
      name: "Quick Toggles + Price Range — mobile results",
    });
    expect(within(results).getAllByText("Suggested").length).toBeGreaterThan(0);
    const refs = screen.getByRole("region", { name: "Benchmarks it is taken from" });
    expect(refs).toHaveTextContent("Taken from 2 competitor websites");
    expect(refs).toHaveTextContent("Fewer than 5");
    expect(within(refs).queryByRole("img")).not.toBeInTheDocument();
    expect(refs).toHaveTextContent("Why this website");
    expect(refs).toHaveTextContent("“LED TV buy online” on the web");
    expect(refs).toHaveTextContent("AI note: Same category, consumer price filters.");
    expect(refs).toHaveTextContent("Price range filter: “Filter by Price: Under ₹500”");

    // The Sort & Filter Bar: open the split page and pick a city.
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Sort & Filter Bar" }), {
      button: 0,
      ctrlKey: false,
    });
    const bar = screen.getByRole("region", { name: "Sort & Filter Bar — mobile results" });
    const page = screen.getByRole("dialog", { name: "Sort & Filter Bar filters open" });
    fireEvent.click(within(page).getByRole("button", { name: "City" }));
    fireEvent.click(within(page).getByRole("checkbox", { name: /Delhi/ }));
    expect(within(bar).getByText(/Filter \(1\)/)).toBeInTheDocument();
    expect(within(bar).getByRole("button", { name: "Delhi ✕" })).toBeInTheDocument();

    // Desktop: the same design, its desktop layout (a left sidebar), same tab stays open.
    fireEvent.click(screen.getByRole("button", { name: "Desktop" }));
    const desktop = screen.getByRole("region", { name: "Sort & Filter Bar — desktop results" });
    expect(within(desktop).getByRole("complementary", { name: "Filters" })).toBeInTheDocument();
  });

  it("reopens a saved search without an AI key and without any AI call", async () => {
    const { file } = await researchFile();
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
    expect(list).toHaveTextContent("0 of 5 designs with 5+ sites");
    fireEvent.click(within(list).getByRole("button", { name: "Open Limestone" }));

    // IndiaMART's public search is read again (no key); the saved research is used even
    // though IndiaMART now matches the fixture to "LED TV".
    await waitFor(() => expect(search).toHaveBeenCalledWith("Limestone"));
    expect(await screen.findByText(/Viewing it needs no AI key/)).toBeInTheDocument();
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Supplier Finder" }), {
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
