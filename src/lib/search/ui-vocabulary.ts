/**
 * The building blocks a search filter design is described in: where the filters sit,
 * how the full list opens, and which controls it uses. There is no Sort control and
 * no yes/no switches: IndiaMART's filters are City, ISQ, Price and Related only. The five designs in
 * filter-concepts.ts are written in these terms, and the previews render them.
 */

/** Where the filters sit between the header and the listings. */
export const UI_PLACEMENTS = {
  "chip-row": "A horizontal row of filter chips under the search bar",
  "filter-button": "A single Filter button with controls below it",
  "inline-panel": "Filters shown inline in a panel above the results",
  "left-sidebar": "Filters in a sidebar on the left of the results (desktop)",
  "top-filter-bar": "A bar of filter dropdowns above the results (on mobile: one full-width bar)",
  "bottom-bar":
    "A sticky Filters bar at the bottom of the screen; nothing above the listings (mobile)",
  "none-visible": "No filter controls",
} as const;
export type UiPlacement = keyof typeof UI_PLACEMENTS;

/** How the full filter list opens on mobile. */
export const UI_OPEN_VIEWS = {
  "bottom-sheet": "Bottom sheet",
  "full-screen-split": "Full-screen page, groups on the left, options on the right",
  "full-screen-accordion": "Full-screen page of collapsible sections",
  dropdown: "Dropdown under the chip",
  "side-drawer": "Drawer from the left with every filter section open in one scroll",
} as const;
export type UiOpenView = keyof typeof UI_OPEN_VIEWS;

/** Filter UI elements a design can use. */
export const UI_COMPONENTS = {
  "quick-chips": "One-tap filter value chips",
  "dropdown-chips": "Filter chips with a ▾ that open a list",
  "open-rows":
    "Every filter shown open, each as its own row of option chips — no tap needed to see the options",
  "filter-count-badge": "Filter button shows how many filters are applied",
  "applied-pills": "Applied filters as removable pills",
  "price-slider": "Price range slider",
  "price-inputs": "Min / max price boxes",
  "price-histogram": "Price slider drawn over IndiaMART's price distribution bars",
  "color-swatches": "Colour options shown with a colour swatch",
  "picture-tiles": "Related categories as picture tiles (IndiaMART's category pictures)",
  "text-tiles": "Large tappable option tiles",
  "segmented-control": "Segmented control (a few options side by side)",
  "location-selector": "Location / city selector",
  "result-count": "Number of results shown",
  "search-in-filter": "Search box inside a filter list",
  "picture-circles":
    "Round picture circles above the listings (related categories, IndiaMART's pictures)",
  "near-me": "City row led by Near Me and All India, like IndiaMART's city row",
  "filter-icon": "A filter icon at the start of the chip row that opens all filters",
  "category-links": "Related categories as plain links at the top of the sidebar (desktop)",
  "folded-sections": "Every sidebar section folded; click to open (desktop)",
  "first-two-open": "The first two sidebar sections open, the rest folded (desktop)",
} as const;
export type UiComponent = keyof typeof UI_COMPONENTS;

export type UiDevice = "mobile" | "desktop";
