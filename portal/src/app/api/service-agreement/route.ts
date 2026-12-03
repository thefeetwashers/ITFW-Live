// GET + POST /api/service-agreement — online signable Service
// Agreement / Non-Attorney Disclosure (founder, Dec 3, 2026).
//
// GET ?caseId=… — signed-in caller only. Returns the case, the
// office-set agreed fee (see resolveAgreementFee in
// src/lib/serviceAgreement.ts), and the signed copy if one exists.
// POST — the client completes the form, signs it online, and the
// signed copy is stored in the vault + emailed to the office.
//
// AUTH (same pattern as POST /api/case-status): the caller is
// Bearer-verified FIRST (resolveDiyCaller); participation is
// enforced in code (myCasesScope): a client may sign only their
// OWN case, a provider only a case assigned to them, admin/founder
// any case. A stranger gets the same "Case not found" as a missing
// case. All reads/writes run through the service-role client AFTER
// verification — never the anon client for writes.
//
// SIGNATURE (reuses the existing flow, never reinvented):
// an UNSIGNED signatures row is created with buildSignatureRequest
// (form_code SERVICE_AGREEMENT), then completeSignature() in
// src/lib/expertTools.ts completes it — typed name must match the
// client full name, intent + review checkboxes both required,
// packetRef = service-agreement/<caseId>, packetVersion = SHA-256
// of the canonical agreement text. Never auto-signed; a signed
// record is never re-signed (POST 409s when one already exists).
// The office representative signature is NOT auto-signed — the
// preparer countersigns later in their dashboard.
//
// STORAGE: the signed copy is rendered as a PDF (documents CHECK
// allows only jpeg/png/pdf — an HTML file could not be filed as a
// documents row) and uploaded to the private `vault` bucket at
// packets/<caseId>/service-agreement-<stamp>.pdf (same
// packetStoragePath helper as generate-packet), then filed as a
// `documents` row (vault_category "Service Agreement", migration
// 0047) so the preparer sees it in the vault. The signatures row
// is then linked to that document.
//
// EMAIL (SES sendEmail — NO attachment support): the office
// (nipteiapp@gmail.com) gets a SUMMARY only — client name, case
// id, services checked, signed timestamp, vault path + 24-hour
// signed URL. No DOB, no money amounts, no PII in the subject.
// Email failure is NOT core: a signed + stored agreement with a
// failed email still returns ok:true and reports the email status
// honestly. NO live send to a real client happens in this build;
// isEmailConfigured + the SES env names are verified in code and
// by the smoke test with fake credentials.
//
// NEVER logged / emailed / stored in any column: DOB (it appears
// only inside the signed PDF itself), SSN, A-Number, passport
// number. Any such value in the request is rejected with 400.
//
// NO draft label anywhere in this route, the page, the stored
// copy, or the email (founder correction, Dec 3, 2026 — this is
// the live contract for the office, not a draft).
import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { resolveDiyCaller } from "@/lib/diy";
import { myCasesScope } from "@/lib/caseReadiness";
import { completeSignature } from "@/lib/expertTools";
import { buildSignatureRequest } from "@/lib/businessTools";
import { writeAuditLog } from "@/lib/auditLog";
import { isEmailConfigured, sendEmail } from "@/lib/email";
import { VAULT_BUCKET, packetStoragePath } from "@/lib/uscisFieldMappings";
import {
  SERVICE_AGREEMENT_FORM_CODE,
  SERVICE_AGREEMENT_OFFICE_EMAIL,
  agreementContentHash,
  buildAgreementText,
  buildOfficeEmail,
  resolveAgreementFee,
  validateAgreementSubmission,
  type InvoiceFeeRow,
} from "@/lib/serviceAgreement";
import { renderSignedAgreementPdf } from "@/lib/serviceAgreementPdf";

const SIGNED_URL_SECONDS = 24 * 60 * 60; // 24 hours, same as generate-packet

function serviceClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

type Caller = { accountId: string; role: string };

async function loadCallerAndCase(
  admin: SupabaseClient,
  req: Request,
  caseId: string
): Promise<
  | { ok: true; caller: Caller; caseRow: { id: string; client_id: string; forms: string[] | null } }
  | { ok: false; status: number; error: string }
