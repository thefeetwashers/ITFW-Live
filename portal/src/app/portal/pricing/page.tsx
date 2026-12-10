// My Prices & Services (Dec 4, 2026 — professional pricing).
//
// A professional's back-office editor for their storefront menu:
// set their OWN price per service (or leave it blank for the
// platform's locked price), offer or withdraw a service, and add
// their own services (add-ons). The 9 locked add-ons are shown
// read-only — their prices can never be changed here.
//
// Rules shown on the page, not hidden:
//   * The platform's locked prices are the default — a blank price
//     means the locked price is charged.
//   * Your own price is shown on your storefront as YOURS, never
//     as the platform's locked price, and the checkout charges it.
//   * The whole Family Adjustment Bundle always uses the locked
//     bundle price ($999 / $1,799 / $2,799) — an own price never
//     replaces it. Bundle subsets price form-by-form.
//   * DIY ($25), Review ($75), Human Review ($199) and the speed
//     fees stay locked.
//   * The founder's storefront always uses locked prices — her
//     price inputs are disabled here.
//   * Your own add-ons are billed separately by you — they are
//     NOT in the Stripe payment at checkout.
//
// Professional roles only (the API enforces it too). A client, a
// law student, or a signed-out visitor gets the honest note.
"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { getSupabase } from "@/lib/supabase";
import { apiUrl, appPath } from "@/lib/apiPath";

type LockedTiers = {
  basic: number | null;
  standard: number | null;
  premium: number | null;
  flat: number | null;
};

type FormFee = {
  formCode: string;
  customFeeCents: number;
  isOffered: boolean;
  isQuoted: boolean;
  locked: LockedTiers;
};

type Addon = {
  id: string;
  name: string;
  description: string;
  priceCents: number;
  isLockedPrice: boolean;
  isActive: boolean;
  sortOrder: number;
};

type PricingData = {
  profile: { slug: string; companyName: string | null; isFounder: boolean };
  lockedAddons: { name: string; priceCents: number }[];
  formFees: FormFee[];
  addons: Addon[];
};

