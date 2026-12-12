// GET /api/vault/download — one Keep-Your-Copy item (Dec 12, 2026,
// Expert Additions #6).
//
//   ?documentId=<id> — participation is RE-CHECKED at download time
//     on THAT document's case (cases.client_id must be the caller;
//     the list call is never trusted). The file is served the way
//     the platform already serves case documents: a short-lived
//     signed URL from the private storage bucket (the
//     /api/documents/resend + /api/service-agreement pattern),
//     returned as JSON { signedUrl, expiresInSeconds } because the
//     caller authenticates with a Bearer token a plain browser
//     navigation cannot send. The storage path itself is never in
//     the response. A non-participant and a missing document get
//     the same 404 — never a leak that the document exists.
//   ?invoiceId=<id> — the receipt PDF, generated on the fly from
//     the caller's own PAID invoice row via pdf-lib
//     (lib/receiptPdf.ts, the serviceAgreementPdf.ts pattern). Our
//     service fee and the USCIS government fee are separate lines.
//     An unpaid invoice is refused (403); another client's invoice
//     gets the same 404 as a missing one.
//
// Role gate follows GET /api/client-home: role must be "client".
// Helpers get nothing here — lib/helperAccess.ts forbids helper
// document downloads and invoice views.
import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { resolveDiyCaller } from "@/lib/diy";
import {
  buildVaultReceipts,
  documentDownloadAllowed,
  receiptDownloadAllowed,
  type VaultInvoiceRow,
} from "@/lib/keepYourCopyVault";
import { renderReceiptPdf } from "@/lib/receiptPdf";

export const runtime = "nodejs";

const SIGNED_URL_SECONDS = 3600;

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
      { ok: false, error: "Supabase is not configured, so nothing can be downloaded right now." },
      { status: 501 },
    );
  }
  const { data: accountRow } = await admin
    .from("accounts")
    .select("role")
    .eq("id", caller.accountId)
    .maybeSingle();
  if (str((accountRow as { role?: unknown } | null)?.role) !== "client") {
    return NextResponse.json(
      { ok: false, error: "The Keep-Your-Copy Vault is for clients. Professionals use their own case surfaces." },
      { status: 403 },
    );
  }

  const params = new URL(req.url).searchParams;
  const documentId = (params.get("documentId") ?? "").trim();
  const invoiceId = (params.get("invoiceId") ?? "").trim();
  if ((documentId ? 1 : 0) + (invoiceId ? 1 : 0) !== 1) {
    return NextResponse.json(
      { ok: false, error: "Choose exactly one item to download (documentId or invoiceId)." },
      { status: 400 },
    );
  }

  if (documentId) {
    const { data: docRow } = await admin
      .from("documents")
      .select("id, case_id, file_name, storage_bucket, storage_path")
      .eq("id", documentId)
      .maybeSingle();
    if (!docRow) {
      return NextResponse.json({ ok: false, error: "That document could not be found." }, { status: 404 });
    }
    const doc = docRow as Record<string, unknown>;
    // Participation re-check on THIS document's case, at download time.
    const { data: caseRow } = await admin
      .from("cases")
      .select("id, client_id")
      .eq("id", str(doc.case_id))
      .maybeSingle();
    const caseClientId = caseRow ? str((caseRow as Record<string, unknown>).client_id) : null;
    if (!documentDownloadAllowed(caseClientId, caller.accountId)) {
      return NextResponse.json({ ok: false, error: "That document could not be found." }, { status: 404 });
    }
    const bucket = str(doc.storage_bucket);
    const path = str(doc.storage_path);
    if (!bucket || !path) {
      return NextResponse.json(
        { ok: false, downloadAvailable: false, error: "Download is not available for this item yet — the file record has no stored file. Ask us and we will send your copy." },
        { status: 502 },
      );
    }
    const { data: signed, error: signError } = await admin.storage
      .from(bucket)
      .createSignedUrl(path, SIGNED_URL_SECONDS);
    if (signError || !signed?.signedUrl) {
      return NextResponse.json(
        { ok: false, downloadAvailable: false, error: "Download is not available for this item yet — a download link could not be created. Ask us and we will send your copy." },
        { status: 502 },
      );
    }
    return NextResponse.json({
      ok: true,
      fileName: str(doc.file_name),
      signedUrl: signed.signedUrl,
      expiresInSeconds: SIGNED_URL_SECONDS,
    });
  }

  // Receipt PDF from the caller's own paid invoice row.
  const { data: invRow } = await admin
    .from("invoices")
    .select("id, case_id, client_id, description, form_code, service_fee_cents, uscis_fee_cents, status, paid_at, created_at")
    .eq("id", invoiceId)
    .maybeSingle();
  if (!invRow) {
    return NextResponse.json({ ok: false, error: "That receipt could not be found." }, { status: 404 });
  }
  const invoice = invRow as unknown as VaultInvoiceRow;
  if (invoice.client_id !== caller.accountId) {
    return NextResponse.json({ ok: false, error: "That receipt could not be found." }, { status: 404 });
  }
  if (!receiptDownloadAllowed(invoice, caller.accountId)) {
    return NextResponse.json(
      { ok: false, error: "Receipts are available only for paid invoices. This invoice is not marked paid." },
      { status: 403 },
    );
  }
  const [receipt] = buildVaultReceipts([invoice], caller.accountId);
  const pdf = await renderReceiptPdf(receipt);
  return new NextResponse(Buffer.from(pdf), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="niptei-receipt-${invoice.id}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