> {
  const caller = await resolveDiyCaller(req);
  if (!caller.ok) return { ok: false, status: caller.status, error: caller.error };
  if (!caseId) return { ok: false, status: 400, error: "caseId is required." };
  const { data: caseRow, error: caseError } = await admin
    .from("cases")
    .select("id, client_id, forms, assigned_provider_id")
    .eq("id", caseId)
    .maybeSingle();
  if (caseError || !caseRow) return { ok: false, status: 404, error: "Case not found." };
  const { data: accountRow } = await admin
    .from("accounts")
    .select("role")
    .eq("id", caller.accountId)
    .maybeSingle();
  const role = ((accountRow as { role?: string } | null)?.role ?? "") as string;
  const scope = myCasesScope(role);
  const row = caseRow as { id: string; client_id: string; forms: string[] | null; assigned_provider_id: string | null };
  const allowed =
    scope.kind === "admin" ||
    (scope.kind === "client" && row.client_id === caller.accountId) ||
    (scope.kind === "provider" && row.assigned_provider_id === caller.accountId);
  if (!allowed) return { ok: false, status: 404, error: "Case not found." };
  return { ok: true, caller: { accountId: caller.accountId, role }, caseRow: row };
}

async function loadFee(admin: SupabaseClient, caseId: string) {
  const { data } = await admin
    .from("invoices")
    .select("description, service_fee_cents, status, paid_at")
    .eq("case_id", caseId);
  return resolveAgreementFee(((data ?? []) as unknown) as InvoiceFeeRow[]);
}

