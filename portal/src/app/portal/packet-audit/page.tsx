// Packet Audit — REAL data only (dashboard-honesty fix, Dec 3, 2026).
//
// The old page rendered the hardcoded example audit items for a
// made-up Form I-130 case and was linked from the client nav. It
// never showed the caller's own packet. This page now reads the
// REAL cases from GET /api/my-cases (the same Bearer-token pattern
// /portal/page.tsx uses: session token from getSupabase(), never an
// account id from the URL) and renders the packet_audit_items rows
// the route already returns per case (auditItems + readiness —
// canonical scorer: computePacketReadiness over the stored rows;
// a case with no audit rows reports audited:false, never a score).
//
// States — all honest, none falls back to example data:
//   loading     — the case check is running.
//   signed-out  — no session; the audit needs a sign-in.
//   unavailable — the check itself failed (Supabase unset, fetch
//                 error, 403/501/502); nothing is shown.
//   signed-in, no cases — "no case on file yet".
//   signed-in, case, not audited — "no audit yet" (score null).
//   signed-in, case, audited — the real items + real score.
// A professional sees their ASSIGNED cases (the route scopes it);
// a client sees only their own. A case the session cannot see is
// never shown — a ?caseId= that matches nothing renders the
// "no case on file" state, never example content.
//
// The Generate-packet section explains the gate the route enforces
// (100% + all blocking items cleared + balance paid/current);
// this page does not call /api/generate-packet itself — generation
// happens from the case, and the route re-checks the audit at
// 100% before it generates anything. A generated packet is always
// a DRAFT for review before filing — never auto-filed.
//
// No DOB / A-Number / SSN / passport number is read or shown here.
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { getSupabase } from "@/lib/supabase";
import type { MyCaseSummary } from "@/lib/caseReadiness";

import { apiUrl } from "@/lib/apiPath";
type LoadState = "loading" | "signed-out" | "signed-in" | "unavailable";

