// /onboarding/storefront-success — shown after Stripe Checkout when a
// storefront checkout payment completes (Dec 4, 2026).
//
// Server component. It verifies the Stripe session id itself
// (the session's metadata.source must be "storefront_checkout",
// metadata.lead_id must match the leadId param, and
// payment_status must be "paid"). A session that does not verify
// shows an honest failure state, never a fake success. When it
// verifies, the client poller below fetches the fulfillment
// outcome (cases + dashboard links) from the session API — the
// cases are shown ONLY when the API returns them.
//
// No client name, email or other PII is shown here: anyone
// holding the link could open it, so the page shows only the
// package, forms and amounts. Key lines are EN + ES + HT.
import Link from "next/link";
import { getStripe } from "@/lib/stripeClient";
import LanguagePicker from "@/components/LanguagePicker";
import StorefrontSuccessPoller from "./StorefrontSuccessPoller";

export const runtime = "nodejs";

export const metadata = {
  title: "Payment received — Immigration with NIPTEI",
  description:
    "Your storefront order payment was received. Your cases are being created — check your email for the confirmation and sign in to see your dashboard.",
};

const OFFICE_PHONE = "(772) 971-6129";
const OFFICE_EMAIL = "nipteiapp@gmail.com";

/** One key line in EN + ES + HT. */
function tr(en: string, es: string, ht: string) {
  return (
    <p className="text-sm text-slate-700">
      {en}
      <br />
      <span lang="es">{es}</span>
      <br />
      <span lang="ht">{ht}</span>
    </p>
  );
}

export default async function StorefrontSuccessPage({
  searchParams,
}: {
  searchParams: Promise<{ session_id?: string; leadId?: string }>;
}) {
  const params = await searchParams;
  const sessionId = (params.session_id ?? "").trim();
  const leadId = (params.leadId ?? "").trim();

  let verifyProblem: string | null = null;
  let verified = false;
  if (!sessionId || !leadId) {
    verifyProblem =
      "We could not find your payment reference — the link is missing the session or the order. Your payment may still have gone through.";
  } else {
    const stripe = getStripe();
    if (!stripe) {
      verifyProblem =
        "We could not verify your payment right now — the payment system is not connected in this build. Your payment may still have gone through: check your email for the confirmation, or call the office.";
    } else {
      try {
        const session = await stripe.checkout.sessions.retrieve(sessionId);
        const meta = session.metadata ?? {};
        if (meta.source !== "storefront_checkout") {
          verifyProblem =
            "This payment is not a storefront order, so we cannot show it here. If you paid, call the office and we will find your payment.";
        } else if (meta.lead_id !== leadId) {
          verifyProblem =
            "This payment does not match this order, so we cannot show it as paid. If you paid, call the office and we will find your payment.";
        } else if (session.payment_status !== "paid") {
          verifyProblem =
            "This payment is not marked as paid yet. If the money left your account, call the office — do not pay again until we check.";
        } else {
          verified = true;
        }
      } catch {
        verifyProblem =
          "We could not verify your payment right now. Your payment may still have gone through: check your email for the confirmation, or call the office.";
      }
    }
  }

  return (
    <main className="mx-auto max-w-2xl px-4 py-10">
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-2xl font-bold text-niptei-navy">Immigration with NIPTEI</h1>
        <LanguagePicker />
      </div>

      {verified ? (
        <>
          <h2 className="text-xl font-semibold text-slate-900">Payment received — thank you.</h2>
          {tr(
            "Your payment was received. Your cases are being created below — check your email for the confirmation.",
            "Su pago fue recibido. Sus casos se están creando abajo — revise su correo para la confirmación.",
            "Peman ou te resevwa. Ka ou yo ap kreye anba a — tcheke imèl ou pou konfimasyon an."
          )}
          <div className="mt-6">
            <StorefrontSuccessPoller sessionId={sessionId} />
          </div>
        </>
      ) : (
        <>
          <h2 className="text-xl font-semibold text-slate-900">
            We could not confirm your payment.
          </h2>
          <p className="mt-2 text-sm text-slate-700">{verifyProblem}</p>
          <p className="mt-4 text-sm text-slate-700">
            Call or text <strong>{OFFICE_PHONE}</strong> or email{" "}
            <a className="underline" href={`mailto:${OFFICE_EMAIL}`}>
              {OFFICE_EMAIL}
            </a>{" "}
            and we will find your payment. Do not pay again until we check.
          </p>
          <p className="mt-4">
            <Link href="/login" className="font-semibold text-niptei-navy underline">
              Sign in to your dashboard →
            </Link>
          </p>
        </>
      )}
    </main>
  );
}
