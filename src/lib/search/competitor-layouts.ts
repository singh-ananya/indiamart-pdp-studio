/**
 * Competitor filter layouts, read from real screenshots of their search pages. A layout
 * depends on the website, not on the keyword (Myntra's filter screen looks the same for
 * sandals and sarees), so one entry per site and device serves every keyword; the
 * keyword's own filters always come from IndiaMART.
 *
 * Sources (Dec 2026): screenshots the user took on their phone / laptop, and automatic
 * screenshots (thum.io) of public pages taken while testing. `seen` describes only what
 * the screenshot shows. Sort, deals, delivery pincodes and ads are ignored — IndiaMART
 * does not use them. Never add a layout without a screenshot behind it.
 */

export type LayoutCapture = "your screenshot" | "automatic screenshot";

export interface CompetitorLayout {
  site: string;
  url: string;
  device: "mobile" | "desktop";
  /** The search the screenshot was taken for. */
  keyword: string;
  capturedBy: LayoutCapture;
  capturedAt: string;
  /** What the screenshot shows (filter area only). */
  seen: string;
}

export const COMPETITOR_LAYOUTS = {
  "myntra-mobile": {
    site: "myntra.com",
    url: "https://www.myntra.com/",
    device: "mobile",
    keyword: "women sandals",
    capturedBy: "your screenshot",
    capturedAt: "2026-12-07",
    seen: "Round picture circles of product types (Comfort Sandals, Sports Sandals, Clogs, Velcro) above the listings; Sort | Filter bar fixed at the bottom. Filter opens a full page: filter names on the left (Gender, Categories, Size, Price, Brand, Color…), options with counts on the right, Close | Apply.",
  },
  "ajio-mobile": {
    site: "ajio.com",
    url: "https://www.ajio.com/",
    device: "mobile",
    keyword: "women sandals",
    capturedBy: "your screenshot",
    capturedAt: "2026-12-07",
    seen: "Picture cards of related categories (Sports Shoes, Flip Flop & Slippers), then a filter icon and dropdown chips (Gender ▾, Category ▾, Price ▾); Sort | Category | Filters bar at the bottom. Filters opens a full page: names on the left, tick boxes with counts on the right, product count in the header, Reset | Apply Filter.",
  },
  "nykaa-mobile": {
    site: "nykaafashion.com",
    url: "https://www.nykaafashion.com/",
    device: "mobile",
    keyword: "Indianwear",
    capturedBy: "your screenshot",
    capturedAt: "2026-12-07",
    seen: "No filters above the listings (only promotional chips); Sort by | Filter (Applied 0) bar fixed at the bottom.",
  },
  "amazon-mobile": {
    site: "amazon.in",
    url: "https://www.amazon.in/",
    device: "mobile",
    keyword: "LED TV",
    capturedBy: "your screenshot",
    capturedAt: "2026-12-07",
    seen: "Two rows under the search bar: a filter icon with one-tap chips (Most Purchased, 4★ & Up…), then dropdown chips (Popular ▾, Brands ▾, Discount ▾). The filter icon opens a drawer from the left with every section open in one scroll: links, tick boxes, colour swatches, a price slider with price-range links, ✕ to close.",
  },
  "flipkart-mobile": {
    site: "flipkart.com",
    url: "https://www.flipkart.com/",
    device: "mobile",
    keyword: "LED TV",
    capturedBy: "your screenshot",
    capturedAt: "2026-12-07",
    seen: "One full-width Sort | Filter bar right under the search bar; no other filters above the listings.",
  },
  "meesho-mobile": {
    site: "meesho.com",
    url: "https://www.meesho.com/",
    device: "mobile",
    keyword: "kids footwear",
    capturedBy: "your screenshot",
    capturedAt: "2026-12-07",
    seen: "One bar under the header: Sort | Category ▾ | Gender ▾ | Filters.",
  },
  "tradeindia-mobile": {
    site: "tradeindia.com",
    url: "https://www.tradeindia.com/",
    device: "mobile",
    keyword: "limestone; prefabricated structures",
    capturedBy: "your screenshot",
    capturedAt: "2026-12-07",
    seen: "Title with the product count (“Prefabricated Structures, 975+ Products”); a filter icon followed by a scrolling row of round city chips (All India, Hyderabad, Pune, Chennai…; for limestone Noida selected); below it a second scrolling row of outlined related-category chips (Tensile Fabric Structure, Prefabricated Building Structure…); then the listings.",
  },
  "exportersindia-mobile": {
    site: "exportersindia.com",
    url: "https://www.exportersindia.com/",
    device: "mobile",
    keyword: "limestone; prefabricated structures",
    capturedBy: "your screenshot",
    capturedAt: "2026-12-07",
    seen: "Breadcrumb and title (“Lime Stone Suppliers”, “Prefabricated Structures Manufacturers & Suppliers”); a location pin with a scrolling row of city chips: Near Me, All India (selected), then cities (Kota, Jaipur, Delhi, Udaipur…); a filter icon with a scrolling row of related-category chips (the searched category selected, then Travertine Stone, Jaisalmer Yellow Stone… / Watchtower, Prefabricated Steel…); then “Explore by Products” square picture tiles of related categories (Kota Stone, Kadappa Stone, Black Limestone, Calcite Stone… / Greenhouse, Tensile Structures…) above the listings.",
  },
  "made-in-china-mobile": {
    site: "made-in-china.com",
    url: "https://www.made-in-china.com/",
    device: "mobile",
    keyword: "limestone",
    capturedBy: "your screenshot",
    capturedAt: "2026-12-07",
    seen: "Under the search bar, one row: Products | Suppliers tabs on the left, a grid/list switch and a Filter button (funnel icon) on the right; then the result count (“254,408 Limestone Products”) and one scrolling row of related-category chips (Limestone Products, Granite Limestone, Limestone Crusher…); then the listings. No city or price filter above the listings.",
  },
  "alibaba-mobile": {
    site: "alibaba.com",
    url: "https://www.alibaba.com/",
    device: "mobile",
    keyword: "limestone",
    capturedBy: "your screenshot",
    capturedAt: "2026-12-07",
    seen: "Products | Suppliers | Worldwide tabs under the search bar; a sponsored supplier card (an ad, ignored); then one row with a round filter icon button followed by a one-tap chip (Verified Supplier); then a two-column product grid.",
  },
  "myntra-desktop": {
    site: "myntra.com",
    url: "https://www.myntra.com/",
    device: "desktop",
    keyword: "Diwali offer (footwear)",
    capturedBy: "your screenshot",
    capturedAt: "2026-12-07",
    seen: "A left FILTERS sidebar, every section open: a one-choice list (Men, Women, Boys, Girls), Categories with tick boxes and counts, Brand with a search icon and counts. Above the products, a bar of dropdowns (Bundles ▾, Country of Origin ▾, Rating ▾, Size ▾).",
  },
  "amazon-desktop": {
    site: "amazon.in",
    url: "https://www.amazon.in/",
    device: "desktop",
    keyword: "sandal",
    capturedBy: "your screenshot",
    capturedAt: "2026-12-07",
    seen: "A left sidebar that starts with plain links (Popular Shopping Ideas: Stylish, Velcro, Platform), then tick-box groups (Gender…). Nothing above the products.",
  },
  "flipkart-desktop": {
    site: "flipkart.com",
    url: "https://www.flipkart.com/",
    device: "desktop",
    keyword: "women sandals",
    capturedBy: "automatic screenshot",
    capturedAt: "2026-12-04",
    seen: "A left Filters sidebar: a category tree first (Footwear › Women's Footwear › Flats, Heels, Wedges… Show 5 more), then Brand with a search box and tick boxes.",
  },
  "ajio-desktop": {
    site: "ajio.com",
    url: "https://www.ajio.com/",
    device: "desktop",
    keyword: "women sandals",
    capturedBy: "automatic screenshot",
    capturedAt: "2026-12-04",
    seen: "A “Refine By” sidebar: the first two sections open with tick boxes and counts (Shop For, Category), the rest folded (+ Price, + Brands, + Occasion…).",
  },
  "nykaa-desktop": {
    site: "nykaafashion.com",
    url: "https://www.nykaafashion.com/",
    device: "desktop",
    keyword: "women sandals",
    capturedBy: "automatic screenshot",
    capturedAt: "2026-12-04",
    seen: "A left Filters sidebar of folded sections only (Size ▾, Brand ▾, Price ▾, Color ▾, Heel Type ▾…).",
  },
} as const satisfies Record<string, CompetitorLayout>;

