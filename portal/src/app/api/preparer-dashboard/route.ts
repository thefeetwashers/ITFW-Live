// GET /api/preparer-dashboard — real Command Center data for a signed-in
// professional (Dec 3, 2026 dashboard honesty fixes; audit blocker B6).
// Replaces the demo mounts in PreparerDashboard.tsx (example-case-1,
// hardcoded-empty sections, empty Google accountId).
//
// What it returns (all from the live Supabase "Immigration" project):
//   - renewals:       RenewalInput[] from case_renewals for the caller's
//                     scoped cases (same shape as GET /api/renewals).
//   - vaultDocuments: VaultDocumentInput[] from documents for those
//                     cases (same shape as GET /api/vault-expiry).
//   - referralLeads:  ReferralLeadRow[] from preparer_leads where the
//                     caller is the referrer (by account id or code).
//   - referralCode / storefrontSlug: the caller's own referral code and
//                     public storefront slug (professional_profiles).
// Per-section read failures are reported honestly (renewalsError /
// vaultError / referralsError) instead of silently returning empty data
// — an empty array means "nothing on file", an error string means
// "could not be read".
//
// Auth: Bearer token required; role gate is server-side — only
// preparer / attorney / nonprofit (DOJ) / law_student may call this.
// Admin and founder get 403 here (they have /admin pages); clients
// get 403 (their cases are in the Client Portal). The PreparerDashboard
// component renders a professional-only state when this route 403s.
//
// NOTE (Dec 3, 2026): /api/vault-expiry and /api/renewals GET are
// unauthenticated / unscoped today (flagged to the security build);
// this route is the authenticated replacement for the dashboard and
// scopes every read through myCasesScope — except law_student,
// whose scope is their case_student_assignments rows (Dec 12,
// 2026). Do not call the old unauthenticated routes from this
// dashboard.
//
// FIX (Dec 3, 2026, same day): the first version of this file imported
// @/lib/supabaseServer and @/lib/diyAuth and @/lib/vault — none of
// which exist — and used a nonexistent isReferralLeadRow. Corrected
// to the real helpers: resolveDiyCaller from @/lib/diy (the
// /api/my-cases pattern), a local serviceClient() (same file), and
// VaultDocumentInput from @/lib/vaultExpiry. Verified with
// npx tsc --noEmit after the fix.
import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { resolveDiyCaller } from "@/lib/diy";
import { myCasesScope } from "@/lib/caseReadiness";
import type { RenewalInput, RenewalType } from "@/lib/renewals";
import type { VaultDocumentInput, VaultDocumentKind } from "@/lib/vaultExpiry";
import type { ReferralLeadRow } from "@/lib/referrals";
import { approvalDateFromShipments } from "@/lib/clientMilestones";
import { buildOfficeMilestoneBrief } from "@/lib/dailyHome";
import type { ClientMilestone } from "@/lib/clientMilestones";

export const runtime = "nodejs";

const PROFESSIONAL_ROLES = ["preparer", "attorney", "nonprofit", "law_student"];

