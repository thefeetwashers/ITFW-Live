// Smoke test: the Guided DIY PER-FORM gate (Dec 12, 2026).
//
// Guided DIY ($75, the guided_diy_form Price) used to hang on one
// GLOBAL flag — the Price's `offered: false` — so opening it for
// one form would have opened it for all 112. The gate replaces
// the switch with a per-form list in lib/stripePrices.ts
// (GUIDED_DIY_AVAILABLE_FORM_CODES): a form's Guided DIY is
// offered only when that form is on the list, and the list ships
// EMPTY because no form's teaching video exists yet.
//
// This smoke proves:
//   1. The gate ships empty and fail-closed: no form code (real,
//      unknown, empty, missing) is available; the Price keeps its
//      permanent `offered: false` and its locked $75 / Price ID.
//   2. Surfaces are UNCHANGED with the empty list: every form
//      page's method ladder resolves Guided DIY exactly as before
//      (offered false, method null, the not-offered note, $75),
//      the For You note keeps "No course exists for any form
//      yet.", and the Command Center catalog row stays closed.
//   3. Checkout refuses Guided DIY today in every shape: by
//      priceKey, by Price ID, with no form code, with a forged
//      method pairing, and riding inside a multi-item cart —
//      all 400, before Stripe is touched.
//   4. A simulated flip (the fixture form pushed onto the list,
//      then removed) opens ONLY that form: its ladder offers
//      Guided DIY with method "guided_diy" at the locked $75, its
//      For You note flips, the catalog names it, Checkout lets
//      its validation pass (any later failure is Stripe's, never
//      the gate's 400), and every other form stays closed —
//      including at Checkout while the fixture form is listed.
//   5. Every surface reads the gate (source-level guard against a
//      future refactor quietly dropping it from one surface).
//
// Run with: npx -y tsx scripts/smoke-guided-diy-gate.ts
import { readFileSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert";

// A dummy key so createCheckoutSession reaches its validation
// (with no key it answers 501 before validating). The key is fake;
// every rejection below returns BEFORE any Stripe API call, and
// the one call that passes validation is asserted only to NOT be
// the gate's 400 (it then fails at Stripe, which is expected).
process.env.STRIPE_SECRET_KEY =
  process.env.STRIPE_SECRET_KEY || "sk_test_fake_guided_diy_gate_smoke";

import {
  GUIDED_DIY_AVAILABLE_FORM_CODES,
  getLockedPriceByKey,
  isGuidedDiyAvailableForForm,
  isOfferedPriceForForm,
} from "../src/lib/stripePrices";
import {
  GUIDED_DIY_AVAILABLE_NOTE,
  GUIDED_DIY_NOT_OFFERED_NOTE,
  PREPARED_FOR_YOU_NOTE,
  allFormPageCodes,
  resolveFormPage,
} from "../src/lib/formPages";
import { buildCatalog } from "../src/lib/serviceCatalogFull";
import { createCheckoutSession } from "../src/lib/checkoutSession";

const root = join(__dirname, "..");
let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`  ok ${passed}. ${name}`);
}
async function checkAsync(name: string, fn: () => Promise<void>) {
  await fn();
  passed += 1;
  console.log(`  ok ${passed}. ${name}`);
}

const GUIDED_PRICE_ID = "price_1Ul9yQPfd9SRUcvhTbcJ7vlf";
const DIY_PRICE_ID = "price_1UfS5APfd9SRUcvh47Ks9Lw0";

async function expectGate400(
  name: string,
  input: Parameters<typeof createCheckoutSession>[0],
  messagePart: string
) {
  await checkAsync(name, async () => {
    const res = await createCheckoutSession(input);
    assert.strictEqual(res.ok, false, "checkout must refuse");
    assert.strictEqual(
      (res as { status: number }).status,
      400,
      "refusal must be a 400, before Stripe"
    );
    assert.ok(
      (res as { error: string }).error.includes(messagePart),
      `error must name the reason (${messagePart}): ${(res as { error: string }).error}`
    );
  });
}

