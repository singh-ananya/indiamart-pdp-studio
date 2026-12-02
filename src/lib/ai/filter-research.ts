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
import { AI_PROVIDERS, checkBaseUrl, type AiProvider, type ProviderSettings } from "./providers";
import { onDomains } from "@/lib/search/competitors";
import {
  FILTER_BENCHMARK_APP,
  FILTER_PATTERN_IDS,
  FILTER_PATTERNS,
} from "@/lib/search/filter-benchmark";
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
 * are which filters the page offers.
 *
 * Pages are read until every one of the five designs is taken from at least
 * MIN_REFERENCES websites (or MAX_PAGES / the candidates run out).
 */

const RESULTS_PER_SEARCH = 10;
const EXCLUDED_DOMAINS = ["indiamart.com", "*.indiamart.com"];
/** Upper bound on pages read in one run (the file format allows 50). */
export const MAX_PAGES = 40;

export interface FilterResearchResult {
  file: Record<string, unknown>;
  cost: number | null;
  droppedObservations: number;
  /** Competitor filter UIs read from screenshots in this run. */
  /** Competitor websites each design is taken from after this run. */
  coverage: Record<FilterConceptId, number>;
}

/** The search run on each competitor website for the category. */
export function competitorQuery(category: string): string {
  return `${category.trim()} listing page`;
}

/**
 * Open web searches for the keyword (IndiaMART excluded): the sites that come up are
 * the competitors for that keyword, whatever they are.
 */
export function discoveryQueries(category: string): string[] {
  const c = category.trim();
  return [
    `${c} buy online`,
    `${c} suppliers manufacturers wholesale price`,
    `${c} shop online price list`,
  ];
}

/** Filter-focused searches for the keyword on the web. */
export function buildFilterQueries(category: string): string[] {
  const c = category.trim();
  return [
    `${c} verified suppliers filter by location city minimum order`,
    `${c} price range in stock ready to ship rating filter`,
    `${c} filter by material size grade type brand`,
    `${c} sort by price relevance popularity`,
  ];
}

/** Results per search on a single competitor website. */
const RESULTS_PER_COMPETITOR = 3;

