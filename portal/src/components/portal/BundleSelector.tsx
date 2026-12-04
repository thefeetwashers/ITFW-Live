// Form & Bundle Selector (Dec 3, 2026 — professional dashboards).
// A real portal feature, not the pasted standalone HTML widget.
//
// The caller picks one of their cases, then one of the 16 bundles
// or individual single forms, then a tier — and saves the selection
// to the case (POST /api/cases/[id]/bundle-selection). No payment is
// taken here; the response carries the locked price summary so the
// page can show it, and payment happens through the existing invoice
// + Stripe checkout flow.
//
// Hard rules, enforced server-side and shown here:
//   * Only the family bundle has a locked combined price
//     ($999 / $1,799 / $2,799). Every other bundle shows per-form
//     locked prices and the honest note "Combined bundle price not
//     set — needs founder decision" — no bundle total is ever
//     invented.
//   * I-942 is eliminated — never listed. G-1450 / G-1650 are
//     PAYMENT forms (payment section only, never orderable).
//   * G-28 is attorney / DOJ only. It is never a checkbox: when the
//     signed-in role is attorney or nonprofit the page says the
//     server adds it on save; for everyone else it is not shown as
//     an option at all.
//   * Unlock rule: DIY is always open (incl. waivers + asylum);
//     preparer help is clerical-only with "Attorney / DOJ
//     recommended" + Review $99 / Human Review $199.
//   * No hard-coded brand anywhere — the header is neutral; the
//     case line names the case's client or provider from the real
//     /api/my-cases response.
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { getSupabase } from "@/lib/supabase";
import { apiUrl, appPath } from "@/lib/apiPath";
import {
  selectorBundles,
  bundleById,
  bundleFormCodes,
  singleFormOptions,
  priceSummaryForSelection,
  editionAlertsForForms,
  TIER_MEANINGS,
  FAMILY_BUNDLE_ID,
  type SelectorTier,
} from "@/lib/bundleSelector";
import { MISSED_PAYMENT_RULE } from "@/lib/overdueReminders";

type MyCase = {
  id: string;
  forms: string[];
  status: string;
  client: { fullName: string } | null;
  provider: { fullName: string; role: string } | null;
};

const TIERS: SelectorTier[] = ["basic", "standard", "premium"];

function money(cents: number): string {
  return `$${(cents / 100).toLocaleString("en-US")}`;
}

