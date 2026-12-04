// Save a Form & Bundle selection to a case (Dec 3, 2026 —
// professional dashboards).
//
// POST /api/cases/[id]/bundle-selection — { mode, bundleId?,
// formCodes, tier }. The caller picks one of their cases (or one
// assigned to them), chooses one of the 16 bundles or individual
// single forms, and the selection is saved to the case:
// cases.forms = the ordered form codes, and
// cases.pathfinder_route.bundleSelection = { mode, bundleId, tier,
// selectedAt, selectedBy } (merged into the existing route object —
// nothing else in it is touched).
//
// Validation is server-side (src/lib/bundleSelector.ts): the bundle
// must exist, every code must belong to it (or to the locked
// single-form catalogue), required bundle forms must be present,
// G-28 / G-1450 / G-1650 / I-942 in the request are rejected. G-28
// is added by the server only when the VERIFIED caller role is
// attorney or nonprofit. No payment is taken here — payment happens
// through the existing invoice + Stripe checkout flow; the response
// carries the locked price summary so the page can show it.
//
// Auth: Bearer FIRST (resolveDiyCaller). No token → 401; no account
// → 403. A missing case and a non-participant get the same 404.
// A case that is already filed (or past filing) cannot have its
// forms changed — 400. Rate limit: 20/minute per account.
import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { resolveDiyCaller } from "@/lib/diy";
import { myCasesScope } from "@/lib/caseReadiness";
import { canManageCaseForms } from "@/lib/caseAuth";
import {
  validateSelection,
  priceSummaryForSelection,
  editionAlertsForForms,
  type SelectorTier,
} from "@/lib/bundleSelector";
import {
  checkRateLimit,
  BUNDLE_SELECTION_LIMIT,
  rateLimitKey,
  rateLimitResponse,
} from "@/lib/rateLimit";

function serviceClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** Case statuses where the ordered forms are frozen — the packet is
 *  already with USCIS or decided. (case_status enum, migration
 *  0001.) */
const FROZEN_STATUSES = new Set([
  "filed",
  "uscis_pending",
  "rfe",
  "interview",
  "approved",
  "denied",
  "closed",
]);

function str(v: unknown): string {
  return typeof v === "string" ? v : "";
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: caseId } = await params;
  const caller = await resolveDiyCaller(req);
  if (!caller.ok) {
    return NextResponse.json(
      { error: caller.error },
      { status: caller.status }
    );
  }
  const limited = checkRateLimit(
    rateLimitKey("bundle-selection", req, caller.accountId),
    BUNDLE_SELECTION_LIMIT.limit,
    BUNDLE_SELECTION_LIMIT.windowMs
  );
  if (!limited.allowed) {
    return rateLimitResponse(
      limited.retryAfterSeconds,
      "bundle selections"
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const admin = serviceClient();
  if (!admin) {
    return NextResponse.json(
      {
        error:
          "Bundle selection is not configured — SUPABASE_SERVICE_ROLE_KEY is not set, so the case cannot be verified. Nothing was saved.",
      },
      { status: 501 }
    );
  }
  const { data: caseRow, error: caseError } = await admin
    .from("cases")
    .select("id, client_id, assigned_provider_id, status, pathfinder_route")
    .eq("id", caseId)
    .maybeSingle();
  if (caseError || !caseRow) {
    return NextResponse.json({ error: "Case not found." }, { status: 404 });
  }
  const status = str((caseRow as { status: unknown }).status);
  if (FROZEN_STATUSES.has(status)) {
    return NextResponse.json(
      {
        error:
          "This case is already filed (or past filing), so its ordered forms cannot be changed. Ask your provider about filing a new form instead.",
      },
      { status: 400 }
    );
  }
  const { data: accountRow } = await admin
    .from("accounts")
    .select("role")
    .eq("id", caller.accountId)
    .maybeSingle();
  const role = str((accountRow as { role?: unknown } | null)?.role);
  const scope = myCasesScope(role);
  const isCaseClient =
    str((caseRow as { client_id: unknown }).client_id) === caller.accountId;
  const isAssignedProvider =
    str((caseRow as { assigned_provider_id: unknown }).assigned_provider_id) ===
    caller.accountId;
  let isAssignedStudent = false;
  if (role === "law_student") {
    const { data: assignRow } = await admin
      .from("case_student_assignments")
      .select("id")
      .eq("case_id", caseId)
      .eq("student_id", caller.accountId)
      .maybeSingle();
    isAssignedStudent = Boolean(assignRow);
  }
  if (
    !canManageCaseForms(scope, isCaseClient, isAssignedProvider, isAssignedStudent)
  ) {
    return NextResponse.json({ error: "Case not found." }, { status: 404 });
  }

  const validated = validateSelection({
    mode: body.mode,
    bundleId: body.bundleId,
    formCodes: body.formCodes,
    tier: body.tier,
    callerRole: role,
  });
  if (!validated.ok) {
    return NextResponse.json({ error: validated.error }, { status: 400 });
  }
  const tier = body.tier as SelectorTier;
  const mode = body.mode as "bundle" | "single";
  const bundleId =
    typeof body.bundleId === "string" ? body.bundleId : undefined;

  const existingRoute = (caseRow as { pathfinder_route: unknown })
    .pathfinder_route;
  const mergedRoute =
    existingRoute && typeof existingRoute === "object" && !Array.isArray(existingRoute)
      ? { ...(existingRoute as Record<string, unknown>) }
      : {};
  mergedRoute.bundleSelection = {
    mode,
    bundleId: bundleId ?? null,
    tier,
    selectedAt: new Date().toISOString(),
    selectedBy: caller.accountId,
  };

  const { data: updated, error: updateError } = await admin
    .from("cases")
    .update({
      forms: validated.formCodes,
      pathfinder_route: mergedRoute,
    })
    .eq("id", caseId)
    .select("id, forms, status")
    .maybeSingle();
  if (updateError || !updated) {
    return NextResponse.json(
      { error: "The selection could not be saved. Nothing was changed." },
      { status: 500 }
    );
  }
  const summary = priceSummaryForSelection({
    mode,
    bundleId,
    formCodes: validated.formCodes,
    tier,
  });
  return NextResponse.json({
    ok: true,
    caseId,
    forms: validated.formCodes,
    mode,
    bundleId: bundleId ?? null,
    tier,
    priceSummary: summary,
    editionAlerts: editionAlertsForForms(validated.formCodes),
    paymentNote:
      "No payment was taken. Your preparer sends the payment link (Pay in Full, Pay in 3, Monthly 6, or Monthly 12) — USCIS government fees are paid separately via Form G-1450 (card) or Form G-1650 (ACH).",
  });
}
