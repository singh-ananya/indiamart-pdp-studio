import type { SearchFilters } from "@/lib/indiamart/search-filters";
import {
  PAGE_FILTER_ORDER,
  PAGE_FILTER_PATTERNS,
  PAGE_FILTER_TYPES,
  pageFilterGroups,
  pageFilterTypes,
  typeOfKind,
} from "@/lib/search/page-filters";
import {
  countFilterPatterns,
  FILTER_PATTERNS,
  inspectedFilterEntries,
  type FilterBenchmarkFile,
  type FilterPatternId,
} from "@/lib/search/filter-benchmark";
import {
  allOpenSpec,
  conceptFromSpec,
  designShownOn,
  benchmarkSitesKnown,
  keywordSites,
  fixedSpecs,
  isAllOpen,
  type DesignSpec,
  type UiInspiration,
  type DeviceLayout,
} from "@/lib/search/filter-concepts";
import {
  UI_COMPONENTS,
  UI_OPEN_VIEWS,
  UI_PLACEMENTS,
  type UiComponent,
  type UiOpenView,
  type UiPlacement,
} from "@/lib/search/ui-vocabulary";
import { parseDesignAnswer } from "./design";
import { parseJsonObject } from "./research";
import { checkBaseUrl, type AiProvider, type ProviderSettings } from "./providers";
import {
  COMPETITOR_LAYOUT_IDS,
  COMPETITOR_LAYOUTS,
  isCompetitorLayoutId,
  isKeywordSite,
  type CompetitorLayoutId,
  type LayoutSource,
} from "@/lib/search/competitor-layouts";

/**
 * "Generate 6 AI Designs" for Search Genie. Several models design (Dec 2026, user request:
 * e.g. Muse Spark, GPT-6.2 Sol and Kimi K3, two designs each); a recommendation model
 * (Claude) then picks one of the checked designs and says why. The model designs only the filter area
 * between IndiaMART's header and listings — placement, how the full list opens, which
 * controls, filter order and its reasons — around IndiaMART's four filter types only
 * (City, ISQ, Price, Related) as today's page shows them for the keyword, benchmarked
 * against the competitors. No sort option. Every answer is checked here: only the app's
 * UI building blocks, the page's filters and their benchmark patterns are kept,
 * and each correction is recorded. The competitor websites a design is "taken from"
 * are always resolved from the saved research, never from the model's text.
 */

/** Designs shown in total, split across the design models. */
export const AI_DESIGN_COUNT = 6;
const MAX_RECOMMENDATION_REASONS = 4;
const MAX_COMPONENTS = 6;
const MAX_REASONS = 4;

const MOBILE_PLACEMENTS: UiPlacement[] = [
  "chip-row",
  "filter-button",
  "inline-panel",
  "top-filter-bar",
  "bottom-bar",
];
const DESKTOP_PLACEMENTS: UiPlacement[] = [
  "left-sidebar",
  "top-filter-bar",
  "chip-row",
  "inline-panel",
];

/** What is stored with the research so the AI designs can be shown again without a key. */
export interface DesignRecommendation {
  /** The model that recommended. */
  model: string;
  /** Design id ("ai-1"…) and name at the time; checked against the designs when shown. */
  id: string;
  name: string;
  reasons: string[];
}

export interface StoredAiDesign {
  /** The design models, comma-separated (older saves: the one model). */
  model: string;
  generatedAt: string;
  /** The models' designs as answered, each with "madeBy" (re-checked every time shown). */
  designs: Record<string, unknown>[];
  corrections: string[];
  models?: string[] | undefined;
  recommendation?: DesignRecommendation | undefined;
}

export interface FilterDesignResult {
  specs: DesignSpec[];
  corrections: string[];
  cost: number | null;
  stored: StoredAiDesign;
  /** How many usable designs each model gave, or why it failed. */
  perModel: { model: string; designs: number; problem?: string }[];
  recommendation: DesignRecommendation | null;
}

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const list = (o: Record<string, string>) =>
  Object.entries(o)
    .map(([id, label]) => `- ${id}: ${label}`)
    .join("\n");

