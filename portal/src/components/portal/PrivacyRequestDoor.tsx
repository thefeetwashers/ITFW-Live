// Privacy Request Door (Dec 12, 2026 — Expert Additions Round 2,
// item 5). The client's own surface for src/lib/privacyRequests.ts:
// ask for a copy of your file, or ask for your account and file to
// be deleted — and read the founder's answer on the same page.
//
// Honest states only: the page renders what GET
// /api/privacy-requests returns for THIS client; a submit that the
// storage cannot record (migration 0065 not run yet) shows the
// route's plain 503 words — never a fake "recorded". Nothing on
// this page deletes anything; the copy says a person decides, and
// says the legal-hold limit out loud (some records must be kept by
// law, and the answer will name them).
//
// Copy: the client's own language (EN/ES/HT from /api/me, the
// PortalHomeHeader pattern); the strings live in
// src/lib/privacyRequests.ts under the codebase's translation
// precedent, and the ES/HT renderings carry the pending-review
// note that lib provides.
"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { getSupabase } from "@/lib/supabase";
import { apiUrl } from "@/lib/apiPath";
import {
  privacyDoorCopy,
  type PrivacyRequestRow,
  type PrivacyRequestType,
} from "@/lib/privacyRequests";

type LoadState =
  | { kind: "loading" }
  | { kind: "signed_out" }
  | { kind: "error"; message: string }
  | { kind: "ready"; requests: PrivacyRequestRow[] };

