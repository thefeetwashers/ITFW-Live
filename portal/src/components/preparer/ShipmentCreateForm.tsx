// Mailing record for a case — preparer dashboard.
// Real data only: POST / GET /api/case-shipments for the open
// assigned case. What was mailed is saved as the record's contents
// note, so the client's tracker shows the mailing from the real
// record. The USCIS lockbox suggestion comes from
// src/lib/lockboxAddresses.ts (verified addresses only) and always
// carries its source + verification date — addresses change, so the
// caution to re-check USCIS the week of mailing is printed with it.
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { getSupabase } from "@/lib/supabase";
import { apiUrl } from "@/lib/apiPath";
import {
  LOCKBOX_ADDRESSES,
  LOCKBOX_CATEGORIES,
  suggestFilingAddress,
} from "@/lib/lockboxAddresses";

const RECORD_TYPES = [
  { value: "outgoing_packet", label: "Outgoing packet — mailed to USCIS" },
  { value: "uscis_receipt", label: "USCIS receipt notice received" },
  { value: "biometrics", label: "Biometrics notice received" },
  { value: "rfe", label: "RFE notice received" },
  { value: "approval", label: "Approval notice received" },
] as const;

const RECORD_TYPE_LABELS: Record<string, string> = Object.fromEntries(
  RECORD_TYPES.map((t) => [t.value, t.label])
);

const CARRIERS = ["USPS", "FedEx", "UPS", "USCIS"] as const;
const ADDRESS_CARRIERS = ["USPS", "FedEx", "UPS", "DHL"] as const;

interface Shipment {
  id: string;
  recordType: string;
  trackingOrReceiptNumber: string;
  carrierOrAgency: string;
  actionDeadline: string | null;
  contentsNote: string | null;
  createdAt: string;
}

async function bearerToken(): Promise<string | null> {
  const sb = getSupabase();
  if (!sb) return null;
  const { data } = await sb.auth.getSession();
  return data.session?.access_token ?? null;
}

