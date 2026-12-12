// Shop Quality Scorecard — the enforcement companion to the shop
// frame view (Dec 12, 2026 — Expert Additions Round 2, item 4).
//
// listShopFrames (src/lib/adminVerifications.ts) shows that a shop
// EXISTS. This scorecard shows how a shop is DOING — but only with
// signals the data honestly supports today:
//
//   * verification state, rent standing, case count, paid-order
//     count — real rows, read live (professional_profiles,
//     accounts, cases, invoices).
//   * document retake rate — real where documents have actually
//     been reviewed (documents.review_status via the shop's cases):
//     retakes / (accepted + retakes). A shop with no reviewed
//     documents gets retakeRatePct: null and the page prints
//     "collecting — no reviewed documents yet". A rate is never
//     manufactured from an empty denominator.
//   * Filing Desk tallies — only when the Desk tables answer
//     (migration 0062). Until then the whole Desk block is
//     deskTable: "not_live" and no Desk number is shown for anyone.
//   * Supervisor sign-off tallies — only when the sign-off table
//     answers (migration 0053); same rule.
//   * Complaints — the platform has NO complaint record yet (the
//     complaint intake is back-office item #13, still to land), so
//     every row reports complaintCount: null with the collecting
//     note. A complaint count of 0 is NEVER printed: zero would
//     claim "nobody complained" when the truth is "there is
//     nowhere to complain yet".
//
// There is deliberately NO composite score. A single number would
// pretend a precision the underlying signals do not have; the
// founder reads the signals themselves.
//
// FRAME ONLY, like the frame view (Two-House Law, Dec 10, 2026):
// the reads below select tally columns only — cases.id +
// assigned_provider_id, invoices.case_id + status, documents
// .case_id + review_status, filing_desk_cases.attorney_id +
// status + fee_status, supervisor_signoffs.supervisor_account_id
// + status. No document name, no message, no invoice amount, no
// case content of any kind is read or returned.
//
// Gate: the owner gate (requireOwner) — role 'admin' OR the
// founder's own account id. Fails closed. SERVER-ONLY.
import { isMissingSchemaError } from "./apiErrors";
import { FOUNDER_ACCOUNT_ID } from "./founder";
import {
  requireOwner,
  type AdminCaller,
  type AdminClient,
} from "./adminVerifications";

type Row = Record<string, unknown>;

function asRows(data: unknown): Row[] {
  return Array.isArray(data) ? (data as Row[]) : [];
}
function str(value: unknown): string {
  return typeof value === "string" ? value : "";
}
function strOrNull(value: unknown): string | null {
  return typeof value === "string" && value ? value : null;
}

export type OptionalTableState = "live" | "not_live" | "unreadable";

export interface ShopScorecardRow {
  accountId: string;
  companyName: string | null;
  ownerName: string;
  slug: string;
  role: string;
  isFounder: boolean;
  verificationStatus: string;
  isVerified: boolean;
  rentPlan: string;
  rentStatus: string;
  rentPeriodEnd: string | null;
  caseCount: number;
  paidOrderCount: number;
  documents: {
    reviewed: number;
    retakes: number;
    /** null = no reviewed documents yet — "collecting", never 0%. */
    retakeRatePct: number | null;
  };
  /** null unless this shop is an attorney AND the Desk table is live. */
  desk: {
    cases: number;
    completed: number;
    feesPaid: number;
    feesUnpaid: number;
  } | null;
  /** null unless the sign-off table is live. */
  signoff: { submitted: number; approved: number; returned: number } | null;
  /** Always null today — no complaint record exists. Never a number. */
  complaintCount: null;
}

export interface ShopScorecard {
  shops: ShopScorecardRow[];
  deskTable: OptionalTableState;
  signoffTable: OptionalTableState;
  complaintsNote: string;
  collectingNote: string;
}

type OptionalRead =
  | { state: "live"; rows: Row[] }
  | { state: "not_live" | "unreadable"; rows: [] };

/** Read an optional (migration-gated) table: a missing-schema error
 *  means its migration has not run ("not_live"); any other failure
 *  is "unreadable" — the two are never blurred. */
