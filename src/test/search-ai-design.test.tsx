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
import { pageFixture as fixture } from "./search-page-fixture";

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
      groupOrder: ["Smart TV", "Screen Size", "Made-up Filter", "Business type"],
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
      name: "City selector",
      summary: "City first, with a sort bar.",
      patterns: ["location-filter", "moq-filter", "sort-options"],
      groupOrder: ["City", "Business credentials"],
      mobile: {
        placement: "sort-filter-bar",
        openView: "bottom-sheet",
        components: ["toggle-switches", "location-selector", "sort-control", "laser"],
        layout: "City.",
      },
      desktop: {
        placement: "left-sidebar",
        openView: "full-screen-accordion",
        components: ["search-in-filter"],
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
      ["ai-2", "ai", "City selector"],
      ["ai-3", "ai", "Price slider"],
      ["ai-4", "ai", "Spec tiles"],
      // The fifth was unusable: fixed designs fill the six places, marked as such.
      ["ai-5", "fixed", "One Filter Bar"],
      ["ai-6", "fixed", "Bottom Filter Bar"],
      // No AI design showed every filter open, so the fixed one is added.
      ["ai-7", "fixed", "Filters Open"],
    ]);
    // Only the page's filters (City, ISQ, Price, Related) — no business type, no sort.
    expect(specs[0]!.groupOrder).toEqual(["Smart TV", "Screen Size"]);
    // An unknown placement falls back to the fixed design in that slot (Picture Circles).
    expect(specs[1]!.mobile.placement).toBe("bottom-bar");
    expect(specs[1]!.mobile.components).toEqual(["location-selector"]);
    expect(specs[1]!.patterns).toEqual(["location-filter"]);
    const text = corrections.join(" ");
    expect(text).toMatch(/placement “sort-filter-bar” is not allowed/);
    expect(text).toMatch(
      /dropped unknown or extra controls “toggle-switches”, “sort-control”, “laser”/,
    );
    expect(text).toMatch(/not City, ISQ, Price or Related \(“moq-filter”, “sort-options”\)/);
    expect(text).toMatch(/filter names IndiaMART's page does not show/);
    expect(text).toMatch(/spec-filters not offered by any researched competitor/);
    expect(text).toMatch(/No design showed filters open; the fixed “Filters Open” is added/);
    expect(corrections.join(" ")).toMatch(/Design 5 was missing or unusable/);
  });

  it("takes competitor websites from the research, never from the AI's text", () => {
    const [brand, city] = validateFilterDesigns(DESIGNS, filters(), RESEARCH).specs;
    const f = filters();
    const brandConcept = conceptFromSpec(f, RESEARCH, "mobile", brand!);
    expect(brandConcept.references.map((r) => r.site)).toEqual(["shop.example"]);
    expect(brandConcept.rationale[0]).toBe("AI: 1 of 2 competitors filter by brand.");
    expect(brandConcept.groups.slice(0, 2).map((g) => g.label)).toEqual([
      "Smart TV",
      "Screen Size",
    ]);
    const cityConcept = conceptFromSpec(f, RESEARCH, "desktop", city!);
    expect(cityConcept.placement).toBe("left-sidebar");
    expect(cityConcept.references.map((r) => r.site)).toEqual(["b2b.example"]);
    // MOQ is not one of IndiaMART's filters: not a reference quote, not a group.
    expect(cityConcept.references[0]!.evidence.map((e) => e.pattern)).toEqual(["location-filter"]);
    expect(cityConcept.groups.map((g) => g.kind)).toEqual([
      "city",
      "spec",
      "spec",
      "price",
      "category",
    ]);
  });

  it("takes each design's layout only from a real competitor screenshot", () => {
    const answer = {
      designs: [
        {
          ...DESIGNS.designs[0],
          layoutFrom: {
            mobile: { id: "amazon-mobile", adapted: "City and Screen Size as one-tap chips." },
            desktop: { id: "myntra-mobile", adapted: "Wrong device." },
          },
        },
        { ...DESIGNS.designs[1], layoutFrom: { mobile: { id: "made-up-layout" } } },
      ],
    };
    // Research that names its benchmark websites (the electronics group, with Amazon).
    const checked: FilterBenchmarkFile = {
      ...RESEARCH,
      group: { id: "electronics", label: "Electronics & appliances", kind: "E-commerce" },
      competitors: ["amazon.in", "flipkart.com", "croma.com"],
    };
    const { specs, corrections } = validateFilterDesigns(answer, filters(), checked);
    const mobile = conceptFromSpec(filters(), checked, "mobile", specs[0]!);
    // Without that check, no layout source is shown.
    expect(conceptFromSpec(filters(), RESEARCH, "mobile", specs[0]!).layoutSource).toBeUndefined();
    expect(mobile.layoutSource).toEqual({
      from: ["amazon-mobile"],
      adapted: "City and Screen Size as one-tap chips.",
    });
    expect(mobile.rationale.join(" ")).toMatch(
      /Layout taken from amazon.in \(mobile screenshots\)/,
    );
    // A mobile layout cannot be a desktop's source; an unknown id is dropped.
    expect(conceptFromSpec(filters(), checked, "desktop", specs[0]!).layoutSource).toBeUndefined();
    expect(specs[1]!.layoutFrom).toBeUndefined();
    const text = corrections.join(" ");
    expect(text).toMatch(/desktop: “myntra-mobile” is not a desktop competitor layout/);
    expect(text).toMatch(/“made-up-layout” is not a mobile competitor layout/);
  });

  it("takes each design's UI idea only from a researched competitor website", () => {
    const answer = {
      designs: [
        {
          ...DESIGNS.designs[0],
          inspiredBy: { site: "www.shop.example", idea: "Brand chips in a sticky row." },
        },
        {
          ...DESIGNS.designs[1],
          inspiredBy: { site: "made-up.example", idea: "Something." },
        },
      ],
    };
    const { specs, corrections } = validateFilterDesigns(answer, filters(), RESEARCH);
    const concept = conceptFromSpec(filters(), RESEARCH, "mobile", specs[0]!);
    // The link comes from the research, not from the AI's text.
    expect(concept.inspiredBy).toEqual({
      site: "shop.example",
      url: "https://shop.example/tv",
      idea: "Brand chips in a sticky row.",
    });
    expect(specs[1]!.inspiredBy).toBeUndefined();
    expect(corrections.join(" ")).toMatch(
      /“made-up.example” is not one of the researched competitor websites/,
    );
  });
});

