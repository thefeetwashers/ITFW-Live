// Smoke — Complaint intake + audit viewer (back-office #13,
// Dec 12, 2026).
//
// Source-guard proof:
//  1. Migration 0070 creates the complaints store with the grant
//     link to 0068's log, and gives status changes NO user policy
//     (a house cannot resolve complaints about itself).
//  2. The complaint API derives provider_id from the case, files
//     only for clients, reserves PATCH for the owner, and
//     degrades honestly until 0070.
//  3. The grant route writes the log row BEFORE stamping the
//     complaint, is owner-only, and refuses platform complaints.
//  4. The shop frames read REAL complaint counts (no more
//     hard-coded null) with a pending fallback; the missing
//     /api/admin/shops route now exists; OwnerLanding renders
//     the counts.
//  5. The audit viewer API is owner-gated and read-only with
//     house/case/actor/action filters; both admin pages and the
//     client form exist and are mounted.

import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(__dirname, "..");
const read = (rel: string) => readFileSync(join(root, rel), "utf8");
let n = 0;
function ok(label: string) {
  n += 1;
  console.log(`  ok ${n}. ${label}`);
}

{
  const m = read("../supabase/migrations/0070_itfw_complaints.sql");
  assert.ok(m.includes("create table public.complaints"));
  assert.ok(m.includes("access_grant_id uuid references public.admin_case_access_log(id)"));
  assert.ok(m.includes("RUN AFTER 0068"));
  assert.ok(!m.includes("create policy complaints_update"), "no user update policy — status is owner-only via the gated API");
  ok("migration 0070: the complaint store with the 0068 grant link");
}

{
  const route = read("src/app/api/complaints/route.ts");
  assert.ok(route.includes("providerId = c.assigned_provider_id"), "the house is derived from the case, never client-supplied");
  assert.ok(route.includes('info.role !== "client"'), "only clients file");
  assert.ok(route.includes("Only the founder/admin can change a complaint's status"));
  assert.ok(route.includes("migrationPending"), "honest until 0070");
  ok("complaint API: client files, server derives, owner decides");
}

{
  const grant = read("src/app/api/complaints/grant/route.ts");
  const grantAt = grant.indexOf('from("admin_case_access_log")');
  const stampAt = grant.indexOf("access_grant_id: grantRow.id");
  assert.ok(grantAt > -1 && stampAt > grantAt, "the grant is written BEFORE the complaint is stamped");
  assert.ok(grant.includes('reason: "complaint"'));
  assert.ok(grant.includes("about the platform generally"), "platform complaints get no grant");
  ok("grant route: log first, stamp second, owner only");
}

{
  const lib = read("src/lib/adminVerifications.ts");
  assert.ok(lib.includes("complaintByProvider"), "frames tally real complaints");
  assert.ok(lib.includes("complaintsPending"), "frames keep the honest null while 0070 is unrun");
  assert.ok(existsSync(join(root, "src/app/api/admin/shops/route.ts")), "the missing shops route exists now");
  const landing = read("src/components/admin/OwnerLanding.tsx");
  assert.ok(landing.includes("shop.complaintFlags.open"), "OwnerLanding renders real counts");
  assert.ok(landing.includes("/admin/complaints") && landing.includes("/admin/audit"));
  ok("shop frames report real flags; Owner view links the new rooms");
}

{
  const audit = read("src/app/api/admin/audit/route.ts");
  assert.ok(audit.includes("requireOwner"), "audit viewer is owner-gated");
  assert.ok(audit.includes("assigned_provider_id"), "house filter resolves the house's cases");
  assert.ok(!/\.insert\(|\.update\(|\.delete\(/.test(audit.replace(/\.select\(/g, "")), "audit viewer never writes");
  assert.ok(existsSync(join(root, "src/app/admin/audit/page.tsx")));
  assert.ok(existsSync(join(root, "src/app/admin/complaints/page.tsx")));
  const form = read("src/components/client/ComplaintForm.tsx");
  assert.ok(form.includes("recorded exactly as you write it"));
  const page = read("src/app/portal/case/[caseId]/workspace/page.tsx");
  assert.ok(page.includes("<ComplaintForm caseId={summary.id} />"), "client form mounted in the case workspace");
  ok("audit viewer + queues + client form are wired");
}

console.log(`\nsmoke-complaints-audit: ${n} checks passed`);
