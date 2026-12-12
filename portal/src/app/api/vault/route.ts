// GET /api/vault — the real Keep-Your-Copy Vault list (Dec 12, 2026,
// Expert Additions #6).
//
// A signed-in CLIENT lists, across ALL of their own cases:
//   * documents: every documents row on a case they are the client
//     of (file name, case label, form, upload date, review status);
//   * receipts: their PAID invoice rows (date, description, our-fee
//     and USCIS-fee amounts separately, paid state).
//
// Role gate follows GET /api/client-home exactly: resolveDiyCaller
// (Bearer token) + accounts.role must be "client" — a preparer /
// attorney / any other role gets 403; they have their own surfaces.
// Participation follows GET /api/cases/[id]/documents: a case is
// the caller's only when cases.client_id = caller. Helpers are NOT
// widened in — lib/helperAccess.ts forbids helper document
// downloads and invoice views, so no helper row grants anything here.
//
// Response is METADATA ONLY: no file bytes, no storage_path, no
// storage_bucket, no signed URL. Downloads go through
// GET /api/vault/download, which re-checks participation per item.
import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { resolveDiyCaller } from "@/lib/diy";
import {
  buildVaultDocuments,
  buildVaultReceipts,
  type VaultDocumentRow,
  type VaultInvoiceRow,
} from "@/lib/keepYourCopyVault";

export const runtime = "nodejs";

function serviceClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

const str = (v: unknown): string => (typeof v === "string" ? v : "");

export async function GET(req: Request) {
  const caller = await resolveDiyCaller(req);
  if (!caller.ok) {
    return NextResponse.json({ ok: false, error: caller.error }, { status: caller.status });
  }
  const admin = serviceClient();
  if (!admin) {
    return NextResponse.json(
      { ok: false, error: "Supabase is not configured, so your vault cannot be read. Nothing is shown." },
      { status: 501 },
    );
  }
  const { data: accountRow } = await admin
    .from("accounts")
    .select("role")
    .eq("id", caller.accountId)
    .maybeSingle();
  const role = str((accountRow as { role?: unknown } | null)?.role);
  if (role !== "client") {
    return NextResponse.json(
      { ok: false, error: "The Keep-Your-Copy Vault is for clients. Professionals use their own case surfaces." },
      { status: 403 },
    );
  }

  // The caller's OWN cases only.
  const { data: caseRows, error: caseError } = await admin
    .from("cases")
    .select("id, forms")
    .eq("client_id", caller.accountId)
    .order("created_at", { ascending: false });
  if (caseError) {
    return NextResponse.json({ ok: false, error: "Your cases could not be read." }, { status: 500 });
  }
  const cases = (caseRows ?? []).map((c) => ({
    id: str((c as { id: unknown }).id),
    forms: Array.isArray((c as { forms: unknown }).forms)
      ? ((c as { forms: unknown[] }).forms.map((f) => String(f)))
      : [],
  }));
  const caseIds = cases.map((c) => c.id);

  let documents: ReturnType<typeof buildVaultDocuments> = [];
  let documentsError: string | null = null;
  if (caseIds.length > 0) {
    // NOTE: storage_path / storage_bucket are deliberately NOT
    // selected — the list never carries a storage internal.
    const { data, error } = await admin
      .from("documents")
      .select("id, case_id, file_name, vault_category, review_status, created_at")
      .in("case_id", caseIds)
      .order("created_at", { ascending: false });
    if (error) documentsError = "Your documents could not be read. Try again in a moment.";
    else documents = buildVaultDocuments((data ?? []) as VaultDocumentRow[], cases);
  }

  let receipts: ReturnType<typeof buildVaultReceipts> = [];
  let receiptsError: string | null = null;
  {
    const { data, error } = await admin
      .from("invoices")
      .select("id, case_id, client_id, description, form_code, service_fee_cents, uscis_fee_cents, status, paid_at, created_at")
      .eq("client_id", caller.accountId)
      .eq("status", "paid")
      .order("created_at", { ascending: false });
    if (error) receiptsError = "Your receipts could not be read. Try again in a moment.";
    else receipts = buildVaultReceipts((data ?? []) as VaultInvoiceRow[], caller.accountId);
  }

  return NextResponse.json({ ok: true, documents, documentsError, receipts, receiptsError });
}
