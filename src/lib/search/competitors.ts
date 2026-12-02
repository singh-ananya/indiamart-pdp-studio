/**
 * IndiaMART's competitors, used to choose which websites Search Genie benchmarks.
 * Every search is benchmarked against the general B2B / marketplace competitors plus
 * the competitors of the category group(s) the keyword belongs to (e.g. garments →
 * Myntra, AJIO). The group is found from the keyword and the category IndiaMART
 * matched it to. The user can edit the list before running the research.
 * IndiaMART itself is never a competitor.
 */

export interface CompetitorGroup {
  id: string;
  label: string;
  /** Words in the keyword or IndiaMART's category that put a search in this group. */
  keywords: RegExp;
  domains: string[];
}

/** Competitors for every category: B2B marketplaces and the big general marketplaces. */
export const GENERAL_COMPETITORS: CompetitorGroup = {
  id: "general",
  label: "B2B & general marketplaces",
  keywords: /.^/,
  domains: [
    "alibaba.com",
    "tradeindia.com",
    "exportersindia.com",
    "made-in-china.com",
    "globalsources.com",
    "udaan.com",
    "amazon.in",
    "flipkart.com",
    "justdial.com",
  ],
};

export const COMPETITOR_GROUPS: CompetitorGroup[] = [
  {
    id: "fashion",
    label: "Fashion & apparel",
    keywords:
      /\b(garments?|apparel|clothing|clothes|sarees?|sareee|kurtis?|kurtas?|shirts?|t-?shirts?|tshirts?|jeans|dress(es)?|lehengas?|leggings?|salwar|hoodies?|jackets?|innerwear|lingerie|uniforms?|fabrics?|textiles?|dupattas?|sherwanis?|tops?|trousers?|night ?suits?)\b/i,
    domains: ["myntra.com", "ajio.com", "meesho.com", "nykaafashion.com"],
  },
  {
    id: "footwear",
    label: "Footwear & accessories",
    keywords:
      /\b(shoes?|footwear|sandals?|slippers?|chappals?|sneakers?|boots?|bags?|handbags?|wallets?|belts?|watches?)\b/i,
    domains: ["myntra.com", "ajio.com", "meesho.com"],
  },
  {
    id: "electronics",
    label: "Electronics & appliances",
    keywords:
      /\b(tvs?|television|led tv|mobiles?|phones?|iphone|smartphones?|laptops?|computers?|air conditioners?|ac|refrigerators?|fridge|washing machines?|cameras?|speakers?|headphones?|earphones?|microwave|cooler|fans?|electronics?|appliances?)\b/i,
    domains: ["croma.com", "reliancedigital.in", "vijaysales.com"],
  },
  {
    id: "industrial",
    label: "Industrial supplies, tools & machinery",
    keywords:
      /\b(machines?|machinery|cnc|pumps?|motors?|tools?|drills?|bearings?|valves?|compressors?|welding|generators?|gear ?box(es)?|hydraulic|conveyors?|lathe|boilers?|solar panels?|inverters?|cables?|wires?|safety|ppe|excavators?|jcb|industrial)\b/i,
    domains: ["moglix.com", "industrybuying.com", "toolsvilla.com"],
  },
  {
    id: "construction",
    label: "Building & construction materials",
    keywords:
      /\b(cement|tmt|bars?|steel|ms|ss|pipes?|tubes?|sheets?|tiles?|stones?|limestone|marble|granite|kadappa|bricks?|sand|plywood|paints?|sanitary|prefabricated|construction|roofing|aggregates?|rebar|beams?|angles?|channels?)\b/i,
    domains: ["infra.market", "ofbusiness.com"],
  },
  {
    id: "furniture",
    label: "Furniture & home",
    keywords:
      /\b(furniture|chairs?|tables?|sofas?|beds?|wardrobes?|almirah|cabinets?|desks?|mattress(es)?|curtains?|home decor|kitchen)\b/i,
    domains: ["pepperfry.com", "urbanladder.com", "ikea.com", "woodenstreet.com"],
  },
  {
    id: "food-agri",
    label: "Food, grocery & agriculture",
    keywords:
      /\b(rice|basmati|spices?|dal|pulses|oil|flour|atta|seeds?|fertili[sz]ers?|pesticides?|fungicides?|tea|coffee|sugar|dry fruits?|cashew|almonds?|grocery|food|agri\w*|vegetables?|fruits?)\b/i,
    domains: ["bigbasket.com", "jiomart.com", "bighaat.com", "agribegri.com"],
  },
  {
    id: "health-beauty",
    label: "Health, medical & beauty",
    keywords:
      /\b(medicines?|medical|surgical|pharma\w*|tablets?|syringes?|masks?|sanitizers?|cosmetics?|creams?|beauty|skin ?care|hair ?care|ayurvedic|herbal|supplements?)\b/i,
    domains: ["1mg.com", "pharmeasy.in", "nykaa.com"],
  },
  {
    id: "automotive",
    label: "Automotive & spare parts",
    keywords:
      /\b(auto ?parts?|spare ?parts?|tyres?|tires?|car|bike|automobile|automotive|batteries|battery)\b/i,
    domains: ["boodmo.com"],
  },
  {
    id: "services",
    label: "Services",
    keywords:
      /\b(services?|pest control|packers|movers|repair|cleaning|contractors?|consultants?|installation|maintenance|interior designers?)\b/i,
    domains: ["urbancompany.com", "sulekha.com"],
  },
];

/** At most this many competitor sites per research run (one search each). */
export const MAX_COMPETITORS = 16;

export interface CompetitorSelection {
  /** Groups that matched (general always last). */
  groups: CompetitorGroup[];
  /** Domains to benchmark, category competitors first, no duplicates. */
  domains: string[];
}

/** Competitors for a search, from the keyword and IndiaMART's matched category names. */
export function competitorsFor(texts: string[]): CompetitorSelection {
  const text = texts.filter(Boolean).join(" ");
  const groups = COMPETITOR_GROUPS.filter((g) => g.keywords.test(text));
  const domains = [
    ...new Set([...groups.flatMap((g) => g.domains), ...GENERAL_COMPETITORS.domains]),
  ];
  return { groups: [...groups, GENERAL_COMPETITORS], domains: domains.slice(0, MAX_COMPETITORS) };
}

/** A domain as typed by the user ("https://www.Myntra.com/kurtis" → "myntra.com"); null if not valid. */
export function normalizeDomain(input: string): string | null {
  let value = input.trim().toLowerCase();
  if (!value) return null;
  if (!/^[a-z]+:\/\//.test(value)) value = `https://${value}`;
  let host: string;
  try {
    host = new URL(value).hostname;
  } catch {
    return null;
  }
  host = host.replace(/^www\./, "");
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host)) return null;
  if (host === "indiamart.com" || host.endsWith(".indiamart.com")) return null;
  return host;
}

/** True when the URL is on one of the domains (or a subdomain of one). */
export function onDomains(url: string, domains: readonly string[]): boolean {
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return false;
  }
  return domains.some((d) => host === d || host.endsWith(`.${d}`));
}

/** Which competitor group a site belongs to, for "why this website". */
export function competitorLabel(url: string): string | null {
  for (const g of [...COMPETITOR_GROUPS, GENERAL_COMPETITORS]) {
    if (onDomains(url, g.domains)) return g.label;
  }
  return null;
}
