// GET /api/stripe/connect/status — live Stripe Connect status for
// the signed-in professional.
//
// The caller is identified by their Supabase Auth access token
// (Authorization: Bearer <token>). The status is checked LIVE
// against Stripe on every call — no webhook events are added for
// Connect, and the stored status is only a cache of the last live
// check. The stored status is refreshed (best effort) from the live
// result; a failed refresh never hides the live result.
//
// Responses:
//   200 { ok, status, stripeAccountIdMasked, chargesEnabled,
//         payoutsEnabled, detailsSubmitted, onboardedAt }
//       status is one of: not_connected | onboarding_incomplete |
//       connected. "connected" means Stripe reports charges_enabled
//       AND payouts_enabled — payouts are never claimed live until
//       Stripe says so.
//   401 no / invalid token — sign in first
//   403 not a professional role, or no professional profile exists
//   501 Stripe or Supabase not configured — fail closed
//   502 Stripe could not be reached, or the stored account could
//       not be found live — the stored status is returned alongside
//       the error, never presented as live.
import { NextResponse } from "next/server";
import {
  CONNECT_ALLOWED_ROLES,
  deriveConnectStatus,
  getConnectProfile,
  getConnectServiceSupabase,
  maskStripeAccountId,
  retrieveConnectAccount,
  verifyConnectCaller,
} from "@/lib/stripeConnect";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const caller = await verifyConnectCaller(req);
  if (!caller.ok) {
    return NextResponse.json({ ok: false, error: caller.error, code: caller.code }, { status: caller.status });
  }
  if (!(CONNECT_ALLOWED_ROLES as readonly string[]).includes(caller.role)) {
    return NextResponse.json(
      {
        ok: false,
        error: "Only document preparers, attorneys and DOJ-accredited nonprofits connect a Stripe account. Clients, students and admins do not.",
        code: "role_not_allowed",
      },
      { status: 403 }
    );
  }
  const admin = getConnectServiceSupabase();
  if (!admin) {
    return NextResponse.json(
      { ok: false, error: "Supabase is not connected, so the connection status cannot be read. Nothing is claimed.", code: "supabase_not_configured" },
      { status: 501 }
    );
  }
  const { row: profile, error: profileError } = await getConnectProfile(admin, caller.accountId);
  if (profileError || !profile) {
    return NextResponse.json(
      {
        ok: false,
        error: "No professional profile exists for this account yet, so there is no Stripe connection to check. Finish registration first.",
        code: "no_professional_profile",
      },
      { status: 403 }
    );
  }
  if (!profile.stripe_connect_account_id) {
    return NextResponse.json({
      ok: true,
      status: "not_connected",
      stripeAccountIdMasked: null,
      chargesEnabled: false,
      payoutsEnabled: false,
      detailsSubmitted: false,
      onboardedAt: null,
      note: "Not connected — your clients cannot pay you through Stripe yet. Connect your own Stripe account to receive payments directly.",
    });
  }
  const live = await retrieveConnectAccount(profile.stripe_connect_account_id);
  if (!live.ok) {
    return NextResponse.json(
      {
        ok: false,
        error: live.error,
        code: live.code,
        storedStatus: profile.stripe_connect_status ?? "not_connected",
        stripeAccountIdMasked: maskStripeAccountId(profile.stripe_connect_account_id),
      },
      { status: live.status }
    );
  }
  const status = deriveConnectStatus(live.account);
  const now = new Date().toISOString();
  // Refresh the cached status (best effort — a failed write never
  // hides the live result we just read).
  await admin
    .from("professional_profiles")
    .update({
      stripe_connect_status: status,
      stripe_connect_onboarded_at:
        status === "connected" ? (profile.stripe_connect_onboarded_at ?? now) : null,
      updated_at: now,
    })
    .eq("account_id", caller.accountId);
  return NextResponse.json({
    ok: true,
    status,
    stripeAccountIdMasked: maskStripeAccountId(profile.stripe_connect_account_id),
    chargesEnabled: live.account.chargesEnabled,
    payoutsEnabled: live.account.payoutsEnabled,
    detailsSubmitted: live.account.detailsSubmitted,
    onboardedAt: status === "connected" ? (profile.stripe_connect_onboarded_at ?? now) : null,
    note:
      status === "connected"
        ? "Connected — your clients pay you directly through your own Stripe account, and payouts are enabled. NIPTEI never holds your money and takes no cut of your fees."
        : "Onboarding is not finished yet — Stripe still needs more from you. Open the onboarding link again to continue; payouts are not live until Stripe reports payouts enabled.",
  });
}
