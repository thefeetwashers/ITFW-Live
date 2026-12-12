// Smoke test: select-your-forms bundles (Dec 11, 2026) —
// Bundle 11 repriced by the founder, then the model generalized
// to every bundle. Proves:
//   1. Every bundle page except the Asylum fixed package and the
//      $0 Universal Supporting bundle carries a selection model;
//      required billable forms are locked, $0-count forms are
//      "included" lines at $0.
//   2. Full-set continuity: selecting every billable form prices
//      EXACTLY at the bundle's previous locked page price (Family
//      $999 with the $251 saving; VAWA $750; K-1 $1,500; ...) via
//      the bundle's own fixed Price — except Bundle 11, whose full
//      set is 4 x $250 = $1,000 in per-form lines.
//   3. Selector math at reduced selections: Family without I-765
//      is 4 x $250 = $1,000 with NO saving; Bundle 11 prices
//      1/2/3/4 ticked forms at $250/$500/$750/$1,000 and I-539A
//      counts (founder override); $0 forms never change a total.
//   4. A required form can never be left out — the validator
//      rejects the submission, and createCheckoutSession returns
//      400 for it BEFORE Stripe is touched.
//   5. A forged total is rejected: createCheckoutSession with a
//      bundleSelection + a wrong expectedTotalCents is a 400; the
//      same call with the right total passes validation (501
//      Stripe-not-configured in this environment, or ok).
//   6. A selection cannot ride beside a Price or a Pay-in-3 plan.
//   7. Surfaces: the pricing page states no flat Bundle 11 price
//      and carries the Family full-set condition; the bundle page
//      renders the selector; the static homepage states the
//      per-form wording for Bundle 11 and the Family condition.
// Run with: npx -y tsx scripts/smoke-bundle-selection.ts
import { readFileSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert";

import { BUNDLE_PAGES, resolveBundlePage } from "../src/lib/bundlePages";
import {
  buildBundleSelectionModel,
  validateBundleSelection,
} from "../src/lib/bundleSelection";
import { createCheckoutSession } from "../src/lib/checkoutSession";

const root = join(__dirname, "..");
let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`  ok ${passed}. ${name}`);
}

