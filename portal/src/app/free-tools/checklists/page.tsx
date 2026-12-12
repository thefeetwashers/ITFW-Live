// /free-tools/checklists — the master index / services page
// (Dec 3, 2026). ONE page, built once (founder follow-ups #2, #3
// and #4 all asked for the same page): the Sponsor Qualifier, the
// intake & upload landing page, and every downloadable checklist.
// The checklists are the platform's existing templates, rendered
// trilingually (EN/ES/HT) with a print / save-as-PDF button — no new
// download system was invented. The sticky WhatsApp / SMS button is
// the office's public number only; bottom padding keeps it off the
// page links.
import type { Metadata } from "next";
import Link from "next/link";
import StickyContactButton from "@/components/free-tools/StickyContactButton";
import { CHECKLIST_PACKET, loc } from "@/lib/sponsorQualifier";
import { SEO_DISCLAIMER } from "@/lib/seo";

export const metadata: Metadata = {
  title: "Sponsor qualifier, intake & checklists — Immigration with NIPTEI",
  description:
    "One place to start: the free Sponsor Qualifier (Form I-864), intake & document upload, and trilingual checklists for I-130, N-400, I-90, I-485, I-131 and the beneficiary's own assets.",
};

const T = {
  kicker: { en: "Immigration with NIPTEI — Start here", es: "Immigration with NIPTEI — Empiece aquí", ht: "Immigration with NIPTEI — Kòmanse isit la" },
  title: { en: "Sponsor qualifier, intake & checklists", es: "Calificador de patrocinador, admisión y listas", ht: "Kalifikatè patwone, admisyon ak lis yo" },
  intro: {
    en: "One place to start. Check whether you qualify as a sponsor, start the intake, and print the checklist for your form — in English, Español or Kreyòl Ayisyen.",
    es: "Un solo lugar para empezar. Verifique si califica como patrocinador, inicie la admisión e imprima la lista de su formulario — en English, Español o Kreyòl Ayisyen.",
    ht: "Yon sèl kote pou kòmanse. Tcheke si ou kalifye kòm patwone, kòmanse admisyon an, epi enprime lis pou fòm ou a — an English, Español oswa Kreyòl Ayisyen.",
  },
  qualifierTitle: { en: "1 — Sponsor Qualifier (Form I-864)", es: "1 — Calificador de Patrocinador (Formulario I-864)", ht: "1 — Kalifikatè Patwone (Fòm I-864)" },
  qualifierBody: {
    en: "Free tool: income check (125% / 100% military), fee-waiver check (150%), asset questionnaire + calculator with the 3× / 5× rules, home-country assets, the beneficiary's own income and assets, four worked examples, and how to present it to the USCIS officer.",
    es: "Herramienta gratuita: verificación de ingresos (125% / 100% militar), verificación de exención (150%), cuestionario de activos + calculadora con las reglas 3× / 5×, activos del país de origen, ingresos y activos del propio beneficiario, cuatro ejemplos resueltos y cómo presentarlo al oficial de USCIS.",
    ht: "Zouti gratis: verifikasyon revni (125% / 100% militè), verifikasyon egzanpsyon (150%), kesyonè byen + kalkilatè ak règ 3× / 5× yo, byen nan peyi orijin, revni ak byen benefisyè a menm, kat egzanp yo rezoud, ak kijan pou prezante li bay ofisye USCIS la.",
  },
  intakeTitle: { en: "2 — Start intake & upload documents", es: "2 — Inicie la admisión y suba documentos", ht: "2 — Kòmanse admisyon an epi mete dokiman yo" },
  intakeBody: {
    en: "What happens next after the qualifier: the guided intake (free steps first), what to have ready, and the Document Vault upload link. Text or call (772) 971-6129.",
    es: "Qué sigue después del calificador: la admisión guiada (pasos gratuitos primero), qué tener listo y el enlace de subida al Baúl de Documentos. Texto o llamada (772) 971-6129.",
    ht: "Kisa k ap pase apre kalifikatè a: admisyon gide a (etap gratis yo anvan), sa pou ou gen pare, ak lyen pou mete dokiman nan Vout Dokiman an. Tèks oswa rele (772) 971-6129.",
  },
  listsTitle: { en: "3 — Checklists (print / save as PDF)", es: "3 — Listas (imprimir / guardar como PDF)", ht: "3 — Lis yo (enprime / anrejistre kòm PDF)" },
  pendingNote: { en: "Pending — not published yet (see the page for why).", es: "Pendiente — aún no se publica (vea la página para saber por qué).", ht: "An atant — li poko pibliye (gade paj la pou konnen poukisa)." },
} as const;

