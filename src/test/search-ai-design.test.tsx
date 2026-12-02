import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PdpStudio } from "@/components/pdp/studio";
import { validateFilterDesigns } from "@/lib/ai/filter-design";
import { mapSearchResults, type SearchResult } from "@/lib/indiamart/product";
import { mapSearchFilters } from "@/lib/indiamart/search-filters";
import { createMemoryCache, createMemoryRemote } from "@/lib/pdp/mcat-config-store";
import { FILTER_BENCHMARK_APP, type FilterBenchmarkFile } from "@/lib/search/filter-benchmark";
import { createMemoryFilterBenchmarkRemote } from "@/lib/search/filter-benchmark-store";
import { conceptFromSpec } from "@/lib/search/filter-concepts";
import fixture from "./fixtures-search-led-tv.json";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

/** Saved research for "LED TV" (the fixture's matched category). */
const RESEARCH: FilterBenchmarkFile = {
  app: FILTER_BENCHMARK_APP,
  version: 1,
  category: "LED TV",
  researchedAt: "2026-12-01",
  method: "test",
  competitors: [],
  entries: [
    {
      site: "shop.example",
      type: "ecommerce",
      url: "https://shop.example/tv",
      status: "inspected",
      inspectedAt: "2026-12-01",
      observations: [
        { pattern: "price-filter", note: "Price", evidence: "Filter by Price: Under ₹500" },
        { pattern: "brand-filter", note: "Brand", evidence: "Brand: Samsung, LG" },
      ],
      applicability: "x",
    },
    {
      site: "b2b.example",
      type: "b2b",
      url: "https://b2b.example/tv",
      status: "inspected",
      inspectedAt: "2026-12-01",
      observations: [
        { pattern: "location-filter", note: "City", evidence: "Supplier Location: Delhi" },
        { pattern: "moq-filter", note: "MOQ", evidence: "Min. Order: 10" },
      ],
      applicability: "x",
    },
  ],
};

const DESIGNS = {
  designs: [
    {
      name: "Brand-first chips",
      summary: "Brand chips under the search bar.",
      patterns: ["brand-filter"],
      groupOrder: ["Brand", "Screen Size", "Made-up Filter"],
      mobile: {
        placement: "chip-row",
        openView: "bottom-sheet",
        components: ["quick-chips", "applied-pills"],
        layout: "Brand chips.",
      },
      desktop: {
        placement: "top-filter-bar",
        openView: "dropdown",
        components: ["dropdown-chips"],
        layout: "Top bar.",
      },
      reasons: ["1 of 2 competitors filter by brand."],
    },
    {
      name: "Supplier switches",
      summary: "Switches for supplier filters.",
      patterns: ["location-filter", "moq-filter"],
      groupOrder: ["City", "Business credentials"],
      mobile: {
        placement: "floating-orb",
        openView: "bottom-sheet",
        components: ["toggle-switches", "location-selector", "laser"],
        layout: "Switches.",
      },
      desktop: {
        placement: "left-sidebar",
        openView: "full-screen-accordion",
        components: ["toggle-switches"],
        layout: "Sidebar.",
      },
      reasons: ["b2b.example offers supplier location and MOQ."],
    },
    {
      name: "Price slider",
      patterns: ["price-filter"],
      groupOrder: ["Price (per Piece)"],
      mobile: {
        placement: "filter-button",
        openView: "bottom-sheet",
        components: ["price-slider"],
      },
      desktop: { placement: "top-filter-bar", openView: "dropdown", components: ["price-inputs"] },
      reasons: [],
    },
    {
      name: "Spec tiles",
      patterns: ["spec-filters"],
      groupOrder: ["Screen Size"],
      mobile: {
        placement: "filter-button",
        openView: "full-screen-split",
        components: ["text-tiles", "segmented-control"],
      },
      desktop: { placement: "top-filter-bar", openView: "dropdown", components: ["text-tiles"] },
    },
    { summary: "No name — unusable." },
  ],
};

const filters = () => mapSearchFilters(fixture, "led tv");

