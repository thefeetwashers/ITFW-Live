// /staff/accept — a staff member accepts their shop seat.
//
// Shop staff seat (Dec 12, 2026 — migration 0064,
// src/lib/staffSeat.ts), mirroring /helpers/accept (the 0049
// pattern): the staff member lands here from the invite email
// link (?token=). The page shows the public invite summary (who
// invited them, when it expires — never the code), then:
//   * signed out → register FREE as a client first (or sign in)
//     with the invited email address, then come back through the
//     email link;
//   * signed in → enter the 6-digit code the shop owner shared
//     verbally (the code is NEVER in the email) →
//     POST /api/staff-seat/accept.
// On accept the account's role becomes 'staff' and they land on
// /staff-dashboard — their shop's cases, documents and messages,
// under the owner's name. Staff never see billing, prices, or
// the shop's verification, and cannot sign or file anything.
// No DOB / A-Number / SSN / passport number is asked for or shown
// anywhere on this page.
"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { getSupabase } from "@/lib/supabase";
import { apiUrl, appPath } from "@/lib/apiPath";

type InviteSummary = {
  invitedName: string;
  invitedEmail: string;
  ownerFirstName: string;
  ownerRole: string;
  status: string;
  expired: boolean;
  expiresAt: string;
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
  const [accepted, setAccepted] = useState(false);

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
          apiUrl(`/api/staff-seat/accept?token=${encodeURIComponent(token)}`)
        );
        const body = (await res.json()) as {
          ok?: boolean;
          error?: string;
          invite?: InviteSummary;
        };
        if (cancelled) return;
        if (!res.ok || !body.ok || !body.invite) {
          setLoadError(body.error ?? "This invite link is not valid.");
          setPhase("error");
          return;
        }
        setInvite(body.invite);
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
      setSubmitError("Enter the 6-digit code your shop owner shared with you.");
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
      const res = await fetch(apiUrl("/api/staff-seat/accept"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ token, code: code.trim() }),
      });
      const body = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !body.ok) {
        setSubmitError(body.error ?? "This invite could not be accepted right now.");
        return;
      }
      setAccepted(true);
    } catch {
      setSubmitError("This invite could not be accepted right now.");
    } finally {
      setSubmitting(false);
    }
  }

  const officeWord = invite?.ownerRole === "attorney" ? "office" : "shop";
  const revoked = invite?.status === "revoked";
  const alreadyAccepted = invite?.status === "accepted";
  const unusable = revoked || (invite?.expired && !alreadyAccepted);

  return (
    <main className="mx-auto max-w-xl px-4 py-8 cmd-scope rounded-2xl shadow-cmd">
      <header>
        <h1 className="text-2xl font-bold">Work as staff in a shop</h1>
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
            Ask your shop to invite you again — a new invite takes seconds.
          </p>
        </section>
      )}

      {phase === "ready" && invite && !accepted && (
        <section
          aria-labelledby="invite-heading"
          className="mt-6 rounded-lg border border-slate-200 bg-white p-4 shadow-sm"
        >
          <h2 id="invite-heading" className="text-lg font-semibold">
            {invite.ownerFirstName} invited you to work in their {officeWord}
            {invite.invitedName ? `, ${invite.invitedName}` : ""}
          </h2>
          <p className="mt-2 text-sm text-slate-700">
            As staff you can see and work the shop&apos;s cases, documents
            and messages, and write the shop&apos;s case notes — under{" "}
            {invite.ownerFirstName}&apos;s name and responsibility. You
            cannot see or change billing, prices, or the shop&apos;s
            verification, and you cannot sign or file anything.
          </p>
          {revoked && (
            <p role="alert" className="mt-3 rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-900">
              This invite was removed by the shop. Ask them to invite you
              again.
            </p>
          )}
          {invite.expired && !alreadyAccepted && !revoked && (
            <p role="alert" className="mt-3 rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-900">
              This invite expired. Ask your shop to send a new one.
            </p>
          )}
          {alreadyAccepted && (
            <p className="mt-3 rounded border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
              This seat was already accepted. If it was you, sign in with
              the same account and enter the code again to continue to
              your staff dashboard.
            </p>
          )}
          <p className="mt-2 text-xs text-slate-500">
            Expires {invite.expiresAt ? invite.expiresAt.slice(0, 10) : "soon"}.
          </p>

          {signedIn === false && !unusable && (
            <div className="mt-4 rounded border border-amber-400 bg-amber-50 p-3 text-sm text-amber-900">
              <p className="font-medium">
                New here? Register free as a client first — with the email
                address this invite was sent to ({invite.invitedEmail}).
                Already have an account? Sign in with that email.
              </p>
              <p className="mt-1">
                After you register or sign in, come back through the link
                in your invite email and enter the 6-digit code.
              </p>
              <p className="mt-3">
                <Link href="/register" className="font-semibold text-blue-700 underline">
                  Register free →
                </Link>{" "}
                <Link href="/login" className="ml-3 font-semibold text-blue-700 underline">
                  Sign in →
                </Link>
              </p>
            </div>
          )}

          {signedIn === true && !unusable && (
            <div className="mt-4">
              <label htmlFor="invite-code" className="text-sm font-medium text-slate-800">
                6-digit code — the one your shop owner shared with you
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
                  {submitting ? "Accepting…" : "Accept and open my staff dashboard"}
                </button>
              </div>
              <p className="mt-2 text-xs text-slate-500">
                Three wrong codes lock this invite — then your shop invites
                you again.
              </p>
            </div>
          )}
        </section>
      )}

      {accepted && (
        <section
          aria-labelledby="accepted-heading"
          className="mt-6 rounded-lg border border-green-300 bg-green-50 p-4 shadow-sm"
        >
          <h2 id="accepted-heading" className="text-lg font-semibold">
            You are now staff in {invite?.ownerFirstName ?? "your shop"}&apos;s{" "}
            {officeWord}
          </h2>
          <p className="mt-2 text-sm text-slate-700">
            You can see the shop&apos;s cases, documents and messages, and
            work them under the owner&apos;s name. Billing, prices and
            verification stay with the owner.
          </p>
          <p className="mt-3">
            <a
              href={appPath("/staff-dashboard")}
              className="inline-block rounded bg-slate-900 px-4 py-2 text-sm font-semibold text-white"
            >
              Open my staff dashboard →
            </a>
          </p>
        </section>
      )}
    </main>
  );
}

export default function StaffAcceptPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto max-w-xl px-4 py-8 cmd-scope rounded-2xl shadow-cmd">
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
