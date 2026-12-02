import { ExternalLink } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { competitorLabel } from "@/lib/search/competitors";
import { MIN_REFERENCES, type ConceptReference } from "@/lib/search/filter-concepts";

/** The competitor websites a design is taken from: why each, and the quotes that show it. */
export function BenchmarkReferences({
  references,
  designName,
  hasResearch,
}: {
  references: ConceptReference[];
  designName: string;
  hasResearch: boolean;
}) {
  if (!hasResearch) {
    return (
      <p className="rounded-md border px-3 py-2 text-sm text-muted-foreground">
        Run the benchmark research in Step 2 to see the competitor websites {designName} is taken
        from.
      </p>
    );
  }
  return (
    <section aria-label="Benchmarks it is taken from" className="space-y-3">
      <div>
        <p className="text-sm font-semibold">
          Taken from {references.length} competitor website{references.length === 1 ? "" : "s"}
        </p>
        {references.length < MIN_REFERENCES && (
          <p className="text-xs text-destructive">
            Fewer than {MIN_REFERENCES}: the research could not find more competitor websites
            offering these filters.
          </p>
        )}
      </div>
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