export default function PrivacyRequestDoor() {
  const [load, setLoad] = useState<LoadState>({ kind: "loading" });
  const [language, setLanguage] = useState("en");
  const [token, setToken] = useState("");
  const [type, setType] = useState<PrivacyRequestType>("copy");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState("");
  const [received, setReceived] = useState(false);
  const copy = privacyDoorCopy(language);

  const loadRequests = useCallback(async (bearer: string) => {
    const res = await fetch(apiUrl("/api/privacy-requests"), {
      headers: { Authorization: `Bearer ${bearer}` },
    });
    const out = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      requests?: PrivacyRequestRow[];
      error?: string;
    };
    if (!res.ok || !out.ok) {
      // A 503 here means the storage is not switched on yet — the
      // door still renders its explanations and the submit will
      // carry the same honest words. Show an empty list, not an
      // error wall.
      if (res.status === 503) {
        setLoad({ kind: "ready", requests: [] });
        return;
      }
      setLoad({
        kind: "error",
        message: out.error ?? "Your requests could not be read.",
      });
      return;
    }
    setLoad({ kind: "ready", requests: out.requests ?? [] });
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const sb = getSupabase();
      if (!sb) {
        if (!cancelled)
          setLoad({
            kind: "error",
            message:
              "Supabase is not connected in this build, so this door cannot open.",
          });
        return;
      }
      const { data } = await sb.auth.getSession();
      const bearer = data.session?.access_token ?? "";
      if (!bearer) {
        if (!cancelled) setLoad({ kind: "signed_out" });
        return;
      }
      if (cancelled) return;
      setToken(bearer);
      try {
        const meRes = await fetch(apiUrl("/api/me"), {
          headers: { Authorization: `Bearer ${bearer}` },
        });
        const me = (await meRes.json().catch(() => ({}))) as {
          preferredLanguage?: unknown;
        };
        if (!cancelled && meRes.ok && typeof me?.preferredLanguage === "string") {
          setLanguage(me.preferredLanguage);
        }
      } catch {
        // English stands.
      }
      if (!cancelled) await loadRequests(bearer);
    })();
    return () => {
      cancelled = true;
    };
  }, [loadRequests]);

  async function submit() {
    setBusy(true);
    setFormError("");
    setReceived(false);
    try {
      const res = await fetch(apiUrl("/api/privacy-requests"), {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ requestType: type, note }),
      });
      const out = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };
      if (!res.ok || !out.ok) {
        setFormError(out.error ?? "Your request could not be recorded.");
        return;
      }
      setReceived(true);
      setNote("");
      await loadRequests(token);
    } catch {
      setFormError("Your request could not be recorded — try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-2xl px-4 py-8">
      <h1 className="text-2xl font-bold text-slate-900">{copy.title}</h1>
      <p className="mt-2 text-sm text-slate-700">{copy.intro}</p>
      {copy.translationNote ? (
        <p className="mt-1 text-xs text-slate-500">{copy.translationNote}</p>
      ) : null}

      {load.kind === "loading" && (
        <p className="mt-4 text-sm text-slate-500">…</p>
      )}

      {load.kind === "signed_out" && (
        <p className="mt-4 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {copy.signInFirst}{" "}
          <Link href="/login" className="font-semibold text-blue-700 underline">
            Go to Login →
          </Link>
        </p>
      )}

      {load.kind === "error" && (
        <p className="mt-4 rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-900">
          {load.message}
        </p>
      )}

      {load.kind === "ready" && (
        <>
          <section
            aria-label={copy.title}
            className="mt-6 rounded-lg border border-slate-300 bg-white p-5"
          >
            <div className="space-y-3">
              <label className="block rounded border border-slate-200 p-3">
                <span className="flex items-start gap-2">
                  <input
                    type="radio"
                    name="privacy-request-type"
                    checked={type === "copy"}
                    onChange={() => setType("copy")}
                    className="mt-1"
                  />
                  <span>
                    <span className="block text-sm font-semibold text-slate-900">
                      {copy.copyTitle}
                    </span>
                    <span className="mt-0.5 block text-sm text-slate-600">
                      {copy.copyBody}
                    </span>
                  </span>
                </span>
              </label>
              <label className="block rounded border border-slate-200 p-3">
                <span className="flex items-start gap-2">
                  <input
                    type="radio"
                    name="privacy-request-type"
                    checked={type === "deletion"}
                    onChange={() => setType("deletion")}
                    className="mt-1"
                  />
                  <span>
                    <span className="block text-sm font-semibold text-slate-900">
                      {copy.deletionTitle}
                    </span>
                    <span className="mt-0.5 block text-sm text-slate-600">
                      {copy.deletionBody}
                    </span>
                  </span>
                </span>
              </label>
            </div>

            <p className="mt-4 rounded border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
              {copy.legalHold}
            </p>

            <label className="mt-4 block text-sm font-medium text-slate-700">
              {copy.noteLabel}
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                rows={3}
                maxLength={2000}
                className="mt-1 w-full rounded border border-slate-300 bg-white px-3 py-2 text-sm"
              />
            </label>

            {formError ? (
              <p className="mt-3 rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-900">
                {formError}
              </p>
            ) : null}
            {received ? (
              <p className="mt-3 rounded border border-green-300 bg-green-50 px-3 py-2 text-sm text-green-900">
                {copy.receivedLine}
              </p>
            ) : null}

            <button
              type="button"
              disabled={busy}
              onClick={() => void submit()}
              className="mt-4 rounded bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
            >
              {busy ? copy.submitting : copy.submit}
            </button>
          </section>

          <section aria-label={copy.yourRequests} className="mt-8">
            <h2 className="text-lg font-semibold text-slate-900">
              {copy.yourRequests}
            </h2>
            {load.requests.length === 0 ? (
              <p className="mt-2 text-sm text-slate-600">{copy.empty}</p>
            ) : (
              <ul className="mt-3 space-y-3">
                {load.requests.map((r) => (
                  <li
                    key={r.id}
                    className="rounded-lg border border-slate-200 bg-white p-4 text-sm"
                  >
                    <p className="font-semibold text-slate-900">
                      {r.requestType === "deletion"
                        ? copy.deletionTitle
                        : copy.copyTitle}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {new Date(r.createdAt).toLocaleDateString()} ·{" "}
                      {r.status === "answered"
                        ? copy.statusAnswered
                        : copy.statusReceived}
                    </p>
                    {r.note ? (
                      <p className="mt-2 text-slate-700">{r.note}</p>
                    ) : null}
                    {r.status === "answered" && r.responseNote ? (
                      <div className="mt-3 rounded border border-slate-200 bg-slate-50 px-3 py-2">
                        <p className="font-medium text-slate-900">
                          {copy.answerLabel}
                        </p>
                        <p className="mt-1 text-slate-700">{r.responseNote}</p>
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}

      <p className="mt-8 text-sm">
        <Link href="/portal" className="text-blue-600 underline">
          ← Back to your portal
        </Link>
      </p>
    </main>
  );
}
