// GET /api/professional/trial-status — trial state for the signed-in
// professional's dashboard banner (src/components/TrialBanner.tsx).
//
// Bearer <Supabase access token> — the caller is identified by their
// token (resolveDiyCaller), never by an account id in the request.
// Reads the caller's accounts row, their latest subscriptions rows
// (migration 0037) and their profile subscription_status, and
// retrieves the live Stripe subscription server-side for the card
// last-4 + next charge amount/date (best effort — nulls when Stripe
// is unreachable or the card is not on file). NO card data is stored
// in Supabase and no card data is logged; the last-4 is returned to
// the owner only, for display in their own banner.
//
// Response (all fields always present, nulls where unknown):
//   { ok, role, founderExempt, subscriptionStatus, listingTier,
//     trialUsed, trialEndsAt, daysRemaining, cardLast4,
//     nextChargeAmountCents, nextChargeAt }
// subscriptionStatus is the latest subscription row's status
// ('trialing' | 'active' | 'past_due' | 'canceled' | 'none').
// listingTier is 'full' while active/trialing, 'free' otherwise
// (migration 0059's view computes the same value for the public
// directory). trialUsed is true when ANY prior subscription row
// used a trial price key, any status — one trial per professional
// account, ever. Clients/teachers/admins get subscriptionStatus
// 'none' and the banner renders nothing for them.
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { resolveDiyCaller } from "@/lib/diy";
import { getStripe } from "@/lib/stripeClient";
import { isFounderExempt } from "@/lib/founderExemption";
import {
  isTrialPriceKey,
  listingTierForStatus,
  trialDaysRemaining,
} from "@/lib/trial";

export const runtime = "nodejs";

function notConfigured() {
  return NextResponse.json(
    {
      error:
        "Trial status is not connected yet — Supabase is not configured, so your trial state cannot be read. Nothing was changed.",
    },
    { status: 501 }
  );
}

interface SubscriptionRow {
  stripe_subscription_id: string | null;
  status: string | null;
  price_key: string | null;
  current_period_end: string | null;
  paid_at: string | null;
}

export async function GET(req: Request) {
  const caller = await resolveDiyCaller(req);
  if (!caller.ok) {
    return NextResponse.json({ error: caller.error }, { status: caller.status });
  }
  const accountId = caller.accountId;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return notConfigured();
  const admin = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: accountRow } = await admin
    .from("accounts")
    .select("id, email, role, is_verified")
    .eq("id", accountId)
    .maybeSingle();
  const account = (accountRow ?? {}) as {
    role?: string | null;
    is_verified?: boolean | null;
  };
  const role = typeof account.role === "string" ? account.role : null;

  // The founder is exempt — never trialed, never downgraded. The
  // banner renders nothing for her; the flag lets it return early
  // without guessing from the subscription rows.
  if (isFounderExempt(accountId, caller.email)) {
    return NextResponse.json({
      ok: true,
      role,
      accountId,
      email: caller.email,
      founderExempt: true,
      subscriptionStatus: "active",
      listingTier: "full",
      trialUsed: false,
      trialEndsAt: null,
      daysRemaining: null,
      cardLast4: null,
      nextChargeAmountCents: null,
      nextChargeAt: null,
    });
  }

  const { data: subRows } = await admin
    .from("subscriptions")
    .select("stripe_subscription_id, status, price_key, current_period_end, paid_at")
    .eq("account_id", accountId)
    .order("paid_at", { ascending: false });
  const rows = ((subRows ?? []) as SubscriptionRow[]).filter(
    (r) => typeof r.status === "string"
  );
  const trialUsed = rows.some(
    (r) => typeof r.price_key === "string" && isTrialPriceKey(r.price_key)
  );
  const trialingRow = rows.find((r) => r.status === "trialing") ?? null;
  const latestRow = rows[0] ?? null;

  // Profile subscription status: professional_profiles for
  // preparer/attorney/nonprofit, student_profiles for law students.
  // Employers have no profile row — the subscriptions row is their
  // only source of truth.
  let profileStatus: string | null = null;
  let isPublished = false;
  const { data: profRow } = await admin
    .from("professional_profiles")
    .select("subscription_status, is_published")
    .eq("account_id", accountId)
    .maybeSingle();
  const prof = (profRow ?? {}) as {
    subscription_status?: unknown;
    is_published?: unknown;
  };
  if (typeof prof.subscription_status === "string") {
    profileStatus = prof.subscription_status;
    isPublished = prof.is_published === true;
  } else if (role === "law_student") {
    const { data: stuRow } = await admin
      .from("student_profiles")
      .select("subscription_status")
      .eq("account_id", accountId)
      .maybeSingle();
    const stu = (stuRow ?? {}) as { subscription_status?: unknown };
    if (typeof stu.subscription_status === "string") {
      profileStatus = stu.subscription_status;
    }
  }

  const subscriptionStatus =
    trialingRow?.status ?? latestRow?.status ?? profileStatus ?? "none";
  const listingTier = listingTierForStatus({
    isPublished,
    subscriptionStatus: profileStatus ?? latestRow?.status ?? "none",
    isVerifiedOrPreparer:
      role === "preparer" || account.is_verified === true,
  });

  const trialEndsAt = trialingRow?.current_period_end ?? null;
  const daysRemaining =
    trialEndsAt !== null
      ? trialDaysRemaining(new Date(trialEndsAt))
      : null;

  // Card last-4 + next charge, live from Stripe, best effort.
  // Never stored, never logged.
  let cardLast4: string | null = null;
  let nextChargeAmountCents: number | null = null;
  if (trialingRow?.stripe_subscription_id) {
    try {
      const stripe = getStripe();
      if (stripe) {
        const sub = await stripe.subscriptions.retrieve(
          trialingRow.stripe_subscription_id,
          {
            expand: [
              "default_payment_method",
              "latest_invoice.payment_intent.payment_method",
            ],
          }
        );
        const pm = sub.default_payment_method;
        if (pm && typeof pm === "object" && "card" in pm) {
          const card = (pm as { card?: { last4?: string | null } }).card;
          if (typeof card?.last4 === "string") cardLast4 = card.last4;
        }
        const firstItem = sub.items?.data?.[0];
        if (typeof firstItem?.price?.unit_amount === "number") {
          nextChargeAmountCents = firstItem.price.unit_amount;
        }
      }
    } catch {
      // Stripe unreachable or the subscription is gone — the banner
      // shows the trial dates from the database and no card line.
    }
  }

  return NextResponse.json({
    ok: true,
    role,
    accountId,
    email: caller.email,
    founderExempt: false,
    subscriptionStatus,
    listingTier,
    trialUsed,
    trialEndsAt,
    daysRemaining,
    cardLast4,
    nextChargeAmountCents,
    nextChargeAt: trialEndsAt,
  });
}
