import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PdpStudio } from "@/components/pdp/studio";
import { DesktopResults, MobileOpen, MobileResults } from "@/components/search/filter-preview";
import { mapSearchResults, type SearchResult } from "@/lib/indiamart/product";
import { mapSearchFilters } from "@/lib/indiamart/search-filters";
import { fixedSpecs, generateFilterConcepts } from "@/lib/search/filter-concepts";
import { listingCardType } from "@/lib/search/listing-card";
import {
  ALL_GROUPS,
  GENERAL_GROUP,
  groupById,
  groupFor,
  normalizeDomain,
  onDomains,
} from "@/lib/search/competitors";
// A trimmed copy of a real m.indiamart.com search response for "led tv".
import fixture from "./fixtures-search-led-tv.json";

const filters = () => mapSearchFilters(fixture, "led tv");

describe("Search filter data from IndiaMART", () => {
  it("reads every filter group from the response, nothing more", () => {
    const f = filters();
    expect(f.totalResults).toBe(1780);
    expect(f.categoryName).toBe("LED TV");
    expect(f.priceUnit).toBe("Piece");
    const byId = Object.fromEntries(f.groups.map((g) => [g.id, g]));
    expect(byId["price"]!.options.map((o) => o.label)).toEqual([
      "Below ₹8,000",
      "₹8,001 - ₹10,000",
      "₹10,001 - ₹15,000",
      "Above ₹15,001",
    ]);
    expect(byId["city"]!.options[0]).toEqual({ label: "Delhi", count: 3899 });
    expect(byId["business"]!.options.map((o) => o.label)).not.toContain("All");
    expect(byId["credential"]!.options.map((o) => o.label)).toContain("GST registered 3+ years");
    expect(byId["category"]!.options[0]!.label).toBe("LED TV");
  });

  it("merges spec attributes, drops enquiry fields, and puts buyer-asked specs first", () => {
    const specs = filters().groups.filter((g) => g.kind === "spec");
    const labels = specs.map((g) => g.label);
    expect(labels).not.toContain("Quantity");
    expect(labels).not.toContain("Quantity Unit");
    expect(labels.filter((l) => l === "Brand")).toHaveLength(1);
    // Buyer-asked first; among them, the one stated by more listings first.
    expect(specs.slice(0, 2).map((g) => [g.label, g.buyerAsked, g.listingsWithSpec])).toEqual([
      ["Screen Size", true, 2],
      ["Brand", true, 1],
    ]);
    expect(specs.find((g) => g.label === "Smart TV")).toMatchObject({
      buyerAsked: false,
      listingsWithSpec: 3,
    });
  });

  it("decodes prices and keeps listing ratings", () => {
    const [first] = mapSearchResults(fixture);
    expect(first!.price).toBe("₹ 1.65 Lakh/Piece");
    expect(first).toMatchObject({ rating: 4.6, ratingCount: 33, gstVerified: true });
  });

  it("uses https for IndiaMART CDN images and rejects other http images", () => {
    const listing = (image: string) => ({
      fields: { displayid: "1234567", title: "LED TV", image },
    });
    const [cdn, other] = mapSearchResults({
      results: [
        listing("http://5.imimg.com/data5/a-125x125.jpg"),
        listing("http://example.com/a.jpg"),
      ],
    });
    expect(cdn!.thumbnail).toBe("https://5.imimg.com/data5/a-125x125.jpg");
    expect(other!.thumbnail).toBe("");
  });

  it("reads listing card fields the way IndiaMART's search card does", () => {
    const [m] = mapSearchResults({
      results: [
        {
          fields: {
            displayid: "1234567",
            title: "Site Office Prefabricated Guest House",
            indiaPriceFormat: "₹ 450/Sq ft",
            standardPriceUnit: "&#8377; 450/sq ft",
            isq: ["Built Type==Prefab", "Material==FRP", "broken row"],
            memberSinceDisplay: "13 Years",
            pns_success_ratio: 82,
            tscode: "shallomprefab",
            iildisplayflag: "true",
            pns: 7942550323,
            zoomed_image: "http://5.imimg.com/data5/x-500x500.jpg",
          },
        },
      ],
    });
    expect(m!.card).toEqual({
      image: "https://5.imimg.com/data5/x-500x500.jpg",
      priceValue: "₹ 450",
      priceUnit: "/Sq ft",
      standardPrice: "(₹ 450/sq ft)",
      isqs: [
        { name: "Built Type", value: "Prefab" },
        { name: "Material", value: "FRP" },
      ],
      years: "13 yrs",
      responseRate: 82,
      trustSeal: true,
      whatsApp: true,
      callable: true,
    });
    const [bare] = mapSearchResults({
      results: [
        {
          fields: {
            displayid: "7654321",
            title: "No extras",
            pns_success_ratio: 40,
            iildisplayflag: "0",
          },
        },
      ],
    });
    // Under 60% response is not shown; MiniPDP-only listings get no WhatsApp; no phone, no Call Now.
    expect(bare!.card).toMatchObject({
      responseRate: undefined,
      whatsApp: false,
      callable: false,
      trustSeal: false,
      priceValue: "",
    });
  });

  it("uses IndiaMART's compact card only for its listed MCATs", () => {
    const f = filters();
    const [m] = mapSearchResults(fixture);
    expect(listingCardType(m!, f)).toBe("tag");
    expect(listingCardType({ ...m!, mcatIds: ["29670"] }, f)).toBe("compact");
    const pipe = { ...f, current: { ...f.current, topmostMcatId: "33646" } };
    expect(listingCardType(m!, pipe)).toBe("compact");
  });

  it("gives empty filters for an unknown response", () => {
    expect(mapSearchFilters({ unexpected: true }, "x").groups).toEqual([]);
    expect(mapSearchFilters(null, "x").groups).toEqual([]);
  });

  it("models today's IndiaMART filter area with IndiaMART's own rules", () => {
    const base = {
      city: ["Delhi", "10", "Noida", "5"],
      categoryNames: [{ name: "Prefabricated Houses" }, { name: "Wooden House" }],
      price_filter_data: [
        { unit: "sq ft", priceSource: "raw", minPrice: 14, maxPrice: 85000, buckets50: [{ c: 3 }] },
      ],
    };
    // Inline ISQ dropdowns come from subcat_filters.isqs, led by a Price chip.
    const prefab = mapSearchFilters(
      {
        ...base,
        catidSrch: "648",
        subcat_filters: { isqs: [{ name: "Built Type", values: ["Prefab", "Modular"] }] },
      },
      "prefabricated houses",
    ).current;
    expect(prefab).toMatchObject({
      cities: ["Delhi", "Noida"],
      showCategoryRow: true,
      inlineIsqs: [{ name: "Built Type", options: ["Prefab", "Modular"] }],
      priceChip: true,
      priceInline: false,
      heroQuery: null,
    });
    // The price graph only for the category group im-lite lists (178).
    const limestone = mapSearchFilters({ ...base, catidSrch: "178" }, "limestone").current;
    expect(limestone).toMatchObject({ priceInline: true, inlineIsqs: [], priceChip: false });
    // A rewritten query shows "Showing results for".
    const pipe = mapSearchFilters(
      {
        ...base,
        catidSrch: "489",
        query_breakup: [{ attr_name: "hero_query", attr_value: "mild steel pipe" }],
      },
      "ms pipe",
    ).current;
    expect(pipe).toMatchObject({
      priceInline: false,
      inlineIsqs: [],
      heroQuery: { hero: "mild steel pipe", others: [] },
    });
    // Category row hidden when it only repeats the query.
    const single = mapSearchFilters({ categoryNames: [{ name: "LED TV" }] }, "led tv").current;
    expect(single.showCategoryRow).toBe(false);
  });

  it("reads the price histogram per unit", () => {
    const [h] = filters().priceHistograms;
    expect(h).toMatchObject({ unit: "piece", min: 12, max: 3299990, productCount: 12319 });
    expect(h!.buckets).toHaveLength(20);
  });
});

