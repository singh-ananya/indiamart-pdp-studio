import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { FilterGroup, SearchFilters } from "@/lib/indiamart/search-filters";
import type { SearchMatch } from "@/lib/indiamart/product";
import { ImListings } from "@/components/search/im-listing";
import { ImDesktopPage } from "@/components/search/im-desktop";
import {
  selectionKey,
  type FilterConcept,
  type FilterSelection,
  type FilterToggle,
} from "@/lib/search/filter-concepts";
import type { UiComponent } from "@/lib/search/ui-vocabulary";

/**
 * Previews of the five filter UIs (and today's IndiaMART page). Each design has a
 * results view, an "open" view (sheet or full-screen page) and a desktop view. Only
 * IndiaMART's own groups and options are shown; Suggested filters have no options.
 */

interface PreviewProps {
  concept: FilterConcept;
  filters: SearchFilters;
  matches: SearchMatch[];
  selected: FilterSelection;
  onToggle: (key: string) => void;
  /** Mobile results only: where the first listing starts (CSS px). */
  onMeasure?: ((px: number) => void) | undefined;
}

const count = (n: number) => n.toLocaleString("en-IN");
const shortLabel = (g: FilterGroup) => g.label.replace(/ \(per .*\)$/, "");
const inGroup = (selected: FilterSelection, group: FilterGroup) =>
  group.options.filter((o) => selected.has(selectionKey(group, o.label))).length;
const toggleKey = (t: FilterToggle) => selectionKey(t.group, t.option);
const rupees = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

/** Marker for a filter that comes from the benchmark, not from IndiaMART data. */
const SuggestedTag = () => <span className="im-s-new">Suggested</span>;

function SuggestedNote({ group }: { group: FilterGroup }) {
  const sites = group.suggestedBy ?? [];
  return (
    <p className="im-s-suggested-note">
      Offered by {sites.length} benchmarked site{sites.length === 1 ? "" : "s"}
      {sites.length > 0 ? ` (${sites.slice(0, 3).join(", ")}${sites.length > 3 ? ", …" : ""})` : ""}
      . IndiaMART search has no data for this filter yet, so no options are shown.
    </p>
  );
}

/**
 * Reports where the first listing starts, in CSS px from the top of the page.
 * offsetTop ignores the frame's visual scaling, so this is the real-size value.
 */
function useListingTop(onMeasure?: (px: number) => void) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (ref.current && onMeasure) onMeasure(Math.round(ref.current.offsetTop));
  });
  return ref;
}

/** IndiaMART's own listing cards - identical in every design and in the baseline. */
function Listings({
  matches,
  filters,
  columns,
}: {
  matches: SearchMatch[];
  filters: SearchFilters;
  columns?: 1 | 2;
}) {
  return <ImListings matches={matches} filters={filters} columns={columns ?? 1} />;
}

function ResultsHeading({ filters }: { filters: SearchFilters }) {
  return (
    <p className="im-caption">
      {filters.totalResults !== undefined
        ? `${count(filters.totalResults)} results for “${filters.query}”`
        : `Results for “${filters.query}”`}
    </p>
  );
}

function OptionChip({
  group,
  label,
  countLabel,
  selected,
  onToggle,
  className = "im-s-chip",
}: {
  group: FilterGroup;
  label: string;
  countLabel?: number | undefined;
  selected: FilterSelection;
  onToggle: (key: string) => void;
  className?: string;
}) {
  const key = selectionKey(group, label);
  const active = selected.has(key);
  return (
    <button
      type="button"
      className={`${className}${active ? " im-s-chip-active" : ""}`}
      aria-pressed={active}
      onClick={() => onToggle(key)}
    >
      {label}
      {countLabel !== undefined && <span className="im-s-count"> ({count(countLabel)})</span>}
    </button>
  );
}

function CheckRow({
  group,
  label,
  countLabel,
  selected,
  onToggle,
}: {
  group: FilterGroup;
  label: string;
  countLabel?: number | undefined;
  selected: FilterSelection;
  onToggle: (key: string) => void;
}) {
  const key = selectionKey(group, label);
  return (
    <label className="im-s-check">
      <input type="checkbox" checked={selected.has(key)} onChange={() => onToggle(key)} />
      <span>{label}</span>
      {countLabel !== undefined && <span className="im-s-count">{count(countLabel)}</span>}
    </label>
  );
}

