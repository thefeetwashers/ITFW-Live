// Smoke test: Checklist coverage — Tranche 2 (Dec 12, 2026).
// Run with:  npx -y tsx scripts/smoke-form-checklists-coverage.ts
//
// Tranche 1 left 42 of 112 form pages with a real checklist and 70
// with the honest thin line. Tranche 2 completed the set: every form
// page now resolves a real checklist built from that form's official
// USCIS instructions or official form page. This smoke is the
// anti-regression lock — it FAILS if any form page ever falls back
// to the thin line again, if a template is dropped, or if a
// template's items stop meeting the file's own sanity rules.
//
// Proves:
//   1. Coverage: every code in allFormPageCodes() resolves a
//      checklist whose source is NOT "none" and which carries at
//      least one item — no exceptions.
//   2. The template count is exactly 98 (28 Tranche 1 + 70 Tranche 2)
//      so a silently deleted template fails here.
//   3. Per-template sanity: no empty checklists; item ids unique
//      across the whole file; auditRule / vaultCategory /
//      assignedTo stay inside their enums; every condition on a
//      Tranche 2 template (and on the deepened I-765 / I-821+I-765
//      templates) starts with "Only if" — conditional evidence is
//      rendered as a condition, never as a flat demand.
import assert from "node:assert";

import { allFormPageCodes, resolveFormPage } from "../src/lib/formPages";
import { FORM_CHECKLIST_TEMPLATES } from "../src/lib/formChecklists";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`ok ${passed} - ${name}`);
}

// The 70 template ids added by Tranche 2, plus the two templates it
// deepened. Their conditions must all carry the "Only if" marker.
const TRANCHE2_TEMPLATE_IDS = new Set([
  "i821d", "i601", "i212", "ar11", "i134a", "i129", "i140", "i140g",
  "i129s", "i129cw", "i129cwr", "i131a", "i191", "i193", "i356",
  "i361", "i363", "i407", "i508", "i526", "i526e", "i566", "i600",
  "i600a", "i602", "i687", "i690", "i694", "i698", "i765v", "i800",
  "i800a", "i817", "i829", "i854", "i864p", "i865", "i881", "i905",
  "i910", "i929", "i941", "i945", "i956", "i956f", "i956g", "i956h",
  "i956k", "n300", "n426", "n470", "n600k", "n644", "eoir29", "i9",
  "g28", "g28i", "g325a", "g325r", "g845", "g884", "g1041", "g1041a",
  "g1055", "g1145", "g1256", "g1566", "g1650", "g1651", "i912p",
  "i765", "i821-i765",
]);

const AUDIT_RULES = new Set([
  "missing_signature",
  "expired_passport",
  "untranslated_foreign_document",
  "missing_document",
  "incomplete_form_section",
  "n648_clock",
]);
const VAULT_CATEGORIES = new Set([
  "Identity",
  "Relationship Proof",
  "Financial/Tax",
  "Medical/Police",
  "USCIS Notices",
]);
const ASSIGNEES = new Set(["Primary Client", "Spouse-Beneficiary", "Joint Sponsor"]);

check("every form page resolves a real checklist (112/112, source never \"none\")", () => {
  const codes = allFormPageCodes();
  assert.equal(codes.length, 112, "the catalog still carries 112 form pages");
  for (const code of codes) {
    const page = resolveFormPage(code);
    assert.ok(page, `${code} resolves a page model`);
    assert.notEqual(
      page.checklist.source,
      "none",
      `${code} must not fall back to the thin line`
    );
    assert.ok(
      page.checklist.totalItems >= 1,
      `${code} checklist carries at least one item`
    );
  }
});

check("template count is exactly 98 (28 Tranche 1 + 70 Tranche 2)", () => {
  assert.equal(FORM_CHECKLIST_TEMPLATES.length, 98);
});

check("per-template sanity: non-empty, unique ids, enum values in range", () => {
  const seen = new Map<string, string>();
  for (const t of FORM_CHECKLIST_TEMPLATES) {
    assert.ok(t.checklist.length >= 1, `${t.id} has an empty checklist`);
    assert.ok(t.name.length > 0 && t.summary.length > 0, `${t.id} name/summary present`);
    for (const item of t.checklist) {
      assert.ok(!seen.has(item.id), `duplicate item id ${item.id} (${t.id} vs ${seen.get(item.id)})`);
      seen.set(item.id, t.id);
      assert.ok(AUDIT_RULES.has(item.auditRule), `${item.id}: auditRule ${item.auditRule} out of enum`);
      assert.ok(VAULT_CATEGORIES.has(item.vaultCategory), `${item.id}: vaultCategory out of enum`);
      assert.ok(ASSIGNEES.has(item.assignedTo), `${item.id}: assignedTo out of enum`);
      assert.ok(item.title.length > 0, `${item.id}: empty title`);
    }
  }
});

check("Tranche 2 conditions all start with \"Only if\"", () => {
  for (const t of FORM_CHECKLIST_TEMPLATES) {
    if (!TRANCHE2_TEMPLATE_IDS.has(t.id)) continue;
    for (const item of t.checklist) {
      if (item.condition) {
        assert.ok(
          item.condition.startsWith("Only if"),
          `${item.id}: condition must start with "Only if" (got: ${item.condition})`
        );
      }
    }
  }
});

check("the deepened templates carry their full lists (I-765: 18, I-821 in combo: 14)", () => {
  const i765 = FORM_CHECKLIST_TEMPLATES.find((t) => t.id === "i765")!;
  assert.equal(i765.checklist.length, 18, "standalone I-765 template deepened to 18 items");
  const combo = FORM_CHECKLIST_TEMPLATES.find((t) => t.id === "i821-i765")!;
  assert.equal(
    combo.checklist.filter((i) => i.formCode === "I-821").length,
    14,
    "I-821 rows in the combo template deepened to 14"
  );
  assert.equal(
    combo.checklist.filter((i) => i.formCode === "I-765").length,
    9,
    "I-765 rows in the combo template deepened to 9"
  );
});

console.log(`\nsmoke-form-checklists-coverage: ${passed} checks passed`);
