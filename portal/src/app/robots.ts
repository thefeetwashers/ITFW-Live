// robots.txt — search engines may crawl public pages; private areas
// (portal, dashboards, family, auth, API) are disallowed. The sitemap
// is the public-pages-only list from src/app/sitemap.ts. The portal
// lives under /app on immigration.niptei.com, so the disallow list and
// the sitemap URL below are /app-prefixed.
import type { MetadataRoute } from "next";
import { SITE_URL, PRIVATE_PATH_PREFIXES } from "@/lib/seo";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: PRIVATE_PATH_PREFIXES.map((p) => `/app${p}`),
      },
    ],
    sitemap: `${SITE_URL}/app/sitemap.xml`,
  };
}