export default function BundleSelector() {
  const [role, setRole] = useState<string>("");
  const [cases, setCases] = useState<MyCase[]>([]);
  const [caseId, setCaseId] = useState<string>("");
  const [mode, setMode] = useState<"bundle" | "single">("bundle");
  const [bundleId, setBundleId] = useState<string>(FAMILY_BUNDLE_ID);
  const [codes, setCodes] = useState<string[]>([]);
  const [tier, setTier] = useState<SelectorTier>("standard");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [savedSummary, setSavedSummary] = useState<string>("");

  const bundles = useMemo(() => selectorBundles(), []);
  const singles = useMemo(() => singleFormOptions(), []);
  const selectedCase = cases.find((c) => c.id === caseId) ?? null;
  const bundle = mode === "bundle" ? bundleById(bundleId) : null;
  const bundleCodes = useMemo(
    () => (bundle ? bundleFormCodes(bundle) : null),
    [bundle]
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const sb = getSupabase();
      if (!sb) {
        setError("Supabase is not connected in this build, so your cases cannot be loaded.");
        setLoading(false);
        return;
      }
      const { data } = await sb.auth.getSession();
      const token = data.session?.access_token ?? "";
      if (!token) {
        setError("Sign in first — the selector is for signed-in clients and professionals.");
        setLoading(false);
        return;
      }
      const [meRes, casesRes] = await Promise.all([
        fetch(apiUrl("/api/me"), { headers: { Authorization: `Bearer ${token}` } }),
        fetch(apiUrl("/api/my-cases"), {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);
      const me = await meRes.json().catch(() => ({}));
      if (me?.role) setRole(String(me.role));
      const out = await casesRes.json().catch(() => ({}));
      if (!casesRes.ok) {
        setError(String(out?.error ?? "Your cases could not be loaded."));
      } else {
        const list: MyCase[] = Array.isArray(out.cases) ? out.cases : [];
        setCases(list);
        if (list.length > 0) setCaseId(list[0].id);
      }
    } catch {
      setError("Your cases could not be loaded. Nothing was saved.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // Picking a bundle pre-checks its required forms; conditional and
  // optional forms start unchecked. The server re-validates.
  useEffect(() => {
    if (mode !== "bundle" || !bundleCodes) return;
    setCodes([...bundleCodes.required]);
  }, [mode, bundleId, bundleCodes]);

  const summary = useMemo(() => {
    if (codes.length === 0) return null;
    try {
      return priceSummaryForSelection({
        mode,
        bundleId: mode === "bundle" ? bundleId : undefined,
        formCodes: codes,
        tier,
      });
    } catch {
      return null;
    }
  }, [mode, bundleId, codes, tier]);

  const alerts = useMemo(
    () => (codes.length > 0 ? editionAlertsForForms(codes) : []),
    [codes]
  );

  const canSave = Boolean(caseId) && codes.length > 0 && !busy;
  const g28ServerAdded = role === "attorney" || role === "nonprofit";

  async function save() {
    if (!canSave) return;
    setBusy(true);
    setNotice("");
    setSavedSummary("");
    setError("");
    try {
      const sb = getSupabase();
      if (!sb) {
        setError("Supabase is not connected in this build, so the selection cannot be saved.");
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
      const res = await fetch(`/api/cases/${caseId}/bundle-selection`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          mode,
          bundleId: mode === "bundle" ? bundleId : undefined,
          formCodes: codes,
          tier,
        }),
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(String(out?.error ?? "The selection could not be saved."));
      } else {
        const s = out.priceSummary as {
          lines: { label: string; amountCents: number | null; note: string | null }[];
          totalCents: number | null;
          combinedPriceNote: string | null;
        };
        setSavedSummary(
          [
            `Saved to your case — ${codes.join(", ")} (${tier}).`,
            ...(s?.lines ?? []).map(
              (l) =>
                `${l.label}: ${l.amountCents === null ? "no separate fee" : money(l.amountCents)}${l.note ? ` (${l.note})` : ""}`
            ),
            s?.totalCents !== null && s?.totalCents !== undefined
              ? `Total: ${money(s.totalCents)}`
              : "No combined total — per-form prices above.",
            s?.combinedPriceNote ?? "",
            String(out.paymentNote ?? ""),
          ]
            .filter(Boolean)
            .join(" ")
        );
        setNotice("Selection saved.");
      }
    } catch {
      setError("The selection could not be saved. Nothing was changed.");
    } finally {
      setBusy(false);
    }
  }

  function toggleCode(code: string) {
    setCodes((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  }

  if (loading) {
    return (
      <section className="rounded border p-4">
        <h2 className="font-semibold">Form &amp; Bundle Selector</h2>
        <p className="text-sm text-gray-600">Loading your cases…</p>
      </section>
    );
  }

  if (error && cases.length === 0) {
    return (
      <section className="rounded border p-4">
        <h2 className="font-semibold">Form &amp; Bundle Selector</h2>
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

  if (cases.length === 0) {
    return (
      <section className="rounded border p-4">
        <h2 className="font-semibold">Form &amp; Bundle Selector</h2>
        <p className="text-sm text-gray-600">
          You have no cases yet. Start intake first, then come back here
          to choose your forms and bundle.
        </p>
        <a href={appPath("/intake")} className="mt-2 inline-block rounded border px-3 py-1 text-sm">
          Start intake
        </a>
      </section>
    );
  }

  return (
    <section className="rounded border p-4">
      <h2 className="font-semibold">Form &amp; Bundle Selector</h2>
      {selectedCase ? (
        <p className="text-sm text-gray-600">
          Case: {selectedCase.forms.join(", ") || "no forms yet"} ·{" "}
          {selectedCase.status}
          {selectedCase.client
            ? ` · client: ${selectedCase.client.fullName}`
            : ""}
          {selectedCase.provider
            ? ` · your professional: ${selectedCase.provider.fullName} (${selectedCase.provider.role})`
            : ""}
        </p>
      ) : null}
      {error ? <p className="mt-2 text-sm text-red-700">{error}</p> : null}
      {notice ? <p className="mt-2 text-sm text-green-800">{notice}</p> : null}

      <label className="mt-3 block text-sm">
        Case
        <select
          value={caseId}
          onChange={(e) => setCaseId(e.target.value)}
          className="ml-2 rounded border p-1"
        >
          {cases.map((c) => (
            <option key={c.id} value={c.id}>
              {c.forms.join(", ") || "Case"} — {c.status}
              {c.client ? ` — ${c.client.fullName}` : ""}
            </option>
          ))}
        </select>
      </label>

      <div className="mt-3 flex gap-2" role="tablist" aria-label="Selection mode">
        <button
          type="button"
          role="tab"
          aria-selected={mode === "bundle"}
          onClick={() => setMode("bundle")}
          className={`rounded border px-3 py-1 text-sm ${mode === "bundle" ? "bg-gray-900 text-white" : ""}`}
        >
          Bundle (16)
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "single"}
          onClick={() => setMode("single")}
          className={`rounded border px-3 py-1 text-sm ${mode === "single" ? "bg-gray-900 text-white" : ""}`}
        >
          Single forms
        </button>
      </div>

      {mode === "bundle" ? (
        <div className="mt-3 space-y-3">
          <label className="block text-sm">
            Bundle
            <select
              value={bundleId}
              onChange={(e) => setBundleId(e.target.value)}
              className="ml-2 rounded border p-1"
            >
              {bundles.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.number}. {b.title}
                </option>
              ))}
            </select>
          </label>
          {bundle ? (
            <p className="text-sm text-gray-600">
              {bundle.priceNote ?? "Per-form locked prices; no combined bundle price is set."}
            </p>
          ) : null}
          {bundleCodes ? (
            <fieldset className="rounded border p-3">
              <legend className="text-sm font-medium">Forms in this bundle</legend>
              {bundleCodes.required.map((code) => (
                <label key={code} className="block text-sm">
                  <input type="checkbox" checked disabled /> {code}{" "}
                  <span className="text-gray-600">(required — part of the bundle)</span>
                </label>
              ))}
              {bundleCodes.conditional.map((code) => (
                <label key={code} className="block text-sm">
                  <input
                    type="checkbox"
                    checked={codes.includes(code)}
                    onChange={() => toggleCode(code)}
                  />{" "}
                  {code} <span className="text-gray-600">(conditional — only if it applies to you)</span>
                </label>
              ))}
              {bundleCodes.optional.map((code) => (
                <label key={code} className="block text-sm">
                  <input
                    type="checkbox"
                    checked={codes.includes(code)}
                    onChange={() => toggleCode(code)}
                  />{" "}
                  {code} <span className="text-gray-600">(optional)</span>
                </label>
              ))}
            </fieldset>
          ) : null}
        </div>
      ) : (
        <fieldset className="mt-3 rounded border p-3">
          <legend className="text-sm font-medium">
            Single forms — locked prices only (forms with no locked price are quoted, not listed here)
          </legend>
          {singles.map((f) => (
            <label key={f.code} className="block text-sm">
              <input
                type="checkbox"
                checked={codes.includes(f.code)}
                onChange={() => toggleCode(f.code)}
              />{" "}
              {f.code} — {f.name}{" "}
              <span className="text-gray-600">
                {f.flatCents !== null
                  ? `${money(f.flatCents)} flat`
                  : f.tiers[tier] !== undefined
                    ? `${money(f.tiers[tier] as number)} (${tier})`
                    : [
                        f.tiers.basic !== undefined
                          ? `Basic ${money(f.tiers.basic)}`
                          : null,
                        f.tiers.standard !== undefined
                          ? `Standard ${money(f.tiers.standard)}`
                          : null,
                        f.tiers.premium !== undefined
                          ? `Premium ${money(f.tiers.premium)}`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(" / ")}
              </span>
            </label>
          ))}
        </fieldset>
      )}

      <fieldset className="mt-3 rounded border p-3">
        <legend className="text-sm font-medium">Service tier</legend>
        {TIERS.map((t) => (
          <label key={t} className="block text-sm">
            <input
              type="radio"
              name="tier"
              checked={tier === t}
              onChange={() => setTier(t)}
            />{" "}
            {TIER_MEANINGS[t]}
          </label>
        ))}
        <p className="mt-1 text-sm text-gray-600">
          DIY is always available at $25 per form (including waivers and
          asylum). Preparer help is clerical only — Attorney / DOJ
          recommended. Review $99 per form · Human Review $199.
        </p>
        {g28ServerAdded ? (
          <p className="mt-1 text-sm text-gray-600">
            You are signed in as an attorney or DOJ representative: Form
            G-28 (appearance) is added by the server when you save —
            G-28 is attorney / DOJ only, never for preparers.
          </p>
        ) : null}
      </fieldset>

      {alerts.length > 0 ? (
        <div className="mt-3 rounded border border-amber-700 p-3">
          <h3 className="text-sm font-medium">Edition alerts for your selection</h3>
          <ul className="list-disc pl-5 text-sm">
            {alerts.map((a) => (
              <li key={a.formCode}>{a.text}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {summary ? (
        <div className="mt-3 rounded border p-3">
          <h3 className="text-sm font-medium">Price summary (our fee only)</h3>
          <ul className="list-disc pl-5 text-sm">
            {summary.lines.map((l) => (
              <li key={l.label}>
                {l.label}:{" "}
                {l.amountCents === null
                  ? (l.note ?? "no locked price — quoted")
                  : money(l.amountCents)}
                {l.amountCents !== null && l.note ? ` (${l.note})` : ""}
              </li>
            ))}
          </ul>
          <p className="text-sm">
            {summary.totalCents !== null
              ? `Total: ${money(summary.totalCents)}`
              : "No combined total for this selection."}
          </p>
          {summary.combinedPriceNote ? (
            <p className="text-sm text-amber-800">{summary.combinedPriceNote}</p>
          ) : null}
          <p className="mt-2 text-sm text-gray-600">
            USCIS government fees are separate and never combined with our
            fee. Pay them by Form G-1450 (card) or Form G-1650 (ACH) —
            one payment per form, no paper checks. Payment plans: Pay in
            Full, Pay in 3, Monthly 6, or Monthly 12. {MISSED_PAYMENT_RULE}
          </p>
        </div>
      ) : null}

      <button
        type="button"
        disabled={!canSave}
        onClick={() => void save()}
        className="mt-3 rounded bg-gray-900 px-4 py-2 text-sm text-white disabled:opacity-50"
      >
        {busy ? "Saving…" : "Save selection to this case"}
      </button>
      {savedSummary ? (
        <p className="mt-2 text-sm text-green-800">{savedSummary}</p>
      ) : null}
      <p className="mt-3 text-xs text-gray-600">
        This platform provides clerical preparation only. We are not
        attorneys, we do not give legal advice, and we are not affiliated
        with USCIS. Government fees change — confirm the current fee at
        uscis.gov/fees before you pay.
      </p>
    </section>
  );
}
