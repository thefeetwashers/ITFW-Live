import { redirect } from "next/navigation";

// /app/bundles (Dec 10, 2026): this URL returned 404 while links
// pointed at it (/app/bundles#bundle-1). There is no separate bundles
// page by design — the bundles live on the buy page, which is where
// the "Bundles & Prices" door in the portal nav points. This route
// sends every /app/bundles visit to that real bundles location
// instead of a 404.
export default function BundlesPage() {
  redirect("/buy");
}
