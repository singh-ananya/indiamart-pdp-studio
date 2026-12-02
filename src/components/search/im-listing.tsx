import type { SearchMatch } from "@/lib/indiamart/product";
import type { SearchFilters } from "@/lib/indiamart/search-filters";
import { listingCardType } from "@/lib/search/listing-card";

/**
 * IndiaMART's own search listing cards, rebuilt from im-lite (Nov 2026):
 * TagCard (utilities/ProductCard/TagCard.js, tagcard.css) and CompactSpecCard
 * (CompactSpecCard.js, compactSpecCard.css). The listings are the same in every
 * design — only the filter area is being redesigned — so they copy IndiaMART's
 * layout, sizes and colours and show only what the search result contains.
 */

function TrustSeal({ compact }: { compact?: boolean }) {
  return (
    <span className={`im-l-seal${compact ? " im-l-seal-compact" : ""}`}>
      <span className="im-l-seal-inner">
        <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden>
          <circle cx="8" cy="8" r="7.5" fill="#fdc12a" />
          <path d="M4.5 8.2l2.3 2.3 4.7-4.8" fill="none" stroke="#e11b22" strokeWidth="1.8" />
        </svg>
        TrustSEAL
      </span>
    </span>
  );
}

function Stars({ rating }: { rating: number }) {
  return (
    <span className="im-l-stars" aria-label={`Rated ${rating} out of 5`}>
      <span className="im-l-stars-empty">★★★★★</span>
      <span className="im-l-stars-fill" style={{ width: `${Math.min(100, rating * 20)}%` }}>
        ★★★★★
      </span>
    </span>
  );
}

const ChatIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden fill="currentColor">
    <path d="M4 4h16a1 1 0 011 1v11a1 1 0 01-1 1H9l-4 3v-3H4a1 1 0 01-1-1V5a1 1 0 011-1zm3 5v2h10V9H7zm0 3v2h7v-2H7z" />
  </svg>
);
const PhoneIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden fill="currentColor">
    <path d="M6.6 10.8a15 15 0 006.6 6.6l2.2-2.2a1 1 0 011-.25 11.4 11.4 0 003.6.57 1 1 0 011 1V20a1 1 0 01-1 1A17 17 0 013 4a1 1 0 011-1h3.5a1 1 0 011 1c0 1.25.2 2.45.57 3.6a1 1 0 01-.25 1z" />
  </svg>
);
const WhatsAppIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden>
    <path
      fill="#25d366"
      d="M12 2a10 10 0 00-8.6 15.1L2 22l5-1.3A10 10 0 1012 2zm5.3 14.1c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .2-3.4-.7-2.8-1.1-4.6-4-4.8-4.2-.1-.2-1.1-1.5-1.1-2.9s.7-2 1-2.3c.3-.3.6-.3.8-.3h.6c.2 0 .4 0 .6.5l.9 2.1c.1.2.1.4 0 .6l-.4.6-.4.4c-.1.2-.3.3-.1.6.2.3.8 1.3 1.7 2.1 1.2 1 2.1 1.3 2.4 1.5.3.1.5.1.7-.1l.9-1.1c.2-.3.4-.2.7-.1l2 1c.3.1.5.2.6.3.1.2.1.7-.1 1.3z"
    />
  </svg>
);

function Ctas({ match, compact }: { match: SearchMatch; compact: boolean }) {
  const c = match.card;
  const whatsApp = c?.whatsApp ?? false;
  const call = c?.callable ?? false;
  const three = whatsApp && call;
  if (compact) {
    return (
      <>
        <div className={`im-l-ctas im-l-ctas-compact${three ? " im-l-ctas-dual" : ""}`}>
          <span className="im-l-btn im-l-btn-outline">
            <ChatIcon /> Best Price
          </span>
          {call && (
            <span className="im-l-btn im-l-btn-fill im-l-btn-wide">
              <PhoneIcon /> Call Now
            </span>
          )}
        </div>
        {whatsApp && (
          <p className="im-l-wa-link">
            <WhatsAppIcon /> WhatsApp
          </p>
        )}
      </>
    );
  }
  return (
    <div className={`im-l-ctas${three ? " im-l-ctas-three" : ""}`}>
      <span className={`im-l-btn ${whatsApp ? "im-l-btn-fill" : "im-l-btn-outline"}`}>
        <ChatIcon /> Best Price
      </span>
      {whatsApp && (
        <span className="im-l-btn im-l-btn-wa">
          <WhatsAppIcon /> WhatsApp
        </span>
      )}
      {call && (
        <span className="im-l-btn im-l-btn-fill">
          <PhoneIcon /> Call Now
        </span>
      )}
    </div>
  );
}

function Price({ match, withStandard }: { match: SearchMatch; withStandard: boolean }) {
  const c = match.card;
  const value = c?.priceValue || match.price;
  if (!value) return null;
  return (
    <p className="im-l-price">
      <span className="im-l-price-value">{value}</span>
      {c?.priceUnit && <span className="im-l-price-unit">{c.priceUnit}</span>}
      {withStandard && c?.standardPrice && (
        <span className="im-l-price-std"> {c.standardPrice}</span>
      )}
    </p>
  );
}

