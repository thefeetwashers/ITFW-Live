// Case Status Online — inline per-case checker, inside the
// dashboard (Dec 4, 2026).
//
// The founder's request: while USCIS Production access waits until
// May 2027, the client and the professional should check a case's
// status from the case itself, inside the dashboard — click the
// case, enter the receipt number, see the status there, no
// external link, the case never leaves the dashboard.
//
// REUSES (never duplicates):
//   * GET /api/uscis/case-status — the existing authenticated
//     route (Bearer + participation/consent, sandbox mock, masked
//     receipt, rate guard). No new route.
//   * POST /api/case-status with statusSource "uscis_sandbox" —
//     the existing save flow (case + case_lifecycle + case_watch +
//     in-app message + email log). Professionals only: the route
//     accepts the assigned provider or an admin/founder, never a
//     client — so the save button renders only when canSave is
//     true, and the client sees the check inline without a save
//     button that would 403.
//   * Receipt rules — parseUscisReceipt (lib/nvc.ts): the official
//     USCIS wording, implemented exactly. Dashes are omitted,
//     asterisks are allowed if printed on the notice.
//   * Masking — the API returns receiptMasked (prefix + last 4
//     only). The full receipt is never logged, never rendered,
//     and never appears in a subject.
//
// HONEST LABELS (shown in the UI, do not remove):
//   * Every result is Sandbox mock data — labelled as such, never
//     presented as a live USCIS lookup. Production access is not
//     granted until May 2027.
//   * A failed check shows the honest error (the sandbox is
//     returning 503 as of Dec 4, 2026) — never a fake status.
//   * No external link is rendered here: the USCIS-owned links
//     from the API response are deliberately not shown — the
//     status is read inside the dashboard, and the case never
//     leaves it.
"use client";

import { useState } from "react";
import { getSupabase } from "@/lib/supabase";
import { apiUrl } from "@/lib/apiPath";
import { parseUscisReceipt } from "@/lib/nvc";
import {
  buildSandboxSavePayload,
  type CaseStatusSyncResponse,
} from "@/lib/caseStatusSync";

// The route Bearer-verifies the caller (Dec 3, 2026 hardening).
// Every call here carries the session token; without one the panel
// reports the sign-in problem and checks or saves nothing.
async function sessionToken(): Promise<string | null> {
  const sb = getSupabase();
  if (!sb) return null;
  const { data } = await sb.auth.getSession();
  return data.session?.access_token ?? null;
}

/** What GET /api/uscis/case-status returns on a successful check
 *  (subset — the USCIS-owned links are deliberately not carried
 *  here, so no external link is ever rendered by this panel). */
interface InlineCheckResult {
  source: string;
  mock: boolean;
  receiptMasked: string;
  formType: string | null;
  submittedDate: string | null;
  modifiedDate: string | null;
  currentStatusTextEn: string | null;
  currentStatusDescEn: string | null;
  explanation: {
    known: boolean;
    plainEnglish: string;
    nextStep: string;
  };
  checkedAt: string;
}

// Official USCIS Case Status Online wording — shown verbatim
// under the receipt field, exactly as USCIS publishes it.
const RECEIPT_RULES =
  "The receipt number is a unique 13-character identifier that consists of three letters and 10 numbers. " +
  "Omit dashes (\"-\") when entering a receipt number. However, you can include all other characters, " +
  "including asterisks (\"*\"), if they are listed on your notice as part of the receipt number.";

const SANDBOX_NOTE =
  "Sandbox — mock data from the USCIS test system. Not a live lookup. Production USCIS access is not granted until May 2027.";