// Same service-client pattern as /api/my-cases: env vars unset →
// null, and the route fails closed with 501 instead of reading.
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
          "Supabase is not configured, so your Command Center cannot be read. Nothing is shown.",
      },
      { status: 501 },
    );
  }

  // Role read + gate, server-side (same pattern as /api/me).
  const { data: account, error: accountError } = await service
    .from("accounts")
    .select("id, role")
    .eq("id", accountId)
    .maybeSingle();
  if (accountError || !account) {
    return NextResponse.json(
      { ok: false, error: "No Immigration account exists for this login." },
      { status: 403 },
    );
  }
  const role = typeof account.role === "string" ? account.role : "";
  if (!PROFESSIONAL_ROLES.includes(role)) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "This Command Center is for document preparers, attorneys, DOJ-accredited nonprofits and supervised law students. Your cases are in the Client Portal.",
      },
      { status: 403 },
    );
  }

  // Scoped case ids (provider scope: assigned_provider_id = me).
  // LAW STUDENT scope (Dec 12, 2026, portal elevation Phase 2):
  // a student's renewals / vault scope is the cases ASSIGNED to
  // them in case_student_assignments (migration 0004) — NOT the
  // myCasesScope client-scope set (client_id = me), which would
  // scope the radar to cases the student happens to own as a
  // client and miss the supervised work entirely. The student
  // dashboard's own rule is the same: assigned cases only.
  let caseRows: Array<{ id: string; client_id: string; forms: unknown }> | null =
    null;
  let caseError: { message: string } | null = null;
  if (role === "law_student") {
    const { data: assignments, error: assignmentsError } = await service
      .from("case_student_assignments")
      .select("case_id")
      .eq("student_id", accountId);
    if (assignmentsError) {
      caseError = assignmentsError;
    } else {
      const assignedCaseIds = Array.from(
        new Set((assignments ?? []).map((a) => a.case_id as string)),
      );
      if (assignedCaseIds.length === 0) {
        caseRows = [];
      } else {
        const res = await service
          .from("cases")
          .select("id, client_id, forms, status, case_for, help_needed, service_option")
          .in("id", assignedCaseIds)
          .order("created_at", { ascending: false });
        caseRows = res.data as typeof caseRows;
        caseError = res.error;
      }
    }
  } else {
    const scope = myCasesScope(role);
    if (scope.kind === "admin" || scope.kind === "denied" || !scope.column) {
      return NextResponse.json(
        { ok: false, error: "Your role has no case scope." },
        { status: 403 },
      );
    }
    const res = await service
      .from("cases")
      .select("id, client_id, forms, status, case_for, help_needed, service_option")
      .eq(scope.column, accountId)
      .order("created_at", { ascending: false });
    caseRows = res.data as typeof caseRows;
    caseError = res.error;
  }
  if (caseError) {
    return NextResponse.json(
      { ok: false, error: "Could not read your cases." },
      { status: 500 },
    );
  }
  const caseIds = Array.from(new Set((caseRows ?? []).map((c) => c.id as string)));
  const clientIds = Array.from(new Set((caseRows ?? []).map((c) => c.client_id as string)));

  // Client names for the vault section (case_id -> client label).
  const clientNameById: Record<string, string> = {};
  if (clientIds.length > 0) {
    const { data: clientRows } = await service
      .from("accounts")
      .select("id, full_name")
      .in("id", clientIds);
    for (const row of clientRows ?? []) {
      clientNameById[row.id as string] =
        typeof row.full_name === "string" && row.full_name.trim()
          ? row.full_name
          : "Client";
    }
  }
  const caseById = new Map(
    (caseRows ?? []).map((c) => [c.id as string, c as { client_id: string; forms: unknown }]),
  );

  // Renewals (defensive: report the failure, do not invent data).
  // Column names + mapping match GET /api/renewals exactly
  // (renewal_type / nudge_language, not type / language).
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

  // Vault documents (defensive, same shape as GET /api/vault-expiry).
  // VaultDocumentInput fields are kind / label / expiresOn — the
  // mapping below copies /api/vault-expiry exactly, plus the client
  // label the professional view shows.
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
        const c = caseById.get(row.case_id as string);
        const kind = (row as { expiry_kind?: string | null }).expiry_kind;
        return {
          id: row.id as string,
          caseId: row.case_id as string,
          clientLabel: c ? clientNameById[c.client_id] ?? "Client" : "Client",
          kind: (kind && KINDS.includes(kind as VaultDocumentKind)
            ? kind
            : "other") as VaultDocumentKind,
          label: (row as { file_name: string }).file_name,
          expiresOn: (row as { expires_on?: string | null }).expires_on ?? null,
        };
      });
    }
  }

  // Referral code + storefront slug, then leads I referred.
  // ReferralLeadRow is the minimal shape from /api/referrals
  // (referral_source / referrer_account_id / referral_code /
  // pipeline_stage) — the counts are computed from it by
  // referralCounts in the ReferralCard.
  let referralCode: string | null = null;
  let storefrontSlug: string | null = null;
  let referralLeads: ReferralLeadRow[] = [];
  let referralsError: string | null = null;
  const { data: profile } = await service
    .from("professional_profiles")
    .select("slug, referral_code")
    .eq("account_id", accountId)
    .maybeSingle();
  referralCode =
    typeof profile?.referral_code === "string" && profile.referral_code
      ? profile.referral_code
      : null;
  storefrontSlug =
    typeof profile?.slug === "string" && profile.slug ? profile.slug : null;

  const { data: leadRows, error: leadError } = await service
    .from("preparer_leads")
    .select("referral_source, referrer_account_id, referral_code, pipeline_stage")
    .eq("referral_source", "Referral")
    .or(
      `referrer_account_id.eq.${accountId}${
        referralCode ? `,referral_code.eq.${referralCode}` : ""
      }`,
    )
    .order("created_at", { ascending: false });
  if (leadError) {
    referralsError = "Referral leads could not be read. Try again in a moment.";
  } else {
    referralLeads = (leadRows ?? []).map((r) => ({
      referral_source: (r as { referral_source: string | null }).referral_source,
      referrer_account_id: (r as { referrer_account_id: string | null }).referrer_account_id,
      referral_code: (r as { referral_code: string | null }).referral_code,
      pipeline_stage: (r as { pipeline_stage: string }).pipeline_stage,
    }));
  }

  // Office brief milestones (Dec 12, 2026): next-90-days list from
  // approval notice records on the caller's scoped cases only.
  let milestonesNext90: ClientMilestone[] = [];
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
      const s = (v: unknown) => (typeof v === "string" ? v : "");
      milestonesNext90 = buildOfficeMilestoneBrief(
        (caseRows ?? []).map((c) => {
          const row = c as unknown as Record<string, unknown>;
          return {
            caseId: s(row.id), clientId: s(row.client_id), status: s(row.status),
            forms: Array.isArray(row.forms) ? (row.forms as unknown[]).map(String) : [],
            caseFor: s(row.case_for) || null, helpNeeded: s(row.help_needed) || null,
            serviceOption: s(row.service_option) || null,
            approvalDate: approvalDateFromShipments(byCase.get(s(row.id)) ?? []),
            approvalBasis: "approval_shipment" as const,
          };
        }),
        new Date().toISOString().slice(0, 10),
        90,
      );
    }
  }

  return NextResponse.json({
    ok: true,
    role,
    accountId,
    caseIds,
    milestonesNext90,
    milestonesError,
    renewals,
    renewalsError,
    vaultDocuments,
    vaultError,
    referralLeads,
    referralsError,
    referralCode,
    storefrontSlug,
  });
}