export default function ShipmentCreateForm({
  caseId,
  caseLabel,
}: {
  caseId: string | null;
  caseLabel?: string;
}) {
  const [shipments, setShipments] = useState<Shipment[]>([]);
  const [listError, setListError] = useState<string | null>(null);
  const [contents, setContents] = useState("");
  const [recordType, setRecordType] = useState<string>("outgoing_packet");
  const [carrier, setCarrier] = useState<string>("USPS");
  const [tracking, setTracking] = useState("");
  const [deadline, setDeadline] = useState("");
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedNote, setSavedNote] = useState<string | null>(null);

  const [category, setCategory] = useState<string>(LOCKBOX_CATEGORIES[0]?.id ?? "");
  const [state, setState] = useState("FL");
  const [addressCarrier, setAddressCarrier] = useState<string>("USPS");

  const states = useMemo(() => {
    const found = new Set<string>();
    for (const row of LOCKBOX_ADDRESSES) {
      const rowStates: unknown = row.states;
      if (Array.isArray(rowStates)) {
        for (const s of rowStates) if (typeof s === "string") found.add(s);
      } else if (typeof rowStates === "string") {
        found.add(rowStates);
      }
    }
    return Array.from(found).sort();
  }, []);

  const suggestion = useMemo(
    () => (category && state ? suggestFilingAddress(category, state, addressCarrier) : null),
    [category, state, addressCarrier]
  );

  const load = useCallback(async () => {
    if (!caseId) return;
    setListError(null);
    try {
      const token = await bearerToken();
      if (!token) {
        setListError("Sign in first — this case's mailing records could not be read.");
        return;
      }
      const res = await fetch(apiUrl(`/api/case-shipments?caseId=${encodeURIComponent(caseId)}`), {
        headers: { Authorization: `Bearer ${token}` },
      });
      const body = (await res.json()) as { ok?: boolean; shipments?: Shipment[] };
      if (!res.ok || !body.ok) {
        setListError("This case's mailing records could not be read — nothing is shown. Try again in a moment.");
        return;
      }
      setShipments(Array.isArray(body.shipments) ? body.shipments : []);
    } catch {
      setListError("This case's mailing records could not be read — nothing is shown. Try again in a moment.");
    }
  }, [caseId]);

  useEffect(() => {
    void load();
  }, [load]);

  const submit = async () => {
    if (!caseId || busy || !contents.trim() || !tracking.trim()) return;
    setBusy(true);
    setSaveError(null);
    setSavedNote(null);
    try {
      const token = await bearerToken();
      if (!token) {
        setSaveError("Sign in first — the mailing record was not saved.");
        return;
      }
      const res = await fetch(apiUrl("/api/case-shipments"), {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          caseId,
          recordType,
          carrierOrAgency: carrier,
          trackingOrReceiptNumber: tracking.trim(),
          contentsNote: contents.trim(),
          ...(deadline ? { actionDeadline: deadline } : {}),
        }),
      });
      const body = (await res.json().catch(() => ({}))) as { ok?: boolean; contentsNoteSaved?: boolean };
      if (!res.ok || !body.ok) {
        setSaveError("The mailing record could not be saved — it is not on the case. Try again in a moment.");
        return;
      }
      setSavedNote(
        body.contentsNoteSaved === false
          ? "Saved — the client's tracker now shows this mailing from the real record. Note: the contents note will save once the newest update is applied."
          : "Saved — the client's tracker now shows this mailing from the real record."
      );
      setContents("");
      setTracking("");
      setDeadline("");
      await load();
    } catch {
      setSaveError("The mailing record could not be saved — it is not on the case. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      aria-labelledby="shipment-create-heading"
      className="rounded-lg border border-slate-300 bg-white p-4 shadow-sm"
    >
      <h2 id="shipment-create-heading" className="text-lg font-semibold">
        Mailing Record — What Was Sent, With Proof
      </h2>
      <p className="mt-1 text-sm text-slate-600">
        {caseLabel ? `${caseLabel}. ` : ""}Saving a mailing here puts it on the
        client&apos;s tracker from the real record.
      </p>

      {!caseId ? (
        <p role="status" className="mt-3 rounded border border-slate-300 bg-slate-50 p-3 text-sm text-slate-600">
          Pick an assigned case — mailing records live on the case.
        </p>
      ) : (
        <>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="block text-sm">
              <span className="font-medium">What was mailed</span>
              <input
                type="text"
                value={contents}
                onChange={(e) => setContents(e.target.value)}
                placeholder="I-485 packet with G-1450"
                className="mt-1 w-full rounded border border-slate-300 px-2 py-1 text-sm"
              />
            </label>
            <label className="block text-sm">
              <span className="font-medium">Record type</span>
              <select
                value={recordType}
                onChange={(e) => setRecordType(e.target.value)}
                className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1 text-sm"
              >
                {RECORD_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm">
              <span className="font-medium">Carrier</span>
              <select
                value={carrier}
                onChange={(e) => setCarrier(e.target.value)}
                className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1 text-sm"
              >
                {CARRIERS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm">
              <span className="font-medium">Tracking / receipt number</span>
              <input
                type="text"
                value={tracking}
                onChange={(e) => setTracking(e.target.value)}
                className="mt-1 w-full rounded border border-slate-300 px-2 py-1 text-sm"
              />
            </label>
            <label className="block text-sm">
              <span className="font-medium">Action deadline (optional)</span>
              <input
                type="date"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                className="mt-1 w-full rounded border border-slate-300 px-2 py-1 text-sm"
              />
            </label>
          </div>

          <div className="mt-4 rounded border border-slate-200 bg-slate-50 p-3">
            <h3 className="text-sm font-semibold">USCIS lockbox — where this mails to</h3>
            <div className="mt-2 grid gap-3 sm:grid-cols-3">
              <label className="block text-sm">
                <span className="font-medium">Category</span>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1 text-sm"
                >
                  {LOCKBOX_CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-sm">
                <span className="font-medium">State</span>
                <select
                  value={state}
                  onChange={(e) => setState(e.target.value)}
                  className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1 text-sm"
                >
                  {states.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-sm">
                <span className="font-medium">Mailing by</span>
                <select
                  value={addressCarrier}
                  onChange={(e) => setAddressCarrier(e.target.value)}
                  className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1 text-sm"
                >
                  {ADDRESS_CARRIERS.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {suggestion ? (
              <div className="mt-3 text-sm">
                <p className="font-semibold text-slate-800">{suggestion.row.lockboxName}</p>
                <p className="mt-1 whitespace-pre-line text-slate-700">{suggestion.address}</p>
                <p className="mt-2 text-xs text-slate-500">
                  Verified against USCIS on {suggestion.row.lastVerifiedDate}.{" "}
                  <a
                    href={suggestion.row.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="font-semibold text-blue-700 underline"
                  >
                    USCIS source page
                  </a>
                  {suggestion.row.sourcePageUpdated
                    ? ` · USCIS page last updated ${suggestion.row.sourcePageUpdated}`
                    : ""}
                </p>
                <p className="mt-1 text-xs font-medium text-amber-700">
                  Addresses change — check the USCIS page the week you mail.
                </p>
              </div>
            ) : (
              <p className="mt-3 text-sm text-slate-600">
                No verified address on file for that state and category yet — check USCIS directly.
              </p>
            )}
          </div>

          {saveError ? (
            <p role="alert" className="mt-3 rounded border border-amber-400 bg-amber-50 p-3 text-sm text-amber-900">
              {saveError}
            </p>
          ) : null}
          {savedNote ? (
            <p role="status" className="mt-3 rounded border border-green-500 bg-green-50 p-3 text-sm text-green-900">
              {savedNote}
            </p>
          ) : null}

          <button
            type="button"
            disabled={busy || !contents.trim() || !tracking.trim()}
            onClick={() => void submit()}
            className="mt-3 rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
          >
            Save mailing record
          </button>

          <h3 className="mt-5 text-sm font-semibold">Mailings on this case</h3>
          {listError ? (
            <p role="alert" className="mt-2 rounded border border-amber-400 bg-amber-50 p-3 text-sm text-amber-900">
              {listError}
            </p>
          ) : shipments.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500">No mailings recorded on this case yet.</p>
          ) : (
            <ul className="mt-2 space-y-2">
              {shipments.map((s) => (
                <li key={s.id} className="rounded border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
                  <span className="font-medium text-slate-800">
                    {RECORD_TYPE_LABELS[s.recordType] ?? s.recordType}
                  </span>{" "}
                  · {s.carrierOrAgency} · {s.trackingOrReceiptNumber} ·{" "}
                  {new Date(s.createdAt).toLocaleDateString()}
                  {s.actionDeadline ? ` · action by ${s.actionDeadline.slice(0, 10)}` : ""}
                  {s.contentsNote ? (
                    <span className="block text-slate-600">{s.contentsNote}</span>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
