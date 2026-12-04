// /onboarding/popup-success — shown after Stripe Checkout when a
// popup onboarding payment completes (Dec 3, 2026).
//
// Server component. It verifies the Stripe session id itself
// (Stripe API: the session's metadata.case_id must match the
// caseId param, and payment_status must be "paid") and reads the
// order summary from the database (cases + service_orders +
// invoices, service-role read). Nothing here is trusted from the
// URL alone: a session that does not verify shows an honest
// failure state, never a fake success.
//
// What was paid is stated from the VERIFIED session metadata:
// Pay in Full = the full amount; Pay in 3 = Instalment 1 of 3
// (with what remains); Monthly = the first monthly payment
// (with how many payments remain). Government fees are separate
// and are never part of this payment.
//
// Key lines are EN + ES + HT (the portal's i18n lib,
 // src/lib/i18n.ts, carries only the language list and labels —
 // no translation dictionary — so this page carries its own
 // short trilingual copy). No client name, email or other PII is
// shown here: anyone holding the link could open it, so the page
// shows only the package, forms and amounts.
import Link from "next/link";
import { createClient } from "@supabase/supabase-js";
import { getStripe } from "@/lib/stripeClient";
import LanguagePicker from "@/components/LanguagePicker";

export const runtime = "nodejs";

export const metadata = {
  title: "Payment received — Immigration with NIPTEI",
  description:
    "Your popup onboarding payment was received. Check your email for the invite link, set your password, and sign in to see your case.",
};

const OFFICE_PHONE = "(772) 971-6129";

