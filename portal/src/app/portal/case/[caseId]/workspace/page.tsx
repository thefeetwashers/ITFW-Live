// Single-case workspace (Dec 4, 2026 — dashboard single-case flow).
//
// ONE case, everything about it in one view — the job made easy
// for the professional and for the client:
//   1. Case header — the real case (forms, status, client /
//      provider, balance, readiness) from GET /api/my-cases.
//   2. Missing documents — the real bundle completion check
//      (BundleCompletionCheck: every form + every proof-to-gather
//      document, checked against the real packet audit + the
//      case's invoices), with the preparer override where the
//      caller may use it.
//   3. Client uploads — the real Document Vault for this case
//      (CaseUploads: list + upload).
//   4. Document review queue — the real queue, filtered to this
//      case (DocumentReviewQueue caseId).
//   5. Email — the in-dashboard composer, scoped to this case
//      (DashboardEmailComposer caseId).
//   6. Deadlines & key dates — the case's real dates (opened,
//      assigned, last USCIS status check) + an honest note that
//      the return-loop reminders (48h overdue, Visa Bulletin
//      watch) are not live yet. No example deadlines are shown.
//   7. Case status — the inline checker on this case
//      (CaseStatusInlineChecker: the client checks, the assigned
//      professional / admin can also save).
//   8. Messages — the unified thread on THIS real case
//      (UnifiedThread with initialMessages []: the thread starts
//      empty — no example messages are ever shown as a real
//      client's words; same mount pattern as PreparerDashboard).
//
// Role gate: the page only ever shows a case GET /api/my-cases
// returns for THIS caller — the assigned provider, the owning
// client, an assigned law student, or an admin. Anyone else gets
// the honest "not your case" state (the API returns 404 the same
// way for a missing case and a non-participant, so the page never
// leaks that the case exists).
//
// NEW route + NEW components only. The existing dashboards are
// untouched. MOUNT FOLLOW-UP (not done here): the case cards in
// RealCasesSection + the Command Center (PreparerDashboard) are
// owned by the Filing Companion mount coordinator — a
// "Case workspace →" link belongs on each case card there, in a
// small follow-up push once that coordinator lands.
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { getSupabase } from "@/lib/supabase";
import { apiUrl, appPath } from "@/lib/apiPath";
import type { MyCaseSummary } from "@/lib/caseReadiness";
import BundleCompletionCheck from "@/components/portal/BundleCompletionCheck";
import CaseUploads from "@/components/case-workspace/CaseUploads";
import DocumentReviewQueue from "@/components/preparer/DocumentReviewQueue";
import AssemblePacketPanel from "@/components/preparer/AssemblePacketPanel";
import CaseCallLog from "@/components/preparer/CaseCallLog";
import ComplaintForm from "@/components/client/ComplaintForm";
import DashboardEmailComposer from "@/components/comms/DashboardEmailComposer";
import CaseStatusInlineChecker from "@/components/case-status/CaseStatusInlineChecker";
import ServiceAgreementCountersign from "@/components/preparer/ServiceAgreementCountersign";
import UnifiedThread from "@/components/comms/UnifiedThread";
import type { IsolationRole } from "@/lib/isolation";
import {
  PORTAL_COPY,
  PORTAL_COPY_REVIEW_NOTE,
  parsePortalLang,
  type PortalLang,
} from "@/lib/portalCopy";

