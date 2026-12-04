// POST /api/professional/cancel-trial — cancel the signed-in
// professional's active trial.
//
// Bearer <Supabase access token> — the caller is identified by their
// token (resolveDiyCaller), never by an account id in the request.
// Cancels the latest 'trialing' subscriptions row (migration 0037)
// in Stripe IMMEDIATELY (not at period end — a cancelled trial
// charges nothing), then updates the database rows best-effort and
// emails the cancellation confirmation (SES, trialEmails.ts).
//
// Result: the account drops to the FREE LISTING — name, role,
// languages and service area stay visible in the directory (+
/// verified badge if verified), nothing else — until they subscribe
// again. Nothing is deleted: the account, profile and storefront
// stay. is_published is NEVER flipped false here (that is what
// keeps the free listing visible). The founder is refused (400) —
// she is exempt and never trialed.
//
// Errors: 401/403 (caller), 400 (no active trial to cancel /
// founder), 501 (Supabase or Stripe not configured). The Stripe
// cancel is the source of truth; a database update that fails
// afterwards is reported in the response (dbUpdated: false) and the
// webhook's customer.subscription.deleted handler corrects the
// rows when Stripe delivers it.
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { resolveDiyCaller } from "@/lib/diy";
import { getStripe } from "@/lib/stripeClient";
import { isFounderExempt } from "@/lib/founderExemption";
import { getLockedPriceByKey } from "@/lib/stripePrices";
import { sendTrialCancelledEmail } from "@/lib/trialEmails";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const caller = await resolveDiyCaller(req);
  if (!caller.ok) {
    return NextResponse.json({ error: caller.error }, { status: caller.status });
  }
  const accountId = caller.accountId;

  if (isFounderExempt(accountId, caller.email)) {
    return NextResponse.json(
      { error: "The founder account has no trial to cancel. Nothing was changed." },
      { status: 400 }
    );
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    return NextResponse.json(
      {
        error:
          "Trial cancellation is not connected yet — Supabase is not configured. Nothing was changed.",
      },
      { status: 501 }
    );
  }
  const stripe = getStripe();
  if (!stripe) {
    return NextResponse.json(
      {
        error:
          "Trial cancellation is not connected yet — Stripe is not configured. Nothing was changed.",
      },
      { status: 501 }
    );
  }
  const admin = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: subRows } = await admin
    .from("subscriptions")
    .select("id, stripe_subscription_id, status, price_key, current_period_end")
    .eq("account_id", accountId)
    .eq("status", "trialing")
    .order("paid_at", { ascending: false })
    .limit(1);
  const row = ((subRows ?? []) as {
    id: string;
    stripe_subscription_id: string | null;
    status: string | null;
    price_key: string | null;
    current_period_end: string | null;
  }[])[0];
  if (!row || !row.stripe_subscription_id) {
    return NextResponse.json(
      { error: "No active trial to cancel on this account. Nothing was changed." },
      { status: 400 }
    );
  }

  // Stripe cancel first — immediate, no charge. If Stripe fails,
  // nothing in the database is touched.
  let cardLast4: string | null = null;
  try {
    const cancelled = await stripe.subscriptions.cancel(
      row.stripe_subscription_id,
      { expand: ["default_payment_method"] }
    );
    const pm = (cancelled as unknown as { default_payment_method?: unknown })
      .default_payment_method;
    if (pm && typeof pm === "object" && "card" in pm) {
      const card = (pm as { card?: { last4?: string | null } }).card;
      if (typeof card?.last4 === "string") cardLast4 = card.last4;
    }
  } catch (err) {
    return NextResponse.json(
      {
        error: `The trial could not be cancelled in Stripe: ${err instanceof Error ? err.message : "unknown error"}. Nothing was changed — try again, or email nipteiapp@gmail.com.`,
      },
      { status: 500 }
    );
  }

  // Database updates, best effort — the webhook's
  // customer.subscription.deleted handler corrects any row this
  // misses. is_published is NEVER touched: the free listing stays
  // visible.
  let dbUpdated = true;
  const { error: subError } = await admin
    .from("subscriptions")
    .update({ status: "canceled" })
    .eq("id", row.id);
  if (subError) dbUpdated = false;
  const { error: profError } = await admin
    .from("professional_profiles")
    .update({ subscription_status: "canceled" })
    .eq("account_id", accountId);
  if (profError) dbUpdated = false;
  const { error: stuError } = await admin
    .from("student_profiles")
    .update({ subscription_status: "canceled" })
    .eq("account_id", accountId);
  if (stuError) dbUpdated = false;

  // Confirmation email, best effort — never blocks the cancel.
  let emailSent = false;
  const { data: accountRow } = await admin
    .from("accounts")
    .select("id, email, full_name, preferred_language, role")
    .eq("id", accountId)
    .maybeSingle();
  const account = (accountRow ?? {}) as {
    email?: string | null;
    full_name?: string | null;
    preferred_language?: string | null;
    role?: string | null;
  };
  const priceKey = typeof row.price_key === "string" ? row.price_key : "";
  const locked = getLockedPriceByKey(priceKey);
  if (typeof account.email === "string" && account.email) {
    const sent = await sendTrialCancelledEmail({
      account: {
        id: accountId,
        email: account.email,
        full_name: account.full_name ?? null,
        preferred_language: account.preferred_language ?? null,
      },
      role: typeof account.role === "string" ? account.role : "preparer",
      planLabel: locked?.label ?? priceKey,
      amountCents: locked?.amountCents ?? 0,
      trialEndsAt: row.current_period_end ?? new Date().toISOString(),
      cardLast4,
    });
    emailSent = sent.sent;
  }

  return NextResponse.json({
    ok: true,
    canceled: true,
    dbUpdated,
    emailSent,
    note: dbUpdated
      ? "Trial cancelled — you will not be charged. Your free listing stays visible (name, role, languages, service area) until you subscribe again."
      : "Trial cancelled in Stripe — you will not be charged. The database rows will be corrected when Stripe delivers the cancellation; your free listing stays visible until you subscribe again.",
  });
}
