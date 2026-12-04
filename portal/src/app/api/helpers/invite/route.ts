// POST /api/helpers/invite — the case CLIENT invites a trusted
// helper. GET /api/helpers/invite?token= — public invite summary
// for the accept page (token only; no code, no case id, no email).
//
// Invite flow (Dec 3, 2026 — family helper access, migration 0049):
// the client invites by name + email; the server creates a
// family_invites row (role 'helper', 7-day expiry, 6-digit code)
// and a case_family_members row (relationship 'Helper',
// can_view_invoices + can_view_messages forced false — the
// database refuses anything else). The helper gets an SES email
// with the accept link; the 6-digit code is shown to the CLIENT
// once in the response, to share verbally with the helper — it is
// NEVER emailed (the co-sponsor invite pattern, src/lib/invites.ts).
//
// Responses: 201 invite created; 400 invalid input; 401 not signed
// in; 403 not the case client; 409 email already helping this case;
// 501 Supabase not configured; 502 a write failed. The invite is
// still created when SES is unconfigured — emailSent: false says so
// honestly, and the client shares the link + code verbally.
// No DOB / A-Number / SSN / passport number is read, logged, or
// returned anywhere in this route.
import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { resolveDiyCaller } from "@/lib/diy";
import { sendEmail } from "@/lib/email";
import { writeAuditLog } from "@/lib/auditLog";
import { generateInviteCode } from "@/lib/invites";
import {
  HELPER_INVITE_TTL_DAYS,
  helperAcceptLink,
  helperInviteEmailSubject,
  helperInviteEmailText,
  validateHelperInvite,
} from "@/lib/helperAccess";

export const runtime = "nodejs";

type Row = Record<string, unknown>;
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

function firstName(fullName: string): string {
  const first = fullName.trim().split(/\s+/)[0] ?? "";
  return first || "there";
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
      { ok: false, error: "Supabase is not configured, so no helper can be invited right now." },
      { status: 501 }
    );
  }
  let body: unknown = null;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invite details are missing." },
      { status: 400 }
    );
  }
  const validated = validateHelperInvite(body);
  if (!validated.ok) {
    return NextResponse.json(
      { ok: false, error: validated.error },
      { status: 400 }
    );
  }
  const input = validated.value;

  // Only the client on the case can invite a helper to it.
  const { data: caseRow, error: caseError } = await admin
    .from("cases")
    .select("id, client_id, forms")
    .eq("id", input.caseId)
    .maybeSingle();
  if (caseError || !caseRow) {
    return NextResponse.json(
      { ok: false, error: "That case could not be found." },
      { status: 404 }
    );
  }
  if (str((caseRow as Row).client_id) !== caller.accountId) {
    return NextResponse.json(
      { ok: false, error: "Only the client on the case can invite a helper to it." },
      { status: 403 }
    );
  }
  const caseForms = strArr((caseRow as Row).forms);

  // One active helper row per email per case — no duplicate invites.
  const { data: existing } = await admin
    .from("case_family_members")
    .select("id")
    .eq("case_id", input.caseId)
    .eq("relationship", "Helper")
    .eq("email", input.helperEmail)
    .is("revoked_at", null)
    .maybeSingle();
  if (existing) {
    return NextResponse.json(
      { ok: false, error: "This email is already helping with this case." },
      { status: 409 }
    );
  }

  const token = crypto.randomUUID();
  const code = generateInviteCode();
  const expiresAt = new Date(
    Date.now() + HELPER_INVITE_TTL_DAYS * 24 * 60 * 60 * 1000
  ).toISOString();

  const { data: inviteRow, error: inviteError } = await admin
    .from("family_invites")
    .insert({
      case_id: input.caseId,
      invited_by: caller.accountId,
      role: "helper",
      invite_code: code,
      invite_token: token,
      expires_at: expiresAt,
    })
    .select("id")
    .single();
  if (inviteError || !inviteRow) {
    return NextResponse.json(
      { ok: false, error: "The helper invite could not be created." },
      { status: 502 }
    );
  }
  const inviteId = str((inviteRow as Row).id);

  const { data: memberRow, error: memberError } = await admin
    .from("case_family_members")
    .insert({
      case_id: input.caseId,
      invite_id: inviteId,
      full_name: input.helperName,
      relationship: "Helper",
      email: input.helperEmail,
      phone: input.helperPhone,
      can_view_status: true,
      can_upload_docs: input.canUploadDocs,
      // Forced false — migration 0049 refuses anything else.
      can_view_invoices: false,
      can_view_messages: false,
      invite_token: token,
    })
    .select("id")
    .single();
  if (memberError || !memberRow) {
    // Roll the invite back so no orphan invite can be accepted.
    await admin.from("family_invites").delete().eq("id", inviteId);
    return NextResponse.json(
      { ok: false, error: "The helper invite could not be created." },
      { status: 502 }
    );
  }
  const memberId = str((memberRow as Row).id);

  // Inviter's first name for the email greeting (first name only).
  let inviterName = "Your client";
  const { data: inviterRow } = await admin
    .from("accounts")
    .select("full_name")
    .eq("id", caller.accountId)
    .maybeSingle();
  if (inviterRow) inviterName = firstName(str((inviterRow as Row).full_name));

  const acceptLink = helperAcceptLink(token);
  const emailResult = await sendEmail({
    to: input.helperEmail,
    subject: helperInviteEmailSubject(),
    text: helperInviteEmailText({
      helperFirstName: firstName(input.helperName),
      inviterFirstName: inviterName,
      caseForms: caseForms.join(", "),
      acceptLink,
      expiresAt,
    }),
  });

  await writeAuditLog(admin, {
    actorId: caller.accountId,
    action: "helper_invited",
    entityType: "case_family_members",
    entityId: memberId,
    caseId: input.caseId,
    detail: { viaHelper: true, emailSent: emailResult.ok },
  });

  return NextResponse.json(
    {
      ok: true,
      memberId,
      inviteId,
      // Shown to the CLIENT once, to share verbally with the
      // helper. It is never emailed and never stored in plain text
      // anywhere else (the stored copy is the invite_code column).
      code,
      acceptLink,
      expiresAt,
      emailSent: emailResult.ok,
      emailNote: emailResult.ok
        ? null
        : "Email is not connected right now, so no invite email was sent — share the link and the 6-digit code with your helper yourself.",
    },
    { status: 201 }
  );
}

