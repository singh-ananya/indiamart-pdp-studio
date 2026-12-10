import {
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ChevronDown,
  ChevronRight,
  FileText,
  IndianRupee,
  LayoutGrid,
  MapPin,
  Palette,
  SlidersHorizontal,
} from "lucide-react";
import type { FilterGroup, SearchFilters } from "@/lib/indiamart/search-filters";
import type { SearchMatch } from "@/lib/indiamart/product";
import { ImListings } from "@/components/search/im-listing";
import { ImDesktopPage } from "@/components/search/im-desktop";
import {
  openRowGroups,
  selectionKey,
  type FilterConcept,
  type FilterSelection,
} from "@/lib/search/filter-concepts";
import type { UiComponent } from "@/lib/search/ui-vocabulary";

/**
 * Previews of the six filter UIs (and today's IndiaMART page), each drawn from a real
 * competitor screenshot (`competitor-layouts.ts`) in IndiaMART's colours. Each design has a
 * results view, an "open" view (sheet or full-screen page) and a desktop view. Only
 * the filters today's IndiaMART page shows (City, ISQ, Price, Related) are used, with
 * IndiaMART's own options. There is no Sort control.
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

/**
 * Swatch colours for common colour option names. Only the option's own product colour
 * is drawn; the UI itself keeps IndiaMART's colours. Unknown names get no swatch.
 */
const SWATCHES: Record<string, string> = {
  black: "#111111",
  white: "#ffffff",
  grey: "#8c8f94",
  gray: "#8c8f94",
  silver: "#c0c0c0",
  blue: "#1f5fbf",
  navy: "#1b2a5c",
  "navy blue": "#1b2a5c",
  "sky blue": "#7cc3ec",
  red: "#d32f2f",
  maroon: "#7b1c1c",
  pink: "#ec6fa4",
  orange: "#f08a24",
  yellow: "#f5cf2a",
  golden: "#c9a227",
  gold: "#c9a227",
  green: "#2e8b57",
  brown: "#7a4a24",
  beige: "#e6d5b0",
  cream: "#f3ead2",
  purple: "#7b3fa0",
  violet: "#7b3fa0",
};
const MULTI = "conic-gradient(#d32f2f, #f5cf2a, #2e8b57, #1f5fbf, #7b3fa0, #d32f2f)";

const isColourGroup = (g: FilterGroup) => /\bcolou?r\b/i.test(g.label);
function swatchFor(label: string): string | null {
  const key = label.trim().toLowerCase();
  if (/multi/.test(key)) return MULTI;
  return SWATCHES[key] ?? null;
}

/** Whether the design draws colour swatches (set per preview root). */
const SwatchContext = createContext(false);

function Swatch({ group, label }: { group: FilterGroup; label: string }) {
  const on = useContext(SwatchContext);
  const colour = on && isColourGroup(group) ? swatchFor(label) : null;
  if (!colour) return null;
  return <span className="im-s-swatch" style={{ background: colour }} aria-hidden />;
}

const count = (n: number) => n.toLocaleString("en-IN");
const shortLabel = (g: FilterGroup) => g.label.replace(/ \(per .*\)$/, "");
const inGroup = (selected: FilterSelection, group: FilterGroup) =>
  group.options.filter((o) => selected.has(selectionKey(group, o.label))).length;
const rupees = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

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
      <Swatch group={group} label={label} />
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
      <Swatch group={group} label={label} />
      <span>{label}</span>
      {countLabel !== undefined && <span className="im-s-count">{count(countLabel)}</span>}
    </label>
  );
}

/** A group's options as checkboxes. */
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
      {group.label}
      {extra}
    </p>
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
          onClick={() => onToggle(selectionKey(g, label))}
        >
          {label} ✕
        </button>
      ))}
    </div>
  );
}

/** Options shown in a desktop open row before "+N more". */
const OPEN_ROW_DESKTOP = 10;
/** Cities shown in the mobile card's city row before "+ More Cities". */
const OPEN_ROW_CITIES = 4;

/** In the card design a row's chips sit in their own box, so wrapped lines stay aligned. */
function OptionsBox({ card, children }: { card: boolean; children: ReactNode }) {
  return card ? <span className="im-s-openrow-opts">{children}</span> : <>{children}</>;
}

