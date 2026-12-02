import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { SearchMatch } from "@/lib/indiamart/product";
import type { SearchFilters } from "@/lib/indiamart/search-filters";

/**
 * IndiaMART's desktop search page (dir.indiamart.com/search.mp), rebuilt from
 * screenshots of the live page (Dec 2026): header, the filter area between the header
 * and the listings, and the listing grid. The filter area follows the same rules and
 * data as the mobile page (cities, related categories with pictures, ISQ dropdown
 * chips or the price graph), with the desktop extras seen on the live page: a title,
 * the search term as an editable chip, and the price graph in a card on the right.
 * Header and listings are the same in every design; only the filter area changes.
 */

const SearchIcon = () => (
  <svg
    width="20"
    height="20"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.4"
    aria-hidden
  >
    <circle cx="11" cy="11" r="7" />
    <path d="M20 20l-4-4" />
  </svg>
);

const PinIcon = ({ color = "#e11b22" }: { color?: string }) => (
  <svg width="12" height="16" viewBox="0 0 12 16" aria-hidden>
    <path d="M6 0a6 6 0 016 6c0 4.5-6 10-6 10S0 10.5 0 6a6 6 0 016-6z" fill={color} />
    <circle cx="6" cy="6" r="2.2" fill="#fff" />
  </svg>
);

/** IndiaMART's desktop header; the same in the baseline and every design. */
export function ImDesktopHeader({ query }: { query: string }) {
  return (
    <div className="im-d-header">
      <span className="im-d-logo">
        <span className="im-d-logo-m">M</span>indiamart
      </span>
      <div className="im-d-loc">
        <PinIcon />
        <span>All India</span>
        <span className="im-d-loc-btn">
          <SearchIcon />
        </span>
      </div>
      <div className="im-d-search">
        <span className="im-d-search-text">{query}</span>
        <span className="im-d-search-btn">
          <SearchIcon />
        </span>
      </div>
      <span className="im-d-best">Get Best Price</span>
      <div className="im-d-icons">
        {["Exporters", "Sell", "Help", "Messages", "Sign In"].map((l) => (
          <span key={l} className="im-d-icon">
            <span className="im-d-icon-dot" aria-hidden>
              ◯
            </span>
            {l}
          </span>
        ))}
      </div>
    </div>
  );
}

/** IndiaMART's desktop listing card (grid). The part below the price is not in the screenshots. */
function DesktopCard({ match }: { match: SearchMatch }) {
  const c = match.card;
  const src = c?.image || match.thumbnail;
  return (
    <li className="im-d-card" aria-label={match.title}>
      <div className="im-d-card-img">{src ? <img src={src} alt="" loading="lazy" /> : null}</div>
      <div className="im-d-card-body">
        <p className="im-d-card-title">{match.title}</p>
        {(c?.priceValue || match.price) && (
          <p className="im-d-card-price">
            <span className="im-d-card-price-value">{c?.priceValue || match.price}</span>
            {c?.priceUnit && <span className="im-d-card-price-unit">{c.priceUnit}</span>}
          </p>
        )}
        <p className="im-d-card-meta">{[match.company, match.city].filter(Boolean).join(" · ")}</p>
        <span className="im-d-card-btn">Contact Supplier</span>
      </div>
    </li>
  );
}

export function ImDesktopListings({ matches }: { matches: SearchMatch[] }) {
  if (matches.length === 0) {
    return <p className="im-l-empty">IndiaMART returned no listings for this search.</p>;
  }
  return (
    <ul className="im-d-grid">
      {matches.map((m) => (
        <DesktopCard key={m.displayId} match={m} />
      ))}
    </ul>
  );
}

/** Where the first listing starts (CSS px), for the fold comparison. */
function useListingTop(onMeasure?: (px: number) => void) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (ref.current && onMeasure) onMeasure(Math.round(ref.current.offsetTop));
  });
  return ref;
}

