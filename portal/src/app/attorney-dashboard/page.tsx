// /attorney-dashboard — Licensed Attorney dashboard (Role 3, $99/mo).
//
// NEW (2026-11-28). Before this page, attorneys shared the generic
// /back-office with preparers, nonprofits, students and admins behind
// a demo role switcher. This page is attorney-only content:
//   * G-28 workspace (the real workspace lives in /legal-back-office;
//     this page links there — G-28 drafts are not duplicated here).
//   * Supervision of law students assigned to this attorney.
//   * The attorney's own case pipeline (cases where this attorney is
//     the assigned provider) — REAL since the Dec 1, 2026 fix:
//     AssignedCasesSection below loads it from GET /api/my-cases.
//   * Subscription status ($99/mo, checked server-side via /api/access).
// No students or G-28 drafts exist in this build's data layer yet —
// those sections show their honest empty state instead of invented
// rows. Only a licensed attorney gives legal advice.
"use client";

import Link from "next/link";
import ProfessionalDashboardShell from "@/components/dashboard/ProfessionalDashboardShell";
import VerificationBadge from "@/components/professional/VerificationBadge";
import FilingDeskSection from "@/components/attorney/FilingDeskSection";
import AccessStatus from "@/components/paywall/AccessStatus";
import AssignedCasesSection from "@/components/comms/AssignedCasesSection";
import DocumentReviewQueue from "@/components/preparer/DocumentReviewQueue";
import SupervisorReviewQueue from "@/components/supervisor/SupervisorReviewQueue";
import StaffSeatPanel from "@/components/dashboard/StaffSeatPanel";
import FeeWaiverCheckerSection from "@/components/dashboard/FeeWaiverCheckerSection";
import TotalCostEstimatorSection from "@/components/dashboard/TotalCostEstimatorSection";
import {
  ProfessionalReferralCard,
  ProfessionalRenewalRadar,
  ProfessionalVaultExpiry,
} from "@/components/dashboard/ProfessionalHomeSections";
import {
  LeadsPipelineSummary,
  TodayRemindersBanner,
} from "@/components/dashboard/DashboardEmbeds";

function Empty({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded border border-slate-200 bg-slate-50 px-3 py-3 text-sm text-slate-600">
      {children}
    </p>
  );
}

