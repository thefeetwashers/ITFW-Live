// Smoke test: form-page rotation (Part 5) + per-method add-to-cart
// buttons (Part 6) + the official civics banks — Dec 11, 2026.
// Run with: npx -y tsx scripts/smoke-form-rotation.ts
//
// Proves:
//  1. The rotation follows the catalog order exactly, wraps at both
//     ends, reports the right position/total, and DS-260 / DS-160
//     (Department of State forms with no page) are never in it.
//  2. Every ladder form offers one add-to-cart method line per
//     offered method at the LOCKED prices (DIY $25 · Review $150 ·
//     Prepared With You $250 · Prepared For You $450), and Guided
//     DIY stays offered:false (its videos do not exist yet).
//  3. Locked exceptions hold: AR-11 $19.70 single price, I-140G flat
//     $1,499, G-28 / G-28I attorney-only, I-907 quoted.
//  4. The buy box source renders a per-method "Add to cart —" button
//     and the form page wires rotation + the I-589 exception.
//  5. The civics banks are the official lists: 100 (2008) and 128
//     (2025) questions, exactly 20 asterisked (65/20) in each, every
//     fixed-answer question carries at least one USCIS answer, and
//     changeable answers carry the test-updates note instead of a
//     hard-coded name.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  allFormPageCodes,
  formRotation,
  resolveFormPage,
} from "../src/lib/formPages";
import {
  CIVICS_2008,
  CIVICS_2025,
  whichCivicsTest,
} from "../src/lib/civicsBanks";

let passed = 0;
function ok(name: string, cond: boolean) {
  assert.equal(cond, true, name);
  passed += 1;
  console.log(`  PASS ${name}`);
}

// 1. Rotation order + wrap + exclusions
const codes = allFormPageCodes();
ok("catalog has at least 100 form pages", codes.length >= 100);
ok("DS-260 is not in the rotation", !codes.includes("DS-260"));
ok("DS-160 is not in the rotation", !codes.includes("DS-160"));
const first = formRotation(codes[0]);
ok("first form is position 1", first?.position === 1);
ok("rotation total equals the catalog size", first?.total === codes.length);
ok("first form's prev wraps to the last form", first?.prevCode === codes[codes.length - 1]);
ok("first form's next is the second form", first?.nextCode === codes[1]);
const last = formRotation(codes[codes.length - 1]);
ok("last form's next wraps to the first form", last?.nextCode === codes[0]);
ok("last form's position is the total", last?.position === codes.length);
let orderOk = true;
let namesOk = true;
for (let i = 0; i < codes.length; i++) {
  const r = formRotation(codes[i]);
  if (!r || r.position !== i + 1 || r.nextCode !== codes[(i + 1) % codes.length] || r.prevCode !== codes[(i - 1 + codes.length) % codes.length]) orderOk = false;
  const p = resolveFormPage(codes[i]);
  if (!p || !p.name) namesOk = false;
}
ok("rotation order matches the catalog for every form", orderOk);
ok("every rotation stop resolves to a named form page", namesOk);
ok("an unknown code has no rotation", formRotation("DS-260") === null);

// 2. Per-method lines on every ladder form
const EXPECTED: Record<string, number> = {
  diy: 2500,
  review: 15000,
  with_you: 25000,
  for_you: 45000,
};
let ladderCount = 0;
for (const code of codes) {
  const page = resolveFormPage(code);
  if (!page || page.buyKind !== "ladder") continue;
  ladderCount += 1;
  assert.equal(page.methods.length, 5, `${code}: five method lines`);
  for (const m of page.methods) {
    if (m.key === "guided_diy") {
      assert.equal(m.offered, false, `${code}: Guided DIY not offered`);
      assert.equal(m.cents, 7500, `${code}: Guided DIY priced $75`);
    } else {
      assert.equal(m.offered, true, `${code}: ${m.key} offered`);
      assert.equal(m.cents, EXPECTED[m.key], `${code}: ${m.key} at the locked price`);
      assert.equal(m.method, m.key, `${code}: ${m.key} sends its own method`);
      assert.ok(m.priceKey.length > 0, `${code}: ${m.key} has a price key`);
    }
  }
}
ok(`all ${ladderCount} ladder forms carry the five locked method lines`, ladderCount > 50);

// 3. Locked exceptions
const ar11 = resolveFormPage("AR-11");
ok("AR-11 is the single-price exception", ar11?.buyKind === "ar11" && ar11?.buyPriceCents === 1970);
const i140g = resolveFormPage("I-140G");
ok("I-140G keeps its flat $1,499", i140g?.buyKind === "flat" && i140g?.buyPriceCents === 149900);
ok("G-28 is attorney-only", resolveFormPage("G-28")?.buyKind === "attorney_only");
ok("G-28I is attorney-only", resolveFormPage("G-28I")?.buyKind === "attorney_only");
ok("I-907 is quoted, no price button", resolveFormPage("I-907")?.buyKind === "quoted");
ok("I-589 stays on the ladder model (its exception is presentational)", resolveFormPage("I-589")?.buyKind === "ladder");

// 4. Source wiring for Parts 5 + 6
const buyBox = readFileSync("src/components/forms/FormBuyBox.tsx", "utf8");
ok("buy box renders a per-method Add to cart button", buyBox.includes("Add to cart — ${formCode} · ${m.label}"));
ok("buy box keeps the AR-11 single-button label", buyBox.includes("Change of Address"));
ok("buy box gates per-method buttons behind the prop", buyBox.includes("perMethodButtons"));
const formPage = readFileSync("src/app/forms/[code]/page.tsx", "utf8");
ok("form page renders the rotation nav", formPage.includes('aria-label="Form rotation"'));
ok("form page shows the position line", formPage.includes("Form {rotation.position} of {rotation.total}"));
ok("form page links back to the forms index", formPage.includes("See all forms"));
ok("form page keeps the I-589 exception from per-method buttons", formPage.includes('perMethodButtons={page.code !== "I-589"}'));
const index = readFileSync("src/app/forms/page.tsx", "utf8");
ok("forms index lists the whole catalog", index.includes("allFormPageCodes"));

// 5. Civics banks — the official lists
ok("2008 bank is the official 100", CIVICS_2008.length === 100);
ok("2025 bank is the official 128", CIVICS_2025.length === 128);
ok("2008 numbering runs 1..100 in order", CIVICS_2008.every((q, i) => q.n === i + 1));
ok("2025 numbering runs 1..128 in order", CIVICS_2025.every((q, i) => q.n === i + 1));
ok("2008 has exactly 20 asterisked (65/20) questions", CIVICS_2008.filter((q) => q.sixtyFiveTwenty).length === 20);
ok("2025 has exactly 20 asterisked (65/20) questions", CIVICS_2025.filter((q) => q.sixtyFiveTwenty).length === 20);
ok(
  "every civics question either has USCIS answers or a varies note",
  [...CIVICS_2008, ...CIVICS_2025].every((q) => q.answers.length > 0 || (q.variesNote && q.variesNote.length > 0)),
);
const pres2008 = CIVICS_2008.find((q) => q.n === 28);
ok("the President's name is NOT hard-coded (test-updates note instead)", pres2008?.answers.length === 0 && !!pres2008?.variesNote);
ok("filed before Oct 20, 2025 → 2008 test", whichCivicsTest("2025-10-19") === "2008");
ok("filed on Oct 20, 2025 → 2025 test", whichCivicsTest("2025-10-20") === "2025");
ok("no filing date → unknown, never guessed", whichCivicsTest(null) === "unknown");

console.log(`\nsmoke-form-rotation: ${passed} checks passed`);