export function buildFilterDesignBrief(
  filters: SearchFilters,
  benchmark: FilterBenchmarkFile | null,
  count = AI_DESIGN_COUNT,
  /** Ask for the all-open design (only one of several design models is asked). */
  openRule = true,
): string {
  const topSites = (benchmark?.topSites ?? []).map((t) => `${t.rank}. ${t.site}`).join("\n");
  const known = benchmarkSitesKnown(benchmark);
  const groupLine = benchmark?.group
    ? `${benchmark.group.label} (${benchmark.group.kind}): ${(benchmark.competitors ?? []).join(", ")}`
    : "";
  const layoutIds = layoutIdsFor(benchmark);
  const groups = pageFilterGroups(filters)
    .map((g) => {
      const t = PAGE_FILTER_TYPES[typeOfKind(g.kind)!];
      return `- "${g.label}" (${t.label}, importance ${t.importance}; ${g.options.length} options${g.notOnPage ? "; not shown on today's page — from IndiaMART's category data" : ""}${
        g.options.length > 0
          ? `: ${g.options
              .slice(0, 8)
              .map((o) => o.label)
              .join(", ")}`
          : ""
      })`;
    })
    .join("\n");
  const { missing, notOnPage } = pageFilterTypes(filters);
  const types = PAGE_FILTER_ORDER.map(
    (t) =>
      `- ${PAGE_FILTER_TYPES[t].label}: importance ${PAGE_FILTER_TYPES[t].importance}${missing.includes(t) ? " — IndiaMART has NO data for this keyword, do not use" : notOnPage.includes(t) ? " — not shown on today's page; use it from IndiaMART's data below" : ""}`,
  ).join("\n");
  const inspected = inspectedFilterEntries(benchmark);
  const counts = countFilterPatterns(benchmark)
    .filter(({ pattern }) => PAGE_FILTER_PATTERNS.includes(pattern))
    .map(
      ({ pattern, sites }) =>
        `- ${pattern} (${FILTER_PATTERNS[pattern].label}): ${sites.length} of ${inspected.length} sites`,
    )
    .join("\n");
  const sites = inspected
    .slice(0, 20)
    .map((e) => ({
      e,
      obs: e.observations.filter((o) => (PAGE_FILTER_PATTERNS as string[]).includes(o.pattern)),
    }))
    .filter(({ obs }) => obs.length > 0)
    .map(
      ({ e, obs }, i) =>
        `${i + 1}. ${e.site} (${e.type}): ${obs
          .map((o) => `${o.pattern} "${o.evidence.slice(0, 80)}"`)
          .join("; ")}`,
    )
    .join("\n");
  return `You design the SEARCH FILTER AREA of IndiaMART's search results page — only the area between the header and the listings — for the keyword "${filters.query}"${filters.categoryName ? ` (IndiaMART category: ${filters.categoryName})` : ""}. Design for BOTH mobile (m.indiamart.com) and desktop (dir.indiamart.com).

IndiaMART's search page has exactly four filter types, by importance:
${types}

IndiaMART's filters for this keyword, with their real options (use ONLY these labels in groupOrder):
${groups || "- (none)"}

How many competitor listing pages offer these filters (research of ${inspected.length} competitor websites):
${counts || "- no research yet"}

Competitor websites and the filters quoted from their pages:
${sites || "- none"}

${groupLine ? `Category group and its benchmark websites: ${groupLine}\n\n` : ""}This keyword's top websites on the web, in ranked order:
${topSites || "- not researched"}

Competitor filter layouts you may use, read from real screenshots${known ? " of this keyword's benchmark websites only" : ""} (id — site, device: what the screenshot shows):
${
  layoutIds
    .map((id) => {
      const l = COMPETITOR_LAYOUTS[id];
      return `- ${id} — ${l.site}, ${l.device}: ${l.seen}`;
    })
    .join("\n") || "- none yet: no screenshot of this keyword's benchmark websites is in the library"
}

Return ONLY a JSON object: {"designs": [ ${count} object${count === 1 ? "" : "s"} ]}, each:
{
  "name": "<short name, max 40 chars>",
  "summary": "<1-2 sentences: the idea>",
  "patterns": ["<filter pattern id this design leads with>", ...],   // only: ${PAGE_FILTER_PATTERNS.join(", ")}; [] = all four
  "groupOrder": ["<IndiaMART group label>", ...],                    // the order to show IndiaMART's filters
  "mobile":  {"placement": "<id>", "openView": "<id>", "components": ["<id>", ...], "layout": "<1 sentence>"},
  "desktop": {"placement": "<id>", "openView": "<id>", "components": ["<id>", ...], "layout": "<1 sentence>"},
  "layoutFrom": {
    "mobile":  {"id": "<a mobile competitor layout id below>",  "adapted": "<1 sentence: what you kept from it and what you changed for IndiaMART>"},
    "desktop": {"id": "<a desktop competitor layout id below>", "adapted": "<1 sentence>"}
  },
  "reasons": ["<why, citing the competitor counts above>", ...]       // max 4
}

Mobile placement ids (${MOBILE_PLACEMENTS.join(", ")}) and desktop placement ids (${DESKTOP_PLACEMENTS.join(", ")}):
${list(UI_PLACEMENTS)}

openView ids:
${list(UI_OPEN_VIEWS)}

component ids (max ${MAX_COMPONENTS} per device):
${list(UI_COMPONENTS)}

Rules:
- The ${count} designs must be clearly DIFFERENT from each other (placement and controls), each a realistic idea taken from what the competitors offer.
- Every design takes its mobile layout from ONE mobile competitor layout and its desktop layout from ONE desktop competitor layout below ("layoutFrom"), read from real screenshots. Build that layout with the ids above, using IndiaMART's filters instead of the competitor's (no Sort, Gender, delivery or rating). Use ONLY the layouts listed (never another site's, even one you know). Use different layouts across your designs where possible. If there is no layout for a device, leave that device out of "layoutFrom".
${openRule ? `- At least ONE design must show the important filters OPEN, with no tap needed to see the options (for the most buyer clicks): placement "inline-panel" and component "open-rows" on both mobile and desktop. The app draws City, the top two ISQs and Price as one compact line each and puts the rest under "More filters", so it stays small above the first listing.` : `- Another designer makes the design with every filter open; make yours different (do not use "open-rows").`}
- Use ONLY the four filter types above, with the filters and options listed. City and ISQ are most important, Price medium, Related categories low — put the important ones first and most visible.
- NO sort option, no supplier / verified / business-type switches, no filter that is not listed above.
- Make the designs rich and specific, like the best competitor sites: e.g. color-swatches for a Colour ISQ, text-tiles for a type ISQ (e.g. Bag Type), price-histogram for price, picture-tiles for related categories, search-in-filter for long lists. Each design should feel like a different product idea, not the same rows rearranged.
- Keep IndiaMART's colours (teal #1d8480 primary, light teal for selected); never a competitor's brand colours.
- Follow IndiaMART's Msite style: teal (#1d8480) primary actions, chips with 18px radius, nothing smaller than 11px, no clutter above the first listing.
- Never invent filter values, prices, websites or numbers. Use only the ids and labels given.`;
}

