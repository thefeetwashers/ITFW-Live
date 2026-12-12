// Staff seat panel — mounted on the preparer and attorney
// dashboards (Dec 12, 2026, migration 0064, src/lib/staffSeat.ts).
//
// The founder's Dec 12, 2026 rulings, in the owner's own words on
// the surface where they act: the $49 Preparer rent and the $99
// Attorney rent each include ONE staff seat; a second seat is not
// sold (the limit line shows exactly where a second invite would
// go). The panel reads GET /api/staff-seat, invites with POST
// (the 6-digit code comes back ONCE, here, for the owner to share
// verbally — it is never emailed and never shown again), and
// revokes with DELETE. Every gate is server-side; this panel only
// renders the server's decision.
"use client";

import { useCallback, useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase";
import { apiUrl } from "@/lib/apiPath";
import { STAFF_SEAT_LIMIT_LINE } from "@/lib/staffSeat";

interface SeatState {
  id: string;
  status: "invited" | "accepted" | "revoked";
  invitedName: string;
  invitedEmail: string;
  staffAccountId: string | null;
  expiresAt: string;
  acceptedAt: string | null;
  createdAt: string;
}

interface SeatResponse {
  ok: boolean;
  mode?: string;
  plan?: string | null;
  entitled?: boolean;
  seatLine?: string | null;
  decision?: { allowed: boolean; reason: string; plan: string | null };
  seat?: SeatState | null;
  seatOccupied?: boolean;
  error?: string;
}

async function bearerToken(): Promise<string | null> {
  const sb = getSupabase();
  if (!sb) return null;
  const { data } = await sb.auth.getSession();
  return data.session?.access_token ?? null;
}

export default function StaffSeatPanel() {
  const [state, setState] = useState<
    | { kind: "loading" }
    | { kind: "signed_out" }
    | { kind: "error"; message: string }
    | { kind: "ready"; data: SeatResponse }
  >({ kind: "loading" });
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const [inviteResult, setInviteResult] = useState<{
    code: string;
    acceptLink: string;
    expiresAt: string;
    emailSent: boolean;
    emailNote: string | null;
    staffName: string;
  } | null>(null);

  const load = useCallback(async () => {
    const token = await bearerToken();
    if (!token) {
      setState({ kind: "signed_out" });
      return;
    }
    try {
      const res = await fetch(apiUrl("/api/staff-seat"), {
        headers: { Authorization: `Bearer ${token}` },
      });
      const body = (await res.json()) as SeatResponse;
      if (!res.ok || !body.ok) {
        setState({
          kind: "error",
          message: body.error ?? "Your staff seat could not be read.",
        });
        return;
      }
      setState({ kind: "ready", data: body });
    } catch {
      setState({ kind: "error", message: "Your staff seat could not be read." });
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function invite() {
    setActionError("");
    const token = await bearerToken();
    if (!token) {
      setActionError("Sign in first.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(apiUrl("/api/staff-seat"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ name: name.trim(), email: email.trim() }),
      });
      const body = (await res.json()) as {
        ok?: boolean;
        error?: string;
        code?: string;
        acceptLink?: string;
        expiresAt?: string;
        emailSent?: boolean;
        emailNote?: string | null;
      };
      if (!res.ok || !body.ok) {
        setActionError(body.error ?? "The invite could not be sent.");
        return;
      }
      setInviteResult({
        code: body.code ?? "",
        acceptLink: body.acceptLink ?? "",
        expiresAt: body.expiresAt ?? "",
        emailSent: body.emailSent === true,
        emailNote: body.emailNote ?? null,
        staffName: name.trim(),
      });
      setName("");
      setEmail("");
      await load();
    } catch {
      setActionError("The invite could not be sent.");
    } finally {
      setBusy(false);
    }
  }

  async function revoke() {
    setActionError("");
    const token = await bearerToken();
    if (!token) {
      setActionError("Sign in first.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(apiUrl("/api/staff-seat"), {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      const body = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !body.ok) {
        setActionError(body.error ?? "The staff seat could not be removed.");
        return;
      }
      setInviteResult(null);
      await load();
    } catch {
      setActionError("The staff seat could not be removed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      aria-labelledby="staff-seat-heading"
      className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm"
    >
      <h2 id="staff-seat-heading" className="text-lg font-semibold">
        Your staff seat
      </h2>

      {state.kind === "loading" && (
        <p role="status" className="mt-2 text-sm text-slate-600">
          Reading your staff seat…
        </p>
      )}
      {state.kind === "signed_out" && (
        <p className="mt-2 text-sm text-slate-600">
          Sign in to see your staff seat.
        </p>
      )}
      {state.kind === "error" && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {state.message}
        </p>
      )}

      {state.kind === "ready" && (
        <div className="mt-2">
          {state.data.seatLine && (
            <p className="text-sm font-medium text-blue-700">
              {state.data.seatLine}
            </p>
          )}
          {!state.data.entitled && state.data.decision && (
            <p className="mt-2 text-sm text-slate-600">
              {state.data.decision.reason}
            </p>
          )}

          {state.data.entitled &&
            state.data.seat &&
            state.data.seat.status === "accepted" && (
              <div className="mt-3 rounded border border-slate-200 bg-slate-50 p-3">
                <p className="text-sm text-slate-700">
                  <span className="font-semibold text-slate-900">
                    {state.data.seat.invitedName}
                  </span>{" "}
                  works in your shop
                  {state.data.seat.acceptedAt
                    ? ` since ${state.data.seat.acceptedAt.slice(0, 10)}`
                    : ""}
                  . They see your cases, documents and messages — never
                  your billing, prices, or verification.
                </p>
                <button
                  type="button"
                  onClick={() => void revoke()}
                  disabled={busy}
                  className="mt-3 rounded bg-red-700 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
                >
                  {busy ? "Removing…" : "Remove staff member"}
                </button>
                <p className="mt-3 text-xs text-slate-500">
                  {STAFF_SEAT_LIMIT_LINE}
                </p>
              </div>
            )}

          {state.data.entitled &&
            state.data.seat &&
            state.data.seat.status === "invited" && (
              <div className="mt-3 rounded border border-slate-200 bg-slate-50 p-3">
                <p className="text-sm text-slate-700">
                  Invite sent to{" "}
                  <span className="font-semibold text-slate-900">
                    {state.data.seat.invitedName}
                  </span>{" "}
                  ({state.data.seat.invitedEmail}) — waiting for them to
                  accept. It expires{" "}
                  {state.data.seat.expiresAt
                    ? state.data.seat.expiresAt.slice(0, 10)
                    : "soon"}
                  . They accept with the 6-digit code you shared with
                  them.
                </p>
                <button
                  type="button"
                  onClick={() => void revoke()}
                  disabled={busy}
                  className="mt-3 rounded bg-red-700 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
                >
                  {busy ? "Removing…" : "Cancel this invite"}
                </button>
                <p className="mt-3 text-xs text-slate-500">
                  {STAFF_SEAT_LIMIT_LINE}
                </p>
              </div>
            )}

          {state.data.entitled && !state.data.seatOccupied && (
            <div className="mt-3">
              {inviteResult ? (
                <div className="rounded border border-green-300 bg-green-50 p-3">
                  <p className="text-sm font-semibold text-slate-900">
                    Invite created for {inviteResult.staffName}.
                  </p>
                  <p className="mt-2 text-sm text-slate-700">
                    Share this 6-digit code with them yourself — by phone
                    or in person. It is NOT in the email, and it is shown
                    only this once:
                  </p>
                  <p className="mt-2 font-mono text-3xl font-bold tracking-[0.3em] text-slate-900">
                    {inviteResult.code}
                  </p>
                  {inviteResult.emailNote && (
                    <p className="mt-2 text-sm text-amber-800">
                      {inviteResult.emailNote} Link: {inviteResult.acceptLink}
                    </p>
                  )}
                  {inviteResult.emailSent && (
                    <p className="mt-2 text-sm text-slate-600">
                      The invite email is on its way. The invite expires{" "}
                      {inviteResult.expiresAt.slice(0, 10)}.
                    </p>
                  )}
                </div>
              ) : state.data.decision?.allowed ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void invite();
                  }}
                  className="rounded border border-slate-200 bg-slate-50 p-3"
                >
                  <p className="text-sm text-slate-700">
                    Invite the one person who helps you. They sign in with
                    their own free account and work in your shop, under
                    your name — cases, documents and messages only. They
                    never see your billing, prices, or verification, and
                    they cannot sign or file anything.
                  </p>
                  <label
                    htmlFor="staff-name"
                    className="mt-3 block text-sm font-medium text-slate-800"
                  >
                    Their full name
                  </label>
                  <input
                    id="staff-name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="mt-1 w-full rounded border border-slate-300 px-3 py-2"
                    autoComplete="name"
                  />
                  <label
                    htmlFor="staff-email"
                    className="mt-3 block text-sm font-medium text-slate-800"
                  >
                    Their email address
                  </label>
                  <input
                    id="staff-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="mt-1 w-full rounded border border-slate-300 px-3 py-2"
                    autoComplete="email"
                  />
                  {actionError && (
                    <p role="alert" className="mt-2 text-sm text-red-700">
                      {actionError}
                    </p>
                  )}
                  <button
                    type="submit"
                    disabled={busy}
                    className="mt-3 rounded bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                  >
                    {busy ? "Inviting…" : "Invite staff member"}
                  </button>
                </form>
              ) : (
                <p className="mt-2 text-sm text-slate-600">
                  {state.data.decision?.reason}
                </p>
              )}
            </div>
          )}

          {actionError &&
            state.data.seat &&
            (state.data.seat.status === "accepted" ||
              state.data.seat.status === "invited") && (
              <p role="alert" className="mt-2 text-sm text-red-700">
                {actionError}
              </p>
            )}
        </div>
      )}
    </section>
  );
}
