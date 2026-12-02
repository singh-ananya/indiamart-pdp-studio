import { useState } from "react";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { normalizeDomain, type CompetitorGroup } from "@/lib/search/competitors";

/** The competitor websites the research will search; the user can remove or add sites. */
export function CompetitorPicker({
  domains,
  groups,
  onChange,
  disabled,
}: {
  domains: string[];
  /** Matched category groups (for the explanation); general is always included. */
  groups: CompetitorGroup[];
  onChange: (domains: string[]) => void;
  disabled?: boolean;
}) {
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const add = () => {
    const domain = normalizeDomain(draft);
    if (!domain) {
      setError("Type a website such as ajio.com (IndiaMART itself cannot be a competitor).");
      return;
    }
    setError(null);
    setDraft("");
    if (!domains.includes(domain)) onChange([...domains, domain]);
  };
  const matched = groups.filter((g) => g.id !== "general").map((g) => g.label);
  return (
    <section aria-label="Competitor websites" className="space-y-2 rounded-lg border p-4">
      <div>
        <p className="text-sm font-medium">Known competitors to also check ({domains.length})</p>
        <p className="text-xs text-muted-foreground">
          Research searches the whole web for the keyword and benchmarks whichever sites come up
          (never IndiaMART). It also searches each site below:{" "}
          {matched.length > 0
            ? `IndiaMART competitors for ${matched.join(" and ")}, plus the B2B and general marketplaces.`
            : "the B2B and general marketplaces — add the category’s own competitors if you know them."}{" "}
          Remove any you don’t want.
        </p>
      </div>
      <ul className="flex flex-wrap gap-2">
        {domains.map((d) => (
          <li
            key={d}
            className="inline-flex items-center gap-1 rounded-full border bg-muted px-3 py-1 text-xs"
          >
            {d}
            <button
              type="button"
              aria-label={`Remove ${d}`}
              disabled={disabled}
              onClick={() => onChange(domains.filter((x) => x !== d))}
              className="text-muted-foreground hover:text-foreground"
            >
              <X className="size-3" />
            </button>
          </li>
        ))}
      </ul>
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          add();
        }}
      >
        <Input
          aria-label="Add competitor website"
          value={draft}
          disabled={disabled}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="Add a competitor, e.g. snapdeal.com"
          className="h-8 max-w-xs text-xs"
        />
        <Button type="submit" size="sm" variant="outline" disabled={disabled || !draft.trim()}>
          <Plus className="size-3.5" />
          Add
        </Button>
      </form>
      {error && <p className="text-xs text-destructive">{error}</p>}
    </section>
  );
}
