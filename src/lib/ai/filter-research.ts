import {
  candidatesFrom,
  chat,
  costOf,
  parseJsonObject,
  quoteIsOnPage,
  RESEARCH_TARGET,
  siteName,
  today,
  type Candidate,
  type ChatResponse,
  type ResearchProgress,
} from "./research";
import {
  AI_PROVIDERS,
  checkBaseUrl,
  searchModelOf,
  webEngine,
  type AiProvider,
  type ProviderSettings,
} from "./providers";
import { onDomains, type CompetitorGroup } from "@/lib/search/competitors";
import { FILTER_BENCHMARK_APP, FILTER_PATTERNS } from "@/lib/search/filter-benchmark";
import { PAGE_FILTER_PATTERNS } from "@/lib/search/page-filters";
import {
  conceptName,
  designCoverage,
  FILTER_CONCEPT_IDS,
  MIN_REFERENCES,
  type FilterConceptId,
} from "@/lib/search/filter-concepts";

/**
 * Search-filter benchmark research with the user's OpenRouter key. Same method as the
 * PDP research (src/lib/ai/research.ts): candidate pages come only from the search
 * engine's url_citation annotations (IndiaMART excluded), each page is read from the
 * engine's excerpt, and an observation is kept only if its quote is in that excerpt.
 * Here the pages wanted are search / category / listing pages, and the observations
 * are which of IndiaMART's four filter types (City, ISQ / specs, Price, Related
 * categories) the page offers; other filters (sort, rating, …) are not recorded.
 *
 * Three stages (Dec 2026, user goal: "search the keyword on the web, find the competitive
 * websites, benchmark their filters, suggest UI from their search pages"): 1. the search
 * model (e.g. Grok, its own web search) finds the keyword's top websites; the research
 * model (e.g. Gemini) looks for each one's search / listing page — a website counts as a
 * competitor only when one is read. Fewer than MIN_COMPETITORS: the category GROUP's
 * websites (competitors.ts) are added. 2. design (only from the competitors' layouts);
 * 3. recommend (filter-design.ts). Pages are read until every design is taken from
 * MIN_REFERENCES websites, or the pages run out.
 */

const RESULTS_PER_SEARCH = 10;
const EXCLUDED_DOMAINS = ["indiamart.com", "*.indiamart.com"];
/** Upper bound on pages read in one run (the file format allows 50). */
export const MAX_PAGES = 40;
/** How many of the keyword's top websites are kept and searched. */
export const TOP_SITES = 20;
/** Fewer competitors than this on the web: the category group's websites are added. */
export const MIN_COMPETITORS = 5;

export interface TopSite {
  rank: number;
  site: string;
  url: string;
  foundBy: string;
}

export interface FilterResearchResult {
  file: Record<string, unknown>;
  /** The keyword's top websites, as the search model's web search ranked them. */
  topSites: TopSite[];
  /** Websites with at least one search / listing page read: this keyword's competitors. */
  competitors: string[];
  /** Group websites added because the web search found too few competitors. */
  groupAdded: string[];
  cost: number | null;
  droppedObservations: number;
  /** Competitor websites each design is taken from after this run. */
  coverage: Record<FilterConceptId, number>;
}

/** The search run on each benchmark website (limited to that site). */
export function topSiteQuery(category: string): string {
  return `${category.trim()} price India`;
}

/**
 * Web searches that find the keyword's top competitor websites (IndiaMART excluded), run
 * in order until TOP_SITES websites are found: the keyword itself first, like a search
 * page, then searches aimed at marketplaces and shops that list many sellers or products.
 */
export function discoveryQueries(category: string): string[] {
  const c = category.trim();
  return [
    `${c} India`,
    `${c} online shopping India`,
    `buy ${c} online India marketplace`,
    `${c} suppliers B2B marketplace India`,
    `${c} wholesale online India`,
  ];
}

/** Listing pages read from each top website. */
const RESULTS_PER_SITE = 3;