export default function CaseStatusInlineChecker({
  caseId,
  formLabel,
  canSave,
}: {
  caseId: string;
  formLabel?: string;
  /** True for the assigned professional / admin — the only
   *  callers POST /api/case-status accepts. False for the client:
   *  the client sees the check inline, with no save button. */
  canSave: boolean;
}) {
  const [receipt, setReceipt] = useState("");
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<InlineCheckResult | null>(null);
  const [checkedReceipt, setCheckedReceipt] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<CaseStatusSyncResponse | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  // The Check Status button is enabled when a receipt number is
  // entered and disabled before that — nothing else gates it.
  const receiptEntered = receipt.trim().length > 0;

  /** Checks the typed receipt against the USCIS SANDBOX (mock
   *  data) through the existing authenticated route. The result
   *  is shown inline, in this panel — never saved automatically,
   *  never presented as live. */
  async function checkStatus() {
    if (!receiptEntered) {
      setError("Enter a receipt number first.");
      return;
    }
    // Client-side validation first — an invalid receipt never
    // reaches the server (same rule as lib/nvc.ts
    // parseUscisReceipt: dashes omitted, asterisks allowed).
    const parsed = parseUscisReceipt(receipt);
    if (!parsed.valid || !parsed.normalized) {
      setResult(null);
      setSaved(null);
      setError(
        parsed.errors.join(" ") ||
          "Enter a valid 13-character USCIS receipt number."
      );
      return;
    }
    const token = await sessionToken();
    if (!token) {
      setError("Sign in first — your login could not be verified, so nothing was checked.");
      return;
    }
    setChecking(true);
    setError(null);
    setResult(null);
    setSaved(null);
    setSaveError(null);
    try {
      const res = await fetch(
        apiUrl(
          `/api/uscis/case-status?receipt=${encodeURIComponent(parsed.normalized)}&caseId=${encodeURIComponent(caseId)}`
        ),
        { headers: { Authorization: `Bearer ${token}` } }
      );
      const data = (await res.json()) as InlineCheckResult & {
        ok?: boolean;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        // The API's error.message comes through verbatim (USCIS
        // requires it to be displayed) — shown as-is below, never
        // replaced with a guessed status.
        setError(data.error ?? `USCIS check failed (${res.status}). Nothing was saved.`);
        return;
      }
      setCheckedReceipt(parsed.normalized);
      setResult(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "USCIS check failed. Nothing was saved.");
    } finally {
      setChecking(false);
    }
  }

  /** Saves the sandbox-checked status with the uscis_sandbox
   *  label — the status text comes from the API response, not
   *  from typing. Professionals only (see canSave). */
  async function saveCheckedStatus() {
    if (!result?.currentStatusTextEn || !checkedReceipt) return;
    const token = await sessionToken();
    if (!token) {
      setSaveError("Sign in first — your login could not be verified, so nothing was saved.");
      return;
    }
    setSaving(true);
    setSaveError(null);
    setSaved(null);
    try {
      const res = await fetch(apiUrl("/api/case-status"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(
          buildSandboxSavePayload({
            caseId,
            statusText: result.currentStatusTextEn,
            receiptNumber: checkedReceipt,
            formCode: formLabel,
          })
        ),
      });
      const data = (await res.json()) as CaseStatusSyncResponse & { error?: string };
      // Same rule as CaseStatusSync (Dec 3, 2026 save fix): any
      // non-ok response, or any ok:false body, is an error — the
      // "Saved" box is never rendered on failure.
      if (!res.ok || !data.ok) {
        setSaved(null);
        setSaveError(
          data.error ??
            data.warnings?.[0] ??
            "The status could not be saved — nothing was stored."
        );
        return;
      }
      setSaved(data);
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : "The status could not be saved — nothing was stored.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="mt-3 rounded-lg border border-slate-300 bg-white p-4 shadow-sm">
      <h2 className="text-base font-semibold">Case Status Online</h2>
      <p className="mt-1 text-sm text-slate-600">
        Use this tool to track the status of an immigration application, petition, or request.
      </p>
      <p className="mt-2 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-900">
        {SANDBOX_NOTE}
      </p>
      <label className="mt-3 block text-sm">
        <span className="font-medium">Enter a Receipt Number</span>
        <input
          className="mt-1 block w-full rounded border border-slate-300 p-2 font-mono"
          value={receipt}
          onChange={(e) => setReceipt(e.target.value.toUpperCase())}
          placeholder="e.g. EAC9999103402"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={20}
        />
      </label>
      <p className="mt-1 text-xs text-slate-500">{RECEIPT_RULES}</p>
      <button
        type="button"
        className="mt-3 rounded bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        disabled={checking || !receiptEntered}
        onClick={() => void checkStatus()}
      >
        {checking ? "Checking…" : "Check Status"}
      </button>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {error}
        </p>
      )}
      {result && (
        <div className="mt-3 space-y-1 rounded border border-slate-200 bg-slate-50 p-3 text-sm">
          <p>
            <strong>Sandbox — mock data from the USCIS test system.</strong>{" "}
            Not a live lookup.
          </p>
          <p>
            Receipt {result.receiptMasked}
            {result.formType ? ` — Form ${result.formType}` : ""}
          </p>
          {result.currentStatusTextEn && (
            <p>
              <strong>{result.currentStatusTextEn}</strong>
            </p>
          )}
          {result.currentStatusDescEn && (
            <p className="text-slate-600">{result.currentStatusDescEn}</p>
          )}
          <p className="text-slate-600">{result.explanation.plainEnglish}</p>
          <p className="text-slate-600">{result.explanation.nextStep}</p>
          {(result.submittedDate || result.modifiedDate) && (
            <p className="text-xs text-slate-500">
              {result.submittedDate ? `Submitted ${result.submittedDate}. ` : ""}
              {result.modifiedDate ? `Last changed ${result.modifiedDate}.` : ""}
            </p>
          )}
          <p className="text-xs text-slate-500">
            Checked {new Date(result.checkedAt).toLocaleString()}
          </p>
          {canSave && result.currentStatusTextEn && (
            <button
              type="button"
              className="mt-2 rounded bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
              disabled={saving}
              onClick={() => void saveCheckedStatus()}
            >
              {saving ? "Saving…" : "Save this sandbox status to the case"}
            </button>
          )}
          {!canSave && (
            <p className="text-xs text-slate-500">
              This check is shown here for you. Your preparer saves the
              status to your file when they check it.
            </p>
          )}
          {saveError && <p className="text-sm text-red-700">{saveError}</p>}
          {saved && (
            <p className="text-sm">
              Saved — case status <strong>{saved.caseStatus ?? "unchanged"}</strong>.
              Stored: case row {saved.stored.caseUpdated ? "updated" : "unchanged"}, history row{" "}
              {saved.stored.lifecycleRow ? "written" : "not written"}, receipt{" "}
              {saved.stored.receiptRecorded ? "recorded" : "not given"}, in-app message{" "}
              {saved.stored.inAppMessage ? "sent" : "not sent"}, email log{" "}
              {saved.stored.emailLog ? "written" : "not written"}.
            </p>
          )}
          {saved?.warnings.map((w) => (
            <p key={w} className="mt-1 text-sm text-amber-800">{w}</p>
          ))}
        </div>
      )}
    </section>
  );
}
