// HelperManagerSection — the CLIENT invites, lists and removes
// trusted helpers, from their dashboard.
//
// Family helper access (Dec 3, 2026 — migration 0049): one section
// per OWN case (never a case the client only helps with —
// viaHelper summaries are excluded). For each case the client can:
//   * invite a helper (name + email + optional phone; uploads on by
//     default) — POST /api/helpers/invite. On success the 6-digit
//     code and the accept link are shown ONCE, to share verbally
//     with the helper — the code is never emailed;
//   * see who is helping (accepted / invited / removed) —
//     GET /api/helpers?caseId=;
//   * remove a helper at any time — POST /api/helpers/revoke.
//     Removal cuts access immediately (revoked_at).
// Invoices and messages are never offered here — a helper can never
// be granted them (the database refuses it, migration 0049).
// No DOB / A-Number / SSN / passport number is asked for or shown
// anywhere in this component.
"use client";

import { useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase";
import type { MyCaseSummary } from "@/lib/caseReadiness";
import { apiUrl } from "@/lib/apiPath";

type HelperRow = {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  canUploadDocs: boolean;
  acceptedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
};

type InviteResult = {
  code: string;
  acceptLink: string;
  expiresAt: string;
  emailSent: boolean;
  emailNote: string | null;
};

async function authToken(): Promise<string | null> {
  const sb = getSupabase();
  if (!sb) return null;
  const { data } = await sb.auth.getSession();
  return data.session?.access_token ?? null;
}

function CaseHelpers({ caseId, forms }: { caseId: string; forms: string[] }) {
  const [helpers, setHelpers] = useState<HelperRow[] | null>(null);
  const [error, setError] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [canUploadDocs, setCanUploadDocs] = useState(true);
  const [inviting, setInviting] = useState(false);
  const [inviteError, setInviteError] = useState("");
  const [inviteResult, setInviteResult] = useState<InviteResult | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  async function loadHelpers() {
    const token = await authToken();
    if (!token) {
      setError("Sign in to manage helpers.");
      return;
    }
    try {
      const res = await fetch(apiUrl(`/api/helpers?caseId=${encodeURIComponent(caseId)}`), {
        headers: { Authorization: `Bearer ${token}` },
      });
      const body = (await res.json()) as {
        ok?: boolean;
        error?: string;
        helpers?: HelperRow[];
      };
      if (!res.ok || !body.ok) {
        setError(body.error ?? "Helpers could not be listed right now.");
        return;
      }
      setHelpers(body.helpers ?? []);
    } catch {
      setError("Helpers could not be listed right now.");
    }
  }

  useEffect(() => {
    void loadHelpers();
    // One case per mount — the case id never changes under this row.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [caseId]);

  async function invite() {
    setInviteError("");
    setInviteResult(null);
    const token = await authToken();
    if (!token) {
      setInviteError("Sign in first, then invite a helper.");
      return;
    }
    setInviting(true);
    try {
      const res = await fetch(apiUrl("/api/helpers/invite"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          caseId,
          helperName: name.trim(),
          helperEmail: email.trim(),
          helperPhone: phone.trim() || null,
          canUploadDocs,
        }),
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
        setInviteError(body.error ?? "The helper invite could not be created.");
        return;
      }
      setInviteResult({
        code: body.code ?? "",
        acceptLink: body.acceptLink ?? "",
        expiresAt: body.expiresAt ?? "",
        emailSent: body.emailSent ?? false,
        emailNote: body.emailNote ?? null,
      });
      setName("");
      setEmail("");
      setPhone("");
      await loadHelpers();
    } catch {
      setInviteError("The helper invite could not be created right now.");
    } finally {
      setInviting(false);
    }
  }

  async function revoke(memberId: string) {
    const token = await authToken();
    if (!token) return;
    setRevokingId(memberId);
    try {
      const res = await fetch(apiUrl("/api/helpers/revoke"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ memberId }),
      });
      const body = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !body.ok) {
        setError(body.error ?? "That helper could not be removed right now.");
        return;
      }
      await loadHelpers();
    } catch {
      setError("That helper could not be removed right now.");
    } finally {
      setRevokingId(null);
    }
  }

  return (
    <div className="mt-3 rounded border border-slate-200 p-3">
      <h3 className="text-sm font-semibold">
        {forms.length > 0 ? forms.join(", ") : "Case"}
      </h3>

      {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}

      {helpers === null && !error && (
        <p role="status" className="mt-2 text-sm text-slate-600">Loading helpers…</p>
      )}
      {helpers !== null && helpers.length === 0 && (
        <p className="mt-2 text-sm text-slate-600">
          No helper yet. Invite someone you trust to help with the paperwork.
        </p>
      )}
      {helpers !== null && helpers.length > 0 && (
        <ul className="mt-2 space-y-2">
          {helpers.map((h) => (
            <li key={h.id} className="flex items-start justify-between gap-3 rounded border border-slate-200 px-3 py-2 text-sm">
              <span>
                <span className="font-medium">{h.fullName}</span>
                {h.email ? <span className="text-slate-600"> · {h.email}</span> : null}
                <span className="block text-xs text-slate-500">
                  {h.revokedAt
                    ? `Removed ${h.revokedAt.slice(0, 10)}`
                    : h.acceptedAt
                      ? `Helping since ${h.acceptedAt.slice(0, 10)}`
                      : "Invited — not accepted yet"}
                  {h.canUploadDocs && !h.revokedAt ? " · can upload documents" : ""}
                </span>
              </span>
              {!h.revokedAt && (
                <button
                  type="button"
                  onClick={() => void revoke(h.id)}
                  disabled={revokingId === h.id}
                  className="shrink-0 rounded border border-red-300 px-2 py-1 text-xs font-semibold text-red-700 disabled:opacity-50"
                >
                  {revokingId === h.id ? "Removing…" : "Remove"}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      <div className="mt-3 space-y-2 border-t border-slate-200 pt-3">
        <h4 className="text-sm font-semibold">Invite a trusted helper</h4>
        <p className="text-xs text-slate-500">
          A helper sees the checklist and what is missing, can upload
          documents, and reads the case status. They never see payments,
          messages, or the full file, and they can never sign or submit
          anything.
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="text-sm">
            <span className="font-medium">Full name</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Marie Joseph"
              className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
            />
          </label>
          <label className="text-sm">
            <span className="font-medium">Email</span>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="helper@example.com"
              className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
            />
          </label>
        </div>
        <label className="block text-sm">
          <span className="font-medium">Phone (optional)</span>
          <input
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="(772) 555-0100"
            className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
          />
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={canUploadDocs}
            onChange={(e) => setCanUploadDocs(e.target.checked)}
          />
          Helper may upload documents
        </label>
        {inviteError && <p role="alert" className="text-sm text-red-700">{inviteError}</p>}
        <button
          type="button"
          onClick={() => void invite()}
          disabled={inviting}
          className="rounded bg-slate-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
        >
          {inviting ? "Inviting…" : "Send invite"}
        </button>
        {inviteResult && (
          <div role="status" className="rounded border border-green-300 bg-green-50 p-3 text-sm">
            <p className="font-medium">Invite sent — share this code with your helper:</p>
            <p className="mt-1 text-lg font-bold tracking-widest">{inviteResult.code}</p>
            <p className="mt-1 text-slate-700">
              The code is NOT emailed — tell your helper the code yourself.
              {inviteResult.emailSent
                ? " The invite email with the accept link was sent."
                : " No invite email was sent (email is not connected right now) — share this link too:"}
            </p>
            {!inviteResult.emailSent && (
              <p className="mt-1 break-all text-xs text-slate-600">{inviteResult.acceptLink}</p>
            )}
            {inviteResult.emailNote && (
              <p className="mt-1 text-xs text-slate-600">{inviteResult.emailNote}</p>
            )}
            <p className="mt-1 text-xs text-slate-500">
              Expires {inviteResult.expiresAt.slice(0, 10)}. Three wrong codes lock the invite.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

export default function HelperManagerSection() {
  const [state, setState] = useState<
    | { kind: "loading" }
    | { kind: "signed_out" }
    | { kind: "error"; message: string }
    | { kind: "ready"; cases: MyCaseSummary[] }
  >({ kind: "loading" });

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const token = await authToken();
      if (!token) {
        if (!cancelled) setState({ kind: "signed_out" });
        return;
      }
      try {
        const res = await fetch(apiUrl("/api/my-cases"), {
          headers: { Authorization: `Bearer ${token}` },
        });
        const body = (await res.json()) as {
          ok?: boolean;
          error?: string;
          cases?: MyCaseSummary[];
        };
        if (cancelled) return;
        if (!res.ok || !body.ok) {
          setState({
            kind: "error",
            message: body.error ?? "Your cases could not be read.",
          });
          return;
        }
        // Own cases only: a case reached only as a helper (viaHelper)
        // cannot have helpers invited to it by the helper.
        setState({
          kind: "ready",
          cases: (body.cases ?? []).filter((c) => !c.viaHelper),
        });
      } catch {
        if (!cancelled)
          setState({ kind: "error", message: "Your cases could not be read right now." });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <section aria-label="Trusted helpers" className="mt-4 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
      <h2 className="text-base font-semibold">Trusted helpers</h2>
      <p className="mt-1 text-sm text-slate-600">
        Invite someone you trust — a daughter, sister, friend — to help with
        the paperwork on one of your cases. They see the checklist and what
        is missing, can upload documents, and read the case status. They
        never see payments, messages, or the full file, and they can never
        sign or submit anything. You can remove them at any time.
      </p>
      {state.kind === "loading" && (
        <p role="status" className="mt-3 text-sm text-slate-600">Loading your cases…</p>
      )}
      {state.kind === "signed_out" && (
        <p className="mt-3 text-sm text-slate-600">
          Sign in to invite a helper to one of your cases.
        </p>
      )}
      {state.kind === "error" && (
        <p role="alert" className="mt-3 text-sm text-red-700">{state.message}</p>
      )}
      {state.kind === "ready" && state.cases.length === 0 && (
        <p className="mt-3 text-sm text-slate-600">
          No cases on file yet — once you have a case, you can invite a
          helper to it here.
        </p>
      )}
      {state.kind === "ready" &&
        state.cases.map((c) => (
          <CaseHelpers key={c.id} caseId={c.id} forms={c.forms} />
        ))}
    </section>
  );
}
