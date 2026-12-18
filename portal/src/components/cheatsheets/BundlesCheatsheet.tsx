// BundlesCheatsheet — the 16 filing bundles as a reference panel inside
// the professional back offices (preparer, law student, attorney, DOJ
// nonprofit). Same 16 bundles, every form listed, every stage shown.
// Reference view only: it changes no prices and creates no cases.
//
// BRAND RULE (founder, Dec 3, 2026 ~4:15 PM): no hard-coded brand on
// this panel — no brand name, no phone number baked in. The viewing
// professional's own brand (display_name / organization) and phone come
// in as props from the mounting dashboard; when nothing is set the panel
// falls back to the neutral "Your practice". The "{PHONE}" token in
// priceNote strings is substituted at render time (fallback:
// "your preparer").
//
// ROLE RULE (standing rule — do not weaken) + UNLOCK RULE (founder,
// Dec 3, 2026 ~4:21 PM): attorney and DOJ views show all forms as
// fileable. DIY is ALWAYS unlocked — the client can always file their
// own forms, including waivers and asylum. Preparer and law-student
// views show I-601, I-601A, I-212, I-589 and complex RFE/NOID as
// CLERICAL HELP ONLY (typing, translating, assembling) with the
// boundary in plain language and "Attorney / DOJ recommended" beside
// the preparer path — never a hard lock, never a forced handoff.
// Every other form shows the preparer path AND a "Hand off to an
// attorney / DOJ if you prefer" choice — the handoff is the client's
// choice, never forced. ONLY Form G-28 stays attorney / DOJ only: it
// is the representative's entry of appearance, not the client's
// application.
import Link from "next/link";
import {
  BUNDLES_CHEATSHEET,
  BUNDLE_FORM_LANDING_CODES,
  BEFORE_YOU_MAIL_GATES,
  LOCKBOX_NOTE,
  RED_FLAGS_STRIP,
  DEADLINES_STRIP,
  UNLOCK_CLIENT_CHOOSES_BANNER,
  CLERICAL_BOUNDARY,
  ATTORNEY_RECOMMENDED_LABEL,
  ASYLUM_ONE_YEAR_WARNING,
  G28_EXPLAINER,
  type BundlesCheatsheetRole,
} from "@/lib/bundleCheatsheet";

const REQUIREMENT_LABEL: Record<string, string> = {
  required: "Required",
  optional: "Optional",
  conditional: "Only if it applies",
};

