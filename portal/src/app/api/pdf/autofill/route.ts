import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";
import { resolveDiyCaller } from "@/lib/diy";
import { myCasesScope } from "@/lib/caseReadiness";
import { canGeneratePacketForCase } from "@/lib/caseAuth";
import { checkStudentPacketApproval } from "@/lib/supervisorSignoff";
import { VAULT_BUCKET, packetStoragePath } from "@/lib/uscisFieldMappings";
import { PACKET_TEMPLATES, packetTemplateFor } from "@/lib/packetTemplates";
import {
  fillPacketForm,
  mappingCoverage,
  missingRequiredAnswers,
  packetMappingFor,
  type PacketAnswers,
} from "@/lib/packetAssembly";
import { PORTAL_URL } from "@/lib/notificationTemplates";

// PDF Auto-Fill / Packet Assembly API — POST /api/pdf/autofill
// ============================================================================
// Back-office #10 (Dec 12, 2026). Replaces the 501 skeleton for the four
// forms whose AcroForm mappings are VERIFIED against the real current
// USCIS PDF (I-131, I-751, I-539, I-129F — see src/lib/packetTemplates.ts
// for edition/source/verification provenance and
// src/lib/packetAssembly.ts for the mappings + fill engine). Every other
// form keeps the honest 501: its mapping has not been verified against
// the real PDF, and an unverified mapping does not ship.
//
// OUR LAW: packets are assembled for PAPER filing only. This route
// prepares the packet; the client/attorney reviews it, signs it BY HAND,
// and mails it. Nothing is e-filed, nothing is filed inside a client's
// USCIS account, and no client USCIS credentials are ever held. A
// planned filing date from the intake is never written into a
// signature/date-signed field.
//
// Gates (same discipline as POST /api/generate-packet):
//  * Bearer-verified caller (resolveDiyCaller) + per-case participation
//    (myCasesScope + canGeneratePacketForCase): the case's own client,
//    the assigned provider, or an admin/founder. A stranger gets the
//    same "Case not found" as a missing case (cross-house refusal).
//  * Supervisor sign-off gate: a student-drafted case stays blocked
//    until the supervising attorney / DOJ rep approves the latest
//    version (migration 0053).
//  * The form must be one of the case's forms (cases.forms).
//  * Intake completeness: every required answer for the form's dynamic
//    intake schema (including showWhen-conditional ones) must be
//    recorded — otherwise 422 with the exact missing list. A half
//    packet is never assembled silently.
//  * Form-level blocking validation (e.g. an I-129F "No" on intent to
//    marry) refuses assembly with the reason.
//  * Template edition guard: the vault template's AcroForm field count
//    must equal the verified count in packetTemplates.ts — a changed
//    edition means the mapping is unverified for that copy and assembly
//    refuses (422) instead of filling blind.
//
// Output: cover sheet + the filled, flattened form, stored in the
// private vault at packets/<case-id>/ and inserted as a row in the
// case's `documents` (review_status 'uploaded' — a preparer reviews it;
// nothing is auto-accepted), plus a 24-hour signed URL. Audit-logged
// with case id + form code only — no PII, no document contents.
//
// Request body: { caseId: string, formCode: string }
// ============================================================================

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SIGNED_URL_SECONDS = 24 * 60 * 60;
const DRAFT_FOOTER =
  "DRAFT — for review before filing, not filed • Immigration with NIPTEI • https://immigration.niptei.com";
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function getServiceClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key);
}

function notAssembled(formCode: string) {
  return NextResponse.json(
    {
      error: `Packet assembly is not available for ${formCode} yet — its AcroForm field mapping has not been verified against the real current USCIS PDF, and an unverified mapping does not ship.`,
      formCode,
      assembledForms: Object.keys(PACKET_TEMPLATES),
      status: 501,
    },
    { status: 501 }
  );
}

/** Wrap text to a max width using the real font metrics. */
function wrapText(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const lines: string[] = [];
  for (const rawLine of text.split("\n")) {
    const words = rawLine.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push("");
      continue;
    }
    let line = "";
    for (const word of words) {
      const next = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(next, size) <= maxWidth) {
        line = next;
      } else {
        if (line) lines.push(line);
        line = word;
      }
    }
    if (line) lines.push(line);
  }
  return lines;
}

