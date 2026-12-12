// GET /api/client-home — real Client Portal home data for a
// signed-in CLIENT (Dec 12, 2026, portal elevation Phase 2).
//
// The client home's Renewal & Expiry Radar used to be mounted with
// renewals={[]} and no vault section at all — the sections printed
// "nothing on file" even when the client's own cases carried real
// renewal dates and expiring documents. This route is the
// client-side counterpart of GET /api/preparer-dashboard: same
// column mappings (case_renewals + documents/expires_on), scoped
// to the caller's OWN cases only (cases.client_id = caller).
//
// Auth: Bearer token required (resolveDiyCaller, the
// /api/my-cases pattern); the role must be "client" — every other
// role gets 403 (professionals have /api/preparer-dashboard).
//
// NOTE: the client portal must NOT be wired to /api/vault-expiry
// or /api/renewals — those GETs are unauthenticated service-role
// reads (flagged in the Dec 12, 2026 audit). This route is the
// authenticated, scoped replacement for the client home.
//
// Per-section read failures are reported honestly (renewalsError /
// vaultError) instead of silently returning empty data — an empty
// array means "nothing on file", an error string means "could not
// be read".
import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { resolveDiyCaller } from "@/lib/diy";
import type { RenewalInput, RenewalType } from "@/lib/renewals";
import type { VaultDocumentInput, VaultDocumentKind } from "@/lib/vaultExpiry";
import { approvalDateFromShipments, buildMilestonesForCase, nearestFutureMilestone, type ClientMilestone } from "@/lib/clientMilestones";

export const runtime = "nodejs";