function formatDollars(cents: number): string {
  return `$${(cents / 100).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

/** One key line in EN + ES + HT. */
function Trilingual({ en, es, ht }: { en: string; es: string; ht: string }) {
  return (
    <div className="space-y-1 text-sm leading-relaxed text-slate-700">
      <p>{en}</p>
      <p lang="es">{es}</p>
      <p lang="ht">{ht}</p>
    </div>
  );
}

function getServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

interface OrderSummary {
  packageTitle: string | null;
  forms: string[];
  paymentPlan: string | null;
  prepTotalCents: number | null;
  firstInvoiceStatus: string | null;
  firstInvoiceCents: number | null;
  /** Pay-in-3 schedule (Dec 4, 2026): the instalments still to
   *  pay, on the days the client picked. The arrangements exist
   *  from order time, so this shows even before the webhook has
   *  created the Stripe schedule. */
  paymentSchedule: {
    installment: number;
    amountCents: number;
    dueDate: string;
    collection: "auto" | "link";
  }[];
}

export default async function PopupSuccessPage({
  searchParams,
}: {
  searchParams: { session_id?: string; caseId?: string };
}) {
  const sessionId = (searchParams.session_id ?? "").trim();
  const caseId = (searchParams.caseId ?? "").trim();

  // --- Verify the Stripe session -----------------------------------------
  let verified = false;
  let verifyProblem: string | null = null;
  let plan = "";
  let totalCents: number | null = null;
  let chargedNowCents: number | null = null;
  let cycles: number | null = null;
  if (!sessionId || !caseId) {
    verifyProblem =
      "We could not find your payment reference — the link is missing the session or case. Your payment may still have gone through.";
  } else {
    const stripe = getStripe();
    if (!stripe) {
      verifyProblem =
        "We could not verify your payment right now — the payment system is not connected in this build. Your payment may still have gone through: check your email for the invite link, or call the office.";
    } else {
      try {
        const session = await stripe.checkout.sessions.retrieve(sessionId);
        const meta = session.metadata ?? {};
        if (meta.case_id !== caseId) {
          verifyProblem =
            "This payment does not match this case, so we cannot show it as paid. If you paid, call the office and we will find your payment.";
        } else if (session.payment_status !== "paid") {
          verifyProblem =
            "This payment is not marked as paid yet. If the money left your account, call the office — do not pay again until we check.";
        } else {
          verified = true;
          plan = meta.plan ?? "";
          totalCents = Number(meta.total_cents ?? "0") || null;
          chargedNowCents =
            meta.installment === "1_of_3"
              ? Number(meta.installment_amount_cents ?? "0") || null
              : typeof session.amount_total === "number"
                ? session.amount_total
                : totalCents;
          cycles = meta.cycles ? Number(meta.cycles) || null : null;
        }
      } catch {
        verifyProblem =
          "We could not verify your payment right now. Your payment may still have gone through: check your email for the invite link, or call the office.";
      }
    }
  }

  // --- Order summary from the database ------------------------------------
  let order: OrderSummary | null = null;
  if (caseId) {
    const admin = getServiceClient();
    if (admin) {
      try {
        const { data: caseRow } = await admin
          .from("cases")
          .select("forms")
          .eq("id", caseId)
          .maybeSingle();
        const { data: orderRow } = await admin
          .from("service_orders")
          .select("id, package_title, ordered_forms, payment_plan_type, total_service_fee_cents")
          .eq("case_id", caseId)
          .maybeSingle();
        const { data: invoiceRows } = await admin
          .from("invoices")
          .select("status, service_fee_cents")
          .eq("case_id", caseId)
          .order("created_at", { ascending: true })
          .limit(1);
        const o = orderRow as {
          id?: string;
          package_title?: string;
          ordered_forms?: string[];
          payment_plan_type?: string;
          total_service_fee_cents?: number;
        } | null;
        const c = caseRow as { forms?: string[] } | null;
        const firstInvoice = Array.isArray(invoiceRows) ? (invoiceRows[0] as { status?: string; service_fee_cents?: number } | undefined) : undefined;
        // Pay-in-3 schedule (Dec 4, 2026): the arrangements the
        // order created, with the days the client picked. A
        // payment link on the arrangement means pay-by-link;
        // otherwise the instalment is charged automatically to
        // the card they paid with.
        let paymentSchedule: OrderSummary["paymentSchedule"] = [];
        if (o?.id) {
          const { data: arrangementRows } = await admin
            .from("payment_arrangements")
            .select("installment_number, due_date, amount_cents, status, stripe_payment_link")
            .eq("order_id", o.id)
            .eq("status", "scheduled")
            .order("installment_number", { ascending: true });
          paymentSchedule = (Array.isArray(arrangementRows) ? arrangementRows : [])
            .map((r) => {
              const row = r as Record<string, unknown>;
              const installment =
                typeof row.installment_number === "number" ? row.installment_number : 0;
              const amountCents =
                typeof row.amount_cents === "number" ? row.amount_cents : 0;
              const dueDate = typeof row.due_date === "string" ? row.due_date : "";
              if (installment < 2 || amountCents <= 0 || !dueDate) return null;
              return {
                installment,
                amountCents,
                dueDate,
                collection:
                  typeof row.stripe_payment_link === "string" && row.stripe_payment_link
                    ? ("link" as const)
                    : ("auto" as const),
              };
            })
            .filter(
              (v): v is OrderSummary["paymentSchedule"][number] => v !== null
            );
        }
        order = {
          packageTitle: o?.package_title ?? null,
          forms: o?.ordered_forms ?? c?.forms ?? [],
          paymentPlan: o?.payment_plan_type ?? null,
          prepTotalCents: o?.total_service_fee_cents ?? null,
          firstInvoiceStatus: firstInvoice?.status ?? null,
          firstInvoiceCents: firstInvoice?.service_fee_cents ?? null,
          paymentSchedule,
        };
      } catch {
        order = null;
      }
    }
  }

  const paidLabel =
    plan === "installments_3"
      ? "Instalment 1 of 3"
      : plan === "monthly_6" || plan === "monthly_12"
        ? `Monthly payment 1 of ${cycles ?? (plan === "monthly_6" ? 6 : 12)}`
        : "Paid in full";
  const remainingCents =
    plan === "installments_3" && totalCents !== null && chargedNowCents !== null
      ? totalCents - chargedNowCents
      : null;

  return (
    <main className="mx-auto max-w-2xl px-4 py-8">
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-xl font-semibold text-slate-900">
          Immigration with NIPTEI
        </h1>
        <LanguagePicker />
      </div>

      <div className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
        {verified ? (
          <>
            <h2 className="text-lg font-semibold text-green-700">
              Payment received — thank you.
            </h2>
            <div className="mt-2">
              <Trilingual
                en="Payment received — thank you."
                es="Pago recibido — gracias."
                ht="Peman resevwa — mèsi."
              />
            </div>
            <div className="mt-4 space-y-2 border-t border-slate-200 pt-4 text-sm text-slate-700">
              {order?.packageTitle ? (
                <p>
                  <span className="font-medium">Package: </span>
                  {order.packageTitle}
                </p>
              ) : null}
              {order && order.forms.length > 0 ? (
                <p>
                  <span className="font-medium">Forms: </span>
                  {order.forms.join(", ")}
                </p>
              ) : null}
              <p>
                <span className="font-medium">{paidLabel}: </span>
                {chargedNowCents !== null ? formatDollars(chargedNowCents) : "—"}
              </p>
              {remainingCents !== null && remainingCents > 0 ? (
                <div>
                  <p>
                    <span className="font-medium">Still to pay before filing: </span>
                    {formatDollars(remainingCents)} (Instalments 2 and 3).
                  </p>
                  {order?.paymentSchedule && order.paymentSchedule.length > 0 ? (
                    <ul className="mt-1 list-disc space-y-1 pl-5">
                      {order.paymentSchedule.map((s) => (
                        <li key={s.installment}>
                          Instalment {s.installment}: {formatDollars(s.amountCents)} on{" "}
                          {s.dueDate} —{" "}
                          {s.collection === "link"
                            ? "pay with the link we emailed you before that day."
                            : "charged automatically to the card you paid with. If the card cannot be charged, we email you a payment link before that day."}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-1 text-slate-500">
                      Instalments 2 and 3 are due before filing — the exact days are on your
                      case page.
                    </p>
                  )}
                </div>
              ) : null}
              {plan === "monthly_6" || plan === "monthly_12" ? (
                <p>
                  <span className="font-medium">Monthly plan: </span>
                  {cycles ?? (plan === "monthly_6" ? 6 : 12)} payments in total —
                  the remaining payments are billed monthly.
                </p>
              ) : null}
              {totalCents !== null && plan !== "full" ? (
                <p>
                  <span className="font-medium">Service total: </span>
                  {formatDollars(totalCents)}
                </p>
              ) : null}
              {order?.firstInvoiceStatus ? (
                <p>
                  <span className="font-medium">First invoice: </span>
                  {order.firstInvoiceStatus}
                </p>
              ) : null}
              <p className="text-slate-500">
                Government fees are separate — they are paid directly to
                USCIS / the Department of State, never to us.
              </p>
            </div>
            <div className="mt-6 border-t border-slate-200 pt-4">
              <h3 className="font-medium text-slate-900">What happens next</h3>
              <div className="mt-2">
                <Trilingual
                  en="Check your email for the invite link, set your password, then sign in to see your case. Your preparer will start on your packet and tell you which documents to upload."
                  es="Revise su correo electrónico para ver el enlace de invitación, cree su contraseña y luego inicie sesión para ver su caso. Su preparador comenzará su paquete y le dirá qué documentos subir."
                  ht="Tcheke imèl ou pou lyen envitasyon an, mete modpas ou, apre sa konekte pou wè dosye ou. Preparatè ou ap kòmanse pake ou epi l ap di ou ki dokiman pou ou voye."
                />
              </div>
              <div className="mt-4 flex flex-wrap gap-3">
                <Link
                  href="/login"
                  className="rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
                >
                  Sign in to see your case
                </Link>
                <Link
                  href={`/portal?caseId=${encodeURIComponent(caseId)}`}
                  className="rounded border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Go to the portal
                </Link>
              </div>
            </div>
          </>
        ) : (
          <>
            <h2 className="text-lg font-semibold text-amber-700">
              We could not confirm your payment yet
            </h2>
            <div className="mt-2">
              <Trilingual
                en={verifyProblem ?? "We could not confirm your payment yet."}
                es="Aún no pudimos confirmar su pago. Si el dinero salió de su cuenta, no pague de nuevo hasta que lo verifiquemos."
                ht="Nou poko ka konfime peman ou an. Si lajan an te sòti nan kont ou, pa peye ankò jiskaske nou verifye li."
              />
            </div>
            <div className="mt-4">
              <Trilingual
                en="Your case is saved. Do not pay again until we check — call or text the office and we will find your payment."
                es="Su caso está guardado. No pague de nuevo hasta que lo verifiquemos — llame o escriba a la oficina y encontraremos su pago."
                ht="Dosye ou an anrejistre. Pa peye ankò jiskaske nou verifye li — rele oswa ekri biwo a epi n ap jwenn peman ou an."
              />
            </div>
            <p className="mt-4 text-sm text-slate-700">
              Call or text: <span className="font-semibold">{OFFICE_PHONE}</span>
            </p>
            <div className="mt-4 flex flex-wrap gap-3">
              <Link
                href="/login"
                className="rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
              >
                Sign in
              </Link>
              <Link
                href="https://immigration.niptei.com"
                className="rounded border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Back to immigration.niptei.com
              </Link>
            </div>
          </>
        )}
      </div>
    </main>
  );
}