const fakeSearch = () =>
  vi.fn(async (query: string): Promise<SearchResult> => ({
    ok: true,
    matches: mapSearchResults(fixture),
    filters: mapSearchFilters(fixture, query),
  }));

function openSearchAndRead(term = "led tv") {
  fireEvent.click(screen.getByRole("button", { name: "Search", pressed: false }));
  fireEvent.change(screen.getByLabelText("Category"), { target: { value: term } });
  fireEvent.click(screen.getByRole("button", { name: "Read IndiaMART filters" }));
}

describe("Category groups and their benchmark websites", () => {
  it("puts a search in the group its keyword or IndiaMART category matches", () => {
    const fashion = groupFor(["kurtis", "Ladies Kurti"]);
    expect([fashion.id, fashion.kind]).toEqual(["fashion", "E-commerce"]);
    expect(fashion.domains).toEqual([
      "myntra.com",
      "amazon.in",
      "ajio.com",
      "nykaafashion.com",
      "meesho.com",
    ]);
    const prefab = groupFor(["prefabricated structures", "Prefabricated Structures"]);
    expect([prefab.id, prefab.kind]).toEqual(["construction", "B2B"]);
    expect(prefab.domains).toContain("tradeindia.com");
    expect(prefab.domains).not.toContain("nykaa.com");
    expect(groupFor(["led tv", "LED TV"]).id).toBe("electronics");
    expect(groupFor(["pest control", ""]).kind).toBe("Listings");
    // Nothing matched: the general group.
    expect(groupFor(["xyzqwertyabc", ""])).toBe(GENERAL_GROUP);
    expect(groupById("fashion")).toBe(fashion);
    expect(groupById("nope")).toBe(GENERAL_GROUP);
    expect(ALL_GROUPS.flatMap((g) => g.domains).every((d) => !d.includes("indiamart"))).toBe(true);
  });

  it("accepts typed websites, never IndiaMART, and matches subdomains", () => {
    expect(normalizeDomain("https://www.Myntra.com/kurtis")).toBe("myntra.com");
    expect(normalizeDomain("snapdeal.com")).toBe("snapdeal.com");
    expect(normalizeDomain("dir.indiamart.com")).toBeNull();
    expect(normalizeDomain("not a site")).toBeNull();
    expect(onDomains("https://m.alibaba.com/x", ["alibaba.com"])).toBe(true);
    expect(onDomains("https://notalibaba.com/x", ["alibaba.com"])).toBe(false);
  });
});

