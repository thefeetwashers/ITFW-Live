// /helpers/case — the helper's scoped view of ONE case.
//
// Family helper access (Dec 3, 2026 — migration 0049): the helper
// sees the document checklist and what is missing, the case status,
// and document COUNTS — nothing else. The data comes from
// GET /api/helpers/case, which returns scopeHelperCaseView():
// invoices, messages and the full file are redaction notices, never
// data. This page renders no download links and no file contents.
// Uploads go through the existing POST /api/documents/upload (the
// helper upload flow — same endpoint clients use, gated in code to
// accepted, non-revoked helpers with uploads granted).
// No DOB / A-Number / SSN / passport number is asked for or shown
// anywhere on this page.
"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { getSupabase } from "@/lib/supabase";
import type { HelperCaseView } from "@/lib/helperAccess";
import { apiUrl } from "@/lib/apiPath";

const VAULT_CATEGORIES = [
  "Identity",
  "Relationship Proof",
  "Financial/Tax",
  "Medical/Police",
  "USCIS Notices",
] as const;

type LoadState =
  | { kind: "loading" }
  | { kind: "signed_out" }
  | { kind: "error"; message: string }
  | { kind: "ready"; view: HelperCaseView };

function HelperCaseInner() {
  const params = useSearchParams();
  const caseId = params.get("caseId") ?? "";
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [file, setFile] = useState<File | null>(null);
  const [vaultCategory, setVaultCategory] = useState<string>(VAULT_CATEGORIES[0]);
  const [uploading, setUploading] = useState(false);
  const [uploadMessage, setUploadMessage] = useState("");
  const [uploadError, setUploadError] = useState("");

  const load = useCallback(async () => {
    if (!caseId) {
      setState({ kind: "error", message: "Choose a case to view." });
      return;
    }
    const sb = getSupabase();
    if (!sb) {
      setState({
        kind: "error",
        message: "Supabase is not connected in this build, so the case cannot be read.",
      });
      return;
    }
    const { data } = await sb.auth.getSession();
    const token = data.session?.access_token;
    if (!token) {
      setState({ kind: "signed_out" });
      return;
    }
    try {
      const res = await fetch(apiUrl(`/api/helpers/case?caseId=${encodeURIComponent(caseId)}`), {
        headers: { Authorization: `Bearer ${token}` },
      });
      const body = (await res.json()) as {
        ok?: boolean;
        error?: string;
        view?: HelperCaseView;
      };
      if (!res.ok || !body.ok || !body.view) {
        setState({
          kind: "error",
          message: body.error ?? "This case could not be read.",
        });
        return;
      }
      setState({ kind: "ready", view: body.view });
    } catch {
      setState({ kind: "error", message: "This case could not be read right now." });
    }
  }, [caseId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function upload() {
    setUploadMessage("");
    setUploadError("");
    if (!file) {
      setUploadError("Choose a file to upload.");
      return;
    }
    const sb = getSupabase();
    const session = sb ? (await sb.auth.getSession()).data.session : null;
    const token = session?.access_token;
    if (!token) {
      setUploadError("Sign in first, then upload.");
      return;
    }
    setUploading(true);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("caseId", caseId);
      form.append("vaultCategory", vaultCategory);
      const res = await fetch(apiUrl("/api/documents/upload"), {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: form,
      });
      const body = (await res.json()) as { ok?: boolean; error?: string; note?: string };
      if (!res.ok || !body.ok) {
        setUploadError(body.error ?? "That file could not be uploaded right now.");
        return;
      }
      setUploadMessage(body.note ?? "Saved. Your preparer reviews it before it counts as accepted.");
      setFile(null);
      await load();
    } catch {
      setUploadError("That file could not be uploaded right now.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-8">
      <header>
        <h1 className="text-2xl font-bold">Helping with a case</h1>
        <p className="mt-1 text-sm text-slate-600">
          Immigration with NIPTEI · nipteiapp@gmail.com · (772) 971-6129 —
          clerical / educational help only; not a law firm, not affiliated
          with USCIS, no approval guarantee.
        </p>
      </header>

      {state.kind === "loading" && (
        <p role="status" className="mt-6 text-sm text-slate-600">Loading the case…</p>
      )}

      {state.kind === "signed_out" && (
        <section className="mt-6 rounded-lg border border-amber-400 bg-amber-50 p-4 shadow-sm">
          <h2 className="text-lg font-semibold">Sign in to help</h2>
          <p className="mt-2 text-sm text-amber-900">
            Sign in with the email address the invite was sent to, then come
            back through the link in your invite email.
          </p>
          <p className="mt-3">
            <Link href="/login" className="font-semibold text-blue-700 underline">Sign in →</Link>{" "}
            <Link href="/register" className="ml-3 font-semibold text-blue-700 underline">Register →</Link>
          </p>
        </section>
      )}

      {state.kind === "error" && (
        <section className="mt-6 rounded-lg border border-red-300 bg-red-50 p-4 shadow-sm">
          <h2 className="text-lg font-semibold">This case cannot be opened</h2>
          <p className="mt-2 text-sm text-slate-700">{state.message}</p>
          <p className="mt-2 text-sm text-slate-700">
            If you were removed as a helper, the client can invite you again.
          </p>
        </section>
      )}

      {state.kind === "ready" && (
        <>
          <section aria-labelledby="status-heading" className="mt-6 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
            <h2 id="status-heading" className="text-base font-semibold">
              Case status — {state.view.statusLabel}
            </h2>
            <p className="mt-2 text-sm text-slate-700">
              <span className="font-medium">Next step: </span>
              {state.view.nextStep}
            </p>
            {state.view.forms.length > 0 && (
              <p className="mt-1 text-sm text-slate-700">
                <span className="font-medium">Forms: </span>
                {state.view.forms.join(", ")}
              </p>
            )}
            {state.view.agencyStatus && (
              <p className="mt-1 text-sm text-slate-700">
                <span className="font-medium">Agency status: </span>
                {state.view.agencyStatus.status}
                {state.view.agencyStatus.source ? ` (${state.view.agencyStatus.source})` : ""}
              </p>
            )}
            <p className="mt-2 text-sm text-slate-700">
              <span className="font-medium">Documents: </span>
              {state.view.documents.total} total · {state.view.documents.accepted} accepted ·{" "}
              {state.view.documents.underReview} under review ·{" "}
              {state.view.documents.retakeRequested} retake requested ·{" "}
              {state.view.documents.uploaded} uploaded
            </p>
          </section>

          <section aria-labelledby="checklist-heading" className="mt-4 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
            <h2 id="checklist-heading" className="text-base font-semibold">Document checklist</h2>
            {!state.view.audited && (
              <p className="mt-2 text-sm text-slate-600">
                No packet audit is recorded for this case yet — the checklist
                will appear once the preparer runs it.
              </p>
            )}
            {state.view.audited && state.view.checklist.length === 0 && (
              <p className="mt-2 text-sm text-slate-600">No checklist items recorded.</p>
            )}
            {state.view.checklist.length > 0 && (
              <ul className="mt-2 space-y-2 text-sm">
                {state.view.checklist.map((item, i) => (
                  <li key={i} className="flex items-start justify-between gap-3 rounded border border-slate-200 px-3 py-2">
                    <span>{item.label}</span>
                    <span className="shrink-0 font-medium">
                      {item.status}
                      {item.blocking ? " · blocking" : ""}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {state.view.missingDocuments.length > 0 && (
              <div className="mt-3">
                <h3 className="text-sm font-semibold">Still missing</h3>
                <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-slate-700">
                  {state.view.missingDocuments.map((title, i) => (
                    <li key={i}>{title}</li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          {state.view.canUploadDocs ? (
            <section aria-labelledby="upload-heading" className="mt-4 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
              <h2 id="upload-heading" className="text-base font-semibold">Upload a document</h2>
              <p className="mt-1 text-sm text-slate-600">
                JPG, PNG or PDF, max 10 MB. Your preparer reviews it before
                it counts as accepted.
              </p>
              <div className="mt-3 space-y-3">
                <div>
                  <label htmlFor="helper-upload-file" className="text-sm font-medium text-slate-800">File</label>
                  <input
                    id="helper-upload-file"
                    type="file"
                    accept=".jpg,.jpeg,.png,.pdf"
                    onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                    className="mt-1 block w-full text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="helper-upload-category" className="text-sm font-medium text-slate-800">Category</label>
                  <select
                    id="helper-upload-category"
                    value={vaultCategory}
                    onChange={(e) => setVaultCategory(e.target.value)}
                    className="mt-1 block rounded border border-slate-300 px-3 py-2 text-sm"
                  >
                    {VAULT_CATEGORIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                {uploadError && <p role="alert" className="text-sm text-red-700">{uploadError}</p>}
                {uploadMessage && <p role="status" className="text-sm text-green-700">{uploadMessage}</p>}
                <button
                  type="button"
                  onClick={() => void upload()}
                  disabled={uploading || !file}
                  className="rounded bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                >
                  {uploading ? "Uploading…" : "Upload"}
                </button>
              </div>
            </section>
          ) : (
            <p className="mt-4 rounded border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600">
              Uploads are turned off for you on this case — the client can
              turn them back on by inviting you again.
            </p>
          )}

          <section aria-label="What a helper never sees" className="mt-4 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="text-base font-semibold">What you never see as a helper</h2>
            <ul className="mt-2 space-y-2 text-sm text-slate-700">
              <li><span className="font-medium">Payments: </span>{state.view.invoices.reason}</li>
              <li><span className="font-medium">Messages: </span>{state.view.messages.reason}</li>
              <li><span className="font-medium">Full file: </span>{state.view.fullFile.reason}</li>
            </ul>
          </section>
        </>
      )}
    </main>
  );
}

export default function HelperCasePage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto max-w-3xl px-4 py-8">
          <p role="status" className="text-sm text-slate-600">Loading the case…</p>
        </main>
      }
    >
      <HelperCaseInner />
    </Suspense>
  );
}
