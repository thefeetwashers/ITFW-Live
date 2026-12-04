// GET /api/me — who is signed in, and what role are they?
//
// Server-side role lookup for role-gated pages (the Legal Back
// Office gate, Nov 30, 2026 fix). The caller is identified by their
// Supabase Auth access token (Authorization: Bearer <token>) — never
// by an account id or a role in the request. The token is verified
// with the anon client, the account row (role + verification_status)
// is read with the service-role client. The role returned here is
// the ONLY role a page may trust: a client-side dropdown or a
// "Preview As Role" switcher is never a gate.
//
// Responses:
//   200 { ok, accountId, role, verificationStatus }
//   401 no / invalid token — sign in first
//   403 no Immigration account exists for this login
//   501 Supabase not configured — fail closed
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !anonKey || !serviceKey) {
    return NextResponse.json(
      { ok: false, error: "Supabase is not connected, so your role cannot be verified. Nothing is unlocked." },
      { status: 501 }
    );
  }
  const authHeader = req.headers.get("authorization") ?? "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
  if (!token) {
    return NextResponse.json(
      { ok: false, error: "Sign in first — no access token was sent." },
      { status: 401 }
    );
  }
  const anon = createClient(url, anonKey, { auth: { persistSession: false } });
  const { data: userData, error: userError } = await anon.auth.getUser(token);
  if (userError || !userData.user) {
    return NextResponse.json(
      { ok: false, error: "Your login could not be verified. Sign in again." },
      { status: 401 }
    );
  }
  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: account, error: accountError } = await admin
    .from("accounts")
    .select("id, role, verification_status")
    .eq("auth_user_id", userData.user.id)
    .maybeSingle();
  if (accountError || !account) {
    return NextResponse.json(
      { ok: false, error: "No Immigration account exists for this login." },
      { status: 403 }
    );
  }
  const row = account as {
    id: string;
    role: string;
    verification_status: string | null;
  };
  // Additive, optional professional profile (Dec 3, 2026 —
  // professional dashboards): the integrations page shows the
  // viewing professional's own brand from their profile, fallback
  // "Your practice" — never a hard-coded brand. Read-only here;
  // the profile is written at registration (register-role) — a
  // live profile EDITOR is still not built (PreparerProfileCard is
  // local-only example), so this field is absent for clients and
  // for professionals with no profile row yet.
  let profile: {
    companyName: string | null;
    slug: string | null;
    languages: string[];
  } | null = null;
  if (row.role === "preparer" || row.role === "attorney" || row.role === "nonprofit") {
    const { data: profRow } = await admin
      .from("professional_profiles")
      .select("company_name, slug, languages_spoken")
      .eq("account_id", row.id)
      .maybeSingle();
    if (profRow) {
      const p = profRow as {
        company_name?: unknown;
        slug?: unknown;
        languages_spoken?: unknown;
      };
      profile = {
        companyName:
          typeof p.company_name === "string" ? p.company_name : null,
        slug: typeof p.slug === "string" ? p.slug : null,
        languages: Array.isArray(p.languages_spoken)
          ? p.languages_spoken.filter(
              (l): l is string => typeof l === "string"
            )
          : [],
      };
    }
  }
  return NextResponse.json({
    ok: true,
    accountId: row.id,
    role: row.role,
    verificationStatus: row.verification_status,
    ...(profile ? { profile } : {}),
  });
}
