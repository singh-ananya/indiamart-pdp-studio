import type { SearchFilters } from "@/lib/indiamart/search-filters";
import {
  countFilterPatterns,
  FILTER_PATTERN_IDS,
  FILTER_PATTERNS,
  inspectedFilterEntries,
  type FilterBenchmarkFile,
  type FilterPatternId,
} from "@/lib/search/filter-benchmark";
import { fixedSpecs, type DesignSpec, type DeviceLayout } from "@/lib/search/filter-concepts";
import {
  UI_COMPONENTS,
  UI_OPEN_VIEWS,
  UI_PLACEMENTS,
  type UiComponent,
  type UiOpenView,
  type UiPlacement,
} from "@/lib/search/ui-vocabulary";
import { parseDesignAnswer } from "./design";
import { checkBaseUrl, type AiProvider, type ProviderSettings } from "./providers";

/**
 * "Generate 5 AI Designs" for Search Genie. The model designs only the filter area
 * between IndiaMART's header and listings — placement, how the full list opens, which
 * controls, filter order and its reasons — from IndiaMART's own filter data and the
 * competitor benchmark. Every answer is checked here: only the app's UI building
 * blocks, IndiaMART's own filter groups and the benchmark's filter patterns are kept,
 * and each correction is recorded. The competitor websites a design is "taken from"
 * are always resolved from the saved research, never from the model's text.
 */

export const AI_DESIGN_COUNT = 5;
const MAX_COMPONENTS = 6;
const MAX_REASONS = 4;

const MOBILE_PLACEMENTS: UiPlacement[] = [
  "sort-filter-bar",
  "chip-row",
  "filter-button",
  "inline-panel",
];
const DESKTOP_PLACEMENTS: UiPlacement[] = [
  "left-sidebar",
  "top-filter-bar",
  "chip-row",
  "sort-filter-bar",
];

/** What is stored with the research so the AI designs can be shown again without a key. */
export interface StoredAiDesign {
  model: string;
  generatedAt: string;
  /** The model's designs as answered (re-checked every time they are shown). */
  designs: Record<string, unknown>[];
  corrections: string[];
}

export interface FilterDesignResult {
  specs: DesignSpec[];
  corrections: string[];
  cost: number | null;
  stored: StoredAiDesign;
}

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const list = (o: Record<string, string>) =>
  Object.entries(o)
    .map(([id, label]) => `- ${id}: ${label}`)
    .join("\n");