export async function GET() {
  const forms = Object.values(PACKET_TEMPLATES).map((t) => {
    const mapping = packetMappingFor(t.formCode);
    return {
      formCode: t.formCode,
      status: "verified",
      editionAsPrinted: t.editionAsPrinted,
      sourceUrl: t.sourceUrl,
      retrievedOn: t.retrievedOn,
      mappingVerifiedOn: t.mappingVerifiedOn,
      templateStoragePath: `${VAULT_BUCKET}/${t.storagePath}`,
      acroFormFieldCount: t.acroFormFieldCount,
      coverage: mapping ? mappingCoverage(mapping) : null,
    };
  });
  return NextResponse.json({
    route: "POST /api/pdf/autofill",
    status: "live_for_verified_forms",
    description:
      "Assembles a DRAFT paper-filing packet (cover sheet + filled USCIS form) for the forms whose AcroForm mappings are verified against the real current USCIS PDF. Paper filing only: the client/attorney reviews, signs by hand, and mails it. Nothing is e-filed and no USCIS account credentials are ever held.",
    assembledForms: forms,
    otherForms:
      "Every other form returns 501 with the reason — its mapping has not been verified against the real PDF yet.",
    requires: {
      caseId: "cases.id (UUID)",
      formCode: "one of the assembled forms, and it must be one of the case's forms",
      auth: "Authorization: Bearer <Supabase session token> — the caller must participate in the case (own client, assigned provider, or admin/founder).",
    },
    portalUrl: PORTAL_URL,
  });
}

