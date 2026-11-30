// POST /api/stripe/connect/disconnect — unlink a professional's
// Stripe Connect account from their portal profile.
//
// The caller is identified by their Supabase Auth access token
// (Authorization: Bearer <token>). This clears ONLY the stored link
// on the caller's own professional_profiles row — it NEVER deletes
// the Stripe account itself. The professional's Stripe account
// stays open in Stripe; they can reconnect it any time, or close
// it in the Stripe Dashboard. After disconnect, the professional's
// clients cannot pay them through Stripe until they connect again.
//
// Responses:
//   200 { ok, status: "not_connected" }
//   401 no / invalid token — sign in first
//   403 not a professional role, or no professional profile exists
//   501 Supabase not configured — fail closed
import { NextResponse } from "next/server";
import {
  CONNECT_ALLOWED_ROLES,
  getConnectProfile,
  getConnectServiceSupabase,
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
      { ok: false, error: "Supabase is not connected, so the connection cannot be removed. Nothing was changed.", code: "supabase_not_configured" },
      { status: 501 }
    );
  }
  const { row: profile, error: profileError } = await getConnectProfile(admin, caller.accountId);
  if (profileError || !profile) {
    return NextResponse.json(
      {
        ok: false,
        error: "No professional profile exists for this account yet, so there is no Stripe connection to remove.",
        code: "no_professional_profile",
      },
      { status: 403 }
    );
  }
  const { error: clearError } = await admin
    .from("professional_profiles")
    .update({
      stripe_connect_account_id: null,
      stripe_connect_status: "not_connected",
      stripe_connect_onboarded_at: null,
      updated_at: new Date().toISOString(),
    })
    .eq("account_id", caller.accountId);
  if (clearError) {
    return NextResponse.json(
      { ok: false, error: `The Stripe connection could not be removed: ${clearError.message}`, code: "disconnect_failed" },
      { status: 502 }
    );
  }
  return NextResponse.json({
    ok: true,
    status: "not_connected",
    note: "Disconnected from the portal. Your Stripe account itself was NOT deleted — it stays open in Stripe, and you can reconnect it any time. Your clients cannot pay you through Stripe until you connect again.",
  });
}
