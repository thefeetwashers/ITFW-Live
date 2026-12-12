// Smoke — Two-House RLS migration (back-office #9, Dec 12, 2026).
//
// The migration itself runs in Postgres (the founder applies it
// in Sitting A and proves it with
// supabase/tests/two_house_isolation.sql). This smoke proves the
// ARTIFACTS are coherent from the repo side:
//  1. Migration 0068 exists, creates admin_case_access_log with
//     the exact AdminCaseAccessGrant shape isolation.ts defines,
//     and replaces the §7a blanket on exactly the eleven
//     case-keyed content tables — cases and fee_schedules are NOT
//     in the replacement list (frame / price-config residue,
//     documented in the header).
//  2. The helpers are SECURITY DEFINER (the 0008 pattern) and the
//     founder literal matches lib/founder.ts FOUNDER_ACCOUNT_ID
//     character for character.
//  3. isolation.ts now points at 0068 (no stale 0057 citation as
//     the live reference in the header note).
//  4. The verification script exists and asserts both directions
//     (grant opens, no-grant closes, grant is personal).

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

const migration = read("../supabase/migrations/0068_itfw_two_house_admin_frame.sql");
const founder = read("src/lib/founder.ts");
const isolation = read("src/lib/isolation.ts");
const verify = read("../supabase/tests/two_house_isolation.sql");

// 1. table + grant shape + replacement set
{
  assert.ok(migration.includes("create table public.admin_case_access_log"));
  assert.ok(migration.includes("reason text not null check (reason in ('complaint', 'support'))"));
  assert.ok(migration.includes("granted_by uuid not null"));
  const tables = [
    "inbox_items", "documents", "messages", "invoices", "signatures",
    "appointments", "case_watch", "payment_plans", "nvc_trackers",
    "rfe_uploads", "family_invites",
  ];
  for (const t of tables) assert.ok(migration.includes(`'${t}'`), `replacement list includes ${t}`);
  const loopBody = migration.slice(migration.indexOf("foreach t in array"));
  assert.ok(!loopBody.includes("'cases'"), "cases keeps its frame policy");
  assert.ok(!loopBody.includes("'fee_schedules'"), "fee_schedules is residue, not replaced");
  assert.ok(migration.includes("COLLISION HISTORY"), "the 0057 collision is documented");
  ok("0068 creates the grant log and replaces exactly the eleven content-table policies");
}

// 2. helpers + founder literal agreement
{
  assert.ok(migration.includes("public.is_main_house_case(p_case_id uuid)"));
  assert.ok(migration.includes("public.admin_has_case_grant(p_case_id uuid)"));
  assert.equal((migration.match(/security definer/g) ?? []).length >= 2, true);
  const founderId = /FOUNDER_ACCOUNT_ID = "([0-9a-f-]{36})"/.exec(founder)?.[1];
  assert.ok(founderId, "founder id found in lib/founder.ts");
  assert.ok(migration.includes(`'${founderId}'::uuid`), "migration embeds the same founder id");
  ok("helpers are security-definer and the founder literal matches lib/founder.ts");
}

// 3. isolation.ts points at 0068
{
  assert.ok(isolation.includes("0068_itfw_two_house_admin_frame.sql"));
  ok("isolation.ts cites migration 0068");
}

// 4. verification script asserts both directions
{
  assert.ok(verify.includes("rollback;"), "verification rolls back");
  assert.ok(verify.includes("NO storefront document without a grant"));
  assert.ok(verify.includes("WITH a grant"));
  assert.ok(verify.includes("grant is personal"));
  assert.ok(verify.includes("TWO-HOUSE ISOLATION: ALL CHECKS PASSED"));
  ok("verification script proves grant-opens / no-grant-closes / personal grants");
}

console.log(`\nsmoke-two-house-rls: ${n} checks passed`);