export async function POST(req: Request) {
  const caller = await resolveDiyCaller(req);
  if (!caller.ok) {
    return NextResponse.json({ error: caller.error }, { status: caller.status });
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  const caseId = typeof body.caseId === "string" ? body.caseId : "";
  if (!caseId || !UUID_RE.test(caseId)) {
    return NextResponse.json(
      { error: "caseId is required and must be a valid UUID (cases.id)." },
      { status: 400 }
    );
  }
  const formCode = typeof body.formCode === "string" ? body.formCode.trim().toUpperCase() : "";
  if (!formCode) {
    return NextResponse.json({ error: "formCode is required." }, { status: 400 });
  }

  // Unmapped form → honest 501 (before any case work, so the answer is
  // the same for every caller).
  const template = packetTemplateFor(formCode);
  const mapping = packetMappingFor(formCode);
  if (!template || !mapping) return notAssembled(formCode || "(none)");

  const supabase = getServiceClient();
  if (!supabase) {
    return NextResponse.json(
      {
        error:
          "Supabase service-role is not configured — set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (server-only) in the environment. Nothing was assembled.",
        missingEnv: ["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"].filter(
          (n) => !process.env[n]
        ),
      },
      { status: 501 }
    );
  }

  // --- Case + participation gate -------------------------------------------
  const { data: caseRow, error: caseError } = await supabase
    .from("cases")
    .select("id, client_id, forms, status, assigned_provider_id")
    .eq("id", caseId)
    .single();
  if (caseError || !caseRow) {
    return NextResponse.json({ error: `Case not found: ${caseId}.` }, { status: 404 });
  }
  const clientId = caseRow.client_id as string;
  const { data: callerAccountRow } = await supabase
    .from("accounts")
    .select("role")
    .eq("id", caller.accountId)
    .maybeSingle();
  const callerRole = ((callerAccountRow as { role?: string } | null)?.role ?? "") as string;
  const scope = myCasesScope(callerRole);
  const assignedProviderId =
    (caseRow as { assigned_provider_id?: string | null }).assigned_provider_id ?? null;
  const isCaseClient = clientId === caller.accountId;
  const isAssigned = assignedProviderId !== null && assignedProviderId === caller.accountId;
  if (!canGeneratePacketForCase(scope, isCaseClient, isAssigned)) {
    return NextResponse.json({ error: `Case not found: ${caseId}.` }, { status: 404 });
  }

  // --- Supervisor sign-off gate --------------------------------------------
  const signoffGate = await checkStudentPacketApproval(supabase, caseId);
  if (signoffGate.studentDrafted && !signoffGate.unlocked) {
    return NextResponse.json(
      {
        error: `Packet assembly blocked — supervisor sign-off required: ${signoffGate.reason} The supervising attorney or DOJ-accredited representative must approve the latest submitted version first.`,
        code: "supervisor_signoff_required",
      },
      { status: 403 }
    );
  }

  // --- The form must belong to this case ------------------------------------
  const caseForms = Array.isArray(caseRow.forms)
    ? (caseRow.forms as unknown[]).map(String).filter(Boolean)
    : [];
  if (!caseForms.includes(formCode)) {
    return NextResponse.json(
      {
        error: `${formCode} is not one of this case's forms (${caseForms.join(", ") || "none recorded"}). Add the form to the case before assembling its packet.`,
        code: "form_not_on_case",
        caseForms,
      },
      { status: 400 }
    );
  }

  // --- Intake answers ---------------------------------------------------------
  const { data: answerRows, error: answerError } = await supabase
    .from("questionnaire_responses")
    .select("question_key, original_value, mapped_english_value")
    .eq("case_id", caseId);
  if (answerError) {
    return NextResponse.json(
      { error: "Intake answers could not be read — assembly blocked.", detail: answerError.message },
      { status: 502 }
    );
  }
  const answers: PacketAnswers = new Map();
  for (const r of (answerRows ?? []) as Record<string, unknown>[]) {
    const key = String(r.question_key ?? "");
    const value = String(r.mapped_english_value ?? r.original_value ?? "").trim();
    if (key && value && !answers.has(key)) answers.set(key, value);
  }

  // --- Blocking validation + completeness gate --------------------------------
  const blocking = mapping.blockingValidation?.(answers) ?? null;
  if (blocking) {
    return NextResponse.json(
      { error: blocking, code: "assembly_blocked", formCode },
      { status: 422 }
    );
  }
  const missing = missingRequiredAnswers(mapping, answers);
  if (missing.length > 0) {
    return NextResponse.json(
      {
        error: `Packet assembly refused — the ${formCode} intake is incomplete. ${missing.length} required answer(s) are missing; a half packet is never assembled silently.`,
        code: "intake_incomplete",
        formCode,
        missing,
      },
      { status: 422 }
    );
  }

  // --- Template from the vault --------------------------------------------------
  const { data: templateBlob, error: downloadError } = await supabase.storage
    .from(VAULT_BUCKET)
    .download(template.storagePath);
  if (downloadError || !templateBlob) {
    return NextResponse.json(
      {
        error: `The verified ${formCode} template (Edition ${template.editionAsPrinted}) is not in the vault yet — assembly cannot run without it.`,
        code: "template_missing",
        formCode,
        expectedStoragePath: `${VAULT_BUCKET}/${template.storagePath}`,
        howToFix: `Run scripts/ingest-uscis-template.py ${formCode} (downloads the official PDF from uscis.gov, checks its MD5/edition, writes the normalized copy pdf-lib can read) and upload the result to ${VAULT_BUCKET}/${template.storagePath}. Templates are never bundled in this repo.`,
      },
      { status: 404 }
    );
  }
  const templateBytes = new Uint8Array(await templateBlob.arrayBuffer());

  // --- Fill ----------------------------------------------------------------------
  let fill;
  try {
    fill = await fillPacketForm(formCode, templateBytes, answers);
  } catch (e) {
    return NextResponse.json(
      {
        error: `The ${formCode} template could not be filled — it may be corrupted or a different edition than the verified one.`,
        code: "template_unreadable",
        formCode,
        detail: e instanceof Error ? e.message : String(e),
      },
      { status: 422 }
    );
  }
  // Edition guard: a different field count means a different edition than
  // the one the mapping was verified against — refuse rather than fill blind.
  if (fill.templateFieldCount !== template.acroFormFieldCount) {
    return NextResponse.json(
      {
        error: `Template edition guard: the vault copy of ${formCode} has ${fill.templateFieldCount} AcroForm fields, but the verified Edition ${template.editionAsPrinted} has ${template.acroFormFieldCount}. The template has likely been replaced with a new edition — the mapping must be re-verified before assembly. Nothing was assembled.`,
        code: "template_edition_mismatch",
        formCode,
        expectedFieldCount: template.acroFormFieldCount,
        actualFieldCount: fill.templateFieldCount,
      },
      { status: 422 }
    );
  }
  const hardFailures = fill.unfilled.filter(
    (u) => u.category === "field_missing" || u.category === "write_failed"
  );
  if (hardFailures.length > 0) {
    return NextResponse.json(
      {
        error: `Assembly stopped: ${hardFailures.length} mapped field(s) could not be written on the vault template — the copy does not match the verified edition. Nothing was saved.`,
        code: "fill_failed",
        formCode,
        failures: hardFailures,
      },
      { status: 422 }
    );
  }

  // --- Cover sheet + merge -------------------------------------------------------
  const { data: accountRow } = await supabase
    .from("accounts")
    .select("full_name")
    .eq("id", clientId)
    .single();
  const clientName = (accountRow?.full_name as string | undefined) ?? "Client name not found in accounts";
  const generatedAt = new Date();
  const generatedLabel = generatedAt.toLocaleString("en-US", {
    timeZone: "America/New_York",
    dateStyle: "full",
    timeStyle: "short",
  });

  const merged = await PDFDocument.create();
  const font = await merged.embedFont(StandardFonts.Helvetica);
  const bold = await merged.embedFont(StandardFonts.HelveticaBold);
  interface CoverLine { text: string; size: number; useBold: boolean; gap: number; color: ReturnType<typeof rgb>; extraGapBefore: number }
  const coverLines: CoverLine[] = [];
  const line = (text: string, size = 10, useBold = false, gap = 14, color = rgb(0, 0, 0), extraGapBefore = 0) =>
    coverLines.push({ text, size, useBold, gap, color, extraGapBefore });
  line("IMMIGRATION FILING PACKET — ASSEMBLED FORM", 15, true, 20);
  line("DRAFT — for review before filing, not filed", 12, true, 18, rgb(0.6, 0.08, 0.08));
  line(
    "This packet was assembled for PAPER filing only. The preparer/attorney and the client review every page, the client signs BY HAND, and the packet is mailed. Nothing has been filed with USCIS and nothing was e-filed inside any USCIS account.",
    9, false, 13
  );
  line(`Client: ${clientName}`, 10, true, 14, rgb(0, 0, 0), 4);
  line(`Case: ${caseId}`, 9);
  line(`Form: ${formCode} — Edition ${template.editionAsPrinted} (official USCIS PDF, ${template.sourceUrl})`, 9);
  line(`Mapping verified: ${template.mappingVerifiedOn} — every field below was checked against that edition.`, 9);
  line(`Assembled: ${generatedLabel} (Eastern Time)`, 9);
  line(`Review at: ${PORTAL_URL}`, 9);

  line("Answers written onto the form", 11, true, 15, rgb(0, 0, 0), 6);
  if (fill.filled.length === 0) line("None.", 10);
  for (const f of fill.filled) {
    line(`• ${f.label} — ${f.fieldsWritten.length} field(s)`, 9, false, 12);
  }

  line("Answers NOT on the form / not written — read before mailing", 11, true, 15, rgb(0, 0, 0), 6);
  if (fill.unfilled.length === 0) {
    line("None — every mapped answer was written.", 10);
  } else {
    for (const u of fill.unfilled) {
      line(`• ${u.label} — ${u.reason}`, 9, false, 12);
    }
  }

  line("What happens next", 11, true, 15, rgb(0, 0, 0), 6);
  line(
    "1. The preparer/attorney reviews every page against the client's documents. 2. The client reviews and signs by hand (signature and date fields are left blank on purpose). 3. The packet is mailed to the correct USCIS lockbox with the government filing fee — preparer fees and USCIS fees are always separate. This packet is NOT filed.",
    9, false, 12
  );

  const margin = 48;
  const contentWidth = 612 - margin * 2;
  let coverPage = merged.addPage([612, 792]);
  let y = 792 - 48;
  for (const item of coverLines) {
    y -= item.extraGapBefore;
    for (const wrapped of wrapText(item.text, item.useBold ? bold : font, item.size, contentWidth)) {
      if (y < 48) {
        coverPage = merged.addPage([612, 792]);
        y = 792 - 48;
      }
      coverPage.drawText(wrapped, { x: margin, y, size: item.size, font: item.useBold ? bold : font, color: item.color });
      y -= item.gap;
    }
  }
  const formDoc = await PDFDocument.load(fill.pdfBytes, { ignoreEncryption: true });
  const formPages = await merged.copyPages(formDoc, formDoc.getPageIndices());
  for (const p of formPages) merged.addPage(p);
  for (const page of merged.getPages()) {
    page.drawText(DRAFT_FOOTER, { x: 36, y: 24, size: 7, font: bold, color: rgb(0.55, 0.1, 0.1), opacity: 0.85 });
  }
  const pageCount = merged.getPageCount();
  const packetBytes = await merged.save();

  // --- Deliver into the case: vault object + documents row ----------------------
  const stamp = generatedAt.toISOString().replace(/[:.]/g, "-");
  const storagePath = packetStoragePath(caseId, `packet-${formCode.toLowerCase()}-${stamp}.pdf`);
  const { error: uploadError } = await supabase.storage
    .from(VAULT_BUCKET)
    .upload(storagePath, packetBytes, { contentType: "application/pdf", upsert: false });
  if (uploadError) {
    return NextResponse.json(
      { error: "Packet was assembled but could not be saved to the vault — nothing was delivered.", detail: uploadError.message },
      { status: 502 }
    );
  }
  const fileName = `Assembled packet — ${formCode} (Edition ${template.editionAsPrinted}).pdf`;
  const { data: docRow, error: docError } = await supabase
    .from("documents")
    .insert({
      case_id: caseId,
      client_id: clientId,
      inbox_item_id: null,
      vault_category: "USCIS Notices",
      file_name: fileName,
      mime_type: "application/pdf",
      file_size_bytes: packetBytes.length,
      storage_bucket: VAULT_BUCKET,
      storage_path: storagePath,
      storage_encrypted: true,
      uploaded_by: caller.accountId,
      uploaded_by_role: callerRole || "preparer",
      review_status: "uploaded",
    })
    .select("id")
    .single();
  if (docError || !docRow) {
    // No orphan file: the storage object goes away with the failed row.
    await supabase.storage.from(VAULT_BUCKET).remove([storagePath]);
    return NextResponse.json(
      { error: "Packet was assembled but could not be recorded in the case documents — the stored copy was removed.", detail: docError?.message },
      { status: 502 }
    );
  }
  const documentId = String((docRow as { id: unknown }).id);

  const { data: signed } = await supabase.storage
    .from(VAULT_BUCKET)
    .createSignedUrl(storagePath, SIGNED_URL_SECONDS);

  try {
    await supabase.from("audit_log").insert({
      actor_id: caller.accountId,
      actor_role: callerRole,
      action: "packet_assembled",
      entity_type: "case",
      entity_id: caseId,
      case_id: caseId,
      detail: {
        status: "draft",
        formCode,
        edition: template.editionAsPrinted,
        pageCount,
        filledCount: fill.filled.length,
        unfilledCount: fill.unfilled.length,
        documentId,
        storagePath: `${VAULT_BUCKET}/${storagePath}`,
      },
    });
  } catch {
    // The delivered packet stands; logging is best-effort.
  }

  return NextResponse.json({
    status: "draft",
    draft: true,
    filed: false,
    message:
      "DRAFT packet assembled for PAPER filing — the preparer/attorney and the client review it, the client signs by hand, and it is mailed. Nothing has been filed with USCIS.",
    caseId,
    formCode,
    editionAsPrinted: template.editionAsPrinted,
    mappingVerifiedOn: template.mappingVerifiedOn,
    documentId,
    storagePath: `${VAULT_BUCKET}/${storagePath}`,
    signedUrl: signed?.signedUrl ?? null,
    signedUrlExpiresInSeconds: SIGNED_URL_SECONDS,
    pageCount,
    flattened: fill.flattened,
    filled: fill.filled,
    unfilled: fill.unfilled,
    coverage: mappingCoverage(mapping),
  });
}