async function loadSigned(
  admin: SupabaseClient,
  caseId: string
): Promise<{
  signatureId: string;
  signedAt: string;
  storagePath: string;
  documentId: string | null;
  signedUrl: string | null;
} | null> {
  const { data: sig } = await admin
    .from("signatures")
    .select("id, signed_at, document_id")
    .eq("case_id", caseId)
    .eq("form_code", SERVICE_AGREEMENT_FORM_CODE)
    .not("signed_at", "is", null)
    .order("signed_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!sig) return null;
  const s = sig as { id: string; signed_at: string; document_id: string | null };
  let storagePath = "";
  if (s.document_id) {
    const { data: doc } = await admin
      .from("documents")
      .select("storage_path")
      .eq("id", s.document_id)
      .maybeSingle();
    storagePath = ((doc as { storage_path?: string } | null)?.storage_path ?? "") as string;
  }
  let signedUrl: string | null = null;
  if (storagePath) {
    const { data: signed } = await admin.storage
      .from(VAULT_BUCKET)
      .createSignedUrl(storagePath, SIGNED_URL_SECONDS);
    signedUrl = signed?.signedUrl ?? null;
  }
  return {
    signatureId: s.id,
    signedAt: s.signed_at,
    storagePath,
    documentId: s.document_id,
    signedUrl,
  };
}

export async function GET(req: Request) {
  const admin = serviceClient();
  if (!admin) {
    return NextResponse.json(
      { ok: false, error: "Service agreement not configured — Supabase env vars are not set. Nothing was loaded." },
      { status: 501 }
    );
  }
  const caseId = new URL(req.url).searchParams.get("caseId") ?? "";
  const gate = await loadCallerAndCase(admin, req, caseId);
  if (!gate.ok) return NextResponse.json({ ok: false, error: gate.error }, { status: gate.status });
  const { caseRow } = gate;
  const { data: client } = await admin
    .from("accounts")
    .select("full_name, email, phone, preferred_language")
    .eq("id", caseRow.client_id)
    .maybeSingle();
  const c = (client ?? {}) as { full_name?: string; email?: string; phone?: string | null; preferred_language?: string };
  const fee = await loadFee(admin, caseId);
  const signed = await loadSigned(admin, caseId);
  return NextResponse.json({
    ok: true,
    caseId,
    client: {
      fullName: c.full_name ?? "",
      email: c.email ?? "",
      phone: c.phone ?? null,
      preferredLanguage: c.preferred_language ?? "en",
    },
    forms: (caseRow.forms ?? []) as string[],
    fee,
    signed,
    officeEmail: SERVICE_AGREEMENT_OFFICE_EMAIL,
    emailConfigured: isEmailConfigured(),
  });
}

export async function POST(req: Request) {
  const admin = serviceClient();
  if (!admin) {
    return NextResponse.json(
      { ok: false, error: "Service agreement not configured — Supabase env vars are not set. Nothing was signed or stored." },
      { status: 501 }
    );
  }
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON body." }, { status: 400 });
  }
  const validated = validateAgreementSubmission(body);
  if (!validated.ok) {
    return NextResponse.json({ ok: false, error: validated.error }, { status: 400 });
  }
  const v = validated.value;
  const gate = await loadCallerAndCase(admin, req, v.caseId);
  if (!gate.ok) return NextResponse.json({ ok: false, error: gate.error }, { status: gate.status });
  const { caller, caseRow } = gate;
  // Only the case's own client signs. A provider/admin opening the
  // page can read it, but the signature must be the client's own.
  if (caseRow.client_id !== caller.accountId) {
    return NextResponse.json(
      { ok: false, error: "Only the client on this case can sign the agreement." },
      { status: 403 }
    );
  }
  const clientId = caseRow.client_id;

  // Fail closed on fees: no agreed invoice on file means the office
  // has not set the agreed fee yet — the client never invents one.
  const fee = await loadFee(admin, v.caseId);
  if (!fee.agreed) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "The office has not set your agreed fee yet, so the agreement cannot be signed. The office will set the fee on your case first — you do not fill in a fee yourself.",
        feeSet: false,
      },
      { status: 400 }
    );
  }

  // A signed agreement is never re-signed or overwritten.
  const existing = await loadSigned(admin, v.caseId);
  if (existing) {
    return NextResponse.json(
      { ok: false, error: "This case already has a signed Service Agreement. A signed agreement is never re-signed.", signed: existing },
      { status: 409 }
    );
  }

  // Canonical text + hash FIRST (pins exactly what is being signed),
  // then the signature. signedAt is generated once and used in the
  // text, the signature patch, and the PDF — never backdated.
  const signedAtIso = new Date().toISOString();
  const canonicalText = buildAgreementText(v, fee, signedAtIso);
  const contentHash = agreementContentHash(canonicalText);
  const packetRef = `service-agreement/${v.caseId}`;

  // Reuse an existing UNSIGNED request row for this case+client if
  // one is already there (e.g. a prior attempt that failed before
  // signing); otherwise create one.
  const { data: unsigned } = await admin
    .from("signatures")
    .select("id, signed_at, signer_full_name, digital_review_confirmed")
    .eq("case_id", v.caseId)
    .eq("client_id", clientId)
    .eq("form_code", SERVICE_AGREEMENT_FORM_CODE)
    .is("signed_at", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  let signatureId: string;
  let requestRow: { signed_at: string | null; signer_full_name: string; digital_review_confirmed: boolean };
  if (unsigned) {
    const u = unsigned as { id: string; signed_at: string | null; signer_full_name: string; digital_review_confirmed: boolean };
    signatureId = u.id;
    requestRow = u;
    // The request must name this signer; an unsigned row naming
    // someone else is never signed by this client.
    if (u.signer_full_name.trim().toLowerCase() !== v.fullLegalName.trim().toLowerCase()) {
      return NextResponse.json(
        { ok: false, error: "The pending signature request on this case names a different signer." },
        { status: 400 }
      );
    }
  } else {
    const built = buildSignatureRequest({
      caseId: v.caseId,
      clientId,
      formCode: SERVICE_AGREEMENT_FORM_CODE,
      documentId: null,
      signerFullName: v.fullLegalName,
    });
    if (!built.ok) return NextResponse.json({ ok: false, error: built.error }, { status: 400 });
    const { providerStatus: _providerStatus, ...row } = built.row;
    const { data: inserted, error: insertError } = await admin
      .from("signatures")
      .insert(row)
      .select("id, signed_at, signer_full_name, digital_review_confirmed")
      .single();
    if (insertError || !inserted) {
      return NextResponse.json(
        { ok: false, error: `Signature request could not be recorded: ${insertError?.message ?? "insert returned no row"}.` },
        { status: 500 }
      );
    }
    const ins = inserted as { id: string; signed_at: string | null; signer_full_name: string; digital_review_confirmed: boolean };
    signatureId = ins.id;
    requestRow = ins;
  }

  const completed = completeSignature(requestRow, {
    typedName: v.typedName,
    intentConfirmed: v.intentConfirmed,
    reviewConfirmed: v.reviewConfirmed,
    packetRef,
    packetVersion: contentHash,
    signedAtIso,
  });
  if (!completed.ok) {
    return NextResponse.json({ ok: false, error: completed.error, signed: false }, { status: 400 });
  }

  // Render the signed copy as a PDF and store it in the vault.
  const stamp = signedAtIso.replace(/[:.]/g, "-");
  const storagePath = packetStoragePath(v.caseId, `service-agreement-${stamp}.pdf`);
  let pdfBytes: Uint8Array;
  try {
    pdfBytes = await renderSignedAgreementPdf({ submission: v, fee, signedAtIso });
  } catch (e) {
    return NextResponse.json(
      { ok: false, error: `Signed agreement could not be rendered: ${e instanceof Error ? e.message : String(e)}. Nothing was signed.` },
      { status: 500 }
    );
  }
  const { error: uploadError } = await admin.storage
    .from(VAULT_BUCKET)
    .upload(storagePath, pdfBytes, { contentType: "application/pdf", upsert: false });
  if (uploadError) {
    return NextResponse.json(
      { ok: false, error: `Signed agreement could not be saved to the vault: ${uploadError.message}. Nothing was signed.`, signed: false },
      { status: 502 }
    );
  }

  // File it as a documents row so the preparer sees it in the vault.
  // vault_category "Service Agreement" is migration 0047 — until it
  // runs, this insert fails and the route says so honestly instead
  // of filing the copy under a wrong category.
  const { data: docRow, error: docError } = await admin
    .from("documents")
    .insert({
      case_id: v.caseId,
      client_id: clientId,
      vault_category: "Service Agreement",
      file_name: `service-agreement-${stamp}.pdf`,
      mime_type: "application/pdf",
      file_size_bytes: pdfBytes.length,
      storage_bucket: VAULT_BUCKET,
      storage_path: storagePath,
      storage_encrypted: true,
      uploaded_by: clientId,
      uploaded_by_role: "client",
      review_status: "uploaded",
    })
    .select("id")
    .single();
  if (docError || !docRow?.id) {
    const detail = docError?.message ?? "insert returned no row";
    const needsMigration = detail.includes("vault_category");
    return NextResponse.json(
      {
        ok: false,
        error: needsMigration
          ? `Signed copy is in the vault at vault/${storagePath}, but it could not be filed in the case vault yet — migration 0047 (vault_category "Service Agreement") has not run. Run 0047, then the client can sign again; the vault copy is already stored.`
          : `Signed copy is in the vault at vault/${storagePath}, but it could not be filed in the case vault: ${detail}.`,
        signed: false,
        storagePath: `${VAULT_BUCKET}/${storagePath}`,
      },
      { status: 502 }
    );
  }
  const documentId = (docRow as { id: string }).id;

  // Complete the signature row (never re-signed: guarded by
  // signed_at IS NULL) and link the filed document.
  const { error: updateError } = await admin
    .from("signatures")
    .update({ ...completed.patch, document_id: documentId })
    .eq("id", signatureId)
    .is("signed_at", null);
  if (updateError) {
    return NextResponse.json(
      { ok: false, error: `Signature was NOT recorded: ${updateError.message}.`, signed: false },
      { status: 500 }
    );
  }

  // Audit trail, ids only — no names, no money, no DOB.
  await writeAuditLog(admin, {
    actorId: clientId,
    action: "service_agreement_signed",
    entityType: "signature",
    entityId: signatureId,
    caseId: v.caseId,
    detail: { provider: "in_platform", status: "completed" },
  });

  // Email the office a SUMMARY (SES has no attachment support).
  // Not core: a signed + stored agreement with a failed email is
  // still signed, and the delivery status says so honestly.
  const { data: signedUrlData } = await admin.storage
    .from(VAULT_BUCKET)
    .createSignedUrl(storagePath, SIGNED_URL_SECONDS);
  const signedUrl = signedUrlData?.signedUrl ?? null;
  const email = buildOfficeEmail({
    clientName: v.fullLegalName,
    caseId: v.caseId,
    services: v.services,
    language: v.language,
    signedAtIso,
    storagePath,
    signedUrl,
  });
  let emailStatus: "sent" | "failed" | "not_configured" = "not_configured";
  let emailDetail = "Email not configured — AWS SES is not connected. Nothing was sent by email; the signed copy is stored in the vault.";
  let sesMessageId: string | null = null;
  if (isEmailConfigured()) {
    const result = await sendEmail({ to: SERVICE_AGREEMENT_OFFICE_EMAIL, subject: email.subject, text: email.text });
    if (result.ok) {
      emailStatus = "sent";
      sesMessageId = result.messageId;
      emailDetail = "Email sent to the office via AWS SES.";
    } else {
      emailStatus = "failed";
      emailDetail = result.error;
    }
  }

  return NextResponse.json({
    ok: true,
    signed: true,
    signatureId,
    documentId,
    signedAt: signedAtIso,
    packetRef,
    packetVersionHash: completed.patch.packet_version_hash,
    storagePath: `${VAULT_BUCKET}/${storagePath}`,
    signedUrl,
    email: { status: emailStatus, detail: emailDetail, messageId: sesMessageId },
  });
}