function Tri({ text }: { text: { en: string; es: string; ht: string } }) {
  return (
    <>
      <span className="block">{text.en}</span>
      <span className="mt-1 block text-slate-600">{text.es}</span>
      <span className="mt-1 block text-slate-600">{text.ht}</span>
    </>
  );
}

const SLUG_FOR: Record<string, string> = {
  "i130-nvc": "i-130",
  n400: "n-400",
  i90: "i-90",
  i485: "i-485",
  i131: "i-131",
  i765: "i-765",
  beneficiary: "beneficiary-assets",
};

export default function ChecklistsIndexPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-10 pb-24 cmd-scope rounded-2xl shadow-cmd">
      <p className="text-sm font-semibold text-niptei-blue">
        <Tri text={T.kicker} />
      </p>
      <h1 className="mt-2 text-3xl font-bold text-niptei-navy">
        <Tri text={T.title} />
      </h1>
      <p className="mt-3 text-slate-700">
        <Tri text={T.intro} />
      </p>

      <section aria-labelledby="idx-qualifier" className="mt-8 rounded-lg border border-slate-300 bg-white p-4 shadow-sm">
        <h2 id="idx-qualifier" className="text-xl font-bold text-niptei-navy">
          <Tri text={T.qualifierTitle} />
        </h2>
        <p className="mt-2 text-sm text-slate-700">
          <Tri text={T.qualifierBody} />
        </p>
        <p className="mt-3">
          <Link
            href="/free-tools/sponsor-income"
            className="inline-block rounded bg-slate-900 px-4 py-2 text-sm font-semibold text-white"
          >
            Open the Sponsor Qualifier →
          </Link>
        </p>
      </section>

      <section aria-labelledby="idx-intake" className="mt-4 rounded-lg border border-slate-300 bg-white p-4 shadow-sm">
        <h2 id="idx-intake" className="text-xl font-bold text-niptei-navy">
          <Tri text={T.intakeTitle} />
        </h2>
        <p className="mt-2 text-sm text-slate-700">
          <Tri text={T.intakeBody} />
        </p>
        <p className="mt-3">
          <Link
            href="/free-tools/sponsor-intake"
            className="inline-block rounded bg-slate-900 px-4 py-2 text-sm font-semibold text-white"
          >
            Start intake &amp; upload →
          </Link>
        </p>
      </section>

      <section aria-labelledby="idx-lists" className="mt-8">
        <h2 id="idx-lists" className="text-xl font-bold text-niptei-navy">
          <Tri text={T.listsTitle} />
        </h2>
        <ul className="mt-3 space-y-3">
          {CHECKLIST_PACKET.map((entry) => {
            const slug = SLUG_FOR[entry.templateId] ?? entry.templateId;
            return (
              <li key={entry.templateId} className="rounded-lg border border-slate-300 bg-white p-4 shadow-sm">
                <h3 className="text-base font-semibold">
                  <span className="mr-2 rounded bg-slate-900 px-2 py-0.5 text-xs font-bold text-white">
                    {entry.formCode}
                  </span>
                  {loc(entry.title, "en")}
                </h3>
                <p className="mt-1 text-sm text-slate-600">{loc(entry.title, "es")}</p>
                <p className="mt-1 text-sm text-slate-600">{loc(entry.title, "ht")}</p>
                {!entry.ready && (
                  <p className="mt-2 text-sm text-amber-900">
                    <Tri text={T.pendingNote} />
                  </p>
                )}
                <p className="mt-3">
                  <Link
                    href={`/free-tools/checklists/${slug}`}
                    className="inline-block rounded bg-slate-900 px-4 py-2 text-sm font-semibold text-white"
                  >
                    {entry.ready ? "Open checklist →" : "Why is it pending? →"}
                  </Link>
                </p>
              </li>
            );
          })}
        </ul>
      </section>

      <p className="mt-6 text-xs text-slate-600">{SEO_DISCLAIMER}</p>

      <p className="mt-6 text-xs text-slate-500">
        <Link href="/free-tools" className="text-blue-600 underline">
          ← All free tools
        </Link>{" "}
        ·{" "}
        <Link href="/free-tools/sponsor-income" className="text-blue-600 underline">
          Sponsor qualifier →
        </Link>{" "}
        ·{" "}
        <Link href="/free-tools/sponsor-intake" className="text-blue-600 underline">
          Start intake &amp; upload →
        </Link>
      </p>
      <StickyContactButton lang="en" />
    </main>
  );
}