/** The icon in front of a filter's name in the card design. */
function GroupIcon({ group }: { group: FilterGroup }) {
  const Icon =
    group.kind === "city"
      ? MapPin
      : group.kind === "price"
        ? IndianRupee
        : group.kind === "spec" && isColourGroup(group)
          ? Palette
          : group.kind === "spec"
            ? FileText
            : LayoutGrid;
  return <Icon className="im-s-card-icon" aria-hidden="true" />;
}

/**
 * Open filter rows: the most important filters, each as ONE compact line (label, then
 * its options) — no tap needed to see an option. Mobile rows scroll sideways like
 * IndiaMART's city and category rows; desktop rows show the first options and "+N".
 * The other filters sit behind a "More filters" chip, so the area stays small.
 */
function OpenRows({
  concept,
  selected,
  onToggle,
  wrap = false,
  card = false,
}: Pick<PreviewProps, "concept" | "selected" | "onToggle"> & { wrap?: boolean; card?: boolean }) {
  const { open, more } = openRowGroups(concept.groups);
  const nearMe = has(concept, "near-me");
  return (
    <div className="im-s-openrows" aria-label="Filters open">
      {open.map((g) => {
        // Every card row is ONE scrolling line (user: the card was too tall); the city row
        // ends with "+ N more cities".
        const cityCard = card && g.kind === "city";
        const shown = wrap
          ? g.options.slice(0, OPEN_ROW_DESKTOP)
          : cityCard
            ? g.options.slice(0, OPEN_ROW_CITIES)
            : g.options;
        return (
          <div
            key={g.id}
            className={`im-s-openrow${wrap ? " im-s-openrow-wrap" : ""}`}
            aria-label={`${shortLabel(g)} options`}
          >
            <span className="im-s-openrow-label">
              {card && <GroupIcon group={g} />}
              {shortLabel(g)}
            </span>
            <OptionsBox card={card}>
              {nearMe && g.kind === "city" && (
                <>
                  <span className="im-s-chip im-s-chip-sm">
                    <NearMeIcon /> Near Me
                  </span>
                  <span
                    className={`im-s-chip im-s-chip-sm${inGroup(selected, g) === 0 ? " im-s-chip-active" : ""}`}
                  >
                    All India
                  </span>
                </>
              )}
              {shown.map((o) => (
                <OptionChip
                  key={o.label}
                  group={g}
                  label={o.label}
                  countLabel={o.count}
                  selected={selected}
                  onToggle={onToggle}
                  className="im-s-chip im-s-chip-sm"
                />
              ))}
              {g.options.length > shown.length &&
                (cityCard ? (
                  <span className="im-s-chip im-s-chip-sm im-s-chip-more">
                    + {g.options.length - shown.length} more cities{" "}
                    <ChevronDown aria-hidden="true" />
                  </span>
                ) : (
                  <span className="im-s-link">+{g.options.length - shown.length}</span>
                ))}
            </OptionsBox>
          </div>
        );
      })}
      {more.length > 0 &&
        (card ? (
          <div className="im-s-morepill">
            <SlidersHorizontal aria-hidden="true" />
            <span className="im-s-morepill-text">
              <b>More filters ({more.length}):</b> {more.map(shortLabel).slice(0, 3).join(", ")}
              {more.length > 3 ? "…" : ""}
            </span>
            <ChevronRight aria-hidden="true" />
          </div>
        ) : (
          <div className="im-s-openrow">
            <span className="im-s-chip im-s-chip-sm im-s-chip-filter">
              ☰ More filters ({more.length}): {more.map(shortLabel).slice(0, 3).join(", ")}
              {more.length > 3 ? "…" : ""}
            </span>
          </div>
        ))}
    </div>
  );
}

