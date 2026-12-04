// Online Service Agreement — /service-agreement?caseId=…
// Signed-in client with a real account + case completes the form,
// signs it online (typed name + intent + review checkboxes, via
// POST /api/service-agreement), and the signed copy is stored in
// the vault and emailed to the office.
//
// NO draft label anywhere on this page (founder correction, Dec 3,
// 2026 — this is the live contract for the office, not a draft).
// Service-area coverage (all 67 Florida counties + nationwide)
// appears in each language under the office header, from
// src/lib/serviceAgreement.ts.
//
// DOB input is masked (MM/DD/YYYY auto-format) and is never
// logged; the page never sends SSN / A-Number / passport values.
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { getSupabase } from "@/lib/supabase";
import { apiUrl } from "@/lib/apiPath";
import {
  AGREEMENT_LANGUAGES,
  AGREEMENT_SERVICE_KEYS,
  CONTRACT_BANNER,
  OFFICE_HEADER,
  AGREEMENT_TITLE,
  SERVICE_AGREEMENT_TEXT,
  formatUsd,
  type AgreementLanguage,
  type AgreementServiceKey,
  type ResolvedAgreementFee,
} from "@/lib/serviceAgreement";

const FIELD_LABELS: Record<
  AgreementLanguage,
  Record<string, string>
> = {
  en: {
    fullLegalName: "Client full legal name",
    dob: "Date of birth (MM/DD/YYYY)",
    phone: "Phone / WhatsApp",
    preferredLanguage: "Preferred language",
    clientEmail: "Client email address (primary)",
    altEmail: "Alternative email address (optional)",
    mailingAddress: "Mailing address",
    beneficiaryName: "Beneficiary / family member name (if different)",
    beneficiaryRelationship: "Relationship to client",
    altContactName: "Alternate contact person — name",
    altContactRelationship: "Alternate contact — relationship",
    altContactPhoneEmail: "Alternate contact — phone / email",
    bestWay: "Best way to reach you",
    copyBoth: "Send copies of receipts, notices and drafts to BOTH email addresses above",
    shareStatus: "You may share my case status with my alternate contact person above",
    otherService: "Other service (write in)",
    secondSigner: "Second client / spouse signature — printed name (optional)",
    interpreterName: "Interpreter name (only if used)",
    interpreterLanguage: "Interpreter language",
    typedName: "Type your full name to sign",
    intent: "I intend to sign this document electronically.",
    review: "I reviewed the agreement.",
    submit: "Sign the Service Agreement",
    signing: "Signing…",
  },
  es: {
    fullLegalName: "Nombre legal completo del cliente",
    dob: "Fecha de nacimiento (MM/DD/AAAA)",
    phone: "Teléfono / WhatsApp",
    preferredLanguage: "Idioma preferido",
    clientEmail: "Correo electrónico del cliente (principal)",
    altEmail: "Correo alternativo (opcional)",
    mailingAddress: "Dirección postal",
    beneficiaryName: "Nombre del beneficiario / familiar (si es diferente)",
    beneficiaryRelationship: "Relación con el cliente",
    altContactName: "Persona de contacto alterna — nombre",
    altContactRelationship: "Contacto alterno — relación",
    altContactPhoneEmail: "Contacto alterno — teléfono / correo electrónico",
    bestWay: "Mejor forma de contactarlo",
    copyBoth: "Enviar copias de recibos, avisos y borradores a AMBOS correos indicados arriba",
    shareStatus: "Pueden compartir el estado de mi caso con mi persona de contacto alterna indicada arriba",
    otherService: "Otro servicio (escribir)",
    secondSigner: "Firma del segundo cliente / cónyuge — nombre en letra de molde (opcional)",
    interpreterName: "Nombre del intérprete (solo si se usó)",
    interpreterLanguage: "Idioma del intérprete",
    typedName: "Escriba su nombre completo para firmar",
    intent: "Tengo la intención de firmar este documento electrónicamente.",
    review: "Revisé el acuerdo.",
    submit: "Firmar el Acuerdo de Servicio",
    signing: "Firmando…",
  },
  ht: {
    fullLegalName: "Non legal konplè kliyan an",
    dob: "Dat nesans (MM/DD/YYYY)",
    phone: "Telefòn / WhatsApp",
    preferredLanguage: "Lang ou pito",
    clientEmail: "Imèl kliyan an (prensipal)",
    altEmail: "Imèl altènatif (opsyonèl)",
    mailingAddress: "Adrès postal",
    beneficiaryName: "Non benefisyè / manm fanmi an (si li diferan)",
    beneficiaryRelationship: "Relasyon ak kliyan an",
    altContactName: "Moun kontak altènatif — non",
    altContactRelationship: "Kontak altènatif — relasyon",
    altContactPhoneEmail: "Kontak altènatif — telefòn / imèl",
    bestWay: "Pi bon fason pou kontakte ou",
    copyBoth: "Voye kopi resi, avi ak bouyon nan TOUDE imèl ki anwo yo",
    shareStatus: "Ou ka pataje estati dosye mwen ak moun kontak altènatif mwen ki anwo a",
    otherService: "Lòt sèvis (ekri)",
    secondSigner: "Siyati dezyèm kliyan / konjwen — non an lèt detache (opsyonèl)",
    interpreterName: "Non entèprèt la (sèlman si yo te itilize youn)",
    interpreterLanguage: "Lang entèprèt la",
    typedName: "Ekri non konplè ou pou siyen",
    intent: "Mwen gen entansyon siyen dokiman sa a elektwonikman.",
    review: "Mwen revize akò a.",
    submit: "Siyen Akò Sèvis la",
    signing: "Y ap siyen…",
  },
};

