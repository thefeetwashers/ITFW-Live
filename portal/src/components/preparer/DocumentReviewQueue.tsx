// Document review queue (Dec 3, 2026 — professional dashboards).
// The REAL review tool: documents uploaded by the professional's
// clients, waiting for accept / request-retake / mark-under-review.
// Replaces the local-only example buttons in MissingItemsTracker
// (which stays on the page as the labelled template browser — this
// queue is the tool that actually changes review_status).
//
// Optional caseId prop (Dec 4, 2026 — dashboard case workspace):
// when given, the queue shows only that case's documents. Without
// it, the whole queue renders, exactly as before.
//
// Rules enforced by the server (POST /api/documents/review) and
// shown here: a law student may only mark under review (accept /
// retake need the assigned provider or an admin); a retake REQUIRES
// a short note — what is wrong (blurry, wrong document, expired)
// — written in the client's preferred language by default; a client
// never sees this queue. Brand: none — the queue shows the
// professional's own client names, not a platform brand.
"use client";

import { useCallback, useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase";
import { apiUrl } from "@/lib/apiPath";
import {
  isRetakeNoteLanguage,
  RETAKE_NOTE_LANGUAGES,
  validateRetakeNote,
  reviewStatusLabel,
  type ReviewDecision,
  type RetakeNoteLanguage,
} from "@/lib/documentReview";
import { humanDocumentTitle } from "@/lib/documentTitles";

type QueueDocument = {
  id: string;
  caseId: string;
  fileName: string;
  vaultCategory: string;
  reviewStatus: string;
  retakeNote: string | null;
  uploadedAt: string | null;
  caseForms: string[];
  caseStatus: string;
  clientName: string;
  clientPreferredLanguage: string;
};

export default function DocumentReviewQueue({ caseId }: { caseId?: string | null } = {}) {
  const [role, setRole] = useState<string>("");
  const [docs, setDocs] = useState<QueueDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [activeId, setActiveId] = useState<string | null>(null);
  const [retakeNote, setRetakeNote] = useState("");
  const [noteLanguage, setNoteLanguage] =
    useState<RetakeNoteLanguage>("en");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const sb = getSupabase();
      if (!sb) {
        setError("Supabase is not connected in this build, so the review queue cannot be read.");
        setLoading(false);
        return;
      }
      const { data } = await sb.auth.getSession();
      const token = data.session?.access_token ?? "";
      if (!token) {
        setError("Sign in first — the review queue is for signed-in professionals.");
        setLoading(false);
        return;
      }
      const [meRes, queueRes] = await Promise.all([
        fetch(apiUrl("/api/me"), { headers: { Authorization: `Bearer ${token}` } }),
        fetch(apiUrl("/api/documents/review"), {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);
      const me = await meRes.json().catch(() => ({}));
      if (me?.role) setRole(String(me.role));
      const queue = await queueRes.json().catch(() => ({}));
      if (!queueRes.ok) {
        setError(
          String(
            queue?.error ??
              "The review queue could not be loaded. Nothing was changed."
          )
        );
      } else {
        // Single-case view (Dec 4, 2026 — dashboard case workspace):
        // when a caseId is given, show only that case's documents.
        // No caseId = the whole queue, exactly as before.
        const all = Array.isArray(queue.documents) ? queue.documents : [];
        setDocs(caseId ? all.filter((d: QueueDocument) => d.caseId === caseId) : all);
      }
    } catch {
      setError("The review queue could not be loaded. Nothing was changed.");
    } finally {
      setLoading(false);
    }
  }, [caseId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function act(
    doc: QueueDocument,
    decision: ReviewDecision
  ) {
    setBusy(true);
    setNotice("");
    setError("");
    try {
      const sb = getSupabase();
      if (!sb) {
        setError("Supabase is not connected in this build, so the review cannot be saved.");
        setBusy(false);
        return;
      }
      const { data } = await sb.auth.getSession();
      const token = data.session?.access_token ?? "";
      if (!token) {
        setError("Sign in first.");
        setBusy(false);
        return;
      }
      const res = await fetch(apiUrl("/api/documents/review"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          documentId: doc.id,
          decision,
          retakeNote: decision === "retake_requested" ? retakeNote : undefined,
          noteLanguage,
        }),
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(String(out?.error ?? "The review could not be saved."));
      } else {
        const title = humanDocumentTitle({
          fileName: doc.fileName,
          clientName: doc.clientName,
          date: doc.uploadedAt,
        });
        const base =
          decision === "accepted"
            ? `Accepted — ${title} is now marked accepted.`
            : decision === "retake_requested"
              ? `Retake requested — ${doc.clientName} will be asked to upload it again: ${title}.`
              : `${title} is now marked under review.`;
        // Delivery outcome (Dec 12, 2026): the route now delivers
        // the verdict to the client's portal thread (+ the email
        // leg when email is switched on) and says so in the
        // response — show the preparer exactly what the client
        // got, honestly, instead of leaving them to assume.
        const delivery = (
          out as {
            delivery?: {
              thread?: { delivered?: boolean };
              email?: { status?: string };
            } | null;
          }
        )?.delivery;
        let deliveryNote = "";
        if (delivery) {
          const parts: string[] = [];
          parts.push(
            delivery.thread?.delivered
              ? "The verdict is in the client's portal case thread."
              : "The verdict is saved on the document, but the portal thread copy could not be stored."
          );
          if (delivery.email?.status === "sent") {
            parts.push("An email copy was sent.");
          } else if (delivery.email?.status === "failed") {
            parts.push("The email copy could not be sent.");
          } else if (delivery.email?.status === "not_configured") {
            parts.push(
              "No email copy was sent — email is not switched on yet."
            );
          }
          deliveryNote = ` ${parts.join(" ")}`;
        }
        setNotice(base + deliveryNote);
        setActiveId(null);
        setRetakeNote("");
        await load();
      }
    } catch {
      setError("The review could not be saved. Nothing was changed.");
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <section className="rounded border p-4">
        <h2 className="font-semibold">Document review queue</h2>
        <p className="text-sm text-gray-600">Loading your clients&apos; uploads…</p>
      </section>
    );
  }

  if (error && docs.length === 0) {
    return (
      <section className="rounded border p-4">
        <h2 className="font-semibold">Document review queue</h2>
        <p className="text-sm text-red-700">{error}</p>
        <button
          type="button"
          onClick={() => void load()}
          className="mt-2 rounded border px-3 py-1 text-sm"
        >
          Try again
        </button>
      </section>
    );
  }

  const isStudent = role === "law_student";

  return (
    <section className="rounded border p-4">
      <h2 className="font-semibold">Document review queue</h2>
      <p className="text-sm text-gray-600">
        {docs.length === 0
          ? "Nothing is waiting for review. When a client uploads a document for one of your cases, it appears here."
          : `${docs.length} document${docs.length === 1 ? "" : "s"} waiting for review. Accept what is good; ask for a retake (with a short note in the client's language) when it is not.`}
        {isStudent
          ? " As a supervised law student you may only mark documents under review — accept and retake need your supervisor."
          : ""}
      </p>
      {notice ? <p className="mt-2 text-sm text-green-800">{notice}</p> : null}
      {error ? <p className="mt-2 text-sm text-red-700">{error}</p> : null}
      <ul className="mt-3 space-y-3">
        {docs.map((doc) => {
          const langDefault: RetakeNoteLanguage = isRetakeNoteLanguage(
            doc.clientPreferredLanguage
          )
            ? (doc.clientPreferredLanguage as RetakeNoteLanguage)
            : "en";
          const open = activeId === doc.id;
          return (
            <li key={doc.id} className="rounded border p-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-medium">
                  {humanDocumentTitle({
                    fileName: doc.fileName,
                    clientName: doc.clientName,
                    date: doc.uploadedAt,
                  })}
                </span>
                <span className="text-sm text-gray-600">
                  {reviewStatusLabel(doc.reviewStatus)}
                </span>
              </div>
              <p className="text-xs text-gray-500">File: {doc.fileName}</p>
              <p className="text-sm text-gray-600">
                {doc.clientName} · {doc.vaultCategory || "Document"} ·{" "}
                {doc.caseForms.length > 0
                  ? doc.caseForms.join(", ")
                  : "case"}{" "}
                · {doc.caseStatus || "case"}
                {doc.uploadedAt
                  ? ` · uploaded ${new Date(doc.uploadedAt).toLocaleDateString("en-US")}`
                  : ""}
              </p>
              {doc.retakeNote ? (
                <p className="mt-1 text-sm text-amber-800">
                  Previous note: {doc.retakeNote}
                </p>
              ) : null}
              <div className="mt-2 flex flex-wrap gap-2">
                {!isStudent ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void act(doc, "accepted")}
                    className="rounded bg-green-700 px-3 py-1 text-sm text-white disabled:opacity-50"
                  >
                    Accept
                  </button>
                ) : null}
                {!isStudent ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setActiveId(open ? null : doc.id);
                      setRetakeNote("");
                      setNoteLanguage(langDefault);
                    }}
                    className="rounded border border-amber-700 px-3 py-1 text-sm text-amber-800 disabled:opacity-50"
                  >
                    Request retake…
                  </button>
                ) : null}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void act(doc, "under_review")}
                  className="rounded border px-3 py-1 text-sm disabled:opacity-50"
                >
                  Mark under review
                </button>
              </div>
              {open && !isStudent ? (
                <div className="mt-3 space-y-2">
                  <label className="block text-sm">
                    What is wrong? (required — the client reads this in
                    their language)
                    <textarea
                      value={retakeNote}
                      onChange={(e) => setRetakeNote(e.target.value)}
                      rows={3}
                      maxLength={500}
                      className="mt-1 w-full rounded border p-2"
                      placeholder="Example: The photo is blurry — please take a new photo of the whole page."
                    />
                  </label>
                  <label className="block text-sm">
                    Note language (defaults to the client&apos;s language:{" "}
                    {langDefault})
                    <select
                      value={noteLanguage}
                      onChange={(e) =>
                        setNoteLanguage(
                          isRetakeNoteLanguage(e.target.value)
                            ? (e.target.value as RetakeNoteLanguage)
                            : "en"
                        )
                      }
                      className="ml-2 rounded border p-1"
                    >
                      {RETAKE_NOTE_LANGUAGES.map((l) => (
                        <option key={l} value={l}>
                          {l === "en"
                            ? "English"
                            : l === "es"
                              ? "Español"
                              : "Kreyòl Ayisyen"}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    type="button"
                    disabled={
                      busy ||
                      !validateRetakeNote("retake_requested", retakeNote).ok
                    }
                    onClick={() => void act(doc, "retake_requested")}
                    className="rounded bg-amber-700 px-3 py-1 text-sm text-white disabled:opacity-50"
                  >
                    Send retake request
                  </button>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
