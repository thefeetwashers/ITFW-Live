// /free-tools/sponsor-intake — intake & document-upload landing page
// (Dec 3, 2026). THE BRIDGE, not a second intake system: it links
// into the EXISTING guided intake (/intake — Path Finder, fee
// estimate, checklist preview, register, pay, case created) and the
// EXISTING document vault upload (signed-in portal, /portal
// #document-vault). Nothing here collects documents itself.
//
// What the visitor gets: what happens next (the real intake steps,
// reused from src/lib/finalSweep.ts INTAKE_STEPS — never retyped),
// what to have ready (the sponsor-qualifier proof checklist), the
// upload link, and text/call (772) 971-6129. Free steps are free;
// the paid boundary is shown exactly as the intake page states it.
import type { Metadata } from "next";
import Link from "next/link";
import { INTAKE_STEPS, INTAKE_FREE_PAID_BOUNDARY } from "@/lib/finalSweep";
import { qs } from "@/lib/sponsorQualifier";
import CheckoutButton from "@/components/CheckoutButton";

export const metadata: Metadata = {
  title: "Start intake & upload documents — Sponsor Qualifier | Immigration with NIPTEI",
  description:
    "You checked the sponsor qualifier. Next: the guided intake (free steps first), your document checklist, and uploading to the Document Vault. Text or call (772) 971-6129.",
};

