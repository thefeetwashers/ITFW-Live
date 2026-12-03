// /onboarding/popup-cancelled — shown when a visitor cancels out of
// Stripe Checkout during popup onboarding (Dec 3, 2026).
//
// Server component, matching /onboarding/popup-success in style.
// No payment was taken: cancelling Stripe Checkout charges nothing,
// and the case the popup created is saved as intake — the visitor
// can pay later from the payment link the office sends, or by
// calling / texting the office. Nothing here is trusted from the
// URL alone: the case summary is read from the database by caseId
// (service-role read) and shows only the package, forms and totals
// — no client name, email or other PII, because anyone holding the
// link could open it.
//
// Key lines are EN + ES + HT (the portal's i18n lib,
// src/lib/i18n.ts, carries only the language list and labels —
// no translation dictionary — so this page carries its own
// short trilingual copy, like the success page).
import Link from "next/link";
import { createClient } from "@supabase/supabase-js";
import LanguagePicker from "@/components/LanguagePicker";

export const runtime = "nodejs";

export const metadata = {
  title: "Payment cancelled — Immigration with NIPTEI",
  description:
    "You cancelled the payment. No payment was taken and your case is saved — the office will send you a payment link, or call us and we will help you pay.",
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
}

export default async function PopupCancelledPage({
  searchParams,
}: {
  searchParams: { caseId?: string };
}) {
  const caseId = (searchParams.caseId ?? "").trim();

  // --- Order summary from the database (read-only) -----------------------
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
          .select("package_title, ordered_forms, payment_plan_type, total_service_fee_cents")
          .eq("case_id", caseId)
          .maybeSingle();
        const { data: invoiceRows } = await admin
          .from("invoices")
          .select("status")
          .eq("case_id", caseId)
          .order("created_at", { ascending: true })
          .limit(1);
        const o = orderRow as {
          package_title?: string;
          ordered_forms?: string[];
          payment_plan_type?: string;
          total_service_fee_cents?: number;
        } | null;
        const c = caseRow as { forms?: string[] } | null;
        const firstInvoice = Array.isArray(invoiceRows)
          ? (invoiceRows[0] as { status?: string } | undefined)
          : undefined;
        order = {
          packageTitle: o?.package_title ?? null,
          forms: o?.ordered_forms ?? c?.forms ?? [],
          paymentPlan: o?.payment_plan_type ?? null,
          prepTotalCents: o?.total_service_fee_cents ?? null,
          firstInvoiceStatus: firstInvoice?.status ?? null,
        };
      } catch {
        order = null;
      }
    }
  }

  return (
    <main className="mx-auto max-w-2xl px-4 py-8">
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-xl font-semibold text-slate-900">
          Immigration with NIPTEI
        </h1>
        <LanguagePicker />
      </div>

      <div className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900">
          Payment cancelled — nothing was charged.
        </h2>
        <div className="mt-2">
          <Trilingual
            en="Payment cancelled — nothing was charged."
            es="Pago cancelado — no se cobró nada."
            ht="Peman anile — yo pa chaje anyen."
          />
        </div>

        <div className="mt-4">
          <Trilingual
            en="Your case is saved. No payment was taken, and your information is kept so you can pay later — the office will send you a payment link for your first invoice."
            es="Su caso está guardado. No se cobró ningún pago y su información se conserva para que pueda pagar después — la oficina le enviará un enlace de pago para su primera factura."
            ht="Dosye ou an anrejistre. Yo pa pran okenn peman, epi enfòmasyon ou yo konsève pou ou ka peye pita — biwo a ap voye yon lyen peman pou premye fakti ou."
          />
        </div>

        {order && (order.packageTitle || order.forms.length > 0) ? (
          <div className="mt-4 space-y-2 border-t border-slate-200 pt-4 text-sm text-slate-700">
            {order.packageTitle ? (
              <p>
                <span className="font-medium">Package: </span>
                {order.packageTitle}
              </p>
            ) : null}
            {order.forms.length > 0 ? (
              <p>
                <span className="font-medium">Forms: </span>
                {order.forms.join(", ")}
              </p>
            ) : null}
            {order.prepTotalCents !== null ? (
              <p>
                <span className="font-medium">Service total: </span>
                {formatDollars(order.prepTotalCents)}
              </p>
            ) : null}
            {order.firstInvoiceStatus ? (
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
        ) : null}

        <div className="mt-6 border-t border-slate-200 pt-4">
          <h3 className="font-medium text-slate-900">What happens next</h3>
          <div className="mt-2">
            <Trilingual
              en="Check your email for the invite link, set your password, then sign in to see your case. When you are ready to pay, use the payment link the office sends, or call or text us and we will help you pay."
              es="Revise su correo electrónico para ver el enlace de invitación, cree su contraseña y luego inicie sesión para ver su caso. Cuando esté listo para pagar, use el enlace de pago que le envíe la oficina, o llámenos o escríbanos y le ayudaremos a pagar."
              ht="Tcheke imèl ou pou lyen envitasyon an, mete modpas ou, apre sa konekte pou wè dosye ou. Lè ou pare pou peye, sèvi ak lyen peman biwo a voye a, oswa rele oswa ekri nou epi n ap ede ou peye."
            />
          </div>
          <p className="mt-4 text-sm text-slate-700">
            Call or text: <span className="font-semibold">{OFFICE_PHONE}</span>
            {" · "}
            Email:{" "}
            <a className="font-semibold text-blue-700" href={`mailto:${OFFICE_EMAIL}`}>
              {OFFICE_EMAIL}
            </a>
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Link
              href="/login"
              className="rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              Sign in to see your case
            </Link>
            {caseId ? (
              <Link
                href={`/portal?caseId=${encodeURIComponent(caseId)}`}
                className="rounded border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Go to the portal
              </Link>
            ) : null}
            <Link
              href="https://immigration.niptei.com"
              className="rounded border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Back to immigration.niptei.com
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