const bareSite = (s: string) =>
  s
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/\/.*$/, "");

/**
 * The competitor a design's UI idea is taken from: the site must be one the research
 * inspected (its link comes from the research, never from the AI's text).
 */
function checkInspiration(
  raw: unknown,
  benchmark: FilterBenchmarkFile | null,
  name: string,
  corrections: string[],
  required = true,
): UiInspiration | null {
  const o = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  const site = str(o["site"], 80);
  const idea = str(o["idea"], 240);
  if (!site || !idea) {
    if (benchmark && required && raw !== undefined) {
      corrections.push(`“${name}”: no competitor website named for its UI idea.`);
    }
    return null;
  }
  const entry = inspectedFilterEntries(benchmark).find(
    (e) => bareSite(e.site) === bareSite(site) || bareSite(e.url) === bareSite(site),
  );
  if (!entry) {
    corrections.push(
      `“${name}”: “${site}” is not one of the researched competitor websites; its UI idea is not shown.`,
    );
    return null;
  }
  return { site: entry.site, url: entry.url, idea };
}

/** Library layouts a design may use: once the benchmark websites are known, only theirs. */
export function layoutIdsFor(benchmark: FilterBenchmarkFile | null): CompetitorLayoutId[] {
  if (!benchmarkSitesKnown(benchmark)) return COMPETITOR_LAYOUT_IDS;
  const sites = keywordSites(benchmark);
  return COMPETITOR_LAYOUT_IDS.filter((id) => isKeywordSite(id, sites));
}