const T = {
  kicker: { en: "Immigration with NIPTEI — Next step", es: "Immigration with NIPTEI — Siguiente paso", ht: "Immigration with NIPTEI — Pwochen etap" },
  title: { en: "Start intake & upload your documents", es: "Inicie la admisión y suba sus documentos", ht: "Kòmanse admisyon an epi mete dokiman ou yo" },
  intro: {
    en: "Whether the qualifier said your income works or you are still short, the next step is the same. Start the guided intake below, gather the documents from your checklist, and upload them to the Document Vault.",
    es: "Ya sea que el calificador diga que su ingreso funciona o que aún le falte, el siguiente paso es el mismo. Inicie la admisión guiada abajo, reúna los documentos de su lista y súbalos al Baúl de Documentos.",
    ht: "Kit kalifikatè a di revni ou mache oswa ou poko rive, pwochen etap la menm. Kòmanse admisyon gide anba a, rasanble dokiman yo nan lis ou a, epi mete yo nan Vout Dokiman an.",
  },
  stepsTitle: { en: "What happens next", es: "Qué sigue", ht: "Kisa k ap pase apre" },
  freeLabel: { en: "Free", es: "Gratis", ht: "Gratis" },
  paidLabel: { en: "Paid — after the free steps", es: "Pagado — después de los pasos gratuitos", ht: "Peye — apre etap gratis yo" },
  readyTitle: { en: "What to have ready", es: "Qué tener listo", ht: "Sa pou ou gen pare" },
  readyBody: {
    en: "Bring the proof from your sponsor-qualifier checklist: tax return or IRS transcript, W-2s/1099s, recent pay stubs, employer letter, and the proof for each asset you counted (bank statements, deeds, appraisals, titles). Any document not in English needs a full certified English translation.",
    es: "Traiga la prueba de su lista del calificador: declaración de impuestos o transcripción del IRS, W-2/1099, talones de pago recientes, carta del empleador y la prueba de cada activo que contó (estados bancarios, escrituras, tasaciones, títulos). Cualquier documento que no esté en inglés necesita una traducción completa certificada al inglés.",
    ht: "Pote prèv yo nan lis kalifikatè ou a: deklarasyon taks oswa transkripsyon IRS, W-2/1099, fich peye resan, lèt anplwayè, ak prèv pou chak byen ou te konte (deklarasyon labank, tit pwopriyete, evalyasyon, tit machin). Nenpòt dokiman ki pa an anglè bezwen yon tradiksyon anglè konplè sètifye.",
  },
  uploadTitle: { en: "Upload your documents", es: "Suba sus documentos", ht: "Mete dokiman ou yo" },
  uploadBody: {
    en: "Documents upload in the Document Vault, inside your signed-in portal. Finish the intake first — your case and vault open after registration. If we sent you a guest upload link, use that link instead; it opens the vault without signing in.",
    es: "Los documentos se suben en el Baúl de Documentos, dentro de su portal con sesión iniciada. Termine primero la admisión — su caso y su baúl se abren después del registro. Si le enviamos un enlace de subida para invitados, use ese enlace; abre el baúl sin iniciar sesión.",
    ht: "Yo mete dokiman yo nan Vout Dokiman an, andedan pòtay ou lè ou konekte. Fini admisyon an anvan — ka ou ak vout ou louvri apre enskripsyon an. Si nou te voye ou yon lyen pou mete dokiman kòm envite, itilize lyen sa a pito; li louvri vout lan san ou pa konekte.",
  },
  uploadButton: { en: "Open the Document Vault (sign in first) →", es: "Abrir el Baúl de Documentos (inicie sesión primero) →", ht: "Louvri Vout Dokiman an (konekte anvan) →" },
  intakeButton: { en: "Start the guided intake →", es: "Iniciar la admisión guiada →", ht: "Kòmanse admisyon gide a →" },
  // Sponsor Handling (Dec 12, 2026 — Sweep B employer/sponsor
  // audit): the $75/case service has been on the public pricing
  // page since the Dec 10 price lock, but no page could sell it.
  // This section is that door. The ES/HT strings below are
  // DRAFTS pending native-speaker review (the same flag the
  // portal i18n framework uses) — the English is the reference.
  handlingTitle: { en: "Or hand the sponsor paperwork to us — $75 per case", es: "O déjenos el papeleo del patrocinador a nosotros — $75 por caso", ht: "Oswa kite papye patwon an pou nou — $75 pa ka" },
  handlingBody: {
    en: "Sponsor Handling — “Do It For Me”: for one I-864 case, we prepare the sponsor's side of the paperwork with you — the affidavit-of-support forms and the evidence packet from your checklist — for a flat $75. It is a preparation service, so state law applies: the checkout asks for your state once, and in a few states it will point you to an attorney or DOJ-accredited representative instead. You can always do the sponsor paperwork yourself, free, through the guided intake above.",
    es: "Sponsor Handling — «Hágalo por mí»: para un caso I-864, preparamos con usted la parte del patrocinador — los formularios de la declaración jurada de patrocinio y el paquete de pruebas de su lista — por un precio fijo de $75. Es un servicio de preparación, así que aplica la ley estatal: el pago pregunta su estado una vez, y en algunos estados le indicará un abogado o representante acreditado por el DOJ. Usted siempre puede hacer el papeleo del patrocinador usted mismo, gratis, con la admisión guiada de arriba.",
    ht: "Sponsor Handling — «Fè l pou mwen»: pou yon ka I-864, nou prepare bò patwon an avèk ou — fòmilè deklarasyon sipò yo ak pakè prèv ki nan lis ou a — pou yon pri fiks $75. Se yon sèvis preparasyon, kidonk lwa eta a aplike: peman an mande eta ou yon sèl fwa, epi nan kèk eta l ap mennen ou bay yon avoka oswa yon reprezantan DOJ akredite. Ou toujou ka fè papye patwon an ou menm, gratis, nan admisyon gide anwo a.",
  },
  handlingButton: { en: "Buy Sponsor Handling — $75", es: "Comprar Sponsor Handling — $75", ht: "Achte Sponsor Handling — $75" },
} as const;

type Lang = "en" | "es" | "ht";

function Tri({ text }: { text: { en: string; es: string; ht: string } }) {
  return (
    <>
      <span className="block">{text.en}</span>
      <span className="mt-1 block text-slate-600">{text.es}</span>
      <span className="mt-1 block text-slate-600">{text.ht}</span>
    </>
  );
}