interface SignedInfo {
  signatureId: string;
  signedAt: string;
  storagePath: string;
  documentId: string | null;
  signedUrl: string | null;
  countersign: {
    countersignedBy: string | null;
    countersignedAt: string | null;
    countersignerName: string | null;
  } | null;
}

interface AgreementGet {
  ok: boolean;
  error?: string;
  caseId: string;
  client: { fullName: string; email: string; phone: string | null; preferredLanguage: string };
  forms: string[];
  fee: ResolvedAgreementFee;
  signed: SignedInfo | null;
}

function formatDob(raw: string): string {
  const digits = raw.replace(/\D/g, "").slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

export default function ServiceAgreementPage() {
  const [lang, setLang] = useState<AgreementLanguage>("en");
  const [caseId, setCaseId] = useState<string | null>(null);
  const [loadState, setLoadState] = useState<"loading" | "need-case" | "ready" | "error">("loading");
  const [loadError, setLoadError] = useState("");
  const [data, setData] = useState<AgreementGet | null>(null);
  const [caseChoices, setCaseChoices] = useState<{ id: string; forms: string[] }[]>([]);
  // Section 1
  const [fullLegalName, setFullLegalName] = useState("");
  const [dob, setDob] = useState("");
  const [phone, setPhone] = useState("");
  const [clientEmail, setClientEmail] = useState("");
  const [altEmail, setAltEmail] = useState("");
  const [mailingAddress, setMailingAddress] = useState("");
  const [beneficiaryName, setBeneficiaryName] = useState("");
  const [beneficiaryRelationship, setBeneficiaryRelationship] = useState("");
  const [altContactName, setAltContactName] = useState("");
  const [altContactRelationship, setAltContactRelationship] = useState("");
  const [altContactPhoneEmail, setAltContactPhoneEmail] = useState("");
  const [methods, setMethods] = useState<string[]>([]);
  const [copyBoth, setCopyBoth] = useState(false);
  const [shareStatus, setShareStatus] = useState(false);
  // Section 2
  const [services, setServices] = useState<AgreementServiceKey[]>([]);
  const [otherService, setOtherService] = useState("");
  // Section 9 + signature
  const [ack, setAck] = useState<[boolean, boolean, boolean, boolean]>([false, false, false, false]);
  const [typedName, setTypedName] = useState("");
  const [intent, setIntent] = useState(false);
  const [review, setReview] = useState(false);
  const [secondSigner, setSecondSigner] = useState("");
  const [interpreterName, setInterpreterName] = useState("");
  const [interpreterLanguage, setInterpreterLanguage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [signed, setSigned] = useState<SignedInfo | null>(null);
  const [emailStatus, setEmailStatus] = useState("");

  const t = SERVICE_AGREEMENT_TEXT[lang];
  const L = FIELD_LABELS[lang];

  useEffect(() => {
    void (async () => {
      const id = new URLSearchParams(window.location.search).get("caseId");
      const sb = getSupabase();
      if (!sb) {
        setLoadState("error");
        setLoadError("Sign-in is not connected yet, so the agreement cannot be loaded.");
        return;
      }
      const { data: session } = await sb.auth.getSession();
      const token = session.session?.access_token;
      if (!token) {
        setLoadState("error");
        setLoadError("Sign in first to complete the Service Agreement.");
        return;
      }
      if (!id) {
        // No case on the link: list the caller's real cases to pick one.
        try {
          const res = await fetch(apiUrl("/api/my-cases"), { headers: { Authorization: `Bearer ${token}` } });
          const body = (await res.json()) as { ok?: boolean; cases?: { id: string; forms: string[] }[]; error?: string };
          if (res.ok && body.ok) {
            setCaseChoices((body.cases ?? []).map((c) => ({ id: c.id, forms: c.forms ?? [] })));
            setLoadState("need-case");
            return;
          }
          setLoadState("error");
          setLoadError(body.error ?? "Your cases could not be loaded.");
        } catch {
          setLoadState("error");
          setLoadError("Your cases could not be loaded.");
        }
        return;
      }
      setCaseId(id);
      try {
        const res = await fetch(apiUrl(`/api/service-agreement?caseId=${encodeURIComponent(id)}`), {
          headers: { Authorization: `Bearer ${token}` },
        });
        const body = (await res.json()) as AgreementGet;
        if (!res.ok || !body.ok) {
          setLoadState("error");
          setLoadError(body.error ?? "The agreement could not be loaded.");
          return;
        }
        setData(body);
        if (body.client.preferredLanguage === "es" || body.client.preferredLanguage === "ht") {
          setLang(body.client.preferredLanguage);
        }
        setFullLegalName(body.client.fullName);
        setPhone(body.client.phone ?? "");
        setClientEmail(body.client.email);
        if (body.signed) setSigned(body.signed);
        setLoadState("ready");
      } catch {
        setLoadState("error");
        setLoadError("The agreement could not be loaded.");
      }
    })();
  }, []);

  const toggleService = (key: AgreementServiceKey) =>
    setServices((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  const toggleMethod = (m: string) =>
    setMethods((prev) => (prev.includes(m) ? prev.filter((x) => x !== m) : [...prev, m]));

  async function submit() {
    setSubmitError("");
    setEmailStatus("");
    if (!data || !caseId) return;
    const sb = getSupabase();
    const { data: session } = await sb!.auth.getSession();
    const token = session.session?.access_token;
    if (!token) {
      setSubmitError("Your sign-in expired. Sign in again, then submit.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(apiUrl("/api/service-agreement"), {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          caseId,
          language: lang,
          fullLegalName,
          dob,
          phone,
          clientEmail,
          altEmail: altEmail || null,
          mailingAddress,
          beneficiaryName: beneficiaryName || null,
          beneficiaryRelationship: beneficiaryRelationship || null,
          altContactName: altContactName || null,
          altContactRelationship: altContactRelationship || null,
          altContactPhoneEmail: altContactPhoneEmail || null,
          contactMethods: methods,
          copyBothEmails: copyBoth,
          shareStatusWithAlt: shareStatus,
          services,
          otherService: otherService || null,
          ack,
          typedName,
          intentConfirmed: intent,
          reviewConfirmed: review,
          secondSignerName: secondSigner || null,
          interpreterName: interpreterName || null,
          interpreterLanguage: interpreterLanguage || null,
        }),
      });
      const body = (await res.json()) as {
        ok: boolean;
        error?: string;
        signedAt?: string;
        signatureId?: string;
        documentId?: string;
        storagePath?: string;
        signedUrl?: string | null;
        email?: { status: string; detail: string };
      };
      if (!res.ok || !body.ok) {
        setSubmitError(body.error ?? "The agreement could not be signed.");
        return;
      }
      setSigned({
        signatureId: body.signatureId ?? "",
        signedAt: body.signedAt ?? "",
        storagePath: body.storagePath ?? "",
        documentId: body.documentId ?? null,
        signedUrl: body.signedUrl ?? null,
        // Just signed — the office has not countersigned yet.
        countersign: null,
      });
      setEmailStatus(body.email ? `${body.email.status}: ${body.email.detail}` : "");
    } catch {
      setSubmitError("The agreement could not be signed — try again.");
    } finally {
      setSubmitting(false);
    }
  }

  const feeBlocked = data !== null && !data.fee.agreed;

  return (
    <main className="mx-auto max-w-3xl px-4 py-8">
      <header>
        <p className="text-sm font-semibold text-blue-900">{OFFICE_HEADER[lang]}</p>
        <p className="mt-2 rounded border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-900">
          {t.serviceArea}
        </p>
        <h1 className="mt-4 text-2xl font-bold">{AGREEMENT_TITLE[lang]}</h1>
        <p className="mt-1 text-sm font-bold tracking-wide text-blue-900">{CONTRACT_BANNER[lang]}</p>
        <p className="mt-1 text-sm text-slate-600">{t.intro}</p>
        <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Language / Idioma / Lang">
          {AGREEMENT_LANGUAGES.map((l) => (
            <button
              key={l.code}
              type="button"
              onClick={() => setLang(l.code)}
              className={`rounded px-3 py-1.5 text-sm font-semibold ${lang === l.code ? "bg-slate-900 text-white" : "border border-slate-300"}`}
            >
              {l.label}
            </button>
          ))}
        </div>
      </header>

      {loadState === "loading" && <p className="mt-6 text-sm text-slate-600">Loading your case…</p>}

      {loadState === "error" && (
        <div className="mt-6 rounded border border-red-300 bg-red-50 p-4">
          <p className="text-sm text-red-900">{loadError}</p>
          <p className="mt-2 text-sm">
            <Link href="/login" className="font-semibold text-blue-700 underline">Sign in →</Link>{" "}
            or{" "}
            <Link href="/portal" className="font-semibold text-blue-700 underline">Open the Client Portal →</Link>
          </p>
        </div>
      )}

      {loadState === "need-case" && (
        <section className="mt-6 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="text-base font-semibold">Choose your case</h2>
          {caseChoices.length === 0 ? (
            <p className="mt-2 text-sm text-slate-600">
              No case is on this account yet. Complete the{" "}
              <Link href="/intake" className="font-semibold text-blue-700 underline">guided intake</Link>{" "}
              first — your Service Agreement opens once your case is created.
            </p>
          ) : (
            <ul className="mt-2 space-y-2">
              {caseChoices.map((c) => (
                <li key={c.id}>
                  <Link
                    href={`/service-agreement?caseId=${encodeURIComponent(c.id)}`}
                    className="font-semibold text-blue-700 underline"
                  >
                    Case {c.forms.length > 0 ? c.forms.join(", ") : c.id}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {loadState === "ready" && data && (
        <>
          <div className="mt-6 rounded border border-red-300 bg-red-50 p-4">
            <p className="text-sm font-bold text-red-900">{t.nonAttorneyTitle}</p>
            <p className="mt-1 text-sm text-red-900">{t.nonAttorneyBody}</p>
            <p className="mt-2 text-sm text-red-900">
              <strong>{t.floridaTitle}</strong> {t.floridaBody}
            </p>
          </div>

          {signed && (
            <section className="mt-6 rounded border border-green-600 bg-green-50 p-4">
              <h2 className="text-base font-semibold text-green-900">Signed — thank you</h2>
              <p className="mt-1 text-sm text-green-900">Signed at: {signed.signedAt}</p>
              <p className="mt-1 text-sm text-green-900">Stored in your case vault: {signed.storagePath}</p>
              {signed.signedUrl && (
                <p className="mt-2 text-sm">
                  <a href={signed.signedUrl} className="font-semibold text-blue-700 underline" target="_blank" rel="noreferrer">
                    Download your signed copy (link expires in 24 hours) →
                  </a>
                </p>
              )}
              <p className="mt-2 text-sm text-green-900">
                A copy was sent to the office. The office representative countersigns later — this copy is not auto-signed by the office.
              </p>
              {signed.countersign?.countersignedAt ? (
                <p className="mt-1 text-sm text-green-900">
                  Countersigned by {signed.countersign.countersignerName ?? "the office representative"}
                  {` on ${new Date(signed.countersign.countersignedAt).toLocaleString()}`}.
                </p>
              ) : (
                <p className="mt-1 text-sm text-green-900">
                  Office representative signature: PENDING — the assigned professional countersigns in their dashboard.
                </p>
              )}
              {emailStatus && <p className="mt-1 text-xs text-green-900">Office email: {emailStatus}</p>}
            </section>
          )}

          {!signed && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void submit();
              }}
              className="mt-6 space-y-6"
            >
              <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
                <h2 className="text-base font-semibold">{t.s1Title}</h2>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <label className="block text-sm">
                    {L.fullLegalName}
                    <input value={fullLegalName} onChange={(e) => setFullLegalName(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5" required />
                  </label>
                  <label className="block text-sm">
                    {L.dob}
                    <input
                      value={dob}
                      onChange={(e) => setDob(formatDob(e.target.value))}
                      placeholder="MM/DD/YYYY"
                      inputMode="numeric"
                      autoComplete="off"
                      className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5"
                      required
                    />
                  </label>
                  <label className="block text-sm">
                    {L.phone}
                    <input value={phone} onChange={(e) => setPhone(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5" required />
                  </label>
                  <label className="block text-sm">
                    {L.preferredLanguage}
                    <select value={lang} onChange={(e) => setLang(e.target.value as AgreementLanguage)} className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5">
                      {AGREEMENT_LANGUAGES.map((l) => (
                        <option key={l.code} value={l.code}>{l.label}</option>
                      ))}
                    </select>
                  </label>
                  <label className="block text-sm">
                    {L.clientEmail}
                    <input type="email" value={clientEmail} onChange={(e) => setClientEmail(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5" required />
                  </label>
                  <label className="block text-sm">
                    {L.altEmail}
                    <input type="email" value={altEmail} onChange={(e) => setAltEmail(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5" />
                  </label>
                  <label className="block text-sm sm:col-span-2">
                    {L.mailingAddress}
                    <input value={mailingAddress} onChange={(e) => setMailingAddress(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5" required />
                  </label>
                  <label className="block text-sm">
                    {L.beneficiaryName}
                    <input value={beneficiaryName} onChange={(e) => setBeneficiaryName(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5" />
                  </label>
                  <label className="block text-sm">
                    {L.beneficiaryRelationship}
                    <input value={beneficiaryRelationship} onChange={(e) => setBeneficiaryRelationship(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5" />
                  </label>
                  <label className="block text-sm">
                    {L.altContactName}
                    <input value={altContactName} onChange={(e) => setAltContactName(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5" />
                  </label>
                  <label className="block text-sm">
                    {L.altContactRelationship}
                    <input value={altContactRelationship} onChange={(e) => setAltContactRelationship(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5" />
                  </label>
                  <label className="block text-sm sm:col-span-2">
                    {L.altContactPhoneEmail}
                    <input value={altContactPhoneEmail} onChange={(e) => setAltContactPhoneEmail(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5" />
                  </label>
                </div>
                <fieldset className="mt-3">
                  <legend className="text-sm font-semibold">{L.bestWay}</legend>
                  <div className="mt-1 flex flex-wrap gap-3 text-sm">
                    {["Text", "WhatsApp", "Call", "Email"].map((m) => (
                      <label key={m} className="flex items-center gap-1">
                        <input type="checkbox" checked={methods.includes(m)} onChange={() => toggleMethod(m)} /> {m}
                      </label>
                    ))}
                  </div>
                </fieldset>
                <label className="mt-3 flex items-start gap-2 text-sm">
                  <input type="checkbox" checked={copyBoth} onChange={(e) => setCopyBoth(e.target.checked)} className="mt-0.5" />
                  {L.copyBoth}
                </label>
                <label className="mt-2 flex items-start gap-2 text-sm">
                  <input type="checkbox" checked={shareStatus} onChange={(e) => setShareStatus(e.target.checked)} className="mt-0.5" />
                  {L.shareStatus}
                </label>
                <p className="mt-3 text-xs text-slate-500">{t.privacyNote}</p>
              </section>

              <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
                <h2 className="text-base font-semibold">{t.s2Title}</h2>
                <p className="mt-1 text-sm text-slate-600">{t.s2Intro}</p>
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {AGREEMENT_SERVICE_KEYS.map((key) => (
                    <label key={key} className="flex items-start gap-2 text-sm">
                      <input type="checkbox" checked={services.includes(key)} onChange={() => toggleService(key)} className="mt-0.5" />
                      {t.services[key]}
                    </label>
                  ))}
                </div>
                {services.includes("other") && (
                  <label className="mt-3 block text-sm">
                    {L.otherService}
                    <input value={otherService} onChange={(e) => setOtherService(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5" />
                  </label>
                )}
              </section>

              <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
                <h2 className="text-base font-semibold">{t.s3Title}</h2>
                <p className="mt-2 text-sm">{t.s3Will}</p>
                <p className="mt-2 text-sm">{t.s3WillNot}</p>
              </section>

              <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
                <h2 className="text-base font-semibold">{t.s4Title}</h2>
                {feeBlocked ? (
                  <>
                    <p className="mt-2 rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
                      The office has not set your agreed fee yet, so this agreement cannot be signed right now. The office will set the fee on your case first — you do not fill in a fee yourself. Check back, or contact the office at (772) 971-6129.
                    </p>
                    {/* Fee fields stay blank until the office sets the agreed fee. */}
                    <dl className="mt-2 space-y-1 text-sm">
                      <div className="flex justify-between gap-4"><dt>{t.feePrep}</dt><dd className="font-semibold">—</dd></div>
                      <div className="flex justify-between gap-4"><dt>{t.feeTranslation}</dt><dd className="font-semibold">—</dd></div>
                      <div className="flex justify-between gap-4"><dt>{t.feeDeposit}</dt><dd className="font-semibold">—</dd></div>
                      <div className="flex justify-between gap-4"><dt>{t.feeBalance}</dt><dd className="font-semibold">—</dd></div>
                    </dl>
                  </>
                ) : (
                  <dl className="mt-2 space-y-1 text-sm">
                    <div className="flex justify-between gap-4"><dt>{t.feePrep}</dt><dd className="font-semibold">{data.fee.preparationFeeCents !== null ? formatUsd(data.fee.preparationFeeCents) : "—"}</dd></div>
                    <div className="flex justify-between gap-4"><dt>{t.feeTranslation}</dt><dd className="font-semibold">{data.fee.translationFeeCents !== null ? formatUsd(data.fee.translationFeeCents) : "—"}</dd></div>
                    <div className="flex justify-between gap-4"><dt>{t.feeDeposit}{data.fee.depositDate ? ` (${data.fee.depositDate})` : ""}</dt><dd className="font-semibold">{data.fee.depositPaidCents !== null ? formatUsd(data.fee.depositPaidCents) : "—"}</dd></div>
                    <div className="flex justify-between gap-4"><dt>{t.feeBalance}</dt><dd className="font-semibold">{data.fee.balanceDueCents !== null ? formatUsd(data.fee.balanceDueCents) : "—"}</dd></div>
                  </dl>
                )}
                <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-slate-700">
                  {t.feeNotes.map((n) => (<li key={n.slice(0, 24)}>{n}</li>))}
                </ul>
                {!feeBlocked && (
                  <p className="mt-2 text-xs text-slate-500">
                    This fee was set by the office on your case — it is shown read-only. You never type a fee.
                  </p>
                )}
              </section>

              <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
                <h2 className="text-base font-semibold">{t.s5Title}</h2>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">{t.s5Items.map((i) => (<li key={i.slice(0, 24)}>{i}</li>))}</ul>
              </section>

              <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
                <h2 className="text-base font-semibold">{t.s6Title}</h2>
                <p className="mt-2 text-sm">{t.s6Body}</p>
                <h2 className="mt-4 text-base font-semibold">{t.s7Title}</h2>
                <p className="mt-2 text-sm">{t.s7Body}</p>
                <h2 className="mt-4 text-base font-semibold">{t.s8Title}</h2>
                <p className="mt-2 text-sm">{t.s8Body}</p>
              </section>

              <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
                <h2 className="text-base font-semibold">{t.s9Title}</h2>
                <div className="mt-2 space-y-2">
                  {t.ackLines.map((line, i) => (
                    <label key={line.slice(0, 24)} className="flex items-start gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={ack[i]}
                        onChange={(e) => setAck((prev) => { const next: [boolean, boolean, boolean, boolean] = [...prev]; next[i] = e.target.checked; return next; })}
                        className="mt-0.5"
                      />
                      {line}
                    </label>
                  ))}
                </div>
              </section>

              <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
                <h2 className="text-base font-semibold">{t.signaturesTitle}</h2>
                <label className="mt-3 block text-sm">
                  {L.typedName}
                  <input value={typedName} onChange={(e) => setTypedName(e.target.value)} placeholder={fullLegalName} className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5" required />
                </label>
                <p className="mt-1 text-xs text-slate-500">
                  Your typed name must match the full legal name above. The date and time are recorded automatically when you sign.
                </p>
                <label className="mt-3 block text-sm">
                  {L.secondSigner}
                  <input value={secondSigner} onChange={(e) => setSecondSigner(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5" />
                </label>
                <label className="mt-3 block text-sm">
                  {L.interpreterName}
                  <input value={interpreterName} onChange={(e) => setInterpreterName(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5" />
                </label>
                {interpreterName && (
                  <label className="mt-3 block text-sm">
                    {L.interpreterLanguage}
                    <input value={interpreterLanguage} onChange={(e) => setInterpreterLanguage(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5" />
                  </label>
                )}
                <p className="mt-3 text-sm text-slate-600">
                  Office representative signature: not signed here — the preparer countersigns later in their dashboard.
                </p>
                <label className="mt-3 flex items-start gap-2 text-sm font-semibold">
                  <input type="checkbox" checked={intent} onChange={(e) => setIntent(e.target.checked)} className="mt-0.5" />
                  {L.intent}
                </label>
                <label className="mt-2 flex items-start gap-2 text-sm font-semibold">
                  <input type="checkbox" checked={review} onChange={(e) => setReview(e.target.checked)} className="mt-0.5" />
                  {L.review}
                </label>
                {submitError && <p className="mt-3 rounded border border-red-300 bg-red-50 p-2 text-sm text-red-900">{submitError}</p>}
                <button
                  type="submit"
                  disabled={submitting || feeBlocked}
                  className="mt-4 w-full rounded bg-slate-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
                >
                  {submitting ? L.signing : L.submit}
                </button>
                {feeBlocked && <p className="mt-2 text-xs text-slate-500">Signing is blocked until the office sets your agreed fee.</p>}
              </section>
            </form>
          )}
        </>
      )}

      <p className="mt-6 text-sm">
        <Link href="/portal" className="font-semibold text-blue-700 underline">← Back to the Client Portal</Link>
      </p>
    </main>
  );
}
