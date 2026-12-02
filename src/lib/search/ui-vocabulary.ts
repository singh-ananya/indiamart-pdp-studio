/**
 * The building blocks a search filter design is described in: where the filters sit,
 * how the full list opens, and which controls it uses. The five designs in
 * filter-concepts.ts are written in these terms, and the previews render them.
 */

/** Where the filters sit between the header and the listings. */
export const UI_PLACEMENTS = {
  "sort-filter-bar": "Sort and Filter buttons in a bar above the results",
  "chip-row": "A horizontal row of filter chips under the search bar",
  "filter-button": "A single Filter button with controls below it",
  "inline-panel": "Filters shown inline in a panel above the results",
  "left-sidebar": "Filters in a sidebar on the left of the results (desktop)",
  "top-filter-bar": "A bar of filter dropdowns above the results (desktop)",
  "none-visible": "No filter controls",
} as const;
export type UiPlacement = keyof typeof UI_PLACEMENTS;

/** How the full filter list opens on mobile. */
export const UI_OPEN_VIEWS = {
  "bottom-sheet": "Bottom sheet",
  "full-screen-split": "Full-screen page, groups on the left, options on the right",
  "full-screen-accordion": "Full-screen page of collapsible sections",
  dropdown: "Dropdown under the chip",
} as const;
export type UiOpenView = keyof typeof UI_OPEN_VIEWS;

/** Filter UI elements a design can use. */
export const UI_COMPONENTS = {
  "quick-chips": "One-tap filter value chips",
  "dropdown-chips": "Filter chips with a ▾ that open a list",
  "sort-control": "A Sort control",
  "filter-count-badge": "Filter button shows how many filters are applied",
  "applied-pills": "Applied filters as removable pills",
  "price-slider": "Price range slider",
  "price-inputs": "Min / max price boxes",
  "toggle-switches": "On/off switches for yes/no filters",
  "text-tiles": "Large tappable option tiles",
  "segmented-control": "Segmented control (a few options side by side)",
  "location-selector": "Location / city selector",
  "result-count": "Number of results shown",
  "search-in-filter": "Search box inside a filter list",
} as const;
export type UiComponent = keyof typeof UI_COMPONENTS;

export type UiDevice = "mobile" | "desktop";
