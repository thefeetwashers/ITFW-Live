// /account/settings — signed-in account settings: change password.
//
// Every signed-in user can change their own password here, including
// the founder/admin (the admin password is temporary — "for now" —
// and this is where it is changed). The change requires the CURRENT
// password first (the API re-verifies it with Supabase Auth — a
// session alone never changes a password) and uses the live strength
// meter from registration (passwordChecks). No Google path exists on
// this page or in the API: admin/founder change their password with
// email + current password only.
//
// No password is ever logged. The page sends the passwords only in
// the POST body to /api/auth/change-password, never in a URL.
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { getSupabase } from "@/lib/supabase";
import { passwordChecks } from "@/components/onboarding/RoleForms";

import { apiUrl } from "@/lib/apiPath";
const inputCls =
  "w-full rounded border border-slate-300 bg-white px-3 py-2 text-sm";
const labelCls = "block text-sm font-medium text-slate-700";
const btnCls =
  "rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50";

export default function AccountSettingsPage() {
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [sessionChecked, setSessionChecked] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const supabase = getSupabase();
      if (!supabase) {
        setSessionChecked(true);
        return;
      }
      const { data } = await supabase.auth.getSession();
      if (!cancelled) {
        setAccessToken(data.session?.access_token ?? null);
        setSessionChecked(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const checks = passwordChecks(newPassword);
  const score = checks.filter((c) => c.pass).length;
  const strengthLabel =
    score <= 1 ? "Too weak" : score === 2 ? "Weak" : score === 3 ? "Fair" : score === 4 ? "Good" : "Strong";
  const barColor =
    score <= 1 ? "bg-red-500" : score === 2 ? "bg-orange-500" : score === 3 ? "bg-amber-500" : score === 4 ? "bg-lime-600" : "bg-green-600";

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNote(null);
    if (!accessToken) {
      setError("Sign in first — no session was found.");
      return;
    }
    if (newPassword.length < 12) {
      setError("New password must be at least 12 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("New password and confirmation do not match.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(apiUrl("/api/auth/change-password"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ currentPassword, newPassword, confirmPassword }),
      });
      const body = (await res.json()) as { error?: string; note?: string };
      if (!res.ok) {
        setError(body.error ?? "Password could not be changed. Try again.");
        return;
      }
      setNote(body.note ?? "Password changed.");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch {
      setError("Password could not be changed — check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto max-w-xl px-4 py-8">
      <h1 className="text-2xl font-bold text-slate-900">Account settings</h1>
      <p className="mt-1 text-sm text-slate-600">
        Change your password. Your current password is required first —
        being signed in alone is not enough.
      </p>

      {!sessionChecked && (
        <p className="mt-4 rounded border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-700">
          Checking your session…
        </p>
      )}

      {sessionChecked && !accessToken && (
        <div className="mt-4 space-y-3">
          <p className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800">
            You are not signed in. Sign in first, then come back here to
            change your password. If you forgot your password, use Forgot
            password on the login page instead.
          </p>
          <p className="text-sm">
            <Link href="/login" className="text-blue-600 underline">
              Go to Login →
            </Link>
          </p>
        </div>
      )}

      {sessionChecked && accessToken && (
        <section
          aria-label="Change password"
          className="mt-6 rounded-lg border border-slate-300 bg-white p-5"
        >
          <h2 className="mb-1 text-lg font-semibold text-slate-900">
            Change password
          </h2>
          <p className="mb-4 text-sm text-slate-600">
            Your new password must be at least 12 characters. Changing it
            signs you out on your other devices — sign in again there with
            the new password.
          </p>
          {error && (
            <p className="mb-3 rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">
              {error}
            </p>
          )}
          {note && (
            <p className="mb-3 rounded border border-green-300 bg-green-50 px-3 py-2 text-sm text-green-800">
              {note}
            </p>
          )}
          <form className="space-y-4" onSubmit={(e) => void submit(e)}>
            <label className={labelCls}>
              Current password *
              <span className="mt-1 block">
                <input
                  className={inputCls}
                  type="password"
                  required
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                />
              </span>
            </label>
            <label className={labelCls}>
              New password (12+ characters) *
              <span className="mt-1 block">
                <input
                  className={inputCls}
                  type="password"
                  required
                  minLength={12}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
              </span>
            </label>
            <div aria-live="polite">
              <div className="flex items-center justify-between text-xs text-slate-600">
                <span>
                  Password strength:{" "}
                  <strong>{newPassword ? strengthLabel : "—"}</strong>
                </span>
                <span>{score}/5 checks</span>
              </div>
              <div className="mt-1 h-2 w-full overflow-hidden rounded bg-slate-200">
                <div
                  className={`h-full ${barColor}`}
                  style={{ width: `${(score / 5) * 100}%` }}
                />
              </div>
              <ul className="mt-1 space-y-0.5 text-xs">
                {checks.map((c) => (
                  <li
                    key={c.label}
                    className={c.pass ? "text-green-700" : "text-slate-500"}
                  >
                    {c.pass ? "✓" : "○"} {c.label}
                  </li>
                ))}
              </ul>
            </div>
            <label className={labelCls}>
              Confirm new password *
              <span className="mt-1 block">
                <input
                  className={inputCls}
                  type="password"
                  required
                  minLength={12}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                />
              </span>
            </label>
            {confirmPassword && newPassword !== confirmPassword && (
              <p className="text-xs font-medium text-red-700">
                Passwords do not match.
              </p>
            )}
            <button type="submit" className={btnCls} disabled={busy}>
              {busy ? "Changing password…" : "Change password"}
            </button>
          </form>
        </section>
      )}

      <section
        aria-label="Your file and your privacy"
        className="mt-6 rounded-lg border border-slate-300 bg-white p-5"
      >
        <h2 className="mb-1 text-lg font-semibold text-slate-900">
          Your file &amp; your privacy
        </h2>
        <p className="mb-3 text-sm text-slate-600">
          Your file is yours. Clients can ask for a copy of their file,
          or ask for their account and file to be deleted — a person
          reads and answers every request, and the answer says plainly
          what was kept and why, if the law requires anything to be
          kept.
        </p>
        <p className="text-sm">
          <Link href="/portal/privacy" className="text-blue-600 underline">
            Go to Your file &amp; your privacy →
          </Link>
        </p>
      </section>

      <p className="mt-6 text-sm">
        <Link href="/login" className="text-blue-600 underline">
          Back to Login →
        </Link>
      </p>
    </main>
  );
}
