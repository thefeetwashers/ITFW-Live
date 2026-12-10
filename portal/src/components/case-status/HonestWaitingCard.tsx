// HonestWaitingCard — the client-facing honesty layer for case
// status (Task D, Dec 10, 2026).
//
// WHY THIS CARD EXISTS: this portal does NOT have live USCIS case
// status. Our USCIS developer access is sandbox-stage only, and
// production access requires a USCIS demo — demo slots are booked
// through April 2027, so live status can take full effect no
// earlier than May 2027. Until then, wherever a client would expect
// a live status, this card says exactly that, in plain language,
// and points the client to the official USCIS route: USCIS Case
// Status Online (the public receipt tool) or the client's OWN USCIS
// account. We NEVER ask for, and never store, a client's USCIS
// password — that line is on the card, not just in this comment.
//
// The card also points the client to the "Save what USCIS showed
// you" entry (RecordUscisStatusForm, anchor #record-uscis-status on
// the same page) so what USCIS showed them can be recorded into
// their own timeline here.
//
// LANGUAGES: the neighbouring PublicCaseStatusChecker uses
// checkerStrings() (lib/publicCaseStatus.ts) with 7 languages, but
// those strings are checker-specific and have no waiting-card text,
// so this card carries its own dictionary. EN / ES / HT are FULL
// translations of every string on the card (the founder's platform
// languages). Other platform languages are not offered here rather
// than shown machine-guessed.
"use client";

import { useState } from "react";
import { USCIS_CASE_STATUS_URL } from "@/lib/caseTracking";

export type WaitingCardLang = "en" | "es" | "ht";

interface WaitingStrings {
  languageLabel: string;
  heading: string;
  waiting: string;
  sandboxStage: string;
  may2027: string;
  officialRouteLead: string;
  officialButton: string;
  ownAccount: string;
  passwordRule: string;
  recordLead: string;
  recordLink: string;
  belowNote: string;
}

const STRINGS: Record<WaitingCardLang, WaitingStrings> = {
  en: {
    languageLabel: "Language",
    heading: "We do not yet see live USCIS status in this portal",
    waiting:
      "We cannot show you a live USCIS status here yet. That is the honest answer — please do not trust any page that shows you a status without saying where it came from.",
    sandboxStage:
      "Our USCIS developer access is still at the sandbox (test) stage. Sandbox data is test data — it is not your real case status, and we will never show it to you as if it were real.",
    may2027:
      "To get production access, USCIS requires a demo of our system. Demo slots are booked through April 2027, so live status can take full effect no earlier than May 2027.",
    officialRouteLead:
      "Until then, the official way to check your real status is on USCIS itself — it is free, and it is the same information we would see:",
    officialButton: "Check on USCIS Case Status Online (official)",
    ownAccount:
      "You can check with your receipt number in the public USCIS receipt tool at that link, or by signing in to your own USCIS account on uscis.gov. Always check in your own account, on the official site.",
    passwordRule:
      "We will never ask for your USCIS password, and we never store one. No one from our office will ever ask you for it. If anyone asks, do not give it.",
    recordLead:
      "After USCIS shows you your status, save what it showed you here — the status words and the date — so it becomes part of your case timeline with us:",
    recordLink: "Save what USCIS showed you",
    belowNote:
      "The checker below this card uses the USCIS test system (sandbox). Its results are examples for demonstration only — not your real case status.",
  },
  es: {
    languageLabel: "Idioma",
    heading: "Todavía no vemos el estatus en vivo de USCIS en este portal",
    waiting:
      "Todavía no podemos mostrarle aquí un estatus en vivo de USCIS. Esa es la respuesta honesta — no confíe en ninguna página que le muestre un estatus sin decir de dónde salió.",
    sandboxStage:
      "Nuestro acceso de desarrollador de USCIS todavía está en la etapa sandbox (de prueba). Los datos de sandbox son datos de prueba — no son el estatus real de su caso, y nunca se los mostraremos como si fueran reales.",
    may2027:
      "Para obtener acceso de producción, USCIS exige una demostración de nuestro sistema. Los espacios de demostración están reservados hasta abril de 2027, así que el estatus en vivo podrá entrar en pleno efecto no antes de mayo de 2027.",
    officialRouteLead:
      "Hasta entonces, la forma oficial de revisar su estatus real es en el propio USCIS — es gratis, y es la misma información que nosotros veríamos:",
    officialButton: "Revisar en USCIS Case Status Online (oficial)",
    ownAccount:
      "Puede revisar con su número de recibo en la herramienta pública de recibos de USCIS en ese enlace, o entrando a su propia cuenta de USCIS en uscis.gov. Revise siempre en su propia cuenta, en el sitio oficial.",
    passwordRule:
      "Nunca le pediremos su contraseña de USCIS, y nunca guardamos ninguna. Nadie de nuestra oficina se la pedirá jamás. Si alguien se la pide, no la dé.",
    recordLead:
      "Después de que USCIS le muestre su estatus, guarde aquí lo que le mostró — las palabras del estatus y la fecha — para que forme parte del historial de su caso con nosotros:",
    recordLink: "Guarde lo que USCIS le mostró",
    belowNote:
      "La herramienta de abajo usa el sistema de prueba de USCIS (sandbox). Sus resultados son ejemplos de demostración solamente — no el estatus real de su caso.",
  },
  ht: {
    languageLabel: "Lang",
    heading: "Nou poko wè estati USCIS an dirèk nan pòtal sa a",
    waiting:
      "Nou poko ka montre w yon estati USCIS an dirèk isit la. Sa se repons onèt la — tanpri pa fè okenn paj konfyans ki montre w yon estati san l pa di kote l soti.",
    sandboxStage:
      "Aksè devlopè USCIS nou an toujou nan etap sandbox (tès). Done sandbox se done tès — yo pa estati reyèl dosye w la, epi nou pap janm montre w yo kòmsi yo te reyèl.",
    may2027:
      "Pou nou jwenn aksè pwodiksyon, USCIS mande yon demonstrasyon sistèm nou an. Plas demonstrasyon yo rezève jiska avril 2027, kidonk estati an dirèk pap ka antre an plen fonksyon anvan me 2027.",
    officialRouteLead:
      "An atandan, fason ofisyèl pou w tcheke estati reyèl ou se sou USCIS menm — li gratis, epi se menm enfòmasyon nou ta wè a:",
    officialButton: "Tcheke sou USCIS Case Status Online (ofisyèl)",
    ownAccount:
      "Ou ka tcheke ak nimewo resi w la nan zouti piblik resi USCIS la nan lyen sa a, oswa lè w konekte nan pwòp kont USCIS ou sou uscis.gov. Toujou tcheke nan pwòp kont ou, sou sit ofisyèl la.",
    passwordRule:
      "Nou pap janm mande w modpas USCIS ou, epi nou pa janm sere youn. Pèsonn nan biwo nou pap janm mande w li. Si yon moun mande w li, pa ba li.",
    recordLead:
      "Apre USCIS fin montre w estati w, sere sa l te montre w la isit la — mo estati a ak dat la — pou l vin fè pati istwa dosye w la avèk nou:",
    recordLink: "Sere sa USCIS te montre w la",
    belowNote:
      "Zouti ki anba kat sa a itilize sistèm tès USCIS la (sandbox). Rezilta li yo se egzanp pou demonstrasyon sèlman — yo pa estati reyèl dosye w la.",
  },
};

