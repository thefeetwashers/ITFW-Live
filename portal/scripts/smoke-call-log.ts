// Smoke — Call log (back-office #11, Dec 12, 2026).
//
// Source-guard proof (the table is founder-run migration 0069):
//  1. The migration creates case_call_log append-only with
//     participant RLS; lead calls stay in lead_activity (0064).
//  2. The API is participant-gated for reads and office-side for
//     writes, and degrades honestly (migrationPending) until
//     0069 runs.
//  3. The workspace mounts the log; the component offers the
//     two-tap form only to writers and keeps click-to-call a
//     plain tel: link; the lead queue phone is a tel: link too.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(__dirname, "..");
const read = (rel: string) => readFileSync(join(root, rel), "utf8");
let n = 0;
function ok(label: string) {
  n += 1;
  console.log(`  ok ${n}. ${label}`);
}

{
  const migration = read("../supabase/migrations/0069_itfw_case_call_log.sql");
  assert.ok(migration.includes("create table public.case_call_log"));
  assert.ok(migration.includes("who_label text not null"));
  assert.ok(migration.includes("outcome text not null"));
  assert.ok(migration.includes("is_case_participant(case_id)"));
  assert.ok(!migration.includes("for update") && !migration.includes("for delete"), "append-only at the policy layer");
  ok("migration 0069: append-only participant-gated call log");
}

{
  const route = read("src/app/api/cases/call-log/route.ts");
  assert.ok(route.includes("loadCaseGate"), "participant gate");
  assert.ok(route.includes("The office side logs the calls"), "clients cannot write the office log");
  assert.ok(route.includes("migrationPending"), "honest until 0069 runs");
  assert.ok(route.includes('"case_call_logged"'), "writes are audit-logged");
  ok("call-log API is gated and honest");
}

{
  const page = read("src/app/portal/case/[caseId]/workspace/page.tsx");
  assert.ok(page.includes("<CaseCallLog caseId={summary.id} />"), "mounted in the case workspace");
  const comp = read("src/components/preparer/CaseCallLog.tsx");
  assert.ok(comp.includes("canWrite"), "the form is writer-only");
  assert.ok(comp.includes("tel:${clientPhone"), "click-to-call is a tel: link");
  assert.ok(comp.includes("migration 0069"), "pending state is stated");
  const lead = read("src/components/preparer/LeadFollowUp.tsx");
  assert.ok(lead.includes("tel:${l.phone"), "lead phone is a tel: link (connect-don't-build)");
  ok("workspace + lead surfaces carry the log and tel: links");
}

console.log(`\nsmoke-call-log: ${n} checks passed`);