describe("Generate 6 AI Designs in Search Genie", () => {
  beforeEach(() => window.localStorage.clear());

  it("three models design two each, Claude recommends one, saved and shown without a key later", async () => {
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
    const prompts: Record<string, string> = {};
    const aiFetch = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      if (!init?.body) return json({ data: [] });
      const body = JSON.parse(String(init.body)) as {
        model: string;
        messages: { content: string }[];
      };
      prompts[body.model] = body.messages[0]!.content;
      const answer = (content: unknown) =>
        json({
          choices: [{ message: { content: JSON.stringify(content) } }],
          usage: { cost: 0.004 },
        });
      switch (body.model) {
        case "meta/muse-spark-1.3":
          return answer({ designs: DESIGNS.designs.slice(0, 2) });
        case "openai/gpt-6.2-sol":
          return answer({ designs: DESIGNS.designs.slice(2, 4) });
        case "moonshotai/kimi-k3":
          return json({ error: { message: "provider overloaded" } }, 503);
        case "anthropic/claude-sonnet-5.5":
          return answer({
            recommended: "ai-2",
            reasons: ["City first, the most important filter for B2B buyers."],
          });
        default:
          return answer({});
      }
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
    const button = screen.getByRole("button", { name: "Generate 6 AI Designs" });
    await waitFor(() =>
      expect(screen.getByText(/Add your AI key above to get AI designs/)).toBeInTheDocument(),
    );
    expect(button).toBeDisabled();
    fireEvent.change(screen.getByLabelText("OpenRouter key"), {
      target: { value: "sk-or-v1-test" },
    });
    expect(
      screen.getByText(
        /meta\/muse-spark-1.3, openai\/gpt-6.2-sol, moonshotai\/kimi-k3 design 6 filter UIs.*anthropic\/claude-sonnet-5.5 recommends one/,
      ),
    ).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Generate 6 AI Designs" }));
    });
    const result = await screen.findByRole("status", { name: "AI design result" });
    expect(result).toHaveTextContent(
      "4 of 6 designs by AI: meta/muse-spark-1.3 2, openai/gpt-6.2-sol 2, moonshotai/kimi-k3 0.",
    );
    expect(result).toHaveTextContent(
      "Recommended by anthropic/claude-sonnet-5.5: “City selector”.",
    );
    // A failed model is reported; fixed designs fill its places.
    expect(result).toHaveTextContent(
      "moonshotai/kimi-k3 gave 0 of 2 designs (HTTP 503 — provider overloaded)",
    );
    // Each model is asked for two; only the first for the design with filters open.
    expect(prompts["meta/muse-spark-1.3"]).toContain('{"designs": [ 2 objects ]}');
    expect(prompts["meta/muse-spark-1.3"]).toContain("At least ONE design must show");
    expect(prompts["openai/gpt-6.2-sol"]).toContain("Another designer makes the design");
    // Claude sees the checked designs, who made them and their competitor websites.
    expect(prompts["anthropic/claude-sonnet-5.5"]).toContain('"madeBy": "openai/gpt-6.2-sol"');
    expect(prompts["anthropic/claude-sonnet-5.5"]).toContain('"id": "ai-6"');
    expect(result).toHaveTextContent("Saved with the research");
    expect(remote.rows).toHaveLength(2);
    expect(remote.rows[1]!.file.aiDesign).toMatchObject({
      models: ["meta/muse-spark-1.3", "openai/gpt-6.2-sol", "moonshotai/kimi-k3"],
      recommendation: { id: "ai-2", name: "City selector", model: "anthropic/claude-sonnet-5.5" },
    });
    expect(remote.rows[1]!.file.aiDesign?.designs).toHaveLength(4);

    const showsRecommendation = () => {
      expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual([
        "Current IndiaMART",
        "Brand-first chips",
        "City selector★",
        "Price slider",
        "Spec tiles",
        "One Filter Bar",
        "Bottom Filter Bar",
        "Filters Open",
      ]);
      expect(screen.getByRole("region", { name: "Recommended design" })).toHaveTextContent(
        "Recommended: City selector picked by anthropic/claude-sonnet-5.5 from the 7 designs",
      );
    };
    showsRecommendation();
    // The recommended design opens first, saying who designed it.
    expect(screen.getByRole("tab", { name: /City selector/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    // The design's own description (name, summary, designer, layout text) is not shown.
    expect(screen.queryByText(/^Designed by /)).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Benchmarks it is taken from" })).toHaveTextContent(
      "b2b.example",
    );
    unmount();

    // Later, without a key: Saved searches opens the AI designs and the recommendation.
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
    expect(
      screen.getByText(
        /AI designs by meta\/muse-spark-1.3, openai\/gpt-6.2-sol, moonshotai\/kimi-k3/,
      ),
    ).toBeInTheDocument();
    showsRecommendation();
    for (const call of aiFetch.mock.calls as unknown as [unknown, RequestInit | undefined][]) {
      expect(call[1]?.body).toBeUndefined();
    }
  }, 60_000);
});
