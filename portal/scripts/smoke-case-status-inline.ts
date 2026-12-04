// Smoke test for the inline Case Status Online checker inside
// the dashboard (src/components/case-status/
// CaseStatusInlineChecker.tsx + mounts in RealCasesSection +
// PreparerDashboard) + the receipt-rule change in
// parseUscisReceipt (lib/nvc.ts: dashes omitted, asterisks
// allowed) + the sandbox-save payload helper
// (buildSandboxSavePayload, lib/caseStatusSync.ts).
//
// Code-level only, FAKE data only — no real USCIS API is ever
// called: every call goes through a stubbed fetchImpl returning a
// canned 503, and no live Supabase call is ever made. The
// component and the routes are checked by text (they use
// next/headers + Supabase clients, which cannot run outside
// Next.js). Run with:
//   npx -y tsx scripts/smoke-case-status-inline.ts
//
// Asserts:
//   1. Receipt validation (official USCIS wording, Dec 4, 2026):
//      dashes are stripped ("EAC-999-910-3402" -> EAC9999103402),
//      spaces are stripped, lower-case is normalised, asterisks
//      are allowed in the 10-character tail ("EAC99991*****" is
//      valid); a letter in the tail, an unknown prefix, a wrong
//      length, and an empty value are still rejected.
//   2. Masking: prefix + last 4 only — the middle digits never
//      render, including for an asterisk receipt.
//   3. Save payload: buildSandboxSavePayload returns the exact
//      POST /api/case-status body — caseId, the API's status text,
//      the normalised receipt, formCode when given, and
//      statusSource "uscis_sandbox" (never manual_entry, never
//      production); no stage is sent.
//   4. Sandbox 503 (the live state since Dec 3 evening, verified
//      Dec 4 ~6:25 AM): getCaseStatus with a stubbed 503 throws
//      UscisApiError with status 503 and the API's message
//      verbatim, the masked receipt only — and returns no status
//      at all (never a fake status).
//   5. Component: the exact USCIS framing ("Use this tool to
//      track the status of an immigration application, petition,
//      or request."), the exact receipt rules, the "Enter a
//      Receipt Number" field, the "Check Status" button disabled
//      until a receipt is entered, the check goes to the existing
//      GET /api/uscis/case-status (never the public route, never
//      USCIS directly), no external link is rendered anywhere,
//      the sandbox + mock labels are on the panel and on the
//      result, the result shows the masked receipt only, the save
//      button renders only when canSave is true and posts the
//      sandbox payload to POST /api/case-status, and the error is
//      rendered as-is with no "Saved" box on failure.
//   6. Mounts: the client case card (RealCasesSection) mounts the
//      panel per case with canSave for professionals only; the
//      preparer Command Center mounts it for the open assigned
//      case with canSave.
//   7. Route consent: GET /api/uscis/case-status Bearer-verifies
//      and returns 404 "Case not found" for a caller who does not
//      participate in the case (client / assigned provider / admin
//      only) — the professional check requires the client's
//      consent-by-assignment. No new route was created for the
//      checker: the component calls only the two existing routes.
//
// This script is excluded from tsc (see tsconfig.json "exclude").
import assert from "node:assert";
import * as fs from "node:fs";
import * as path from "node:path";

// Fake env first — the lib reads env at call time, never at import.
delete process.env.USCIS_CLIENT_ID;
delete process.env.USCIS_CLIENT_SECRET;
delete process.env.USCIS_API_BASE_URL;
delete process.env.USCIS_ENV;
delete process.env.USCIS_DEMO_ID;

process.env.USCIS_CLIENT_ID = "fake-client-id";
process.env.USCIS_CLIENT_SECRET = "fake-client-secret";
process.env.USCIS_API_BASE_URL = "https://api-int.uscis.gov";
process.env.USCIS_ENV = "sandbox";

import { parseUscisReceipt } from "../src/lib/nvc";
import {
  maskReceiptNumber,
  validateReceiptNumber,
} from "../src/lib/caseTracking";
import { buildSandboxSavePayload } from "../src/lib/caseStatusSync";
import { UscisApiError, getCaseStatus } from "../src/lib/uscis";

function fakeResponse(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as unknown as Response;
}