/**
 * The competitor layouts (real screenshots) a design's mobile and desktop layouts are
 * taken from: ids must be in the library, match the device and (once the top 20 are
 * known) be one of this keyword's benchmark websites; anything else is dropped.
 */
function checkLayoutFrom(
  raw: unknown,
  name: string,
  corrections: string[],
  benchmark: FilterBenchmarkFile | null,
): { mobile?: LayoutSource; desktop?: LayoutSource } | null {
  const allowed = layoutIdsFor(benchmark);
  // No screenshot to take a layout from: nothing to correct (the app says so once).
  const none = (device: "mobile" | "desktop") =>
    !allowed.some((id) => COMPETITOR_LAYOUTS[id].device === device);
  if (typeof raw !== "object" || raw === null) {
    if (!none("mobile") || !none("desktop")) {
      corrections.push(`“${name}”: no competitor layout named; its layout is the AI's own.`);
    }
    return null;
  }
  const out: { mobile?: LayoutSource; desktop?: LayoutSource } = {};
  for (const device of ["mobile", "desktop"] as const) {
    const o = (raw as Record<string, unknown>)[device];
    const v = (typeof o === "object" && o !== null ? o : {}) as Record<string, unknown>;
    const id = v["id"];
    if (
      isCompetitorLayoutId(id) &&
      COMPETITOR_LAYOUTS[id].device === device &&
      !allowed.includes(id)
    ) {
      corrections.push(
        `“${name}” ${device}: ${COMPETITOR_LAYOUTS[id].site} is not one of this keyword's benchmark websites, so its layout is not used.`,
      );
    } else if (isCompetitorLayoutId(id) && COMPETITOR_LAYOUTS[id].device === device) {
      out[device] = {
        from: [id],
        adapted: str(v["adapted"], 240) || "Adapted to IndiaMART's filters.",
      };
    } else if (!none(device)) {
      corrections.push(
        `“${name}” ${device}: “${str(id, 40) || "(none)"}” is not a ${device} competitor layout from the screenshots; its ${device} layout is the AI's own.`,
      );
    }
  }
  return out.mobile || out.desktop ? out : null;
}

const pick = <T extends string>(value: unknown, allowed: readonly T[]): T | null =>
  allowed.includes(value as T) ? (value as T) : null;

function checkLayout(
  raw: unknown,
  device: "mobile" | "desktop",
  fallback: DeviceLayout,
  name: string,
  corrections: string[],
): DeviceLayout {
  const o = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  const allowedPlacements = device === "mobile" ? MOBILE_PLACEMENTS : DESKTOP_PLACEMENTS;
  let placement = pick(o["placement"], allowedPlacements);
  if (!placement) {
    corrections.push(
      `“${name}” ${device}: placement “${str(o["placement"], 40) || "(none)"}” is not allowed; used “${fallback.placement}”.`,
    );
    placement = fallback.placement;
  }
  let openView = pick(o["openView"], Object.keys(UI_OPEN_VIEWS) as UiOpenView[]);
  if (!openView) {
    corrections.push(`“${name}” ${device}: unknown open view; used “${fallback.openView}”.`);
    openView = fallback.openView;
  }
  const rawComponents = Array.isArray(o["components"]) ? o["components"] : [];
  const components = [
    ...new Set(
      rawComponents.filter((c): c is UiComponent =>
        (Object.keys(UI_COMPONENTS) as string[]).includes(c as string),
      ),
    ),
  ].slice(0, MAX_COMPONENTS);
  const dropped = rawComponents.filter((c) => !components.includes(c as UiComponent));
  if (dropped.length > 0) {
    corrections.push(
      `“${name}” ${device}: dropped unknown or extra controls ${dropped.map((d) => `“${str(d, 30)}”`).join(", ")}.`,
    );
  }
  return {
    placement,
    openView,
    components,
    layout: str(o["layout"], 200) || fallback.layout,
  };
}

