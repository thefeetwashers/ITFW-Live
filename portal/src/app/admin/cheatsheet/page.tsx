"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { getSupabase } from "@/lib/supabase";
import BackOfficeSidebar from "@/components/layout/BackOfficeSidebar";
import type {
  CheatsheetForm,
  OwnerCheatsheet,
  ServedBundle,
} from "@/lib/ownerCheatsheet";

// Admin — Filing Bundles Cheatsheet (owner / admin only).
//
// This page contains NONE of the cheatsheet content: it fetches
// it from GET /api/admin/cheatsheet, which serves it only after
// the server-side gate (Bearer <redacted> -> account row; role
// 'admin' via requireAdmin — the same base gate as the Money
// Ladder — or the founder's own account id, a cheatsheet-only
// widening from Dec 10, 2026). A signed-in preparer (other than
// the founder herself) or client gets a 403 from that route and
// sees an error here — never the content. The content lives in
// src/lib/ownerCheatsheet.ts (server-only; this page imports
// types only), so nothing leaks through the client bundle.
//
// Fee honesty in the render: OUR service fee (locked Dec 10,
// 2026 flat model) and the GOVERNMENT fee (USCIS / Dept. of
// State, as the founder's sheet states it) are always separate
// labelled lines — never one combined number. Every government
// fee line carries "verify current amount before quoting".
//
// Packet check-offs (per form, saved in this browser only) mirror
// the paper sheet's "Packet Check-Off" use: check each form as
// it is completed and placed in the client's packet.
type LoadState =
  | { kind: "loading" }
  | { kind: "signed_out" }
  | { kind: "error"; message: string }
  | { kind: "ready"; cheatsheet: OwnerCheatsheet };

const CHECKS_KEY = "owner-cheatsheet-checks-v1";

function govFeeLabel(form: CheatsheetForm): string {
  if (form.govFeeKind === "state") return "Dept. of State / NVC government fee";
  if (form.govFeeKind === "none") return "Government fee";
  return "USCIS government fee";
}

function countedInBundle(form: CheatsheetForm, bundle: ServedBundle): boolean {
  const first = form.code.split(/[\s/]/)[0];
  return bundle.billableForms.includes(first) || bundle.billableForms.includes(form.code);
}

function FormRow({
  form,
  bundle,
  checked,
  onToggle,
}: {
  form: CheatsheetForm;
  bundle: ServedBundle;
  checked: boolean;
  onToggle: () => void;
}) {
  const counted = countedInBundle(form, bundle);
  return (
    <li className="border-t border-slate-200 py-3 first:border-t-0">
      <div className="flex items-start gap-3">
        <input
          type="checkbox"
          checked={checked}
          onChange={onToggle}
          className="mt-1 h-4 w-4 shrink-0 print:hidden"
          aria-label={`Mark ${form.code} placed in packet`}
        />
        <div className="min-w-0 flex-1">
          <p className="text-sm">
            <span className="font-mono font-bold text-slate-900">{form.code}</span>{" "}
            <span className="font-semibold text-slate-900">{form.name}</span>{" "}
            <span className="ml-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
              {form.requirement}
            </span>
            {checked && (
              <span className="ml-1 rounded-full bg-green-100 px-2 py-0.5 text-xs font-semibold text-green-800">
                In packet ✓
              </span>
            )}
          </p>
          {form.path && (
            <p className="mt-0.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
              {form.path}
            </p>
          )}
          <p className="mt-1 text-sm text-slate-700">{form.description}</p>
          {form.optionsNote && (
            <p className="mt-1 text-xs text-slate-600">
              <b>Client&apos;s options:</b> DIY — client can file · Preparer —
              clerical help only · Attorney / DOJ recommended
            </p>
          )}
          <div className="mt-2 space-y-1 text-sm">
            <p className="rounded bg-emerald-50 px-2 py-1 text-emerald-900">
              <b>Our service fee:</b>{" "}
              {form.serviceNote ??
                (counted
                  ? "counted in the bundle price above"
                  : "not counted in the bundle price ($0 for this form in this bundle — rides with / conditional)")}
            </p>
            <p className="rounded bg-slate-50 px-2 py-1 text-slate-800">
              <b>{govFeeLabel(form)}:</b>{" "}
              {form.govFee ?? "confirm current amount at uscis.gov/fees"}
              {form.govFeeNote ? ` · ${form.govFeeNote}` : ""} —{" "}
              <i>verify current amount before quoting</i>
            </p>
          </div>
        </div>
      </div>
    </li>
  );
}