export type CompetitorLayoutId = keyof typeof COMPETITOR_LAYOUTS;

export const COMPETITOR_LAYOUT_IDS = Object.keys(COMPETITOR_LAYOUTS) as CompetitorLayoutId[];

/** Where a design's layout on one device comes from, and what was changed for IndiaMART. */
export interface LayoutSource {
  from: CompetitorLayoutId[];
  /** How the competitor's layout was adapted to IndiaMART's four filters and colours. */
  adapted: string;
}

export const isCompetitorLayoutId = (v: unknown): v is CompetitorLayoutId =>
  typeof v === "string" && (COMPETITOR_LAYOUT_IDS as string[]).includes(v);

export const captureLabel = (l: CompetitorLayout) =>
  `${l.capturedBy}, ${new Date(`${l.capturedAt}T00:00:00`).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  })}`;

/** "https://www.Myntra.com/x" or "myntra.com" → "myntra.com". */
export const bareDomain = (s: string) =>
  s
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/[/?#].*$/, "");

/** Whether a site (domain) is the same as, or a subdomain of, any of `sites`. */
export const sameSite = (a: string, b: string) => a === b || a.endsWith(`.${b}`) || b.endsWith(`.${a}`);

/**
 * Whether a library layout's site is one of this keyword's websites (top websites or
 * researched pages). The library is general (user choice, Dec 2026): a layout from a site
 * that is not among them is shown as a general layout, not as this keyword's competitor.
 */
export function isKeywordSite(id: CompetitorLayoutId, sites: readonly string[]): boolean {
  const own = bareDomain(COMPETITOR_LAYOUTS[id].url);
  return sites.some((s) => sameSite(own, bareDomain(s)));
}

/** The keyword's websites that have no screenshot in the library yet (for a device, or any). */
export function sitesWithoutLayout(
  sites: readonly string[],
  device?: "mobile" | "desktop",
): string[] {
  const library = COMPETITOR_LAYOUT_IDS.filter(
    (id) => !device || COMPETITOR_LAYOUTS[id].device === device,
  ).map((id) => bareDomain(COMPETITOR_LAYOUTS[id].url));
  return [...new Set(sites.map(bareDomain))].filter(
    (s) => s && !library.some((l) => sameSite(l, s)),
  );
}
