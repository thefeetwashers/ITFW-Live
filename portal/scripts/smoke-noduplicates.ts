// Smoke — the founder's NO-DUPLICATE rule (Dec 11, 2026 ~4:38 PM
// EST) applied inside this build:
//   (1) one canonical surface per promise/price/tool (the footer
//       links instead of restating — smoke-footer covers it; the
//       catalog reads the locked libs — smoke-command-center);
//   (2) records the build's parts create are idempotent against
//       double-submit: notes, to-dos, shipments, leads, Desk
//       cases — a double-tap or retry never creates two.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel: string) => readFileSync(join(root, rel), "utf8");
let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`  ok ${passed}. ${name}`);
}

console.log("smoke-noduplicates");

check("shipments: same case + tracking number returns the existing record", () => {
  const api = read("src/app/api/case-shipments/route.ts");
  assert.ok(api.includes('.eq("tracking_or_receipt_number", tracking)'));
  assert.ok(api.includes("deduplicated: true"));
  const form = read("src/components/preparer/ShipmentCreateForm.tsx");
  assert.ok(form.includes("busy"), "the form also guards the double-tap while saving");
});
check("notes + to-dos: identical text inside 30s returns the existing row", () => {
  const api = read("src/app/api/preparer-case-notes/route.ts");
  assert.ok(api.includes("dupNote") && api.includes("dupTodo"));
  assert.ok(api.includes("30_000"), "the retry window is explicit");
  const ui = read("src/components/preparer/CaseTodoNotes.tsx");
  assert.ok(ui.includes("busy"), "the UI guards the double-tap while saving");
});
check("leads: same preparer + email + service inside 10 minutes is one lead", () => {
  const api = read("src/app/api/leads/route.ts");
  assert.ok(api.includes("duplicateLeadId"));
  assert.ok(api.includes("deduplicated: duplicateLeadId !== null"));
  assert.ok(api.includes('ilike("email", input.email)'));
});
check("Desk cases: one submission key per send, unique-indexed", () => {
  const api = read("src/app/api/filing-desk/route.ts");
  assert.ok(api.includes("submissionKey"), "the API honours the submission key");
  assert.ok(api.includes("deduplicated: true"), "a retry returns the first case");
  const ui = read("src/components/attorney/FilingDeskSection.tsx");
  assert.ok(ui.includes("submissionKeyRef"), "the form generates and rotates the key");
  const sql = read("../supabase/migrations/0062_itfw_filing_desk.sql");
  assert.ok(sql.includes("filing_desk_cases_submission_key_idx"), "the unique index is the backstop");
  assert.ok(sql.includes("unique index"), "the database itself refuses the twin");
});
check("one canonical client home: /client-dashboard still routes to /portal", () => {
  assert.ok(read("src/app/client-dashboard/page.tsx").includes('redirect("/portal")'));
});

console.log(`\nsmoke-noduplicates: ${passed} checks passed`);