async function readOptional(
  admin: AdminClient,
  table: string,
  columns: string
): Promise<OptionalRead> {
  try {
    const { data, error } = await admin.from(table).select(columns);
    if (!error) return { state: "live", rows: asRows(data) };
    return {
      state: isMissingSchemaError(error) ? "not_live" : "unreadable",
      rows: [],
    };
  } catch (error) {
    return {
      state: isMissingSchemaError(error) ? "not_live" : "unreadable",
      rows: [],
    };
  }
}

export async function getShopScorecard(
  admin: AdminClient,
  caller: AdminCaller | null
): Promise<{ status: number; body: Record<string, unknown> }> {
  const gateError = requireOwner(caller);
  if (gateError) {
    return {
      status: caller ? 403 : 401,
      body: { ok: false, error: gateError },
    };
  }

  const { data: profileData, error: profileError } = await admin
    .from("professional_profiles")
    .select(
      "account_id, company_name, slug, role, subscription_plan, subscription_status, current_period_end, created_at"
    )
    .order("created_at", { ascending: true });
  if (profileError) {
    return {
      status: 502,
      body: { ok: false, error: "The shop scorecard could not be read." },
    };
  }
  const profiles = asRows(profileData);
  const accountIds = Array.from(
    new Set(profiles.map((p) => str(p.account_id)).filter(Boolean))
  );
  const accountById = new Map<string, Row>();
  if (accountIds.length > 0) {
    const { data: accountData } = await admin
      .from("accounts")
      .select("id, full_name, verification_status, is_verified")
      .in("id", accountIds);
    for (const a of asRows(accountData)) accountById.set(str(a.id), a);
  }

  // Cases: id + assigned provider ONLY (frame tally columns).
  const { data: caseData, error: caseError } = await admin
    .from("cases")
    .select("id, assigned_provider_id");
  if (caseError) {
    return {
      status: 502,
      body: { ok: false, error: "The shop case counts could not be read." },
    };
  }
  const caseRows = asRows(caseData);
  const providerByCaseId = new Map<string, string>();
  const caseCountByProvider = new Map<string, number>();
  for (const c of caseRows) {
    const providerId = str(c.assigned_provider_id);
    if (!providerId) continue;
    providerByCaseId.set(str(c.id), providerId);
    caseCountByProvider.set(
      providerId,
      (caseCountByProvider.get(providerId) ?? 0) + 1
    );
  }

  // Paid orders per shop: invoices carry the case, the case carries
  // the provider. Amounts are never selected — counts only.
  const paidOrdersByProvider = new Map<string, number>();
  const { data: invoiceData, error: invoiceError } = await admin
    .from("invoices")
    .select("case_id, status");
  if (invoiceError) {
    return {
      status: 502,
      body: { ok: false, error: "The shop order counts could not be read." },
    };
  }
  for (const inv of asRows(invoiceData)) {
    if (str(inv.status) !== "paid") continue;
    const providerId = providerByCaseId.get(str(inv.case_id));
    if (!providerId) continue;
    paidOrdersByProvider.set(
      providerId,
      (paidOrdersByProvider.get(providerId) ?? 0) + 1
    );
  }

  // Document review outcomes per shop (tally columns only).
  const docsByProvider = new Map<
    string,
    { reviewed: number; retakes: number }
  >();
  const { data: docData, error: docError } = await admin
    .from("documents")
    .select("case_id, review_status");
  if (docError) {
    return {
      status: 502,
      body: { ok: false, error: "The document review tallies could not be read." },
    };
  }
  for (const d of asRows(docData)) {
    const status = str(d.review_status);
    if (status !== "accepted" && status !== "retake_requested") continue;
    const providerId = providerByCaseId.get(str(d.case_id));
    if (!providerId) continue;
    const bucket = docsByProvider.get(providerId) ?? { reviewed: 0, retakes: 0 };
    bucket.reviewed += 1;
    if (status === "retake_requested") bucket.retakes += 1;
    docsByProvider.set(providerId, bucket);
  }

  // Optional, migration-gated tables — degrade honestly.
  const deskRead = await readOptional(
    admin,
    "filing_desk_cases",
    "attorney_id, status, fee_status"
  );
  const deskByAttorney = new Map<
    string,
    { cases: number; completed: number; feesPaid: number; feesUnpaid: number }
  >();
  if (deskRead.state === "live") {
    for (const d of deskRead.rows) {
      const attorneyId = str(d.attorney_id);
      if (!attorneyId) continue;
      const bucket = deskByAttorney.get(attorneyId) ?? {
        cases: 0,
        completed: 0,
        feesPaid: 0,
        feesUnpaid: 0,
      };
      bucket.cases += 1;
      if (str(d.status) === "returned") bucket.completed += 1;
      if (str(d.fee_status) === "paid") bucket.feesPaid += 1;
      else if (str(d.fee_status) === "unpaid") bucket.feesUnpaid += 1;
      deskByAttorney.set(attorneyId, bucket);
    }
  }

  const signoffRead = await readOptional(
    admin,
    "supervisor_signoffs",
    "supervisor_account_id, status"
  );
  const signoffBySupervisor = new Map<
    string,
    { submitted: number; approved: number; returned: number }
  >();
  if (signoffRead.state === "live") {
    for (const s of signoffRead.rows) {
      const supervisorId = str(s.supervisor_account_id);
      if (!supervisorId) continue;
      const bucket = signoffBySupervisor.get(supervisorId) ?? {
        submitted: 0,
        approved: 0,
        returned: 0,
      };
      const status = str(s.status);
      if (status === "submitted") bucket.submitted += 1;
      else if (status === "approved") bucket.approved += 1;
      else if (status === "returned") bucket.returned += 1;
      signoffBySupervisor.set(supervisorId, bucket);
    }
  }

  const shops: ShopScorecardRow[] = profiles.map((p) => {
    const accountId = str(p.account_id);
    const account = accountById.get(accountId);
    const docs = docsByProvider.get(accountId) ?? { reviewed: 0, retakes: 0 };
    const role = str(p.role);
    return {
      accountId,
      companyName: strOrNull(p.company_name),
      ownerName: account ? str(account.full_name) : "",
      slug: str(p.slug),
      role,
      isFounder: accountId === FOUNDER_ACCOUNT_ID,
      verificationStatus: account ? str(account.verification_status) : "",
      isVerified: account ? account.is_verified === true : false,
      rentPlan: str(p.subscription_plan),
      rentStatus: str(p.subscription_status),
      rentPeriodEnd: strOrNull(p.current_period_end),
      caseCount: caseCountByProvider.get(accountId) ?? 0,
      paidOrderCount: paidOrdersByProvider.get(accountId) ?? 0,
      documents: {
        reviewed: docs.reviewed,
        retakes: docs.retakes,
        retakeRatePct:
          docs.reviewed > 0
            ? Math.round((docs.retakes / docs.reviewed) * 1000) / 10
            : null,
      },
      desk:
        role === "attorney" && deskRead.state === "live"
          ? deskByAttorney.get(accountId) ?? {
              cases: 0,
              completed: 0,
              feesPaid: 0,
              feesUnpaid: 0,
            }
          : null,
      signoff:
        signoffRead.state === "live"
          ? signoffBySupervisor.get(accountId) ?? {
              submitted: 0,
              approved: 0,
              returned: 0,
            }
          : null,
      complaintCount: null,
    };
  });
  shops.sort((a, b) => {
    if (a.isFounder !== b.isFounder) return a.isFounder ? -1 : 1;
    const an = a.companyName || a.ownerName;
    const bn = b.companyName || b.ownerName;
    return an.localeCompare(bn);
  });

  const scorecard: ShopScorecard = {
    shops,
    deskTable: deskRead.state,
    signoffTable: signoffRead.state,
    complaintsNote:
      "Complaints: collecting — the platform has no complaint record yet (the client complaint intake is still to be built), so no count is shown for any shop. A count will only ever appear here when real complaint records exist.",
    collectingNote:
      "Every number on this page is read live from the platform's records. Where a signal has no data yet, the page says \"collecting\" instead of printing a number the records cannot defend. There is no combined score — the signals are the scorecard.",
  };
  return { status: 200, body: { ok: true, scorecard } };
}