function Image({ match, compact }: { match: SearchMatch; compact: boolean }) {
  const src = match.card?.image || match.thumbnail;
  return (
    <div className={compact ? "im-l-thumb" : "im-l-image"}>
      {src ? <img src={src} alt="" loading="lazy" /> : null}
      {match.card?.trustSeal && <TrustSeal compact={compact} />}
    </div>
  );
}

/** Merge ISQs with the same name, as TagCard does. */
function mergedIsqs(match: SearchMatch) {
  const out: { name: string; value: string }[] = [];
  for (const row of match.card?.isqs ?? []) {
    const same = out.find((o) => o.name === row.name);
    if (same) same.value = `${same.value}, ${row.value}`;
    else out.push({ ...row });
  }
  return out;
}

function TagCard({ match }: { match: SearchMatch }) {
  const c = match.card;
  const isqs = mergedIsqs(match);
  return (
    <li className="im-l-card" aria-label={match.title}>
      <div className="im-l-top">
        <Image match={match} compact={false} />
        <div className="im-l-details">
          <p className="im-l-title">{match.title}</p>
          <Price match={match} withStandard />
          {isqs.length > 0 && (
            <div className="im-l-isqs">
              {isqs.map((i) => (
                <span key={i.name} className="im-l-isq">
                  <span className="im-l-isq-name">{i.name}</span>
                  {i.value}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
      <hr className="im-l-divider" />
      <div className="im-l-seller">
        <div className="im-l-seller-left">
          <span className="im-l-company">{match.company}</span>
          <span className="im-l-meta">{[match.city, c?.years].filter(Boolean).join(" • ")}</span>
        </div>
        <div className="im-l-stats">
          {match.rating !== undefined && (
            <span className="im-l-rating">
              <Stars rating={match.rating} />
              <span className="im-l-rating-num">{match.rating}</span>
              {match.ratingCount ? <span>({match.ratingCount})</span> : null}
            </span>
          )}
          {c?.responseRate !== undefined && (
            <span className="im-l-response">
              <PhoneIcon /> {c.responseRate}% Response Rate
            </span>
          )}
        </div>
      </div>
      <Ctas match={match} compact={false} />
    </li>
  );
}

function CompactSpecCard({ match }: { match: SearchMatch }) {
  const c = match.card;
  const cells = (c?.isqs ?? []).slice(0, 4).map((i) => ({
    name: i.name,
    value: i.value.length > 90 ? `${i.value.slice(0, 90)}...` : i.value,
  }));
  const grid = cells.length === 4 && cells.some((x) => x.name.length > 12 || x.value.length > 12);
  const meta = [
    match.city,
    c?.years,
    match.rating !== undefined
      ? `★ ${match.rating}${match.ratingCount ? ` (${match.ratingCount})` : ""}`
      : "",
    c?.responseRate !== undefined ? `${c.responseRate}% response` : "",
  ].filter(Boolean);
  return (
    <li className="im-l-card im-l-compact" aria-label={match.title}>
      <div className="im-l-top im-l-top-compact">
        <Image match={match} compact />
        <div className="im-l-details">
          <p className="im-l-title im-l-title-compact">{match.title}</p>
          <Price match={match} withStandard={false} />
        </div>
      </div>
      {cells.length > 0 && (
        <div className={`im-l-specs${grid ? " im-l-specs-grid" : ""}`}>
          {cells.map((cell) => (
            <div key={cell.name} className="im-l-spec">
              <span className="im-l-spec-name">{cell.name}</span>
              <span className="im-l-spec-value">{cell.value}</span>
            </div>
          ))}
        </div>
      )}
      <hr className="im-l-divider im-l-divider-compact" />
      <p className="im-l-company im-l-company-compact">{match.company}</p>
      <p className="im-l-meta im-l-meta-compact">{meta.join(" · ")}</p>
      <Ctas match={match} compact />
    </li>
  );
}

/** IndiaMART's search listings for these results (the same in every design). */
export function ImListings({
  matches,
  filters,
  columns = 1,
}: {
  matches: SearchMatch[];
  filters: SearchFilters;
  /** Desktop shows the same cards in columns (the desktop page itself is not modelled). */
  columns?: 1 | 2;
}) {
  if (matches.length === 0) {
    return <p className="im-l-empty">IndiaMART returned no listings for this search.</p>;
  }
  return (
    <ul className={`im-l-list${columns === 2 ? " im-l-list-2" : ""}`}>
      {matches.map((m) =>
        listingCardType(m, filters) === "compact" ? (
          <CompactSpecCard key={m.displayId} match={m} />
        ) : (
          <TagCard key={m.displayId} match={m} />
        ),
      )}
    </ul>
  );
}