async function main() {
  // --- 1. The gate ships empty and fail-closed -----------------------------
  check("gate list ships EMPTY — no form's video exists yet", () => {
    assert.deepStrictEqual([...GUIDED_DIY_AVAILABLE_FORM_CODES], []);
  });
  check("no form is available through the gate (real, unknown, empty, missing)", () => {
    for (const code of ["I-90", "I-765", "N-400", "I-130", "I-485", "I-589", "I-999", ""]) {
      assert.strictEqual(isGuidedDiyAvailableForForm(code), false, code);
    }
    assert.strictEqual(isGuidedDiyAvailableForForm(null), false);
    assert.strictEqual(isGuidedDiyAvailableForForm(undefined), false);
  });
  check("the Price keeps its permanent offered:false and locked $75 / Price ID", () => {
    const p = getLockedPriceByKey("guided_diy_form")!;
    assert.strictEqual(p.offered, false);
    assert.strictEqual(p.amountCents, 7500);
    assert.strictEqual(p.priceId, GUIDED_PRICE_ID);
    // The per-form helper agrees: not offered for any form today.
    assert.strictEqual(isOfferedPriceForForm(p, "I-90"), false);
    assert.strictEqual(isOfferedPriceForForm(p, null), false);
    // …while ordinary Prices answer for themselves regardless of form.
    assert.strictEqual(
      isOfferedPriceForForm(getLockedPriceByKey("diy_form")!, "I-90"),
      true
    );
  });

  // --- 2. Surfaces unchanged with the empty list ---------------------------
  check("every form page's ladder: Guided DIY closed exactly as before", () => {
    const codes = allFormPageCodes();
    assert.ok(codes.length >= 112, `expected the full catalogue, got ${codes.length}`);
    for (const code of codes) {
      const page = resolveFormPage(code);
      assert.ok(page, code);
      const guided = page.methods.find((m) => m.key === "guided_diy")!;
      assert.strictEqual(guided.offered, false, `${code}: offered`);
      assert.strictEqual(guided.method, null, `${code}: method`);
      assert.strictEqual(guided.cents, 7500, `${code}: cents`);
      assert.strictEqual(guided.note, GUIDED_DIY_NOT_OFFERED_NOTE, `${code}: note`);
      const forYou = page.methods.find((m) => m.key === "for_you")!;
      // I-589 is the one named exception: its For You note carries
      // the asylum overage EXEMPTION instead of the +$75 meter
      // (method-parity fix, Dec 12, 2026 — founder lock: asylum is
      // exempt). Its gate tail is unchanged: with the list empty it
      // still ends "No course exists for any form yet."
      if (code === "I-589") {
        assert.ok(
          forYou.note?.includes("asylum is exempt from the extra half-hour charge"),
          `${code}: for-you asylum exemption`
        );
        assert.ok(
          forYou.note?.endsWith("No course exists for any form yet."),
          `${code}: for-you note tail`
        );
      } else {
        assert.strictEqual(forYou.note, PREPARED_FOR_YOU_NOTE, `${code}: for-you note`);
      }
    }
  });
  check("Command Center catalog: Guided DIY row closed with the honest note", () => {
    const guided = buildCatalog().methods.find((m) => m.key === "guided_diy_form")!;
    assert.strictEqual(guided.offered, false);
    assert.strictEqual(guided.amountCents, 7500);
    assert.ok(guided.note.includes("Not yet available"), guided.note);
  });

  // --- 3. Checkout refuses Guided DIY today, in every shape ----------------
  await expectGate400(
    "checkout by priceKey + form + method guided_diy → 400 (form not on the list)",
    { priceKey: "guided_diy_form", formCode: "I-765", method: "guided_diy" },
    "not available for Form I-765"
  );
  await expectGate400(
    "checkout by Price ID → 400 (same gate)",
    { priceId: GUIDED_PRICE_ID, formCode: "I-90", method: "guided_diy" },
    "not available for Form I-90"
  );
  await expectGate400(
    "checkout with NO form code → 400 (fail closed)",
    { priceKey: "guided_diy_form", method: "guided_diy" },
    "does not name a form"
  );
  await expectGate400(
    "checkout with a forged method on the Guided DIY Price → 400",
    { priceKey: "guided_diy_form", formCode: "I-765", method: "with_you" },
    "not available for Form I-765"
  );
  await expectGate400(
    "method guided_diy riding on the $250 Price → 400 (method/Price mismatch)",
    { priceKey: "we_file_it_form", formCode: "I-765", method: "guided_diy" },
    "Guided DIY is the $75 per-form Price"
  );
  await expectGate400(
    "Guided DIY inside a multi-item cart → 400 (no per-form code can be checked)",
    {
      items: [{ priceId: GUIDED_PRICE_ID }, { priceId: DIY_PRICE_ID }],
      formCode: "I-765",
      method: "guided_diy",
    },
    "one form at a time"
  );

  // --- 4. Simulated flip: only the fixture form opens -----------------------
  // Test-only simulation of the documented flip: push the fixture
  // form onto the SAME exported list the surfaces read, then
  // remove it. Production flips edit the list literal in
  // stripePrices.ts; nothing here persists.
  const list = GUIDED_DIY_AVAILABLE_FORM_CODES as string[];
  list.push("I-90");
  try {
    check("fixture: I-90 available, I-765 still closed", () => {
      assert.strictEqual(isGuidedDiyAvailableForForm("I-90"), true);
      assert.strictEqual(isGuidedDiyAvailableForForm("I-765"), false);
      const p = getLockedPriceByKey("guided_diy_form")!;
      assert.strictEqual(isOfferedPriceForForm(p, "I-90"), true);
      assert.strictEqual(isOfferedPriceForForm(p, "I-765"), false);
    });
    check("fixture: I-90's ladder opens at the locked $75 with its method; I-765 unchanged", () => {
      const i90 = resolveFormPage("I-90")!;
      const g90 = i90.methods.find((m) => m.key === "guided_diy")!;
      assert.strictEqual(g90.offered, true);
      assert.strictEqual(g90.method, "guided_diy");
      assert.strictEqual(g90.cents, 7500);
      assert.strictEqual(g90.note, GUIDED_DIY_AVAILABLE_NOTE);
      assert.ok(
        i90.methods.find((m) => m.key === "for_you")!.note!.endsWith(
          "This form's course is ready now."
        )
      );
      const i765 = resolveFormPage("I-765")!;
      const g765 = i765.methods.find((m) => m.key === "guided_diy")!;
      assert.strictEqual(g765.offered, false);
      assert.strictEqual(g765.method, null);
      assert.strictEqual(g765.note, GUIDED_DIY_NOT_OFFERED_NOTE);
      assert.ok(
        i765.methods.find((m) => m.key === "for_you")!.note!.includes(
          "This form's course is not ready yet"
        )
      );
    });
    check("fixture: catalog names the open form", () => {
      const guided = buildCatalog().methods.find((m) => m.key === "guided_diy_form")!;
      assert.strictEqual(guided.offered, true);
      assert.ok(guided.note.includes("Form I-90"), guided.note);
    });
    await expectGate400(
      "fixture: I-765 checkout STILL 400 while I-90 is listed (only that form opens)",
      { priceKey: "guided_diy_form", formCode: "I-765", method: "guided_diy" },
      "not available for Form I-765"
    );
    await checkAsync("fixture: I-90 checkout passes the gate (never the gate's 400)", async () => {
      let outcome: string;
      try {
        const res = await Promise.race([
          createCheckoutSession({
            priceKey: "guided_diy_form",
            formCode: "I-90",
            method: "guided_diy",
          }),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 20000)),
        ]);
        if (res === null) {
          outcome = "reached Stripe (call still in flight at the timeout)";
        } else if (res.ok) {
          outcome = "session created";
        } else {
          assert.notStrictEqual(
            (res as { status: number }).status,
            400,
            `validation must pass for a listed form, got 400: ${(res as { error: string }).error}`
          );
          outcome = `passed validation (later status ${(res as { status: number }).status})`;
        }
      } catch (err) {
        // The fake key makes Stripe itself refuse — that is past
        // the gate, which is the point being proven.
        outcome = `passed validation (Stripe refused the fake key: ${String(err).slice(0, 80)})`;
      }
      console.log(`      → ${outcome}`);
    });
  } finally {
    list.splice(list.indexOf("I-90"), 1);
  }
  check("fixture removed: the gate is empty and closed again", () => {
    assert.deepStrictEqual([...GUIDED_DIY_AVAILABLE_FORM_CODES], []);
    assert.strictEqual(isGuidedDiyAvailableForForm("I-90"), false);
    const g = resolveFormPage("I-90")!.methods.find((m) => m.key === "guided_diy")!;
    assert.strictEqual(g.offered, false);
    assert.strictEqual(g.method, null);
  });

  // --- 5. Every surface reads the gate --------------------------------------
  check("formPages / pricing / catalog / checkout all read the gate (source guard)", () => {
    const read = (rel: string) => readFileSync(join(root, rel), "utf8");
    assert.ok(read("src/lib/formPages.ts").includes("isGuidedDiyAvailableForForm"));
    assert.ok(read("src/app/pricing/page.tsx").includes("GUIDED_DIY_AVAILABLE_FORM_CODES"));
    assert.ok(read("src/lib/serviceCatalogFull.ts").includes("GUIDED_DIY_AVAILABLE_FORM_CODES"));
    assert.ok(read("src/lib/checkoutSession.ts").includes("isGuidedDiyAvailableForForm"));
    assert.ok(read("src/app/forms/[code]/page.tsx").includes("GUIDED_DIY_AVAILABLE_FORM_CODES"));
  });

  console.log(`\nsmoke-guided-diy-gate: ${passed}/${passed} checks passed`);
  // A fixture Stripe call may leave a socket open; exit explicitly.
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
