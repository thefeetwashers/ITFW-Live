import type { Metadata } from "next";
import LaunchReadinessPanel from "@/components/admin/LaunchReadinessPanel";

// Launch Readiness — the Phase-0 pre-flight board (Dec 12, 2026,
// Expert Additions Round 2). A private owner tool: never index it.
// The page itself holds no readiness data — the client component
// fetches every line from the owner-gated API route, which probes
// live and refuses everyone except the founder's own login and the
// admin account.
export const metadata: Metadata = {
  title: "Launch Readiness — Immigration with NIPTEI",
  robots: { index: false, follow: false },
};

export default function LaunchReadinessPage() {
  return (
    <main className="cmd-scope mx-auto max-w-5xl rounded-2xl px-4 py-8 shadow-cmd">
      <LaunchReadinessPanel />
    </main>
  );
}