const LANG_OPTIONS: { code: WaitingCardLang; label: string }[] = [
  { code: "en", label: "English" },
  { code: "es", label: "Español" },
  { code: "ht", label: "Kreyòl Ayisyen" },
];

export default function HonestWaitingCard({
  defaultLang = "en",
  recordHref = "#record-uscis-status",
}: {
  defaultLang?: WaitingCardLang;
  /** Anchor (or route) of the RecordUscisStatusForm on the page. */
  recordHref?: string;
}) {
  const [lang, setLang] = useState<WaitingCardLang>(defaultLang);
  const t = STRINGS[lang];

  return (
    <section
      aria-labelledby="honest-waiting-heading"
      className="rounded-lg border border-amber-300 bg-amber-50 p-4 shadow-sm"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h2
          id="honest-waiting-heading"
          className="text-lg font-bold text-niptei-navy"
        >
          {t.heading}
        </h2>
        <div>
          <label
            htmlFor="waiting-lang"
            className="block text-xs font-semibold text-slate-700"
          >
            {t.languageLabel}
          </label>
          <select
            id="waiting-lang"
            value={lang}
            onChange={(e) => setLang(e.target.value as WaitingCardLang)}
            className="mt-1 rounded border border-slate-300 bg-white px-2 py-1 text-sm"
          >
            {LANG_OPTIONS.map((l) => (
              <option key={l.code} value={l.code}>
                {l.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <p className="mt-2 text-sm font-semibold text-amber-900">{t.waiting}</p>
      <p className="mt-2 text-sm text-slate-700">{t.sandboxStage}</p>
      <p className="mt-2 text-sm text-slate-700">{t.may2027}</p>

      <p className="mt-4 text-sm text-slate-700">{t.officialRouteLead}</p>
      <p className="mt-2">
        <a
          href={USCIS_CASE_STATUS_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-block rounded bg-slate-900 px-4 py-2 text-sm font-semibold text-white"
        >
          {t.officialButton}
        </a>
      </p>
      <p className="mt-2 text-sm text-slate-700">{t.ownAccount}</p>
      <p className="mt-2 rounded border border-red-300 bg-red-50 px-3 py-2 text-sm font-semibold text-red-900">
        {t.passwordRule}
      </p>

      <div className="mt-4 rounded-lg border border-slate-300 bg-white p-4">
        <p className="text-sm text-slate-700">{t.recordLead}</p>
        <p className="mt-2">
          <a
            href={recordHref}
            className="inline-block rounded border border-slate-400 bg-white px-4 py-2 text-sm font-semibold text-slate-800"
          >
            {t.recordLink}
          </a>
        </p>
      </div>

      <p className="mt-3 text-xs text-slate-500">{t.belowNote}</p>
    </section>
  );
}