function fmt(cents: number): string {
  return `$${(cents / 100).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function lockedLabel(locked: LockedTiers): string {
  if (locked.flat !== null) return `Flat ${fmt(locked.flat)}`;
  const parts: string[] = [];
  if (locked.basic !== null) parts.push(`Basic ${fmt(locked.basic)}`);
  if (locked.standard !== null) parts.push(`Standard ${fmt(locked.standard)}`);
  if (locked.premium !== null) parts.push(`Premium ${fmt(locked.premium)}`);
  return parts.length > 0 ? parts.join(" · ") : "No locked price";
}

export default function ProfessionalPricingPage() {
  const [loading, setLoading] = useState(true);
  const [token, setToken] = useState("");
  const [data, setData] = useState<PricingData | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<Record<string, boolean>>({});
  const [newAddonName, setNewAddonName] = useState("");
  const [newAddonDesc, setNewAddonDesc] = useState("");
  const [newAddonPrice, setNewAddonPrice] = useState("");

  const load = useCallback(async () => {
    try {
      const sb = getSupabase();
      if (!sb) {
        setError("Supabase is not connected in this build, so your prices cannot be loaded.");
        setLoading(false);
        return;
      }
      const { data: session } = await sb.auth.getSession();
      const tok = session.session?.access_token ?? "";
      if (!tok) {
        setError("Sign in first — your prices are for signed-in professionals.");
        setLoading(false);
        return;
      }
      setToken(tok);
      const res = await fetch(apiUrl("/api/professional-pricing"), {
        headers: { Authorization: `Bearer ${tok}` },
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(String(out?.error ?? "Your prices could not be loaded."));
        setLoading(false);
        return;
      }
      setData(out as PricingData);
      const initial: Record<string, string> = {};
      for (const f of (out as PricingData).formFees ?? []) {
        initial[f.formCode] = f.customFeeCents > 0 ? String(f.customFeeCents / 100) : "";
      }
      setDrafts(initial);
    } catch {
      setError("Your prices could not be loaded. Nothing was changed.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function postAction(body: Record<string, unknown>, key: string) {
    setBusy((b) => ({ ...b, [key]: true }));
    setNotice("");
    setError("");
    try {
      const res = await fetch(apiUrl("/api/professional-pricing"), {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(String(out?.error ?? "That change could not be saved."));
        return false;
      }
      setNotice(String(out?.note ?? "Saved."));
      await load();
      return true;
    } catch {
      setError("That change could not be saved. Nothing was changed.");
      return false;
    } finally {
      setBusy((b) => ({ ...b, [key]: false }));
    }
  }

  async function savePrice(formCode: string) {
    const raw = (drafts[formCode] ?? "").trim();
    if (raw === "") {
      await postAction({ action: "setPrice", formCode, customFeeCents: 0 }, `price-${formCode}`);
      return;
    }
    const dollars = Number(raw);
    if (!Number.isFinite(dollars) || dollars < 1 || dollars > 10000) {
      setError("Your price must be $1–$10,000, or blank to clear it (the locked price applies).");
      return;
    }
    await postAction(
      { action: "setPrice", formCode, customFeeCents: Math.round(dollars * 100) },
      `price-${formCode}`
    );
  }

  async function saveAddon() {
    const dollars = Number(newAddonPrice);
    if (!newAddonName.trim()) {
      setError("Name your service first.");
      return;
    }
    if (!Number.isFinite(dollars) || dollars < 1 || dollars > 10000) {
      setError("An add-on's price must be $1–$10,000.");
      return;
    }
    const ok = await postAction(
      {
        action: "addAddon",
        name: newAddonName.trim(),
        description: newAddonDesc.trim(),
        priceCents: Math.round(dollars * 100),
      },
      "addon-new"
    );
    if (ok) {
      setNewAddonName("");
      setNewAddonDesc("");
      setNewAddonPrice("");
    }
  }

  if (loading) {
    return (
      <main className="mx-auto max-w-4xl p-4">
        <h1 className="text-xl font-bold">My Prices &amp; Services</h1>
        <p className="mt-1 text-sm text-gray-600">Loading your prices…</p>
      </main>
    );
  }

  if (error && !data) {
    return (
      <main className="mx-auto max-w-4xl p-4">
        <h1 className="text-xl font-bold">My Prices &amp; Services</h1>
        <p className="mt-2 text-sm text-gray-600">{error}</p>
      </main>
    );
  }

  const brand = data?.profile.companyName ?? "Your practice";
  const isFounder = data?.profile.isFounder ?? false;

  return (
    <main className="mx-auto max-w-4xl space-y-6 p-4">
      <div>
        <h1 className="text-xl font-bold">My Prices &amp; Services</h1>
        <p className="mt-1 text-sm text-gray-600">
          {brand} — your storefront menu. The platform&apos;s locked prices are the default: leave a
          price blank and the locked price is charged. Set your own price and your storefront
          charges it — and shows it as yours, never as the platform&apos;s locked price.
        </p>
        <p className="mt-2 text-sm">
          <Link href={appPath(`/p/${data?.profile.slug ?? ""}`)} className="font-semibold text-blue-700 underline">
            View my storefront →
          </Link>
        </p>
        {isFounder ? (
          <p className="mt-2 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            You are the founder — your storefront always uses the platform&apos;s locked prices, so
            your price inputs are off here. You can still offer or withdraw services, and add your
            own services below.
          </p>
        ) : null}
        {notice ? (
          <p className="mt-2 rounded border border-green-300 bg-green-50 px-3 py-2 text-sm text-green-900">
            {notice}
          </p>
        ) : null}
        {error ? (
          <p className="mt-2 rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-900">
            {error}
          </p>
        ) : null}
      </div>

      <section className="rounded border p-4">
        <h2 className="font-semibold">Services — your price per form</h2>
        <p className="mt-1 text-sm text-gray-600">
          One price per form — it applies at Basic, Standard, or Premium (the tier chooses the
          service level, not the price). The whole Family Adjustment Bundle always uses the locked
          bundle price ($999 / $1,799 / $2,799). DIY ($25), Review ($75), Human Review ($199) and
          the speed fees stay locked.
        </p>
        {data && data.formFees.length === 0 ? (
          <p className="mt-3 text-sm text-gray-600">
            No services are listed on your storefront yet — ask the office to list them, then set
            your prices here.
          </p>
        ) : null}
        <ul className="mt-3 space-y-3">
          {(data?.formFees ?? []).map((f) => (
            <li key={f.formCode} className="rounded border border-slate-200 px-3 py-2">
              <p className="font-semibold">
                {f.formCode}
                {!f.isOffered ? <span className="ml-2 text-xs font-normal text-slate-500">(withdrawn)</span> : null}
              </p>
              <p className="mt-1 text-sm text-slate-600">
                Locked: {f.isQuoted ? "Request a quote — no locked price" : lockedLabel(f.locked)}.
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                <label className="flex items-center gap-1">
                  <span>Your price ($):</span>
                  <input
                    type="number"
                    min={1}
                    max={10000}
                    step="1"
                    value={drafts[f.formCode] ?? ""}
                    disabled={isFounder || f.isQuoted}
                    onChange={(e) => setDrafts((d) => ({ ...d, [f.formCode]: e.target.value }))}
                    placeholder="Blank = locked price"
                    className="w-32 rounded border border-slate-300 px-2 py-1"
                  />
                </label>
                <button
                  type="button"
                  disabled={isFounder || f.isQuoted || busy[`price-${f.formCode}`]}
                  onClick={() => void savePrice(f.formCode)}
                  className="rounded bg-slate-900 px-3 py-1 font-semibold text-white disabled:opacity-50"
                >
                  {busy[`price-${f.formCode}`] ? "Saving…" : "Save price"}
                </button>
                <label className="flex items-center gap-1">
                  <input
                    type="checkbox"
                    checked={f.isOffered}
                    disabled={busy[`offered-${f.formCode}`]}
                    onChange={(e) =>
                      void postAction(
                        { action: "setOffered", formCode: f.formCode, isOffered: e.target.checked },
                        `offered-${f.formCode}`
                      )
                    }
                  />
                  <span>Offered on my storefront</span>
                </label>
              </div>
              {f.isQuoted ? (
                <p className="mt-1 text-xs text-slate-500">
                  This form is priced by quote — you cannot set a price on it here.
                </p>
              ) : f.customFeeCents > 0 ? (
                <p className="mt-1 text-xs text-slate-500">
                  Your price: {fmt(f.customFeeCents)} — charged at any tier, shown as yours.
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded border p-4">
        <h2 className="font-semibold">Locked services — set by the platform, never changeable</h2>
        <p className="mt-1 text-sm text-gray-600">
          These 9 services carry locked prices. They are offered on your storefront as listed, and
          their prices cannot be changed here — or anywhere else.
        </p>
        <ul className="mt-2 space-y-1 text-sm">
          {(data?.lockedAddons ?? []).map((a) => (
            <li key={a.name} className="flex justify-between gap-2">
              <span>{a.name}</span>
              <span className="font-semibold">{fmt(a.priceCents)} (locked)</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded border p-4">
        <h2 className="font-semibold">Your own services</h2>
        <p className="mt-1 text-sm text-gray-600">
          Services you add yourself — shown on your storefront as yours. They are billed separately
          by you, NOT in the Stripe payment at checkout. A locked service&apos;s name cannot be reused.
        </p>
        <ul className="mt-2 space-y-2">
          {(data?.addons ?? [])
            .filter((a) => !a.isLockedPrice)
            .map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 px-3 py-2 text-sm">
                <span>
                  <strong>{a.name}</strong> — {fmt(a.priceCents)}
                  {a.description ? <span className="text-slate-500"> — {a.description}</span> : null}
                  {!a.isActive ? <span className="ml-2 text-slate-500">(hidden)</span> : null}
                </span>
                <span className="flex gap-2">
                  <button
                    type="button"
                    disabled={busy[`addon-${a.id}`]}
                    onClick={() =>
                      void postAction(
                        { action: "setAddonActive", addonId: a.id, isActive: !a.isActive },
                        `addon-${a.id}`
                      )
                    }
                    className="rounded border border-slate-300 px-2 py-1 font-semibold"
                  >
                    {a.isActive ? "Hide" : "Show"}
                  </button>
                  <button
                    type="button"
                    disabled={busy[`addon-del-${a.id}`]}
                    onClick={() => void postAction({ action: "deleteAddon", addonId: a.id }, `addon-del-${a.id}`)}
                    className="rounded border border-red-300 px-2 py-1 font-semibold text-red-700"
                  >
                    Remove
                  </button>
                </span>
              </li>
            ))}
        </ul>
        <div className="mt-3 space-y-2 rounded border border-slate-200 p-3">
          <p className="text-sm font-semibold">Add your own service</p>
          <label className="block text-sm">
            <span>Name</span>
            <input
              type="text"
              value={newAddonName}
              maxLength={120}
              onChange={(e) => setNewAddonName(e.target.value)}
              className="mt-1 w-full rounded border border-slate-300 px-2 py-1"
            />
          </label>
          <label className="block text-sm">
            <span>Description (optional)</span>
            <input
              type="text"
              value={newAddonDesc}
              maxLength={500}
              onChange={(e) => setNewAddonDesc(e.target.value)}
              className="mt-1 w-full rounded border border-slate-300 px-2 py-1"
            />
          </label>
          <label className="block text-sm">
            <span>Price ($)</span>
            <input
              type="number"
              min={1}
              max={10000}
              step="1"
              value={newAddonPrice}
              onChange={(e) => setNewAddonPrice(e.target.value)}
              className="mt-1 w-32 rounded border border-slate-300 px-2 py-1"
            />
          </label>
          <button
            type="button"
            disabled={busy["addon-new"]}
            onClick={() => void saveAddon()}
            className="rounded bg-slate-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
          >
            {busy["addon-new"] ? "Adding…" : "Add service"}
          </button>
        </div>
      </section>
    </main>
  );
}
