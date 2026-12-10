import { useState } from "react";
import { History } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { inspectedFilterEntries } from "@/lib/search/filter-benchmark";
import type { StoredFilterBenchmark } from "@/lib/search/filter-benchmark-store";
import { designCoverage, FILTER_CONCEPT_IDS, MIN_REFERENCES } from "@/lib/search/filter-concepts";

function formatDate(iso: string) {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleString();
}

/**
 * "Saved searches (N)": every Search Genie research saved by anyone on the team (the
 * newest per category). Opening one shows its designs and benchmarks again — no AI key
 * and no AI calls; only IndiaMART's public search is read for the filter data.
 */
export function SavedSearchesButton({
  sets,
  available,
  loading,
  errors,
  onOpen,
}: {
  sets: StoredFilterBenchmark[];
  /** False only when Supabase is not configured; no sign-in is needed to view. */
  available: boolean;
  loading: boolean;
  errors: string[];
  onOpen: (set: StoredFilterBenchmark) => void;
}) {
  const [open, setOpen] = useState(false);
  const sorted = [...sets].sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" disabled={!available}>
          <History className="size-3.5" />
          {available
            ? `Saved searches (${loading ? "…" : sets.length})`
            : "Saved searches unavailable"}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[85vh] max-w-2xl grid-cols-[minmax(0,1fr)] overflow-x-hidden overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Saved searches</DialogTitle>
          <DialogDescription>
            Research saved by everyone on the team, newest per category. Open one to see its designs
            and benchmarks again — no AI key needed.
          </DialogDescription>
        </DialogHeader>
        {errors.map((e) => (
          <p key={e} className="text-xs text-destructive">
            {e}
          </p>
        ))}
        {sorted.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {loading
              ? "Loading…"
              : "Nothing saved yet. Run the benchmark research for a category first."}
          </p>
        ) : (
          <ul className="space-y-2" aria-label="Saved searches">
            {sorted.map((set) => {
              const coverage = designCoverage(set.file.entries);
              const covered = FILTER_CONCEPT_IDS.filter(
                (id) => coverage[id] >= MIN_REFERENCES,
              ).length;
              return (
                <li
                  key={set.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2"
                >
                  <div className="min-w-0 space-y-0.5">
                    <p className="truncate text-sm font-medium">{set.file.category}</p>
                    <p className="text-xs text-muted-foreground">
                      {formatDate(set.uploadedAt)}
                      {set.uploadedBy && ` · ${set.uploadedBy}`}
                    </p>
                    <div className="flex flex-wrap gap-1">
                      <Badge variant="secondary">
                        {inspectedFilterEntries(set.file).length} pages read
                      </Badge>
                      <Badge variant="secondary">
                        {set.file.competitors?.length ?? 0} competitors
                      </Badge>
                      <Badge
                        variant={covered === FILTER_CONCEPT_IDS.length ? "secondary" : "outline"}
                      >
                        {covered} of {FILTER_CONCEPT_IDS.length} designs with {MIN_REFERENCES}+
                        sites
                      </Badge>
                    </div>
                  </div>
                  <Button
                    size="sm"
                    aria-label={`Open ${set.file.category}`}
                    onClick={() => {
                      setOpen(false);
                      onOpen(set);
                    }}
                  >
                    Open
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
