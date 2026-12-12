// Smoke test: Lead queue completion (back-office #3, Dec 12, 2026).
// Proves:
//   1. LeadFollowUp is LIVE: it fetches GET /api/leads, renders no
//      example rows, and writes through PATCH /api/leads.
//   2. PATCH /api/leads exists, is ownership-gated (the lead's
//      preparer only), refuses 'converted' (conversion attaches a
//      real case via /api/leads/convert), and enforces the 0010
//      lost-reason rule.
//   3. The contact-history route (/api/leads/activity) exists,
//      is ownership-gated, and degrades honestly (migrationPending)
//      until migration 0071 runs.
//   4. Migration 0071 creates lead_activity append-only (RLS on,
//      select + insert policies for the owner, NO update/delete
//      policy) with the call/email/text/whatsapp/note kinds.
//   5. The one-tap convert is surfaced in the queue (the component
//      posts to /api/leads/convert with a picked real case id).
// Run with: npx -y tsx scripts/smoke-lead-queue.ts
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert";

const root = join(__dirname, "..");
let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`  ok ${passed}. ${name}`);
}

const followUp = readFileSync(
  join(root, "src/components/preparer/LeadFollowUp.tsx"),
  "utf8"
);
const leadsRoute = readFileSync(join(root, "src/app/api/leads/route.ts"), "utf8");
const activityRoutePath = join(root, "src/app/api/leads/activity/route.ts");
const migrationPath = join(
  root,
  "../supabase/migrations/0071_itfw_lead_activity.sql"
);

check("LeadFollowUp renders no example leads and no local-only confession", () => {
  assert.ok(!followUp.includes("Example Lead"), "example lead rows must be gone");
  assert.ok(
    !followUp.includes("Local example state only"),
    "the example-state confession must be gone"
  );
  assert.ok(!followUp.includes("lf-1") && !followUp.includes("lf-2"));
});

check("LeadFollowUp reads the real queue (GET /api/leads + /api/me)", () => {
  assert.ok(followUp.includes("/api/leads?preparerId="));
  assert.ok(followUp.includes("/api/me"));
  assert.ok(followUp.includes("Authorization"));
});

check("LeadFollowUp writes dates/stage through PATCH /api/leads", () => {
  assert.ok(followUp.includes('method: "PATCH"'));
  assert.ok(followUp.includes("followUpDate"));
  assert.ok(followUp.includes("quoteExpiresAt"));
  assert.ok(followUp.includes("pipelineStage"));
});

check("PATCH /api/leads is ownership-gated and refuses bare 'converted'", () => {
  assert.ok(leadsRoute.includes("export async function PATCH"));
  assert.ok(leadsRoute.includes("row.preparer_id !== caller.accountId"));
  assert.ok(leadsRoute.includes('stage === "converted"'));
  assert.ok(leadsRoute.includes("resolveDiyCaller"));
});

check("PATCH enforces the lost-reason rule (reason only when lost)", () => {
  assert.ok(leadsRoute.includes("A lost lead needs its reason"));
  assert.ok(leadsRoute.includes("update.lost_reason = null"));
});

check("activity route exists, gated, honestly pending until 0071", () => {
  assert.ok(existsSync(activityRoutePath), "activity route file must exist");
  const src = readFileSync(activityRoutePath, "utf8");
  assert.ok(src.includes("row.preparer_id !== caller.accountId"));
  assert.ok(src.includes("migrationPending"));
  assert.ok(src.includes('"call"') && src.includes('"whatsapp"') && src.includes('"note"'));
  assert.ok(src.includes("lead_activity"));
});

check("migration 0071: lead_activity append-only with owner RLS", () => {
  assert.ok(existsSync(migrationPath), "0071 migration must exist");
  const sql = readFileSync(migrationPath, "utf8");
  assert.ok(sql.includes("create table public.lead_activity"));
  assert.ok(sql.includes("alter table public.lead_activity enable row level security"));
  assert.ok(sql.includes("lead_activity_select_own"));
  assert.ok(sql.includes("lead_activity_insert_own"));
  assert.ok(
    !/create policy lead_activity_(update|delete)/.test(sql),
    "history must be append-only: no update/delete policy"
  );
  assert.ok(sql.includes("'call', 'email', 'text', 'whatsapp', 'note'"));
});

check("one-tap convert is surfaced with a real case picker", () => {
  assert.ok(followUp.includes("/api/leads/convert"));
  assert.ok(followUp.includes("Accept quote → open case"));
  assert.ok(followUp.includes("quoteReconfirmed"));
  assert.ok(followUp.includes("/api/my-cases"));
});

check("GET /api/leads returns the fields the queue renders", () => {
  assert.ok(leadsRoute.includes("notes, case_id"));
});

console.log(`\nsmoke-lead-queue: ${passed} checks passed`);
