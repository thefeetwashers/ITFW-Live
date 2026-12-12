// POST /api/unsubscribe — record an email opt-out (Dec 12, 2026).
//
// The write behind the public, no-login /unsubscribe page. A
// person who got a nurture/update email opens the page, confirms
// their address, and presses one button; this route records the
// opt-out in public.email_opt_outs (migration 0063) through the
// service-role client — the table has RLS enabled with no
// policies, so this route is the only door, exactly as the
// migration states.
//
// HONEST STATES, never a fake success:
//   * recorded          → 200, the opt-out row now exists.
//   * already_recorded  → 200, the address was already on the list
//                         (one row per address, ever — no twins).
//   * storage_unavailable → 503 when the table cannot be written —
//                         including migration 0063 not having run
//                         yet. NOTHING was recorded; the page says
//                         so and gives the phone/email route.
//   * not configured    → 501 when Supabase env vars are missing.
//   * invalid email     → 400. Rate limited like every public
//                         intake route (10/minute per IP).
//
// The address is stored normalized (trimmed, lowercased) and is
// never returned in the response or written to the audit log —
// the audit row carries the opt-out row id and the source only.
import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  createSupabaseOptOutStore,
  isOptOutSource,
  normalizeEmail,
  type OptOutSource,
} from "@/lib/emailOptOut";
import { safeDbError } from "@/lib/apiErrors";
import {
  checkRateLimit,
  PUBLIC_INTAKE_LIMIT,
  rateLimitKey,
  rateLimitResponse,
} from "@/lib/rateLimit";
import { writeAuditLog } from "@/lib/auditLog";

export const runtime = "nodejs";

// Same service-client pattern as /api/owner-panels: env vars
// unset → null, and the route fails closed instead of writing.
function serviceClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export async function POST(req: Request) {
  const limited = checkRateLimit(
    rateLimitKey("unsubscribe", req),
    PUBLIC_INTAKE_LIMIT.limit,
    PUBLIC_INTAKE_LIMIT.windowMs,
  );
  if (!limited.allowed) {
    return rateLimitResponse(limited.retryAfterSeconds, "unsubscribe requests");
  }

  const admin = serviceClient();
  if (!admin) {
    return NextResponse.json(
      {
        ok: false,
        status: "not_configured",
        error:
          "Unsubscribe is not configured on the server yet, so nothing was recorded. Please call (772) 971-6129 or email nipteiapp@gmail.com and we will take you off the list by hand.",
      },
      { status: 501 },
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { ok: false, status: "invalid", error: "That request could not be read." },
      { status: 400 },
    );
  }
  const fields = (body ?? {}) as { email?: unknown; source?: unknown };
  const email = normalizeEmail(fields.email);
  if (email === null) {
    return NextResponse.json(
      {
        ok: false,
        status: "invalid_email",
        error: "That email address does not look complete. Nothing was recorded.",
      },
      { status: 400 },
    );
  }
  const source: OptOutSource = isOptOutSource(fields.source)
    ? fields.source
    : "unsubscribe_page";

  const store = createSupabaseOptOutStore(admin);
  const result = await store.record(email, source);
  if (result.status === "storage_unavailable") {
    return NextResponse.json(
      {
        ok: false,
        status: "storage_unavailable",
        error: safeDbError(
          "We could not record your unsubscribe just now, and nothing was saved.",
          "Migration 0063 (email_opt_outs) may not have run yet. Please call (772) 971-6129 or email nipteiapp@gmail.com and we will take you off the list by hand.",
        ),
      },
      { status: 503 },
    );
  }

  // Audit: row id + source only — the address itself never enters
  // the log (writeAuditLog also scrubs PII-shaped keys).
  await writeAuditLog(admin, {
    action: "email_opt_out_recorded",
    entityType: "email_opt_out",
    entityId: result.id,
    detail: { source, alreadyRecorded: result.status === "already_recorded" },
  });

  return NextResponse.json({ ok: true, status: result.status });
}