export default function PacketAuditPage() {
  const [loadState, setLoadState] = useState<LoadState>("loading");
  const [cases, setCases] = useState<MyCaseSummary[]>([]);
  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      const sb = getSupabase();
      if (!sb) {
        setLoadState("unavailable");
        return;
      }
      const { data } = await sb.auth.getSession();
      const token = data.session?.access_token;
      if (!token) {
        setLoadState("signed-out");
        return;
      }
      try {
        const res = await fetch(apiUrl("/api/my-cases"), {
          headers: { Authorization: `Bearer ${token}` },
        });
        const body = (await res.json()) as {
          ok?: boolean;
          cases?: MyCaseSummary[];
        };
        if (res.ok && body.ok) {
          const list = body.cases ?? [];
          setCases(list);
          setSelectedCaseId(list.length > 0 ? list[0].id : null);
          setLoadState("signed-in");
        } else if (res.status === 401) {
          setLoadState("signed-out");
        } else {
          setLoadState("unavailable");
        }
      } catch {
        setLoadState("unavailable");
      }
    })();
  }, []);

  const selectedCase =
    cases.find((c) => c.id === selectedCaseId) ?? null;
  const readiness = selectedCase?.readiness ?? null;
  const auditItems = selectedCase?.auditItems ?? [];
  const blockingItems = auditItems.filter(
    (i) => i.blocking && i.status !== "pass"
  );
  const caseForms =
    selectedCase && selectedCase.forms.length > 0
      ? selectedCase.forms.join(", ")
      : "Case";

  return (
    <div className="min-h-screen bg-slate-50 p-4 text-slate-900">
      <div className="mx-auto max-w-3xl">
        <p className="rounded border border-slate-300 bg-white px-3 py-2 text-xs text-slate-700">
          <strong>Your real packet audit.</strong> This page shows the audit
          for your own case, from your file — nothing here is example data.
          Immigration with NIPTEI — not a law firm, not affiliated with
          USCIS. Only a licensed attorney or DOJ-Accredited Representative
          gives legal advice (8 CFR 292.1). This is a checklist
          calculation, not a legal determination.
        </p>

        <h1 className="mt-4 text-xl font-bold">Pre-Filing Packet Audit</h1>
        <p className="mt-1 text-sm text-slate-600">
          <Link href="/portal" className="underline">
            ← Back to Portal
          </Link>
        </p>

        {loadState === "loading" && (
          <p className="mt-4 rounded border border-slate-200 bg-white p-4 text-sm">
            Loading your packet audit…
          </p>
        )}

        {loadState === "signed-out" && (
          <section className="mt-4 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="text-base font-semibold">Sign in to see your packet audit</h2>
            <p className="mt-2 text-sm text-slate-600">
              The packet audit is per-case and private — it needs your
              sign-in. No audit is shown until then.
            </p>
            <p className="mt-3 text-sm">
              <Link href="/login" className="underline">
                Sign in →
              </Link>
            </p>
          </section>
        )}

        {loadState === "unavailable" && (
          <section className="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-4 shadow-sm">
            <h2 className="text-base font-semibold text-amber-900">
              Your packet audit could not be loaded
            </h2>
            <p className="mt-2 text-sm text-amber-900">
              The case check failed, so nothing is shown — no audit is
              guessed and no example is substituted. Try again, or contact
              nipteiapp@gmail.com if it keeps failing.
            </p>
            <p className="mt-3 text-sm">
              <Link href="/portal" className="underline">
                ← Back to Portal
              </Link>
            </p>
          </section>
        )}

        {loadState === "signed-in" && cases.length === 0 && (
          <section className="mt-4 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="text-base font-semibold">No case on file yet</h2>
            <p className="mt-2 text-sm text-slate-600">
              There is no packet to audit — no case exists for your account
              yet. Start an intake and your packet audit will appear here
              once your provider starts it.
            </p>
            <p className="mt-3 text-sm">
              <Link href="/intake" className="underline">
                Start an intake →
              </Link>
            </p>
          </section>
        )}

        {loadState === "signed-in" && selectedCase && (
          <>
            {cases.length > 1 && (
              <section className="mt-4 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
                <label
                  htmlFor="packet-audit-case"
                  className="text-sm font-semibold"
                >
                  Case
                </label>
                <select
                  id="packet-audit-case"
                  className="mt-1 w-full rounded border border-slate-300 px-2 py-2 text-sm"
                  value={selectedCaseId ?? ""}
                  onChange={(e) => setSelectedCaseId(e.target.value || null)}
                >
                  {cases.map((c) => (
                    <option key={c.id} value={c.id}>
                      {(c.forms.length > 0 ? c.forms.join(", ") : "Case") +
                        " — " +
                        c.statusLabel}
                    </option>
                  ))}
                </select>
              </section>
            )}

            <p className="mt-4 text-sm text-slate-600">
              Case: <strong>{caseForms}</strong> — {selectedCase.statusLabel}
            </p>

            {!readiness || !readiness.audited ? (
              <section className="mt-4 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
                <h2 className="text-base font-semibold">No audit yet</h2>
                <p className="mt-2 text-sm text-slate-600">
                  No packet audit has been run for this case yet. Your
                  provider starts the audit once your forms and documents
                  are in — until then there is no score, because a score
                  of 0% would claim a failed audit that never happened.
                </p>
                <p className="mt-3 text-sm">
                  <Link href="/portal/questionnaire" className="underline">
                    Open the Questionnaire →
                  </Link>
                </p>
              </section>
            ) : (
              <>
                {/* Score meter — real score from the stored audit rows. */}
                <section
                  aria-labelledby="score-heading"
                  className="mt-4 rounded-lg border border-slate-200 bg-white p-4 shadow-sm"
                >
                  <h2 id="score-heading" className="text-base font-semibold">
                    Packet Readiness: {readiness.score}% (computed)
                  </h2>
                  <div className="mt-2 h-4 w-full overflow-hidden rounded-full bg-slate-200">
                    <div
                      className="h-full bg-green-600"
                      style={{ width: `${readiness.score ?? 0}%` }}
                    />
                  </div>
                  <p className="mt-2 text-sm">
                    {readiness.earnedWeight} of {readiness.totalWeight}{" "}
                    weight passed · {readiness.blockingCount} blocking item
                    {readiness.blockingCount === 1 ? "" : "s"} open · Ready
                    to file:{" "}
                    <strong>{readiness.readyToFile ? "Yes" : "No"}</strong>
                  </p>
                  <p className="mt-2 rounded border-2 border-red-600 bg-red-50 p-3 text-sm font-semibold text-red-800">
                    Rule: Filing cannot be marked ready until score = 100%
                    and all blocking items are cleared.
                    {!readiness.readyToFile &&
                      " This packet is not ready to file."}
                  </p>
                </section>

                {/* Packet generation gate — POST /api/generate-packet */}
                <section
                  aria-labelledby="generate-heading"
                  className="mt-4 rounded-lg border border-slate-200 bg-white p-4 shadow-sm"
                >
                  <h2 id="generate-heading" className="text-base font-semibold">
                    Generate the Packet (POST /api/generate-packet)
                  </h2>
                  <p className="mt-1 text-sm text-slate-600">
                    Packet generation is{" "}
                    <strong>
                      blocked until the audit is 100% and all blocking items
                      are cleared
                    </strong>
                    . The route returns 409 (audit not ready) until then,
                    and 402 while any balance is due — the final packet
                    download stays locked until the balance is paid/current.
                    A generated packet is always a DRAFT for review before
                    filing — never auto-filed, never called submission-ready
                    as filed. No E-Sign provider is connected yet.
                  </p>
                  <button
                    type="button"
                    disabled
                    title={
                      readiness.readyToFile
                        ? "Audit is 100% — the draft packet can be generated from your case. Ask your provider, or generate it from your case page."
                        : `Blocked — audit is ${readiness.score}%, not 100%. Clear the ${blockingItems.length} blocking item(s) first.`
                    }
                    className="mt-3 w-full cursor-not-allowed rounded bg-slate-300 px-3 py-2 text-sm font-semibold text-slate-600 disabled:cursor-not-allowed"
                  >
                    {readiness.readyToFile
                      ? "Generate draft packet — audit is 100% (generate from your case)"
                      : `🔒 Generate packet — blocked at ${readiness.score}% (needs 100%)`}
                  </button>
                  <p className="mt-1 text-xs text-slate-500">
                    Generation is checked again by the route itself at the
                    moment it runs — this page never approves a packet on
                    its own.
                  </p>
                </section>

                {/* Blocking items */}
                <section
                  aria-labelledby="blocking-heading"
                  className="mt-4 rounded-lg border border-slate-200 bg-white p-4 shadow-sm"
                >
                  <h2 id="blocking-heading" className="text-base font-semibold">
                    Blocking Items [!] — {blockingItems.length}
                  </h2>
                  {blockingItems.length === 0 ? (
                    <p className="mt-2 text-sm text-green-700">
                      ✓ No blocking items.
                    </p>
                  ) : (
                    <ul className="mt-2 space-y-2 text-sm">
                      {blockingItems.map((item, i) => (
                        <li
                          key={`${item.rule}-${i}`}
                          className="rounded border-2 border-red-600 bg-red-50 px-3 py-2"
                        >
                          <strong>[!] {item.label}</strong> · status:{" "}
                          {item.status}
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                {/* Every audit item */}
                <section
                  aria-labelledby="items-heading"
                  className="mt-4 rounded-lg border border-slate-200 bg-white p-4 shadow-sm"
                >
                  <h2 id="items-heading" className="text-base font-semibold">
                    Every Audit Item ({auditItems.length})
                  </h2>
                  <ul className="mt-2 space-y-2 text-sm">
                    {auditItems.map((item, i) => (
                      <li
                        key={`${item.rule}-${i}`}
                        className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 px-3 py-2"
                      >
                        <span>
                          <strong>{item.label}</strong>
                          <span className="block text-xs text-slate-500">
                            Rule: {item.rule} ·{" "}
                            {item.blocking ? "blocking" : "non-blocking"}
                          </span>
                        </span>
                        <span
                          className={
                            item.status === "pass"
                              ? "font-semibold text-green-700"
                              : item.status === "fail"
                                ? "font-semibold text-red-700"
                                : "font-semibold text-amber-700"
                          }
                        >
                          {item.status === "pass"
                            ? "Pass ✓"
                            : item.status === "fail"
                              ? "Fail [!]"
                              : "Warning"}
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              </>
            )}
          </>
        )}

        <p className="mt-4 text-sm">
          <Link href="/portal" className="underline">
            ← Back to Portal
          </Link>{" "}
          ·{" "}
          <Link href="/portal/questionnaire" className="underline">
            Open the Questionnaire →
          </Link>
        </p>
      </div>
    </div>
  );
}
