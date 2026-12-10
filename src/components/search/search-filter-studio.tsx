import { useCallback, useMemo, useRef, useState } from "react";
import { ExternalLink, Monitor, Search, Smartphone, Sparkles, Upload } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DeviceFrame } from "@/components/pdp/device-frame";
import { ResearchRunner, type ResearchControl } from "@/components/pdp/panels";
import { ViewportControls } from "@/components/pdp/viewport-controls";
import {
  CurrentIndiaMartMobile,
  DesktopResults,
  MobileResults,
  MobileOpen,
} from "@/components/search/filter-preview";
import type { useAiSettings } from "@/hooks/use-ai-settings";
import { useFilterBenchmarks } from "@/hooks/use-filter-benchmarks";
import {
  coverageSummary,
  MAX_PAGES,
  MIN_COMPETITORS,
  TOP_SITES,
  runFilterResearch,
  type FilterResearchResult,
} from "@/lib/ai/filter-research";
import { BenchmarkReferences } from "@/components/search/benchmark-references";
import { SavedSearchesButton } from "@/components/search/saved-searches-button";
import { CurrentIndiaMartDesktop } from "@/components/search/im-desktop";
import type { SearchMatch, SearchResult } from "@/lib/indiamart/product";
import type { SearchFilters } from "@/lib/indiamart/search-filters";
import { DEFAULT_VIEWPORTS, type Viewport } from "@/lib/pdp/studio-state";
import type { DeviceMode } from "@/lib/pdp/types";
import {
  categoryKey,
  FILTER_PATTERNS,
  inspectedFilterEntries,
} from "@/lib/search/filter-benchmark";
import type { FilterBenchmarkRemote } from "@/lib/search/filter-benchmark-store";
import {
  benchmarkSitesKnown,
  conceptFromSpec,
  designShownOn,
  fixedSpecs,
  keywordSites,
  layoutSitesOf,
  MIN_REFERENCES,
} from "@/lib/search/filter-concepts";
import { sitesWithoutLayout } from "@/lib/search/competitor-layouts";
import {
  AI_DESIGN_COUNT,
  checkRecommendation,
  designSearchFilters,
  layoutIdsFor,
  storedDesignSpecs,
} from "@/lib/ai/filter-design";
import { searchDesignModels, searchModelOf, webEngine } from "@/lib/ai/providers";
import { TopSites } from "./top-sites";
import { SignInForm } from "@/components/pdp/mcat-config-panel";
import { ALL_GROUPS, groupById, groupFor } from "@/lib/search/competitors";
import {
  PAGE_FILTER_ORDER,
  PAGE_FILTER_TYPES,
  pageFilterGroups,
  pageFilterTypes,
  typeOfKind,
} from "@/lib/search/page-filters";

interface SearchFilterStudioProps {
  /** Searches IndiaMART; the same server function the PDP products use. */
  search: (query: string) => Promise<SearchResult>;
  /** Signed in with an @indiamart.com account (needed to save and read research). */
  signedIn: boolean;
  /** Emails a sign-in link (Supabase); omitted when sign-in is not configured. */
  onSendSignInLink?:
    | ((address: string) => Promise<{ ok: true } | { ok: false; error: string }>)
    | undefined;
  ai: ReturnType<typeof useAiSettings>;
  aiFetch?: typeof fetch | undefined;
  filterBenchmarkRemote?: FilterBenchmarkRemote | undefined;
}

type Loaded = { filters: SearchFilters; matches: SearchMatch[] };
/** "current" or a design id from the competitor UIs (design-1, design-2, …). */
type DesignTab = string;

/** What IndiaMART's page shows below the chip rows for this search, in words. */
function currentVariant(filters: SearchFilters): string {
  const area = filters.current;
  const parts: string[] = [];
  if (area.inlineIsqs.length > 0) {
    parts.push(
      `a filter icon with dropdowns for ${[
        ...(area.priceChip ? ["Price"] : []),
        ...area.inlineIsqs.map((i) => i.name),
      ].join(", ")}`,
    );
  }
  if (area.priceInline) parts.push("the price graph (shown only for this category group)");
  if (parts.length === 0) parts.push("no filter row for this category");
  if (area.heroQuery) parts.push(`a “Showing results for ${area.heroQuery.hero}” strip`);
  const text = parts.join(", and ");
  return area.attrFiltersUi
    ? `${text}. IndiaMART may show its newer attribute-filter layout for this search instead, which is not modelled`
    : text;
}

