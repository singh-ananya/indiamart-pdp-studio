import type { SearchMatch } from "@/lib/indiamart/product";
import type { SearchFilters } from "@/lib/indiamart/search-filters";

/**
 * Which IndiaMART listing card a search result uses, as im-lite's SearchList1 picks it
 * (productCard.js; ProductCard/compactSpecCardMcats.js, Nov 2026): the compact spec
 * card for the MCATs below, otherwise the standard TagCard. im-lite also uses the
 * compact card when the server stamps a CARD_TEMPLATE ending in "H" from its MCAT file;
 * that value is not in the public search response, so it is not modelled here.
 * Listings are the same in every design: only the filter area is being redesigned.
 */

/** im-lite COMPACT_SPEC_CARD_MCATS: products in these MCATs use the compact card. */
export const COMPACT_SPEC_CARD_MCATS = new Set(["29670", "182502", "161312"]);

/** im-lite SEARCH_WIDE_COMPACT_SPEC_MCATS: a search whose topmost MCAT is here uses it for every card. */
export const SEARCH_WIDE_COMPACT_SPEC_MCATS = new Set([
  "29670",
  "33646",
  "126246",
  "2053",
  "222298",
  "138468",
  "2699",
  "156193",
  "9729",
  "78339",
  "33642",
  "81218",
  "179971",
  "158581",
  "80438",
  "11211",
  "7822",
  "149998",
  "126203",
  "5103",
  "7831",
  "116645",
  "80415",
  "182092",
  "181719",
  "148733",
  "24310",
  "155718",
  "222682",
]);

export type ListingCardType = "tag" | "compact";

export function listingCardType(match: SearchMatch, filters: SearchFilters): ListingCardType {
  if (SEARCH_WIDE_COMPACT_SPEC_MCATS.has(filters.current.topmostMcatId)) return "compact";
  return match.mcatIds.some((id) => COMPACT_SPEC_CARD_MCATS.has(id)) ? "compact" : "tag";
}