/** Min–max price, only when today's IndiaMART page has a price filter for this keyword. */
function PriceRange({ filters, concept }: { filters: SearchFilters; concept: FilterConcept }) {
  const h = filters.priceHistograms[0];
  const price = concept.groups.find((g) => g.kind === "price");
  if (!price) return null;
  return (
    <div className="im-s-range" aria-label="Price range">
      <p className="im-s-section-title">Price{h ? ` per ${h.unit}` : ""}</p>
      {h ? (
        <>
          {has(concept, "price-histogram") && h.buckets.length > 0 && (
            <div className="im-s-histogram" aria-label="IndiaMART price distribution">
              {h.buckets.map((c, i) => (
                <span
                  key={i}
                  style={{
                    height: `${Math.max(6, Math.round((c / Math.max(...h.buckets)) * 100))}%`,
                  }}
                />
              ))}
            </div>
          )}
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

/** Related categories as picture tiles, with IndiaMART's own category pictures. */
function PictureTiles({
  group,
  selected,
  onToggle,
  wrap = false,
}: {
  group: FilterGroup;
  selected: FilterSelection;
  onToggle: (key: string) => void;
  wrap?: boolean;
}) {
  return (
    <div
      className={`im-s-pictiles${wrap ? " im-s-pictiles-wrap" : ""}`}
      aria-label={`${shortLabel(group)} pictures`}
    >
      {group.options.map((o) => {
        const key = selectionKey(group, o.label);
        const active = selected.has(key);
        return (
          <button
            key={o.label}
            type="button"
            aria-pressed={active}
            className={`im-s-pictile${active ? " im-s-pictile-active" : ""}`}
            onClick={() => onToggle(key)}
          >
            {o.image ? (
              <img src={o.image} alt="" loading="lazy" />
            ) : (
              <span className="im-s-pictile-empty" aria-hidden />
            )}
            <span>{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Related categories as round pictures (IndiaMART's category pictures), like Myntra's. */
function PictureCircles({
  group,
  selected,
  onToggle,
}: {
  group: FilterGroup;
  selected: FilterSelection;
  onToggle: (key: string) => void;
}) {
  return (
    <div className="im-s-circles" aria-label={`${shortLabel(group)} circles`}>
      {group.options.map((o) => {
        const key = selectionKey(group, o.label);
        const active = selected.has(key);
        return (
          <button
            key={o.label}
            type="button"
            aria-pressed={active}
            className={`im-s-circle${active ? " im-s-circle-active" : ""}`}
            onClick={() => onToggle(key)}
          >
            {o.image ? (
              <img src={o.image} alt="" loading="lazy" />
            ) : (
              <span className="im-s-circle-empty" aria-hidden />
            )}
            <span>{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/** A group's options as plain text links (Amazon / Flipkart sidebars and drawer). */
function TextLinks({
  group,
  selected,
  onToggle,
  limit,
}: {
  group: FilterGroup;
  selected: FilterSelection;
  onToggle: (key: string) => void;
  limit: number;
}) {
  return (
    <div className="im-s-links" aria-label={`${shortLabel(group)} links`}>
      {group.options.slice(0, limit).map((o) => {
        const key = selectionKey(group, o.label);
        const active = selected.has(key);
        return (
          <button
            key={o.label}
            type="button"
            aria-pressed={active}
            className={`im-s-textlink${active ? " im-s-textlink-active" : ""}`}
            onClick={() => onToggle(key)}
          >
            {o.label}
          </button>
        );
      })}
      {group.options.length > limit && (
        <span className="im-s-link">+{group.options.length - limit} more</span>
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
  const related = concept.groups.find((g) => g.kind === "category");
  const filterChip = has(concept, "filter-icon") ? (
    <span
      className={`im-s-iconbtn${total > 0 ? " im-s-chip-active" : ""}`}
      aria-label={`All filters${total > 0 ? ` (${total})` : ""}`}
    >
      <FilterIcon />
      {total > 0 ? ` ${total}` : ""}
    </span>
  ) : (
    <span className={`im-s-chip im-s-chip-filter${total > 0 ? " im-s-chip-active" : ""}`}>
      {filterLabel}
    </span>
  );
  const dropdownChip = (g: FilterGroup) => (
    <span key={g.id} className={`im-s-chip${inGroup(selected, g) > 0 ? " im-s-chip-active" : ""}`}>
      {shortLabel(g)} ▾
    </span>
  );
  // Related-category pictures above the chip row (AJIO, ExportersIndia).
  const picsFirst = !!related && has(concept, "filter-icon") && has(concept, "picture-tiles");

  // Row under the search bar, as the competitor places its filters.
  let bar: ReactNode = null;
  if (concept.placement === "top-filter-bar") {
    // One full-width bar (Meesho, Flipkart): City ▾ | top ISQ ▾ | Filters.
    const inBar = [
      chipGroups.find((g) => g.kind === "city"),
      chipGroups.find((g) => g.kind === "spec"),
    ].filter((g): g is FilterGroup => !!g);
    bar = (
      <div className="im-s-mbar" aria-label="Filter bar">
        {inBar.map((g) => (
          <span
            key={g.id}
            className={`im-s-mbar-item${inGroup(selected, g) > 0 ? " im-s-mbar-on" : ""}`}
          >
            {shortLabel(g)} ▾
          </span>
        ))}
        <span className="im-s-mbar-item im-s-mbar-filters">
          ☰ Filters{total > 0 ? ` (${total})` : ""}
        </span>
      </div>
    );
  } else if (
    concept.placement === "chip-row" &&
    has(concept, "quick-chips") &&
    has(concept, "dropdown-chips")
  ) {
    // Two rows (Amazon): one-tap values for City and the top ISQ, then dropdowns.
    const quick = [
      chipGroups.find((g) => g.kind === "city"),
      chipGroups.find((g) => g.kind === "spec"),
    ].filter((g): g is FilterGroup => !!g);
    const rest = chipGroups.filter((g) => !quick.includes(g));
    bar = (
      <>
        <div className="im-s-chiprow im-s-chiprow-first" aria-label="Filter chips">
          {filterChip}
          {quick.flatMap((g) =>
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
          )}
        </div>
        {rest.length > 0 && (
          <div className="im-s-chiprow" aria-label="Filter dropdowns">
            {rest.slice(0, 4).map(dropdownChip)}
          </div>
        )}
      </>
    );
  } else if (
    concept.placement === "chip-row" ||
    concept.placement === "filter-button" ||
    concept.placement === "left-sidebar"
  ) {
    bar = (
      <div className="im-s-chiprow" aria-label="Filter chips">
        {filterChip}
        {concept.placement === "chip-row" &&
          (has(concept, "quick-chips") && !has(concept, "dropdown-chips")
            ? chipGroups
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
            : chipGroups.slice(0, 4).map(dropdownChip))}
      </div>
    );
  }

  // Controls the competitor shows on the results page itself.
  const panel: ReactNode[] = [];
  if (has(concept, "open-rows")) {
    panel.push(
      <OpenRows key="open" concept={concept} selected={selected} onToggle={onToggle} card />,
    );
  } else if (concept.placement === "inline-panel") {
    panel.push(
      <div key="inline" className="im-s-chiprow im-s-chiprow-flush">
        {chipGroups.slice(0, 4).map((g) => (
          <span key={g.id} className="im-s-chip">
            {shortLabel(g)} ▾
          </span>
        ))}
      </div>,
    );
  }
  // The open rows already show City and the ISQs: no location box, tiles or segmented
  // control repeating them (user request, Dec 2026).
  const openRows = has(concept, "open-rows");
  if (has(concept, "location-selector") && !openRows) {
    const city = concept.groups.find((g) => g.kind === "city");
    const chosen = city?.options.find((o) => selected.has(selectionKey(city, o.label)));
    panel.push(
      <div key="loc" className="im-s-select">
        <span className="im-s-select-value">
          <MapPin className="im-s-select-pin" aria-hidden="true" />
          {chosen ? chosen.label : "All India"}
        </span>
        <ChevronDown className="im-s-select-chev" aria-hidden="true" />
      </div>,
    );
  }
  if (concept.lead && !openRows) {
    const lead = concept.lead;
    panel.push(
      <div key="tiles">
        <p className="im-s-section-title">
          <GroupIcon group={lead} />
          {lead.label}
        </p>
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
  if (concept.second && !openRows) {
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
  if (
    !has(concept, "open-rows") &&
    (has(concept, "price-slider") ||
      has(concept, "price-inputs") ||
      has(concept, "price-histogram"))
  ) {
    panel.push(<PriceRange key="price" filters={filters} concept={concept} />);
  }
  if (related && has(concept, "picture-circles")) {
    panel.unshift(
      <PictureCircles key="circles" group={related} selected={selected} onToggle={onToggle} />,
    );
  }
  if (related && has(concept, "picture-tiles") && !has(concept, "open-rows") && !picsFirst) {
    panel.push(<PictureTiles key="pics" group={related} selected={selected} onToggle={onToggle} />);
  }
  // A bar fixed at the bottom of the screen (Myntra, AJIO, Nykaa); no Sort.
  const bottomBar =
    concept.placement === "bottom-bar" ? (
      <div className="im-s-bottombar" aria-label="Bottom filter bar">
        {related && !has(concept, "picture-circles") && (
          <span className="im-s-bottombar-item">▦ {shortLabel(related)}</span>
        )}
        <span className="im-s-bottombar-item im-s-bottombar-main">
          ☰ Filters{total > 0 ? ` (${total})` : ""}
        </span>
      </div>
    ) : null;

  return (
    <SwatchContext.Provider value={has(concept, "color-swatches")}>
      <div className="im-pdp im-s-page">
        <MobileTop filters={filters} />
        {picsFirst && related && (
          <div className="im-s-panel">
            <PictureTiles group={related} selected={selected} onToggle={onToggle} />
          </div>
        )}
        {bar}
        {panel.length > 0 && (
          <div className={`im-s-panel${has(concept, "open-rows") ? " im-s-card" : ""}`}>
            {panel}
          </div>
        )}
        {has(concept, "applied-pills") || total > 0 ? (
          <div className={has(concept, "open-rows") ? "im-s-card-pills" : undefined}>
            <AppliedPills concept={concept} selected={selected} onToggle={onToggle} />
          </div>
        ) : null}
        {has(concept, "result-count") && (
          <div className="im-s-count-row">
            <ResultsHeading filters={filters} />
          </div>
        )}
        <div ref={listingsRef} className="im-l-wrap">
          <Listings matches={matches} filters={filters} />
        </div>
        {bottomBar}
      </div>
    </SwatchContext.Provider>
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
export function MobileOpen(props: PreviewProps) {
  return (
    <SwatchContext.Provider value={has(props.concept, "color-swatches")}>
      <MobileOpenView {...props} />
    </SwatchContext.Provider>
  );
}

function MobileOpenView({ concept, filters, selected, onToggle }: PreviewProps) {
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

  if (concept.openView === "side-drawer") {
    // A drawer from the left with every section open in one scroll (Amazon).
    return (
      <div className="im-pdp im-s-sheet-layer">
        <div className="im-s-backdrop" />
        <div className="im-s-drawer" role="dialog" aria-label={label}>
          <div className="im-s-sheet-head">
            <span className="im-s-sheet-title">Filters</span>
            <span className="im-s-link">✕</span>
          </div>
          <div className="im-s-sheet-body">
            {concept.groups.map((g) => (
              <section key={g.id} className="im-s-section">
                {g.kind === "price" ? (
                  <>
                    <PriceRange filters={filters} concept={concept} />
                    <TextLinks
                      group={g}
                      selected={selected}
                      onToggle={onToggle}
                      limit={SHEET_SHOWN}
                    />
                  </>
                ) : (
                  <>
                    <GroupTitle group={g} />
                    {g.kind === "category" ? (
                      <TextLinks
                        group={g}
                        selected={selected}
                        onToggle={onToggle}
                        limit={SHEET_SHOWN}
                      />
                    ) : (
                      <GroupOptions group={g} selected={selected} onToggle={onToggle} limit={6} />
                    )}
                  </>
                )}
              </section>
            ))}
          </div>
        </div>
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
                    {n > 0 ? ` (${n})` : ""}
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
  price,
  links,
  fold,
}: {
  groups: FilterGroup[];
  selected: FilterSelection;
  onToggle: (key: string) => void;
  searchable?: boolean;
  /** The price slider, drawn in the price group's place. */
  price?: ReactNode;
  /** Shown first, as plain links (Amazon, Flipkart). */
  links?: FilterGroup | undefined;
  /** Folded sections: all (Nykaa) or all but the first two (AJIO). */
  fold?: "all" | "after-two" | undefined;
}) {
  const body = groups.filter((g) => g !== links);
  const [openIds, setOpenIds] = useState<ReadonlySet<string>>(
    () => new Set(fold === "after-two" ? body.slice(0, 2).map((g) => g.id) : []),
  );
  const content = (g: FilterGroup) =>
    g.kind === "price" && price ? (
      price
    ) : (
      <>
        {searchable && g.options.length > SIDEBAR_SHOWN && (
          <span className="im-s-input im-s-input-wide">⌕ Search {shortLabel(g).toLowerCase()}</span>
        )}
        <GroupOptions group={g} selected={selected} onToggle={onToggle} limit={SIDEBAR_SHOWN} />
      </>
    );
  return (
    <aside className="im-s-sidebar" aria-label="Filters">
      {links && (
        <section className="im-s-section">
          <GroupTitle group={links} />
          <TextLinks group={links} selected={selected} onToggle={onToggle} limit={SIDEBAR_SHOWN} />
        </section>
      )}
      {body.map((g) => {
        if (!fold) {
          return (
            <section key={g.id} className="im-s-section">
              {!(g.kind === "price" && price) && <GroupTitle group={g} />}
              {content(g)}
            </section>
          );
        }
        const isOpen = openIds.has(g.id);
        const n = inGroup(selected, g);
        return (
          <section key={g.id} className="im-s-section">
            <button
              type="button"
              className="im-s-accordion"
              aria-expanded={isOpen}
              onClick={() =>
                setOpenIds((prev) => {
                  const next = new Set(prev);
                  if (next.has(g.id)) next.delete(g.id);
                  else next.add(g.id);
                  return next;
                })
              }
            >
              <span>
                {shortLabel(g)}
                {n > 0 ? ` (${n})` : ""}
              </span>
              <span>{isOpen ? "−" : "+"}</span>
            </button>
            {isOpen && <div className="im-s-accordion-body">{content(g)}</div>}
          </section>
        );
      })}
    </aside>
  );
}

/**
 * Desktop design: IndiaMART's desktop header and listing grid, with the competitor's
 * desktop filter UI in between — a top bar of dropdowns, or a left sidebar.
 */
export function DesktopResults(props: PreviewProps) {
  return (
    <SwatchContext.Provider value={has(props.concept, "color-swatches")}>
      <DesktopResultsView {...props} />
    </SwatchContext.Provider>
  );
}

function DesktopResultsView({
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
  const priceShown =
    has(concept, "price-slider") || has(concept, "price-inputs") || has(concept, "price-histogram");
  const related = concept.groups.find((g) => g.kind === "category");
  const controls = (
    <>
      {has(concept, "result-count") && (
        <div className="im-s-main-head">
          <ResultsHeading filters={filters} />
        </div>
      )}
      {concept.lead && !has(concept, "open-rows") && (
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
      {related && has(concept, "picture-tiles") && !has(concept, "open-rows") && (
        <PictureTiles group={related} selected={selected} onToggle={onToggle} wrap />
      )}
      <AppliedPills concept={concept} selected={selected} onToggle={onToggle} />
    </>
  );
  const extras =
    priceShown && concept.groups.some((g) => g.kind === "price") ? (
      <div className="im-s-desk-extras">
        <PriceRange filters={filters} concept={concept} />
      </div>
    ) : null;

  if (has(concept, "open-rows")) {
    return (
      <ImDesktopPage filters={filters} matches={matches} onMeasure={onMeasure}>
        <OpenRows concept={concept} selected={selected} onToggle={onToggle} wrap />
        {controls}
      </ImDesktopPage>
    );
  }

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
                {shortLabel(g)} ▾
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
          price={extras}
          links={has(concept, "category-links") ? related : undefined}
          fold={
            has(concept, "folded-sections")
              ? "all"
              : has(concept, "first-two-open")
                ? "after-two"
                : undefined
          }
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