/**
 * Check the model's designs and turn them into exactly five specs. Anything outside
 * the rules is dropped or replaced (and recorded); missing designs are filled with the
 * fixed ones, marked as such.
 */
export function validateFilterDesigns(
  answer: Record<string, unknown> | null,
  filters: SearchFilters,
  benchmark: FilterBenchmarkFile | null,
  options: { count?: number; fill?: boolean } = {},
): { specs: DesignSpec[]; corrections: string[]; usable: Record<string, unknown>[] } {
  const count = options.count ?? AI_DESIGN_COUNT;
  const fill = options.fill ?? true;
  const corrections: string[] = [];
  const rawList = Array.isArray(answer?.["designs"])
    ? (answer!["designs"] as unknown[])
    : Array.isArray(answer?.["concepts"])
      ? (answer!["concepts"] as unknown[])
      : [];
  const fixed = fixedSpecs();
  const labels = new Map(pageFilterGroups(filters).map((g) => [g.label.toLowerCase(), g.label]));
  const seenPatterns = new Set(countFilterPatterns(benchmark).map((c) => c.pattern));
  const usedNames = new Set<string>();
  const specs: DesignSpec[] = [];
  const usable: Record<string, unknown>[] = [];

  for (const raw of rawList.slice(0, count)) {
    if (typeof raw !== "object" || raw === null) continue;
    const d = raw as Record<string, unknown>;
    let name = str(d["name"], 40);
    if (!name) continue;
    if (usedNames.has(name.toLowerCase())) name = `${name} (${specs.length + 1})`;
    usedNames.add(name.toLowerCase());
    const base = fixed[specs.length % fixed.length]!;
    const mobile = checkLayout(d["mobile"], "mobile", base.mobile, name, corrections);
    const desktop = checkLayout(d["desktop"], "desktop", base.desktop, name, corrections);

    const rawPatterns = Array.isArray(d["patterns"]) ? d["patterns"] : [];
    const patterns = rawPatterns.filter((p): p is FilterPatternId =>
      (PAGE_FILTER_PATTERNS as string[]).includes(p as string),
    );
    if (patterns.length < rawPatterns.length) {
      corrections.push(
        `“${name}”: dropped filters that are not City, ISQ, Price or Related (${rawPatterns
          .filter((p) => !patterns.includes(p as FilterPatternId))
          .map((p) => `“${str(p, 30)}”`)
          .join(", ")}).`,
      );
    }
    const unseen = patterns.filter((p) => benchmark && !seenPatterns.has(p));
    if (unseen.length > 0) {
      corrections.push(
        `“${name}”: ${unseen.join(", ")} not offered by any researched competitor; kept, but it has no website behind it.`,
      );
    }

    const rawOrder = Array.isArray(d["groupOrder"]) ? d["groupOrder"] : [];
    const groupOrder = rawOrder
      .map((l) => labels.get(str(l, 80).toLowerCase()))
      .filter((l): l is string => !!l);
    if (groupOrder.length < rawOrder.length) {
      corrections.push(`“${name}”: dropped filter names IndiaMART's page does not show.`);
    }

    const reasons = (Array.isArray(d["reasons"]) ? d["reasons"] : [])
      .map((r) => str(r, 220))
      .filter(Boolean)
      .slice(0, MAX_REASONS);

    const inspiredBy = checkInspiration(d["inspiredBy"], benchmark, name, corrections, false);
    const layoutFrom = checkLayoutFrom(d["layoutFrom"], name, corrections, benchmark);

    const id = `ai-${specs.length + 1}`;
    const madeBy = str(d["madeBy"], 80);
    specs.push({
      ...(madeBy ? { madeBy } : {}),
      ...(inspiredBy ? { inspiredBy } : {}),
      ...(layoutFrom ? { layoutFrom } : {}),
      id,
      source: "ai",
      name,
      summary: str(d["summary"], 300) || base.summary,
      mobile,
      desktop,
      patterns: patterns.length > 0 ? patterns : null,
      order: base.order,
      groupOrder,
      reasons: reasons.map((r) => `AI: ${r}`),
    });
    usable.push(d);
  }

  if (!fill) return { specs, corrections, usable };
  while (specs.length < count) {
    const f = fixed[specs.length % fixed.length]!;
    corrections.push(
      `Design ${specs.length + 1} was missing or unusable; the fixed “${f.name}” is shown instead.`,
    );
    specs.push({ ...f, id: `ai-${specs.length + 1}`, source: "fixed" });
  }
  // Always at least one design with every filter open (no tap to see the options).
  if (!specs.some(isAllOpen)) {
    const open = allOpenSpec();
    corrections.push(
      `No design showed filters open; the fixed “${open.name}” is added as design ${specs.length + 1}.`,
    );
    specs.push({ ...open, id: `ai-${specs.length + 1}` });
  }
  return { specs, corrections, usable };
}

