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
//   200 { ok, accountId, role, verificationStatus, isFounder }
//   401 no / invalid token — sign in first
//   403 no Immigration account exists for this login
//   501 Supabase not configured — fail closed
//
// isFounder (Dec 12, 2026 — one login, two views): true only when
// the account row IS the founder's own account (isFounderAccountId,
// src/lib/founder.ts). Additive: older consumers ignore it. The
// view switch (components/owner/OwnerViewSwitch) shows itself when
// isFounder is true or role is "admin" — the decision is made here,
// server-side, never from a client-supplied id.
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { isFounderAccountId } from "@/lib/founder";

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
    .select("id, role, verification_status, preferred_language")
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
    preferred_language?: unknown;
  };
  // Additive, optional professional profile (Dec 3, 2026 —
  // professional dashboards): the integrations page shows the
  // viewing professional's own brand from their profile, fallback
  // "Your practice" — never a hard-coded brand. The profile is
  // edited by the owner on their public page /p/<slug> (Dec 4,
  // 2026, prof-missing-pieces build, part A) — this field is
  // absent for clients and for professionals with no profile row.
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
    isFounder: isFounderAccountId(row.id),
    verificationStatus: row.verification_status,
    preferredLanguage:
      typeof row.preferred_language === "string" ? row.preferred_language : "en",
    ...(profile ? { profile } : {}),
  });
}

// PATCH /api/me — the signed-in caller updates ONLY their own
// preferred_language (Dec 4, 2026, prof-missing-pieces build, part
// F). Exactly the 7 platform languages (EN/ES/HT/FR/PT/ZH/AR —
// accounts.preferred_language, migration 0001); anything else is a
// 400. The caller is identified by their own token — a caller can
// never change another account's language. The portal + the invoice
// / paid / booking emails follow this value.
export async function PATCH(req: Request) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !anonKey || !serviceKey) {
    return NextResponse.json(
      { ok: false, error: "Supabase is not connected. Nothing was changed." },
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
  const body = await req.json().catch(() => ({}));
  const preferredLanguage = String(body?.preferredLanguage ?? "").trim();
  const allowed = ["en", "es", "ht", "fr", "pt", "zh", "ar"];
  if (!allowed.includes(preferredLanguage)) {
    return NextResponse.json(
      { ok: false, error: "Choose one of the 7 languages: English, Español, Kreyòl Ayisyen, Français, Português, 中文, العربية." },
      { status: 400 }
    );
  }
  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: account, error: accountError } = await admin
    .from("accounts")
    .select("id")
    .eq("auth_user_id", userData.user.id)
    .maybeSingle();
  if (accountError || !account) {
    return NextResponse.json(
      { ok: false, error: "No Immigration account exists for this login." },
      { status: 403 }
    );
  }
  const { error: updateError } = await admin
    .from("accounts")
    .update({ preferred_language: preferredLanguage })
    .eq("id", (account as { id: string }).id);
  if (updateError) {
    return NextResponse.json(
      { ok: false, error: "Your language could not be saved. Nothing was changed." },
      { status: 500 }
    );
  }
  return NextResponse.json({ ok: true, preferredLanguage });
}