describe("Search mode in the app", () => {
  beforeEach(() => window.localStorage.clear());

  it("shows the current IndiaMART filter area, then mobile and desktop redesigns", async () => {
    const search = fakeSearch();
    render(<PdpStudio productSearch={search} />);
    expect(screen.getByText("Step 1 — Brief")).toBeVisible();
    openSearchAndRead();
    expect(screen.getByRole("button", { name: "Search", pressed: true })).toBeInTheDocument();
    expect(screen.queryByText("Step 1 — Brief")).not.toBeVisible();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Search Genie");
    expect(screen.queryByText("Filter data from IndiaMART")).not.toBeInTheDocument();
    await waitFor(() => expect(search).toHaveBeenCalledWith("led tv"));

    // Baseline: today's IndiaMART filter area with this search's data.
    const current = await screen.findByRole("region", {
      name: "Current IndiaMART — mobile results",
    });
    expect(within(current).getByText("Near Me")).toBeInTheDocument();
    expect(within(current).getByText("All India ⓧ")).toBeInTheDocument();
    // LED TV is not in the price-graph category group and has no inline ISQs.
    expect(within(current).queryByText("Filter Price")).not.toBeInTheDocument();
    expect(screen.getByText(/no filter row for this category/)).toBeInTheDocument();

    // Not signed in: research cannot run, and says why.
    const runner = screen.getByLabelText("Benchmark research");
    expect(within(runner).getByRole("button", { name: "Run benchmark research" })).toBeDisabled();
    expect(runner).toHaveTextContent("Sign in with your @indiamart.com email first");

    // Listings are IndiaMART's own search card, the same in the baseline and every design.
    const card = within(current).getAllByRole("listitem", { name: "100 Inch Tizen Led TV" })[0]!;
    expect(within(card).getByText("₹ 1.65 Lakh")).toBeInTheDocument();
    expect(within(card).getByText("/Piece")).toBeInTheDocument();
    expect(within(card).getByText("Best Price")).toBeInTheDocument();
    // Six designs for every keyword, each laid out from real competitor screenshots.
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual([
      "Current IndiaMART",
      "Filters Open",
      "Picture Circles",
      "Category Cards + Dropdowns",
      "Two-Row Chips",
      "One Filter Bar",
      "Bottom Filter Bar",
    ]);
    expect(
      screen.getByText(/Run the benchmark research in Step 2 to see which competitor websites/),
    ).toBeInTheDocument();
    // Before research, no layout source is shown: it is not yet checked against this
    // keyword's benchmark websites.
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Filters Open" }), {
      button: 0,
      ctrlKey: false,
    });
    expect(screen.queryByRole("region", { name: "Layout taken from" })).not.toBeInTheDocument();
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Current IndiaMART" }), {
      button: 0,
      ctrlKey: false,
    });

    // Desktop: today's dir.indiamart.com filter area, rebuilt from the live page.
    fireEvent.click(screen.getByRole("button", { name: "Desktop" }));
    const desk = screen.getByRole("region", { name: "Current IndiaMART — desktop results" });
    expect(within(desk).getByRole("heading", { name: "Led tv" })).toBeInTheDocument();
    expect(within(desk).getByText("led tv ✎")).toBeInTheDocument();
    expect(within(desk).getByLabelText("Cities")).toHaveTextContent("All India ⓧ");
    expect(within(desk).getByLabelText("Related categories")).toHaveTextContent("LED TV");
    // LED TV: no inline ISQs or price graph, so "Advanced Search" sits by the title.
    expect(within(desk).getByText("Advanced Search")).toBeInTheDocument();
    expect(within(desk).queryByLabelText("Price filter")).not.toBeInTheDocument();
    expect(within(desk).getAllByText("Contact Supplier").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "Mobile" }));

    // Back to PDP keeps the brief; Search keeps its result.
    fireEvent.click(screen.getByRole("button", { name: "PDP" }));
    expect(screen.getByText("Step 1 — Brief")).toBeVisible();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("PDP Genie");
    fireEvent.click(screen.getByRole("button", { name: "Search", pressed: false }));
    expect(
      screen.getByRole("region", { name: "Current IndiaMART — mobile results" }),
    ).toBeInTheDocument();
  });

  it("a new keyword replaces the old results, even when the new search fails", async () => {
    const search = vi
      .fn<(query: string) => Promise<SearchResult>>()
      .mockImplementationOnce(async (query) => ({
        ok: true,
        matches: mapSearchResults(fixture),
        filters: mapSearchFilters(fixture, query),
      }))
      .mockImplementationOnce(async () => ({
        ok: false,
        error: "IndiaMART search answered HTTP 500.",
      }));
    render(<PdpStudio productSearch={search} />);
    openSearchAndRead("led tv");
    expect(await screen.findByText("Step 3 — Filter designs")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Category"), { target: { value: "cement" } });
    fireEvent.click(screen.getByRole("button", { name: "Read IndiaMART filters" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("HTTP 500");
    expect(screen.queryByText("Step 3 — Filter designs")).not.toBeInTheDocument();
  });

  it("shows IndiaMART's error and changes nothing", async () => {
    const search = vi.fn(async (): Promise<SearchResult> => ({
      ok: false,
      error: "IndiaMART search answered HTTP 500.",
    }));
    render(<PdpStudio productSearch={search} />);
    openSearchAndRead();
    expect(await screen.findByRole("alert")).toHaveTextContent("HTTP 500");
    expect(screen.queryByText("Step 3 — Filter designs")).not.toBeInTheDocument();
  });
});

describe("Rich filter controls", () => {
  it("draws colour swatches only for named colours, and related categories as pictures", () => {
    const body = {
      ...fixture,
      subcat_filters: {
        isqs: [
          {
            name: "Color",
            values: [{ value: "Black" }, { value: "Multicolor" }, { value: "Teak" }],
          },
        ],
      },
      categoryNames: [
        { name: "Laptop Bags", smallimg: "https://5.imimg.com/data5/laptop-bag.jpg" },
        { name: "School Bags" },
      ],
    };
    const filters = mapSearchFilters(body, "bags");
    const concept = generateFilterConcepts(filters, null, "mobile").find(
      (c) => c.id === "all-open",
    )!;
    const { rerender } = render(
      <MobileResults
        concept={concept}
        filters={filters}
        matches={[]}
        selected={new Set()}
        onToggle={() => {}}
      />,
    );
    const colour = screen.getByLabelText("Color options");
    expect(colour.querySelectorAll(".im-s-swatch")).toHaveLength(2); // Teak: no swatch
    // Category Cards + Dropdowns (AJIO) shows related categories as pictures.
    const picker = generateFilterConcepts(filters, null, "mobile").find(
      (c) => c.id === "category-cards",
    )!;
    rerender(
      <MobileResults
        concept={picker}
        filters={filters}
        matches={[]}
        selected={new Set()}
        onToggle={() => {}}
      />,
    );
    const pictures = screen.getByLabelText("Related categories pictures");
    expect(pictures.querySelectorAll("img")).toHaveLength(1); // only IndiaMART's own picture
    expect(pictures).toHaveTextContent("School Bags");
  });
});

describe("Designs laid out from competitor screenshots", () => {
  const body = {
    ...fixture,
    subcat_filters: {
      isqs: [
        { name: "Screen Size", values: [{ value: "32 inch" }, { value: "43 inch" }] },
        { name: "Color", values: [{ value: "Black" }] },
      ],
    },
    categoryNames: [
      { name: "Smart TV", smallimg: "https://5.imimg.com/data5/smart-tv.jpg" },
      { name: "Android TV" },
    ],
  };
  const filters = () => mapSearchFilters(body, "led tv");
  const design = (id: string, device: "mobile" | "desktop" = "mobile") =>
    generateFilterConcepts(filters(), null, device).find((c) => c.id === id)!;
  const show = (id: string) =>
    render(
      <MobileResults
        concept={design(id)}
        filters={filters()}
        matches={[]}
        selected={new Set()}
        onToggle={() => {}}
      />,
    );

  it("names the real screenshot every layout is taken from, on both devices", () => {
    for (const spec of fixedSpecs()) {
      expect(spec.layoutFrom?.mobile?.from.length).toBeGreaterThan(0);
      expect(spec.layoutFrom?.desktop?.from.length).toBeGreaterThan(0);
    }
    const spec = (id: string) => fixedSpecs().find((s) => s.id === id)!;
    expect(spec("picture-circles").layoutFrom?.mobile?.from).toEqual(["myntra-mobile"]);
    expect(spec("two-row-chips").layoutFrom?.desktop?.from).toEqual(["flipkart-desktop"]);
    // Before research checks them against the keyword's benchmark websites, none is named.
    for (const c of generateFilterConcepts(filters(), null, "mobile")) {
      expect(c.layoutSource).toBeUndefined();
      expect(c.rationale.join(" ")).not.toMatch(/Layout taken from/);
    }
  });

  it("Filters Open leads the city row with Near Me and All India (TradeIndia, ExportersIndia)", () => {
    show("all-open");
    const city = screen.getByLabelText("City options");
    expect(city).toHaveTextContent("Near Me");
    expect(city).toHaveTextContent("All India");
  });

  it("Picture Circles: related categories as circles and a Filters bar at the bottom (Myntra)", () => {
    show("picture-circles");
    const circles = screen.getByLabelText("Related categories circles");
    expect(circles.querySelectorAll("img")).toHaveLength(1); // only IndiaMART's own picture
    expect(circles).toHaveTextContent("Android TV");
    expect(screen.getByLabelText("Bottom filter bar")).toHaveTextContent("Filters");
    expect(screen.queryByText(/Sort/)).not.toBeInTheDocument();
  });

  it("Category Cards + Dropdowns: pictures, then a filter icon and dropdown chips (AJIO)", () => {
    show("category-cards");
    expect(screen.getByLabelText("Related categories pictures")).toBeInTheDocument();
    const chips = screen.getByLabelText("Filter chips");
    expect(within(chips).getByLabelText("All filters")).toBeInTheDocument();
    expect(chips).toHaveTextContent("City ▾");
    expect(chips).toHaveTextContent("Screen Size ▾");
  });

  it("Two-Row Chips: one-tap values, then dropdowns; the icon opens a drawer (Amazon)", () => {
    show("two-row-chips");
    expect(
      within(screen.getByLabelText("Filter chips")).getByRole("button", { name: "32 inch" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Filter dropdowns")).toHaveTextContent("Color ▾");
    cleanup();
    render(
      <MobileOpen
        concept={design("two-row-chips")}
        filters={filters()}
        matches={[]}
        selected={new Set()}
        onToggle={() => {}}
      />,
    );
    const drawer = screen.getByRole("dialog", { name: "Two-Row Chips filters open" });
    expect(drawer).toHaveClass("im-s-drawer");
    expect(within(drawer).getByLabelText("Related categories links")).toHaveTextContent(
      "Smart TV",
    );
  });

  it("One Filter Bar: City ▾ | top ISQ ▾ | Filters in one bar (Meesho, Flipkart)", () => {
    show("filter-bar");
    const bar = screen.getByLabelText("Filter bar");
    expect(bar).toHaveTextContent("City ▾");
    expect(bar).toHaveTextContent("Screen Size ▾");
    expect(bar).toHaveTextContent("Filters");
  });

  it("Bottom Filter Bar: nothing above the listings, Related | Filters at the bottom", () => {
    show("bottom-bar");
    expect(screen.queryByLabelText("Filter chips")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Bottom filter bar")).toHaveTextContent("Related categories");
  });

  it("desktop sidebars: links first (Amazon), folded sections (Nykaa)", () => {
    const desk = (id: string) =>
      render(
        <DesktopResults
          concept={design(id, "desktop")}
          filters={filters()}
          matches={[]}
          selected={new Set()}
          onToggle={() => {}}
        />,
      );
    desk("picture-circles");
    expect(
      within(screen.getByRole("complementary", { name: "Filters" })).getByLabelText(
        "Related categories links",
      ),
    ).toBeInTheDocument();
    cleanup();
    desk("bottom-bar");
    const side = screen.getByRole("complementary", { name: "Filters" });
    const city = within(side).getByRole("button", { name: "City +" });
    expect(city).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(city);
    expect(within(side).getByRole("button", { name: "City −" })).toBeInTheDocument();
  });
});