function BundleCard({
  bundle,
  checks,
  onToggle,
}: {
  bundle: ServedBundle;
  checks: Record<string, boolean>;
  onToggle: (key: string) => void;
}) {
  const done = bundle.forms.filter(
    (_, i) => checks[`${bundle.number}:${i}`]
  ).length;
  const complete = bundle.forms.length > 0 && done === bundle.forms.length;
  return (
    <section
      className="rounded-lg border border-slate-300 bg-white px-5 py-5 print:border-slate-400"
      aria-label={`Bundle ${bundle.number}: ${bundle.title}`}
    >
      <header>
        <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
          Bundle {bundle.number} · {bundle.category}
        </p>
        <h3 className="mt-1 text-lg font-bold text-slate-900">{bundle.title}</h3>
        <p className="mt-2 rounded bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
          <b>Our service fee — Prepared With You bundle price: {bundle.serviceFee.headline}.</b>{" "}
          {bundle.serviceFee.detail}
        </p>
        <p className="mt-2 text-sm text-slate-700">{bundle.intro}</p>
        <p className="mt-2 text-sm text-slate-600">
          <b>Filing stage:</b> {bundle.stagesSummary}
        </p>
        {bundle.forms.length > 0 && (
          <p className="mt-2 text-xs font-semibold text-slate-600 print:hidden">
            Packet check-off: {done} of {bundle.forms.length} forms in the
            packet
            {complete ? " — Bundle complete ✓" : ""}
          </p>
        )}
      </header>

      {bundle.stages.length > 0 && (
        <ol className="mt-3 space-y-1 text-sm text-slate-700">
          {bundle.stages.map((s) => (
            <li key={s.title}>
              <b>{s.title}:</b> {s.detail}
            </li>
          ))}
        </ol>
      )}

      <ul className="mt-2">
        {bundle.forms.map((form, i) => (
          <FormRow
            key={`${form.code}-${i}`}
            form={form}
            bundle={bundle}
            checked={!!checks[`${bundle.number}:${i}`]}
            onToggle={() => onToggle(`${bundle.number}:${i}`)}
          />
        ))}
      </ul>

      {bundle.notes.map((n) => (
        <p
          key={n.slice(0, 40)}
          className="mt-3 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900"
        >
          {n}
        </p>
      ))}
      {bundle.proofToGather && (
        <p className="mt-3 text-sm text-slate-700">
          <b>Proof to gather:</b> {bundle.proofToGather}
        </p>
      )}
      {bundle.sponsorCheck && (
        <p className="mt-2 text-sm text-slate-700">
          <b>Sponsor check:</b> before any I-864 packet goes out, run the
          Sponsor Qualifier calculator against the current Form I-864P poverty
          guidelines — household size, sponsor income, and joint-sponsor need
          must check out first.
        </p>
      )}
    </section>
  );
}

