// /onboarding/storefront-cancelled — shown when a visitor cancels out of
// Stripe Checkout during a storefront checkout (Dec 4, 2026).
//
// Server component, matching /onboarding/storefront-success in style.
// No payment was taken: cancelling Stripe Checkout charges nothing,
// and the order is saved as a lead in the professional's Lead Sheet
// — the office will send a payment link, or the visitor can call /
// text the office. Nothing here is trusted from the URL alone: the
// order summary is read from the database by leadId (service-role
// read) and shows only the services and totals — no client name,
// email or other PII, because anyone holding the link could open it.
//
// Key lines are EN + ES + HT.
import Link from "next/link";
import { createClient } from "@supabase/supabase-js";
import LanguagePicker from "@/components/LanguagePicker";

export const runtime = "nodejs";

export const metadata = {
  title: "Payment cancelled — Immigration with NIPTEI",
  description:
    "You cancelled the payment. No payment was taken and your order is saved — the office will send you a payment link, or call us and we will help you pay.",
};

const OFFICE_PHONE = "(772) 971-6129";
const OFFICE_EMAIL = "nipteiapp@gmail.com";

function formatDollars(cents: number): string {
  return `$${(cents / 100).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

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

function getServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

interface CancelledOrderRow {
  service_interested: string | null;
  quoted_fee_cents: number | null;
  payment_plan_offered: string | null;
}

export default async function StorefrontCancelledPage({
  searchParams,
}: {
  searchParams: Promise<{ leadId?: string }>;
}) {
  const params = await searchParams;
  const leadId = (params.leadId ?? "").trim();

  let order: CancelledOrderRow | null = null;
  if (leadId) {
    const admin = getServiceClient();
    if (admin) {
      try {
        const { data } = await admin
          .from("preparer_leads")
          .select("service_interested, quoted_fee_cents, payment_plan_offered")
          .eq("id", leadId)
          .maybeSingle();
        order = (data ?? null) as CancelledOrderRow | null;
      } catch {
        order = null;
      }
    }
  }

  const planLabel =
    order?.payment_plan_offered === "installments_3"
      ? "Pay in 3"
      : order?.payment_plan_offered === "full_upfront"
        ? "Pay in Full"
        : null;

  return (
    <main className="mx-auto max-w-2xl px-4 py-10">
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-2xl font-bold text-niptei-navy">Immigration with NIPTEI</h1>
        <LanguagePicker />
      </div>

      <h2 className="text-xl font-semibold text-slate-900">
        Payment cancelled — nothing was charged.
      </h2>
      {tr(
        "No payment was taken. Your order is saved — the office will send you a payment link, or call or text us and we will help you pay.",
        "No se cobró nada. Su pedido está guardado — la oficina le enviará un enlace de pago, o llámenos o escríbanos y le ayudaremos a pagar.",
        "Yo pa chaje anyen. Lòd ou a anrejistre — biwo a ap voye yon lyen peman pou ou, oswa rele oswa ekri nou epi n ap ede ou peye."
      )}

      {order && (
        <div className="mt-6 rounded border border-slate-200 bg-white px-4 py-3 text-sm text-slate-800">
          <p>
            <strong>Your order:</strong> {order.service_interested ?? "—"}
          </p>
          {typeof order.quoted_fee_cents === "number" && order.quoted_fee_cents > 0 && (
            <p>
              <strong>Service fee:</strong> {formatDollars(order.quoted_fee_cents)}
              {planLabel ? ` — ${planLabel}` : ""}
            </p>
          )}
          <p className="mt-2 text-slate-600">
            Government (USCIS) fees are separate — they are paid to USCIS, not to us.
          </p>
        </div>
      )}

      <p className="mt-4 text-sm text-slate-700">
        Call or text <strong>{OFFICE_PHONE}</strong> or email{" "}
        <a className="underline" href={`mailto:${OFFICE_EMAIL}`}>
          {OFFICE_EMAIL}
        </a>{" "}
        and we will help you pay.
      </p>
      <p className="mt-4">
        <Link href="/login" className="font-semibold text-niptei-navy underline">
          Sign in to your dashboard →
        </Link>
      </p>
    </main>
  );
}
