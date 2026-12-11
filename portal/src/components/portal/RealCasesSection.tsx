// Your real cases — rendered from /api/my-cases only (stored rows,
// never example data). Used by /portal for a signed-in client with
// real cases, and by a professional landing on /portal with assigned
// cases. The example case is NEVER rendered here: it lives behind
// the labelled button below.
"use client";

import Link from "next/link";
import type { MyCaseSummary } from "@/lib/caseReadiness";
import { appPath } from "@/lib/apiPath";
import { agencyStatusSourceNote } from "@/lib/dailyHome";
import { formatCents } from "@/lib/order";
import BundleCompletionCheck from "@/components/portal/BundleCompletionCheck";
import HumanCheckedStamp from "@/components/portal/HumanCheckedStamp";
import { reviewerFirstName } from "@/lib/portalHome";
import CaseStatusInlineChecker from "@/components/case-status/CaseStatusInlineChecker";
import WhatsAppUpdatesOptIn from "@/components/client/WhatsAppUpdatesOptIn";
import PayRemainingEarlyButton from "@/components/portal/PayRemainingEarlyButton";

export default function RealCasesSection({
  cases,
  role,
  onShowExample,
  showExampleButton = true,
}: {
  cases: MyCaseSummary[];
  role: string;
  onShowExample: () => void;
  // Back offices render this section without the example button —
  // there is no example dashboard to reveal there.
  showExampleButton?: boolean;
}) {
  const isProfessional =
    role === "preparer" || role === "attorney" || role === "nonprofit";
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">
        {isProfessional ? "Your assigned cases" : "Your cases"}
      </h1>
      <p className="text-sm text-slate-600">
        {cases.length} real case{cases.length === 1 ? "" : "s"} on file, from
        the database. Nothing here is example data.
      </p>
      <ul className="space-y-4">
        {cases.map((c) => (
          <li
            key={c.id}
            id={`case-${c.id}`}
            className="scroll-mt-4 rounded-lg border border-slate-200 bg-white p-4 shadow-sm"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-base font-semibold">
                {c.forms.length > 0 ? c.forms.join(", ") : "Case"} —{" "}
                {c.statusLabel}
              </h2>
              <span className="text-xs text-slate-500">
                Since {c.createdAt ? c.createdAt.slice(0, 10) : "—"}
              </span>
            </div>
            {isProfessional && c.client && (
              <p className="mt-1 text-sm">
                Client: <strong>{c.client.fullName}</strong>
                {c.client.email ? ` · ${c.client.email}` : ""}
                {c.client.phone ? ` · ${c.client.phone}` : ""}
              </p>
            )}
            {!isProfessional && c.provider && (
              <p className="mt-1 text-sm">
                Provider: <strong>{c.provider.fullName}</strong> (
                {c.provider.role})
                {/* Dec 3, 2026 — professional dashboards: the client
                    sees their assigned professional's contact, so
                    they can reach them. The provider's business
                    contact is public storefront information. */}
                {c.provider.email ? ` · ${c.provider.email}` : ""}
                {c.provider.phone ? ` · ${c.provider.phone}` : ""}
              </p>
            )}
            {!isProfessional && !c.provider && (
              <p className="mt-1 text-sm text-slate-600">
                No provider assigned yet — a verified professional is matched
                to your case.
              </p>
            )}
            <p className="mt-2 text-sm">
              <strong>Next step:</strong> {c.nextStep}
            </p>
            {c.agencyStatus ? (
              <div className="mt-3 rounded border border-blue-600 bg-blue-50 p-3">
                <p className="text-sm font-semibold text-blue-900">
                  Latest status recorded in your file
                  {c.agencyStatus.at
                    ? ` (${c.agencyStatus.at.slice(0, 10)})`
                    : ""}
                  :
                </p>
                <p className="mt-1 text-sm text-blue-900">
                  {c.agencyStatus.status} —{" "}
                  {agencyStatusSourceNote(c.agencyStatus.source)}
                </p>
              </div>
            ) : null}
            {/* Case Status Online (Dec 4, 2026): the client and the
                professional check the case's USCIS status from the
                case card itself — no external link, the case never
                leaves the dashboard. Professionals save the checked
                status to the file; clients see the check inline
                (POST /api/case-status accepts the assigned provider
                or an admin only, so the save button renders for
                professionals). */}
            <CaseStatusInlineChecker
              caseId={c.id}
              formLabel={c.forms[0]}
              canSave={isProfessional}
            />
            {/* Filing Companion (Dec 4, 2026): the per-case guided
                walkthrough — the client files in their own myUSCIS
                account, or on paper, with the prepared answers in
                order. */}
            <p className="mt-3 text-sm">
              <Link
                href={appPath(`/portal/filing-companion?caseId=${c.id}`)}
                className="font-semibold text-blue-700 underline"
              >
                Filing Companion →
              </Link>
              {" · "}
              {/* Case workspace (Dec 4, 2026, prof-missing-pieces
                  build, part B): the single-case workspace — missing
                  documents, uploads, review queue, email composer,
                  honest deadlines, case-status check. */}
              <Link
                href={appPath(`/portal/case/${c.id}/workspace`)}
                className="font-semibold text-blue-700 underline"
              >
                Case workspace →
              </Link>
            </p>
            {c.qualifier ? (
              <div className="mt-3 rounded border border-green-600 bg-green-50 p-3">
                <p className="text-sm font-semibold text-green-900">
                  Sponsor check (Form I-864) — saved{" "}
                  {c.qualifier.createdAt ? c.qualifier.createdAt.slice(0, 10) : ""}
                </p>
                <p className="mt-1 text-sm text-green-900">{c.qualifier.summaryLine}</p>
                {c.qualifier.needsJointSponsor ? (
                  <p className="mt-1 text-sm text-green-900">
                    Your checklist shows the joint-sponsor / household-member
                    evidence this shortfall needs — upload it from your
                    document checklist.
                  </p>
                ) : null}
              </div>
            ) : null}
            {c.readiness.audited ? (
              <div className="mt-3">
                <p className="text-sm">
                  Packet readiness: <strong>{c.readiness.score}%</strong>{" "}
                  (computed — {c.readiness.earnedWeight}/
                  {c.readiness.totalWeight} weight passed
                  {c.readiness.blockingCount > 0
                    ? `, ${c.readiness.blockingCount} blocking item${c.readiness.blockingCount === 1 ? "" : "s"}`
                    : ""}
                  ). Filing needs 100% with all blocking items cleared.
                </p>
                <div className="mt-1 h-3 w-full overflow-hidden rounded-full bg-slate-200">
                  <div
                    className="h-full bg-green-600"
                    style={{ width: `${c.readiness.score ?? 0}%` }}
                  />
                </div>
              </div>
            ) : (
              <p className="mt-2 text-sm text-slate-600">
                Packet audit not run yet — no readiness score exists for this
                case. The score appears here once the audit runs.
              </p>
            )}
            {/* Bundle Completion Check (Stream 4, Addition A): the
                cheatsheet as the live checklist for this case's bundle —
                every form + every proof-to-gather document against the
                real packet audit. Only the assigned preparer / admin
                can record an override; the client sees the state. */}
            <BundleCompletionCheck
              caseSummary={c}
              canOverride={isProfessional || role === "admin" || role === "founder"}
            />
            <dl className="mt-3 space-y-1 text-sm">
              <div className="flex gap-2">
                <dt className="font-semibold">Documents:</dt>
                <dd>
                  {c.documents.total} saved (
                  {c.documents.accepted} accepted,{" "}
                  {c.documents.underReview} under review,{" "}
                  {c.documents.retakeRequested} need a retake,{" "}
                  {c.documents.uploaded} uploaded)
                  {c.missingDocuments > 0 &&
                    ` — ${c.missingDocuments} still missing`}
                  {/* Checked-by-a-human stamp (Dec 11, 2026 —
                      Frontend Phase 2): accepted documents passed a
                      human review. The name is the case's assigned
                      professional, from the case record itself;
                      when the case carries no provider, the stamp
                      renders without a name — never an invented
                      one. */}
                  {c.documents.accepted > 0 && (
                    <>
                      {" "}
                      <HumanCheckedStamp
                        reviewerName={reviewerFirstName(c.provider)}
                      />
                    </>
                  )}
                </dd>
              </div>
              <div className="flex gap-2">
                <dt className="font-semibold">Invoices:</dt>
                <dd>
                  {c.invoices.length === 0
                    ? "none on file"
                    : `${c.invoices.length} on file, ${c.openInvoiceCents > 0 ? `${formatCents(c.openInvoiceCents)} open` : "nothing open"}`}
                </dd>
              </div>
            </dl>
            {/* Dec 3, 2026 — professional dashboards: the separated
                payment centre. Prep fee and USCIS government fee are
                shown per invoice, never combined into one number —
                the USCIS fee is paid separately via G-1450 (card) or
                G-1650 (ACH). */}
            {c.invoices.length > 0 ? (
              <ul className="mt-2 space-y-1 text-sm">
                {c.invoices.map((inv) => (
                  <li key={inv.id} className="rounded border p-2">
                    {inv.description || inv.formCode || "Invoice"} —{" "}
                    {inv.status}
                    <br />
                    Prep fee: {formatCents(inv.serviceFeeCents)} · USCIS
                    government fee: {formatCents(inv.uscisFeeCents)}
                    {inv.dueAt ? ` · due ${inv.dueAt.slice(0, 10)}` : ""}
                    {inv.paidAt ? ` · paid ${inv.paidAt.slice(0, 10)}` : ""}
                  </li>
                ))}
              </ul>
            ) : null}
            {/* Payment schedule (Dec 4, 2026 — Pay in 3): the
                instalments still to pay, on the days the client
                picked, with how each is collected. Empty for Pay
                in Full — the block simply does not render. */}
            {c.paymentSchedule && c.paymentSchedule.length > 0 ? (
              <div className="mt-3 rounded border border-slate-300 bg-slate-50 p-3">
                <p className="text-sm font-semibold text-slate-900">
                  Payment schedule — Pay in 3
                </p>
                <ul className="mt-1 space-y-1 text-sm text-slate-700">
                  {c.paymentSchedule.map((s) => (
                    <li key={s.installment}>
                      Instalment {s.installment}: {formatCents(s.amountCents)}
                      {s.dueDate ? ` on ${s.dueDate.slice(0, 10)}` : ""} —{" "}
                      {s.collection === "link"
                        ? "pay with the link we emailed you before that day."
                        : "charged automatically to the card you paid with. If the card cannot be charged, we email you a payment link before that day."}
                    </li>
                  ))}
                </ul>
                <p className="mt-1 text-xs text-slate-500">
                  Missed-payment rule: if you miss a payment, 50% is added to the total amount.
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Drafting begins after Payment 1 clears. Your final
                  packet is released for mailing once the balance is
                  paid — pay the rest early below to unlock it sooner.
                </p>
                {/* Pay the rest early (Dec 4, 2026): the client
                    only — professionals pay an invoice through the
                    invoice checkout instead. The button lists only
                    the instalments still to pay, from the same
                    schedule above. */}
                {!isProfessional && (
                  <PayRemainingEarlyButton
                    caseId={c.id}
                    remaining={c.paymentSchedule.map((s) => ({
                      installment: s.installment,
                      amountCents: s.amountCents,
                    }))}
                  />
                )}
              </div>
            ) : null}
            <p className="mt-3 text-sm">
              <Link
                href="/today"
                className="font-semibold text-blue-700 underline"
              >
                Open your daily home →
              </Link>
            </p>
            {/* WhatsApp case updates (Dec 3, 2026): the client opts
                in explicitly, per case, from their own case card.
                Professionals never see this toggle — it is the
                client's choice, on the client's case. */}
            {!isProfessional && (
              <WhatsAppUpdatesOptIn
                caseId={c.id}
                caseLabel={c.forms.length > 0 ? c.forms.join(", ") : "Case"}
              />
            )}
          </li>
        ))}
      </ul>
      {showExampleButton && (
        <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="text-base font-semibold">Want to see what a case looks like?</h2>
          <p className="mt-1 text-sm text-slate-600">
            The example below is NOT your case — it is a labelled example
            (Example Client A, I-130) so you can see how the portal works.
          </p>
          <button
            type="button"
            onClick={onShowExample}
            className="mt-3 rounded bg-slate-900 px-3 py-2 text-sm font-semibold text-white"
          >
            See an example case (example data — not your case)
          </button>
        </div>
      )}
    </div>
  );
}