/** IndiaMART's four filter types, by importance, and which the page shows for this keyword. */
function PageFiltersSummary({ filters }: { filters: SearchFilters }) {
  const groups = pageFilterGroups(filters);
  const { missing, notOnPage } = pageFilterTypes(filters);
  return (
    <div className="mt-4 space-y-1" aria-label="IndiaMART filters on this page">
      <p className="text-sm font-medium">
        IndiaMART’s filters for “{filters.query}” — designs use only these
      </p>
      <ul className="space-y-1 text-xs">
        {PAGE_FILTER_ORDER.map((t) => {
          const shown = groups.filter((g) => typeOfKind(g.kind) === t);
          const info = PAGE_FILTER_TYPES[t];
          return (
            <li key={t} className="flex flex-wrap items-center gap-2">
              <span className="w-36 shrink-0 font-medium">{info.label}</span>
              <Badge variant={info.importance === "high" ? "default" : "secondary"}>
                {info.importance === "high"
                  ? "Most important"
                  : info.importance === "medium"
                    ? "Medium"
                    : "Low"}
              </Badge>
              {missing.includes(t) ? (
                <span className="text-muted-foreground">No IndiaMART data — not used</span>
              ) : (
                <span className="text-muted-foreground">
                  {shown
                    .map((g) => `${g.label} (${g.options.length})`)
                    .join(", ")
                    .slice(0, 200)}
                  {notOnPage.includes(t) &&
                    " — not on today’s page; from IndiaMART’s category data"}
                </span>
              )}
            </li>
          );
        })}
      </ul>
      <p className="text-xs text-muted-foreground">No sort option is suggested.</p>
    </div>
  );
}

function readFileText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
    reader.onerror = () => reject(reader.error ?? new Error("Could not read the file"));
    reader.readAsText(file);
  });
}

/**
 * Search page filter designs. Reads the filter data of a real IndiaMART search for
 * the category (no MCAT configuration), benchmarks other sites' listing-page filters,
 * and shows today's IndiaMART filter area next to designs on mobile and desktop.
 */