interface ChatAnswer {
  content: string;
  finishReason: unknown;
  cost: number | null;
}

async function ask(
  provider: AiProvider,
  settings: ProviderSettings,
  model: string,
  prompt: string,
  maxTokens: number,
  temperature: number,
  fetchImpl: typeof fetch,
  signal?: AbortSignal,
): Promise<ChatAnswer> {
  const response = await fetchImpl(
    `${settings.baseUrl.trim().replace(/\/+$/, "")}/chat/completions`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${settings.apiKey.trim()}`,
        ...(provider === "openrouter" && typeof window !== "undefined"
          ? { "HTTP-Referer": window.location.origin, "X-Title": "PDP Genie" }
          : {}),
      },
      body: JSON.stringify({
        model,
        messages: [{ role: "user", content: prompt }],
        response_format: { type: "json_object" },
        max_tokens: maxTokens,
        temperature,
        ...(provider === "openrouter"
          ? { reasoning: { effort: "low", exclude: true }, usage: { include: true } }
          : {}),
      }),
      ...(signal ? { signal } : {}),
    },
  );
  if (!response.ok) {
    let detail = "";
    try {
      const err = (await response.json()) as { error?: { message?: unknown } };
      detail = typeof err.error?.message === "string" ? ` — ${err.error.message}` : "";
    } catch {
      /* not JSON */
    }
    throw new Error(`HTTP ${response.status}${detail}`);
  }
  const body = (await response.json()) as {
    choices?: { message?: { content?: unknown }; finish_reason?: unknown }[];
    usage?: { cost?: unknown };
  };
  const choice = body.choices?.[0];
  return {
    content: typeof choice?.message?.content === "string" ? choice.message.content : "",
    finishReason: choice?.finish_reason,
    cost: typeof body.usage?.cost === "number" ? body.usage.cost : null,
  };
}

/** One model's designs (up to `count`), each tagged "madeBy"; two attempts. */
async function designWithModel(
  provider: AiProvider,
  settings: ProviderSettings,
  model: string,
  count: number,
  openRule: boolean,
  filters: SearchFilters,
  benchmark: FilterBenchmarkFile | null,
  fetchImpl: typeof fetch,
  signal?: AbortSignal,
): Promise<{ usable: Record<string, unknown>[]; cost: number | null; problem?: string }> {
  let cost: number | null = null;
  let lastProblem = "";
  for (let attempt = 1; attempt <= 2; attempt++) {
    let answer: ChatAnswer;
    try {
      answer = await ask(
        provider,
        settings,
        model,
        buildFilterDesignBrief(filters, benchmark, count, openRule),
        10000,
        0.5,
        fetchImpl,
        signal,
      );
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") throw error;
      return { usable: [], cost, problem: error instanceof Error ? error.message : String(error) };
    }
    if (answer.cost !== null) cost = (cost ?? 0) + answer.cost;
    const parsed = parseDesignAnswer(answer.content);
    const designs = parsed ? (parsed["designs"] ?? parsed["concepts"]) : null;
    const { usable } = validateFilterDesigns(designs ? { designs } : null, filters, benchmark, {
      count,
      fill: false,
    });
    if (usable.length > 0) return { usable: usable.map((d) => ({ ...d, madeBy: model })), cost };
    lastProblem = !answer.content.trim()
      ? "the model returned no text (it may have spent its whole budget on reasoning)"
      : answer.finishReason === "length"
        ? "the answer was cut off before it was complete"
        : designs
          ? "none of the designs it returned were usable"
          : "the answer was not readable JSON";
  }
  return { usable: [], cost, problem: `${lastProblem}, twice` };
}

/** The checked designs, as the recommendation model sees them. */
function recommendationBrief(
  specs: DesignSpec[],
  filters: SearchFilters,
  benchmark: FilterBenchmarkFile | null,
): string {
  const designs = specs.map((spec) => {
    const mobile = conceptFromSpec(filters, benchmark, "mobile", spec);
    const desktop = conceptFromSpec(filters, benchmark, "desktop", spec);
    return {
      id: spec.id,
      name: spec.name,
      madeBy: spec.madeBy ?? "the app's fixed design",
      summary: spec.summary,
      filterOrder: mobile.groups.map((g) => g.label),
      mobile: {
        placement: mobile.placement,
        openView: mobile.openView,
        components: mobile.components,
      },
      desktop: {
        placement: desktop.placement,
        openView: desktop.openView,
        components: desktop.components,
      },
      competitorWebsitesOfferingItsFilters: mobile.references.map((r) => r.site),
      reasons: spec.reasons ?? [],
    };
  });
  return `You are a senior UX lead at IndiaMART (a B2B marketplace). Pick the ONE best design for the search filter area of IndiaMART's search results page for the keyword "${filters.query}"${filters.categoryName ? ` (category: ${filters.categoryName})` : ""}, for mobile and desktop.

What matters, in order:
1. Buyers narrow results fast by City and ISQ (product specs) — the most important filters — then Price, then Related categories.
2. The first listing stays high on the mobile screen (a filter area that fills the first screen hides the suppliers).
3. Backed by competitor websites for this keyword (more websites offering the design's filters is better).
4. Clear and simple on a small phone; consistent on desktop.

The designs (already checked; use only what is written here):
${JSON.stringify(designs, null, 2)}

Return ONLY a JSON object:
{"recommended": "<one design id from above>", "reasons": ["<why this one, comparing it with the others; max ${MAX_RECOMMENDATION_REASONS}>", ...]}
Never invent websites, numbers or filters that are not in the designs above.`;
}

/** Ask the recommendation model to pick one design; null (with a note) when unusable. */
async function recommendDesign(
  provider: AiProvider,
  settings: ProviderSettings,
  model: string,
  specs: DesignSpec[],
  filters: SearchFilters,
  benchmark: FilterBenchmarkFile | null,
  fetchImpl: typeof fetch,
  signal?: AbortSignal,
): Promise<{ recommendation: DesignRecommendation | null; cost: number | null; problem?: string }> {
  let answer: ChatAnswer;
  try {
    answer = await ask(
      provider,
      settings,
      model,
      recommendationBrief(specs, filters, benchmark),
      3000,
      0,
      fetchImpl,
      signal,
    );
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    return {
      recommendation: null,
      cost: null,
      problem: error instanceof Error ? error.message : String(error),
    };
  }
  const parsed = parseJsonObject(answer.content);
  const id = str(parsed?.["recommended"], 20);
  const spec = specs.find((s) => s.id === id);
  const reasons = (Array.isArray(parsed?.["reasons"]) ? (parsed!["reasons"] as unknown[]) : [])
    .map((r) => str(r, 300))
    .filter(Boolean)
    .slice(0, MAX_RECOMMENDATION_REASONS);
  if (!spec || reasons.length === 0) {
    return {
      recommendation: null,
      cost: answer.cost,
      problem: !parsed
        ? "its answer was not readable JSON"
        : !spec
          ? `“${str(parsed["recommended"], 40) || "(none)"}” is not one of the designs`
          : "it gave no reasons",
    };
  }
  return { recommendation: { model, id: spec.id, name: spec.name, reasons }, cost: answer.cost };
}

/** A saved recommendation, if it still names the design shown under that id. */
export function checkRecommendation(
  stored: StoredAiDesign | null,
  specs: DesignSpec[],
): DesignRecommendation | null {
  const r = stored?.recommendation;
  if (!r) return null;
  return specs.some((s) => s.id === r.id && s.name === r.name) ? r : null;
}

/**
 * Ask each design model for its share of the designs (in parallel), check them all,
 * then let the recommendation model pick one. Throws when no model gives a usable design.
 */
export async function designSearchFilters(options: {
  provider: AiProvider;
  settings: ProviderSettings;
  /** Design models (each makes AI_DESIGN_COUNT / models designs); default: settings.model. */
  models?: string[];
  /** Model that recommends one design; empty or missing = no recommendation. */
  judgeModel?: string;
  filters: SearchFilters;
  benchmark: FilterBenchmarkFile | null;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
}): Promise<FilterDesignResult> {
  const { provider, settings, filters, benchmark, signal } = options;
  const fetchImpl = options.fetchImpl ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const bad = checkBaseUrl(settings.baseUrl);
  if (bad) throw new Error(bad);
  if (!settings.apiKey.trim()) throw new Error("Add your AI key in Your AI key.");
  const models = [
    ...new Set((options.models ?? [settings.model]).map((m) => m.trim()).filter(Boolean)),
  ].slice(0, AI_DESIGN_COUNT);
  if (models.length === 0) throw new Error("Choose a design model in Your AI key.");

  const share = (i: number) =>
    Math.floor(AI_DESIGN_COUNT / models.length) + (i < AI_DESIGN_COUNT % models.length ? 1 : 0);
  const results = await Promise.all(
    models.map((model, i) =>
      designWithModel(
        provider,
        settings,
        model,
        share(i),
        i === 0,
        filters,
        benchmark,
        fetchImpl,
        signal,
      ),
    ),
  );
  let cost: number | null = null;
  const addCost = (c: number | null) => {
    if (c !== null) cost = (cost ?? 0) + c;
  };
  results.forEach((r) => addCost(r.cost));
  const perModel = models.map((model, i) => ({
    model,
    designs: results[i]!.usable.length,
    ...(results[i]!.problem ? { problem: results[i]!.problem } : {}),
  }));
  const usable = results.flatMap((r) => r.usable);
  if (usable.length === 0) {
    throw new Error(
      `no usable design came back (${perModel.map((m) => `${m.model}: ${m.problem ?? "nothing usable"}`).join("; ")}). Try other models in Your AI key and generate again`,
    );
  }
  const { specs, corrections } = validateFilterDesigns({ designs: usable }, filters, benchmark);
  const notes = perModel
    .filter((m) => m.problem || m.designs < share(models.indexOf(m.model)))
    .map(
      (m) =>
        `${m.model} gave ${m.designs} of ${share(models.indexOf(m.model))} designs${m.problem ? ` (${m.problem})` : ""}; fixed designs fill the gap.`,
    );

  let recommendation: DesignRecommendation | null = null;
  const judge = options.judgeModel?.trim() ?? "";
  // Only designs whose layout comes from this keyword's benchmark websites are shown.
  const shown = specs.filter(
    (s) => designShownOn(s, "mobile", benchmark) || designShownOn(s, "desktop", benchmark),
  );
  if (judge && shown.length === 0) {
    notes.push(
      "No recommendation: no design has a layout from this keyword's benchmark websites to compare.",
    );
  } else if (judge) {
    const r = await recommendDesign(
      provider,
      settings,
      judge,
      shown,
      filters,
      benchmark,
      fetchImpl,
      signal,
    );
    addCost(r.cost);
    recommendation = r.recommendation;
    if (r.problem) notes.push(`No recommendation from ${judge}: ${r.problem}.`);
  }
  const all = [...notes, ...corrections];
  return {
    specs,
    corrections: all,
    cost,
    perModel,
    recommendation,
    stored: {
      model: models.join(", "),
      models,
      generatedAt: new Date().toISOString(),
      designs: usable,
      corrections: all.slice(0, 60),
      ...(recommendation ? { recommendation } : {}),
    },
  };
}

/** Rebuild the specs of AI designs saved with the research (re-checked, no AI call). */
export function storedDesignSpecs(
  stored: StoredAiDesign,
  filters: SearchFilters,
  benchmark: FilterBenchmarkFile | null,
): DesignSpec[] {
  return validateFilterDesigns({ designs: stored.designs }, filters, benchmark).specs;
}