export default function AdminCheatsheetPage() {
  const [load, setLoad] = useState<LoadState>({ kind: "loading" });
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string>("All");
  const [checks, setChecks] = useState<Record<string, boolean>>({});

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const sb = getSupabase();
      if (!sb) {
        if (!cancelled)
          setLoad({
            kind: "error",
            message:
              "Supabase is not connected in this build, so the cheatsheet cannot be read.",
          });
        return;
      }
      const { data } = await sb.auth.getSession();
      const token = data.session?.access_token;
      if (!token) {
        if (!cancelled) setLoad({ kind: "signed_out" });
        return;
      }
      try {
        const res = await fetch("/api/admin/cheatsheet", {
          headers: { Authorization: `Bearer ${token}` },
        });
        const body = (await res.json()) as {
          ok?: boolean;
          cheatsheet?: OwnerCheatsheet;
          error?: string;
        };
        if (cancelled) return;
        if (!res.ok || !body.ok || !body.cheatsheet) {
          setLoad({
            kind: "error",
            message: body.error ?? "The cheatsheet could not be read.",
          });
          return;
        }
        setLoad({ kind: "ready", cheatsheet: body.cheatsheet });
      } catch {
        if (!cancelled)
          setLoad({
            kind: "error",
            message: "The cheatsheet could not be read. Try again.",
          });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(CHECKS_KEY);
      if (raw) setChecks(JSON.parse(raw) as Record<string, boolean>);
    } catch {
      /* check-offs are a convenience — never block the tool */
    }
  }, []);

  const toggle = (key: string) => {
    setChecks((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        window.localStorage.setItem(CHECKS_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  const resetChecks = () => {
    setChecks({});
    try {
      window.localStorage.removeItem(CHECKS_KEY);
    } catch {
      /* ignore */
    }
  };

  const sheet = load.kind === "ready" ? load.cheatsheet : null;

  const categories = useMemo(() => {
    if (!sheet) return ["All"];
    return ["All", ...Array.from(new Set(sheet.bundles.map((b) => b.category)))];
  }, [sheet]);

  const visibleBundles = useMemo(() => {
    if (!sheet) return [];
    const q = query.trim().toLowerCase();
    return sheet.bundles
      .filter((b) => category === "All" || b.category === category)
      .map((b) => {
        if (!q) return b;
        const titleHit =
          b.title.toLowerCase().includes(q) ||
          String(b.number) === q ||
          b.category.toLowerCase().includes(q);
        if (titleHit) return b;
        const forms = b.forms.filter(
          (f) =>
            f.code.toLowerCase().includes(q) ||
            f.name.toLowerCase().includes(q)
        );
        return forms.length > 0 ? { ...b, forms } : null;
      })
      .filter((b): b is ServedBundle => b !== null);
  }, [sheet, query, category]);

  const totalForms = sheet
    ? sheet.bundles.reduce((n, b) => n + b.forms.length, 0)
    : 0;
  const totalChecked = sheet
    ? sheet.bundles.reduce(
        (n, b) =>
          n + b.forms.filter((_, i) => checks[`${b.number}:${i}`]).length,
        0
      )
    : 0;

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col lg:flex-row">
      <BackOfficeSidebar />
      <main className="cmd-scope min-w-0 flex-1 px-4 py-8">
      <header className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">
          Filing Bundles Cheatsheet — Owner
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          The founder&apos;s desk reference for live client conversations —
          all 16 bundles, every form, our locked service fee and the
          government fee on separate lines. Owner / admin only: this page
          holds no content until the server confirms an owner login.
        </p>
      </header>

      <nav className="mb-6 flex flex-wrap gap-2 text-sm print:hidden" aria-label="Admin views">
        <Link href="/admin" className="rounded-full border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:border-blue-400">
          Owner
        </Link>
        <Link href="/admin/verifications" className="rounded-full border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:border-blue-400">
          Verification Queue
        </Link>
        <Link href="/admin/clients" className="rounded-full border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:border-blue-400">
          Clients
        </Link>
        <Link href="/admin/payments" className="rounded-full border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:border-blue-400">
          Payments &amp; Subscriptions
        </Link>
        <Link href="/admin/cases" className="rounded-full border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:border-blue-400">
          All Cases
        </Link>
        <Link href="/admin/money-ladder" className="rounded-full border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:border-blue-400">
          Money Ladder (Example)
        </Link>
        <Link href="/admin/cheatsheet" className="rounded-full border border-blue-600 bg-blue-600 px-3 py-1.5 font-medium text-white">
          Filing Bundles Cheatsheet — Owner
        </Link>
      </nav>

      {load.kind === "loading" && (
        <p className="text-sm text-slate-600">Loading the cheatsheet…</p>
      )}
      {load.kind === "signed_out" && (
        <p className="rounded border border-slate-300 bg-white px-4 py-6 text-sm text-slate-600">
          Sign in with your founder account — or the admin spare key — to
          see this cheatsheet.{" "}
          <a className="font-semibold text-blue-700 underline" href="/login">
            Sign in →
          </a>
        </p>
      )}
      {load.kind === "error" && (
        <p className="rounded border border-red-300 bg-red-50 px-4 py-6 text-sm text-red-800">
          {load.message}
        </p>
      )}

      {sheet && (
        <div className="space-y-6">
          <p className="rounded border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            {sheet.ownerNote}
          </p>

          <div className="rounded-lg border border-slate-300 bg-white px-5 py-4 print:hidden">
            <label className="block text-sm font-semibold text-slate-900" htmlFor="cheatsheet-search">
              Search by bundle or form — try I-130, I-821, or N-400
            </label>
            <input
              id="cheatsheet-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search bundles and forms…"
              className="mt-2 w-full rounded border border-slate-300 px-3 py-2 text-sm"
            />
            <div className="mt-3 flex flex-wrap gap-2">
              {categories.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCategory(c)}
                  className={
                    category === c
                      ? "rounded-full border border-blue-600 bg-blue-600 px-3 py-1.5 text-sm font-medium text-white"
                      : "rounded-full border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:border-blue-400"
                  }
                >
                  {c === "All" ? "All 16" : c}
                </button>
              ))}
            </div>
            <p className="mt-3 text-xs text-slate-600">
              Packet check-off progress: {totalChecked} of {totalForms} forms
              checked (saved in this browser only).{" "}
              <button type="button" onClick={resetChecks} className="font-semibold text-blue-700 underline">
                Reset all checks
              </button>{" "}
              ·{" "}
              <button type="button" onClick={() => window.print()} className="font-semibold text-blue-700 underline">
                Print the sheet
              </button>
            </p>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            {sheet.headerAlerts.map((a) => (
              <div key={a.title} className="rounded-lg border border-slate-300 bg-white px-4 py-4">
                <h2 className="text-sm font-bold text-slate-900">{a.title}</h2>
                <p className="mt-1 text-sm text-slate-700">{a.body}</p>
              </div>
            ))}
          </div>

          <section className="rounded-lg border border-red-300 bg-red-50 px-5 py-4">
            <h2 className="text-base font-bold text-red-900">{sheet.policyAlert.title}</h2>
            <p className="mt-1 text-sm text-red-900">{sheet.policyAlert.body}</p>
          </section>

          <section className="rounded-lg border border-slate-300 bg-white px-5 py-4">
            <h2 className="text-base font-bold text-slate-900">{sheet.clientChooses.title}</h2>
            <ul className="mt-2 list-disc space-y-2 pl-5 text-sm text-slate-700">
              {sheet.clientChooses.points.map((p) => (
                <li key={p.slice(0, 32)}>{p}</li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-slate-600">
              How to read this sheet: {sheet.howToRead.join(" · ")}
            </p>
          </section>

          <section className="rounded-lg border border-slate-300 bg-white px-5 py-4">
            <h2 className="text-base font-bold text-slate-900">Before You Mail — The 4 Gates</h2>
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              {sheet.fourGates.map((g) => (
                <div key={g.title} className="rounded border border-slate-200 px-3 py-2">
                  <p className="text-sm font-bold text-slate-900">{g.title}</p>
                  <p className="mt-1 text-sm text-slate-700">{g.body}</p>
                </div>
              ))}
            </div>
            <h3 className="mt-4 text-sm font-bold text-slate-900">Red Flags &amp; Traps</h3>
            <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-slate-700">
              {sheet.redFlags.map((r) => (
                <li key={r.slice(0, 40)}>{r}</li>
              ))}
            </ul>
            <h3 className="mt-4 text-sm font-bold text-slate-900">Deadlines That Drive These Bundles</h3>
            <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-slate-700">
              {sheet.deadlines.map((d) => (
                <li key={d.label}>
                  <b>{d.label}:</b> {d.body}
                </li>
              ))}
            </ul>
            <p className="mt-3 text-sm text-slate-700">
              <b>Dec 1, 2026 Lockbox Change:</b> {sheet.lockboxNote}
            </p>
          </section>

          {visibleBundles.length === 0 && (
            <p className="rounded border border-slate-300 bg-white px-4 py-6 text-sm text-slate-600">
              No bundle matches that search. Try a form number like I-130,
              I-821, or N-400.
            </p>
          )}
          {visibleBundles.map((b) => (
            <BundleCard key={b.number} bundle={b} checks={checks} onToggle={toggle} />
          ))}

          <section className="rounded-lg border-2 border-blue-600 bg-white px-5 py-5">
            <h2 className="text-lg font-bold text-slate-900">{sheet.n565.title}</h2>
            <p className="mt-1 text-sm text-slate-700">{sheet.n565.intro}</p>
            <ul className="mt-2">
              {sheet.n565.forms.map((form) => (
                <li key={form.code} className="border-t border-slate-200 py-3 first:border-t-0">
                  <p className="text-sm">
                    <span className="font-mono font-bold text-slate-900">{form.code}</span>{" "}
                    <span className="font-semibold text-slate-900">{form.name}</span>
                  </p>
                  <p className="mt-1 text-sm text-slate-700">{form.description}</p>
                  <div className="mt-2 space-y-1 text-sm">
                    {form.serviceNote && (
                      <p className="rounded bg-emerald-50 px-2 py-1 text-emerald-900">
                        <b>Our service fee:</b> {form.serviceNote.replace(/^Our service fee: /, "")}
                      </p>
                    )}
                    <p className="rounded bg-slate-50 px-2 py-1 text-slate-800">
                      <b>{govFeeLabel(form)}:</b>{" "}
                      {form.govFee ?? "confirm current amount at uscis.gov/fees"}
                      {form.govFeeNote ? ` · ${form.govFeeNote}` : ""} —{" "}
                      <i>verify current amount before quoting</i>
                    </p>
                  </div>
                </li>
              ))}
            </ul>
            {sheet.n565.notes.map((n) => (
              <p key={n.slice(0, 40)} className="mt-2 text-sm text-slate-700">{n}</p>
            ))}
          </section>

          <section className="rounded-lg border border-slate-300 bg-white px-5 py-4">
            <h2 className="text-base font-bold text-slate-900">
              Single-Form Finder — When a Client Needs Just One Application
            </h2>
            <p className="mt-1 text-sm text-slate-700">
              Not every client needs a full bundle. If a single form uncovers a
              bigger case (a waiver, a deadline, a prior removal), show the
              client their options — DIY, preparer clerical help only, or
              Attorney / DOJ (recommended).
            </p>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-300 text-slate-900">
                    <th className="py-2 pr-3">Form</th>
                    <th className="py-2 pr-3">File it alone when…</th>
                    <th className="py-2">Watch out</th>
                  </tr>
                </thead>
                <tbody>
                  {sheet.singleFormFinder.map((r) => (
                    <tr key={r.form} className="border-b border-slate-100 align-top">
                      <td className="py-2 pr-3 font-mono font-bold">{r.form}</td>
                      <td className="py-2 pr-3">{r.when}</td>
                      <td className="py-2">{r.watchOut}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="rounded-lg border border-slate-300 bg-white px-5 py-4">
            <h2 className="text-base font-bold text-slate-900">Fee Spot-Checks</h2>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <tbody>
                  {sheet.feeSpotChecks.map((r) => (
                    <tr key={r.label} className="border-b border-slate-100">
                      <td className="py-1.5 pr-3 font-semibold">{r.label}</td>
                      <td className="py-1.5">{r.value}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-xs text-slate-600">{sheet.feeSpotCheckNote}</p>
            <h3 className="mt-4 text-sm font-bold text-slate-900">Staff Seat (Dec 12, 2026)</h3>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <tbody>
                  {sheet.staffSeatFacts.map((r) => (
                    <tr key={r.label} className="border-b border-slate-100">
                      <td className="py-1.5 pr-3 font-semibold">{r.label}</td>
                      <td className="py-1.5">{r.value}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="rounded-lg border border-slate-300 bg-white px-5 py-4">
            <h2 className="text-base font-bold text-slate-900">Non-Attorney Disclosure</h2>
            <p className="mt-1 whitespace-pre-line text-sm text-slate-700">{sheet.disclosure}</p>
          </section>
        </div>
      )}
      </main>
    </div>
  );
}