function fmt(cents: number): string {
  return `$${(cents / 100).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export default function CaseWorkspacePage({
  params,
}: {
  params: { caseId: string };
}) {
  const caseId = params.caseId;
  const [loading, setLoading] = useState(true);
  const [role, setRole] = useState("");
  const [accountId, setAccountId] = useState("");
  const [summary, setSummary] = useState<MyCaseSummary | null>(null);
  const [error, setError] = useState("");
  // Portal i18n framework (Dec 12, 2026): the workspace chrome
  // reads lib/portalCopy in the account's preferred language —
  // the same /api/me read this page already makes. The two
  // pre-auth errors (no Supabase / no session) stay English:
  // the account's language is not knowable before that read.
  const [lang, setLang] = useState<PortalLang>("en");
  const copy = PORTAL_COPY[lang];

  useEffect(() => {
    async function load() {
      let pageLang: PortalLang = "en";
      try {
        const sb = getSupabase();
        if (!sb) {
          setError("Supabase is not connected in this build, so this case cannot be loaded.");
          setLoading(false);
          return;
        }
        const { data } = await sb.auth.getSession();
        const token = data.session?.access_token ?? "";
        if (!token) {
          setError("Sign in first — a case workspace is for the people on that case.");
          setLoading(false);
          return;
        }
        const [meRes, casesRes] = await Promise.all([
          fetch(apiUrl("/api/me"), { headers: { Authorization: `Bearer ${token}` } }),
          fetch(apiUrl("/api/my-cases"), { headers: { Authorization: `Bearer ${token}` } }),
        ]);
        const me = await meRes.json().catch(() => ({}));
        if (me?.role) setRole(String(me.role));
        if (me?.accountId) setAccountId(String(me.accountId));
        pageLang = parsePortalLang(me?.preferredLanguage);
        setLang(pageLang);
        const pageCopy = PORTAL_COPY[pageLang];
        const cases = await casesRes.json().catch(() => ({}));
        if (!casesRes.ok) {
          setError(String(cases?.error ?? pageCopy.workspace.casesCouldNotLoad));
          setLoading(false);
          return;
        }
        const found = (Array.isArray(cases.cases) ? cases.cases : []).find(
          (c: MyCaseSummary) => c.id === caseId
        ) as MyCaseSummary | undefined;
        if (!found) {
          setError(pageCopy.workspace.notYourCase);
          setLoading(false);
          return;
        }
        setSummary(found);
      } catch {
        setError(PORTAL_COPY[pageLang].workspace.caseTryAgain);
      } finally {
        setLoading(false);
      }
    }
    void load();
  }, [caseId]);

  if (loading) {
    return (
      <main className="cmd-scope mx-auto max-w-4xl p-4">
        <h1 className="text-xl font-bold">{copy.workspace.title}</h1>
        <p className="mt-1 text-sm text-gray-600">{copy.workspace.loading}</p>
      </main>
    );
  }

  if (error || !summary) {
    return (
      <main className="cmd-scope mx-auto max-w-4xl p-4">
        <h1 className="text-xl font-bold">{copy.workspace.title}</h1>
        <p className="mt-2 text-sm text-gray-600">{error || copy.workspace.caseCouldNotLoad}</p>
        <p className="mt-2 text-sm">
          <Link href={appPath("/portal")} className="font-semibold text-blue-700 underline">
            {copy.workspace.backToPortalPlain}
          </Link>
        </p>
      </main>
    );
  }

  const isClient = role === "client";
  const isProvider = role === "preparer" || role === "attorney" || role === "nonprofit";
  const isAdmin = role === "admin" || role === "founder";
  const isAssignedProvider =
    isProvider && summary.provider?.id === accountId;
  // canSave on the status checker: the assigned professional /
  // admin only — the client checks inline but never saves (the
  // route enforces the same rule server-side).
  const canSave = isAdmin || isAssignedProvider;
  // canOverride on the bundle completion: the assigned preparer /
  // admin only — never the client.
  const canOverride = isAdmin || isAssignedProvider;
  const caseLabel = `${summary.forms.join(", ") || "Case"} — ${summary.statusLabel}`;

  return (
    <main className="cmd-scope mx-auto max-w-4xl space-y-6 p-4">
      <div>
        <h1 className="text-xl font-bold">{copy.workspace.title}</h1>
        <p className="mt-1 text-sm text-gray-600">
          {caseLabel} · {copy.workspace.openedWord} {new Date(summary.createdAt).toLocaleDateString()}
          {summary.assignedAt ? ` · ${copy.workspace.assignedWord} ${new Date(summary.assignedAt).toLocaleDateString()}` : ""}
        </p>
        <p className="mt-2 text-sm">
          <Link href={appPath("/portal")} className="font-semibold text-blue-700 underline">
            {copy.workspace.backToPortalArrow}
          </Link>
          {" · "}
          <Link
            href={appPath(`/portal/filing-companion?caseId=${summary.id}`)}
            className="font-semibold text-blue-700 underline"
          >
            {copy.workspace.filingCompanion}
          </Link>
        </p>
        {lang !== "en" && (
          <p className="mt-2 text-xs italic text-gray-500">
            {PORTAL_COPY_REVIEW_NOTE[lang]}
          </p>
        )}
      </div>

      <section className="rounded border p-4">
        <h2 className="font-semibold">{copy.workspace.thisCase}</h2>
        <dl className="mt-2 space-y-1 text-sm">
          <div className="flex gap-2">
            <dt className="text-gray-600">{copy.workspace.forms}</dt>
            <dd>{summary.forms.join(", ") || "Not set yet"}</dd>
          </div>
          <div className="flex gap-2">
            <dt className="text-gray-600">{copy.workspace.status}</dt>
            <dd>{summary.statusLabel}</dd>
          </div>
          {summary.client ? (
            <div className="flex gap-2">
              <dt className="text-gray-600">{copy.workspace.client}</dt>
              <dd>
                {summary.client.fullName} — {summary.client.email}
                {summary.client.phone ? ` · ${summary.client.phone}` : ""}
              </dd>
            </div>
          ) : null}
          {summary.provider ? (
            <div className="flex gap-2">
              <dt className="text-gray-600">{copy.workspace.professional}</dt>
              <dd>
                {summary.provider.fullName} — {summary.provider.email ?? "no email on file"}
                {summary.provider.phone ? ` · ${summary.provider.phone}` : ""}
              </dd>
            </div>
          ) : null}
          <div className="flex gap-2">
            <dt className="text-gray-600">{copy.workspace.openBalance}</dt>
            <dd>{summary.openInvoiceCents > 0 ? fmt(summary.openInvoiceCents) : copy.workspace.nothingOpen}</dd>
          </div>
          <div className="flex gap-2">
            <dt className="text-gray-600">{copy.workspace.documents}</dt>
            <dd>
              {summary.documents.total} {copy.workspace.uploadedWord} · {summary.documents.accepted} {copy.docStates.accepted.toLowerCase()} ·{" "}
              {summary.documents.underReview} {copy.docStates.underReview.toLowerCase()} · {summary.documents.retakeRequested}{" "}
              {copy.docStates.retakeRequested.toLowerCase()}
            </dd>
          </div>
          {summary.nextStep ? (
            <div className="flex gap-2">
              <dt className="text-gray-600">{copy.workspace.nextStep}</dt>
              <dd>{summary.nextStep}</dd>
            </div>
          ) : null}
        </dl>
      </section>

      <BundleCompletionCheck caseSummary={summary} canOverride={canOverride} />

      <CaseUploads caseId={summary.id} />

      {isClient ? null : <DocumentReviewQueue caseId={summary.id} />}

      {/* Call log (back-office #11, Dec 12, 2026): time, who,
          outcome — visible to everyone on the case, written by
          the office side. Sits on the history beside the thread. */}
      <CaseCallLog caseId={summary.id} />

      {/* Complaint intake (back-office #13, Dec 12, 2026):
          clients only. The complaint attaches to this case; the
          house is derived server-side; it lands in the Owner
          queue and feeds the shop frame's complaint flags. */}
      {isClient ? <ComplaintForm caseId={summary.id} /> : null}

      {/* Packet assembly (back-office #10, Dec 12, 2026): verified
          AcroForm mappings only — the panel reads the route's own
          capability matrix and offers the button solely for forms
          whose mapping is verified (I-131, I-751, I-539, I-129F). */}
      {isClient ? null : <AssemblePacketPanel caseId={summary.id} forms={summary.forms} />}

      {/* Service agreement countersign (Dec 4, 2026, part C): after
          the client signs, the assigned professional countersigns
          here. The component shows the state and enforces the rules
          server-side — students never countersign. */}
      {isClient ? null : <ServiceAgreementCountersign caseId={summary.id} />}

      {isClient ? null : (
        <DashboardEmailComposer
          caseId={summary.id}
          professionalId={summary.provider?.id ?? null}
          caseLabel={caseLabel}
        />
      )}

      {/* Messages on this real case (audit fix, Dec 9, 2026): the
          unified thread, mounted exactly as in PreparerDashboard —
          initialMessages [] so a real case never shows example
          messages as a client's words. Law students are supervised:
          they can read the thread, but sending stays with the
          supervising attorney / DOJ representative. */}
      <section className="rounded-lg border border-slate-300 bg-white p-4 shadow-sm">
        <h2 className="text-lg font-semibold">Messages on this case</h2>
        <div className="mt-3">
          <UnifiedThread
            caseId={summary.id}
            caseLabel={caseLabel}
            viewerRole={
              (isClient
                ? "client"
                : role === "preparer"
                  ? "preparer"
                  : role === "attorney"
                    ? "attorney"
                    : role === "nonprofit"
                      ? "doj_standard"
                      : role === "law_student"
                        ? "law_student"
                        : "founder_admin") as IsolationRole
            }
            viewerName={isClient ? "You (Client)" : isProvider ? "You (Professional)" : "You"}
            initialMessages={[]}
            canSend={role !== "law_student"}
            sendDisabledReason={
              role === "law_student"
                ? "You work under supervision — your supervising attorney or DOJ representative sends messages on this case."
                : undefined
            }
          />
        </div>
      </section>

      <section className="rounded-lg border border-slate-300 bg-white p-4 shadow-sm">
        <h2 className="text-lg font-semibold">Deadlines &amp; key dates</h2>
        <ul className="mt-2 space-y-1 text-sm">
          <li>Case opened: {new Date(summary.createdAt).toLocaleDateString()}</li>
          {summary.assignedAt ? (
            <li>Assigned: {new Date(summary.assignedAt).toLocaleDateString()}</li>
          ) : null}
          {summary.agencyStatus ? (
            <li>
              Last USCIS status check: {summary.agencyStatus.status}
              {summary.agencyStatus.at ? ` — ${new Date(summary.agencyStatus.at).toLocaleDateString()}` : ""}
              {summary.agencyStatus.source ? ` (${summary.agencyStatus.source})` : ""}
            </li>
          ) : (
            <li>No USCIS status check saved on this case yet.</li>
          )}
        </ul>
        <p className="mt-2 text-sm text-slate-600">
          No filing deadline is on file for this case yet — deadlines appear here when the case has
          one (a filing window, an RFE response date, an interview). The return-loop reminders
          (48-hour overdue, Visa Bulletin watch) are not live yet; until then the professional
          watches the dates above.
        </p>
      </section>

      <CaseStatusInlineChecker
        caseId={summary.id}
        formLabel={summary.forms[0] ?? undefined}
        canSave={canSave}
      />
    </main>
  );
}