/** A group's options as checkboxes, or the suggested note when it has none. */
function GroupOptions({
  group,
  selected,
  onToggle,
  limit,
}: {
  group: FilterGroup;
  selected: FilterSelection;
  onToggle: (key: string) => void;
  limit?: number;
}) {
  if (group.kind === "suggested") return <SuggestedNote group={group} />;
  const shown = limit ? group.options.slice(0, limit) : group.options;
  return (
    <>
      {shown.map((o) => (
        <CheckRow
          key={o.label}
          group={group}
          label={o.label}
          countLabel={o.count}
          selected={selected}
          onToggle={onToggle}
        />
      ))}
      {limit && group.options.length > limit && (
        <span className="im-s-link">+{group.options.length - limit} more</span>
      )}
    </>
  );
}

function GroupTitle({ group, extra }: { group: FilterGroup; extra?: ReactNode }) {
  return (
    <p className="im-s-section-title">
      {group.label} {group.kind === "suggested" && <SuggestedTag />}
      {extra}
    </p>
  );
}

function ToggleChip({
  toggle,
  selected,
  onToggle,
}: {
  toggle: FilterToggle;
  selected: FilterSelection;
  onToggle: (key: string) => void;
}) {
  const key = toggleKey(toggle);
  const on = selected.has(key);
  return (
    <button
      type="button"
      className={`im-s-chip${on ? " im-s-chip-active" : ""}`}
      aria-pressed={on}
      onClick={() => onToggle(key)}
    >
      {on ? "✓ " : ""}
      {toggle.label}
      {toggle.group.kind === "suggested" && <SuggestedTag />}
    </button>
  );
}

function SwitchRow({
  toggle,
  selected,
  onToggle,
}: {
  toggle: FilterToggle;
  selected: FilterSelection;
  onToggle: (key: string) => void;
}) {
  const key = toggleKey(toggle);
  const on = selected.has(key);
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      className="im-s-switch-row"
      onClick={() => onToggle(key)}
    >
      <span>
        {toggle.label}
        {toggle.group.kind === "suggested" && <SuggestedTag />}
      </span>
      <span className={`im-s-switch${on ? " im-s-switch-on" : ""}`} />
    </button>
  );
}

/** Selected options as removable pills. */
function AppliedPills({
  concept,
  selected,
  onToggle,
}: Pick<PreviewProps, "concept" | "selected" | "onToggle">) {
  const applied = concept.groups.flatMap((g) =>
    [{ label: "" }, ...g.options]
      .filter((o) => selected.has(selectionKey(g, o.label)))
      .map((o) => ({ g, label: o.label || g.label })),
  );
  if (applied.length === 0) return null;
  return (
    <div className="im-s-pills">
      {applied.map(({ g, label }) => (
        <button
          key={`${g.id}|${label}`}
          type="button"
          className="im-s-chip im-s-chip-active"
          onClick={() => onToggle(selectionKey(g, g.kind === "suggested" ? "" : label))}
        >
          {label} ✕
        </button>
      ))}
    </div>
  );
}

function PriceRange({ filters }: { filters: SearchFilters }) {
  const h = filters.priceHistograms[0];
  const price = filters.groups.find((g) => g.kind === "price");
  if (!h && !price) return null;
  return (
    <div className="im-s-range" aria-label="Price range">
      <p className="im-s-section-title">Price{h ? ` per ${h.unit}` : ""}</p>
      {h ? (
        <>
          <div className="im-s-range-inputs">
            <span className="im-s-input">Min {rupees(h.min)}</span>
            <span className="im-s-dash">–</span>
            <span className="im-s-input">Max {rupees(h.max)}</span>
          </div>
          <div className="im-s-track" aria-hidden>
            <span />
            <span />
          </div>
        </>
      ) : (
        <p className="im-small">IndiaMART returned price ranges only (no min/max).</p>
      )}
    </div>
  );
}

