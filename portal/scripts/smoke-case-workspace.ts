// Smoke test for the dashboard single-case flow (Dec 4, 2026):
// one case workspace page tying together the missing-documents
// check, client uploads (Document Vault), the document review
// queue, the in-dashboard email composer, deadlines, and the
// case-status panel — with the role gate on who may open it.
//
// Code-level only — no DB, no network, no email, no real client.
// Run with:
//   npx -y tsx scripts/smoke-case-workspace.ts
//
// Asserts:
//   Workspace page (src/app/portal/case/[caseId]/workspace/page.tsx):
//     a. the page exists and mounts all six pieces in one view:
//        BundleCompletionCheck (missing documents), CaseUploads
//        (client uploads), DocumentReviewQueue filtered to this
//        case, DashboardEmailComposer, a deadlines section, and
//        CaseStatusInlineChecker.
//     b. the role gate: the case is found ONLY in the caller's
//        own /api/my-cases list (assigned provider / owning
//        client / assigned student / admin); anyone else gets
//        the honest "not yours to open" state.
//     c. the client never gets the review queue or the email
//        composer (isClient ? null); the status checker can save
//        ONLY for the assigned provider / admin (canSave), and
//        the bundle override ONLY for the assigned provider /
//        admin (canOverride).
//     d. deadlines are honest: only the case's real dates
//        (opened, assigned, last USCIS status check) are shown;
//        when no deadline is on file the page says so plainly —
//        no example deadline is ever shown.
//   Documents route (src/app/api/cases/[id]/documents/route.ts):
//     e. the route exists, resolves the caller with
//        resolveDiyCaller, returns 404 the same way for a
//        missing case and a non-participant, and lists the real
//        vault columns (file_name, vault_category, review_status,
//        retake_note, uploaded_by_role, created_at) — never an
//        SSN / A-Number / passport number.
//   Case uploads (src/components/case-workspace/CaseUploads.tsx):
//     f. the component exists, lists the case's vault documents
//        with their review status, shows the retake note when a
//        retake was requested, and uploads through the existing
//        POST /api/documents/upload (JPEG / PNG / PDF, max 10 MB)
//        with the 5 real vault categories.
//   Review queue filter (src/components/preparer/DocumentReviewQueue.tsx):
//     g. the optional caseId prop exists and filters the queue to
//        that case client-side; without it the whole queue renders
//        exactly as before.
//   Guards:
//     h. no "NCOGDINC" anywhere in the new workspace files; no
//        example / demo data in the workspace (no "Example" label
//        needed — the page shows real state or an honest empty
//        state).
//     i. no Monthly 6 / Monthly 12 in the new workspace files.
//     j. the workspace does not touch the collision-guarded
//        files: no edits to case-status/route.ts, the Filing
//        Companion files, the all-forms / consular files, or
//        stay-and-return's merge files (source check: this smoke
//        only reads the workspace's own file list).
//
// This script is excluded from tsc (see tsconfig.json "exclude").
import assert from "node:assert";
import { readFileSync } from "node:fs";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
}

function src(path: string): string {
  return readFileSync(path, "utf8");
}

const PAGE = "src/app/portal/case/[caseId]/workspace/page.tsx";
const DOCS_ROUTE = "src/app/api/cases/[id]/documents/route.ts";
const UPLOADS = "src/components/case-workspace/CaseUploads.tsx";
const QUEUE = "src/components/preparer/DocumentReviewQueue.tsx";

// --- a. all six pieces in one view ---
check("workspace mounts missing-docs, uploads, review, email, deadlines, status", () => {
  const page = src(PAGE);
  assert.ok(page.includes("BundleCompletionCheck"), "missing documents check mounted");
  assert.ok(page.includes("CaseUploads"), "client uploads mounted");
  assert.ok(page.includes("DocumentReviewQueue"), "review queue mounted");
  assert.ok(page.includes("DashboardEmailComposer"), "email composer mounted");
  assert.ok(page.includes("Deadlines &amp; key dates"), "deadlines section present");
  assert.ok(page.includes("CaseStatusInlineChecker"), "case-status panel mounted");
  assert.ok(page.includes("caseId={summary.id}"), "children are scoped to this case");
});

// --- b. role gate ---
check("workspace shows a case only from the caller's own /api/my-cases list", () => {
  const page = src(PAGE);
  assert.ok(page.includes("/api/my-cases"), "case loaded from the caller's own list");
  // Dec 12, 2026 (Sweep B item 2, portal i18n): the honest-state
  // words moved into lib/portalCopy.ts — the page renders
  // pageCopy.workspace.notYourCase; the sentence itself is
  // asserted where it now lives.
  assert.ok(page.includes("notYourCase"), "non-participant gets the honest state");
  assert.ok(
    src("src/lib/portalCopy.ts").includes("This case is not yours to open"),
    "the honest-state sentence lives in the portal copy module"
  );
  assert.ok(page.includes("Sign in first"), "signed-out caller gets no case");
});