export default function BundlesCheatsheet(props: {
  role: BundlesCheatsheetRole;
  /** Compact = bundle titles + sequence + link (dashboard embed).
   *  Full = every stage and every form. */
  compact?: boolean;
  /** Viewing professional's own brand (display_name / organization from
   *  their profile). Falls back to "Your practice" when unset. */
  brandName?: string;
  /** Viewing professional's own phone (public_phone from their profile).
   *  Falls back to "your preparer" when unset. */
  phone?: string;
  /** Live bundle completion for the open case (Stream 4, Addition A).
   *  Keyed by bundle id; when a bundle has an entry, its header shows
   *  "N of M complete" (+ a ready badge when every item is complete).
   *  Absent on the plain reference view — the dashboards pass it only
   *  when a case is open (see the report for the threading note). */
  completionByBundle?: Record<
    string,
    { complete: number; total: number; ready: boolean }
  >;
}) {
  const { role, compact = false } = props;
  const restricted = role === "preparer" || role === "law_student";
  const brand = props.brandName?.trim() || "Your practice";
  const phone = props.phone?.trim() || "your preparer";
  const withPhone = (text: string) => text.split("{PHONE}").join(phone);
  return (
    <section
      aria-labelledby="bundles-cheatsheet-heading"
      className="rounded-lg border border-indigo-300 bg-indigo-50 p-4 shadow-sm"
    >
      <h2
        id="bundles-cheatsheet-heading"
        className="text-lg font-semibold text-indigo-950"
      >
        {brand} — Filing Bundles Cheatsheet: all 16 bundles, every form,
        every stage
      </h2>
      <p className="mt-1 text-sm text-indigo-900">
        Reference only — this panel changes no prices and creates no cases.
        Every bundle shows its forms, its stages, and whether each form is
        required, optional, or only if it applies. Need just one form?
        Every bundle links to its forms, and each form can also be filed
        on its own at its locked single-form flat price — the single-form
        option stays visible on every bundle.
      </p>
      <p className="mt-2 rounded border border-emerald-400 bg-emerald-50 p-2 text-sm font-medium text-emerald-900">
        Client chooses: {UNLOCK_CLIENT_CHOOSES_BANNER}
      </p>
      <p className="mt-2 rounded border border-red-300 bg-red-50 p-2 text-sm font-medium text-red-900">
        {G28_EXPLAINER}
      </p>
      {restricted && (
        <p className="mt-2 rounded border border-amber-400 bg-amber-50 p-2 text-sm font-medium text-amber-900">
          Clerical help only on the marked forms (I-601, I-601A, I-212,
          I-589, complex RFE / NOID responses): {CLERICAL_BOUNDARY}{" "}
          {ATTORNEY_RECOMMENDED_LABEL} — send the client to a licensed
          attorney or a DOJ-accredited representative if they prefer, or
          if the case needs legal advice.
        </p>
      )}
      {!compact && (
        <>
          <div className="mt-3 rounded border border-slate-300 bg-white p-3">
            <p className="text-sm font-bold text-slate-900">
              Before you mail — 4 gates (check all four, every packet)
            </p>
            <p className="mt-1 text-xs text-slate-600">
              Why it matters: USCIS Policy Alert PA-2026-05 (Aug 5, 2026)
              lets officers deny without an RFE / NOID when required
              initial evidence is missing — 12 weeks is a maximum RFE
              response period, and any response, even partial, is treated
              as a request for a decision.
            </p>
            <ol className="mt-1 list-decimal space-y-1 pl-5 text-sm text-slate-700">
              {BEFORE_YOU_MAIL_GATES.map((gate) => (
                <li key={gate}>{gate}</li>
              ))}
            </ol>
            <p className="mt-2 text-xs text-slate-600">{LOCKBOX_NOTE}</p>
          </div>
          <div className="mt-3 rounded border border-red-300 bg-red-50 p-3">
            <p className="text-sm font-bold text-red-900">
              Red flags / traps — stop and get an attorney if any applies
            </p>
            <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-red-900">
              {RED_FLAGS_STRIP.map((flag) => (
                <li key={flag}>{flag}</li>
              ))}
            </ul>
          </div>
          <div className="mt-3 rounded border border-slate-300 bg-white p-3">
            <p className="text-sm font-bold text-slate-900">Deadlines</p>
            <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-slate-700">
              {DEADLINES_STRIP.map((d) => (
                <li key={d}>{d}</li>
              ))}
            </ul>
          </div>
        </>
      )}
      <ol className="mt-4 space-y-4">
        {BUNDLES_CHEATSHEET.map((bundle) => {
          const completion = props.completionByBundle?.[bundle.id];
          return (
          <li
            key={bundle.id}
            className="rounded-lg border border-indigo-200 bg-white p-3"
          >
            <p className="text-sm font-bold text-indigo-950">
              {bundle.number}. {bundle.title}
              {completion && (
                <span className="ml-2 rounded bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-800">
                  {completion.complete} of {completion.total} complete
                  {completion.ready ? " — ready for filing" : ""}
                </span>
              )}
            </p>
            <p className="mt-0.5 text-sm text-slate-700">
              {bundle.sequence}
            </p>
            {!compact &&
              bundle.stages.map((stage, si) => (
                <div key={`${bundle.id}-stage-${si}`} className="mt-2">
                  <p className="text-sm font-semibold text-slate-800">
                    {stage.title}
                  </p>
                  <ul className="mt-1 space-y-1 pl-4">
                    {stage.forms.map((form, fi) => {
                      const lockedForRole = Boolean(
                        form.locked && restricted
                      );
                      const clericalForRole = Boolean(
                        form.clericalOnly && restricted
                      );
                      const hasLanding = BUNDLE_FORM_LANDING_CODES.includes(
                        form.code
                      );
                      return (
                        <li
                          key={`${bundle.id}-${form.code}-${fi}`}
                          className="text-sm text-slate-700"
                        >
                          {hasLanding && !lockedForRole ? (
                            <Link
                              href={`/forms/${form.code}`}
                              className="font-semibold text-blue-700 underline"
                            >
                              {form.code}
                            </Link>
                          ) : (
                            <span className="font-semibold">{form.code}</span>
                          )}
                          {" — "}
                          {form.label}{" "}
                          <span className="font-medium">
                            ({REQUIREMENT_LABEL[form.requirement]}
                            {form.condition ? `: ${form.condition}` : ""})
                          </span>
                          {form.uscisFee ? (
                            <span className="text-slate-600">
                              {" "}
                              — USCIS fee: {form.uscisFee}
                            </span>
                          ) : (
                            <span className="text-slate-600">
                              {" "}
                              — USCIS fee: confirm at uscis.gov/fees
                            </span>
                          )}
                          {form.filing ? (
                            <span className="text-slate-600">
                              {" "}
                              — {form.filing}
                            </span>
                          ) : null}
                          {form.note ? (
                            <span className="text-slate-600">
                              {" "}
                              — {form.note}
                            </span>
                          ) : null}
                          {lockedForRole && (
                            <span className="ml-1 font-semibold text-red-800">
                              Attorney / DOJ only — Get an attorney —{" "}
                              <Link
                                href="/professionals"
                                className="text-blue-700 underline"
                              >
                                Find Attorney / DOJ
                              </Link>
                            </span>
                          )}
                          {!lockedForRole && form.locked && (
                            <span className="ml-1 text-slate-600">
                              (Attorney / DOJ only — a preparer can never
                              file Form G-28, and a client filing for
                              themselves does not file one at all.)
                            </span>
                          )}
                          {clericalForRole && (
                            <span className="ml-1 font-medium text-amber-800">
                              Clerical help only — typing from your own
                              information, translating, assembling. DIY $25
                              always available. Review $150 — a human
                              always checks. {ATTORNEY_RECOMMENDED_LABEL} —{" "}
                              <Link
                                href="/professionals"
                                className="text-blue-700 underline"
                              >
                                Find Attorney / DOJ
                              </Link>
                              {form.code === "I-589" ? (
                                <span>
                                  {" "}
                                  {ASYLUM_ONE_YEAR_WARNING}
                                </span>
                              ) : null}
                            </span>
                          )}
                          {!clericalForRole && !lockedForRole && (
                            <span className="ml-1 text-slate-600">
                              or hand off to an attorney / DOJ if you prefer
                              —{" "}
                              <Link
                                href="/professionals"
                                className="text-blue-700 underline"
                              >
                                Find Attorney / DOJ
                              </Link>
                            </span>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            <p className="mt-2 text-sm text-slate-700">
              {withPhone(bundle.priceNote)}
            </p>
            {bundle.proofToGather ? (
              <p className="mt-1 text-sm text-slate-700">
                <span className="font-semibold">Proof to gather: </span>
                {bundle.proofToGather}
              </p>
            ) : null}
            {!compact && bundle.documents && bundle.documents.length > 0 && (
              <div className="mt-2">
                <p className="text-sm font-semibold text-slate-800">
                  Full document checklist — every document needed
                </p>
                <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-slate-700">
                  {bundle.documents.map((doc) => (
                    <li key={doc}>{doc}</li>
                  ))}
                </ul>
              </div>
            )}
            <p className="mt-1 text-sm">
              <Link
                href={bundle.href}
                className="font-semibold text-blue-700 underline"
              >
                {bundle.hrefLabel} — forms + full document checklist →
              </Link>
            </p>
          </li>
          );
        })}
      </ol>
      <p className="mt-3 text-xs text-indigo-900">
        TPS check: El Salvador, Ukraine — designated, decision
        pending; Lebanon TPS terminated effective Feb 12, 2027; Sudan TPS
        terminated effective Feb 16, 2027 — Sudan TPS work permits
        (A12/C19) stay valid through Feb 16, 2027, even if the card date
        has passed — check uscis.gov/TPS before filing; designations
        change and litigation is ongoing. H.R. 1 fees (Oct 16, 2026) are in addition to regular
        fees, paid separately, non-waivable. Form G-28 alone is
        attorney / DOJ only — it is the representative&apos;s entry of
        appearance, not the client&apos;s application. Waivers, asylum and
        complex RFE / NOID responses are clerical-help only for
        preparers — never a hard lock, and the client always chooses.
        Educational information only, not legal advice.
      </p>
    </section>
  );
}