/** IndiaMART's mobile header (m.indiamart.com); the same in the baseline and every design. */
function MobileTop({ filters }: { filters: SearchFilters }) {
  return (
    <div className="im-cur-header">
      <span className="im-cur-menu">☰</span>
      <span className="im-cur-logo">M</span>
      <div className="im-cur-search">
        <span className="im-cur-search-icon">⌕</span>
        <span className="im-cur-query">{filters.query}</span>
      </div>
      <span className="im-cur-user">◯</span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Mobile: results view — drawn from the competitor UI (placement + components)
// ---------------------------------------------------------------------------

const has = (concept: FilterConcept, c: UiComponent) => concept.components.includes(c);

/** The results page of a design, as the buyer first sees it. */
export function MobileResults(props: PreviewProps) {
  const { concept, filters, matches, selected, onToggle, onMeasure } = props;
  const listingsRef = useListingTop(onMeasure);
  const total = selected.size;
  const chipGroups = concept.groups.filter((g) => g !== concept.lead && g.kind !== "category");
  const filterLabel = `☰ Filter${has(concept, "filter-count-badge") || total > 0 ? (total > 0 ? ` (${total})` : "") : ""}`;

  // Row under the search bar, as the competitor places its filters.
  let bar: ReactNode = null;
  if (concept.placement === "sort-filter-bar") {
    bar = (
      <div className="im-s-sortbar">
        <span className="im-s-sortbtn">⇅ Sort</span>
        <span className="im-s-sortbtn im-s-sortbtn-primary">{filterLabel}</span>
      </div>
    );
  } else if (
    concept.placement === "chip-row" ||
    concept.placement === "filter-button" ||
    concept.placement === "left-sidebar" ||
    concept.placement === "top-filter-bar"
  ) {
    bar = (
      <div className="im-s-chiprow" aria-label="Filter chips">
        <span className={`im-s-chip im-s-chip-filter${total > 0 ? " im-s-chip-active" : ""}`}>
          {filterLabel}
        </span>
        {has(concept, "sort-control") && <span className="im-s-chip">⇅ Sort</span>}
        {concept.placement === "chip-row" &&
          (has(concept, "quick-chips") && !has(concept, "dropdown-chips")
            ? chipGroups
                .filter((g) => g.kind !== "suggested")
                .slice(0, 2)
                .flatMap((g) =>
                  g.options
                    .slice(0, 3)
                    .map((o) => (
                      <OptionChip
                        key={`${g.id}|${o.label}`}
                        group={g}
                        label={o.label}
                        selected={selected}
                        onToggle={onToggle}
                      />
                    )),
                )
            : chipGroups.slice(0, 4).map((g) => (
                <span
                  key={g.id}
                  className={`im-s-chip${inGroup(selected, g) > 0 ? " im-s-chip-active" : ""}`}
                >
                  {shortLabel(g)} {g.kind === "suggested" ? <SuggestedTag /> : "▾"}
                </span>
              )))}
      </div>
    );
  }

  // Controls the competitor shows on the results page itself.
  const panel: ReactNode[] = [];
  if (concept.placement === "inline-panel") {
    panel.push(
      <div key="inline" className="im-s-chiprow im-s-chiprow-flush">
        {chipGroups.slice(0, 4).map((g) => (
          <span key={g.id} className="im-s-chip">
            {shortLabel(g)} {g.kind === "suggested" ? <SuggestedTag /> : "▾"}
          </span>
        ))}
      </div>,
    );
  }
  if (has(concept, "location-selector")) {
    const city = concept.groups.find((g) => g.kind === "city");
    const chosen = city?.options.find((o) => selected.has(selectionKey(city, o.label)));
    panel.push(
      <div key="loc" className="im-s-select">
        <span>📍 {chosen ? chosen.label : "All India"}</span>
        <span>▾</span>
      </div>,
    );
  }
  if (concept.lead) {
    const lead = concept.lead;
    panel.push(
      <div key="tiles">
        <p className="im-s-section-title">{lead.label}</p>
        <div className="im-s-tiles" aria-label={`${lead.label} tiles`}>
          {lead.options.map((o) => (
            <OptionChip
              key={o.label}
              group={lead}
              label={o.label}
              selected={selected}
              onToggle={onToggle}
              className="im-s-tile"
            />
          ))}
        </div>
      </div>,
    );
  }
  if (concept.second) {
    const second = concept.second;
    panel.push(
      <div key="seg">
        <p className="im-s-section-title">{second.label}</p>
        <div className="im-s-segmented">
          {second.options.slice(0, 4).map((o) => (
            <OptionChip
              key={o.label}
              group={second}
              label={o.label}
              selected={selected}
              onToggle={onToggle}
              className="im-s-seg"
            />
          ))}
        </div>
      </div>,
    );
  }
  if (has(concept, "price-slider") || has(concept, "price-inputs")) {
    panel.push(<PriceRange key="price" filters={filters} />);
  }
  if (concept.toggles.length > 0) {
    panel.push(
      <div key="toggles" aria-label="Toggles">
        {concept.toggles.map((t) => (
          <SwitchRow key={toggleKey(t)} toggle={t} selected={selected} onToggle={onToggle} />
        ))}
      </div>,
    );
  }

  return (
    <div className="im-pdp im-s-page">
      <MobileTop filters={filters} />
      {bar}
      {panel.length > 0 && <div className="im-s-panel">{panel}</div>}
      {has(concept, "applied-pills") || total > 0 ? (
        <AppliedPills concept={concept} selected={selected} onToggle={onToggle} />
      ) : null}
      {has(concept, "result-count") && (
        <div className="im-s-count-row">
          <ResultsHeading filters={filters} />
        </div>
      )}
      <div ref={listingsRef} className="im-l-wrap">
        <Listings matches={matches} filters={filters} />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Mobile: open view (as seen on the competitor, or assumed when not visible)
// ---------------------------------------------------------------------------

const SHEET_SHOWN = 8;

function SheetFooter() {
  return (
    <div className="im-s-sheet-foot">
      <span className="im-btn im-btn-outline">Clear all</span>
      <span className="im-btn im-btn-primary">Show results</span>
    </div>
  );
}

/** What opens when the buyer taps Filter. */
export function MobileOpen({ concept, selected, onToggle }: PreviewProps) {
  const [activeId, setActiveId] = useState(concept.groups[0]?.id ?? "");
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(
    () => new Set(concept.groups.slice(0, 2).map((g) => g.id)),
  );
  const active = concept.groups.find((g) => g.id === activeId) ?? concept.groups[0];
  const label = `${concept.name} filters open`;
  const searchable = has(concept, "search-in-filter");

  if (concept.openView === "full-screen-split") {
    return (
      <div className="im-pdp im-s-fullpage" role="dialog" aria-label={label}>
        <div className="im-s-sheet-head">
          <span className="im-s-sheet-title">Filters</span>
          <span className="im-s-link">✕</span>
        </div>
        <div className="im-s-split">
          <div className="im-s-rail">
            {concept.groups.map((g) => {
              const n = inGroup(selected, g);
              return (
                <button
                  key={g.id}
                  type="button"
                  className={`im-s-rail-item${g.id === active?.id ? " im-s-rail-active" : ""}`}
                  onClick={() => setActiveId(g.id)}
                >
                  {shortLabel(g).replace(/\//g, "/​")}
                  {n > 0 ? ` (${n})` : ""}
                  {g.kind === "suggested" && <SuggestedTag />}
                </button>
              );
            })}
          </div>
          <div className="im-s-split-options">
            {searchable && active && active.options.length > SHEET_SHOWN && (
              <span className="im-s-input im-s-input-wide">
                ⌕ Search {shortLabel(active).toLowerCase()}
              </span>
            )}
            {active && <GroupOptions group={active} selected={selected} onToggle={onToggle} />}
          </div>
        </div>
        <SheetFooter />
      </div>
    );
  }

  if (concept.openView === "full-screen-accordion") {
    return (
      <div className="im-pdp im-s-fullpage" role="dialog" aria-label={label}>
        <div className="im-s-sheet-head">
          <span className="im-s-sheet-title">Filters</span>
          <span className="im-s-link">✕</span>
        </div>
        <div className="im-s-sheet-body">
          {concept.groups.map((g) => {
            const open = expanded.has(g.id);
            const n = inGroup(selected, g);
            return (
              <section key={g.id} className="im-s-section">
                <button
                  type="button"
                  className="im-s-accordion"
                  aria-expanded={open}
                  onClick={() =>
                    setExpanded((prev) => {
                      const next = new Set(prev);
                      if (next.has(g.id)) next.delete(g.id);
                      else next.add(g.id);
                      return next;
                    })
                  }
                >
                  <span>
                    {g.label}
                    {n > 0 ? ` (${n})` : ""} {g.kind === "suggested" && <SuggestedTag />}
                  </span>
                  <span>{open ? "−" : "+"}</span>
                </button>
                {open && (
                  <div className="im-s-accordion-body">
                    {searchable && g.options.length > SHEET_SHOWN && (
                      <span className="im-s-input im-s-input-wide">
                        ⌕ Search {shortLabel(g).toLowerCase()}
                      </span>
                    )}
                    <GroupOptions
                      group={g}
                      selected={selected}
                      onToggle={onToggle}
                      limit={SHEET_SHOWN}
                    />
                  </div>
                )}
              </section>
            );
          })}
        </div>
        <SheetFooter />
      </div>
    );
  }

  // Bottom sheet; a "dropdown" shows the first chip's list as a short sheet.
  const groups = concept.openView === "dropdown" ? concept.groups.slice(0, 1) : concept.groups;
  return (
    <div className="im-pdp im-s-sheet-layer">
      <div className="im-s-backdrop" />
      <div
        className={`im-s-sheet${concept.openView === "dropdown" ? " im-s-sheet-short" : ""}`}
        role="dialog"
        aria-label={label}
      >
        <div className="im-s-sheet-head">
          <span className="im-s-sheet-title">
            {concept.openView === "dropdown" && groups[0] ? shortLabel(groups[0]) : "Filters"}
          </span>
          <span className="im-s-link">Clear all</span>
        </div>
        <div className="im-s-sheet-body">
          {groups.map((g) => (
            <section key={g.id} className="im-s-section">
              <GroupTitle group={g} />
              {g.kind === "suggested" ? (
                <SuggestedNote group={g} />
              ) : (
                <div className="im-s-wrap">
                  {g.options.slice(0, SHEET_SHOWN).map((o) => (
                    <OptionChip
                      key={o.label}
                      group={g}
                      label={o.label}
                      countLabel={o.count}
                      selected={selected}
                      onToggle={onToggle}
                    />
                  ))}
                  {g.options.length > SHEET_SHOWN && (
                    <span className="im-s-link">+{g.options.length - SHEET_SHOWN} more</span>
                  )}
                </div>
              )}
            </section>
          ))}
        </div>
        <SheetFooter />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Desktop — adapted from the competitor's mobile UI
// ---------------------------------------------------------------------------

const SIDEBAR_SHOWN = 6;
const TOP_BAR_SHOWN = 6;

function Sidebar({
  groups,
  selected,
  onToggle,
  searchable,
  before,
}: {
  groups: FilterGroup[];
  selected: FilterSelection;
  onToggle: (key: string) => void;
  searchable?: boolean;
  before?: ReactNode;
}) {
  return (
    <aside className="im-s-sidebar" aria-label="Filters">
      {before}
      {groups.map((g) => (
        <section key={g.id} className="im-s-section">
          <GroupTitle group={g} />
          {searchable && g.options.length > SIDEBAR_SHOWN && (
            <span className="im-s-input im-s-input-wide">
              ⌕ Search {shortLabel(g).toLowerCase()}
            </span>
          )}
          <GroupOptions group={g} selected={selected} onToggle={onToggle} limit={SIDEBAR_SHOWN} />
        </section>
      ))}
    </aside>
  );
}

/**
 * Desktop design: IndiaMART's desktop header and listing grid, with the competitor's
 * desktop filter UI in between — a top bar of dropdowns, or a left sidebar.
 */
export function DesktopResults({
  concept,
  filters,
  matches,
  selected,
  onToggle,
  onMeasure,
}: PreviewProps) {
  const [openId, setOpenId] = useState("");
  const open = concept.groups.find((g) => g.id === openId);
  const topBar =
    concept.placement === "top-filter-bar" ||
    concept.placement === "chip-row" ||
    concept.placement === "inline-panel";
  const priceShown = has(concept, "price-slider") || has(concept, "price-inputs");
  const controls = (
    <>
      {(has(concept, "result-count") ||
        has(concept, "sort-control") ||
        concept.placement === "sort-filter-bar") && (
        <div className="im-s-main-head">
          {has(concept, "result-count") ? <ResultsHeading filters={filters} /> : <span />}
          {has(concept, "sort-control") || concept.placement === "sort-filter-bar" ? (
            <span className="im-s-chip">Sort by ▾</span>
          ) : null}
        </div>
      )}
      {concept.lead && (
        <div className="im-s-tiles im-s-tiles-desktop" aria-label={`${concept.lead.label} tiles`}>
          {concept.lead.options.map((o) => (
            <OptionChip
              key={o.label}
              group={concept.lead!}
              label={o.label}
              selected={selected}
              onToggle={onToggle}
              className="im-s-tile"
            />
          ))}
        </div>
      )}
      <AppliedPills concept={concept} selected={selected} onToggle={onToggle} />
    </>
  );
  const extras =
    concept.toggles.length > 0 || priceShown ? (
      <div className="im-s-desk-extras">
        {priceShown && <PriceRange filters={filters} />}
        {concept.toggles.map((t) => (
          <SwitchRow key={toggleKey(t)} toggle={t} selected={selected} onToggle={onToggle} />
        ))}
      </div>
    ) : null;

  if (topBar) {
    return (
      <ImDesktopPage filters={filters} matches={matches} onMeasure={onMeasure}>
        <div className="im-s-topbar">
          {concept.groups
            .filter((g) => g !== concept.lead)
            .slice(0, TOP_BAR_SHOWN)
            .map((g) => (
              <button
                key={g.id}
                type="button"
                className={`im-s-chip${g.id === openId ? " im-s-chip-active" : ""}`}
                onClick={() => setOpenId(g.id === openId ? "" : g.id)}
              >
                {shortLabel(g)} {g.kind === "suggested" ? <SuggestedTag /> : "▾"}
              </button>
            ))}
          <span className="im-s-chip im-s-chip-filter">☰ More filters</span>
          {open && (
            <div className="im-s-dropdown">
              <GroupOptions group={open} selected={selected} onToggle={onToggle} />
            </div>
          )}
        </div>
        {extras}
        {controls}
      </ImDesktopPage>
    );
  }
  return (
    <ImDesktopPage
      filters={filters}
      matches={matches}
      onMeasure={onMeasure}
      aside={
        <Sidebar
          groups={concept.groups}
          selected={selected}
          onToggle={onToggle}
          searchable={has(concept, "search-in-filter")}
          before={extras}
        />
      }
    >
      {controls}
    </ImDesktopPage>
  );
}

// ---------------------------------------------------------------------------
// Current IndiaMART (baseline)
// ---------------------------------------------------------------------------

/** Crosshair icon of the Near Me chip (im-lite CityTray). */
const NearMeIcon = () => (
  <svg width="14" height="16" viewBox="0 0 24 24" fill="none" stroke="#6e7279" strokeWidth="2">
    <circle cx="12" cy="12" r="6" />
    <circle cx="12" cy="12" r="2" fill="#6e7279" />
    <path d="M12 2v4M12 18v4M2 12h4M18 12h4" />
  </svg>
);

/** Sliders icon that opens the full filter sheet (im-lite mi_filter.svg). */
const FilterIcon = () => (
  <svg width="20" height="24" viewBox="0 0 24 24" fill="none" stroke="#1d8480" strokeWidth="2">
    <path d="M4 6h16M4 12h16M4 18h16" />
    <circle cx="9" cy="6" r="2" fill="#fff" />
    <circle cx="15" cy="12" r="2" fill="#fff" />
    <circle cx="8" cy="18" r="2" fill="#fff" />
  </svg>
);

/**
 * Today's m.indiamart.com mobile search filter area, rebuilt with the rules and styles
 * of im-lite's SearchList1 / UnifiedFilter (Nov 2026) and this search's data:
 * cities (Near Me, All India selected), related categories (first selected), then
 * inline ISQ dropdown chips, the inline price graph, or nothing — and the
 * "Showing results for" strip when IndiaMART rewrote the query.
 */
export function CurrentIndiaMartMobile({
  filters,
  matches,
  onMeasure,
}: Omit<PreviewProps, "concept" | "selected" | "onToggle">) {
  const listingsRef = useListingTop(onMeasure);
  const [unitIndex, setUnitIndex] = useState(0);
  const area = filters.current;
  const histogram = filters.priceHistograms[unitIndex] ?? filters.priceHistograms[0];
  const peak = histogram ? Math.max(1, ...histogram.buckets) : 1;
  return (
    <div className="im-pdp im-s-page im-cur">
      <MobileTop filters={filters} />
      <div className="im-cur-filters">
        <div className="im-cur-row">
          <span className="im-cur-chip">
            <NearMeIcon /> Near Me
          </span>
          <span className="im-cur-chip im-cur-chip-on">All India ⓧ</span>
          {area.cities.map((c) => (
            <span key={c} className="im-cur-chip">
              {c}
            </span>
          ))}
        </div>
        {area.showCategoryRow && (
          <div className="im-cur-row">
            {area.categories.map((c, i) => (
              <span key={c} className={`im-cur-chip${i === 0 ? " im-cur-chip-on" : ""}`}>
                {c}
              </span>
            ))}
          </div>
        )}
        {area.inlineIsqs.length > 0 && (
          <div className="im-cur-isqs" aria-label="ISQ filters">
            <FilterIcon />
            {area.priceChip && <span className="im-cur-isq">Price</span>}
            {area.inlineIsqs.map((isq) => (
              <span key={isq.name} className="im-cur-isq" title={isq.options.join(", ")}>
                {isq.name}
              </span>
            ))}
          </div>
        )}
      </div>
      {area.priceInline && histogram && (
        <div className="im-cur-price" aria-label="Price filter">
          <div className="im-cur-price-head">
            <span className="im-cur-price-title">Filter Price</span>
            {filters.priceHistograms.map((h, i) => (
              <button
                key={h.unit}
                type="button"
                className={`im-cur-chip im-cur-unit${h === histogram ? " im-cur-chip-on" : ""}`}
                onClick={() => setUnitIndex(i)}
              >
                {h.unit.replace(/\b\w/g, (ch) => ch.toUpperCase())}
              </button>
            ))}
            <span className="im-cur-apply">Apply</span>
          </div>
          <div className="im-cur-histogram" aria-hidden>
            {histogram.buckets.map((c, i) => (
              <span key={i} style={{ height: `${c > 0 ? Math.max(4, (c / peak) * 100) : 0}%` }} />
            ))}
          </div>
          <div className="im-cur-slider" aria-hidden>
            <span />
            <span />
          </div>
          <div className="im-cur-range">
            <span>₹{Math.round(histogram.min)}</span>
            <span>₹{Math.round(histogram.max)}</span>
          </div>
        </div>
      )}
      {area.heroQuery && (
        <div className="im-cur-context">
          <span className="im-cur-context-label">Showing results for</span>
          <div className="im-cur-row im-cur-row-flush">
            <span className="im-cur-hero">{area.heroQuery.hero} ✎</span>
            {area.heroQuery.others.map((o) => (
              <span key={o} className="im-cur-chip">
                {o} ✕
              </span>
            ))}
          </div>
        </div>
      )}
      <div ref={listingsRef} className="im-l-wrap">
        <Listings matches={matches} filters={filters} />
      </div>
    </div>
  );
}
