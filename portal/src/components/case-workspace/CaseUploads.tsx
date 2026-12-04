// Case uploads — Document Vault for ONE case (Dec 4, 2026 —
// dashboard single-case flow).
//
// Lists the case's real vault documents (GET
// /api/cases/[id]/documents) with their review status, and uploads
// a new file through the existing POST /api/documents/upload
// (JPEG / PNG / PDF, max 10 MB, into the private `vault` bucket).
// The professional sees what the client uploaded; the client sees
// their own uploads and the review status on each. A document
// whose review was refused (retake requested) shows the retake
// note, so the client knows what is wrong.
//
// No example data anywhere here: an empty vault says so plainly.
// The upload is role-gated server-side by the upload route (the
// caller must participate in the case); this component only
// renders what the list route returns.
"use client";

import { useCallback, useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase";
import { apiUrl } from "@/lib/apiPath";

const VAULT_CATEGORIES = [
  "Identity",
  "Relationship Proof",
  "Financial/Tax",
  "Medical/Police",
  "USCIS Notices",
] as const;

type VaultDocument = {
  id: string;
  fileName: string;
  vaultCategory: string;
  reviewStatus: string;
  retakeNote: string | null;
  uploadedAt: string | null;
  uploadedByRole: string | null;
};

function statusLabel(status: string): string {
  if (status === "accepted") return "Accepted";
  if (status === "under_review") return "Under review";
  if (status === "retake_requested") return "Retake requested";
  return "Uploaded — waiting for review";
}

export default function CaseUploads({ caseId }: { caseId: string }) {
  const [docs, setDocs] = useState<VaultDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [category, setCategory] = useState<string>(VAULT_CATEGORIES[0]);
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const sb = getSupabase();
      if (!sb) {
        setError("Supabase is not connected in this build, so the vault cannot be read.");
        setLoading(false);
        return;
      }
      const { data } = await sb.auth.getSession();
      const token = data.session?.access_token ?? "";
      if (!token) {
        setError("Sign in first — the vault is for signed-in participants in this case.");
        setLoading(false);
        return;
      }
      const res = await fetch(apiUrl(`/api/cases/${caseId}/documents`), {
        headers: { Authorization: `Bearer ${token}` },
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(String(out?.error ?? "The vault could not be read."));
        setLoading(false);
        return;
      }
      setDocs(Array.isArray(out.documents) ? (out.documents as VaultDocument[]) : []);
    } catch {
      setError("The vault could not be read. Try again.");
    } finally {
      setLoading(false);
    }
  }, [caseId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function upload() {
    if (!file) {
      setError("Choose a file to upload first.");
      return;
    }
    setUploading(true);
    setError("");
    setNotice("");
    try {
      const sb = getSupabase();
      const { data } = (await sb?.auth.getSession()) ?? { data: null };
      const token = data?.session?.access_token ?? "";
      if (!token) {
        setError("Sign in first — your login could not be verified, so nothing was uploaded.");
        setUploading(false);
        return;
      }
      const form = new FormData();
      form.append("file", file);
      form.append("caseId", caseId);
      form.append("vaultCategory", category);
      const res = await fetch(apiUrl("/api/documents/upload"), {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: form,
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(String(out?.error ?? "That file could not be uploaded."));
        setUploading(false);
        return;
      }
      setNotice(`Uploaded ${String(out?.fileName ?? file.name)} — waiting for review.`);
      setFile(null);
      await load();
    } catch {
      setError("That file could not be uploaded. Try again.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <section
      aria-labelledby="case-uploads-heading"
      className="rounded-lg border border-slate-300 bg-white p-4 shadow-sm"
    >
      <h2 id="case-uploads-heading" className="text-lg font-semibold">
        Client uploads — Document Vault
      </h2>
      <p className="mt-1 text-sm text-slate-600">
        Files go to the private vault (JPEG, PNG, or PDF, max 10 MB). The professional reviews
        each one — accepted, under review, or retake requested with a note saying what is wrong.
      </p>
      {notice ? (
        <p className="mt-2 rounded border border-green-300 bg-green-50 px-3 py-2 text-sm text-green-900">
          {notice}
        </p>
      ) : null}
      {error ? (
        <p className="mt-2 rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-900">
          {error}
        </p>
      ) : null}
      {loading ? (
        <p className="mt-3 text-sm text-slate-500">Loading the vault…</p>
      ) : docs.length === 0 ? (
        <p className="mt-3 text-sm text-slate-600">
          No documents uploaded for this case yet — upload the first one below.
        </p>
      ) : (
        <ul className="mt-3 space-y-2">
          {docs.map((d) => (
            <li key={d.id} className="rounded border border-slate-200 px-3 py-2 text-sm">
              <p className="font-medium">{d.fileName}</p>
              <p className="text-xs text-slate-500">
                {d.vaultCategory}
                {d.uploadedByRole ? ` · uploaded by ${d.uploadedByRole}` : ""}
                {d.uploadedAt ? ` · ${new Date(d.uploadedAt).toLocaleDateString()}` : ""}
              </p>
              <p className="mt-1 text-sm font-semibold">{statusLabel(d.reviewStatus)}</p>
              {d.reviewStatus === "retake_requested" && d.retakeNote ? (
                <p className="mt-1 text-sm text-amber-800">What is wrong: {d.retakeNote}</p>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-4 space-y-2 rounded border border-slate-200 p-3">
        <p className="text-sm font-semibold">Upload a document to this case</p>
        <label className="block text-sm">
          <span>Category</span>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="mt-1 w-full max-w-sm rounded border border-slate-300 bg-white px-2 py-1"
          >
            {VAULT_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          <span>File (JPEG, PNG, or PDF — max 10 MB)</span>
          <input
            type="file"
            accept="image/jpeg,image/png,application/pdf"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            className="mt-1 block w-full text-sm"
          />
        </label>
        <button
          type="button"
          disabled={!file || uploading}
          onClick={() => void upload()}
          className="rounded bg-slate-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
        >
          {uploading ? "Uploading…" : "Upload to this case"}
        </button>
      </div>
    </section>
  );
}
