import { ExternalLink } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { webEngine } from "@/lib/ai/providers";
import { bareDomain, sameSite, sitesWithoutLayout } from "@/lib/search/competitor-layouts";
import type { FilterBenchmarkFile } from "@/lib/search/filter-benchmark";
import { keywordSites } from "@/lib/search/filter-concepts";

function ScreenshotBadges({
  site,
  noMobile,
  noDesktop,
}: {
  site: string;
  noMobile: string[];
  noDesktop: string[];
}) {
  return (
    <>
      {(["mobile", "desktop"] as const).map((device) =>
        (device === "mobile" ? noMobile : noDesktop).includes(site) ? (
          <Badge key={device} variant="outline">
            No {device} screenshot
          </Badge>
        ) : (
          <Badge key={device} variant="secondary">
            {device === "mobile" ? "Mobile" : "Desktop"} screenshot in library
          </Badge>
        ),
      )}
    </>
  );
}

/** How many search / listing pages research read on this website. */
function ReadBadge({ file, site }: { file: FilterBenchmarkFile; site: string }) {
  const pages = file.entries.filter((e) => sameSite(bareDomain(e.url), bareDomain(site)));
  const read = pages.filter((e) => e.status === "inspected").length;
  // Only a positive count is shown (user request, Dec 2026: no "none readable" badge).
  if (read > 0) {
    return (
      <Badge variant="secondary">
        {read} listing page{read === 1 ? "" : "s"} read
      </Badge>
    );
  }
  return null;
}

/**
 * This keyword's competitors (user request, Dec 2026): every website the web search
 * found, in its rank order, then — when fewer than five had a listing page — the category
 * group's websites added as a backup. Each shows how it was found, how many listing
 * pages were read and its screenshot status.
 */
export function TopSites({ file }: { file: FilterBenchmarkFile }) {
  const top = file.topSites ?? [];
  const groupSites = file.group ? (file.competitors ?? []) : [];
  if (top.length === 0 && groupSites.length === 0) return null;
  const competitors = keywordSites(file);
  const noMobile = sitesWithoutLayout(competitors, "mobile");
  const noDesktop = sitesWithoutLayout(competitors, "desktop");
  const rankOf = (site: string) => top.find((t) => sameSite(bareDomain(t.site), site)) ?? null;
  return (
    <section aria-label="Top websites for this keyword" className="space-y-3">
      <div className="space-y-1">
        <p className="text-sm font-medium">
          Competitors for “{file.category}” ({competitors.length})
          <span className="font-normal text-muted-foreground">
            {" "}
            — the websites the web search found
            {file.topSitesModel ? ` (ranked by ${file.topSitesModel})` : ""}, then the group’s
            backup websites; designs are taken only from their search pages
          </span>
        </p>
        {competitors.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            No competitor search page could be read for this keyword.
          </p>
        ) : (
          <ul className="space-y-1 text-xs">
            {competitors.map((site) => {
              const t = rankOf(site);
              return (
                <li key={site} className="flex flex-wrap items-center gap-2">
                  <a
                    href={t?.url ?? `https://${site}/`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-primary underline underline-offset-2"
                  >
                    {site}
                    <ExternalLink className="size-3 shrink-0" />
                  </a>
                  <span className="text-muted-foreground">
                    {t
                      ? `web search #${t.rank}`
                      : `${file.group?.label ?? "category group"} website (backup)`}
                  </span>
                  <ReadBadge file={file} site={site} />
                  <ScreenshotBadges site={site} noMobile={noMobile} noDesktop={noDesktop} />
                </li>
              );
            })}
          </ul>
        )}
        {file.group && (
          <p className="text-xs text-muted-foreground">
            Category group: {file.group.label} ({file.group.kind}).{" "}
            {groupSites.length > 0
              ? `The web search found fewer than 5 competitors, so its websites were added: ${groupSites.join(", ")}.`
              : "Its websites were not needed: the web search found enough competitors."}
          </p>
        )}
      </div>
      {file.topSitesModel && webEngine(file.topSitesModel) === "exa" && (
        <p className="text-xs text-muted-foreground">
          {file.topSitesModel} has no web search of its own, so these websites come from Exa, which
          often returns small shops rather than marketplaces. Grok (x-ai/grok-4.7) uses its own web
          search.
        </p>
      )}
    </section>
  );
}