describe("AI search filter designs are checked", () => {
  it("keeps only the app's building blocks and IndiaMART's filters, and records each correction", () => {
    const { specs, corrections } = validateFilterDesigns(DESIGNS, filters(), RESEARCH);
    expect(specs.map((s) => [s.id, s.source, s.name])).toEqual([
      ["ai-1", "ai", "Brand-first chips"],
      ["ai-2", "ai", "Supplier switches"],
      ["ai-3", "ai", "Price slider"],
      ["ai-4", "ai", "Spec tiles"],
      // The fifth was unusable: a fixed design fills in, marked as such.
      ["ai-5", "fixed", "Full Filter Panel"],
    ]);
    expect(specs[0]!.groupOrder).toEqual(["Brand", "Screen Size"]);
    expect(specs[1]!.mobile.placement).toBe("filter-button");
    expect(specs[1]!.mobile.components).toEqual(["toggle-switches", "location-selector"]);
    expect(corrections.join(" ")).toMatch(/placement “floating-orb” is not allowed/);
    expect(corrections.join(" ")).toMatch(/dropped unknown or extra controls “laser”/);
    expect(corrections.join(" ")).toMatch(/filter names IndiaMART's search does not have/);
    expect(corrections.join(" ")).toMatch(/spec-filters not offered by any researched competitor/);
    expect(corrections.join(" ")).toMatch(/Design 5 was missing or unusable/);
  });

  it("takes competitor websites from the research, never from the AI's text", () => {
    const [brand, supplier] = validateFilterDesigns(DESIGNS, filters(), RESEARCH).specs;
    const f = filters();
    const brandConcept = conceptFromSpec(f, RESEARCH, "mobile", brand!);
    expect(brandConcept.references.map((r) => r.site)).toEqual(["shop.example"]);
    expect(brandConcept.rationale[0]).toBe("AI: 1 of 2 competitors filter by brand.");
    expect(brandConcept.groups.slice(0, 2).map((g) => g.label)).toEqual(["Brand", "Screen Size"]);
    const supplierConcept = conceptFromSpec(f, RESEARCH, "desktop", supplier!);
    expect(supplierConcept.placement).toBe("left-sidebar");
    expect(supplierConcept.references.map((r) => r.site)).toEqual(["b2b.example"]);
    // MOQ: no IndiaMART data → a Suggested switch, no options.
    expect(supplierConcept.toggles[0]).toMatchObject({ label: "Min. order", option: "" });
  });
});

describe("Generate 5 AI Designs in Search Genie", () => {
  beforeEach(() => window.localStorage.clear());

  it("designs with the AI key, saves the designs with the research, and shows them without a key later", async () => {
    const remote = createMemoryFilterBenchmarkRemote({
      sets: [
        {
          id: 1,
          uploadedBy: "a@indiamart.com",
          uploadedAt: "2026-11-01T09:00:00Z",
          file: RESEARCH,
        },
      ],
    });
    const aiFetch = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      if (!init?.body) return json({ data: [] });
      return json({
        choices: [{ message: { content: JSON.stringify(DESIGNS) } }],
        usage: { cost: 0.004 },
      });
    });
    const search = vi.fn(async (query: string): Promise<SearchResult> => ({
      ok: true,
      matches: mapSearchResults(fixture),
      filters: mapSearchFilters(fixture, query),
    }));
    const mcatStorage = {
      remote: createMemoryRemote({ email: "tester@indiamart.com" }),
      cache: createMemoryCache(),
    };
    const { unmount } = render(
      <PdpStudio
        productSearch={search}
        aiFetch={aiFetch as unknown as typeof fetch}
        filterBenchmarkRemote={remote}
        mcatStorage={mcatStorage}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Search", pressed: false }));
    fireEvent.change(screen.getByLabelText("Category"), { target: { value: "led tv" } });
    fireEvent.click(screen.getByRole("button", { name: "Read IndiaMART filters" }));
    await screen.findByText("Step 3 — Filter designs");
    const button = screen.getByRole("button", { name: "Generate 5 AI Designs" });
    await waitFor(() =>
      expect(screen.getByText(/Add your AI key above to get AI designs/)).toBeInTheDocument(),
    );
    expect(button).toBeDisabled();
    fireEvent.change(screen.getByLabelText("OpenRouter key"), {
      target: { value: "sk-or-v1-test" },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Generate 5 AI Designs" }));
    });
    const result = await screen.findByRole("status", { name: "AI design result" });
    expect(result).toHaveTextContent("4 of 5 designs by");
    expect(result).toHaveTextContent("Saved with the research");
    expect(result).toHaveTextContent("Corrected:");
    // Saved as a new research row (the newest for the category) with the AI designs.
    expect(remote.rows).toHaveLength(2);
    expect(remote.rows[1]!.file.aiDesign?.designs).toHaveLength(4);

    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual([
      "Current IndiaMART",
      "Brand-first chips",
      "Supplier switches",
      "Price slider",
      "Spec tiles",
      "Full Filter Panel",
    ]);
    expect(
      screen.getByRole("region", { name: "Brand-first chips — mobile results" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Benchmarks it is taken from" })).toHaveTextContent(
      "shop.example",
    );
    unmount();

    // Later, without a key: Saved searches opens the AI designs, with no AI call.
    window.localStorage.clear();
    aiFetch.mockClear();
    render(
      <PdpStudio
        productSearch={search}
        aiFetch={aiFetch as unknown as typeof fetch}
        filterBenchmarkRemote={remote}
        mcatStorage={mcatStorage}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Search", pressed: false }));
    fireEvent.click(await screen.findByRole("button", { name: "Saved searches (1)" }));
    const list = await screen.findByRole("list", { name: "Saved searches" });
    fireEvent.click(within(list).getByRole("button", { name: "Open LED TV" }));
    expect(await screen.findByRole("tab", { name: "Brand-first chips" })).toBeInTheDocument();
    expect(screen.getByText(/AI designs by test|AI designs by/)).toBeInTheDocument();
    for (const call of aiFetch.mock.calls as unknown as [unknown, RequestInit | undefined][]) {
      expect(call[1]?.body).toBeUndefined();
    }
  });
});
