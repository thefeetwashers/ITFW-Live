// /forgot-password — forgot-password flow: request a reset code,
// then enter the code + a new password.
//
// Step 1: email → POST /api/auth/forgot-password issues a 6-digit
// code (login_codes, purpose 'password_reset') by SES email.
// Step 2: code + new password (12+ chars, live strength meter from
// registration) → POST /api/auth/reset-password. No session is
// created by the reset: after it, sign in normally (password +
// email code).
//
// This flow deliberately does NOT use Supabase recovery links: the
// Dec 3 dashboard recovery link expired instantly (otp_expired) and
// no cause for that could be established from code — see
// portal/docs/founder-routing-passwords-2026-12-03.md. The code
// path is the portal's proven login-code mechanism.
//
// No Google path exists here: admin/founder reset is email + code
// only. No password is ever logged or put in a URL.
"use client";

import { useState } from "react";
import Link from "next/link";
import { passwordChecks } from "@/components/onboarding/RoleForms";

import { apiUrl } from "@/lib/apiPath";
const inputCls =
  "w-full rounded border border-slate-300 bg-white px-3 py-2 text-sm";
const labelCls = "block text-sm font-medium text-slate-700";
const btnCls =
  "rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const checks = passwordChecks(newPassword);
  const score = checks.filter((c) => c.pass).length;
  const strengthLabel =
    score <= 1 ? "Too weak" : score === 2 ? "Weak" : score === 3 ? "Fair" : score === 4 ? "Good" : "Strong";
  const barColor =
    score <= 1 ? "bg-red-500" : score === 2 ? "bg-orange-500" : score === 3 ? "bg-amber-500" : score === 4 ? "bg-lime-600" : "bg-green-600";

  const requestCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNote(null);
    setBusy(true);
    try {
      const res = await fetch(apiUrl("/api/auth/forgot-password"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      const body = (await res.json()) as { error?: string; message?: string };
      if (!res.ok) {
        setError(body.error ?? "A reset code could not be sent. Try again.");
        return;
      }
      setNote(body.message ?? "A reset code was sent.");
      setCodeSent(true);
    } catch {
      setError("A reset code could not be sent — check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const resetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNote(null);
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
      const res = await fetch(apiUrl("/api/auth/reset-password"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          code: code.trim(),
          newPassword,
          confirmPassword,
        }),
      });
      const body = (await res.json()) as { error?: string; note?: string };
      if (!res.ok) {
        setError(body.error ?? "Password could not be reset. Try again.");
        return;
      }
      setNote(body.note ?? "Password changed.");
      setDone(true);
    } catch {
      setError("Password could not be reset — check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto max-w-xl px-4 py-8">
      <h1 className="text-2xl font-bold text-slate-900">Forgot password</h1>
      <p className="mt-1 text-sm text-slate-600">
        We email you a 6-digit reset code (10 minutes, one use). Enter
        the code with your new password — no link to click, and no
        Google sign-in is involved.
      </p>

      {error && (
        <p className="mt-4 rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">
          {error}
        </p>
      )}
      {note && !done && (
        <p className="mt-4 rounded border border-green-300 bg-green-50 px-3 py-2 text-sm text-green-800">
          {note}
        </p>
      )}

      {!codeSent && !done && (
        <section
          aria-label="Request a reset code"
          className="mt-6 rounded-lg border border-slate-300 bg-white p-5"
        >
          <h2 className="mb-1 text-lg font-semibold text-slate-900">
            Step 1 — Request a reset code
          </h2>
          <form className="space-y-4" onSubmit={(e) => void requestCode(e)}>
            <label className={labelCls}>
              Email *
              <span className="mt-1 block">
                <input
                  className={inputCls}
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </span>
            </label>
            <button type="submit" className={btnCls} disabled={busy}>
              {busy ? "Sending code…" : "Send reset code"}
            </button>
          </form>
        </section>
      )}

      {codeSent && !done && (
        <section
          aria-label="Enter the reset code and new password"
          className="mt-6 rounded-lg border border-slate-300 bg-white p-5"
        >
          <h2 className="mb-1 text-lg font-semibold text-slate-900">
            Step 2 — Enter the code and your new password
          </h2>
          <p className="mb-4 text-sm text-slate-600">
            The code was sent to {email}. It expires in 10 minutes and
            can be used once. If it expired, request a new one from step 1.
          </p>
          <form className="space-y-4" onSubmit={(e) => void resetPassword(e)}>
            <label className={labelCls}>
              6-digit reset code *
              <span className="mt-1 block">
                <input
                  className={inputCls}
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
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
            <div className="flex flex-wrap gap-2">
              <button type="submit" className={btnCls} disabled={busy}>
                {busy ? "Resetting password…" : "Reset password"}
              </button>
              <button
                type="button"
                className="rounded border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                onClick={() => {
                  setCodeSent(false);
                  setCode("");
                  setNewPassword("");
                  setConfirmPassword("");
                  setError(null);
                  setNote(null);
                }}
                disabled={busy}
              >
                Request a new code
              </button>
            </div>
          </form>
        </section>
      )}

      {done && (
        <div className="mt-6 space-y-3">
          <p className="rounded border border-green-300 bg-green-50 px-3 py-2 text-sm text-green-800">
            {note ?? "Password changed."}
          </p>
          <p className="text-sm">
            <Link href="/login" className="text-blue-600 underline">
              Sign in with your new password →
            </Link>
          </p>
        </div>
      )}

      <p className="mt-6 text-sm">
        <Link href="/login" className="text-blue-600 underline">
          Back to Login →
        </Link>
      </p>
    </main>
  );
}
