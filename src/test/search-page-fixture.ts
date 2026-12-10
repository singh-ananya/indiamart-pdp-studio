import fixture from "./fixtures-search-led-tv.json";

/**
 * The LED TV search response as a page that shows ISQ chips (`subcat_filters.isqs`),
 * so all four of IndiaMART's filter types are on the page: City, ISQ, Price (the
 * Price chip leads the ISQ chips) and Related categories. The plain fixture has no
 * ISQ chips, so its page shows only City and Related.
 */
export const pageFixture = {
  ...fixture,
  subcat_filters: {
    isqs: [
      {
        name: "Screen Size",
        values: [{ value: "32 inch" }, { value: "43 inch" }, { value: "55 inch" }],
      },
      { name: "Smart TV", values: [{ value: "Yes" }, { value: "No" }] },
    ],
  },
};