/** Header + filter area + listings: the frame every desktop design is drawn in. */
export function ImDesktopPage({
  filters,
  matches,
  children,
  aside,
  onMeasure,
}: {
  filters: SearchFilters;
  matches: SearchMatch[];
  /** The filter area between the header and the listings. */
  children: ReactNode;
  /** A left sidebar next to the listings, for designs that use one. */
  aside?: ReactNode;
  onMeasure?: ((px: number) => void) | undefined;
}) {
  const ref = useListingTop(onMeasure);
  return (
    <div className="im-pdp im-s-page im-d-page">
      <ImDesktopHeader query={filters.query} />
      <div className="im-d-filter-area">{children}</div>
      <div ref={ref} className={aside ? "im-d-columns" : undefined}>
        {aside}
        <ImDesktopListings matches={matches} />
      </div>
    </div>
  );
}

const titleCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Today's dir.indiamart.com filter area for this search. */
export function CurrentIndiaMartDesktop({
  filters,
  matches,
  onMeasure,
}: {
  filters: SearchFilters;
  matches: SearchMatch[];
  onMeasure?: ((px: number) => void) | undefined;
}) {
  const area = filters.current;
  const [unitIndex, setUnitIndex] = useState(0);
  const histogram = filters.priceHistograms[unitIndex] ?? filters.priceHistograms[0];
  const peak = histogram ? Math.max(1, ...histogram.buckets) : 1;
  const showPrice = area.priceInline && histogram;
  return (
    <ImDesktopPage filters={filters} matches={matches} onMeasure={onMeasure}>
      <div className={`im-d-cur${showPrice ? " im-d-cur-with-price" : ""}`}>
        <div className="im-d-cur-main">
          <div className="im-d-title-row">
            <h2 className="im-d-title">{titleCase(filters.query)}</h2>
            {!showPrice && <span className="im-d-advanced">Advanced Search</span>}
          </div>
          <span className="im-d-hero">{area.heroQuery?.hero ?? filters.query} ✎</span>
          <div className="im-d-row" aria-label="Cities">
            <span className="im-d-chip">◎ Near Me</span>
            <span className="im-d-chip im-d-chip-on">
              <PinIcon color="#2e3192" /> All India ⓧ
            </span>
            {area.cities.map((c) => (
              <span key={c} className="im-d-chip">
                {c}
              </span>
            ))}
          </div>
          {area.showCategoryRow && (
            <div className="im-d-row" aria-label="Related categories">
              {area.categories.map((c, i) => (
                <span key={c} className={`im-d-chip${i === 0 ? " im-d-chip-on" : ""}`}>
                  {area.categoryImages[i] ? (
                    <img
                      className="im-d-chip-img"
                      src={area.categoryImages[i]}
                      alt=""
                      loading="lazy"
                    />
                  ) : null}
                  {c}
                </span>
              ))}
            </div>
          )}
          {area.inlineIsqs.length > 0 && (
            <div className="im-d-row" aria-label="ISQ filters">
              <span className="im-d-filter-icon" aria-hidden>
                ⚙
              </span>
              {area.priceChip && <span className="im-d-chip im-d-dd">Price</span>}
              {area.inlineIsqs.map((isq) => (
                <span key={isq.name} className="im-d-chip im-d-dd" title={isq.options.join(", ")}>
                  {isq.name}
                </span>
              ))}
            </div>
          )}
        </div>
        {showPrice && histogram && (
          <div className="im-d-price" aria-label="Price filter">
            <div className="im-d-price-head">
              <span className="im-d-price-title">Filter Price</span>
              {filters.priceHistograms.map((h, i) => (
                <button
                  key={h.unit}
                  type="button"
                  className={`im-d-chip${h === histogram ? " im-d-chip-on" : ""}`}
                  onClick={() => setUnitIndex(i)}
                >
                  {h.unit}
                </button>
              ))}
              <span className="im-d-apply">Apply</span>
            </div>
            <div className="im-d-histogram" aria-hidden>
              {histogram.buckets.map((c, i) => (
                <span key={i} style={{ height: `${c > 0 ? Math.max(4, (c / peak) * 100) : 0}%` }} />
              ))}
            </div>
            <div className="im-cur-slider" aria-hidden>
              <span />
              <span />
            </div>
            <div className="im-d-range">
              <span>₹{Math.round(histogram.min)}</span>
              <span>₹{Math.round(histogram.max)}</span>
            </div>
          </div>
        )}
      </div>
    </ImDesktopPage>
  );
}