export type FilterPageVerdict =
  { kind: "not-listing" } | { kind: "entry"; entry: Record<string, unknown>; dropped: number };

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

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
  for (const raw of offered) {
    const o = (raw ?? {}) as Record<string, unknown>;
    const pattern = str(o["pattern"]);
    const note = str(o["note"]);
    const evidence = str(o["evidence"]);
    const allowed = (FILTER_PATTERN_IDS as string[]).includes(pattern) || pattern === "other";
    if (allowed && note && evidence && quoteIsOnPage(evidence, page.content)) {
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
          offered.length > 0
            ? "None of the AI's quoted evidence appears in the page text, so nothing was recorded."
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
  const patterns = FILTER_PATTERN_IDS.map((id) => `- ${id}: ${FILTER_PATTERNS[id].label}`).join(
    "\n",
  );
  return `You review search and category listing pages for IndiaMART's search design team. We want to know which FILTERS other sites offer buyers on listing pages.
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

Allowed pattern ids (or "other" for a different filter):
${patterns}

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
  /** Known competitor websites to also search (one search each); may be empty. */
  competitors: string[];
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
  const competitors = [...new Set(options.competitors.map((d) => d.trim().toLowerCase()))].filter(
    (d) => d && !onDomains(`https://${d}/`, ["indiamart.com"]),
  );

  let cost: number | null = null;
  const addCost = (r: ChatResponse) => {
    const c = costOf(r);
    if (c !== null) cost = (cost ?? 0) + c;
  };

  // 1. Open web searches for the keyword: whichever sites come up are the competitors
  //    for this keyword. 2. Filter-focused searches on the web. 3. One search on each
  //    known competitor the user listed. IndiaMART is always excluded.
  const searches: { query: string; domains: string[]; max: number; foundBy: string }[] = [
    ...[...discoveryQueries(category), ...buildFilterQueries(category)].map((q) => ({
      query: q,
      domains: [] as string[],
      max: RESULTS_PER_SEARCH,
      foundBy: `“${q}” on the web`,
    })),
    ...competitors.map((d) => ({
      query: competitorQuery(category),
      domains: [d],
      max: RESULTS_PER_COMPETITOR,
      foundBy: `“${competitorQuery(category)}” on ${d}`,
    })),
  ];
  const candidates: (Candidate & { foundBy: string })[] = [];
  const seen = new Set<string>();
  for (const [i, search] of searches.entries()) {
    onProgress?.({ stage: "searching", done: i, total: searches.length });
    const response = await chat(
      settings,
      {
        messages: [
          {
            role: "system",
            content:
              "List every web search result you were given as one line each: the page title and its URL. Do not add anything else.",
          },
          { role: "user", content: search.query },
        ],
        plugins: [
          {
            id: "web",
            engine: "exa",
            max_results: search.max,
            ...(search.domains.length > 0 ? { include_domains: search.domains } : {}),
            exclude_domains: EXCLUDED_DOMAINS,
          },
        ],
        max_tokens: 1200,
      },
      fetchImpl,
      signal,
    );
    addCost(response);
    for (const c of candidatesFrom(response)) {
      // Only pages on the websites this search was limited to (and so on the competitor list).
      if (search.domains.length > 0 && !onDomains(c.url, search.domains)) continue;
      const key = c.url
        .replace(/[#?].*$/, "")
        .replace(/\/$/, "")
        .toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        candidates.push({ ...c, foundBy: search.foundBy });
      }
    }
  }

  // Read pages until there are RESEARCH_TARGET entries AND every design is taken from
  // MIN_REFERENCES websites, or MAX_PAGES are read, or the candidates run out.
  const entries: Record<string, unknown>[] = [];
  let droppedObservations = 0;
  for (const [i, page] of candidates.entries()) {
    if (entries.length >= MAX_PAGES) break;
    if (entries.length >= RESEARCH_TARGET && enough(designCoverage(entries))) break;
    if (signal?.aborted) throw new DOMException("Research cancelled", "AbortError");
    onProgress?.({ stage: "reading", done: i, total: candidates.length });
    if (!page.content.trim()) {
      entries.push({
        site: siteName(page.url),
        type: "unknown",
        url: page.url,
        status: "not-inspected",
        reason: "The search returned no page text for this result.",
        foundBy: page.foundBy,
      });
      continue;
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
    }
  }

  if (entries.length === 0) {
    throw new Error(
      "The web search found no listing pages on the competitor websites. Try a broader name or other competitors.",
    );
  }

  onProgress?.({ stage: "finished" });

  return {
    cost,
    droppedObservations,
    coverage: designCoverage(entries),
    file: {
      app: FILTER_BENCHMARK_APP,
      version: 1,
      category,
      competitors,
      researchedAt: today(),
      method: `Automated in PDP Genie with OpenRouter web search (Exa). Searched the web for ${[
        ...discoveryQueries(category),
        ...buildFilterQueries(category),
      ]
        .map((q) => `"${q}"`)
        .join(
          "; ",
        )} — the sites that came up are this keyword's competitors${competitors.length > 0 ? ` — and "${competitorQuery(category)}" on each known competitor: ${competitors.join(", ")}` : ""}. Each listing page's text (the search engine's excerpt) was analysed by ${settings.model.trim()}; a filter was recorded only if its quoted evidence appears word-for-word in that excerpt (${droppedObservations} unverifiable observation(s) dropped). Pages were read until each of the five designs was taken from at least ${MIN_REFERENCES} competitor websites (at most ${MAX_PAGES} pages). Filter layout cannot be seen in text, so only which filters exist is recorded. IndiaMART pages were excluded.`,
      entries,
    },
  };
}
