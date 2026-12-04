// /buy — signed-in client purchase from the Fee Calculator / cart
// (Dec 3, 2026).
//
// Server component. The public Fee Calculator and the cart hand a
// selection here as `?item=<kind>:<form>:<tier>` values
// (repeatable), plus the cart's `speed` and `plan` when the client
// already chose them. EVERYTHING is re-derived server-side from
// the locked tables — the URL carries picks only, never prices:
// a tampered price is ignored, an unknown form is dropped, and
// a form with no online purchase is shown with its honest next
// step instead of a buy button.
//
// What this page does NOT do: it never charges, never creates a
// case, never reads a sign-in state from the static site (a
// different origin cannot see the portal session). The client
// signs in HERE (or follows /login?returnTo=... back here), and
// the BuyForm below POSTs to /api/fee-calculator-purchase with
// the session Bearer token. The case + invoices land in the
// caller's own account through the shared intake-order code path.
//
// Brand: the professional the client is buying from (provider
// slug, founder default) — company_name from their profile,
// fallback "Your practice". Never a hard-coded brand.
// This page is transactional, not content — it is NOT in the
// sitemap / PUBLIC_PAGE_META.
import { createClient } from "@supabase/supabase-js";
import {
  buyItemPrepPriceDollars,
  encodeBuyItem,
  isBuyableServiceItem,
  parseBuyItem,
  unbuyableNoteForForm,
  FEE_CALCULATOR_GOAL_FOR_FORM,
  type BuyItem,
  type BuyItemKind,
} from "@/lib/feeCalculatorPurchase";
import { isUnpricedForm } from "@/lib/quotedForms";
import {
  determineIntake,
  type PaymentPlanType,
  type SpeedId,
} from "@/lib/intakeCalculator";
import { FOUNDER_SLUG } from "@/lib/founder";
import { appPath } from "@/lib/apiPath";
import BuyForm from "./BuyForm";

export const runtime = "nodejs";

export const metadata = {
  title: "Buy your service — Immigration with NIPTEI",
  description:
    "Buy the service you picked on the Fee Calculator. Sign in and your case and invoices are added to your account, then pay securely with Stripe.",
};

const OFFICE_PHONE = "(772) 971-6129";
const PORTAL_ORIGIN = appPath("/");

function getServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

function asString(v: string | string[] | undefined): string {
  return typeof v === "string" ? v.trim() : "";
}

function isSpeed(v: string): v is SpeedId {
  return v === "standard" || v === "rush" || v === "express";
}

function isPlan(v: string): v is PaymentPlanType {
  // Pay in Full or Pay in 3 only (founder, Dec 4, 2026 ~4:55 AM).
  // Monthly is NOT offered — a monthly value is never accepted.
  return v === "full_upfront" || v === "installments_3";
}

export interface BuyPageItem {
  key: string;
  kind: BuyItemKind;
  form: string | null;
  tier: string | null;
  title: string;
  prepPriceDollars: number | null;
  buyable: boolean;
  /** A quoted item whose form the real quote-request flow accepts
   *  (I-526E / I-526 / I-829 / I-693 / I-907) — the buy page shows
   *  the email quote form for it. Any other quoted item gets the
   *  text-or-call note instead, never a broken quote form. */
  quotable: boolean;
  note: string | null;
  govFees: { label: string; amountCents: number | null; locked: boolean; note?: string }[];
  companionForm: string | null;
}

function itemTitle(item: BuyItem): string {
  if (item.kind === "bundle") return `Family Adjustment Bundle — ${item.tier ?? ""}`;
  if (item.kind === "diy") {
    return item.form === "BUNDLE"
      ? "DIY Bundle — all 6 Adjustment forms"
      : `DIY — ${item.form ?? ""}`;
  }
  if (item.kind === "review") {
    return item.form === "BUNDLE"
      ? "Review Bundle — all 6 Adjustment forms"
      : `Review — ${item.form ?? ""}`;
  }
  if (item.kind === "rfe") return "RFE response";
  if (item.kind === "human-review") return "Review + Human Review";
  if (item.kind === "quoted") return `${item.form ?? "Form"} — quoted individually`;
  return item.form ? `${item.form} — ${item.tier ?? ""}` : "Service";
}

function itemNote(item: BuyItem): string | null {
  if (item.kind === "diy" || item.kind === "review" || item.kind === "human-review") {
    return "Paid from your case page after your case is created — it is not part of this checkout. DIY ($25) unlocks the form's checklists; Review ($99) and Review + Human Review ($199) are the pre-mailing checks.";
  }
  if (item.kind === "rfe") {
    return "An RFE response is priced after your preparer reads the notice — text or call the office and we will price it for you.";
  }
  if (item.kind === "quoted") {
    // Quotable forms get the email quote form on the buy page (the
    // note sits above it). Any other quoted form — reachable only
    // through a hand-built link, since the cart only carries
    // I-526E as quoted — gets the text-or-call step, never a
    // quote form that the route would refuse.
    if (item.form && isUnpricedForm(item.form)) {
      return "This form is quoted individually — no price has been invented. Ask for a pricing quote below and your professional will reply by email with the price.";
    }
    return "This form is quoted individually — text or call the office at (772) 971-6129 and your preparer will price it for you.";
  }
  if ((item.kind === "form" || item.kind === "bundle") && item.form) {
    // Every form without an online purchase gets a real next step
    // — the bundle note for I-130 / I-485 / I-864, the I-730 note,
    // and the generic guided-intake step for the rest (I-129,
    // I-140, I-360, I-821D and the other priced forms with no
    // single-form intake goal). Never a blank note.
    return unbuyableNoteForForm(item.form);
  }
  return null;
}

