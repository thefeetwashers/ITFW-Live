import type { Metadata } from "next";
import ShopScorecardPanel from "@/components/admin/ShopScorecardPanel";

// Shop Quality Scorecard (Dec 12, 2026 — Expert Additions Round 2).
// A private owner tool: never index it. The page itself holds no
// scorecard data — the client component fetches every tally from
// the owner-gated API route, which refuses everyone except the
// founder's own login and the admin account, and reads frame-level
// tally columns only (Two-House Law).
export const metadata: Metadata = {
  title: "Shop Quality Scorecard — Immigration with NIPTEI",
  robots: { index: false, follow: false },
};

export default function ShopScorecardPage() {
  return (
    <main className="cmd-scope mx-auto max-w-5xl rounded-2xl px-4 py-8 shadow-cmd">
      <ShopScorecardPanel />
    </main>
  );
}