async function main() {
  // --- 1. Model coverage -------------------------------------------------
  const models = new Map<string, NonNullable<ReturnType<typeof buildBundleSelectionModel>>>();
  for (const def of BUNDLE_PAGES) {
    const model = buildBundleSelectionModel(def);
    if (def.slug === "universal-supporting") {
      assert.strictEqual(model, null, `${def.slug} must carry no selector`);
    } else {
      assert.ok(model, `${def.slug} must carry a selection model`);
      models.set(def.slug, model);
    }
  }
  check("selector on every bundle page except Supporting ($0) — humanitarian tracks included", () => {});
  assert.strictEqual(models.size, 17);

  for (const [slug, model] of models) {
    check(`${slug}: required ⊆ billable, defaults sane, $0 lines priced $0`, () => {
      for (const code of model.requiredCodes) {
        assert.ok(model.billableCodes.includes(code), `${slug}: required ${code} must be billable`);
      }
      for (const entry of model.entries) {
        if (entry.kind === "included") assert.strictEqual(entry.priceCents, 0);
        else if (slug === "humanitarian-asylum" && entry.code === "I-589") {
          assert.strictEqual(entry.priceCents, 85000, "the asylum core carries the $850 Stage 1 base");
        } else assert.strictEqual(entry.priceCents, 25000);
        // Founder amendment (Dec 11, 2026 ~4:08 PM EST): ONLY the
        // required forms start ticked — every optional form starts
        // UNSELECTED in every bundle, Bundle 11 included.
        if (entry.kind === "required") assert.strictEqual(entry.defaultSelected, true);
        if (entry.kind === "optional") assert.strictEqual(entry.defaultSelected, false);
      }
      assert.deepStrictEqual(model.defaultSelectedCodes, model.requiredCodes);
      if (slug === "extend-change-status") {
        assert.deepStrictEqual(model.defaultSelectedCodes, []);
        assert.deepStrictEqual(model.billableCodes, ["I-539", "I-539A", "I-134", "I-765"]);
        assert.deepStrictEqual(model.requiredCodes, []);
        assert.strictEqual(model.fixedPriceId, null);
      }
    });
  }

  // --- 1b. The page opens at the required-core price ----------------------
  for (const [slug, model] of models) {
    check(`${slug}: opening selection prices at the required core`, () => {
      if (model.requiredCodes.length === 0) {
        // Bundle 11 opens with nothing ticked — an empty selection
        // is not a buyable checkout (the button stays disabled).
        assert.ok(!validateBundleSelection(slug, model.defaultSelectedCodes).ok);
        return;
      }
      const v = validateBundleSelection(slug, model.defaultSelectedCodes);
      assert.ok(v.ok, `${slug} opening selection must validate`);
      if (model.isTrack) {
        assert.strictEqual(v.mode, "track");
        const expected = model.entries
          .filter((e) => e.defaultSelected)
          .reduce((sum, e) => sum + e.priceCents, 0);
        assert.strictEqual(v.totalCents, expected, `${slug} opens at its track core`);
        assert.strictEqual(v.savingCents, 0);
      } else if (model.requiredCodes.length === model.billableCodes.length) {
        assert.strictEqual(v.mode, "fixed");
        assert.strictEqual(v.totalCents, model.fixedPriceCents);
      } else {
        assert.strictEqual(v.mode, "per_form");
        assert.strictEqual(v.totalCents, model.requiredCodes.length * 25000);
        assert.strictEqual(v.savingCents, 0);
      }
    });
  }
  check("family opens at its required core: I-130 + I-485 + I-864 = $750, no saving", () => {
    const fam = models.get("family-adjustment")!;
    assert.deepStrictEqual(fam.defaultSelectedCodes, ["I-130", "I-485", "I-864"]);
    const v = validateBundleSelection("family-adjustment", fam.defaultSelectedCodes);
    assert.ok(v.ok);
    assert.strictEqual(v.totalCents, 75000);
    assert.strictEqual(v.mode, "per_form");
    assert.strictEqual(v.savingCents, 0);
  });

  check("family: I-130A and I-693 are $0 included lines", () => {
    const fam = models.get("family-adjustment")!;
    for (const code of ["I-130A", "I-693"]) {
      const entry = fam.entries.find((e) => e.code === code);
      assert.ok(entry, `family must list ${code}`);
      assert.strictEqual(entry.kind, "included");
      assert.strictEqual(entry.priceCents, 0);
    }
    assert.deepStrictEqual(fam.billableCodes, ["I-130", "I-485", "I-864", "I-765", "I-131"]);
  });

  // --- 2. Full-set continuity ---------------------------------------------
  for (const def of BUNDLE_PAGES) {
    const model = models.get(def.slug);
    if (!model) continue;
    check(`${def.slug}: full selection prices exactly as specified`, () => {
      const v = validateBundleSelection(def.slug, model.billableCodes);
      assert.ok(v.ok, `${def.slug} full selection must validate`);
      if (def.slug === "extend-change-status") {
        assert.strictEqual(v.mode, "per_form");
        assert.strictEqual(v.totalCents, 100000);
      } else if (model.isTrack) {
        // Tracks price by selection — the full Stage-2 selection
        // is the core plus every tick, never a flat bundle price.
        assert.strictEqual(v.mode, "track");
        const expected = model.entries
          .filter((e) => e.kind !== "included")
          .reduce((sum, e) => sum + e.priceCents, 0);
        assert.strictEqual(v.totalCents, expected, `${def.slug}: full track selection`);
        assert.strictEqual(v.savingCents, 0);
      } else {
        const pagePrice = resolveBundlePage(def).priceCents;
        assert.strictEqual(v.totalCents, pagePrice, `${def.slug}: full set must equal the locked page price`);
        assert.strictEqual(v.mode, "fixed");
        assert.strictEqual(v.savingCents, def.slug === "family-adjustment" ? 25100 : 0);
      }
    });
  }

  // --- 2b. Humanitarian track math (founder correction, Dec 11) ------------
  check("asylum: core = $850 base line only; +1 Stage 2 tick = $1,100", () => {
    const core = validateBundleSelection("humanitarian-asylum", ["I-589"]);
    assert.ok(core.ok);
    assert.strictEqual(core.mode, "track");
    assert.strictEqual(core.totalCents, 85000);
    assert.deepStrictEqual(core.lines, [
      { priceId: "price_1UlXmQPfd9SRUcvhv061SIxR", quantity: 1 },
    ]);
    const plus = validateBundleSelection("humanitarian-asylum", ["I-589", "I-765"]);
    assert.ok(plus.ok);
    assert.strictEqual(plus.totalCents, 110000);
    assert.strictEqual(plus.lines.length, 2);
    assert.strictEqual(plus.lines[1].quantity, 1);
    assert.ok(!validateBundleSelection("humanitarian-asylum", ["I-765"]).ok, "the I-589 core cannot be left out");
  });
  check("u-visa: core $250; + I-192 + I-765 = $750; Supplement B never charged", () => {
    const core = validateBundleSelection("humanitarian-u-visa", ["I-918"]);
    assert.ok(core.ok);
    assert.strictEqual(core.totalCents, 25000);
    const full = validateBundleSelection("humanitarian-u-visa", ["I-918", "I-192", "I-765"]);
    assert.ok(full.ok);
    assert.strictEqual(full.totalCents, 75000);
    const withSuppB = validateBundleSelection("humanitarian-u-visa", ["I-918", "I-918 Supplement B"]);
    assert.ok(withSuppB.ok);
    assert.strictEqual(withSuppB.totalCents, 25000);
  });
  check("vawa: core $250; I-360 + I-485 + I-765 = $750 by selection (no flat price, no saving); full Stage 2 = $1,250", () => {
    const core = validateBundleSelection("humanitarian-vawa", ["I-360"]);
    assert.ok(core.ok);
    assert.strictEqual(core.totalCents, 25000);
    assert.strictEqual(core.mode, "track");
    const old750 = validateBundleSelection("humanitarian-vawa", ["I-360", "I-485", "I-765"]);
    assert.ok(old750.ok);
    assert.strictEqual(old750.totalCents, 75000);
    assert.strictEqual(old750.mode, "track", "the $750 is a selection total, never the flat path Price");
    assert.strictEqual(old750.savingCents, 0);
    const full = validateBundleSelection("humanitarian-vawa", ["I-360", "I-485", "I-192", "I-765", "I-131"]);
    assert.ok(full.ok);
    assert.strictEqual(full.totalCents, 125000);
    assert.strictEqual(full.savingCents, 0);
  });
  check("I-864W (the I-864 exemption line) is a $0 included line and is never charged", () => {
    const vawa = models.get("humanitarian-vawa")!;
    const entry = vawa.entries.find((e) => e.code === "I-864 exemption");
    assert.ok(entry, "the VAWA page must carry the I-864 exemption line");
    assert.strictEqual(entry.kind, "included");
    assert.strictEqual(entry.priceCents, 0);
    const v = validateBundleSelection("humanitarian-vawa", ["I-360", "I-864 exemption"]);
    assert.ok(v.ok);
    assert.strictEqual(v.totalCents, 25000);
  });
  check("protected lane intact: safety copy + clerical boundary + attorney door on the track pages", () => {
    const defs = Object.fromEntries(BUNDLE_PAGES.map((d) => [d.slug, d]));
    assert.ok(defs["humanitarian-vawa"].why.includes("confidential by law"));
    assert.ok(defs["humanitarian-asylum"].why.includes("we never invent them"));
    assert.ok(defs["humanitarian-u-visa"].why.includes("Supplement B is not optional"));
    const page = readFileSync(join(root, "src/app/bundles/[slug]/page.tsx"), "utf8");
    assert.ok(page.includes("CLERICAL_BOUNDARY"));
    assert.ok(page.includes("ATTORNEY_RECOMMENDED_LABEL"));
    assert.ok(page.includes("ASYLUM_ONE_YEAR_WARNING"));
    assert.ok(page.includes("PageLeadCapture"), "the ungated lead/safety capture stays on every bundle page");
  });
  check("no surface states a flat $750 for VAWA", () => {
    const pricing = readFileSync(join(root, "src/app/pricing/page.tsx"), "utf8");
    const vawaRow = pricing.split("\n").find((l) => l.includes("humanitarian-vawa")) ?? "";
    assert.ok(vawaRow.includes("Stage 2 forms $250 each"));
    assert.ok(!vawaRow.includes("$750"), "the pricing row must not state $750 for VAWA");
    const meta = BUNDLE_PAGES.find((d) => d.slug === "humanitarian-vawa")!.metaDescription;
    assert.ok(!meta.includes("$750"));
    const home = readFileSync(join(root, "../static-site/index.html"), "utf8");
    assert.ok(home.includes("VAWA <b>$250 per form</b> — core $250; Stage 2 forms $250 each"));
    assert.ok(!home.includes("VAWA $750"));
    assert.ok(!home.includes("VAWA <b>$750</b>"));
  });

  // --- 3. Selector math -----------------------------------------------------
  check("family: full set $999 fixed with the $251 saving", () => {
    const v = validateBundleSelection("family-adjustment", ["I-130", "I-485", "I-864", "I-765", "I-131"]);
    assert.ok(v.ok);
    assert.strictEqual(v.totalCents, 99900);
    assert.strictEqual(v.mode, "fixed");
    assert.strictEqual(v.savingCents, 25100);
  });
  check("family: without I-765 -> 4 x $250 = $1,000, NO saving", () => {
    const v = validateBundleSelection("family-adjustment", ["I-130", "I-485", "I-864", "I-131"]);
    assert.ok(v.ok);
    assert.strictEqual(v.totalCents, 100000);
    assert.strictEqual(v.mode, "per_form");
    assert.strictEqual(v.savingCents, 0);
  });
  check("family: required-only -> 3 x $250 = $750", () => {
    const v = validateBundleSelection("family-adjustment", ["I-130", "I-485", "I-864"]);
    assert.ok(v.ok);
    assert.strictEqual(v.totalCents, 75000);
  });
  check("family: $0 forms in the submission never change the total", () => {
    const v = validateBundleSelection("family-adjustment", ["I-130", "I-130A", "I-485", "I-864", "I-693", "I-765", "I-131"]);
    assert.ok(v.ok);
    assert.strictEqual(v.totalCents, 99900);
  });
  check("bundle 11: 1/2/3/4 forms = $250/$500/$750/$1,000, always per-form lines", () => {
    const cases: [string[], number][] = [
      [["I-539"], 25000],
      [["I-539", "I-539A"], 50000],
      [["I-539", "I-539A", "I-134"], 75000],
      [["I-539", "I-539A", "I-134", "I-765"], 100000],
      [["I-539A"], 25000], // the founder override: I-539A counts
      [["I-765"], 25000],
    ];
    for (const [forms, total] of cases) {
      const v = validateBundleSelection("extend-change-status", forms);
      assert.ok(v.ok, forms.join("+"));
      assert.strictEqual(v.totalCents, total, forms.join("+"));
      assert.strictEqual(v.mode, "per_form");
      assert.strictEqual(v.savingCents, 0);
    }
  });
  check("tps: without the optional I-131 -> 2 x $250 = $500 per-form; full set = $750 fixed", () => {
    const reduced = validateBundleSelection("tps", ["I-821", "I-765"]);
    assert.ok(reduced.ok);
    assert.strictEqual(reduced.totalCents, 50000);
    assert.strictEqual(reduced.mode, "per_form");
    const full = validateBundleSelection("tps", ["I-821", "I-765", "I-131"]);
    assert.ok(full.ok);
    assert.strictEqual(full.totalCents, 75000);
    assert.strictEqual(full.mode, "fixed");
  });
  check("consular: both billable forms are required — I-130 alone is rejected, full set = $500 fixed", () => {
    assert.ok(!validateBundleSelection("consular-family", ["I-130"]).ok);
    const full = validateBundleSelection("consular-family", ["I-130", "I-864"]);
    assert.ok(full.ok);
    assert.strictEqual(full.totalCents, 50000);
    assert.strictEqual(full.mode, "fixed");
  });

  // --- 4. Required forms cannot be left out ---------------------------------
  for (const [slug, model] of models) {
    if (model.requiredCodes.length === 0) continue;
    check(`${slug}: leaving out required ${model.requiredCodes[0]} is rejected`, () => {
      const without = model.billableCodes.filter((c) => c !== model.requiredCodes[0]);
      const v = validateBundleSelection(slug, without);
      assert.ok(!v.ok, "validator must reject a missing required form");
    });
  }
  check("unknown form / unknown bundle / supporting selections are rejected", () => {
    assert.ok(!validateBundleSelection("tps", ["I-999"]).ok);
    assert.ok(!validateBundleSelection("no-such-bundle", ["I-821"]).ok);
    assert.ok(!validateBundleSelection("universal-supporting", ["G-1145"]).ok);
    assert.ok(!validateBundleSelection("tps", []).ok);
  });

  // --- 5 + 6. Checkout-level enforcement (before Stripe) ---------------------
  const tps = models.get("tps")!;
  const forged = await createCheckoutSession({
    bundleSelection: { slug: "tps", forms: tps.billableCodes },
    expectedTotalCents: 1,
  });
  check("checkout rejects a forged total (400, before Stripe)", () => {
    assert.strictEqual(forged.ok, false);
    assert.strictEqual((forged as { status: number }).status, 400);
  });
  const honest = await createCheckoutSession({
    bundleSelection: { slug: "tps", forms: tps.billableCodes },
    expectedTotalCents: 75000,
  });
  check("checkout accepts the honest total (passes validation)", () => {
    assert.ok(honest.ok || (honest as { status: number }).status === 501);
  });
  const missingRequired = await createCheckoutSession({
    bundleSelection: { slug: "family-adjustment", forms: ["I-485", "I-864", "I-765", "I-131"] },
    expectedTotalCents: 100000,
  });
  check("checkout rejects a selection missing a required form (400)", () => {
    assert.strictEqual(missingRequired.ok, false);
    assert.strictEqual((missingRequired as { status: number }).status, 400);
  });
  const mixed = await createCheckoutSession({
    bundleSelection: { slug: "tps", forms: tps.billableCodes },
    priceId: "price_1UlAz0Pfd9SRUcvhlSJoCXzi",
  });
  check("checkout rejects a selection riding beside a Price (400)", () => {
    assert.strictEqual(mixed.ok, false);
    assert.strictEqual((mixed as { status: number }).status, 400);
  });
  const payIn3 = await createCheckoutSession({
    bundleSelection: { slug: "tps", forms: tps.billableCodes },
    plan: "installments_3",
  });
  check("checkout rejects Pay in 3 on a bundle selection (400)", () => {
    assert.strictEqual(payIn3.ok, false);
    assert.strictEqual((payIn3 as { status: number }).status, 400);
  });

  // --- 7. Surfaces -------------------------------------------------------------
  check("pricing page: no flat Bundle 11 price; Family condition stated", () => {
    const pricing = readFileSync(join(root, "src/app/pricing/page.tsx"), "utf8");
    assert.ok(pricing.includes('"$250 per form — select your forms ($250–$1,000)"'));
    assert.ok(pricing.includes('save: "$251 (full set only)"'));
    assert.ok(pricing.includes('"$250 per form — build your bundle (full set $1,500)"'));
    const extendRow = pricing.split("\n").find((l) => l.includes("extend-change-status")) ?? "";
    assert.ok(!extendRow.includes('price: "$250"'), "Bundle 11 row must not state a flat $250");
  });
  check("bundle page renders the selector; selector carries the lock + $0 copy", () => {
    const page = readFileSync(join(root, "src/app/bundles/[slug]/page.tsx"), "utf8");
    assert.ok(page.includes("BundleSelectorBlock"));
    assert.ok(page.includes("buildBundleSelectionModel"));
    const selector = readFileSync(join(root, "src/components/bundles/BundleSelectorBlock.tsx"), "utf8");
    assert.ok(selector.includes("Required — this bundle cannot work without it."));
    assert.ok(selector.includes("$0 — included"));
    assert.ok(selector.includes("expectedTotalCents"));
    assert.ok(selector.includes("Add only the forms your case needs."));
  });
  check("static homepage: Bundle 11 + Family wording updated", () => {
    const home = readFileSync(join(root, "../static-site/index.html"), "utf8");
    assert.ok(home.includes("<b>$250 per form</b> — select your forms ($250–$1,000)"));
    assert.ok(home.includes("full set of 5 forms: you save $251"));
    assert.ok(home.includes("<b>$250 per form</b> — build your bundle (full set $1,500)"));
  });

  console.log(`\nsmoke-bundle-selection: ${passed} checks passed`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
