import type { Metadata } from "next";
import PrivacyRequestQueue from "@/components/admin/PrivacyRequestQueue";

// Privacy Requests — the founder's queue behind the client's
// privacy door (Dec 12, 2026 — Expert Additions Round 2). A private
// owner tool: never index it. The page holds no queue data — the
// client component fetches every row from the owner-gated API
// route, which refuses everyone except the founder's own login and
// the admin account.
export const metadata: Metadata = {
  title: "Privacy Requests — Immigration with NIPTEI",
  robots: { index: false, follow: false },
};

export default function PrivacyRequestsPage() {
  return (
    <main className="cmd-scope mx-auto max-w-5xl rounded-2xl px-4 py-8 shadow-cmd">
      <PrivacyRequestQueue />
    </main>
  );
}
