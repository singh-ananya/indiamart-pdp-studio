import { ExternalLink } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { competitorLabel } from "@/lib/search/competitors";
import {
  captureLabel,
  COMPETITOR_LAYOUTS,
  isKeywordSite,
  type LayoutSource,
} from "@/lib/search/competitor-layouts";
import type { ConceptReference, UiInspiration } from "@/lib/search/filter-concepts";

/** The competitor websites a design is taken from: why each, and the quotes that show it. */
/** The competitor screenshots this device's layout is taken from. */
function LayoutFrom({ source, sites }: { source: LayoutSource; sites: readonly string[] }) {
  return (
    <section
      aria-label="Layout taken from"
      className="space-y-2 rounded-md border border-primary/40 bg-primary/5 px-3 py-2 text-sm"
    >
      <p className="font-semibold">Layout taken from</p>
      <ul className="space-y-2">
        {source.from.map((id) => {
          const l = COMPETITOR_LAYOUTS[id];
          return (
            <li key={id} className="space-y-0.5">
              <p>
                <a
                  href={l.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-primary underline underline-offset-2"
                >
                  {l.site}
                  <ExternalLink className="size-3 shrink-0" />
                </a>{" "}
                <span className="text-xs text-muted-foreground">
                  {l.device} · “{l.keyword}” · {captureLabel(l)}
                </span>{" "}
                {isKeywordSite(id, sites) && (
                  <Badge variant="secondary">One of this keyword’s benchmark websites</Badge>
                )}
              </p>
              <p className="text-xs text-muted-foreground">The screenshot shows: {l.seen}</p>
            </li>
          );
        })}
      </ul>
      <p className="text-xs">
        <span className="font-medium">For IndiaMART:</span> {source.adapted} Drawn in IndiaMART’s
        colours with IndiaMART’s filters for this keyword.
      </p>
    </section>
  );
}

/** Where the design's UI idea comes from: a competitor (AI designs) or the app itself. */
function UiSource({ inspiredBy }: { inspiredBy: UiInspiration | undefined }) {
  if (!inspiredBy) {
    return (
      <p className="rounded-md border px-3 py-2 text-xs text-muted-foreground">
        <span className="font-medium text-foreground">UI idea:</span> the app’s own layout. The
        websites below offer these filters; their filter UI is not copied.
      </p>
    );
  }
  return (
    <section
      aria-label="UI idea taken from"
      className="space-y-1 rounded-md border border-primary/40 bg-primary/5 px-3 py-2 text-sm"
    >
      <p>
        <span className="font-semibold">UI idea taken from </span>
        <a
          href={inspiredBy.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 font-medium text-primary underline underline-offset-2"
        >
          {inspiredBy.site}
          <ExternalLink className="size-3 shrink-0" />
        </a>
      </p>
      <p>{inspiredBy.idea}</p>
      <p className="text-xs text-muted-foreground">
        AI’s description of this website’s filter UI, from the model’s own knowledge — not checked
        on the page. Open the link to compare; drawn in IndiaMART’s colours with IndiaMART’s
        filters.
      </p>
    </section>
  );
}

export function BenchmarkReferences({
  references,
  designName,
  hasResearch,
  inspiredBy,
  layoutSource,
  keywordSites = [],
  layoutChecked = true,
}: {
  references: ConceptReference[];
  designName: string;
  hasResearch: boolean;
  inspiredBy?: UiInspiration | undefined;
  layoutSource?: LayoutSource | undefined;
  /** This keyword's websites (top websites and researched pages), to label general layouts. */
  keywordSites?: readonly string[];
  /** False before research names the benchmark websites: no layout source is shown then. */
  layoutChecked?: boolean;
}) {
  const source = layoutSource ? (
    <LayoutFrom source={layoutSource} sites={keywordSites} />
  ) : layoutChecked || inspiredBy ? (
    <UiSource inspiredBy={inspiredBy} />
  ) : null;
  if (!hasResearch) {
    return (
      <div className="space-y-3">
        {source}
        <p className="rounded-md border px-3 py-2 text-sm text-muted-foreground">
          Run the benchmark research in Step 2 to see this keyword’s competitor websites that offer
          the filters {designName} uses.
        </p>
      </div>
    );
  }
  return (
    <section aria-label="Benchmarks it is taken from" className="space-y-3">
      {source}
      {/* Shown only when some competitor offers these filters; no "fewer than 5" warning
          (user request, Dec 2026). */}
      {references.length > 0 && (
        <p className="text-sm font-semibold">
          {references.length} competitor website{references.length === 1 ? "" : "s"} for this
          keyword offer{references.length === 1 ? "s" : ""} these filters
        </p>
      )}
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {references.map((ref) => (
          <li key={ref.url} className="space-y-2 rounded-lg border p-3">
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={ref.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-sm font-medium text-primary underline underline-offset-2"
              >
                {ref.site}
                <ExternalLink className="size-3 shrink-0" />
              </a>
              <Badge variant="secondary">
                {ref.type === "b2b" ? "B2B marketplace" : "Online store"}
              </Badge>
            </div>
            <div className="space-y-1 text-xs">
              <p className="font-medium">Why this website</p>
              <ul className="list-disc space-y-0.5 pl-4 text-muted-foreground">
                <li>
                  Offers {ref.evidence.length} of the filters this design uses:{" "}
                  {[...new Set(ref.evidence.map((e) => e.label))].join(", ")}.
                </li>
                {competitorLabel(ref.url) && (
                  <li>IndiaMART competitor — {competitorLabel(ref.url)}.</li>
                )}
                {ref.foundBy && <li>Found by the web search {ref.foundBy}.</li>}
                {ref.relevance && <li>AI note: {ref.relevance}</li>}
              </ul>
            </div>
            <div className="space-y-1 text-xs">
              <p className="font-medium">Taken from (quoted from the page)</p>
              <ul className="space-y-0.5 text-muted-foreground">
                {ref.evidence.map((e) => (
                  <li key={`${e.pattern}-${e.quote}`}>
                    {e.label}: “{e.quote}”
                  </li>
                ))}
              </ul>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
