import type { Metadata } from "next";
import PreparerDashboard from "@/components/preparer/PreparerDashboard";
import RoleCheatsheet from "@/components/cheatsheets/RoleCheatsheet";
import BundlesCheatsheet from "@/components/cheatsheets/BundlesCheatsheet";
import AssignedCasesSection from "@/components/comms/AssignedCasesSection";
import PreparerInterviewPrep from "@/components/preparer/PreparerInterviewPrep";
import StripeConnectSettings from "@/components/comms/StripeConnectSettings";
import FounderExemptionBanner from "@/components/FounderExemptionBanner";
import StaffSeatPanel from "@/components/dashboard/StaffSeatPanel";
import ProfessionalDashboardShell from "@/components/dashboard/ProfessionalDashboardShell";
import { getSupabase } from "@/lib/supabase";

export const metadata: Metadata = {
  title: "Document Preparer Command Center — Immigration with NIPTEI",
  description:
    "Preparer-only command center: client identity, billing pipeline, USCIS & NVC case number hub, family invites, and clerical compliance guardrails. Clerical help only — not a law firm.",
};

export default function PreparerDashboardPage() {
  // getSupabase() returns null when env vars are unset — the page then
  // shows example data only and never claims a live login, sync, or
  // payment.
  const live = getSupabase() !== null;

  return (
    // Flagship pass (Dec 12, 2026): the whole page renders inside
    // the command design scope (cmd-scope) — near-black navy
    // ground, slate cards, sky accents — so the Command Center
    // reads as one powerful surface from the page title to the
    // last panel, exactly as the founder-approved design draws
    // it. Structure, sections and copy are unchanged.
    <div className="cmd-scope shadow-cmd">
    <ProfessionalDashboardShell
      title="Document Preparer Command Center"
      cheatsheetRole="preparer"
      showTop={false}
      showCheatsheet={false}
      maxWidth="max-w-5xl"
      notice={
        <>
          Immigration with NIPTEI — preparer role only. Clerical /
          educational help only; not a law firm, not affiliated with
          USCIS, no approval guarantee. Only a licensed attorney or
          DOJ-Accredited Representative gives legal advice or represents
          a client (8 CFR 292.1).
        </>
      }
    >
      <p className="mt-1 text-sm text-slate-600">
        Immigration with NIPTEI · nipteiapp@gmail.com · (772) 971-6129
      </p>

      {!live && (
        <p
          role="status"
          className="mt-4 rounded border border-amber-400 bg-amber-50 p-3 text-sm font-medium text-amber-900"
        >
          Example data — not live. Supabase is not connected, so no live
          login, sync, or payment is claimed on this page.
        </p>
      )}
      {live && (
        <p
          role="status"
          className="mt-4 rounded border border-green-400 bg-green-50 p-3 text-sm font-medium text-green-900"
        >
          Supabase is connected. Your assigned cases below are real,
          from the database. The other sections on this page are still
          labelled examples until they are wired — nothing there is a
          live approval, charge, or filing.
        </p>
      )}

      <div className="mt-6">
        <RoleCheatsheet role="preparer" compact />
      </div>

      {/* Bundles Cheatsheet (Dec 3, 2026): all 10 filing bundles, every
          form, every stage — reference only, changes no prices, creates
          no cases. Preparer view marks the locked forms (G-28, I-601,
          I-601A, I-212, I-589, complex RFE/NOID) "Get an attorney". */}
      <div className="mt-6">
        <BundlesCheatsheet role="preparer" compact />
      </div>

      {/* Real assigned cases (Dec 1, 2026 fix): preparers land here
          after login, and this page never called /api/my-cases — so
          an assigned preparer never saw their cases. Mounted here,
          the same section /back-office uses; no cases assigned yet
          shows an honest empty state, never example data as a real
          case. */}
      <div id="cc-clients" className="mt-6 scroll-mt-4">
        <AssignedCasesSection />
      </div>

      {/* Staff seat (Dec 12, 2026 — founder ruling: the $49
          Preparer rent includes ONE staff seat; a second seat is
          not sold). Invite, pending state, accepted staff member
          and revoke — all gated server-side by /api/staff-seat. */}
      <div className="mt-6">
        <StaffSeatPanel />
      </div>

      {/* Interview prep — your cases (Dec 11, 2026, Interview
          School Part 4): per assigned case, the client's real
          scored practice (audit_log contract rows only), the
          what-to-bring / documents status, and one readiness line.
          No practice recorded says so — never example data. */}
      <div className="mt-6">
        <h2 className="mb-3 text-lg font-semibold">
          Interview prep — your cases
        </h2>
        <PreparerInterviewPrep />
      </div>

      {/* Founder exemption label (shows only to the signed-in
          founder) + Stripe Connect onboarding entry point (rail
          (b), Dec 3, 2026). The dashboard previously had no way to
          start or complete Connect onboarding — the settings panel
          only lived on the demo back-office page. The founder
          completes onboarding on Stripe's own pages (ID + bank);
          the portal never sees those details. */}
      <div className="mt-6 space-y-6">
        <FounderExemptionBanner />
        <StripeConnectSettings profileLabel="Document Preparer — your own Stripe account (BYO)." />
      </div>

      <div className="mt-6">
        <PreparerDashboard />
      </div>

    </ProfessionalDashboardShell>
    </div>
  );
}
