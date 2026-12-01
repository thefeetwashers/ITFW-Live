// POST /api/stripe/connect/create — start BYO Stripe Connect
// onboarding for the signed-in professional.
//
// The caller is identified by their Supabase Auth access token
// (Authorization: Bearer <token>) — never by an account id in the
// request. Only preparer / attorney / nonprofit roles may connect.
// Creates a Stripe connected account via the Accounts v2 API (no
// OAuth client ID), stores the acct_ id on the caller's own professional_profiles
// row (migration 0039), and returns an onboarding Account Link URL
// that Stripe hosts. The portal never sees the professional's ID,
// bank details, or tax information.
//
// Responses:
//   200 { ok, onboardingUrl, status, stripeAccountIdMasked, note }
//   401 no / invalid token — sign in first
//   403 not a professional role, or no professional profile exists
//   501 Stripe or Supabase not configured — fail closed
//   502 Stripe refused (incl. stripe_permission: the portal's
//       restricted key lacks Connect write permission)
// Nothing is created and nothing is stored on any error.
import { NextResponse } from "next/server";
import {
  CONNECT_ALLOWED_ROLES,
  createConnectAccount,
  createOnboardingLink,
  getConnectProfile,
  getConnectServiceSupabase,
  maskStripeAccountId,
  retrieveConnectAccount,
  verifyConnectCaller,
} from "@/lib/stripeConnect";

export const runtime = "nodejs";

export async function POST(req: Request) {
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
      { ok: false, error: "Supabase is not connected, so the connection cannot be stored. Nothing was created.", code: "supabase_not_configured" },
      { status: 501 }
    );
  }
  const { row: profile, error: profileError } = await getConnectProfile(admin, caller.accountId);
  if (profileError || !profile) {
    return NextResponse.json(
      {
        ok: false,
        error: "No professional profile exists for this account yet, so there is nowhere to store a Stripe connection. Finish registration first.",
        code: "no_professional_profile",
      },
      { status: 403 }
    );
  }

  let stripeAccountId = profile.stripe_connect_account_id;
  let note = "";

  // Already linked? Reuse the account — never create a second one
  // for the same professional. If Stripe says the stored account
  // no longer exists, clear it and create a fresh one instead.
  if (stripeAccountId) {
    const live = await retrieveConnectAccount(stripeAccountId);
    if (!live.ok && live.code === "stripe_account_not_found") {
      await admin
        .from("professional_profiles")
        .update({
          stripe_connect_account_id: null,
          stripe_connect_status: "not_connected",
          stripe_connect_onboarded_at: null,
          updated_at: new Date().toISOString(),
        })
        .eq("account_id", caller.accountId);
      stripeAccountId = null;
      note = "The previously linked Stripe account no longer exists in Stripe, so a new one was created for you. ";
    } else if (!live.ok) {
      return NextResponse.json(
        { ok: false, error: live.error, code: live.code },
        { status: live.status }
      );
    }
  }

  if (!stripeAccountId) {
    const created = await createConnectAccount(caller.email, caller.accountId);
    if (!created.ok) {
      return NextResponse.json(
        { ok: false, error: created.error, code: created.code },
        { status: created.status }
      );
    }
    stripeAccountId = created.accountId;
    const { error: storeError } = await admin
      .from("professional_profiles")
      .update({
        stripe_connect_account_id: stripeAccountId,
        stripe_connect_status: "onboarding_incomplete",
        stripe_connect_onboarded_at: null,
        updated_at: new Date().toISOString(),
      })
      .eq("account_id", caller.accountId);
    if (storeError) {
      return NextResponse.json(
        {
          ok: false,
          error: `A Stripe account was created but the link to your profile could not be saved (${storeError.message}). Open the onboarding link below now and keep it — or contact nipteiapp@gmail.com before trying again, so you are not left with two accounts.`,
          code: "store_failed",
          onboardingUrl: undefined,
        },
        { status: 502 }
      );
    }
  }

  const link = await createOnboardingLink(stripeAccountId, caller.accountId);
  if (!link.ok) {
    return NextResponse.json(
      { ok: false, error: link.error, code: link.code },
      { status: link.status }
    );
  }
  return NextResponse.json({
    ok: true,
    onboardingUrl: link.url,
    status: "onboarding_incomplete",
    stripeAccountIdMasked: maskStripeAccountId(stripeAccountId),
    note: `${note}Open the onboarding link in a new tab — Stripe hosts the onboarding and will ask for your business details, ID and bank account. Your clients pay you directly through your own Stripe account. NIPTEI never holds your money and takes no cut of your fees.`,
  });
}
