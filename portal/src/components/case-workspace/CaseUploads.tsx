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
import {
  PORTAL_COPY,
  docStatusLabel,
  type PortalCopy,
} from "@/lib/portalCopy";
import { usePortalLang } from "@/components/portal/usePortalLang";
import PhotoCoach from "./PhotoCoach";
import type { PhotoAnalysis } from "@/lib/photoCoach";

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

// The review-state words live in lib/portalCopy (docStatusLabel)
// so the vault, the workspace counts and the checklist states
// say the same word for the same state in the reader's language
// (Dec 12, 2026, portal i18n framework).
function statusLabel(copy: PortalCopy, status: string): string {
  return docStatusLabel(copy, status);
}

export default function CaseUploads({
  caseId,
  photoCoach = false,
}: {
  caseId: string;
  /** Photo Coach (Dec 12, 2026): the in-browser readability nudge.
   *  The workspace passes this ONLY for the client viewer — the
   *  coach is a client aid; professional-side uploads are not
   *  coached. Default off, so every other mount is unchanged. */
  photoCoach?: boolean;
}) {
  const lang = usePortalLang();
  const copy = PORTAL_COPY[lang];
  const [docs, setDocs] = useState<VaultDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [category, setCategory] = useState<string>(VAULT_CATEGORIES[0]);
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [coachAnalysis, setCoachAnalysis] = useState<PhotoAnalysis | null>(null);
  const [coachBypass, setCoachBypass] = useState(false);
  const [nudgeOpen, setNudgeOpen] = useState(false);
  const [fileInputKey, setFileInputKey] = useState(0);
  const [language, setLanguage] = useState("en");

  // The client's own language for the coach's copy (the
  // PortalHomeHeader pattern: /api/me preferredLanguage; English
  // stands if anything fails).
  useEffect(() => {
    if (!photoCoach) return;
    void (async () => {
      try {
        const sb = getSupabase();
        if (!sb) return;
        const { data } = await sb.auth.getSession();
        const token = data.session?.access_token;
        if (!token) return;
        const res = await fetch(apiUrl("/api/me"), {
          headers: { Authorization: `Bearer ${token}` },
        });
        const out = (await res.json().catch(() => ({}))) as {
          preferredLanguage?: unknown;
        };
        if (res.ok && typeof out?.preferredLanguage === "string") {
          setLanguage(out.preferredLanguage);
        }
      } catch {
        // English stands — the coach still works.
      }
    })();
  }, [photoCoach]);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const sb = getSupabase();
      if (!sb) {
        setError(copy.uploads.vaultNotConnected);
        setLoading(false);
        return;
      }
      const { data } = await sb.auth.getSession();
      const token = data.session?.access_token ?? "";
      if (!token) {
        setError(copy.uploads.signInVault);
        setLoading(false);
        return;
      }
      const res = await fetch(apiUrl(`/api/cases/${caseId}/documents`), {
        headers: { Authorization: `Bearer ${token}` },
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(String(out?.error ?? copy.uploads.vaultCouldNotRead));
        setLoading(false);
        return;
      }
      setDocs(Array.isArray(out.documents) ? (out.documents as VaultDocument[]) : []);
    } catch {
      setError(copy.uploads.vaultCouldNotReadRetry);
    } finally {
      setLoading(false);
    }
  }, [caseId, copy]);

  useEffect(() => {
    void load();
  }, [load]);

  async function upload(sendAnyway = false) {
    if (!file) {
      setError(copy.uploads.chooseFileFirst);
      return;
    }
    // Photo Coach gate (client mounts only): a flagged photo opens
    // the nudge — retake, or send anyway — before anything uploads.
    // "Send it anyway" calls upload(true). The coach never blocks:
    // an unchecked or readable photo goes straight through.
    if (
      photoCoach &&
      !sendAnyway &&
      !coachBypass &&
      coachAnalysis &&
      !coachAnalysis.readable
    ) {
      setNudgeOpen(true);
      return;
    }
    setNudgeOpen(false);
    setUploading(true);
    setError("");
    setNotice("");
    try {
      const sb = getSupabase();
      const { data } = (await sb?.auth.getSession()) ?? { data: null };
      const token = data?.session?.access_token ?? "";
      if (!token) {
        setError(copy.uploads.uploadSignIn);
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
        setError(String(out?.error ?? copy.uploads.uploadFailed));
        setUploading(false);
        return;
      }
      setNotice(
        copy.uploads.uploadedNotice.replace(
          "{name}",
          String(out?.fileName ?? file.name)
        )
      );
      setFile(null);
      setCoachAnalysis(null);
      setCoachBypass(false);
      setNudgeOpen(false);
      setFileInputKey((k) => k + 1);
      await load();
    } catch {
      setError(copy.uploads.uploadFailedRetry);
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
        {copy.uploads.heading}
      </h2>
      <p className="mt-1 text-sm text-slate-600">
        {copy.uploads.intro}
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
        <p className="mt-3 text-sm text-slate-500">{copy.uploads.loadingVault}</p>
      ) : docs.length === 0 ? (
        <p className="mt-3 text-sm text-slate-600">
          {copy.uploads.emptyVault}
        </p>
      ) : (
        <ul className="mt-3 space-y-2">
          {docs.map((d) => (
            <li key={d.id} className="rounded border border-slate-200 px-3 py-2 text-sm">
              <p className="font-medium">{d.fileName}</p>
              <p className="text-xs text-slate-500">
                {d.vaultCategory}
                {d.uploadedByRole ? ` · ${copy.uploads.uploadedBy} ${d.uploadedByRole}` : ""}
                {d.uploadedAt ? ` · ${new Date(d.uploadedAt).toLocaleDateString()}` : ""}
              </p>
              <p className="mt-1 text-sm font-semibold">{statusLabel(copy, d.reviewStatus)}</p>
              {d.reviewStatus === "retake_requested" && d.retakeNote ? (
                <p className="mt-1 text-sm text-amber-800">{copy.uploads.whatIsWrong} {d.retakeNote}</p>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-4 space-y-2 rounded border border-slate-200 p-3">
        <p className="text-sm font-semibold">{copy.uploads.uploadTitle}</p>
        <label className="block text-sm">
          <span>{copy.uploads.category}</span>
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
          <span>{copy.uploads.fileLabel}</span>
          <input
            key={fileInputKey}
            type="file"
            accept="image/jpeg,image/png,application/pdf"
            onChange={(e) => {
              setFile(e.target.files?.[0] ?? null);
              setCoachAnalysis(null);
              setCoachBypass(false);
              setNudgeOpen(false);
            }}
            className="mt-1 block w-full text-sm"
          />
        </label>
        {photoCoach ? (
          <PhotoCoach
            file={file}
            language={language}
            nudgeOpen={nudgeOpen}
            onResult={setCoachAnalysis}
            onRetake={() => {
              setFile(null);
              setCoachAnalysis(null);
              setCoachBypass(false);
              setNudgeOpen(false);
              setFileInputKey((k) => k + 1);
            }}
            onSendAnyway={() => {
              setCoachBypass(true);
              setNudgeOpen(false);
              void upload(true);
            }}
          />
        ) : null}
        <button
          type="button"
          disabled={!file || uploading}
          onClick={() => void upload()}
          className="rounded bg-slate-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
        >
          {uploading ? copy.uploads.uploading : copy.uploads.uploadButton}
        </button>
      </div>
    </section>
  );
}