export default async function BuyPage({
  searchParams,
}: {
  searchParams: { [key: string]: string | string[] | undefined };
}) {
  const rawItems = searchParams.item;
  const rawList = Array.isArray(rawItems) ? rawItems : rawItems ? [rawItems] : [];
  const parsed: BuyItem[] = [];
  let dropped = 0;
  for (const raw of rawList) {
    const item = parseBuyItem(raw);
    if (item) parsed.push(item);
    else dropped += 1;
  }

  const initialSpeed: "" | SpeedId = isSpeed(asString(searchParams.speed))
    ? (asString(searchParams.speed) as SpeedId)
    : "";
  // The cart's plan values are "full" / "pay3" — map them to the
  // locked plan ids; anything else (including a stale "monthly"
  // value — Monthly is not offered, founder Dec 4, 2026 ~4:55 AM)
  // stays unchosen.
  const planRaw = asString(searchParams.plan);
  let initialPlan: "" | PaymentPlanType = "";
  if (planRaw === "full_upfront" || planRaw === "full") initialPlan = "full_upfront";
  else if (planRaw === "installments_3" || planRaw === "pay3") initialPlan = "installments_3";

  const providerSlug = asString(searchParams.provider) || FOUNDER_SLUG;

  // Provider brand from the profile — never hard-coded.
  let brand = "Your practice";
  let providerFound = true;
  const service = getServiceClient();
  if (service) {
    const { data, error } = await service
      .from("professional_profiles")
      .select("company_name, slug, role, is_published")
      .eq("slug", providerSlug)
      .maybeSingle();
    const row = data as unknown as { company_name: string | null } | null;
    if (error || !row) {
      providerFound = false;
    } else if (row.company_name && row.company_name.trim()) {
      brand = row.company_name.trim();
    }
  }

  const items: BuyPageItem[] = parsed.map((item, i) => {
    const buyable = isBuyableServiceItem(item);
    const govFees: BuyPageItem["govFees"] = [];
    let companionForm: string | null = null;
    if (buyable && item.form) {
      const mapping = FEE_CALCULATOR_GOAL_FOR_FORM[item.form];
      companionForm = mapping.companionForm ?? null;
      // Government fees shown for paper filing — online filing
      // fees can differ. Only locked lines carry an amount; the
      // rest are shown as to be confirmed, never totalled.
      try {
        const det = determineIntake(
          mapping.goal,
          mapping.goal === "family" ? "inside_us" : null,
          "paper"
        );
        for (const line of det.govFees) {
          govFees.push({
            label: line.label,
            amountCents: line.locked ? line.amountCents : null,
            locked: line.locked,
            note: line.note,
          });
        }
      } catch {
        // Determination failure here never blocks the page — the
        // API route re-validates the whole order before charging.
      }
    }
    return {
      key: `${encodeBuyItem(item)}#${i}`,
      kind: item.kind,
      form: item.form,
      tier: item.tier,
      title: itemTitle(item),
      prepPriceDollars: buyItemPrepPriceDollars(item),
      buyable,
      quotable: item.kind === "quoted" && !!item.form && isUnpricedForm(item.form),
      note: buyable ? null : itemNote(item),
      govFees,
      companionForm,
    };
  });

  if (!providerFound) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-8">
        <h1 className="text-2xl font-bold text-slate-900">That professional link is not valid</h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-700">
          No professional profile matches that link, so nothing was bought and nothing was charged.
          You can still buy from the founder instead, or pick a form again on the Fee Calculator.
        </p>
        <p className="mt-4">
          <a className="font-semibold text-blue-700 underline" href={appPath("/buy")}>
            Buy from the founder
          </a>
          {" · "}
          <a className="font-semibold text-blue-700 underline" href={PORTAL_ORIGIN}>
            Back to the portal
          </a>
        </p>
      </main>
    );
  }

  if (items.length === 0) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-8">
        <h1 className="text-2xl font-bold text-slate-900">No service was selected</h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-700">
          Pick a form and a tier on the Fee Calculator first, then tap “Buy this service” — or add a
          form or the bundle to your cart and check out from there.
          {dropped > 0
            ? ` ${dropped} item${dropped > 1 ? "s" : ""} in the link could not be read, so ${dropped > 1 ? "they were" : "it was"} dropped.`
            : ""}
          Nothing was bought and nothing was charged.
        </p>
        <p className="mt-4">
          <a
            className="font-semibold text-blue-700 underline"
            href="https://immigration.niptei.com/#feecalc"
          >
            Open the Fee Calculator
          </a>
          {" · "}
          <a className="font-semibold text-blue-700 underline" href={PORTAL_ORIGIN}>
            Back to the portal
          </a>
        </p>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-2xl px-4 py-8">
      <h1 className="text-2xl font-bold text-slate-900">Buy your service</h1>
      <p className="mt-1 text-sm text-slate-600">
        You are buying from <strong>{brand}</strong>. Your case and invoices will be added to your
        account, then you pay securely with Stripe. We are not attorneys and do not give legal
        advice. No approval is guaranteed. We are not affiliated with USCIS.
      </p>
      {dropped > 0 && (
        <p className="mt-3 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {dropped} item{dropped > 1 ? "s" : ""} in the link could not be read, so{" "}
          {dropped > 1 ? "they were" : "it was"} dropped. The services below are the ones we could
          read.
        </p>
      )}
      <BuyForm
        items={items}
        brand={brand}
        providerSlug={providerSlug}
        initialSpeed={initialSpeed}
        initialPlan={initialPlan}
        officePhone={OFFICE_PHONE}
      />
    </main>
  );
}
