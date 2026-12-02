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
  runFilterResearch,
  type FilterResearchResult,
} from "@/lib/ai/filter-research";
import { BenchmarkReferences } from "@/components/search/benchmark-references";
import { SavedSearchesButton } from "@/components/search/saved-searches-button";
import { CurrentIndiaMartDesktop } from "@/components/search/im-desktop";
import { CompetitorPicker } from "@/components/search/competitor-picker";
import { competitorsFor, type CompetitorSelection } from "@/lib/search/competitors";
import type { SearchMatch, SearchResult } from "@/lib/indiamart/product";
import type { SearchFilters } from "@/lib/indiamart/search-filters";
import { DEFAULT_VIEWPORTS, type Viewport } from "@/lib/pdp/studio-state";
import type { DeviceMode } from "@/lib/pdp/types";
import {
  categoryKey,
  countFilterPatterns,
  FILTER_PATTERNS,
  inspectedFilterEntries,
} from "@/lib/search/filter-benchmark";
import type { FilterBenchmarkRemote } from "@/lib/search/filter-benchmark-store";
import {
  conceptFromSpec,
  generateFilterConcepts,
  MIN_REFERENCES,
} from "@/lib/search/filter-concepts";
import { designSearchFilters, storedDesignSpecs } from "@/lib/ai/filter-design";

