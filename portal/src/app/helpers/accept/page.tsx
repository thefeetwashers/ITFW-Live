// /helpers/accept — a helper accepts their invite.
//
// Family helper access (Dec 3, 2026 — migration 0049): the helper
// lands here from the invite email link (?token=). The page shows
// the public invite summary (who invited them, for which forms,
// when it expires — no code, no case id, no email), then:
//   * signed out → sign in (or register) with the invited email
//     first, then come back through the email link;
//   * signed in → enter the 6-digit code the client shared verbally
//     (the code is NEVER in the email) → POST /api/helpers/accept.
// On success the helper goes to their scoped case view
// (/helpers/case) — checklist, missing items and status only.
// No DOB / A-Number / SSN / passport number is asked for or shown
// anywhere on this page.
"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { getSupabase } from "@/lib/supabase";
import { apiUrl } from "@/lib/apiPath";

type InviteSummary = {
  helperName: string;
  caseForms: string[];
  inviterFirstName: string;
  expiresAt: string;
  used: boolean;
  accepted: boolean;
  revoked: boolean;
};

function AcceptView() {
  const params = useSearchParams();
  const token = params.get("token") ?? "";
  const [phase, setPhase] = useState<"loading" | "ready" | "error">("loading");
  const [invite, setInvite] = useState<InviteSummary | null>(null);
  const [loadError, setLoadError] = useState("");
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [code, setCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [acceptedCaseId, setAcceptedCaseId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (!token) {
        if (!cancelled) {
          setLoadError("This invite link is not valid.");
          setPhase("error");
        }
        return;
      }
      const sb = getSupabase();
      if (sb) {
        const { data } = await sb.auth.getSession();
        if (!cancelled) setSignedIn(Boolean(data.session?.access_token));
      } else if (!cancelled) {
        setSignedIn(false);
      }
      try {
        const res = await fetch(
          apiUrl(`/api/helpers/invite?token=${encodeURIComponent(token)}`)
        );
        const body = (await res.json()) as {
          ok?: boolean;
          error?: string;
        } & InviteSummary;
        if (cancelled) return;
        if (!res.ok || !body.ok) {
          setLoadError(body.error ?? "This invite link is not valid.");
          setPhase("error");
          return;
        }
        setInvite(body);
        setPhase("ready");
      } catch {
        if (!cancelled) {
          setLoadError("This invite could not be checked right now.");
          setPhase("error");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token]);

  async function accept() {
    setSubmitError("");
    if (!/^\d{6}$/.test(code.trim())) {
      setSubmitError("Enter the 6-digit code your client shared with you.");
      return;
    }
    const sb = getSupabase();
    const session = sb ? (await sb.auth.getSession()).data.session : null;
    const accessToken = session?.access_token;
    if (!accessToken) {
      setSubmitError("Sign in first, then enter the code.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(apiUrl("/api/helpers/accept"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ token, code: code.trim() }),
      });
      const body = (await res.json()) as {
        ok?: boolean;
        error?: string;
        caseId?: string;
      };
      if (!res.ok || !body.ok) {
        setSubmitError(body.error ?? "This invite could not be accepted right now.");
        return;
      }
      setAcceptedCaseId(body.caseId ?? "");
    } catch {
      setSubmitError("This invite could not be accepted right now.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="mx-auto max-w-xl px-4 py-8">
      <header>
        <h1 className="text-2xl font-bold">Help with an immigration case</h1>
        <p className="mt-1 text-sm text-slate-600">
          Immigration with NIPTEI · nipteiapp@gmail.com · (772) 971-6129 —
          clerical / educational help only; not a law firm, not affiliated
          with USCIS, no approval guarantee.
        </p>
      </header>

      {phase === "loading" && (
        <p role="status" className="mt-6 text-sm text-slate-600">
          Checking your invite…
        </p>
      )}

      {phase === "error" && (
        <section
          aria-labelledby="invalid-heading"
          className="mt-6 rounded-lg border border-red-300 bg-red-50 p-4 shadow-sm"
        >
          <h2 id="invalid-heading" className="text-lg font-semibold">
            This invite cannot be used
          </h2>
          <p className="mt-2 text-sm text-slate-700">{loadError}</p>
          <p className="mt-2 text-sm text-slate-700">
            Ask the client to invite you again — a new invite takes seconds.
          </p>
        </section>
      )}

      {phase === "ready" && invite && !acceptedCaseId && (
        <section
          aria-labelledby="invite-heading"
          className="mt-6 rounded-lg border border-slate-200 bg-white p-4 shadow-sm"
        >
          <h2 id="invite-heading" className="text-lg font-semibold">
            {invite.inviterFirstName} invited you to help
            {invite.helperName ? ` ${invite.helperName}` : ""}
          </h2>
          <p className="mt-2 text-sm text-slate-700">
            {invite.caseForms.length > 0
              ? `Case: ${invite.caseForms.join(", ")}.`
              : "Immigration case."}{" "}
            As a helper you can see the document checklist and what is
            missing, upload documents, and read the case status. You cannot
            see payment details, messages, or the full file, and you cannot
            sign or submit anything.
          </p>
          {invite.revoked && (
            <p role="alert" className="mt-3 rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-900">
              This invite was removed by the client. Ask the client to invite
              you again.
            </p>
          )}
          {invite.used && invite.accepted && !invite.revoked && (
            <p className="mt-3 rounded border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
              This invite was already accepted. Sign in with the same account
              and enter the code again to open the case.
            </p>
          )}
          <p className="mt-2 text-xs text-slate-500">
            Expires {invite.expiresAt ? invite.expiresAt.slice(0, 10) : "soon"}.
          </p>

          {signedIn === false && (
            <div className="mt-4 rounded border border-amber-400 bg-amber-50 p-3 text-sm text-amber-900">
              <p className="font-medium">
                Sign in first — with the email address this invite was sent to.
              </p>
              <p className="mt-1">
                After you sign in, come back through the link in your invite
                email and enter the 6-digit code.
              </p>
              <p className="mt-3">
                <Link href="/login" className="font-semibold text-blue-700 underline">
                  Sign in →
                </Link>{" "}
                <Link href="/register" className="ml-3 font-semibold text-blue-700 underline">
                  Register →
                </Link>
              </p>
            </div>
          )}

          {signedIn === true && !invite.revoked && (
            <div className="mt-4">
              <label htmlFor="invite-code" className="text-sm font-medium text-slate-800">
                6-digit code — the one your client shared with you
              </label>
              <input
                id="invite-code"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/[^0-9]/g, "").slice(0, 6))}
                placeholder="123456"
                className="mt-1 w-40 rounded border border-slate-300 px-3 py-2 text-lg tracking-widest"
              />
              {submitError && (
                <p role="alert" className="mt-2 text-sm text-red-700">{submitError}</p>
              )}
              <div className="mt-3">
                <button
                  type="button"
                  onClick={() => void accept()}
                  disabled={submitting}
                  className="rounded bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                >
                  {submitting ? "Accepting…" : "Accept and open the case"}
                </button>
              </div>
              <p className="mt-2 text-xs text-slate-500">
                Three wrong codes lock this invite — then the client invites
                you again.
              </p>
            </div>
          )}
        </section>
      )}

      {acceptedCaseId && (
        <section
          aria-labelledby="accepted-heading"
          className="mt-6 rounded-lg border border-green-300 bg-green-50 p-4 shadow-sm"
        >
          <h2 id="accepted-heading" className="text-lg font-semibold">
            You are now helping with this case
          </h2>
          <p className="mt-2 text-sm text-slate-700">
            You can see the checklist and what is missing, upload documents,
            and read the case status.
          </p>
          <p className="mt-3">
            <Link
              href={`/helpers/case?caseId=${encodeURIComponent(acceptedCaseId)}`}
              className="inline-block rounded bg-slate-900 px-4 py-2 text-sm font-semibold text-white"
            >
              Open the case →
            </Link>
          </p>
        </section>
      )}
    </main>
  );
}

export default function HelperAcceptPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto max-w-xl px-4 py-8">
          <p role="status" className="text-sm text-slate-600">
            Checking your invite…
          </p>
        </main>
      }
    >
      <AcceptView />
    </Suspense>
  );
}
