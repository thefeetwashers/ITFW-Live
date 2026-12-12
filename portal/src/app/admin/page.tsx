import type { Metadata } from "next";
import OwnerLanding from "@/components/admin/OwnerLanding";

// The Owner view landing (Dec 12, 2026 — one login, two views).
// A private owner tool: never index it. (The /admin/ prefix is also
// excluded from the sitemap via PRIVATE_PATH_PREFIXES.) The page
// itself holds no owner data — the client component below fetches
// every record from owner-gated API routes, which refuse everyone
// except the founder's own login and the admin account.
export const metadata: Metadata = {
  title: "Owner View — Immigration with NIPTEI",
  robots: { index: false, follow: false },
};

export default function OwnerViewPage() {
  return <OwnerLanding />;
}
