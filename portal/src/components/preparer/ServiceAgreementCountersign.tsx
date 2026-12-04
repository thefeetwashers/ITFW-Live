// Preparer countersign on the Service Agreement (Dec 4, 2026,
// prof-missing-pieces build, part C).
//
// The client signs first (POST /api/service-agreement, vault copy
// packets/<caseId>/service-agreement-<stamp>.pdf). Until this build
// the signed copy recorded "PENDING — the preparer countersigns
// later in their dashboard" and nothing could ever countersign it.
// This component lets the assigned preparer / attorney / nonprofit
// (or an admin) countersign after the client has signed, and shows
// who countersigned and when once it is done.
//
// Rules (enforced server-side in PATCH /api/service-agreement —
// this component only renders what the server says the caller may
// do): students NEVER countersign; non-participants get 403; a
// countersigned agreement returns 409 and is never re-countersigned;
// until migration 0057 runs live, PATCH returns 501 naming 0057.
"use client";

import { useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase";
import { apiUrl } from "@/lib/apiPath";

interface CountersignState {
  signed: boolean;
  signedAt: string | null;
  countersigned: boolean;
  countersignedAt: string | null;
  countersignerName: string | null;
  canCountersign: boolean;
}

export default function ServiceAgreementCountersign({
  caseId,
}: {
  caseId: string;
}) {
  const [state, setState] = useState<CountersignState | null>(null);
  const [loading, setLoading] = useState(true);
  const [typedName, setTypedName] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    setMessage(null);
    try {
      const sb = getSupabase();
      if (!sb) {
        setMessage("Supabase is not connected in this build — the agreement could not be loaded.");
        setLoading(false);
        return;
      }
      const { data } = await sb.auth.getSession();
      const token = data.session?.access_token ?? "";
      if (!token) {
        setMessage("Sign in first — countersigning is for the people on this case.");
        setLoading(false);
        return;
      }
      const res = await fetch(
        apiUrl(`/api/service-agreement?caseId=${encodeURIComponent(caseId)}`),
        { headers: { Authorization: `Bearer ${token}` } }
      );
      const out = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMessage(String(out?.error ?? "The agreement could not be loaded."));
        setLoading(false);
        return;
      }
      const signed = out?.signed ?? null;
      setState({
        signed: Boolean(signed?.signedAt),
        signedAt: signed?.signedAt ?? null,
        countersigned: Boolean(signed?.countersign?.countersignedAt),
        countersignedAt: signed?.countersign?.countersignedAt ?? null,
        countersignerName: signed?.countersign?.countersignerName ?? null,
        canCountersign: Boolean(out?.canCountersign),
      });
    } catch {
      setMessage("The agreement could not be loaded. Nothing was changed.");
    }
    setLoading(false);
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [caseId]);

  async function countersign() {
    if (!typedName.trim()) {
      setMessage("Type your full name to countersign.");
      return;
    }
    setSaving(true);
    setMessage(null);
    try {
      const sb = getSupabase();
      if (!sb) {
        setMessage("Supabase is not connected in this build — countersigning is unavailable.");
        setSaving(false);
        return;
      }
      const { data } = await sb.auth.getSession();
      const token = data.session?.access_token ?? "";
      const res = await fetch(apiUrl("/api/service-agreement"), {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ caseId, typedName: typedName.trim() }),
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMessage(String(out?.error ?? "Countersigning did not go through."));
        setSaving(false);
        return;
      }
      setMessage("Countersigned — the agreement now records your name and the date.");
      await load();
    } catch {
      setMessage("Countersigning did not go through. Nothing was changed.");
    }
    setSaving(false);
  }

  if (loading) {
    return <p className="text-sm text-slate-600">Loading the agreement…</p>;
  }

  return (
    <section className="rounded border p-4">
      <h3 className="font-semibold">Service agreement — office signature</h3>
      {message ? <p className="mt-2 text-sm text-slate-700">{message}</p> : null}
      {state && !state.signed ? (
        <p className="mt-2 text-sm text-slate-600">
          The client has not signed the agreement yet. Countersigning
          opens after the client signs.
        </p>
      ) : null}
      {state && state.signed && state.countersigned ? (
        <p className="mt-2 text-sm text-slate-700">
          Countersigned by {state.countersignerName ?? "the office representative"}
          {state.countersignedAt
            ? ` on ${new Date(state.countersignedAt).toLocaleString()}`
            : ""}
          .
        </p>
      ) : null}
      {state && state.signed && !state.countersigned && state.canCountersign ? (
        <div className="mt-3 space-y-2">
          <p className="text-sm text-slate-600">
            The client signed
            {state.signedAt ? ` on ${new Date(state.signedAt).toLocaleString()}` : ""}.
            The office representative signature is still pending — type
            your full name to countersign.
          </p>
          <label className="block text-sm">
            <span className="text-slate-600">Your full name</span>
            <input
              type="text"
              value={typedName}
              onChange={(e) => setTypedName(e.target.value)}
              className="mt-1 block w-full rounded border px-2 py-1"
              placeholder="Full name as the office representative"
            />
          </label>
          <button
            type="button"
            onClick={countersign}
            disabled={saving || !typedName.trim()}
            className="rounded bg-emerald-700 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
          >
            {saving ? "Countersigning…" : "Countersign the agreement"}
          </button>
        </div>
      ) : null}
      {state && state.signed && !state.countersigned && !state.canCountersign ? (
        <p className="mt-2 text-sm text-slate-600">
          Office representative signature: PENDING — the assigned
          professional countersigns here after the client signs. Students
          never countersign.
        </p>
      ) : null}
    </section>
  );
}
