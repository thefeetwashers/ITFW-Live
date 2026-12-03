// POST /api/google-connections/drive — save one vault document to
// the signed-in professional's own Google Drive (drive.file scope:
// only files this app creates). Body: { documentId }.
//
// The document must belong to a case the caller is assigned to, or
// have been uploaded by the caller — anything else is 403. The file
// is downloaded from the portal's vault storage and uploaded to
// Drive; the Drive file id + view link are stored on the documents
// row (migration 0040). A document already saved to Drive returns
// the stored file instead of uploading a duplicate. Sharing is
// never changed. When Google Drive is not connected, this returns
// 501 / not_configured — never a fake file id.
import { NextResponse } from "next/server";
import { resolveDiyCaller } from "@/lib/diy";
import {
  getBearerToken,
  getGoogleAccessToken,
  googleAuthenticatedClient,
  googleServiceClient,
  uploadGoogleDriveFile,
} from "@/lib/googleOAuth";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const caller = await resolveDiyCaller(req);
  if (!caller.ok) {
    return NextResponse.json({ error: caller.error }, { status: caller.status });
  }
  let body: { documentId?: unknown } = {};
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  const documentId = typeof body.documentId === "string" ? body.documentId : "";
  if (!documentId) {
    return NextResponse.json({ error: "documentId is required." }, { status: 400 });
  }
  const supabase = googleServiceClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Google Drive is not connected — Supabase is not connected. Nothing was uploaded." },
      { status: 501 }
    );
  }
  const { data: doc, error: docError } = await supabase
    .from("documents")
    .select("id, case_id, file_name, mime_type, storage_bucket, storage_path, uploaded_by, drive_file_id, drive_file_link")
    .eq("id", documentId)
    .maybeSingle();
  if (docError || !doc) {
    return NextResponse.json({ error: "That document was not found." }, { status: 404 });
  }
  const row = doc as {
    id: string;
    case_id: string;
    file_name: string;
    mime_type: string;
    storage_bucket: string;
    storage_path: string;
    uploaded_by: string;
    drive_file_id: string | null;
    drive_file_link: string | null;
  };
  // Ownership: the caller uploaded it, or is the case's assigned
  // professional. Anyone else gets 403 — never another user's file.
  let allowed = row.uploaded_by === caller.accountId;
  if (!allowed) {
    const { data: caseRow } = await supabase
      .from("cases")
      .select("assigned_provider_id")
      .eq("id", row.case_id)
      .maybeSingle();
    allowed =
      (caseRow as { assigned_provider_id?: string | null } | null)?.assigned_provider_id ===
      caller.accountId;
  }
  if (!allowed) {
    return NextResponse.json(
      { error: "That document is not yours to save to Drive." },
      { status: 403 }
    );
  }
  if (row.drive_file_id) {
    return NextResponse.json({
      ok: true,
      alreadySaved: true,
      driveFileId: row.drive_file_id,
      driveFileLink: row.drive_file_link,
      note: "This document is already saved to Google Drive — the stored file is returned, no duplicate was uploaded.",
    });
  }
  // The token rows are read AS THE CALLER (owner-only RLS
  // policy), so the Drive upload does not depend on the service
  // key (Dec 3, 2026 — same reason as the status read). The
  // document / case reads above stay on the service client: they
  // are cross-table reads, not the caller's own token rows.
  const token = await getGoogleAccessToken(
    caller.accountId,
    "drive",
    googleAuthenticatedClient(getBearerToken(req))
  );
  if (!token.ok) {
    return NextResponse.json(
      { error: token.error, code: token.code },
      { status: token.code === "not_configured" ? 501 : 403 }
    );
  }
  const { data: blob, error: dlError } = await supabase.storage
    .from(row.storage_bucket)
    .download(row.storage_path);
  if (dlError || !blob) {
    return NextResponse.json(
      { error: "The vault file could not be read. Nothing was uploaded to Drive." },
      { status: 502 }
    );
  }
  const bytes = new Uint8Array(await blob.arrayBuffer());
  try {
    const uploaded = await uploadGoogleDriveFile(token.accessToken, {
      fileName: row.file_name,
      mimeType: row.mime_type,
      bytes,
    });
    await supabase
      .from("documents")
      .update({ drive_file_id: uploaded.fileId, drive_file_link: uploaded.webViewLink })
      .eq("id", row.id);
    return NextResponse.json({
      ok: true,
      alreadySaved: false,
      driveFileId: uploaded.fileId,
      driveFileLink: uploaded.webViewLink,
      note: "Saved to your Google Drive.",
    });
  } catch {
    return NextResponse.json(
      { error: "Google Drive refused the upload — nothing was saved to Drive." },
      { status: 502 }
    );
  }
}