export function SearchFilterStudio({
  search,
  signedIn,
  onSendSignInLink,
  ai,
  aiFetch,
  filterBenchmarkRemote,
}: SearchFilterStudioProps) {
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  /** The category group the user picked; null = the one the keyword matches. */
  const [groupChoice, setGroupChoice] = useState<string | null>(null);
  const [tab, setTab] = useState<DesignTab>("current");
  const [device, setDevice] = useState<DeviceMode>("mobile");
  const [viewports, setViewports] = useState<Record<DeviceMode, Viewport>>(DEFAULT_VIEWPORTS);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [importMessage, setImportMessage] = useState<{ ok: boolean; lines: string[] } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  /** Where the first listing starts, per design and screen size (CSS px). */
  const [listingTop, setListingTop] = useState<Record<string, number>>({});

  const benchmarks = useFilterBenchmarks(signedIn, filterBenchmarkRemote);
  /** A saved search opened from "Saved searches": show exactly that research. */
  const [pinnedId, setPinnedId] = useState<number | null>(null);
  // Research uses the category IndiaMART matched the keyword to ("sareee" → "Indian Sarees",
  // "बासमती चावल" → "Basmati Rice"), so typos, Hindi and short forms still benchmark well.
  // Searches with no matched category (often services) use the keyword itself.
  const category = loaded ? loaded.filters.categoryName.trim() || loaded.filters.query : "";
  const research = useMemo(() => {
    if (!category) return null;
    const pinned = pinnedId === null ? null : benchmarks.sets.find((s) => s.id === pinnedId);
    if (pinned) return pinned;
    return (
      benchmarks.sets.find((s) => categoryKey(s.file.category) === categoryKey(category)) ?? null
    );
  }, [benchmarks.sets, category, pinnedId]);

  // AI designs saved with the research are shown (no key needed); otherwise the six fixed designs.
  const [showFixed, setShowFixed] = useState(false);
  const aiDesign = research?.file.aiDesign ?? null;
  const aiSpecs = useMemo(
    () =>
      loaded && aiDesign && !showFixed
        ? storedDesignSpecs(aiDesign, loaded.filters, research?.file ?? null)
        : null,
    [loaded, research, aiDesign, showFixed],
  );
  // Once research knows the keyword's benchmark websites, a design is shown on a device only
  // if its layout for that device comes from a screenshot of one of them (user request,
  // Dec 2026: e.g. no Nykaa layout for “prefabricated structures”).
  // When none of this keyword's competitors has a layout for the device, IndiaMART's six
  // general templates are shown instead, labelled as such (user choice, Dec 2026: designs
  // come from the found search pages; templates only when none could be read).
  const { concepts, hidden, templates } = useMemo(() => {
    if (!loaded) return { concepts: [], hidden: [], templates: false };
    const file = research?.file ?? null;
    const specs = aiSpecs ?? fixedSpecs();
    const shown = specs.filter((spec) => designShownOn(spec, device, file));
    if (shown.length === 0) {
      return {
        concepts: fixedSpecs().map((spec) => conceptFromSpec(loaded.filters, file, device, spec)),
        hidden: [],
        templates: true,
      };
    }
    return {
      concepts: shown.map((spec) => conceptFromSpec(loaded.filters, file, device, spec)),
      hidden: specs.filter((spec) => !designShownOn(spec, device, file)),
      templates: false,
    };
  }, [loaded, research, device, aiSpecs]);
  const topSiteNames = keywordSites(research?.file ?? null);
  /** The design the recommendation model picked (only while it still matches). */
  const recommendation = aiSpecs ? checkRecommendation(aiDesign, aiSpecs) : null;

  // "Generate 5 AI Designs": the AI designs from IndiaMART's data and the benchmark.
  const [designStatus, setDesignStatus] = useState<
    | { kind: "busy" }
    | { kind: "error"; text: string }
    | { kind: "done"; lines: string[]; corrections: string[] }
    | null
  >(null);
  // Stage 2: the design models (two designs each); stage 3: the recommendation model.
  const designModels = searchDesignModels(ai.active);
  const judgeModel = ai.active.judgeModel?.trim() ?? "";
  const aiReady = ai.design.apiKey.trim() !== "" && designModels.some(Boolean);
  // Research made before the competitor search (no group recorded): run it again.
  const oldResearch = !!research && !research.file.group;
  // No benchmark website has a screenshot in the layout library: no design could be shown,
  // so the AI run would only cost money.
  const noLayouts =
    !!research && benchmarkSitesKnown(research.file) && layoutIdsFor(research.file).length === 0;
  const designBlocked = !research
    ? "Run the benchmark research in Step 2 first — the AI designs from it."
    : noLayouts
      ? "Not available yet: none of this keyword’s competitors has a screenshot in the layout library, so AI designs could not be taken from them (see the box below)."
      : !signedIn
        ? "Sign in first — AI designs are saved with the research for the team."
        : !aiReady
          ? "Add your AI key above to get AI designs; the six fixed designs are shown without it."
          : null;
  const generateDesigns = async () => {
    if (!loaded || !research || designBlocked) return;
    setDesignStatus({ kind: "busy" });
    try {
      const result = await designSearchFilters({
        provider: ai.settings.provider,
        settings: ai.design,
        models: designModels,
        judgeModel,
        filters: loaded.filters,
        benchmark: research.file,
        ...(aiFetch ? { fetchImpl: aiFetch } : {}),
      });
      // Save a new research row with the AI designs, so anyone can open them later.
      const saved = await benchmarks.importText(
        JSON.stringify({ ...research.file, aiDesign: result.stored }),
      );
      if (saved.ok) setPinnedId(saved.set.id);
      setShowFixed(false);
      setTab(result.recommendation?.id ?? "ai-1");
      setDesignStatus({
        kind: "done",
        lines: [
          `${result.specs.filter((s) => s.source === "ai").length} of ${AI_DESIGN_COUNT} designs by AI: ${result.perModel
            .map((m) => `${m.model} ${m.designs}`)
            .join(", ")}.`,
          result.recommendation
            ? `Recommended by ${result.recommendation.model}: “${result.recommendation.name}”.`
            : judgeModel
              ? "No design was recommended (see below)."
              : "No recommendation model is set in Your AI key.",
          ...(result.cost !== null
            ? [`Cost reported by OpenRouter: $${result.cost.toFixed(4)}.`]
            : []),
          ...(saved.ok
            ? ["Saved with the research — Saved searches shows them without a key."]
            : [`Not saved: ${saved.errors[0] ?? "unknown error"}`]),
          // A model that failed stays visible; the rest are technical clean-ups.
          ...result.corrections.filter((c) => / gave \d+ of \d+ designs/.test(c)),
        ],
        corrections: result.corrections.filter((c) => !/ gave \d+ of \d+ designs/.test(c)),
      });
    } catch (error) {
      setDesignStatus({
        kind: "error",
        text: `AI designs failed: ${error instanceof Error ? error.message : String(error)}. The fixed designs are shown.`,
      });
    }
  };
  // Mobile and desktop have their own designs; a tab from the other device shows the baseline.
  const concept = tab === "current" ? null : (concepts.find((c) => c.id === tab) ?? null);
  const designNote = !research
    ? "The six designs below use IndiaMART's own filter data. Run the benchmark research in Step 2 to see which competitor websites each one is taken from."
    : null;
  const viewport = viewports[device];
  const measureKey = (id: DesignTab) => `${id}@${viewport.width}x${viewport.height}`;
  const measure = useCallback(
    (key: string) => (px: number) =>
      setListingTop((prev) => (prev[key] === px ? prev : { ...prev, [key]: px })),
    [],
  );

  const run = async (termOverride?: string) => {
    const term = (termOverride ?? query).replace(/\s+/g, " ").trim();
    if (term.length < 2) {
      setError("Type a category of at least 2 characters.");
      return;
    }
    setBusy(true);
    setError(null);
    // A new keyword replaces the old results; never show one keyword's designs under another.
    setLoaded(null);
    setGroupChoice(null);
    try {
      const result = await search(term);
      if (!result.ok) {
        setError(result.error);
      } else if (!result.filters || result.filters.groups.length === 0) {
        setError(`IndiaMART returned no filter data for “${term}”. Try a broader term.`);
      } else {
        setLoaded({ filters: result.filters, matches: result.matches });
        setSelected(new Set());
        setListingTop({});
        setImportMessage(null);
      }
    } catch {
      setError("Could not reach IndiaMART search. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const toggle = (key: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  // The category group: its B2B / e-commerce websites are benchmarked first (competitors.ts).
  const group = groupChoice
    ? groupById(groupChoice)
    : groupFor(loaded ? [loaded.filters.query, loaded.filters.categoryName] : []);

  const researchControl: ResearchControl = {
    target: `“${category}” listing pages`,
    description: `Stage 1 of 3. ${searchModelOf(ai.active) || "The search model"} searches the web for “${category}” and takes the top ${TOP_SITES} websites it finds (marketplaces, online stores, B2B portals; never IndiaMART). ${ai.active.model.trim() || "The research model"} looks for each one’s search or listing page — only websites where one is read count as competitors. If fewer than ${MIN_COMPETITORS} are found, the ${group.label} websites (${group.domains.join(", ")}) are added. It reads their pages until each of the six designs is taken from ${MIN_REFERENCES} of them (up to ${MAX_PAGES} pages), keeping a filter only when the quoted words appear on the page. Uses your OpenRouter credit.${webEngine(searchModelOf(ai.active)) === "exa" ? ` Note: ${searchModelOf(ai.active)} has no web search of its own, so the web-found websites come from Exa and are often small shops; Grok (x-ai/grok-4.7) ranks marketplaces better.` : ""}`,
    savedTitle: "Research saved — shared with everyone signed in",
    blockedReason: !signedIn
      ? "Sign in with your @indiamart.com email first (PDP tab → MCAT configuration card) — research is saved for the team."
      : !benchmarks.configured
        ? "Supabase is not configured for this build."
        : ai.settings.provider !== "openrouter"
          ? "Web research needs OpenRouter. Switch the provider in Your AI key."
          : !ai.active.apiKey.trim()
            ? "Enter your OpenRouter key in Your AI key."
            : !ai.active.model.trim()
              ? "Choose a model in Your AI key."
              : null,
    run: async (onProgress, signal) => {
      let result: FilterResearchResult;
      try {
        result = await runFilterResearch({
          provider: ai.settings.provider,
          settings: ai.active,
          category,
          group,
          onProgress,
          signal,
          ...(aiFetch ? { fetchImpl: aiFetch } : {}),
        });
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return { saved: false, errors: ["Cancelled before anything was saved."] };
        }
        return { saved: false, errors: [err instanceof Error ? err.message : String(err)] };
      }
      const saved = await benchmarks.importText(JSON.stringify(result.file));
      if (!saved.ok) return { saved: false, errors: saved.errors };
      const total = saved.set.file.entries.length;
      const inspected = inspectedFilterEntries(saved.set.file).length;
      return {
        saved: true,
        summary: [
          result.competitors.length > 0
            ? `Search or listing page read on: ${result.competitors.join(", ")}.`
            : `No competitor search page could be read for “${category}”.`,
          result.groupAdded.length > 0
            ? `The web search found fewer than ${MIN_COMPETITORS} competitors, so the ${group.label} websites were added: ${result.groupAdded.join(", ")}.`
            : `${group.label} websites not needed: the web search found ${MIN_COMPETITORS} or more competitors.`,
          result.topSites.length > 0
            ? `Top websites for “${category}”: ${result.topSites.map((t) => `${t.rank}. ${t.site}`).join(", ")}.`
            : "The web search returned no top websites.",
          `${total} listing pages: ${inspected} inspected, ${total - inspected} could not be inspected.`,
          `${result.droppedObservations} AI observation(s) dropped because their quote was not on the page.`,
          result.cost !== null
            ? `Cost reported by OpenRouter: $${result.cost.toFixed(4)}.`
            : "OpenRouter did not report the cost for this run.",
          ...coverageSummary(result.coverage),
          ...saved.warnings,
        ],
      };
    },
  };

  const importFile = async (file: File) => {
    setImportMessage(null);
    let text: string;
    try {
      text = await readFileText(file);
    } catch (err) {
      setImportMessage({ ok: false, lines: [err instanceof Error ? err.message : String(err)] });
      return;
    }
    const result = await benchmarks.importText(text);
    if (!result.ok) {
      setImportMessage({ ok: false, lines: result.errors });
      return;
    }
    const other =
      categoryKey(result.set.file.category) !== categoryKey(category)
        ? [
            `This file is for “${result.set.file.category}”, not “${category}”. Search that category to use it.`,
          ]
        : [];
    setImportMessage({
      ok: true,
      lines: [`Saved research for “${result.set.file.category}”.`, ...other, ...result.warnings],
    });
  };

  const previewProps = loaded && {
    filters: loaded.filters,
    matches: loaded.matches,
    selected,
    onToggle: toggle,
  };
  const top = (id: DesignTab) => listingTop[measureKey(id)];
  const baselineTop = top("current");

  const foldLine = (id: DesignTab) => {
    const px = top(id);
    if (px === undefined || px <= 0) return null;
    const share = Math.round((px / viewport.height) * 100);
    const diff =
      id !== "current" && baselineTop !== undefined && baselineTop > 0
        ? ` — ${Math.abs(px - baselineTop)} px ${px <= baselineTop ? "less" : "more"} than the current IndiaMART page`
        : id !== "current"
          ? " — open Current IndiaMART at this screen size to compare"
          : "";
    return `First listing starts at ${px} px (${share}% of the ${viewport.height} px screen)${diff}.`;
  };

  const inspectedCount = inspectedFilterEntries(research?.file ?? null).length;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <CardTitle>Step 1 — Category</CardTitle>
            <SavedSearchesButton
              sets={benchmarks.sets}
              signedIn={signedIn && benchmarks.configured}
              loading={benchmarks.loading}
              errors={benchmarks.errors}
              onOpen={(set) => {
                // Shows that research again: IndiaMART's public search is read for the
                // filter data (no AI key), the designs come from the saved screenshots.
                setPinnedId(set.id);
                setQuery(set.file.category);
                setTab("current");
                void run(set.file.category);
              }}
            />
          </div>
          <CardDescription>
            Type the category (as a buyer would search it, e.g. limestone). PDP Genie runs that
            search on IndiaMART and reads the filters IndiaMART returns. The MCAT configuration is
            not used here.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            className="flex flex-col gap-3 sm:flex-row sm:items-end"
            onSubmit={(event) => {
              event.preventDefault();
              setPinnedId(null);
              void run();
            }}
          >
            <div className="flex-1 space-y-1.5">
              <Label htmlFor="search-term">Category</Label>
              <Input
                id="search-term"
                value={query}
                maxLength={120}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="e.g. limestone, ms pipe, led tv"
              />
            </div>
            <Button type="submit" disabled={busy}>
              <Search className="size-3.5" />
              {busy ? "Reading IndiaMART search…" : "Read IndiaMART filters"}
            </Button>
          </form>
          {error && (
            <p role="alert" className="mt-2 text-xs text-destructive">
              {error}
            </p>
          )}
          {!signedIn && onSendSignInLink && (
            <div className="mt-4 rounded-md border px-3 py-3 text-sm">
              <SignInForm
                onSend={onSendSignInLink}
                intro="Sign in with your @indiamart.com email to see saved searches (no AI key needed) and to save research for the team."
              />
            </div>
          )}
          {loaded && <PageFiltersSummary filters={loaded.filters} />}
        </CardContent>
      </Card>

      {loaded && (
        <Card>
          <CardHeader>
            <CardTitle>Step 2 — Benchmark other sites’ filters</CardTitle>
            <CardDescription>
              Which websites rank for “{category}”, and which filters do they offer on their listing
              pages? Every finding quotes the page it came from; IndiaMART is never a benchmark.
              Text excerpts do not show layout, so this records which filters exist, not how they
              look.
              {loaded.filters.categoryName.trim() &&
              loaded.filters.categoryName.trim().toLowerCase() !==
                loaded.filters.query.trim().toLowerCase()
                ? ` Researched as “${category}”, the category IndiaMART matched “${loaded.filters.query}” to.`
                : ""}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {research ? (
              <p className="text-sm">
                Using saved research from {research.file.researchedAt} (
                {research.file.entries.length} pages, {inspectedCount} inspected) by{" "}
                {research.uploadedBy}. Viewing it needs no AI key; running it again replaces it for
                everyone.
                {oldResearch && (
                  <span className="mt-1 block font-medium">
                    It was made before the competitor search. Run the research again to find this
                    keyword’s competitors and their search pages.
                  </span>
                )}
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">
                {benchmarks.loading
                  ? "Loading saved research…"
                  : `No saved research for “${category}” yet.`}
              </p>
            )}
            {benchmarks.errors.map((line) => (
              <p key={line} className="text-xs text-destructive">
                {line}
              </p>
            ))}
            <div className="space-y-1.5">
              <Label htmlFor="search-group">Category group (backup competitors)</Label>
              <select
                id="search-group"
                value={group.id}
                onChange={(event) => setGroupChoice(event.target.value)}
                className="h-9 w-full rounded-md border bg-background px-2 text-sm sm:w-auto"
              >
                {ALL_GROUPS.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.label} — {g.kind}
                  </option>
                ))}
              </select>
              <p className="text-xs text-muted-foreground">
                {groupChoice ? "Chosen by you" : "Matched from the keyword"}: {group.kind} websites{" "}
                {group.domains.join(", ")}. They are added only if the web search finds fewer than{" "}
                {MIN_COMPETITORS} competitors for “{category}”. Change it before running the
                research.
              </p>
            </div>
            <ResearchRunner research={researchControl} />
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInput}
                type="file"
                accept="application/json,.json"
                className="hidden"
                aria-label="Research file"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (file) void importFile(file);
                }}
              />
              <Button
                size="sm"
                variant="outline"
                disabled={!signedIn || !benchmarks.configured}
                onClick={() => fileInput.current?.click()}
              >
                <Upload className="size-3.5" />
                Import research file
              </Button>
              <span className="text-xs text-muted-foreground">
                A {`"pdp-genie-search-filter-benchmark"`} JSON file; validated in full before it is
                saved.
              </span>
            </div>
            {importMessage && (
              <div
                role={importMessage.ok ? "status" : "alert"}
                className={
                  importMessage.ok
                    ? "rounded-md border px-3 py-2 text-xs"
                    : "rounded-md border border-destructive/50 px-3 py-2 text-xs text-destructive"
                }
              >
                <p className="font-medium">
                  {importMessage.ok ? "Imported" : "Not imported — nothing changed"}
                </p>
                <ul className="mt-1 list-inside list-disc">
                  {importMessage.lines.map((l) => (
                    <li key={l}>{l}</li>
                  ))}
                </ul>
              </div>
            )}

            {research && (
              <div className="space-y-3">
                <TopSites file={research.file} />
                <details className="rounded-md border px-3 py-2">
                  <summary className="cursor-pointer text-sm font-medium">
                    Benchmarked sites ({research.file.entries.length})
                  </summary>
                  <ul className="mt-2 space-y-3 text-xs">
                    {research.file.entries.map((entry) => (
                      <li key={entry.url} className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium">{entry.site}</span>
                          <Badge variant="secondary">{entry.type}</Badge>
                          {entry.status === "not-inspected" && (
                            <Badge variant="outline">Not inspected</Badge>
                          )}
                        </div>
                        <a
                          href={entry.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex max-w-full items-center gap-1 break-all text-primary underline underline-offset-2"
                        >
                          {entry.url}
                          <ExternalLink className="size-3 shrink-0" />
                        </a>
                        {entry.status === "inspected" ? (
                          <ul className="list-inside list-disc text-muted-foreground">
                            {entry.observations.map((o) => (
                              <li key={`${o.pattern}-${o.evidence}`}>
                                {o.pattern === "other" ? "Other" : FILTER_PATTERNS[o.pattern].label}
                                : {o.note} — “{o.evidence}”
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="text-muted-foreground">{entry.reason}</p>
                        )}
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2 text-xs text-muted-foreground">{research.file.method}</p>
                </details>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {loaded && previewProps && (
        <Card id="search-designs">
          <CardHeader>
            <CardTitle>Step 3 — Filter designs</CardTitle>
            <CardDescription>
              Today’s IndiaMART filter area next to six suggested designs (one with every filter
              open), benchmarked against the competitor websites for this keyword — each with its
              rationale and the websites it is taken from. Tap options in a preview to see the
              selected state; previews do not re-run the search.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <Button
                size="lg"
                className="w-full sm:w-auto"
                disabled={designStatus?.kind === "busy" || designBlocked !== null}
                onClick={() => void generateDesigns()}
              >
                <Sparkles className="size-4" />
                {designStatus?.kind === "busy"
                  ? "Designing…"
                  : `Generate ${AI_DESIGN_COUNT} AI Designs`}
              </Button>
              <span className="text-xs text-muted-foreground">
                {designBlocked ??
                  `${designModels.join(", ")} design ${AI_DESIGN_COUNT} filter UIs for mobile and desktop from IndiaMART’s data and the competitor benchmark${judgeModel ? `; ${judgeModel} recommends one` : ""}.`}
              </span>
            </div>
            {aiDesign && (
              <p className="text-xs text-muted-foreground">
                {showFixed
                  ? "Showing the six fixed designs. "
                  : `AI designs by ${(aiDesign.models ?? [aiDesign.model]).join(", ")} on ${aiDesign.generatedAt.slice(0, 10)}. `}
                <button
                  type="button"
                  className="font-medium underline underline-offset-2"
                  onClick={() => {
                    setShowFixed((v) => !v);
                    setTab("current");
                  }}
                >
                  {showFixed ? "Show the AI designs" : "Show the fixed designs instead"}
                </button>
              </p>
            )}
            {designStatus?.kind === "error" && (
              <p role="alert" className="text-xs text-destructive">
                {designStatus.text}
              </p>
            )}
            {designStatus?.kind === "done" && (
              <ul
                role="status"
                aria-label="AI design result"
                className="list-inside list-disc text-xs"
              >
                {designStatus.lines.map((l) => (
                  <li key={l}>{l}</li>
                ))}
              </ul>
            )}
            {designStatus?.kind === "done" && designStatus.corrections.length > 0 && (
              <details className="text-xs text-muted-foreground">
                <summary className="cursor-pointer">
                  {designStatus.corrections.length} automatic correction
                  {designStatus.corrections.length === 1 ? "" : "s"} to the AI’s answers (details)
                </summary>
                <ul className="mt-1 list-inside list-disc">
                  {designStatus.corrections.map((c) => (
                    <li key={c}>{c}</li>
                  ))}
                </ul>
              </details>
            )}
            {recommendation && (
              <section
                aria-label="Recommended design"
                className="space-y-1 rounded-md border border-primary/40 bg-primary/5 px-3 py-2 text-sm"
              >
                <p>
                  <span className="font-semibold">Recommended: {recommendation.name}</span>{" "}
                  <span className="text-xs text-muted-foreground">
                    picked by {recommendation.model} from the {concepts.length} designs
                  </span>{" "}
                  {tab !== recommendation.id && (
                    <button
                      type="button"
                      className="text-xs font-medium underline underline-offset-2"
                      onClick={() => setTab(recommendation.id)}
                    >
                      Open it
                    </button>
                  )}
                </p>
                <ul className="list-disc space-y-0.5 pl-5 text-xs">
                  {recommendation.reasons.map((r) => (
                    <li key={r}>{r}</li>
                  ))}
                </ul>
                <p className="text-xs text-muted-foreground">
                  The AI’s judgement of the checked designs — compare the previews yourself.
                </p>
              </section>
            )}
            <Tabs value={tab} onValueChange={(v) => setTab(v as DesignTab)}>
              <TabsList className="h-auto flex-wrap">
                <TabsTrigger value="current">Current IndiaMART</TabsTrigger>
                {concepts.map((c) => (
                  <TabsTrigger key={c.id} value={c.id}>
                    {c.name}
                    {recommendation?.id === c.id && (
                      <span aria-hidden="true" className="ml-1 text-primary">
                        ★
                      </span>
                    )}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
            {designNote && (
              <p role="status" className="rounded-md border px-3 py-2 text-sm">
                {designNote}
              </p>
            )}
            {templates && (
              <div
                role="note"
                aria-label="General templates"
                className="space-y-1 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs"
              >
                <p>
                  <span className="font-medium">
                    General templates — no {device} design from “{category}”’s competitors yet.
                  </span>{" "}
                  {oldResearch
                    ? "This research was made before the competitor search. Run the benchmark research again in Step 2."
                    : `Designs are taken only from the search pages of this keyword’s competitors (${topSiteNames.join(", ") || "none found"}), and none of them has a ${device} screenshot in the layout library. These six are IndiaMART’s general templates with this keyword’s filters, not taken from a competitor.`}
                </p>
                {sitesWithoutLayout(topSiteNames, device).length > 0 && (
                  <p>
                    Send {device} screenshots of the search page (and the screen after tapping
                    Filter) on: {sitesWithoutLayout(topSiteNames, device).join(", ")}.
                  </p>
                )}
              </div>
            )}
            {hidden.length > 0 && (
              <div
                role="note"
                aria-label="Designs not shown"
                className="space-y-1 rounded-md border px-3 py-2 text-xs"
              >
                <p>
                  <span className="font-medium">
                    {hidden.length} design{hidden.length === 1 ? "" : "s"} not shown on {device}
                    :{" "}
                  </span>
                  their {device} layouts come from websites that are not among this keyword’s
                  competitors —{" "}
                  {hidden
                    .map((spec) => {
                      const sites = layoutSitesOf(spec, device);
                      return `${spec.name}${sites.length > 0 ? ` (${sites.join(", ")})` : " (no competitor layout)"}`;
                    })
                    .join("; ")}
                  .
                </p>
                {sitesWithoutLayout(topSiteNames, device).length > 0 && (
                  <p>
                    To get more {device} designs, send {device} screenshots of the search page on:{" "}
                    {sitesWithoutLayout(topSiteNames, device).join(", ")}.
                  </p>
                )}
              </div>
            )}
            <div className="flex flex-wrap items-end gap-4">
              <div className="space-y-1.5">
                <span className="text-xs font-medium text-muted-foreground">Preview device</span>
                <div className="inline-flex rounded-lg border bg-muted p-0.5">
                  {(
                    [
                      ["mobile", "Mobile", <Smartphone key="m" className="size-3.5" />],
                      ["desktop", "Desktop", <Monitor key="d" className="size-3.5" />],
                    ] as const
                  ).map(([value, label, icon]) => (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={device === value}
                      onClick={() => setDevice(value)}
                      className={
                        device === value
                          ? "inline-flex items-center gap-1.5 rounded-md bg-background px-3 py-1.5 text-xs font-medium shadow-sm"
                          : "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium text-muted-foreground"
                      }
                    >
                      {icon}
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <ViewportControls
                key={device}
                device={device}
                viewport={viewport}
                onChange={(next) => setViewports((prev) => ({ ...prev, [device]: next }))}
              />
            </div>

            {concept ? (
              <div className="space-y-1">
                <p className="text-sm font-semibold">Rationale</p>
                <ul className="list-disc space-y-0.5 pl-5 text-xs text-muted-foreground">
                  {concept.rationale.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </div>
            ) : (
              <div className="space-y-1">
                <p className="text-sm font-medium">Current IndiaMART (baseline)</p>
                <p className="text-sm text-muted-foreground">
                  {device === "mobile"
                    ? `Today’s m.indiamart.com mobile search filter area for “${loaded.filters.query}”, rebuilt with IndiaMART’s own rules and styles: city chips (All India selected), related categories, then ${currentVariant(loaded.filters)}.`
                    : `Today’s dir.indiamart.com desktop search filter area for “${loaded.filters.query}”, rebuilt from screenshots of the live page: the title, the search term as an editable chip, city chips (All India selected), related categories with pictures, then ${currentVariant(loaded.filters)}${loaded.filters.current.priceInline ? " (in a card on the right)" : ""}. The listing cards below the price are not in those screenshots, so that part is approximate.`}
                </p>
              </div>
            )}
            {foldLine(tab) && (
              <p role="status" className="text-sm font-medium">
                {foldLine(tab)}
              </p>
            )}

            {device === "desktop" && !concept ? (
              <DeviceFrame
                key={`current-desktop-${viewport.width}x${viewport.height}`}
                viewport={viewport}
                scrollable
                label="Current IndiaMART — desktop results"
              >
                <CurrentIndiaMartDesktop
                  filters={loaded.filters}
                  matches={loaded.matches}
                  onMeasure={measure(measureKey("current"))}
                />
              </DeviceFrame>
            ) : device === "mobile" && !concept ? (
              <div className="mx-auto max-w-md">
                <DeviceFrame
                  key={`current-${viewport.width}x${viewport.height}`}
                  viewport={viewport}
                  scrollable
                  label="Current IndiaMART — mobile results"
                >
                  <CurrentIndiaMartMobile
                    {...previewProps}
                    onMeasure={measure(measureKey("current"))}
                  />
                </DeviceFrame>
              </div>
            ) : concept && device === "mobile" ? (
              <div className="grid gap-6 md:grid-cols-2">
                <div className="space-y-1">
                  <p className="text-center text-xs font-medium">Results page with filter bar</p>
                  <DeviceFrame
                    key={`${concept.id}-results`}
                    viewport={viewport}
                    scrollable
                    label={`${concept.name} — mobile results`}
                  >
                    <MobileResults
                      {...previewProps}
                      concept={concept}
                      onMeasure={measure(measureKey(concept.id))}
                    />
                  </DeviceFrame>
                </div>
                <div className="space-y-1">
                  <p className="text-center text-xs font-medium">
                    {concept.id === "supplier-finder" ? "City selector open" : "Filters open"}
                  </p>
                  <DeviceFrame
                    key={`${concept.id}-sheet`}
                    viewport={viewport}
                    scrollable={false}
                    label={`${concept.name} — mobile filters open`}
                    overlay={<MobileOpen {...previewProps} concept={concept} />}
                  >
                    <MobileResults {...previewProps} concept={concept} />
                  </DeviceFrame>
                </div>
              </div>
            ) : concept ? (
              <DeviceFrame
                key={`${concept.id}-desktop`}
                viewport={viewport}
                scrollable
                label={`${concept.name} — desktop results`}
              >
                <DesktopResults
                  {...previewProps}
                  concept={concept}
                  onMeasure={measure(measureKey(concept.id))}
                />
              </DeviceFrame>
            ) : null}
            {concept && (
              <BenchmarkReferences
                references={concept.references}
                inspiredBy={concept.inspiredBy}
                layoutSource={concept.layoutSource}
                keywordSites={keywordSites(research?.file ?? null)}
                layoutChecked={benchmarkSitesKnown(research?.file ?? null)}
                designName={concept.name}
                hasResearch={research !== null && inspectedCount > 0}
              />
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
