// Smoke test for the case-status sync + one-click drafted emails
// (src/lib/caseStatusSync.ts, src/lib/draftedEmails.ts).
//
// Code-level only, FAKE data only — no real email is ever sent, no DB
// is touched, no network call is made except the SES guard check (which
// makes NO call when the env vars are missing). Run with:
//   npx -y tsx scripts/smoke-status-sync.ts
//
// Asserts:
//   1. Status write links to the right client case: the plan targets
//      the same case id for the case update, the lifecycle row and the
//      in-app message, and the message recipient is the case's
//      client_id — not the professional, not another case.
//   2. Email is NOT sent when SES is unconfigured: sendEmail returns
//      email_not_configured and attempts no network call; the sync
//      would record the email as not_configured, never as sent.
//   3. No DOB / A-Number / SSN appears in the generated subject line:
//      the subject is built from the form label only, and the
//      sensitive-identifier guard flags text that contains them (the
//      route rejects such payloads with 400).
//   4. Draft rendering: first name only in the greeting, form and
//      missing items filled in, RFE needs a deadline + attorney-review
//      label, and the single-item general request reuses the existing
//      7-language nudge.
//   5. Status source labelling (Dec 3, 2026 — USCIS sandbox build):
//      resolveStatusSource defaults to manual_entry, accepts a sandbox
//      label in sandbox env, refuses a production label until
//      USCIS_ENV=production, refuses unknown labels; the sandbox email
//      body names the sandbox (mock) source, never a live lookup.
//
// This script is excluded from tsc (see tsconfig.json "exclude").
import assert from "node:assert";

process.env.AWS_ACCESS_KEY_ID = "";
process.env.AWS_SECRET_ACCESS_KEY = "";
process.env.AWS_SES_REGION = "";
process.env.EMAIL_FROM = "";

import * as email from "../src/lib/email";
import {
  buildStatusEmailBody,
  buildStatusSubject,
  containsSensitiveIdentifier,
  firstNameOf,
  lifecycleStageForCaseStatus,
  planCaseStatusSync,
  resolveStatusPair,
  resolveStatusSource,
  statusSourceColumn,
} from "../src/lib/caseStatusSync";
import { ATTORNEY_REVIEW_LABEL, renderDraft } from "../src/lib/draftedEmails";
import { POST as draftEmailPost } from "../src/app/api/case-status/draft-email/route";

