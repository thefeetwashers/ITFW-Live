// POST /api/documents/upload — the REAL vault upload endpoint.
//
// Honest state before this route (Dec 3, 2026): the portal had NO
// server-side upload endpoint at all. GuestInviteCard says so
// itself ("Guest upload needs a server-side endpoint and is not
// live yet") and FamilyPortalView records filenames locally only.
// Clients, family members and helpers therefore had no real way to
// put a document into the vault. This route is that endpoint, and
// the helper upload flows through it — it is not a second upload
// system for helpers.
//
// WHO MAY UPLOAD (verified in code, from the Bearer token — a
// client-supplied id is never trusted):
//   * the client on the case;
//   * the assigned provider on the case;
//   * an admin / founder;
//   * a family member or helper linked to the case (accepted, not
//     revoked) whose member row has can_upload_docs true.
// A helper whose uploads were turned off at invite time, a revoked
// helper, or anyone else gets 403. A helper upload is audit-logged
// as helper_document_uploaded.
//
// WHAT IS STORED: the file goes to the private `vault` bucket at
// cases/<caseId>/<uuid>-<sanitised name>, and a `documents` row is
// inserted (review_status 'uploaded' — the preparer reviews it;
// nothing is auto-accepted). Only JPEG / PNG / PDF, max 10 MB.
// The storage path is server-generated; the original filename is
// sanitised (no path characters, max 120 chars) and never used as
// a path. If the row insert fails after the storage upload, the
// object is deleted again so no orphan file is left behind.
//
// Request: multipart form — file (required), caseId (required),
// vaultCategory (required, one of the vault_category enum),
// inboxItemId (optional — must be a missing_document item on this
// case; it is LINKED only, never auto-completed: the preparer
// marks it complete on review).
//
// Responses: 201 { ok, documentId, fileName, reviewStatus }; 400
// bad input / bad file; 401 not signed in; 403 not allowed to
// upload to this case; 404 case not found; 413 file too large;
// 501 Supabase not configured; 502 a write failed.
// No DOB / A-Number / SSN / passport number is read, logged, or
// returned anywhere in this route.
import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { resolveDiyCaller } from "@/lib/diy";
import { writeAuditLog } from "@/lib/auditLog";
import { helperMemberForCase } from "@/lib/helperAccess";
import { sanitizeFileName } from "@/lib/fileNames";
import {
  buildVaUploadReceipt,
  dispatchVaCaseNotice,
} from "@/lib/virtualAssistant";
import type { LanguageCode } from "@/lib/i18n";

export const runtime = "nodejs";

const VAULT_BUCKET = "vault";
const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB
const ALLOWED_MIME = ["image/jpeg", "image/png", "application/pdf"] as const;
const VAULT_CATEGORIES = [
  "Identity",
  "Relationship Proof",
  "Financial/Tax",
  "Medical/Police",
  "USCIS Notices",
] as const;

type Row = Record<string, unknown>;
const str = (v: unknown): string => (typeof v === "string" ? v : "");

function serviceClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export async function POST(req: Request) {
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
      { ok: false, error: "Supabase is not configured, so no document can be uploaded right now." },
      { status: 501 }
    );
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json(
      { ok: false, error: "No file was sent." },
      { status: 400 }
    );
  }
  const caseId = str(form.get("caseId")).trim();
  const vaultCategory = str(form.get("vaultCategory")).trim();
  const inboxItemId = str(form.get("inboxItemId")).trim() || null;
  const file = form.get("file");
  if (!caseId) {
    return NextResponse.json(
      { ok: false, error: "Choose a case to upload to." },
      { status: 400 }
    );
  }
  if (!(VAULT_CATEGORIES as readonly string[]).includes(vaultCategory)) {
    return NextResponse.json(
      { ok: false, error: "Choose a document category." },
      { status: 400 }
    );
  }
  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json(
      { ok: false, error: "Choose a file to upload." },
      { status: 400 }
    );
  }
  if (!ALLOWED_MIME.includes(file.type as (typeof ALLOWED_MIME)[number])) {
    return NextResponse.json(
      { ok: false, error: "Only JPG, PNG, or PDF files can be uploaded." },
      { status: 400 }
    );
  }
  if (file.size > MAX_FILE_BYTES) {
    return NextResponse.json(
      { ok: false, error: "That file is larger than 10 MB." },
      { status: 413 }
    );
  }

  const { data: caseRow, error: caseError } = await admin
    .from("cases")
    .select("id, client_id, assigned_provider_id, form_code, package_name")
    .eq("id", caseId)
    .maybeSingle();
  if (caseError || !caseRow) {
    return NextResponse.json(
      { ok: false, error: "That case could not be found." },
      { status: 404 }
    );
  }
  const c = caseRow as Row;
  const { data: accountRow } = await admin
    .from("accounts")
    .select("role")
    .eq("id", caller.accountId)
    .maybeSingle();
  const accountRole = accountRow ? str((accountRow as Row).role) : "";
  const isAdmin = ["admin", "founder"].includes(accountRole);
  const isClient = str(c.client_id) === caller.accountId;
  const isProvider = str(c.assigned_provider_id) === caller.accountId;

  let viaHelper = false;
  let mayUpload = isClient || isProvider || isAdmin;
  if (!mayUpload) {
    // Family member / helper: the linked member row decides.
    const { data: memberRow } = await admin
      .from("case_family_members")
      .select("id, relationship, can_upload_docs, accepted_at, revoked_at")
      .eq("case_id", caseId)
      .eq("account_id", caller.accountId)
      .not("accepted_at", "is", null)
      .is("revoked_at", null)
      .maybeSingle();
    if (memberRow && (memberRow as Row).can_upload_docs === true) {
      mayUpload = true;
      viaHelper = str((memberRow as Row).relationship) === "Helper";
      // Belt-and-braces: the helperAccess check agrees (active +
      // uploads granted) before any write happens.
      const helper = await helperMemberForCase(admin, caller.accountId, caseId);
      if (viaHelper && !helper) mayUpload = false;
    }
  }
  if (!mayUpload) {
    return NextResponse.json(
      { ok: false, error: "You are not allowed to upload documents to this case." },
      { status: 403 }
    );
  }

  // Optional missing-document link: it must be a missing_document
  // item on THIS case. It is linked only — the preparer marks it
  // complete on review; an upload never auto-completes it.
  if (inboxItemId) {
    const { data: itemRow } = await admin
      .from("inbox_items")
      .select("id, case_id, type, status")
      .eq("id", inboxItemId)
      .maybeSingle();
    const item = (itemRow ?? {}) as Row;
    if (
      !itemRow ||
      str(item.case_id) !== caseId ||
      str(item.type) !== "missing_document" ||
      str(item.status) !== "missing"
    ) {
      return NextResponse.json(
        { ok: false, error: "That missing-document item does not belong to this case." },
        { status: 400 }
      );
    }
  }

  const fileName = sanitizeFileName(file.name || "document");
  const storagePath = `cases/${caseId}/${crypto.randomUUID()}-${fileName}`;
  const bytes = new Uint8Array(await file.arrayBuffer());
  const { error: uploadError } = await admin.storage
    .from(VAULT_BUCKET)
    .upload(storagePath, bytes, {
      contentType: file.type,
      upsert: false,
    });
  if (uploadError) {
    return NextResponse.json(
      { ok: false, error: "That file could not be stored right now." },
      { status: 502 }
    );
  }

  const { data: docRow, error: docError } = await admin
    .from("documents")
    .insert({
      case_id: caseId,
      client_id: str(c.client_id),
      inbox_item_id: inboxItemId,
      vault_category: vaultCategory,
      file_name: fileName,
      mime_type: file.type,
      file_size_bytes: file.size,
      storage_bucket: VAULT_BUCKET,
      storage_path: storagePath,
      storage_encrypted: true,
      uploaded_by: caller.accountId,
      uploaded_by_role: accountRole || "client",
      review_status: "uploaded",
    })
    .select("id")
    .single();
  if (docError || !docRow) {
    // No orphan file: the storage object goes away with the row.
    await admin.storage.from(VAULT_BUCKET).remove([storagePath]);
    return NextResponse.json(
      { ok: false, error: "That file could not be saved right now." },
      { status: 502 }
    );
  }
  const documentId = str((docRow as Row).id);

  await writeAuditLog(admin, {
    actorId: caller.accountId,
    action: viaHelper ? "helper_document_uploaded" : "document_uploaded",
    entityType: "document",
    entityId: documentId,
    caseId,
    detail: { viaHelper, vaultCategory },
  });

  // VA hook — upload-received acknowledgment (Office Assistant,
  // automation "upload_received"). Only a client-side upload earns
  // a receipt: the client themselves, or a family member / helper
  // uploading for them. A provider or admin uploading their own
  // file gets none. The dispatch rides the VA's gates (pause →
  // preference → suppression → SES) and records its honest state;
  // it is wrapped so an upload can NEVER fail because the
  // assistant hiccuped. No assigned provider → no thread sender of
  // record → no receipt (the upload's own audit row above stands).
  let vaNotice: string | null = null;
  const uploaderIsClientSide = isClient || (!isProvider && !isAdmin);
  const providerId = str(c.assigned_provider_id);
  if (uploaderIsClientSide && providerId) {
    try {
      const { data: clientRow } = await admin
        .from("accounts")
        .select("full_name, email, preferred_language, notification_preference")
        .eq("id", str(c.client_id))
        .maybeSingle();
      const { data: providerRow } = await admin
        .from("accounts")
        .select("role")
        .eq("id", providerId)
        .maybeSingle();
      const client = (clientRow ?? {}) as Row;
      const providerRole = providerRow ? str((providerRow as Row).role) : "";
      const senderRole =
        providerRole === "attorney"
          ? "attorney"
          : providerRole === "nonprofit"
            ? "nonprofit"
            : providerRole === "admin"
              ? "admin"
              : "preparer";
      const rawLang = str(client.preferred_language) || "en";
      const language = (["en", "es", "ht"].includes(rawLang) ? rawLang : "en") as LanguageCode;
      const firstName = (str(client.full_name).split(" ")[0] || "").trim();
      const receipt = buildVaUploadReceipt({
        firstName,
        formLabel: str(c.form_code) || str(c.package_name) || "your case",
        language,
      });
      if (receipt) {
        const result = await dispatchVaCaseNotice(admin, {
          automationId: "upload_received",
          caseId,
          clientId: str(c.client_id),
          senderId: providerId,
          senderRole,
          subject: receipt.subject,
          body: receipt.body,
          language,
          clientEmail: str(client.email) || null,
          clientPreference: str(client.notification_preference) || "all",
        });
        vaNotice = result.state;
      }
    } catch {
      // The upload already succeeded; the receipt is best-effort
      // and its absence is never the client's problem.
      vaNotice = null;
    }
  }

  return NextResponse.json(
    {
      ok: true,
      documentId,
      fileName,
      reviewStatus: "uploaded",
      note: "Saved. Your preparer reviews it before it counts as accepted.",
      ...(vaNotice ? { vaNotice } : {}),
    },
    { status: 201 }
  );
}