interface SearchFilterStudioProps {
  /** Searches IndiaMART; the same server function the PDP products use. */
  search: (query: string) => Promise<SearchResult>;
  /** Signed in with an @indiamart.com account (needed to save and read research). */
  signedIn: boolean;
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
  ai,
  aiFetch,
  filterBenchmarkRemote,
}: SearchFilterStudioProps) {
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [tab, setTab] = useState<DesignTab>("current");
  const [device, setDevice] = useState<DeviceMode>("mobile");
  const [viewports, setViewports] = useState<Record<DeviceMode, Viewport>>(DEFAULT_VIEWPORTS);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  /** Competitor websites the research is limited to; chosen per search, editable. */
  const [competitors, setCompetitors] = useState<CompetitorSelection>({ groups: [], domains: [] });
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

  // AI designs saved with the research are shown (no key needed); otherwise the fixed five.
  const [showFixed, setShowFixed] = useState(false);
  const aiDesign = research?.file.aiDesign ?? null;
  const concepts = useMemo(() => {
    if (!loaded) return [];
    const file = research?.file ?? null;
    if (aiDesign && !showFixed) {
      return storedDesignSpecs(aiDesign, loaded.filters, file).map((spec) =>
        conceptFromSpec(loaded.filters, file, device, spec),
      );
    }
    return generateFilterConcepts(loaded.filters, file, device);
  }, [loaded, research, device, aiDesign, showFixed]);

  // "Generate 5 AI Designs": the AI designs from IndiaMART's data and the benchmark.
  const [designStatus, setDesignStatus] = useState<
    { kind: "busy" } | { kind: "error"; text: string } | { kind: "done"; lines: string[] } | null
  >(null);
  const aiReady = ai.active.apiKey.trim() !== "" && ai.active.model.trim() !== "";
  const designBlocked = !research
    ? "Run the benchmark research in Step 2 first — the AI designs from it."
    : !signedIn
      ? "Sign in first — AI designs are saved with the research for the team."
      : !aiReady
        ? "Add your AI key above to get AI designs; the five fixed designs are shown without it."
        : null;
  const generateDesigns = async () => {
    if (!loaded || !research || designBlocked) return;
    setDesignStatus({ kind: "busy" });
    try {
      const result = await designSearchFilters({
        provider: ai.settings.provider,
        settings: ai.active,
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
      setTab(`ai-1`);
      setDesignStatus({
        kind: "done",
        lines: [
          `${result.specs.filter((s) => s.source === "ai").length} of 5 designs by ${ai.active.model.trim()}.`,
          ...(result.cost !== null
            ? [`Cost reported by OpenRouter: $${result.cost.toFixed(4)}.`]
            : []),
          ...(saved.ok
            ? ["Saved with the research — Saved searches shows them without a key."]
            : [`Not saved: ${saved.errors[0] ?? "unknown error"}`]),
          ...result.corrections.map((c) => `Corrected: ${c}`),
        ],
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
    ? "The five designs below use IndiaMART's own filter data. Run the benchmark research in Step 2 to see which competitor websites each one is taken from."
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
    try {
      const result = await search(term);
      if (!result.ok) {
        setError(result.error);
      } else if (!result.filters || result.filters.groups.length === 0) {
        setError(`IndiaMART returned no filter data for “${term}”. Try a broader term.`);
      } else {
        setLoaded({ filters: result.filters, matches: result.matches });
        setCompetitors(
          competitorsFor([term, result.filters.categoryName, result.filters.topCategory]),
        );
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

  const researchControl: ResearchControl = {
    target: `“${category}” listing pages`,
    description: `Searches the whole web for “${category}” (buy online, suppliers, price list…) — the sites that come up are this keyword’s competitors — plus the known competitors below, never IndiaMART. Reads their listing pages until each of the five designs is taken from ${MIN_REFERENCES} competitor websites (up to ${MAX_PAGES} pages), keeping a filter only when the quoted words appear on the page. Uses your OpenRouter credit.`,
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
          competitors: competitors.domains,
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

  const patternCounts = countFilterPatterns(research?.file ?? null);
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
        </CardContent>
      </Card>

      {loaded && (
        <Card>
          <CardHeader>
            <CardTitle>Step 2 — Benchmark other sites’ filters</CardTitle>
            <CardDescription>
              Which filters do other e-commerce and B2B sites offer on their “{category}” listing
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
            <CompetitorPicker
              domains={competitors.domains}
              groups={competitors.groups}
              onChange={(domains) => setCompetitors((prev) => ({ ...prev, domains }))}
            />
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
                <div>
                  <p className="text-sm font-medium">Filters seen across {inspectedCount} sites</p>
                  {patternCounts.length === 0 ? (
                    <p className="text-xs text-muted-foreground">No filters were recorded.</p>
                  ) : (
                    <ul className="mt-1 space-y-1 text-xs">
                      {patternCounts.map(({ pattern, sites }) => (
                        <li key={pattern} className="flex flex-wrap items-center gap-2">
                          <span className="w-14 shrink-0 font-medium tabular-nums">
                            {sites.length} / {inspectedCount}
                          </span>
                          <span>{FILTER_PATTERNS[pattern].label}</span>
                          {FILTER_PATTERNS[pattern].kind === null && (
                            <Badge variant="outline">No IndiaMART data</Badge>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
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
              Today’s IndiaMART filter area next to five suggested designs, benchmarked against the
              competitor websites for this keyword — each with its rationale and the websites it is
              taken from. Tap options in a preview to see the selected state; previews do not re-run
              the search.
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
                {designStatus?.kind === "busy" ? "Designing…" : "Generate 5 AI Designs"}
              </Button>
              <span className="text-xs text-muted-foreground">
                {designBlocked ??
                  `The AI (${ai.active.model.trim()}) designs 5 filter UIs for mobile and desktop from IndiaMART’s data and the competitor benchmark.`}
              </span>
            </div>
            {aiDesign && (
              <p className="text-xs text-muted-foreground">
                {showFixed
                  ? "Showing the five fixed designs. "
                  : `AI designs by ${aiDesign.model} on ${aiDesign.generatedAt.slice(0, 10)}. `}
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
            <Tabs value={tab} onValueChange={(v) => setTab(v as DesignTab)}>
              <TabsList className="h-auto flex-wrap">
                <TabsTrigger value="current">Current IndiaMART</TabsTrigger>
                {concepts.map((c) => (
                  <TabsTrigger key={c.id} value={c.id}>
                    {c.name}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
            {designNote && (
              <p role="status" className="rounded-md border px-3 py-2 text-sm">
                {designNote}
              </p>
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
                <p className="text-sm font-semibold">Suggested UI: {concept.name}</p>
                <p className="text-sm text-muted-foreground">{concept.summary}</p>
                <p className="text-xs text-muted-foreground">
                  <span className="font-medium text-foreground">
                    {device === "mobile" ? "Mobile" : "Desktop"}:
                  </span>{" "}
                  {concept.layout}
                </p>
                <p className="pt-2 text-sm font-semibold">Rationale</p>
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
