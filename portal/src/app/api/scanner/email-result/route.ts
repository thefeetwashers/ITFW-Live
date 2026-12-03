// POST /api/scanner/email-result — email the visitor their scanner result.
// (Dec 3, 2026, Phase 1.)
//
// Body: { email, firstName, answers, todayIso }.
//   1. The result is RECOMPUTED server-side from the answers
//      (src/lib/scanner.ts runScanner) — the client never dictates the
//      fee or the flags. Only verified figures can reach the email.
//   2. The email goes ONLY to the address in the body, via AWS SES
//      (src/lib/email.ts). When SES is not configured the route returns
//      501/not_configured and never claims the email was sent.
//   3. Rate-limited like other public intake (10/minute per IP).
//
// No DOB, A-Number, SSN or passport number is ever in the subject line
// (or the body) — the scanner never asks for them. No money amounts in
// the subject line. No 48-hour reminder is scheduled here — that needs
// a small scheduled job, which is a follow-up, not part of this build.
import { NextResponse } from "next/server";
import { runScanner, scannerResultEmailText, SCANNER_APPLICATION_LABELS, type ScannerAnswers } from "@/lib/scanner";
import { isEmailConfigured, sendEmail } from "@/lib/email";
import {
  checkRateLimit,
  PUBLIC_INTAKE_LIMIT,
  rateLimitKey,
  rateLimitResponse,
} from "@/lib/rateLimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(req: Request) {
  const limited = checkRateLimit(
    rateLimitKey("scanner-email", req),
    PUBLIC_INTAKE_LIMIT.limit,
    PUBLIC_INTAKE_LIMIT.windowMs
  );
  if (!limited.allowed) {
    return rateLimitResponse(limited.retryAfterSeconds, "scanner result emails");
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }

  const email = typeof body.email === "string" ? body.email.trim() : "";
  if (!EMAIL_RE.test(email)) {
    return NextResponse.json({ error: "A valid email address is required. No email was sent." }, { status: 400 });
  }
  const firstName = typeof body.firstName === "string" && body.firstName.trim() ? body.firstName.trim().slice(0, 80) : "there";
  const answers = body.answers as ScannerAnswers | null;
  if (!answers || typeof answers !== "object" || !SCANNER_APPLICATION_LABELS[answers.applicationType]) {
    return NextResponse.json({ error: "Scanner answers are missing or not recognised. No email was sent." }, { status: 400 });
  }
  const todayIso = typeof body.todayIso === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.todayIso)
    ? body.todayIso
    : new Date().toISOString().slice(0, 10);

  const result = runScanner(answers, todayIso);
  const text = scannerResultEmailText({
    firstName,
    result,
    applicationLabel: SCANNER_APPLICATION_LABELS[answers.applicationType],
  });

  if (!isEmailConfigured()) {
    return NextResponse.json(
      { error: "Email sending is not connected (AWS SES not configured). No email was sent.", notConfigured: true },
      { status: 501 }
    );
  }

  const sent = await sendEmail({
    to: email,
    subject: "Your USCIS Readiness Report (ESTIMATE) — Immigration with NIPTEI",
    text,
  });
  if (!sent.ok) {
    return NextResponse.json({ error: sent.error }, { status: 502 });
  }
  return NextResponse.json({ ok: true, messageId: sent.messageId });
}
