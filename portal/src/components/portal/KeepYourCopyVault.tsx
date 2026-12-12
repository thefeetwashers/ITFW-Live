// KeepYourCopyVault — the REAL Keep-Your-Copy Vault card
// (Dec 12, 2026, Expert Additions #6).
//
// Membership lists a Keep-Your-Copy Vault (pricing §6); until now
// no real client surface stood behind that name. This card reads
// GET /api/vault with the signed-in client's token: their own
// documents across all their cases (metadata + download) and
// their paid receipts (PDF download). Honest states only:
// checking / sign-in / not-connected / error / empty ("Nothing
// here yet — documents from your cases will appear here").
// NO example data is ever rendered in this real branch.
"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { getSupabase } from "@/lib/supabase";
import { apiUrl } from "@/lib/apiPath";
import type { VaultDocumentItem, VaultReceiptItem } from "@/lib/keepYourCopyVault";

type State =
  | { kind: "checking" }
  | { kind: "no-session" }
  | { kind: "not-configured" }
  | { kind: "error"; message: string }
  | { kind: "ready"; documents: VaultDocumentItem[]; receipts: VaultReceiptItem[] };

function money(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

export default function KeepYourCopyVault() {
  const [state, setState] = useState<State>({ kind: "checking" });
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const sb = getSupabase();
      if (!sb) { if (!cancelled) setState({ kind: "not-configured" }); return; }
      const { data } = await sb.auth.getSession();
      const token = data.session?.access_token;
      if (!token) { if (!cancelled) setState({ kind: "no-session" }); return; }
      try {
        const res = await fetch(apiUrl("/api/vault"), { headers: { Authorization: `Bearer ${token}` } });
        const body = (await res.json().catch(() => ({}))) as {
          ok?: boolean; error?: string; documents?: VaultDocumentItem[]; receipts?: VaultReceiptItem[];
        };
        if (cancelled) return;
        if (res.status === 501) { setState({ kind: "not-configured" }); return; }
        if (!res.ok || !body.ok) {
          setState({ kind: "error", message: body.error ?? "Your vault could not be read. Try again in a moment." });
          return;
        }
        setState({
          kind: "ready",
          documents: Array.isArray(body.documents) ? body.documents : [],
          receipts: Array.isArray(body.receipts) ? body.receipts : [],
        });
      } catch {
        if (!cancelled) setState({ kind: "not-configured" });
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const download = useCallback(async (qs: string, fallbackName: string) => {
    setNote(null);
    const sb = getSupabase();
    const { data } = (await sb?.auth.getSession()) ?? { data: { session: null } };
    const token = data.session?.access_token;
    if (!token) { setNote("Sign in first to download your copy."); return; }
    try {
      const res = await fetch(apiUrl(`/api/vault/download?${qs}`), {
        headers: { Authorization: `Bearer ${token}` },
      });
      const ct = res.headers.get("content-type") ?? "";
      if (ct.includes("application/pdf")) {
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url; a.download = fallbackName; a.click();
        URL.revokeObjectURL(url);
        return;
      }
      const body = (await res.json().catch(() => ({}))) as { signedUrl?: string; error?: string };
      if (res.ok && body.signedUrl) { window.open(body.signedUrl, "_blank", "noopener"); return; }
      setNote(body.error ?? "Download is not available for this item yet.");
    } catch {
      setNote("Download is not available for this item yet — please try again in a moment.");
    }
  }, []);

  return (
    <section aria-labelledby="keep-your-copy-heading" className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
      <h2 id="keep-your-copy-heading" className="text-base font-semibold">Keep-Your-Copy Vault</h2>
      <p className="mt-1 text-sm text-slate-600">
        Your own copies — every document on your cases and every paid receipt — kept here for you to download any time.
      </p>
      <div className="mt-3">
        {state.kind === "checking" && <p className="text-sm text-slate-600">Checking your vault…</p>}
        {state.kind === "no-session" && (
          <p className="rounded border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-700">
            Sign in to see your copies.{" "}
            <Link href="/login" className="font-semibold text-blue-700 underline">Sign in →</Link>
          </p>
        )}
        {state.kind === "not-configured" && (
          <p className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            Your vault cannot be read right now — the records are not connected. Nothing is shown until they are.
          </p>
        )}
        {state.kind === "error" && (
          <p className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">{state.message}</p>
        )}
        {state.kind === "ready" && state.documents.length === 0 && state.receipts.length === 0 && (
          <p className="rounded border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-700">
            Nothing here yet — documents from your cases will appear here, and so will your paid receipts.
          </p>
        )}
        {state.kind === "ready" && state.documents.length > 0 && (
          <>
            <h3 className="text-sm font-semibold">Your documents</h3>
            <ul className="mt-2 space-y-2 text-sm">
              {state.documents.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 px-3 py-2">
                  <span>
                    <span className="font-medium">{d.fileName}</span>
                    <span className="block text-xs text-slate-500">
                      {d.caseLabel}{d.form ? ` · ${d.form}` : ""} · {d.vaultCategory} · uploaded {d.uploadedAt ? d.uploadedAt.slice(0, 10) : "date not recorded"} · review: {d.reviewStatus}
                    </span>
                  </span>
                  <button type="button" className="rounded bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white"
                    onClick={() => void download(`documentId=${encodeURIComponent(d.id)}`, d.fileName)}>
                    Download your copy
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
        {state.kind === "ready" && state.receipts.length > 0 && (
          <>
            <h3 className="mt-4 text-sm font-semibold">Your paid receipts</h3>
            <ul className="mt-2 space-y-2 text-sm">
              {state.receipts.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 px-3 py-2">
                  <span>
                    <span className="font-medium">{r.description}</span>
                    <span className="block text-xs text-slate-500">
                      {r.date ? r.date.slice(0, 10) : "date not recorded"} · Paid · our fee {money(r.serviceFeeCents)} · USCIS fee {money(r.uscisFeeCents)} · total {money(r.totalCents)}
                    </span>
                  </span>
                  <button type="button" className="rounded bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white"
                    onClick={() => void download(`invoiceId=${encodeURIComponent(r.id)}`, `receipt-${r.id}.pdf`)}>
                    Download receipt (PDF)
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
        {note && <p className="mt-2 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">{note}</p>}
      </div>
    </section>
  );
}
