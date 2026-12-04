// GET /api/filing-companion?caseId=<id> — the Online Filing
// Companion payload for one case (Dec 4, 2026).
//
// A READ-ONLY walkthrough, not a filing integration. The response
// carries the prepared case — the forms on the case, the client's
// own intake answers (sensitive keys filtered, identifier-like
// values masked), the vault documents on file, the locked fee line
// per form, the filing method per form from the locked facts — and
// the step-by-step walkthrough built from them
// (src/lib/filingCompanion.ts). Nothing here files anything with
// USCIS, nothing here asks for, stores, or transmits a myUSCIS
// password or any USCIS account credential, and nothing here calls
// any USCIS host. The client files in their own myUSCIS account,
// themselves, in their own browser — or on paper to a lockbox.
//
// Auth: Bearer <redacted> (resolveDiyCaller). No token → 401; no account
// → 403. A missing case and a non-participant get the same 404
// ("Case not found") — never a leak that the case exists. Who may
// see it: admin/founder (every case), the case's own client, or the
// case's assigned provider. A family helper is NOT allowed (the
// companion shows the client's own prepared answers); a law student
// is not the assigned professional — their supervisor sees it.
// Helpers and strangers get 404, exactly like a missing case.
//
// Responses:
//   200 { ok, case, viewerRole, bundle, vaultDocuments, forms, skipped }
//   400 no ?caseId=
//   401 not signed in / token invalid
//   403 no Immigration account, or unknown role
//   404 case not found / not a participant
//   501 Supabase not configured — fail closed
//
// No DOB / A-Number / SSN / passport number is read, logged, or
// returned anywhere in this route. Questionnaire answers pass
// through displayAnswerFor() (lib/filingCompanion.ts), which drops
// forbidden keys and masks identifier-like values and dates of
// birth. Only file names and review statuses are returned for vault
// documents — never a storage path or signed URL.
import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { resolveDiyCaller } from "@/lib/diy";
import {
  myCasesScope,
  CASE_STATUS_LABELS,
} from "@/lib/caseReadiness";
import {
  buildCompanionFormPlan,
  bundleInfoForId,
  companionAnswersForForm,
  coverLetterAvailableForForm,
  canViewFilingCompanionForCase,
  filingMethodForForm,
  isAttorneyOnlyCompanionCode,
  isSkippedCompanionCode,
  isFrozenCaseStatus,
  FILING_COMPANION_ALREADY_FILED,
  type CompanionAnswerRow,
  type CompanionFormPlan,
  type CompanionVaultDocument,
} from "@/lib/filingCompanion";
import { coverLetterLockboxNote } from "@/lib/coverLetters";

export const runtime = "nodejs";

type Row = Record<string, unknown>;
const asRows = (data: unknown): Row[] =>
  Array.isArray(data) ? (data as Row[]) : [];
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const strArr = (v: unknown): string[] =>
  Array.isArray(v) ? v.map(String).filter(Boolean) : [];

function serviceClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const caseId = (url.searchParams.get("caseId") ?? "").trim();
  if (!caseId) {
    return NextResponse.json(
      { ok: false, error: "No case was given — open the companion from a case in your dashboard." },
      { status: 400 }
    );
  }
  const caller = await resolveDiyCaller(req);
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
        error:
          "The companion is not configured — Supabase is not set, so your case cannot be read. Nothing is shown.",
      },
      { status: 501 }
    );
  }
  const { data: caseRow, error: caseError } = await admin
    .from("cases")
    .select(
      "id, client_id, assigned_provider_id, status, forms, case_for, help_needed, service_option, pathfinder_route, created_at"
    )
    .eq("id", caseId)
    .maybeSingle();
  if (caseError || !caseRow) {
    return NextResponse.json(
      { ok: false, error: "Case not found." },
      { status: 404 }
    );
  }
  const { data: accountRow } = await admin
    .from("accounts")
    .select("role")
    .eq("id", caller.accountId)
    .maybeSingle();
  const role = str((accountRow as Row | null)?.role);
  const scope = myCasesScope(role);
  if (scope.kind === "denied") {
    return NextResponse.json({ ok: false, error: scope.reason }, { status: 403 });
  }
  const isCaseClient =
    str((caseRow as Row).client_id) === caller.accountId;
  const isAssignedProvider =
    str((caseRow as Row).assigned_provider_id) === caller.accountId;
  if (!canViewFilingCompanionForCase(scope, isCaseClient, isAssignedProvider)) {
    return NextResponse.json(
      { ok: false, error: "Case not found." },
      { status: 404 }
    );
  }

  // Forms on the case: cases.forms first, the latest service
  // order's ordered_forms as the fallback (the same order
  // /api/generate-packet uses). An empty list is an honest empty
  // companion, never invented forms.
  const caseForms = strArr((caseRow as Row).forms);
  let formCodes = caseForms;
  if (formCodes.length === 0) {
    const { data: orderRows } = await admin
      .from("service_orders")
      .select("ordered_forms")
      .eq("case_id", caseId)
      .order("created_at", { ascending: false })
      .limit(1);
    const orderRow = asRows(orderRows)[0];
    formCodes = strArr(orderRow?.ordered_forms);
  }

  // Prepared answers (questionnaire_responses, migration 0005) —
  // filtered + masked in the lib, never raw. Documents on the case
  // (file name + review status only — never a storage path).
  const [{ data: answerData }, { data: docData }] = await Promise.all([
    admin
      .from("questionnaire_responses")
      .select("question_key, form_code, field_name, mapped_english_value")
      .eq("case_id", caseId),
    admin
      .from("documents")
      .select("id, file_name, vault_category, review_status, retake_note, uploaded_at")
      .eq("case_id", caseId)
      .order("uploaded_at", { ascending: true }),
  ]);
  const answerRows = asRows(answerData).map((r) => ({
    question_key: r.question_key,
    form_code: r.form_code,
    field_name: r.field_name,
    mapped_english_value: r.mapped_english_value,
  })) as CompanionAnswerRow[];
  const vaultDocuments: CompanionVaultDocument[] = asRows(docData).map((r) => ({
    id: str(r.id),
    fileName: str(r.file_name),
    vaultCategory: str(r.vault_category),
    reviewStatus: str(r.review_status),
    retakeNote:
      typeof r.retake_note === "string" ? (r.retake_note as string) : null,
    uploadedAt: str(r.uploaded_at) || null,
  }));

  // The case's bundle (if one was selected) — its proof-to-gather
  // line and full document list, from the locked cheatsheet.
  const pathfinder = (caseRow as Row).pathfinder_route as Row | null;
  const bundleSelection = (pathfinder?.bundleSelection ?? null) as Row | null;
  const bundleId = str(bundleSelection?.bundleId);
  const bundle = bundleId ? bundleInfoForId(bundleId) : null;

  const lockboxNote = coverLetterLockboxNote(formCodes, null);
  const status = str((caseRow as Row).status);
  const forms: CompanionFormPlan[] = [];
  const skipped: { code: string; reason: string }[] = [];
  for (const code of formCodes) {
    const skipReason = isSkippedCompanionCode(code);
    if (skipReason) {
      skipped.push({ code, reason: skipReason });
      continue;
    }
    forms.push(
      buildCompanionFormPlan({
        code,
        answers: companionAnswersForForm(answerRows, code),
        vaultDocuments,
        lockboxNote,
      })
    );
  }

  return NextResponse.json({
    ok: true,
    viewerRole: role,
    case: {
      id: caseId,
      status,
      statusLabel: CASE_STATUS_LABELS[status] ?? status,
      caseFor: str((caseRow as Row).case_for),
      helpNeeded: str((caseRow as Row).help_needed),
      serviceOption: str((caseRow as Row).service_option),
      createdAt: str((caseRow as Row).created_at),
      alreadyFiled: isFrozenCaseStatus(status),
      alreadyFiledNote: isFrozenCaseStatus(status)
        ? FILING_COMPANION_ALREADY_FILED
        : null,
    },
    bundle,
    vaultDocuments,
    forms,
    skipped,
    // Filing methods, for the page header — derived from the locked
    // facts, never a guess. A form with no verified method is
    // "unverified" and its walkthrough says so.
    filingMethods: Object.fromEntries(
      formCodes.map((code) => [code, filingMethodForForm(code)])
    ),
    attorneyOnly: formCodes.filter(isAttorneyOnlyCompanionCode),
    coverLetters: Object.fromEntries(
      formCodes.map((code) => [code, coverLetterAvailableForForm(code)])
    ),
  });
}
