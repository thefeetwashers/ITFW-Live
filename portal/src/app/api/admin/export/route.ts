// GET /api/admin/export — Owner Data Export (Expert Additions
// Item 4, Dec 12, 2026): "your file is yours," applied upward.
//
//   ?format=json            -> ONE JSON document: every section,
//                              with generated_at + the Two-House
//                              scope note (src/lib/ownerExport.ts).
//   ?format=csv&section=<n> -> that section's CSV as an attachment
//                              the browser saves. One response can
//                              honestly carry one file, so the
//                              Owner landing links each section.
//
// Gate: requireOwner via the lib (role 'admin' OR the founder's own
// account id), resolved the /api/me way — a role in the request is
// never trusted. 401/403/501 fail closed like its siblings.
//
// Scoping (Two-House Law): Main House records in full; tenant shops
// as frames only (counts by status + frame fields) — tenant case
// contents are never exported. Accounts use safe columns only.
// Filing Desk cases export as Main House records; while migration
// 0062 is unapplied that section honestly reports itself not
// available inside the export instead of failing.
//
// EVERY successful export writes one audit_log row (action
// "owner_data_export"; detail = format, section, row counts, scope
// only — never row contents), best-effort via lib/auditLog.ts.
import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  resolveAdminCaller,
  type AdminClient,
} from "@/lib/adminVerifications";
import {
  buildOwnerExport,
  buildOwnerExportSection,
  isExportSection,
  sectionToCsv,
  EXPORT_SECTIONS,
} from "@/lib/ownerExport";
import { writeAuditLog } from "@/lib/auditLog";

export const runtime = "nodejs";

function serviceClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export async function GET(req: Request) {
  const caller = await resolveAdminCaller(req);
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
          "Supabase is not connected, so the export cannot be read. Nothing is shown.",
      },
      { status: 501 }
    );
  }
  const adminClient = admin as unknown as AdminClient;
  const owner = { accountId: caller.accountId, role: caller.role };
  const url = new URL(req.url);
  const format = (url.searchParams.get("format") ?? "json").toLowerCase();

  if (format === "csv") {
    const sectionParam = url.searchParams.get("section");
    if (!isExportSection(sectionParam)) {
      return NextResponse.json(
        {
          ok: false,
          error: `section is required for CSV and must be one of: ${EXPORT_SECTIONS.join(", ")}.`,
        },
        { status: 400 }
      );
    }
    const result = await buildOwnerExportSection(adminClient, owner, sectionParam);
    if (!result.section) {
      return NextResponse.json(
        { ok: false, error: result.error ?? "The export could not be read." },
        { status: result.status }
      );
    }
    await writeAuditLog(admin, {
      actorId: caller.accountId,
      action: "owner_data_export",
      entityType: "owner_export",
      entityId: caller.accountId,
      detail: {
        format: "csv",
        section: sectionParam,
        rows: result.section.rows.length,
        available: result.section.available,
      },
    });
    const filename = `niptei-owner-export-${sectionParam}.csv`;
    return new NextResponse(sectionToCsv(result.section), {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  }

  if (format !== "json") {
    return NextResponse.json(
      { ok: false, error: "format must be 'json' or 'csv'." },
      { status: 400 }
    );
  }

  const result = await buildOwnerExport(adminClient, owner);
  if (result.status !== 200) {
    return NextResponse.json(result.body, { status: result.status });
  }
  const counts = (result.body.row_counts ?? {}) as Record<string, number>;
  const detail: Record<string, string | number | boolean | null> = { format: "json", section: "all" };
  let total = 0;
  for (const name of EXPORT_SECTIONS) {
    const n = typeof counts[name] === "number" ? counts[name] : 0;
    detail[`rows_${name}`] = n;
    total += n;
  }
  detail.rows_total = total;
  await writeAuditLog(admin, {
    actorId: caller.accountId,
    action: "owner_data_export",
    entityType: "owner_export",
    entityId: caller.accountId,
    detail,
  });
  return NextResponse.json(result.body, { status: 200 });
}