async function main() {
  let passed = 0;
  function check(name: string, cond: boolean) {
    assert.ok(cond, name);
    passed += 1;
    console.log(`PASS ${name}`);
  }

  const CASE_ID = "11111111-1111-4111-8111-111111111111";
  const CLIENT_ID = "22222222-2222-4222-8222-222222222222";
  const PROFESSIONAL_ID = "33333333-3333-4333-8333-333333333333";

  // 1. Status write links to the right client case.
  const plan = planCaseStatusSync(
    {
      caseId: CASE_ID,
      lifecycleStage: 5,
      stage5SubStage: "5A",
      statusText: "USCIS received your packet. Your receipt number is below.",
      receiptNumber: "IOE1234567890",
      formCode: "I-130",
      changedBy: PROFESSIONAL_ID,
    },
    { id: CASE_ID, client_id: CLIENT_ID, forms: ["I-130"], status: "in_preparation" }
  );
  check("plan: case update targets the same case id", plan.caseUpdate.id === CASE_ID);
  check("plan: lifecycle row carries the same case id", plan.lifecycleInsert.case_id === CASE_ID);
  check("plan: lifecycle stage is 5", plan.lifecycleInsert.stage === 5);
  check("plan: lifecycle sub-stage is 5A", plan.lifecycleInsert.sub_stage === "5A");
  check("plan: in-app message targets the same case id", plan.message.case_id === CASE_ID);
  check("plan: in-app message recipient is the case client_id", plan.message.recipient_id === CLIENT_ID);
  check("plan: in-app message recipient is NOT the professional", plan.message.recipient_id !== PROFESSIONAL_ID);
  check("plan: receipt write is flagged", plan.receiptWrites === true);
  check("plan: case status derived from stage 5 is filed", plan.caseUpdate.status === "filed");

  const pair = resolveStatusPair({ caseStatus: "rfe" });
  check("resolve: explicit rfe maps to lifecycle stage 5", pair.lifecycleStage === 5 && pair.caseStatus === "rfe");
  check("resolve: approved maps to stage 6", lifecycleStageForCaseStatus("approved") === 6);
  check("firstNameOf returns first name only", firstNameOf("Ana Maria Lopez") === "Ana");

  // 2. Email is NOT sent when SES is unconfigured.
  check("SES not configured with keys missing", email.isEmailConfigured() === false);
  const missing = await email.sendEmail({
    to: "test@example.com",
    subject: buildStatusSubject("I-130"),
    text: "smoke test — no email should be sent",
  });
  check("missing SES env -> email_not_configured", !missing.ok && missing.code === "email_not_configured");
  check("missing SES env lists both missing vars", email.missingEmailEnvs().length === 2);

  // 3. No DOB / A-Number / SSN in the generated subject line.
  const nasty =
    "Your DOB 01/02/1990 and A123456789 and SSN 123-45-6789 are on file.";
  check("guard flags A-Number / SSN text", containsSensitiveIdentifier(nasty) === true);
  check("guard passes clean text", containsSensitiveIdentifier("USCIS received your packet.") === false);
  const subject = buildStatusSubject("I-130");
  check("subject contains the form label", subject.includes("I-130"));
  check("subject has no DOB value", !subject.includes("01/02/1990"));
  check("subject has no A-Number", !subject.includes("A123456789"));
  check("subject has no SSN", !subject.includes("123-45-6789"));
  check("plan email subject is clean too", !plan.emailSubject.includes("A123456789") && !plan.emailSubject.includes("123-45-6789"));
  const body = buildStatusEmailBody({
    firstName: "Ana",
    formLabel: "I-130",
    statusText: "USCIS received your packet.",
    receiptNumber: "IOE1234567890",
  });
  check("body greets by first name only", body.includes("Hello Ana,"));
  check("body labels the receipt as manually entered", body.includes("manually entered"));
  check("body says it is not a live USCIS lookup", body.includes("not a live USCIS lookup"));

  // 4. Draft rendering.
  const birth = renderDraft("missing_birth_certificate", {
    firstName: "Ana Maria Lopez",
    form: "I-130",
  });
  check("birth-cert draft renders", birth.draft !== null && !birth.error);
  check(
    "birth-cert draft greets by first name only",
    (birth.draft?.body ?? "").includes("Hello Ana,") && !(birth.draft?.body ?? "").includes("Ana Maria")
  );
  check("birth-cert draft names the missing item", (birth.draft?.body ?? "").includes("Birth certificate"));
  check("birth-cert draft subject names the form", (birth.draft?.subject ?? "").includes("I-130"));
  check("birth-cert draft is English only — translation pending", birth.draft?.translationNote === "English only — translation pending");
  check("birth-cert draft needs no attorney review", birth.draft?.needsAttorneyReview === false);

  const rfeNoDeadline = renderDraft("rfe_deadline_reminder", {
    firstName: "Ana",
    form: "I-485",
  });
  check("RFE draft without a deadline is refused", rfeNoDeadline.draft === null && (rfeNoDeadline.error ?? "").includes("deadline"));
  const rfe = renderDraft("rfe_deadline_reminder", {
    firstName: "Ana",
    form: "I-485",
    deadline: "December 20, 2026",
    missingItems: ["A clearer copy of your birth certificate"],
  });
  check("RFE draft renders with a deadline", rfe.draft !== null && !rfe.error);
  check("RFE draft carries the attorney-review label", rfe.draft?.attorneyReviewLabel === ATTORNEY_REVIEW_LABEL);
  check("RFE draft states the deadline", (rfe.draft?.body ?? "").includes("December 20, 2026"));

  const generalEs = renderDraft(
    "general_document_request",
    { firstName: "Ana", form: "I-130", missingItems: ["Birth certificate"] },
    "es"
  );
  check(
    "single-item general request reuses the 7-language nudge (es)",
    generalEs.draft?.translationStatus === "seven_languages" &&
      (generalEs.draft?.subject ?? "").includes("Todavía falta")
  );
  const generalMulti = renderDraft("general_document_request", {
    firstName: "Ana",
    form: "I-130",
    missingItems: ["Birth certificate", "Passport bio page"],
  });
  check(
    "multi-item general request is English only — translation pending",
    generalMulti.draft?.translationStatus === "en_only_pending"
  );
  const unknown = renderDraft("no_such_template", { firstName: "Ana" });
  check("unknown template is refused", unknown.draft === null && (unknown.error ?? "").includes("Unknown template"));

  // 5. Status source labelling (Dec 3, 2026 — USCIS sandbox build).
  check(
    "source defaults to manual_entry",
    resolveStatusSource(undefined, "sandbox").ok === true &&
      (resolveStatusSource(undefined, "sandbox").ok === true
        ? (resolveStatusSource(undefined, "sandbox") as { ok: true; source: string }).source
        : "") === "manual_entry"
  );
  const sandboxSource = resolveStatusSource("uscis_sandbox", "sandbox");
  check(
    "sandbox label accepted in sandbox env",
    sandboxSource.ok === true &&
      (sandboxSource.ok ? sandboxSource.source : "") === "uscis_sandbox"
  );
  check(
    "production label refused in sandbox env",
    resolveStatusSource("uscis_production", "sandbox").ok === false
  );
  const prodSource = resolveStatusSource("uscis_production", "production");
  check(
    "production label accepted in production env",
    prodSource.ok === true && (prodSource.ok ? prodSource.source : "") === "uscis_production"
  );
  check(
    "unknown label refused",
    resolveStatusSource("live_uscis", "sandbox").ok === false
  );
  check(
    "manual maps to the 'manual' column value",
    statusSourceColumn("manual_entry") === "manual"
  );
  check(
    "sandbox maps to the 'uscis_sandbox' column value",
    statusSourceColumn("uscis_sandbox") === "uscis_sandbox"
  );
  const sandboxBody = buildStatusEmailBody({
    firstName: "Ana",
    formLabel: "I-130",
    statusText: "Case Approval Was Affirmed",
    receiptNumber: "EAC9999103402",
    statusSource: "uscis_sandbox",
  });
  check(
    "sandbox email body names the sandbox (mock) source",
    sandboxBody.includes("USCIS sandbox test system") && sandboxBody.includes("not a live USCIS lookup")
  );
  check(
    "sandbox email body never claims a live lookup",
    !sandboxBody.includes("checked live with USCIS")
  );
  const manualBody = buildStatusEmailBody({
    firstName: "Ana",
    formLabel: "I-130",
    statusText: "USCIS received your packet.",
    receiptNumber: "IOE1234567890",
  });
  check(
    "manual email body keeps the manual-entry label",
    manualBody.includes("manually entered by your preparer")
  );

  // 6. Draft-email auth hardening (Dec 3, 2026 — Item 6): the route
  // Bearer-verifies the caller FIRST and derives the sender from the
  // verified token; a professionalId in the body is ignored, and
  // participation (assigned provider, or admin/founder) is enforced.
  // Code-level only, FAKE env + FAKE ids — no DB is touched, no email
  // is sent. The no-token / forged-id calls fail at the token check,
  // before any database read; the invalid-token call fails at the
  // Supabase auth check against an unreachable local address (fast
  // connection-refused, no real network).
  console.log("draft-email auth");
  process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:1";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "fake-anon-key";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "fake-service-key";
  const DRAFT_BODY = {
    caseId: CASE_ID,
    templateId: "general_document_request",
    previewOnly: true,
  };
  {
    const res = await draftEmailPost(
      new Request("http://localhost/api/case-status/draft-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(DRAFT_BODY),
      })
    );
    check("draft-email with no token returns 401", res.status === 401);
    const data = (await res.json()) as { error?: string };
    check("draft-email 401 says sign in first", (data.error ?? "").includes("Sign in first"));
  }
  {
    // A forged professionalId in the body cannot send as another
    // professional: without a token the call still 401s before the
    // body is ever read as an identity.
    const res = await draftEmailPost(
      new Request("http://localhost/api/case-status/draft-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...DRAFT_BODY, professionalId: PROFESSIONAL_ID }),
      })
    );
    check("draft-email with a forged body professionalId and no token returns 401", res.status === 401);
  }
  {
    const res = await draftEmailPost(
      new Request("http://localhost/api/case-status/draft-email", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer invalid-token",
        },
        body: JSON.stringify(DRAFT_BODY),
      })
    );
    check("draft-email with an invalid token returns 401", res.status === 401);
  }
  {
    // Source checks: the route never reads body.professionalId, it
    // verifies the caller first, enforces participation via
    // myCasesScope + assigned_provider_id, and reads through the
    // service-role client (the anon-without-session blind read is gone).
    const { readFileSync } = await import("node:fs");
    const routeSrc = readFileSync(
      new URL("../src/app/api/case-status/draft-email/route.ts", import.meta.url),
      "utf8"
    );
    check("draft-email route never reads body.professionalId", !routeSrc.includes("body.professionalId"));
    check("draft-email route verifies the caller first", routeSrc.includes("resolveDiyCaller(req)"));
    check("draft-email route enforces participation via myCasesScope", routeSrc.includes("myCasesScope("));
    check("draft-email route checks assigned_provider_id", routeSrc.includes("assigned_provider_id"));
    check("draft-email route reads via the service-role client", routeSrc.includes("serviceClient()"));
    check("draft-email route derives the sender from the caller", routeSrc.includes("const professionalId = caller.accountId"));
    const actionsSrc = readFileSync(
      new URL("../src/components/nextstep/OneClickActions.tsx", import.meta.url),
      "utf8"
    );
    check(
      "OneClickActions sends a Bearer token for draft-email and status",
      (actionsSrc.match(/Authorization: `Bearer \$\{token\}`/g) ?? []).length >= 2
    );
    check(
      "OneClickActions never sends a professionalId in a request body",
      !actionsSrc.includes("professionalId,") && !actionsSrc.includes("professionalId:")
    );
    // Second caller (Dec 3, 2026, coordinator fix): the preparer
    // dashboard's CaseStatusSync sendDraft() also calls draft-email —
    // it must send the session Bearer token and never send a
    // professionalId, or the hardened route 401s it.
    const syncSrc = readFileSync(
      new URL("../src/components/preparer/CaseStatusSync.tsx", import.meta.url),
      "utf8"
    );
    const sendDraftSrc = syncSrc.slice(syncSrc.indexOf("async function sendDraft"));
    check(
      "CaseStatusSync sendDraft sends a Bearer <redacted>",
      sendDraftSrc.includes("Authorization: `Bearer ${token}`")
    );
    check(
      "CaseStatusSync sendDraft never sends a professionalId in the body",
      !sendDraftSrc.slice(0, 3000).includes("professionalId,")
    );
  }

  {
    // §7. CaseStatusSync mount (Dec 3, 2026): the panel was built
    // with the "Check live (sandbox)" button but imported by
    // NOTHING, so the button was unreachable in the UI — a live
    // test of the cf69b037 deployment found it on no tab. It must
    // be mounted on the preparer dashboard for the open assigned
    // case, and never for a case the session cannot see.
    const { readFileSync } = await import("node:fs");
    const dashSrc = readFileSync(
      new URL("../src/components/preparer/PreparerDashboard.tsx", import.meta.url),
      "utf8"
    );
    const panelSrc = readFileSync(
      new URL("../src/components/preparer/CaseStatusSync.tsx", import.meta.url),
      "utf8"
    );
    check(
      "preparer dashboard imports CaseStatusSync",
      dashSrc.includes('import CaseStatusSync from "@/components/preparer/CaseStatusSync"')
    );
    check(
      "panel is mounted for the open assigned case (real caseId, not an example id)",
      dashSrc.includes("<CaseStatusSync") && dashSrc.includes("caseId={openCaseId}")
    );
    check(
      "panel mount passes the client's name and first form for its labels",
      dashSrc.includes("clientFullName={openCase?.client?.fullName}") &&
        dashSrc.includes("formLabel={openCase?.forms[0]}")
    );
    const mountAt = dashSrc.indexOf("<CaseStatusSync");
    const mountSrc = dashSrc.slice(mountAt, mountAt + 400);
    check(
      "panel mount passes NO professionalId (the panel derives the sender from the session token)",
      mountAt >= 0 && !mountSrc.includes("professionalId")
    );
    check(
      "panel is NOT mounted for a signed-out / no-case session — an honest note shows instead",
      dashSrc.includes("No open case yet") &&
        dashSrc.includes("{openCaseId ? (") &&
        dashSrc.includes("<CaseStatusSync")
    );
    check(
      "open case stays null without a session token (no case can load for a guest)",
      dashSrc.includes("if (!token) return;") && dashSrc.includes("useState<string | null>(null)")
    );
    check(
      "panel still offers the sandbox check with its mock label",
      panelSrc.includes("Check live (sandbox)") &&
        panelSrc.includes("Sandbox — mock data from the USCIS test system")
    );
    check(
      "panel still saves a sandbox status with the uscis_sandbox label only",
      panelSrc.includes('statusSource: "uscis_sandbox"')
    );
    check(
      "panel still keeps its manual-entry behaviour (Save & Sync + draft-email)",
      panelSrc.includes("Save & Sync — send to client") &&
        panelSrc.includes("One-Click Drafted Email")
    );
  }

  console.log(`\n${passed}/${passed} assertions passed — no email was sent, no DB was touched.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