export function buildFilterDesignBrief(
  filters: SearchFilters,
  benchmark: FilterBenchmarkFile | null,
): string {
  const groups = filters.groups
    .map(
      (g) =>
        `- "${g.label}" (${g.kind}; ${g.options.length} options${g.buyerAsked ? "; IndiaMART asks buyers this" : ""}${g.listingsWithSpec ? `; stated by ${g.listingsWithSpec} of ${filters.listingCount} listings` : ""})`,
    )
    .join("\n");
  const inspected = inspectedFilterEntries(benchmark);
  const counts = countFilterPatterns(benchmark)
    .map(
      ({ pattern, sites }) =>
        `- ${pattern} (${FILTER_PATTERNS[pattern].label}): ${sites.length} of ${inspected.length} sites${FILTER_PATTERNS[pattern].kind === null ? " — IndiaMART has NO data for this" : ""}`,
    )
    .join("\n");
  const sites = inspected
    .slice(0, 20)
    .map(
      (e, i) =>
        `${i + 1}. ${e.site} (${e.type}): ${e.observations
          .map((o) => `${o.pattern} "${o.evidence.slice(0, 80)}"`)
          .join("; ")}`,
    )
    .join("\n");
  return `You design the SEARCH FILTER AREA of IndiaMART's search results page — only the area between the header and the listings — for the keyword "${filters.query}"${filters.categoryName ? ` (IndiaMART category: ${filters.categoryName})` : ""}. Design for BOTH mobile (m.indiamart.com) and desktop (dir.indiamart.com).

IndiaMART's own filter data for this search (use ONLY these group labels in groupOrder):
${groups || "- (none)"}

How many competitor listing pages offer each filter (research of ${inspected.length} competitor websites):
${counts || "- no research yet"}

Competitor websites and the filters quoted from their pages:
${sites || "- none"}

Return ONLY a JSON object: {"designs": [ five objects ]}, each:
{
  "name": "<short name, max 40 chars>",
  "summary": "<1-2 sentences: the idea>",
  "patterns": ["<filter pattern id this design leads with>", ...],   // from the research list above; [] = all filters
  "groupOrder": ["<IndiaMART group label>", ...],                    // the order to show IndiaMART's filters
  "mobile":  {"placement": "<id>", "openView": "<id>", "components": ["<id>", ...], "layout": "<1 sentence>"},
  "desktop": {"placement": "<id>", "openView": "<id>", "components": ["<id>", ...], "layout": "<1 sentence>"},
  "reasons": ["<why, citing the competitor counts above>", ...]       // max 4
}

Mobile placement ids (${MOBILE_PLACEMENTS.join(", ")}) and desktop placement ids (${DESKTOP_PLACEMENTS.join(", ")}):
${list(UI_PLACEMENTS)}

openView ids:
${list(UI_OPEN_VIEWS)}

component ids (max ${MAX_COMPONENTS} per device):
${list(UI_COMPONENTS)}

Rules:
- The five designs must be clearly DIFFERENT from each other (placement and controls), each a realistic idea taken from what the competitors offer.
- Prefer filters many competitors offer; filters IndiaMART has no data for may be listed in "patterns" (they are shown as "Suggested", without options).
- Follow IndiaMART's Msite style: teal (#1d8480) primary actions, chips with 18px radius, nothing smaller than 11px, no clutter above the first listing.
- Never invent filter values, prices, websites or numbers. Use only the ids and labels given.`;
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
): { specs: DesignSpec[]; corrections: string[]; usable: Record<string, unknown>[] } {
  const corrections: string[] = [];
  const rawList = Array.isArray(answer?.["designs"])
    ? (answer!["designs"] as unknown[])
    : Array.isArray(answer?.["concepts"])
      ? (answer!["concepts"] as unknown[])
      : [];
  const fixed = fixedSpecs();
  const labels = new Map(filters.groups.map((g) => [g.label.toLowerCase(), g.label]));
  const seenPatterns = new Set(countFilterPatterns(benchmark).map((c) => c.pattern));
  const usedNames = new Set<string>();
  const specs: DesignSpec[] = [];
  const usable: Record<string, unknown>[] = [];

  for (const raw of rawList.slice(0, AI_DESIGN_COUNT)) {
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
      (FILTER_PATTERN_IDS as string[]).includes(p as string),
    );
    if (patterns.length < rawPatterns.length) {
      corrections.push(`“${name}”: dropped unknown filter patterns.`);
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
      corrections.push(`“${name}”: dropped filter names IndiaMART's search does not have.`);
    }

    const reasons = (Array.isArray(d["reasons"]) ? d["reasons"] : [])
      .map((r) => str(r, 220))
      .filter(Boolean)
      .slice(0, MAX_REASONS);

    const id = `ai-${specs.length + 1}`;
    specs.push({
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

  while (specs.length < AI_DESIGN_COUNT) {
    const f = fixed[specs.length % fixed.length]!;
    corrections.push(
      `Design ${specs.length + 1} was missing or unusable; the fixed “${f.name}” is shown instead.`,
    );
    specs.push({ ...f, id: `ai-${specs.length + 1}`, source: "fixed" });
  }
  return { specs, corrections, usable };
}

/** Ask the model for five designs. Throws when no usable design comes back twice. */
export async function designSearchFilters(options: {
  provider: AiProvider;
  settings: ProviderSettings;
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
  if (!settings.model.trim()) throw new Error("Choose a model in Your AI key.");

  let cost: number | null = null;
  let lastProblem = "";
  for (let attempt = 1; attempt <= 2; attempt++) {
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
          model: settings.model.trim(),
          messages: [{ role: "user", content: buildFilterDesignBrief(filters, benchmark) }],
          response_format: { type: "json_object" },
          max_tokens: 10000,
          temperature: 0.5,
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
    if (typeof body.usage?.cost === "number") cost = (cost ?? 0) + body.usage.cost;
    const choice = body.choices?.[0];
    const content = typeof choice?.message?.content === "string" ? choice.message.content : "";
    const parsed = parseDesignAnswer(content);
    const answer = parsed ? { designs: parsed["designs"] ?? parsed["concepts"] } : null;
    const { specs, corrections, usable } = validateFilterDesigns(answer, filters, benchmark);
    if (usable.length > 0) {
      const all = attempt > 1 ? [`First answer: ${lastProblem}`, ...corrections] : corrections;
      return {
        specs,
        corrections: all,
        cost,
        stored: {
          model: settings.model.trim(),
          generatedAt: new Date().toISOString(),
          designs: usable,
          corrections: all,
        },
      };
    }
    lastProblem = !content.trim()
      ? "the model returned no text (it may have spent its whole budget on reasoning)"
      : choice?.finish_reason === "length"
        ? "the answer was cut off before it was complete"
        : answer
          ? "none of the designs it returned were usable"
          : "the answer was not readable JSON";
  }
  throw new Error(
    `${lastProblem}, twice. Try another model in Your AI key (e.g. DeepSeek V4 Flash) and generate again`,
  );
}

/** Rebuild the specs of AI designs saved with the research (re-checked, no AI call). */
export function storedDesignSpecs(
  stored: StoredAiDesign,
  filters: SearchFilters,
  benchmark: FilterBenchmarkFile | null,
): DesignSpec[] {
  return validateFilterDesigns({ designs: stored.designs }, filters, benchmark).specs;
}