export type FilterPageVerdict =
  { kind: "not-listing" } | { kind: "entry"; entry: Record<string, unknown>; dropped: number };

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** Evidence that is markup or code, not text a buyer sees (e.g. `aria-describedby=""`). */
const CODE_LIKE = /=\s*["']|<\/?[a-z]|\b(aria|data|class|style|onclick)-?[a-z]*=|[{}]/i;

/** Keep only observations whose evidence is really in the page excerpt. */
export function verifyFilterAnalysis(
  analysis: Record<string, unknown> | null,
  page: Candidate,
  foundBy?: string,
): FilterPageVerdict {
  const base = { site: siteName(page.url), url: page.url, ...(foundBy ? { foundBy } : {}) };
  if (!analysis) {
    return {
      kind: "entry",
      dropped: 0,
      entry: {
        ...base,
        type: "unknown",
        status: "not-inspected",
        reason: "The AI's analysis could not be read.",
      },
    };
  }
  if (analysis["isListingPage"] === false) return { kind: "not-listing" };
  const type = analysis["type"] === "b2b" ? "b2b" : "ecommerce";
  const offered = Array.isArray(analysis["observations"]) ? analysis["observations"] : [];
  const kept: { pattern: string; note: string; evidence: string }[] = [];
  let dropped = 0;
  let otherFilters = 0;
  for (const raw of offered) {
    const o = (raw ?? {}) as Record<string, unknown>;
    const pattern = str(o["pattern"]);
    const note = str(o["note"]);
    const evidence = str(o["evidence"]);
    if (!(PAGE_FILTER_PATTERNS as string[]).includes(pattern)) {
      otherFilters++;
      continue;
    }
    if (note && evidence && !CODE_LIKE.test(evidence) && quoteIsOnPage(evidence, page.content)) {
      kept.push({ pattern, note, evidence });
    } else {
      dropped++;
    }
  }
  if (kept.length === 0) {
    return {
      kind: "entry",
      dropped,
      entry: {
        ...base,
        type,
        status: "not-inspected",
        reason:
          offered.length > otherFilters
            ? "None of the AI's quoted evidence appears in the page text, so nothing was recorded."
            : offered.length > 0
              ? "The page text shows no city, spec, price or related-category filter (only other filters)."
              : "No filters could be identified in the page text the search returned.",
      },
    };
  }
  const relevance = str(analysis["relevance"]).slice(0, 300);
  return {
    kind: "entry",
    dropped,
    entry: {
      ...base,
      type,
      status: "inspected",
      inspectedAt: today(),
      observations: kept.slice(0, 10),
      applicability: str(analysis["applicability"]) || "No applicability note was produced.",
      ...(relevance ? { relevance } : {}),
    },
  };
}

function analysisPrompt(page: Candidate, category: string): string {
  const patterns = PAGE_FILTER_PATTERNS.map((id) => `- ${id}: ${FILTER_PATTERNS[id].label}`).join(
    "\n",
  );
  return `You review search and category listing pages for IndiaMART's search design team. IndiaMART's search page has four filter types: City, ISQ (product specs such as size, material, type, brand), Price, and Related categories. We want to know which of THESE filters other sites offer buyers on listing pages.
Category: ${category}
Page URL: ${page.url}
Page title: ${page.title}

Below is TEXT FROM THE PAGE (an excerpt returned by a search engine). Use only this text.

<page_text>
${page.content}
</page_text>

Return ONLY a JSON object:
{
  "isListingPage": true | false,   // true only for a search, category or listing page showing several products or suppliers; false for a single product page, article, blog or PDF
  "type": "b2b" | "ecommerce",
  "observations": [ { "pattern": "<id>", "note": "<the filter and its options as the page shows them>", "evidence": "<exact words copied from page_text>" } ],
  "relevance": "<one sentence: why this page is a useful benchmark for IndiaMART's search filters for this category (e.g. same products, B2B buyers, a filter IndiaMART lacks)>",
  "applicability": "<1-2 sentences: how this could apply to IndiaMART's mobile search filters for this category>"
}

Allowed pattern ids (record only these; ignore sort options and every other filter):
${patterns}

What counts (record a filter only if the page lets a buyer NARROW THE LISTED RESULTS by it):
- location-filter: a filter by the seller's / supplier's city, state or region. NOT a delivery pincode or ZIP box, store pickup, "deliver to", shipping or a store locator.
- spec-filters / brand-filter: a filter facet for a product attribute (size, material, neck type, fabric, colour, brand…) with its options.
- price-filter / price-min-max: a price filter (ranges, slider or min/max boxes). A product's price alone is NOT a price filter.
- category-refine: a list of sub-categories or related categories to narrow the results.
Evidence is the filter heading with some of its options, as visible text (e.g. "Size: S M L XL") — never HTML, code or attribute text.

Rules: "evidence" must be copied character-for-character from page_text (6-200 characters), e.g. the filter heading and some options. Never guess or add facts that are not in page_text. If you cannot quote it, leave it out. At most 8 observations.`;
}

const enough = (coverage: Record<FilterConceptId, number>) =>
  FILTER_CONCEPT_IDS.every((id) => coverage[id] >= MIN_REFERENCES);

/** One line per design: how many competitor websites it is taken from. */
export function coverageSummary(coverage: Record<FilterConceptId, number>): string[] {
  return FILTER_CONCEPT_IDS.map((id) =>
    coverage[id] >= MIN_REFERENCES
      ? `${conceptName(id)}: taken from ${coverage[id]} competitor websites.`
      : `${conceptName(id)}: only ${coverage[id]} competitor website${coverage[id] === 1 ? "" : "s"} offer these filters — could not reach ${MIN_REFERENCES}.`,
  );
}

/** Run the research. Throws only for setup problems; per-page failures become entries. */
export async function runFilterResearch(options: {
  provider: AiProvider;
  settings: ProviderSettings;
  category: string;
  /** The category group: its websites are benchmarked first, before the web-found ones. */
  group?: CompetitorGroup;
  fetchImpl?: typeof fetch;
  onProgress?: (p: ResearchProgress) => void;
  signal?: AbortSignal;
}): Promise<FilterResearchResult> {
  const { provider, settings, onProgress, signal } = options;
  const category = options.category.replace(/\s+/g, " ").trim();
  const fetchImpl = options.fetchImpl ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  if (provider !== "openrouter") {
    throw new Error(
      "Web research needs OpenRouter (it provides the web search). Switch the provider to OpenRouter.",
    );
  }
  const bad = checkBaseUrl(settings.baseUrl);
  if (bad) throw new Error(bad);
  if (!settings.apiKey.trim()) throw new Error(`Enter your ${AI_PROVIDERS[provider].keyLabel}.`);
  if (!settings.model.trim()) throw new Error("Choose a model.");
  if (category.length < 2) throw new Error("Enter the category first.");

  let cost: number | null = null;
  const addCost = (r: ChatResponse) => {
    const c = costOf(r);
    if (c !== null) cost = (cost ?? 0) + c;
  };

  type Found = Candidate & { foundBy: string; top: string };
  const found: Found[] = [];
  const seen = new Set<string>();
  const addFound = (c: Candidate, foundBy: string, top: string) => {
    const key = c.url
      .replace(/[#?].*$/, "")
      .replace(/\/$/, "")
      .toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    found.push({ ...c, foundBy, top });
  };
  const domainOf = (url: string) => {
    try {
      return new URL(url).hostname.replace(/^www\./, "").toLowerCase();
    } catch {
      return "";
    }
  };
  const search = async (
    model: string,
    query: string,
    domains: string[],
    max: number,
  ): Promise<Candidate[]> => {
    const engine = domains.length > 0 ? "exa" : webEngine(model);
    const response = await chat(
      { ...settings, model },
      {
        messages: [
          {
            role: "system",
            content:
              domains.length > 0
                ? "Search the web for the query. List the result pages you were given, in the order the search ranked them, one line each: the page title and its URL. Do not add anything else."
                : "Search the web for the query. Look for websites where buyers in India search or browse MANY listings of this product from different sellers or brands: marketplaces, online stores and B2B portals (their search, category or listing pages) — not a single brand's or manufacturer's own site, blogs or news. List the result pages you were given, in the order the search ranked them, one line each: the page title and its URL. Do not add anything else.",
          },
          { role: "user", content: query },
        ],
        plugins: [
          {
            id: "web",
            engine,
            max_results: max,
            ...(domains.length > 0 ? { include_domains: domains } : {}),
            // IndiaMART is also dropped from every answer (candidatesFrom).
            ...(engine === "exa" ? { exclude_domains: EXCLUDED_DOMAINS } : {}),
          },
        ],
        max_tokens: 1200,
      },
      fetchImpl,
      signal,
    );
    addCost(response);
    const pages = candidatesFrom(response);
    // Only pages on the websites this search was limited to.
    return domains.length > 0 ? pages.filter((c) => onDomains(c.url, domains)) : pages;
  };

  const searchModel = searchModelOf(settings);
  const queries = discoveryQueries(category);
  const group = options.group;
  const steps = queries.length + TOP_SITES + (group?.domains.length ?? 0);
  let step = 0;

  // 1a. The keyword's top 20 websites: the search model's own web search, in its ranking.
  const topSites: TopSite[] = [];
  const usedQueries: string[] = [];
  for (const q of queries) {
    if (topSites.length >= TOP_SITES) break;
    usedQueries.push(q);
    onProgress?.({ stage: "searching", done: step++, total: steps });
    const foundBy = `“${q}” on the web (${searchModel})`;
    for (const c of await search(searchModel, q, [], RESULTS_PER_SEARCH)) {
      const site = domainOf(c.url);
      if (!site) continue;
      if (!topSites.some((t) => t.site === site)) {
        if (topSites.length >= TOP_SITES) continue;
        topSites.push({ rank: topSites.length + 1, site, url: c.url, foundBy });
      }
      if (c.content.trim()) addFound(c, foundBy, site);
    }
  }
  step = queries.length;

  // Reading one page: the research model says which of the four filter types it offers;
  // only quotes found word-for-word in the page text are kept.
  const SITE_SEARCH = "(site search: ";
  const entries: Record<string, unknown>[] = [];
  let droppedObservations = 0;
  const read = new Set<Found>();
  const readPage = async (page: Found) => {
    if (read.has(page) || entries.length >= MAX_PAGES) return;
    read.add(page);
    if (signal?.aborted) throw new DOMException("Research cancelled", "AbortError");
    onProgress?.({ stage: "reading", done: entries.length, total: MAX_PAGES });
    if (!page.content.trim()) {
      entries.push({
        site: siteName(page.url),
        type: "unknown",
        url: page.url,
        status: "not-inspected",
        reason: "The search returned no page text for this result.",
        foundBy: page.foundBy,
      });
      return;
    }
    let verdict: FilterPageVerdict;
    try {
      const response = await chat(
        settings,
        {
          messages: [{ role: "user", content: analysisPrompt(page, category) }],
          response_format: { type: "json_object" },
          max_tokens: 1500,
          temperature: 0,
        },
        fetchImpl,
        signal,
      );
      addCost(response);
      const content = response.choices?.[0]?.message?.content;
      verdict = verifyFilterAnalysis(
        parseJsonObject(typeof content === "string" ? content : ""),
        page,
        page.foundBy,
      );
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") throw error;
      verdict = {
        kind: "entry",
        dropped: 0,
        entry: {
          site: siteName(page.url),
          type: "unknown",
          url: page.url,
          status: "not-inspected",
          reason: `Analysis failed: ${error instanceof Error ? error.message : "unknown error"}`,
          foundBy: page.foundBy,
        },
      };
    }
    if (verdict.kind === "entry") {
      entries.push(verdict.entry);
      droppedObservations += verdict.dropped;
    } else {
      entries.push({
        site: siteName(page.url),
        type: "unknown",
        url: page.url,
        status: "not-inspected",
        reason:
          "Website checked, but this page is not a search or listing page (a product page or article).",
        foundBy: page.foundBy,
      });
    }
  };
  const searchSite = async (site: string, why: string) => {
    onProgress?.({ stage: "searching", done: step++, total: steps });
    const q = topSiteQuery(category);
    for (const c of await search(settings.model.trim(), q, [site], RESULTS_PER_SITE)) {
      addFound(c, `“${q}” on ${site} ${SITE_SEARCH}${why})`, site);
    }
  };
  // A site's pages: the site-limited search first (it targets listing pages), then the rest.
  const pagesOf = (site: string) => [
    ...found.filter((c) => c.top === site && c.foundBy.includes(SITE_SEARCH)),
    ...found.filter((c) => c.top === site && !c.foundBy.includes(SITE_SEARCH)),
  ];
  // A competitor is a website with at least one search / listing page read.
  const isCompetitor = (site: string) =>
    entries.some((e) => e["status"] === "inspected" && onDomains(String(e["url"]), [site]));

  // 1b. Each web-found website: look for its search / listing page and read the first one.
  const sites = topSites.map((t) => t.site);
  for (const t of topSites) await searchSite(t.site, `top website #${t.rank}`);
  for (const site of sites) {
    const first = pagesOf(site)[0];
    if (first) await readPage(first);
  }

  // 1c. Too few competitors on the web: add the category group's websites (user choice,
  // Dec 2026: "web search, then group").
  const groupAdded: string[] = [];
  const webCompetitors = sites.filter(isCompetitor).length;
  if (group && webCompetitors < MIN_COMPETITORS) {
    for (const site of group.domains) {
      if (sites.some((s) => onDomains(`https://${s}/`, [site]))) continue;
      groupAdded.push(site);
      await searchSite(
        site,
        `${group.label} group website, added because the web search found ${webCompetitors} competitor${webCompetitors === 1 ? "" : "s"}`,
      );
      const first = pagesOf(site)[0];
      if (first) await readPage(first);
    }
  }

  // 2. More pages, taking turns across the websites, until there are RESEARCH_TARGET
  // entries AND every design is taken from MIN_REFERENCES websites, or MAX_PAGES are read.
  const bySite = [...sites, ...groupAdded].map(pagesOf);
  for (let round = 1; bySite.some((pages) => pages.length > round); round++) {
    if (entries.length >= RESEARCH_TARGET && enough(designCoverage(entries))) break;
    for (const pages of bySite) {
      if (entries.length >= MAX_PAGES) break;
      if (entries.length >= RESEARCH_TARGET && enough(designCoverage(entries))) break;
      if (pages[round]) await readPage(pages[round]!);
    }
  }
  const competitors = [...sites, ...groupAdded].filter(isCompetitor);

  if (entries.length === 0) {
    throw new Error("The web search found no pages for this keyword. Try a broader name.");
  }

  onProgress?.({ stage: "finished" });

  return {
    cost,
    droppedObservations,
    topSites,
    competitors,
    groupAdded,
    coverage: designCoverage(entries),
    file: {
      app: FILTER_BENCHMARK_APP,
      version: 1,
      category,
      researchedAt: today(),
      ...(group ? { group: { id: group.id, label: group.label, kind: group.kind } } : {}),
      ...(groupAdded.length > 0 ? { competitors: groupAdded } : {}),
      ...(topSites.length > 0 ? { topSites, topSitesModel: searchModel } : {}),
      method: `Automated in PDP Genie on OpenRouter. Competitor websites: ${searchModel} searched the web (${webEngine(searchModel) === "native" ? "its own web search" : "Exa"}) for ${usedQueries
        .map((q) => `"${q}"`)
        .join(
          "; ",
        )}; the first ${topSites.length} websites it cited, in its order, are this keyword's top websites (${topSites.map((t) => t.site).join(", ") || "none"}); "${topSiteQuery(category)}" was searched on each (Exa) for its search / listing pages, and a website counts as a competitor only when one was read (${competitors.join(", ") || "none"}).${group ? ` Category group: ${group.label} (${group.kind}).${groupAdded.length > 0 ? ` The web search found fewer than ${MIN_COMPETITORS} competitors, so the group's websites ${groupAdded.join(", ")} were added.` : ` The group's websites were not needed (the web search found ${MIN_COMPETITORS} or more competitors).`}` : ""} Each listing page's text (the search engine's excerpt) was analysed by ${settings.model.trim()}; a filter was recorded only if its quoted evidence appears word-for-word in that excerpt (${droppedObservations} unverifiable observation(s) dropped). Pages were read until each of the six designs was taken from at least ${MIN_REFERENCES} of these websites, or their pages ran out (at most ${MAX_PAGES} pages). Only IndiaMART's four filter types (City, ISQ / specs, Price, Related categories) were recorded; sort and other filters were ignored. Filter layout cannot be seen in text, so only which filters exist is recorded. IndiaMART pages were excluded.`,
      entries,
    },
  };
}