export default function SponsorIntakePage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-10 cmd-scope rounded-2xl shadow-cmd">
      <p className="text-sm font-semibold text-niptei-blue">
        <Tri text={T.kicker} />
      </p>
      <h1 className="mt-2 text-3xl font-bold text-niptei-navy">
        <Tri text={T.title} />
      </h1>
      <p className="mt-3 text-slate-700">
        <Tri text={T.intro} />
      </p>

      <section aria-labelledby="intake-steps" className="mt-8">
        <h2 id="intake-steps" className="text-xl font-bold text-niptei-navy">
          <Tri text={T.stepsTitle} />
        </h2>
        <ol className="mt-3 space-y-3">
          {INTAKE_STEPS.map((step, i) => (
            <li key={step.id} className="rounded-lg border border-slate-300 bg-white p-4 shadow-sm">
              <p className="text-base font-semibold">
                {step.title}{" "}
                <span
                  className={`ml-1 rounded px-2 py-0.5 text-xs font-bold ${
                    i < INTAKE_FREE_PAID_BOUNDARY ? "bg-green-100 text-green-900" : "bg-amber-100 text-amber-900"
                  }`}
                >
                  {i < INTAKE_FREE_PAID_BOUNDARY ? (
                    <Tri text={T.freeLabel} />
                  ) : (
                    <Tri text={T.paidLabel} />
                  )}
                </span>
              </p>
              <p className="mt-1 text-sm text-slate-700">{step.detail}</p>
              {step.href && (
                <p className="mt-2">
                  <Link href={step.href} className="text-sm font-semibold text-blue-700 underline">
                    {step.hrefLabel} →
                  </Link>
                </p>
              )}
            </li>
          ))}
        </ol>
        <p className="mt-3">
          <Link
            href="/intake"
            className="inline-block rounded bg-slate-900 px-4 py-2 text-sm font-semibold text-white"
          >
            <Tri text={T.intakeButton} />
          </Link>
        </p>
      </section>

      <section aria-labelledby="intake-ready" className="mt-8">
        <h2 id="intake-ready" className="text-xl font-bold text-niptei-navy">
          <Tri text={T.readyTitle} />
        </h2>
        <p className="mt-2 text-sm text-slate-700">
          <Tri text={T.readyBody} />
        </p>
        <p className="mt-3 flex flex-wrap gap-2">
          <Link
            href="/free-tools/checklists"
            className="rounded bg-white px-4 py-2 text-sm font-semibold text-slate-900 ring-1 ring-slate-300"
          >
            {qs("ctaChecklistsButton", "en")}
          </Link>
          <Link
            href="/free-tools/sponsor-income"
            className="rounded bg-white px-4 py-2 text-sm font-semibold text-slate-900 ring-1 ring-slate-300"
          >
            ← Sponsor qualifier
          </Link>
        </p>
      </section>

      <section aria-labelledby="intake-upload" className="mt-8">
        <h2 id="intake-upload" className="text-xl font-bold text-niptei-navy">
          <Tri text={T.uploadTitle} />
        </h2>
        <p className="mt-2 text-sm text-slate-700">
          <Tri text={T.uploadBody} />
        </p>
        <p className="mt-3">
          <Link
            href="/portal#document-vault"
            className="inline-block rounded bg-slate-900 px-4 py-2 text-sm font-semibold text-white"
          >
            <Tri text={T.uploadButton} />
          </Link>
        </p>
      </section>

      <section aria-labelledby="intake-handling" className="mt-8 rounded-lg border border-slate-300 bg-white p-4 shadow-sm">
        <h2 id="intake-handling" className="text-xl font-bold text-niptei-navy">
          <Tri text={T.handlingTitle} />
        </h2>
        <p className="mt-2 text-sm text-slate-700">
          <Tri text={T.handlingBody} />
        </p>
        <div className="mt-3 max-w-md">
          <CheckoutButton
            priceKey="addon_sponsor_handling"
            needsClientState
            label="Buy Sponsor Handling — $75"
          />
        </div>
      </section>

      <section aria-labelledby="intake-contact" className="mt-8 rounded-lg border border-slate-900 bg-slate-900 p-4 text-white">
        <h2 id="intake-contact" className="text-xl font-bold">
          {qs("ctaTitle", "en")}
        </h2>
        <p className="mt-2 text-sm text-slate-200">
          {qs("ctaBody", "en")}
        </p>
        <p className="mt-3 flex flex-wrap gap-2">
          <a href="tel:+17729716129" className="rounded bg-white px-4 py-2 text-sm font-semibold text-slate-900">
            {qs("ctaCallButton", "en")}
          </a>
          <a
            href="https://wa.me/17729716129"
            target="_blank"
            rel="noreferrer"
            className="rounded bg-white px-4 py-2 text-sm font-semibold text-slate-900"
          >
            WhatsApp (772) 971-6129
          </a>
        </p>
      </section>

      <p className="mt-6 text-xs text-slate-500">
        <Link href="/free-tools/sponsor-income" className="text-blue-600 underline">
          ← Sponsor qualifier
        </Link>{" "}
        ·{" "}
        <Link href="/free-tools/checklists" className="text-blue-600 underline">
          All checklists →
        </Link>
      </p>
    </main>
  );
}