export async function GET(req: Request) {
  const token = new URL(req.url).searchParams.get("token") ?? "";
  if (!token) {
    return NextResponse.json(
      { ok: false, error: "This invite link is not valid." },
      { status: 400 }
    );
  }
  const admin = serviceClient();
  if (!admin) {
    return NextResponse.json(
      { ok: false, error: "Supabase is not configured, so this invite cannot be checked right now." },
      { status: 501 }
    );
  }
  const { data: inviteRow, error: inviteError } = await admin
    .from("family_invites")
    .select("id, case_id, role, expires_at, used_at")
    .eq("invite_token", token)
    .eq("role", "helper")
    .maybeSingle();
  if (inviteError || !inviteRow) {
    return NextResponse.json(
      { ok: false, error: "This invite link is not valid." },
      { status: 404 }
    );
  }
  const invite = inviteRow as Row;
  const { data: memberRow } = await admin
    .from("case_family_members")
    .select("full_name, accepted_at, revoked_at")
    .eq("invite_id", str(invite.id))
    .maybeSingle();
  const { data: caseRow } = await admin
    .from("cases")
    .select("forms, client_id")
    .eq("id", str(invite.case_id))
    .maybeSingle();
  let inviterFirstName = "Your client";
  if (caseRow) {
    const { data: inviterRow } = await admin
      .from("accounts")
      .select("full_name")
      .eq("id", str((caseRow as Row).client_id))
      .maybeSingle();
    if (inviterRow) {
      inviterFirstName = firstName(str((inviterRow as Row).full_name));
    }
  }
  const member = (memberRow ?? {}) as Row;
  return NextResponse.json({
    ok: true,
    helperName: str(member.full_name),
    caseForms: caseRow ? strArr((caseRow as Row).forms) : [],
    inviterFirstName,
    expiresAt: str(invite.expires_at),
    used: invite.used_at !== null,
    accepted: member.accepted_at !== null && member.accepted_at !== undefined,
    revoked: member.revoked_at !== null && member.revoked_at !== undefined,
  });
}
