// Keep-Your-Copy Vault — pure logic (Dec 12, 2026, Expert Additions #6).
//
// Membership lists a "Keep-Your-Copy Vault" (pricing page §6). Until
// this build there was NO real client surface behind that name: the
// only vault cards a client saw were example cards (MailVault's
// EXAMPLE_NOTICES) or per-case document lists. This module is the
// pure core of the real thing, served by GET /api/vault and
// GET /api/vault/download:
//
//   * A signed-in CLIENT lists, across ALL of their own cases, the
//     documents on those cases (metadata only) and their PAID
//     receipts (invoice rows, status 'paid').
//   * Participation is the gate, exactly like GET
//     /api/cases/[id]/documents: a case is the caller's only when
//     cases.client_id = caller. Helpers/family members are NOT
//     widened in: lib/helperAccess.ts is explicit that a helper may
//     NEVER download documents or view invoices, so a helper account
//     (role 'client', but not the case's client) simply owns no
//     vault rows here.
//   * Metadata only: no storage_path, no storage_bucket, no signed
//     URL ever appears in a list item. Downloads re-check
//     participation on the item's own case at download time.
//
// Pure module: no Supabase, no secrets, no file bytes.

export interface VaultCaseRef {
  id: string;
  forms: string[];
}

export interface VaultDocumentRow {
  id: string;
  case_id: string;
  file_name: string;
  vault_category: string;
  review_status: string;
  created_at: string;
}

export interface VaultDocumentItem {
  id: string;
  caseId: string;
  /** Human case label: the case's forms, or a plain fallback. */
  caseLabel: string;
  fileName: string;
  form: string | null;
  vaultCategory: string;
  reviewStatus: string;
  uploadedAt: string | null;
}

export interface VaultInvoiceRow {
  id: string;
  case_id: string;
  client_id: string;
  description: string;
  form_code: string | null;
  service_fee_cents: number;
  uscis_fee_cents: number;
  status: string;
  paid_at: string | null;
  created_at: string;
}

export interface VaultReceiptItem {
  id: string;
  caseId: string;
  date: string | null;
  description: string;
  form: string | null;
  serviceFeeCents: number;
  uscisFeeCents: number;
  /** Our fee + USCIS fee, shown on the receipt as separate lines
   *  first — this total is the sum of those two lines, never a
   *  substitute for them. */
  totalCents: number;
  paid: true;
}

export function caseLabelFor(forms: string[]): string {
  const clean = (forms ?? []).map((f) => String(f).trim()).filter(Boolean);
  return clean.length > 0 ? clean.join(", ") : "Case";
}

export function buildVaultDocuments(
  rows: VaultDocumentRow[],
  cases: VaultCaseRef[],
): VaultDocumentItem[] {
  const byId = new Map(cases.map((c) => [c.id, c]));
  const out: VaultDocumentItem[] = [];
  for (const r of rows ?? []) {
    const c = byId.get(r.case_id);
    if (!c) continue; // not a case the caller participates in as client — never listed
    out.push({
      id: r.id,
      caseId: r.case_id,
      caseLabel: caseLabelFor(c.forms),
      fileName: r.file_name,
      form: c.forms && c.forms.length === 1 ? c.forms[0] : null,
      vaultCategory: r.vault_category,
      reviewStatus: r.review_status,
      uploadedAt: r.created_at || null,
    });
  }
  return out;
}

/** Only PAID invoices belonging to the caller become receipts. */
export function buildVaultReceipts(
  rows: VaultInvoiceRow[],
  callerAccountId: string,
): VaultReceiptItem[] {
  const out: VaultReceiptItem[] = [];
  for (const r of rows ?? []) {
    if (r.client_id !== callerAccountId) continue;
    if (r.status !== "paid") continue;
    const service = Number.isFinite(r.service_fee_cents) ? r.service_fee_cents : 0;
    const uscis = Number.isFinite(r.uscis_fee_cents) ? r.uscis_fee_cents : 0;
    out.push({
      id: r.id,
      caseId: r.case_id,
      date: r.paid_at || r.created_at || null,
      description: r.description,
      form: r.form_code ?? null,
      serviceFeeCents: service,
      uscisFeeCents: uscis,
      totalCents: service + uscis,
      paid: true,
    });
  }
  return out;
}

/** The download-time participation re-check for one document. */
export function documentDownloadAllowed(
  docCaseClientId: string | null | undefined,
  callerAccountId: string,
): boolean {
  return typeof docCaseClientId === "string" && docCaseClientId === callerAccountId;
}

/** The download-time check for one receipt: own + paid, nothing else. */
export function receiptDownloadAllowed(
  invoice: Pick<VaultInvoiceRow, "client_id" | "status"> | null | undefined,
  callerAccountId: string,
): boolean {
  return Boolean(invoice) && invoice!.client_id === callerAccountId && invoice!.status === "paid";
}

export function formatCents(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

/**
 * The receipt's printed lines. The reporting law: our service fee
 * and the USCIS government fee are ALWAYS separate lines — never
 * one combined pile. The total follows them as their sum.
 */
export function receiptPdfLines(receipt: VaultReceiptItem): string[] {
  return [
    "Immigration with NIPTEI",
    "Payment receipt - Keep-Your-Copy Vault",
    "",
    `Receipt for invoice: ${receipt.id}`,
    `Date paid: ${receipt.date ?? "date not recorded"}`,
    `Description: ${receipt.description}`,
    ...(receipt.form ? [`Form: ${receipt.form}`] : []),
    "",
    `Our service fee: ${formatCents(receipt.serviceFeeCents)}`,
    `USCIS government fee: ${formatCents(receipt.uscisFeeCents)}`,
    `Total paid: ${formatCents(receipt.totalCents)}`,
    "",
    "Our service fee and the USCIS government fee are always shown",
    "separately. Immigration with NIPTEI is a document-preparation",
    "service, not a law firm and not affiliated with USCIS.",
  ];
}
