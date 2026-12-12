"use client";

// Assemble Packet panel — case workspace (preparer/attorney/admin only;
// the workspace mounts it with `isClient ? null : <AssemblePacketPanel/>`).
//
// Back-office #10 (Dec 12, 2026). For each of the case's forms it shows
// the form's packet-assembly verification state, read from the route's
// own capability matrix (GET /api/pdf/autofill) — never hardcoded here:
//   * VERIFIED mapping (I-131, I-751, I-539, I-129F): edition, source,
//     verification date, coverage, and the "Assemble packet" button.
//   * Any other form: NO button — a plain note that its mapping is not
//     verified against the real USCIS PDF yet, and an unverified mapping
//     does not ship.
// Assembly is PAPER-filing preparation only: the route returns a DRAFT
// packet into the case documents; the client signs by hand and mails it.

import { useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase";
import { apiUrl } from "@/lib/apiPath";

interface CapabilityForm {
  formCode: string;
  status: string;
  editionAsPrinted: string;
  sourceUrl: string;
  mappingVerifiedOn: string;
  coverage: {
    intakeAnswers: number;
    mappedToForm: number;
    notOnForm: number;
    formFieldsUsed: number;
  } | null;
}

interface AssembleResult {
  formCode: string;
  message: string;
  signedUrl: string | null;
  filled: { label: string; fieldsWritten: string[] }[];
  unfilled: { label: string; reason: string }[];
}

interface AssembleError {
  error: string;
  missing?: { questionKey: string; label: string }[];
  code?: string;
}

export default function AssemblePacketPanel({
  caseId,
  forms,
}: {
  caseId: string;
  forms: string[];
}) {
  const [capabilities, setCapabilities] = useState<Record<string, CapabilityForm> | null>(null);
  const [capError, setCapError] = useState<string | null>(null);
  const [busyForm, setBusyForm] = useState<string | null>(null);
  const [results, setResults] = useState<Record<string, AssembleResult>>({});
  const [errors, setErrors] = useState<Record<string, AssembleError>>({});

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(apiUrl("/api/pdf/autofill"));
        if (!res.ok) throw new Error(`capability check failed (${res.status})`);
        const data = (await res.json()) as { assembledForms?: CapabilityForm[] };
        if (cancelled) return;
        const byCode: Record<string, CapabilityForm> = {};
        for (const f of data.assembledForms ?? []) byCode[f.formCode] = f;
        setCapabilities(byCode);
      } catch (e) {
        if (!cancelled) {
          setCapError(
            e instanceof Error ? e.message : "Could not load packet assembly status."
          );
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function assemble(formCode: string) {
    setBusyForm(formCode);
    setErrors((prev) => {
      const next = { ...prev };
      delete next[formCode];
      return next;
    });
    try {
      const sb = getSupabase();
      if (!sb) throw new Error("Sign-in is not configured in this browser session.");
      const { data: sessionData } = await sb.auth.getSession();
      const token = sessionData.session?.access_token ?? "";
      const res = await fetch(apiUrl("/api/pdf/autofill"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ caseId, formCode }),
      });
      const data = (await res.json()) as AssembleResult & AssembleError;
      if (!res.ok) {
        setErrors((prev) => ({ ...prev, [formCode]: data }));
      } else {
        setResults((prev) => ({ ...prev, [formCode]: data }));
      }
    } catch (e) {
      setErrors((prev) => ({
        ...prev,
        [formCode]: { error: e instanceof Error ? e.message : "Assembly failed." },
      }));
    } finally {
      setBusyForm(null);
    }
  }

  return (
    <section className="rounded-lg border border-slate-300 bg-white p-4 shadow-sm">
      <h2 className="text-lg font-semibold">Assemble packet (paper filing)</h2>
      <p className="mt-1 text-sm text-slate-600">
        Assembles a DRAFT packet — cover sheet + the filled official USCIS form — into this
        case&apos;s documents. The client reviews it, signs by hand, and mails it. Nothing is
        e-filed. A form only gets a button when its field mapping has been verified against the
        real current USCIS PDF.
      </p>

      {capError ? (
        <p className="mt-3 text-sm text-red-700">
          Packet assembly status could not be loaded ({capError}). No form can be assembled
          until the status check works — nothing is offered on a guess.
        </p>
      ) : null}
      {!capabilities && !capError ? (
        <p className="mt-3 text-sm text-slate-600">Checking which forms are verified…</p>
      ) : null}

      {capabilities ? (
        <ul className="mt-3 space-y-3">
          {forms.length === 0 ? (
            <li className="text-sm text-slate-600">No forms are recorded on this case yet.</li>
          ) : null}
          {forms.map((formCode) => {
            const cap = capabilities[formCode];
            const result = results[formCode];
            const error = errors[formCode];
            return (
              <li key={formCode} className="rounded border border-slate-200 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold">{formCode}</span>
                  {cap ? (
                    <span className="rounded bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-800">
                      Mapping VERIFIED — Edition {cap.editionAsPrinted}
                    </span>
                  ) : (
                    <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">
                      Mapping not verified — no assembly
                    </span>
                  )}
                </div>
                {cap ? (
                  <>
                    <p className="mt-1 text-xs text-slate-600">
                      Verified {cap.mappingVerifiedOn} against the official PDF ({cap.sourceUrl}).
                      {cap.coverage
                        ? ` Coverage: ${cap.coverage.mappedToForm} of ${cap.coverage.intakeAnswers} intake answers land on the form (${cap.coverage.formFieldsUsed} form fields); ${cap.coverage.notOnForm} answer(s) verified as having no field on this edition — each is listed on the packet cover sheet with its reason.`
                        : ""}
                    </p>
                    <button
                      type="button"
                      disabled={busyForm === formCode}
                      onClick={() => void assemble(formCode)}
                      className="mt-2 rounded bg-sky-700 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
                    >
                      {busyForm === formCode ? "Assembling…" : `Assemble ${formCode} packet`}
                    </button>
                  </>
                ) : (
                  <p className="mt-1 text-xs text-slate-600">
                    This form&apos;s AcroForm mapping has not been verified against the real
                    current USCIS PDF, so packet assembly is not offered for it. An unverified
                    mapping does not ship.
                  </p>
                )}
                {error ? (
                  <div className="mt-2 rounded bg-red-50 p-2 text-sm text-red-800">
                    <p>{error.error}</p>
                    {error.missing && error.missing.length > 0 ? (
                      <ul className="mt-1 list-disc pl-5">
                        {error.missing.map((m) => (
                          <li key={m.questionKey}>{m.label}</li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                ) : null}
                {result ? (
                  <div className="mt-2 rounded bg-emerald-50 p-2 text-sm text-emerald-900">
                    <p>{result.message}</p>
                    <p className="mt-1">
                      Written onto the form: {result.filled.length} answer(s) · Not written:{" "}
                      {result.unfilled.length} (each is listed on the packet cover sheet with
                      its reason).
                    </p>
                    {result.signedUrl ? (
                      <p className="mt-1">
                        <a
                          href={result.signedUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="font-semibold text-sky-800 underline"
                        >
                          Open the assembled packet (link valid 24 hours) →
                        </a>{" "}
                        It is also saved in this case&apos;s documents.
                      </p>
                    ) : (
                      <p className="mt-1">Saved in this case&apos;s documents.</p>
                    )}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}