export default function AttorneyDashboardPage() {
  return (
    // Portal elevation Phase 3 (Dec 12, 2026): the page renders
    // inside the command design scope, the preparer page's exact
    // pattern — one powerful surface from title to last panel.
    <div className="cmd-scope shadow-cmd">
    <ProfessionalDashboardShell
      title="Attorney Dashboard"
      cheatsheetRole="attorney"
      notice={
        <>
          Licensed Immigration Attorney — Role 3 ($99/mo). Only a licensed
          attorney gives legal advice or files a G-28. Immigration with
          NIPTEI is not a law firm and is not affiliated with USCIS.
        </>
      }
    >

      {/* Quick actions (Dec 12, 2026): one tap to the sections an
          attorney works in — anchor chips to the section ids on
          this same page. */}
      <nav aria-label="Quick actions" className="mt-6 flex flex-wrap gap-2">
        <a href="#attorney-case-pipeline" className="cc-chip cc-chip-pending">
          Case pipeline
        </a>
        <a href="#attorney-document-review" className="cc-chip cc-chip-pending">
          Document review
        </a>
        <a href="#attorney-signoff-queue" className="cc-chip cc-chip-pending">
          Sign-off queue
        </a>
        <a href="#attorney-filing-desk" className="cc-chip cc-chip-founder">
          Filing Desk
        </a>
      </nav>

      <section aria-label="Your verified badge" className="mt-6">
        <VerificationBadge />
      </section>

      <section aria-label="Subscription" className="mt-6 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="text-base font-semibold">Your subscription — $99/mo</h2>
        <div className="mt-2">
          <AccessStatus surface="interview_prep" />
        </div>
        <p className="mt-2 text-xs text-slate-500">
          Your directory listing stays off until the Stripe webhook confirms
          an active subscription AND verification is approved — payment
          alone never turns it on.
        </p>
      </section>

      <section aria-label="G-28 workspace" className="mt-4 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="text-base font-semibold">G-28 Workspace</h2>
        <p className="mt-1 text-sm text-slate-600">
          Notice of Entry of Appearance as Attorney (Form G-28) — attorney
          only. Preparers never see it. Your G-28 drafts live in the Legal
          Back Office; this dashboard links there so drafts are kept in
          one place and never duplicated.
        </p>
        <Link
          href="/legal-back-office"
          className="mt-3 inline-block rounded bg-slate-900 px-3 py-2 text-sm font-semibold text-white"
        >
          Open G-28 Workspace →
        </Link>
        <div className="mt-3">
          <Empty>
            No G-28 drafts are stored on this dashboard. Open the workspace
            above — G-28 drafts are local example state there until the
            workspace is wired to Supabase.
          </Empty>
        </div>
      </section>

      <section aria-label="Supervision" className="mt-4 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="text-base font-semibold">Law students you supervise</h2>
        <p className="mt-1 text-sm text-slate-600">
          A law student works supervised only, and sees a case only when
          you — the case&apos;s verified attorney — assign it to them
          (public.case_student_assignments, migration 0004).
        </p>
        <div className="mt-3">
          <Empty>
            No students are assigned to your supervision yet. A student
            appears here once you — the case&apos;s verified attorney —
            assign them a case (public.case_student_assignments,
            migration 0004); every draft they then submit for your
            sign-off lands in the Student draft review queue below.
          </Empty>
        </div>
        <Link href="/legal-back-office" className="mt-3 inline-block text-sm font-semibold text-blue-700 underline">
          Supervision tools in the Legal Back Office →
        </Link>
      </section>

      <section id="attorney-case-pipeline" aria-label="Case pipeline" className="mt-4 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="text-base font-semibold">Your case pipeline</h2>
        <p className="mt-1 text-sm text-slate-600">
          Cases where you are the assigned provider
          (cases.assigned_provider_id, role attorney), by status —
          real rows from the database, not examples.
        </p>
        {/* Real assigned cases (Dec 1, 2026 fix): this section used
            to say no attorney case-list API existed — GET /api/my-cases
            has existed since Nov 30, 2026, it just was never mounted
            here. No cases assigned yet shows an honest empty state. */}
        <div className="mt-3">
          <AssignedCasesSection />
        </div>
      </section>

      {/* Staff seat (Dec 12, 2026 — founder ruling: the $99
          Attorney rent includes ONE staff seat; a second seat is
          not sold). Invite, pending state, accepted staff member
          and revoke — all gated server-side by /api/staff-seat. */}
      <div className="mt-4">
        <StaffSeatPanel />
      </div>

      {/* Document review queue (Dec 3, 2026 — professional
          dashboards): the attorney accepts client uploads or asks
          for a retake with a short note in the client's language.
          Real rows from GET /api/documents/review, never examples. */}
      <section id="attorney-document-review" aria-label="Document review queue" className="mt-4 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
        <DocumentReviewQueue />
      </section>

      {/* Student draft review queue (Dec 12, 2026 — back-office #7):
          drafts your assigned law students submitted to YOU for
          sign-off. Approve (unlocks export for that version only) or
          return with notes. Real rows from GET
          /api/supervisor-signoff?queue=submitted, never examples. */}
      <section id="attorney-signoff-queue" aria-label="Student draft review queue" className="mt-4 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
        <SupervisorReviewQueue />
      </section>


      {/* EXPERT FEATURES, INSIDE THE DASHBOARD (Nov 28, 2026): the
          renewal radar for every client in your pipeline (soonest
          first), each client's I-912 waiver-check result, the total
          cost estimate per case, vault expiry flags, and the live
          leads + pipeline summary — on this home page, not on
          separate pages. */}
      <div className="mt-4">
        <TodayRemindersBanner />
      </div>

      <div className="mt-4">
        <LeadsPipelineSummary role="attorney" />
      </div>

      <div className="mt-4">
        <ProfessionalRenewalRadar />
      </div>

      <div className="mt-4">
        <FeeWaiverCheckerSection audience="professional" />
      </div>

      <div className="mt-4">
        <TotalCostEstimatorSection audience="professional" />
      </div>

      <div className="mt-4">
        <ProfessionalVaultExpiry />
      </div>

      {/* Bring your own clients (Nov 28, 2026) — the invitation card
          and the tell-a-friend card sit on this home page itself, not
          in a tab: the preparer home already had them; the attorney
          home did not. Real rows since Dec 12, 2026 (portal
          elevation Phase 2): ProfessionalReferralCard loads the
          attorney's own account id, referral code, storefront slug
          and referral leads from GET /api/preparer-dashboard —
          before that, this page mounted both cards with hardcoded
          empty props and they could only ever show 0 / 0.
          Referral reward: to be announced by the founder. */}
      <ProfessionalReferralCard />

      <section aria-label="Paid tools" className="mt-4 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="text-base font-semibold">Paid tools</h2>
        <ul className="mt-2 space-y-2 text-sm">
          <li>
            <Link href="/interview-prep" className="font-semibold text-blue-700 underline">
              Interview Preparation →
            </Link>{" "}
            — mock banks, what to bring, and video scripts for your clients (paid access, checked server-side).
          </li>
          <li>
            <Link href="/portal/smart-forms" className="font-semibold text-blue-700 underline">
              Smart Forms — Dynamic Intake Engine →
            </Link>{" "}
            — the 15-schema intake engine, preparer-assisted mode included (paid access, checked server-side).
          </li>
        </ul>
      </section>


      <section id="attorney-filing-desk" aria-label="Filing Desk" className="mt-4 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="text-base font-semibold">The Filing Desk — $250 a form, flat</h2>
        <div className="mt-2">
          <FilingDeskSection />
        </div>
      </section>

    </ProfessionalDashboardShell>
    </div>
  );
}
