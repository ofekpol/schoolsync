import type { Metadata } from "next";

/** Site-wide Open Graph fields. A page's `openGraph` replaces the layout's, so pages spread this in. */
export const SITE_OPEN_GRAPH = {
  type: "website",
  locale: "he_IL",
  siteName: "SchoolSync",
} satisfies Metadata["openGraph"];