async function main() {
  let passed = 0;
  function check(name: string, cond: boolean) {
    assert.ok(cond, name);
    passed += 1;
    console.log(`PASS ${name}`);
  }

  // 1. Receipt validation — dashes stripped, asterisks allowed.
  const dashed = parseUscisReceipt("EAC-999-910-3402");
  check("dashes are stripped from the receipt", dashed.valid === true);
  check(
    "dashed receipt normalises to the 13-character number",
    dashed.normalized === "EAC9999103402"
  );
  check(
    "spaces are stripped from a pasted receipt",
    parseUscisReceipt("EAC 999 910 3402").valid === true
  );
  check(
    "lower-case + dashes normalise to upper-case",
    parseUscisReceipt("eac-999-910-3402").normalized === "EAC9999103402"
  );
  const starred = parseUscisReceipt("EAC99991*****");
  check("asterisks are allowed in the 10-character tail", starred.valid === true);
  check(
    "asterisk receipt keeps the asterisks as printed",
    starred.normalized === "EAC99991*****"
  );
  check(
    "dashes + asterisks together are accepted",
    parseUscisReceipt("EAC-99991-*****").valid === true
  );
  check(
    "a letter in the tail is still rejected",
    parseUscisReceipt("IOE092837465A").valid === false
  );
  check(
    "an unknown prefix is still rejected",
    parseUscisReceipt("XXX0928374651").valid === false
  );
  check("a short receipt is still rejected", parseUscisReceipt("IOE123").valid === false);
  check(
    "a 14-character receipt is still rejected",
    parseUscisReceipt("IOE09283746512").valid === false
  );
  check("an empty receipt is still rejected", parseUscisReceipt("").valid === false);
  check(
    "the route-level validator accepts a dashed receipt",
    validateReceiptNumber("EAC-999-910-3402").valid === true &&
      validateReceiptNumber("EAC-999-910-3402").normalized === "EAC9999103402"
  );

  // 2. Masking.
  check(
    "maskReceiptNumber shows prefix + last 4 only",
    maskReceiptNumber("EAC9999103402") === "EAC••••••3402"
  );
  check(
    "maskReceiptNumber never leaks the middle digits",
    !maskReceiptNumber("EAC9999103402").includes("999910")
  );
  check(
    "an asterisk receipt masks to prefix + last 4 (asterisks)",
    maskReceiptNumber("EAC99991*****") === "EAC••••••****"
  );

  // 3. Save payload — the exact POST /api/case-status body.
  const payload = buildSandboxSavePayload({
    caseId: "case-123",
    statusText: "Case Approval Was Affirmed",
    receiptNumber: "EAC9999103402",
    formCode: "I-130",
  });
  check(
    "save payload carries the case id",
    payload.caseId === "case-123"
  );
  check(
    "save payload carries the API status text",
    payload.statusText === "Case Approval Was Affirmed"
  );
  check(
    "save payload carries the normalised receipt",
    payload.receiptNumber === "EAC9999103402"
  );
  check("save payload carries the form code", payload.formCode === "I-130");
  check(
    "save payload labels the source uscis_sandbox",
    payload.statusSource === "uscis_sandbox"
  );
  check(
    "save payload never claims manual entry or production",
    payload.statusSource !== "manual_entry" &&
      payload.statusSource !== "uscis_production"
  );
  const payloadNoForm = buildSandboxSavePayload({
    caseId: "case-123",
    statusText: "Case Was Received",
    receiptNumber: "EAC9999103402",
  });
  check(
    "save payload omits formCode when none is given",
    !("formCode" in payloadNoForm)
  );
  check(
    "save payload sends no stage or case status",
    !("lifecycleStage" in payload) && !("caseStatus" in payload)
  );

  // 4. Sandbox 503 — honest error, never a fake status.
  const fetchImpl = (async (url: string) => {
    if (url.includes("/oauth/accesstoken")) {
      return fakeResponse(200, {
        access_token: "fake-token-123",
        token_type: "Bearer",
        expires_in: 1799,
        refresh_token_expires_in: "0",
        status: "approved",
        api_product_list: "[Case Status API - Sandbox]",
      });
    }
    if (url.includes("/case-status/EAC9999103402")) {
      // The sandbox answers 503 with no errors[] body — exactly
      // the live state since Dec 3 evening.
      return fakeResponse(503, {});
    }
    throw new Error(`unexpected fetch URL in smoke: ${url}`);
  }) as unknown as typeof fetch;
  let err503: unknown = null;
  try {
    await getCaseStatus("EAC9999103402", { fetchImpl });
  } catch (e) {
    err503 = e;
  }
  check("sandbox 503 throws UscisApiError", err503 instanceof UscisApiError);
  const typed503 = err503 as UscisApiError;
  check("sandbox 503 keeps the API status", typed503.status === 503);
  check("sandbox 503 keeps the error code", typed503.code === "uscis_error");
  check(
    "sandbox 503 surfaces the honest message verbatim",
    typed503.message ===
      "USCIS returned status 503 for receipt EAC••••••3402. No error message was included — check the receipt and try again."
  );
  check(
    "sandbox 503 message never carries the full receipt",
    !typed503.message.includes("EAC9999103402")
  );

  // 5. Component — framing, rules, button, routes, labels.
  const component = fs.readFileSync(
    path.join(
      __dirname,
      "..",
      "src",
      "components",
      "case-status",
      "CaseStatusInlineChecker.tsx"
    ),
    "utf8"
  );
  check(
    "panel carries the exact USCIS framing",
    component.includes(
      "Use this tool to track the status of an immigration application, petition, or request."
    )
  );
  check(
    "panel shows the receipt rules verbatim",
    component.includes("unique 13-character identifier") &&
      component.includes("Omit dashes") &&
      component.includes("asterisks")
  );
  check(
    "panel labels the receipt field 'Enter a Receipt Number'",
    component.includes("Enter a Receipt Number")
  );
  check(
    "Check Status button is disabled until a receipt is entered",
    component.includes("disabled={checking || !receiptEntered}") &&
      component.includes("receiptEntered = receipt.trim().length > 0")
  );
  check(
    "check goes to the existing authenticated route",
    component.includes("/api/uscis/case-status")
  );
  check(
    "check never uses the public route or USCIS directly",
    !component.includes("/api/public/case-status") &&
      !component.includes("api-int.uscis.gov") &&
      !component.includes("getCaseStatus(")
  );
  check(
    "panel renders no external link at all",
    !component.includes("<a ") && !component.includes("egov.uscis.gov")
  );
  check(
    "panel labels every result as sandbox mock, never live",
    component.includes("Sandbox — mock data from the USCIS test system") &&
      component.includes("Not a live lookup")
  );
  check(
    "result shows the masked receipt only",
    component.includes("result.receiptMasked")
  );
  check(
    "save button renders only when canSave is true",
    component.includes("canSave && result.currentStatusTextEn")
  );
  check(
    "save posts the sandbox payload to the existing save route",
    component.includes('apiUrl("/api/case-status")') &&
      component.includes("buildSandboxSavePayload(")
  );
  check(
    "a failed save never renders the Saved box",
    component.includes("if (!res.ok || !data.ok)") &&
      component.includes("setSaved(null)")
  );
  const apiPaths = [
    ...new Set(
      (component.match(/\/api\/[a-zA-Z0-9\-/]+/g) || []).map((p) =>
        p.replace(/\/$/, "")
      )
    ),
  ];
  check(
    "the component calls only the two existing routes",
    apiPaths.length === 2 &&
      apiPaths.includes("/api/uscis/case-status") &&
      apiPaths.includes("/api/case-status")
  );
  check(
    "the client sees the check inline with no save button",
    component.includes("Your preparer saves the") &&
      component.includes("!canSave")
  );

  // 6. Mounts.
  const casesSection = fs.readFileSync(
    path.join(
      __dirname,
      "..",
      "src",
      "components",
      "portal",
      "RealCasesSection.tsx"
    ),
    "utf8"
  );
  check(
    "client case card imports the inline checker",
    casesSection.includes(
      'import CaseStatusInlineChecker from "@/components/case-status/CaseStatusInlineChecker"'
    )
  );
  check(
    "client case card mounts the checker per case",
    casesSection.includes("<CaseStatusInlineChecker") &&
      casesSection.includes("caseId={c.id}")
  );
  check(
    "client case card lets professionals save, not clients",
    casesSection.includes("canSave={isProfessional}")
  );
  const preparerDashboard = fs.readFileSync(
    path.join(
      __dirname,
      "..",
      "src",
      "components",
      "preparer",
      "PreparerDashboard.tsx"
    ),
    "utf8"
  );
  check(
    "preparer dashboard imports the inline checker",
    preparerDashboard.includes(
      'import CaseStatusInlineChecker from "@/components/case-status/CaseStatusInlineChecker"'
    )
  );
  check(
    "preparer dashboard mounts the checker for the open case",
    preparerDashboard.includes("<CaseStatusInlineChecker") &&
      preparerDashboard.includes("caseId={openCaseId}")
  );
  check(
    "preparer dashboard renders the save button for the open case",
    preparerDashboard.includes("canSave")
  );

  // 7. Route consent — the professional check requires the
  // client's consent-by-assignment; no new route was created.
  const checkRoute = fs.readFileSync(
    path.join(
      __dirname,
      "..",
      "src",
      "app",
      "api",
      "uscis",
      "case-status",
      "route.ts"
    ),
    "utf8"
  );
  check(
    "check route Bearer-verifies the caller",
    checkRoute.includes("resolveDiyCaller(req)")
  );
  check(
    "check route requires a caseId the caller participates in",
    checkRoute.includes('error: "caseId is required') &&
      checkRoute.includes("isClient") &&
      checkRoute.includes("isAssigned")
  );
  check(
    "check route answers 404 Case not found for a non-participant",
    checkRoute.includes('error: "Case not found."') &&
      checkRoute.includes("status: 404")
  );
  check(
    "no new route file was created for the checker",
    !fs.existsSync(
      path.join(
        __dirname,
        "..",
        "src",
        "app",
        "api",
        "case-status-inline"
      )
    )
  );

  console.log(`\nSMOKE CASE-STATUS-INLINE: ${passed} checks passed.`);
}

main().catch((err) => {
  console.error("SMOKE CASE-STATUS-INLINE FAILED:", err);
  process.exit(1);
});
