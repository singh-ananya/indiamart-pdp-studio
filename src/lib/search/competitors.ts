/**
 * Category groups and the competitor websites each is benchmarked against (Dec 2026, user
 * approved): Search Genie suggests a filter UI per group, benchmarked on B2B or
 * e-commerce sites depending on the group. A search belongs to the first group whose
 * words match the keyword or IndiaMART's matched category (the user can pick another);
 * no match → the general group. The research ALSO searches the web for the category's
 * top competitor websites (filter-research.ts). IndiaMART itself is never a competitor.
 */

export type BenchmarkKind = "B2B" | "E-commerce" | "Mixed" | "Listings";

export interface CompetitorGroup {
  id: string;
  label: string;
  /** Which kind of websites the group is benchmarked on. */
  kind: BenchmarkKind;
  /** Words in the keyword or IndiaMART's category that put a search in this group. */
  keywords: RegExp;
  domains: string[];
}

export const COMPETITOR_GROUPS: CompetitorGroup[] = [
  {
    id: "construction",
    label: "Building & construction",
    kind: "B2B",
    keywords:
      /\b(cement|tmt|bars?|steel|ms|ss|pipes?|tubes?|sheets?|tiles?|stones?|limestone|marble|granite|kadappa|bricks?|sand|plywood|paints?|sanitary|prefabricated|construction|roofing|aggregates?|rebar|beams?|angles?|channels?)\b/i,
    domains: ["tradeindia.com", "exportersindia.com", "alibaba.com", "made-in-china.com", "ofbusiness.com"],
  },
  {
    id: "industrial",
    label: "Industrial supplies, tools & machinery",
    kind: "B2B",
    keywords:
      /\b(machines?|machinery|cnc|pumps?|motors?|tools?|drills?|bearings?|valves?|compressors?|welding|generators?|gear ?box(es)?|hydraulic|conveyors?|lathe|boilers?|solar panels?|inverters?|cables?|wires?|safety|ppe|excavators?|jcb|industrial)\b/i,
    domains: ["tradeindia.com", "moglix.com", "industrybuying.com", "alibaba.com"],
  },
  {
    id: "electronics",
    label: "Electronics & appliances",
    kind: "E-commerce",
    keywords:
      /\b(tvs?|television|led tv|mobiles?|phones?|iphone|smartphones?|laptops?|computers?|air conditioners?|ac|refrigerators?|fridge|washing machines?|cameras?|speakers?|headphones?|earphones?|microwave|cooler|fans?|electronics?|appliances?)\b/i,
    domains: ["amazon.in", "flipkart.com", "croma.com"],
  },
  {
    id: "fashion",
    label: "Fashion & apparel",
    kind: "E-commerce",
    keywords:
      /\b(garments?|apparel|clothing|clothes|sarees?|sareee|kurtis?|kurtas?|shirts?|t-?shirts?|tshirts?|jeans|dress(es)?|lehengas?|leggings?|salwar|hoodies?|jackets?|innerwear|lingerie|uniforms?|fabrics?|textiles?|dupattas?|sherwanis?|tops?|trousers?|night ?suits?)\b/i,
    domains: ["myntra.com", "amazon.in", "ajio.com", "nykaafashion.com", "meesho.com"],
  },
  {
    id: "footwear",
    label: "Footwear & accessories",
    kind: "E-commerce",
    keywords:
      /\b(shoes?|footwear|sandals?|slippers?|chappals?|sneakers?|boots?|bags?|handbags?|wallets?|belts?|watches?)\b/i,
    domains: ["myntra.com", "ajio.com", "meesho.com"],
  },
  {
    id: "furniture",
    label: "Furniture & home",
    kind: "E-commerce",
    keywords:
      /\b(furniture|chairs?|tables?|sofas?|beds?|wardrobes?|almirah|cabinets?|desks?|mattress(es)?|curtains?|home decor|kitchen)\b/i,
    domains: ["pepperfry.com", "urbanladder.com", "amazon.in"],
  },
  {
    id: "food-agri",
    label: "Food, grocery & agriculture",
    kind: "Mixed",
    keywords:
      /\b(rice|basmati|spices?|dal|pulses|oil|flour|atta|seeds?|fertili[sz]ers?|pesticides?|fungicides?|tea|coffee|sugar|dry fruits?|cashew|almonds?|grocery|food|agri\w*|vegetables?|fruits?)\b/i,
    domains: ["bigbasket.com", "jiomart.com", "bighaat.com"],
  },
  {
    id: "health-beauty",
    label: "Health, medical & beauty",
    kind: "E-commerce",
    keywords:
      /\b(medicines?|medical|surgical|pharma\w*|tablets?|syringes?|masks?|sanitizers?|cosmetics?|creams?|beauty|skin ?care|hair ?care|ayurvedic|herbal|supplements?)\b/i,
    domains: ["1mg.com", "pharmeasy.in", "nykaa.com"],
  },
  {
    id: "automotive",
    label: "Automotive & spare parts",
    kind: "E-commerce",
    keywords:
      /\b(auto ?parts?|spare ?parts?|tyres?|tires?|car|bike|automobile|automotive|batteries|battery)\b/i,
    domains: ["boodmo.com", "amazon.in"],
  },
  {
    id: "services",
    label: "Services",
    kind: "Listings",
    keywords:
      /\b(services?|pest control|packers|movers|repair|cleaning|contractors?|consultants?|installation|maintenance|interior designers?)\b/i,
    domains: ["justdial.com", "sulekha.com", "urbancompany.com"],
  },
];

/** When no group matches: B2B marketplaces and the big general marketplaces. */
export const GENERAL_GROUP: CompetitorGroup = {
  id: "general",
  label: "General (no group matched)",
  kind: "Mixed",
  keywords: /.^/,
  domains: [
    "tradeindia.com",
    "exportersindia.com",
    "alibaba.com",
    "amazon.in",
    "flipkart.com",
    "justdial.com",
  ],
};

export const ALL_GROUPS: CompetitorGroup[] = [...COMPETITOR_GROUPS, GENERAL_GROUP];

/** The group for a search, from the keyword and IndiaMART's matched category names. */
export function groupFor(texts: string[]): CompetitorGroup {
  const text = texts.filter(Boolean).join(" ");
  return COMPETITOR_GROUPS.find((g) => g.keywords.test(text)) ?? GENERAL_GROUP;
}

export function groupById(id: string): CompetitorGroup {
  return ALL_GROUPS.find((g) => g.id === id) ?? GENERAL_GROUP;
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
  for (const g of ALL_GROUPS) {
    if (onDomains(url, g.domains)) return g.label;
  }
  return null;
}