// Same service-client pattern as /api/preparer-dashboard: env vars
// unset → null, and the route fails closed with 501.
function serviceClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export async function GET(request: Request) {
  const caller = await resolveDiyCaller(request);
  if (!caller.ok) {
    return NextResponse.json(
      { ok: false, error: caller.error },
      { status: caller.status },
    );
  }
  const accountId = caller.accountId;
  const service = serviceClient();
  if (!service) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "Supabase is not configured, so your portal home cannot be read. Nothing is shown.",
      },
      { status: 501 },
    );
  }

  // Role read + gate, server-side (same pattern as /api/me).
  const { data: account, error: accountError } = await service
    .from("accounts")
    .select("id, role, full_name")
    .eq("id", accountId)
    .maybeSingle();
  if (accountError || !account) {
    return NextResponse.json(
      { ok: false, error: "No Immigration account exists for this login." },
      { status: 403 },
    );
  }
  const role = typeof account.role === "string" ? account.role : "";
  if (role !== "client") {
    return NextResponse.json(
      {
        ok: false,
        error:
          "This home data is for clients. Professionals read theirs from the Command Center.",
      },
      { status: 403 },
    );
  }
  const ownLabel =
    typeof account.full_name === "string" && account.full_name.trim()
      ? account.full_name
      : "Client";

  // The client's OWN cases only — client_id = caller, never a
  // provider scope, never another client's rows.
  const { data: caseRows, error: caseError } = await service
    .from("cases")
    .select("id, client_id, forms, status, case_for, help_needed, service_option")
    .eq("client_id", accountId)
    .order("created_at", { ascending: false });
  if (caseError) {
    return NextResponse.json(
      { ok: false, error: "Could not read your cases." },
      { status: 500 },
    );
  }
  const caseIds = Array.from(new Set((caseRows ?? []).map((c) => c.id as string)));

  // Renewals — column names + mapping identical to
  // GET /api/preparer-dashboard (renewal_type / nudge_language).
  let renewals: RenewalInput[] = [];
  let renewalsError: string | null = null;
  if (caseIds.length > 0) {
    const { data, error } = await service
      .from("case_renewals")
      .select("id, case_id, renewal_type, eligibility_or_expiry_date, status, nudge_language, last_nudged_at")
      .in("case_id", caseIds)
      .order("eligibility_or_expiry_date", { ascending: true });
    if (error) {
      renewalsError = "Renewals could not be read. Try again in a moment.";
    } else {
      renewals = (data ?? []).map((row) => ({
        id: row.id as string,
        caseId: row.case_id as string,
        type: row.renewal_type as RenewalType,
        eligibilityOrExpiryDate: row.eligibility_or_expiry_date as string,
        status: row.status as RenewalInput["status"],
        language: (row.nudge_language as string | undefined) ?? "en",
        lastNudgedAt: (row.last_nudged_at as string | null) ?? null,
      }));
    }
  }

  // Vault documents — mapping identical to
  // GET /api/preparer-dashboard (kind / label / expiresOn from
  // documents.expiry_kind / file_name / expires_on).
  let vaultDocuments: VaultDocumentInput[] = [];
  let vaultError: string | null = null;
  if (caseIds.length > 0) {
    const { data, error } = await service
      .from("documents")
      .select("id, case_id, file_name, expires_on, expiry_kind")
      .in("case_id", caseIds)
      .order("expires_on", { ascending: true, nullsFirst: false });
    if (error) {
      vaultError = "Vault documents could not be read. Try again in a moment.";
    } else {
      const KINDS: VaultDocumentKind[] = [
        "passport",
        "medical_exam",
        "police_clearance",
        "birth_certificate_translation",
        "other",
      ];
      vaultDocuments = (data ?? []).map((row) => {
        const kind = (row as { expiry_kind?: string | null }).expiry_kind;
        return {
          id: row.id as string,
          caseId: row.case_id as string,
          clientLabel: ownLabel,
          kind: (kind && KINDS.includes(kind as VaultDocumentKind)
            ? kind
            : "other") as VaultDocumentKind,
          label: (row as { file_name: string }).file_name,
          expiresOn: (row as { expires_on?: string | null }).expires_on ?? null,
        };
      });
    }
  }

  // Client-for-Life milestones (Dec 12, 2026): computed ONLY from an
  // approval notice record (case_shipments_and_notices record_type
  // 'approval') on the client's OWN cases. No such record -> no
  // milestone (honest absence). Defensive: a failed read reports
  // milestonesError instead of failing the home.
  let milestones: ClientMilestone[] = [];
  let milestonesError: string | null = null;
  if (caseIds.length > 0) {
    const { data, error } = await service
      .from("case_shipments_and_notices")
      .select("case_id, record_type, created_at")
      .in("case_id", caseIds)
      .eq("record_type", "approval")
      .order("created_at", { ascending: true });
    if (error) {
      milestonesError = "Milestones could not be read. Try again in a moment.";
    } else {
      const byCase = new Map<string, { recordType: string; createdAt: string }[]>();
      for (const row of data ?? []) {
        const list = byCase.get(row.case_id as string) ?? [];
        list.push({ recordType: row.record_type as string, createdAt: row.created_at as string });
        byCase.set(row.case_id as string, list);
      }
      const str = (v: unknown) => (typeof v === "string" ? v : "");
      milestones = (caseRows ?? []).flatMap((c) => {
        const row = c as unknown as Record<string, unknown>;
        return buildMilestonesForCase({
          caseId: str(row.id), clientId: str(row.client_id),
          status: str(row.status),
          forms: Array.isArray(row.forms) ? (row.forms as unknown[]).map(String) : [],
          caseFor: str(row.case_for) || null, helpNeeded: str(row.help_needed) || null,
          serviceOption: str(row.service_option) || null,
          approvalDate: approvalDateFromShipments(byCase.get(str(row.id)) ?? []),
          approvalBasis: "approval_shipment",
        });
      }).sort((a, b) => a.date.localeCompare(b.date));
    }
  }

  return NextResponse.json({
    ok: true,
    role,
    renewals,
    renewalsError,
    vaultDocuments,
    vaultError,
    milestones,
    milestonesError,
    nextMilestone: nearestFutureMilestone(milestones, new Date().toISOString().slice(0, 10)),
  });
}