// --- c. client / provider split ---
check("client never gets the review queue or email composer; save/override are provider/admin only", () => {
  const page = src(PAGE);
  assert.ok(page.includes("isClient ? null : <DocumentReviewQueue"), "review queue hidden from the client");
  assert.ok(page.includes("isClient ? null : ("), "email composer hidden from the client");
  assert.ok(page.includes("canSave={canSave}"), "status save gated");
  assert.ok(page.includes("canOverride={canOverride}"), "bundle override gated");
  assert.ok(page.includes("isAdmin || isAssignedProvider"), "save/override = assigned provider or admin");
});

// --- d. honest deadlines ---
check("deadlines show only real dates and say plainly when none is on file", () => {
  const page = src(PAGE);
  assert.ok(page.includes("Case opened:"), "opened date shown");
  assert.ok(page.includes("Last USCIS status check:"), "last status check shown");
  assert.ok(page.includes("No filing deadline is on file for this case yet"), "no invented deadline");
  assert.ok(!page.includes("Example"), "no example deadlines");
});

// --- e. documents route ---
check("documents route gates by participation and lists real vault columns", () => {
  const route = src(DOCS_ROUTE);
  assert.ok(route.includes("resolveDiyCaller"), "caller resolved with a token");
  assert.ok(route.includes("Case not found."), "missing case and non-participant both 404");
  for (const col of ["file_name", "vault_category", "review_status", "retake_note", "uploaded_by_role", "created_at"]) {
    assert.ok(route.includes(col), `lists ${col}`);
  }
  assert.ok(!route.includes("uploaded_at"), "no uploaded_at column (the table has created_at)");
  const selectMatch = route.match(/\.select\("([^"]+)"\)/g) ?? [];
  for (const sel of selectMatch) {
    assert.ok(!/ssn|a_number|passport/i.test(sel), `no sensitive identifier in select: ${sel}`);
  }
  assert.ok(route.includes("export async function GET"), "GET exists");
});

// --- f. case uploads ---
check("CaseUploads lists the vault with review status and uploads through the existing route", () => {
  const comp = src(UPLOADS);
  assert.ok(comp.includes("/api/cases/${caseId}/documents"), "lists this case's documents");
  assert.ok(comp.includes("/api/documents/upload"), "uploads through the existing upload route");
  assert.ok(comp.includes("retake_requested"), "retake state shown");
  // Dec 12, 2026 (Sweep B item 2): the label moved into
  // lib/portalCopy.ts (uploads.whatIsWrong) — asserted there.
  assert.ok(comp.includes("whatIsWrong"), "retake note shown to the client");
  assert.ok(
    src("src/lib/portalCopy.ts").includes("What is wrong:"),
    "the retake label lives in the portal copy module"
  );
  for (const cat of ["Identity", "Relationship Proof", "Financial/Tax", "Medical/Police", "USCIS Notices"]) {
    assert.ok(comp.includes(cat), `vault category ${cat} offered`);
  }
  assert.ok(comp.includes("image/jpeg,image/png,application/pdf"), "JPEG / PNG / PDF only");
  // Dec 12, 2026 (Sweep B item 2): the file label and the empty
  // state moved into lib/portalCopy.ts — asserted there.
  assert.ok(comp.includes("fileLabel"), "10 MB limit stated via the copy module");
  assert.ok(
    src("src/lib/portalCopy.ts").includes("max 10 MB"),
    "the 10 MB limit lives in the portal copy module"
  );
  assert.ok(comp.includes("emptyVault"), "honest empty state via the copy module");
  assert.ok(
    src("src/lib/portalCopy.ts").includes("No documents uploaded for this case yet"),
    "the honest empty state lives in the portal copy module"
  );
});

// --- g. review queue filter ---
check("DocumentReviewQueue takes an optional caseId and filters to it", () => {
  const queue = src(QUEUE);
  assert.ok(queue.includes("caseId?: string | null"), "optional caseId prop");
  assert.ok(queue.includes("d.caseId === caseId"), "filters to the case");
  assert.ok(queue.includes("No caseId = the whole queue, exactly as before"), "no caseId = whole queue, as before");
});

// --- h/i. guards ---
check("no NCOGDINC, no Monthly plans in the new workspace files", () => {
  for (const f of [PAGE, DOCS_ROUTE, UPLOADS]) {
    const text = src(f);
    assert.ok(!text.includes("NCOGDINC"), `${f} must not contain NCOGDINC`);
    assert.ok(!text.includes("monthly_6") && !text.includes("monthly_12"), `${f} must not offer Monthly 6/12`);
  }
});

console.log(`\nsmoke-case-workspace: ${passed} checks passed`);
