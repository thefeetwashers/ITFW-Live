// GET /api/admin/shops — the Owner view's shop-frame list
// (frame data from lib/adminVerifications.listShopFrames).
//
// This route file was missing from the tree: the lib function
// and the Owner view's fetch both existed, but nothing served
// the path, so the frames could never load. Created during
// back-office #13 (Dec 12, 2026) while wiring the real
// complaint flags into the frames. Owner gate (requireOwner via
// listShopFrames): the founder's preparer login OR the admin
// spare key. Frame data only — existence, public page,
// verification, rent, case counts, complaint counts. Case
// contents are never selected (Two-House Law).
import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  listShopFrames,
  resolveAdminCaller,
  type AdminClient,
} from "@/lib/adminVerifications";

export const runtime = "nodejs";

function serviceClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export async function GET(req: Request) {
  const caller = await resolveAdminCaller(req);
  if (!caller.ok) {
    return NextResponse.json(
      { ok: false, error: caller.error },
      { status: caller.status }
    );
  }
  const admin = serviceClient();
  if (!admin) {
    return NextResponse.json(
      {
        ok: false,
        error: "Supabase is not connected, so the shop frames cannot be read. Nothing is shown.",
      },
      { status: 501 }
    );
  }
  const result = await listShopFrames(admin as unknown as AdminClient, {
    accountId: caller.accountId,
    role: caller.role,
  });
  return NextResponse.json(result.body, { status: result.status });
}
