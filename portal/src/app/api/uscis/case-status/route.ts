import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { resolveDiyCaller } from "@/lib/diy";
import { myCasesScope } from "@/lib/caseReadiness";
import { maskReceiptNumber, validateReceiptNumber } from "@/lib/caseTracking";
import {
  UscisApiError,
  extractUscisGovLinks,
  getCaseStatus,
  getUscisConfig,
  sanitizeUscisText,
  uscisEnvLabel,
} from "@/lib/uscis";

export const dynamic = "force-dynamic";
export const revalidate = 0;

// GET /api/uscis/case-status — USCIS Case Status API (Sandbox), Dec 3, 2026.
// Plan: portal/docs/uscis-live-status-plan-2026-12-03.md (§5 step 2).
//
// The FIRST live USCIS call in the portal. The professional (or the
// client, for their own case) asks for a receipt on a case they
// participate in; the route checks the USCIS SANDBOX and returns the
// public status — labelled source "uscis_sandbox", mock: true, ALWAYS.
// Sandbox data is mock data. It is NEVER presented as a live USCIS
// lookup. Production keys do NOT exist; the label flips only when
// USCIS_ENV is "production" with production credentials.
//
// SECURITY (same class as the Dec 3 BYO-messaging flaw — fixed here
// from day one, never repeated):
//   * Bearer-verified caller (resolveDiyCaller). No token → 401.
//   * CONSENT (DHS Terms of Use III.D.3.a.i): the receipt is checked
//     ONLY for a case the caller participates in — the client, the
//     assigned provider, or an admin/founder (myCasesScope). A receipt
//     for a case the caller cannot see returns the same "Case not
//     found" as a missing case — never a leak that the receipt exists.
//   * The secret never leaves the server: lib/uscis.ts runs
//     server-side only (back-end mediator — USCIS prohibits requests
//     from any client application).
//   * Receipt numbers are masked in every response and error
//     (prefix + last 4 only). The full receipt travels only in the
//     HTTPS request path to USCIS.
//   * Missing USCIS env vars → honest 501, never a fake status.
//   * API errors pass through with the API's error.message verbatim
//     (USCIS requires error.message to be displayed) — same status.
//
// Query: ?receipt=IOE…&caseId=<uuid>. Both required.
function serviceClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function GET(req: Request) {
  const caller = await resolveDiyCaller(req);
  if (!caller.ok) {
    return NextResponse.json(
      { ok: false, error: caller.error },
      { status: caller.status }
    );
  }
  const url = new URL(req.url);
  const receipt = (url.searchParams.get("receipt") ?? "").trim();
  const caseId = (url.searchParams.get("caseId") ?? "").trim();
  if (!receipt) {
    return NextResponse.json(
      { ok: false, error: "receipt is required — the 13-character number from the USCIS receipt notice." },
      { status: 400 }
    );
  }
  if (!caseId) {
    return NextResponse.json(
      { ok: false, error: "caseId is required — the check runs only for a case you participate in." },
      { status: 400 }
    );
  }
  const validation = validateReceiptNumber(receipt);
  if (!validation.valid || !validation.normalized) {
    return NextResponse.json(
      {
        ok: false,
        error:
          `Invalid receipt number (${validation.masked}): ` +
          (validation.errors.join(" ") ||
            "Use the 13-character receipt from the USCIS receipt notice (IOE, EAC, WAC, LIN, SRC, NBC or MSC + 10 digits)."),
      },
      { status: 400 }
    );
  }
  const normalized = validation.normalized;
  const masked = maskReceiptNumber(normalized);

  const admin = serviceClient();
  if (!admin) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "Case records are not connected yet (Supabase is not configured), so the case cannot be verified. Nothing was checked.",
      },
      { status: 501 }
    );
  }
  // Role for the participation decision (myCasesScope semantics).
  const { data: accountRow } = await admin
    .from("accounts")
    .select("role")
    .eq("id", caller.accountId)
    .maybeSingle();
  const role = ((accountRow as { role?: string } | null)?.role ?? "client") as string;
  const scope = myCasesScope(role);

  // Load the case — the check is allowed only for a participant.
  const { data: caseRow, error: caseError } = await admin
    .from("cases")
    .select("id, client_id, assigned_provider_id")
    .eq("id", caseId)
    .maybeSingle();
  if (caseError || !caseRow) {
    return NextResponse.json(
      { ok: false, error: "Case not found." },
      { status: 404 }
    );
  }
  const row = caseRow as {
    id: string;
    client_id: string;
    assigned_provider_id: string | null;
  };
  const isClient = row.client_id === caller.accountId;
  const isAssigned =
    row.assigned_provider_id !== null &&
    row.assigned_provider_id === caller.accountId;
  const allowed =
    scope.kind === "admin" ||
    (scope.kind === "client" && isClient) ||
    (scope.kind === "provider" && isAssigned);
  if (!allowed) {
    return NextResponse.json(
      { ok: false, error: "Case not found." },
      { status: 404 }
    );
  }

  const configResult = getUscisConfig();
  if (!configResult.ok) {
    return NextResponse.json(
      { ok: false, error: configResult.error },
      { status: 501 }
    );
  }
  const env = uscisEnvLabel();
  const source = env === "production" ? "uscis_production" : "uscis_sandbox";
  const mock = env !== "production";

  try {
    const status = await getCaseStatus(normalized);
    // SANITISED Dec 3, 2026 (case-status SAVE fix): the Sandbox
    // API's description contains a real HTML anchor (the
    // address-change link). Raw API text is never returned to the
    // UI or stored: tags are stripped (anchors become
    // "label (URL)"), and the USCIS-owned links are returned
    // separately so the panel can render them as real anchors.
    const rawDescEn = status.currentStatusDescEn;
    const rawDescEs = status.currentStatusDescEs;
    return NextResponse.json({
      ok: true,
      source,
      mock,
      receiptMasked: masked,
      formType: status.formType,
      submittedDate: status.submittedDate,
      modifiedDate: status.modifiedDate,
      currentStatusTextEn: sanitizeUscisText(status.currentStatusTextEn),
      currentStatusDescEn: sanitizeUscisText(rawDescEn),
      currentStatusTextEs: sanitizeUscisText(status.currentStatusTextEs),
      currentStatusDescEs: sanitizeUscisText(rawDescEs),
      links: [
        ...extractUscisGovLinks(rawDescEn),
        ...extractUscisGovLinks(rawDescEs),
      ].filter(
        (l, i, arr) => arr.findIndex((x) => x.url === l.url) === i
      ),
      history: status.history,
      message: status.message,
      explanation: status.explanation,
      checkedAt: new Date().toISOString(),
    });
  } catch (err) {
    if (err instanceof UscisApiError) {
      // The API's error.message goes to the UI verbatim (USCIS demo
      // requirement) — same status the API returned.
      return NextResponse.json(
        {
          ok: false,
          source,
          mock,
          receiptMasked: masked,
          error: err.message,
          code: err.code,
        },
        { status: err.status }
      );
    }
    return NextResponse.json(
      {
        ok: false,
        source,
        mock,
        receiptMasked: masked,
        error: err instanceof Error ? err.message : "USCIS check failed.",
      },
      { status: 502 }
    );
  }
}
