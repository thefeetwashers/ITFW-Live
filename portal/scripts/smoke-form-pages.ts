// Smoke test: Every Form, Full Page (Dec 11, 2026, Part 1) —
// /forms/<code> for the full catalog (105 CATALOG_FORM_CODES plus
// the BUNDLE_TEMPLATES codes), each with the documents-needed
// checklist preview, the method ladder + calculation model, and
// the locked buy states. Form names link to these pages from the
// bundle pages, the pricing page, the service catalog and the
// homepage — and every link target resolves to a real page model.
// Run with:
//   npx -y tsx scripts/smoke-form-pages.ts
// (tsx is NOT a project dependency; it is fetched on demand for
// this test only, as in the other smoke scripts.)
//
// Proves:
//   1. Coverage: every CATALOG_FORM_CODES code resolves a page
//      model; the template / combo codes keep resolving too.
//   2. Checklist items only ever come from template / bundles data
//      (spot-checked, incl. a form whose source is "none").
//   3. AR-11 = 1970 cents, single price, no ladder, no method.
//   4. Guided DIY is wired but NOT offered and cannot be selected
//      (no method value).
//   5. UNPRICED_FORMS + G-28 / G-28I have no buy price at all.
//   6. Unconfirmed-fee forms carry FEE_FALLBACK_TEXT; a total is
//      only computable when every government figure is confirmed.
//   7. Every "usually filed with" slug exists in BUNDLE_PAGES and
//      its price is the locked bundle price.
//   8. The I-765 fee lines carry both the standalone figures and
//      the $260 figure; I-589 carries the $100 + $105/yr lines and
//      the asylum-bundle note data.
//   9. Deadline chips come only from existing data (I-751, I-589,
//      N-400, I-90) — and no other form gets one.
//  10. Linking: bundle-page per-form sections link to existing
//      /forms/<code> routes (Family + K-1 spot-checks); no
//      DS-260 / DS-160 dead links anywhere on the linked surfaces.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert";

import { CATALOG_FORM_CODES } from "../src/lib/catalogAudit";
import { BUNDLE_TEMPLATES } from "../src/lib/bundles";
import { BUNDLE_PAGES, resolveBundlePage } from "../src/lib/bundlePages";
import { LOCKED_PRICE_BY_KEY } from "../src/lib/stripePrices";
import { UNPRICED_FORM_CODES } from "../src/lib/quotedForms";
import {
  allFormPageCodes,
  formPageExists,
  resolveFormPage,
  FEE_FALLBACK_TEXT,
  GUIDED_DIY_NOT_OFFERED_NOTE,
} from "../src/lib/formPages";

const ROOT = join(__dirname, "..");
const FORM_PAGE_SRC = readFileSync(
  join(ROOT, "src", "app", "forms", "[code]", "page.tsx"),
  "utf8"
);
const BUY_BOX_SRC = readFileSync(
  join(ROOT, "src", "components", "forms", "FormBuyBox.tsx"),
  "utf8"
);
const BUNDLE_PAGE_SRC = readFileSync(
  join(ROOT, "src", "app", "bundles", "[slug]", "page.tsx"),
  "utf8"
);
const PRICING_SRC = readFileSync(
  join(ROOT, "src", "app", "pricing", "page.tsx"),
  "utf8"
);
const CATALOG_SRC = readFileSync(
  join(ROOT, "src", "components", "portal", "ServiceCatalog.tsx"),
  "utf8"
);
const HOME_SRC = readFileSync(join(ROOT, "src", "app", "page.tsx"), "utf8");

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`ok ${passed} - ${name}`);
}

// ---- 1. Coverage -------------------------------------------------------------
check("every catalog code resolves a page model (105 forms)", () => {
  assert.equal(CATALOG_FORM_CODES.length, 105);
  for (const code of CATALOG_FORM_CODES) {
    const page = resolveFormPage(code);
    assert.ok(page, `${code} must resolve a page model`);
    assert.equal(page!.code, code);
    assert.ok(page!.name.length > 0, `${code} must have a name`);
    assert.ok(page!.guide, `${code} must carry its filing guide`);
  }
});

check("template + combo codes keep resolving; unknown codes do not", () => {
  const codes = allFormPageCodes();
  assert.equal(new Set(codes).size, codes.length, "codes must be deduped");
  for (const t of BUNDLE_TEMPLATES) {
    assert.ok(codes.includes(t.formCode), `${t.formCode} missing`);
    assert.ok(resolveFormPage(t.formCode), `${t.formCode} must resolve`);
  }
  const comboOnly = BUNDLE_TEMPLATES.filter(
    (t) => !CATALOG_FORM_CODES.includes(t.formCode)
  ).length;
  assert.equal(codes.length, 105 + comboOnly, "105 catalog + combo-only codes");
  assert.equal(resolveFormPage("I-999"), null);
  assert.equal(resolveFormPage("DS-260"), null, "DS-260 has no form page");
  assert.equal(formPageExists("DS-160"), false);
});

// ---- 2. Checklist provenance ---------------------------------------------------
check("checklist items only ever come from template / bundles data", () => {
  for (const code of allFormPageCodes()) {
    const page = resolveFormPage(code)!;
    if (page.checklist.source === "none") {
      assert.equal(page.checklist.totalItems, 0, `${code}: none means none`);
      assert.equal(page.checklist.freeItems.length, 0);
    } else {
      assert.ok(page.checklist.totalItems > 0, `${code}: sourced but empty`);
      assert.ok(page.checklist.freeItems.length <= 2, `${code}: >2 free items`);
      assert.equal(
        page.checklist.hiddenCount,
        page.checklist.totalItems - page.checklist.freeItems.length
      );
    }
  }
});

check("spot-checks: template, bundles, shared-template and none sources", () => {
  const i130 = resolveFormPage("I-130")!;
  assert.equal(i130.checklist.source, "bundles");
  assert.equal(i130.checklist.totalItems, 5);
  assert.equal(i130.checklist.freeItems.length, 2);
  assert.equal(i130.checklist.hiddenCount, 3);

  const i485 = resolveFormPage("I-485")!;
  assert.equal(i485.checklist.source, "bundles");

  const i693 = resolveFormPage("I-693")!;
  assert.equal(i693.checklist.source, "template", "I-693 items live in the I-485 template");

  const i765 = resolveFormPage("I-765")!;
  assert.equal(i765.checklist.source, "bundles", "I-765 has a bundles.ts template");

  // A form with no checklist data in any source: honest "none".
  const noneCodes = allFormPageCodes().filter(
    (c) => resolveFormPage(c)!.checklist.source === "none"
  );
  assert.ok(noneCodes.length > 0, "some forms honestly have no checklist data");
  for (const c of ["I-956K", "N-644", "G-1041"]) {
    assert.ok(noneCodes.includes(c), `${c} should have source "none"`);
  }
});

// ---- 3 + 4. AR-11 and the ladder ------------------------------------------------
check("AR-11 = 1970 cents, single price, no ladder, no method", () => {
  const ar11 = resolveFormPage("AR-11")!;
  assert.equal(ar11.buyKind, "ar11");
  assert.equal(ar11.buyPriceCents, 1970);
  assert.equal(ar11.buyPriceKey, "ar11");
  assert.equal(LOCKED_PRICE_BY_KEY.ar11.amountCents, 1970);
  // The buy box sends no method for AR-11 (page-level contract).
  assert.ok(BUY_BOX_SRC.includes("AR-11 and the I-140G flat price send NO method field"));
});

check("the ladder resolves from the locked Stripe map; Guided DIY not offered", () => {
  const page = resolveFormPage("I-485")!;
  assert.equal(page.buyKind, "ladder");
  const byKey = Object.fromEntries(page.methods.map((m) => [m.key, m]));
  assert.equal(byKey.diy.cents, LOCKED_PRICE_BY_KEY.diy_form.amountCents);
  assert.equal(byKey.diy.method, "diy");
  assert.equal(byKey.review.cents, 15000);
  assert.equal(byKey.review.method, "review");
  assert.equal(byKey.with_you.cents, 25000);
  assert.equal(byKey.with_you.method, "with_you");
  assert.equal(byKey.for_you.cents, 45000);
  assert.equal(byKey.for_you.method, "for_you");
  assert.ok(byKey.for_you.note?.includes("+$75 per extra half hour"));
  assert.ok(byKey.for_you.note?.includes("45 minutes"));
  const guided = byKey.guided_diy;
  assert.equal(guided.cents, 7500);
  assert.equal(guided.offered, false, "Guided DIY is wired but NOT offered");
  assert.equal(guided.method, null, "Guided DIY can never be selected");
  assert.equal(guided.note, GUIDED_DIY_NOT_OFFERED_NOTE);
  assert.equal(LOCKED_PRICE_BY_KEY.guided_diy_form.offered, false);
});

check("I-140G sells only at its locked flat price, no method", () => {
  const g = resolveFormPage("I-140G")!;
  assert.equal(g.buyKind, "flat");
  assert.equal(g.buyPriceKey, "i-140g_flat");
  assert.equal(g.buyPriceCents, 149900);
  assert.equal(g.buyPriceCents, LOCKED_PRICE_BY_KEY["i-140g_flat"].amountCents);
});

// ---- 5. No-sale states ------------------------------------------------------------
check("UNPRICED + G-28 forms have no buy price", () => {
  for (const code of UNPRICED_FORM_CODES) {
    const page = resolveFormPage(code)!;
    assert.equal(page.buyPriceCents, null, `${code} must have no buy price`);
    assert.equal(page.buyPriceKey, null);
    assert.ok(page.unpriced, `${code} must carry its quoted state`);
  }
  assert.equal(resolveFormPage("I-693")!.buyKind, "medical");
  for (const code of ["I-526E", "I-526", "I-829", "I-907"]) {
    assert.equal(resolveFormPage(code)!.buyKind, "quoted", code);
  }
  for (const code of ["G-28", "G-28I"]) {
    const page = resolveFormPage(code)!;
    assert.equal(page.buyKind, "attorney_only", code);
    assert.equal(page.buyPriceCents, null);
  }
  assert.equal(resolveFormPage("G-1450")!.buyKind, "included");
  assert.equal(resolveFormPage("I-130+NVC")!.buyKind, "bundle_template");
});

// ---- 6. Fee honesty ------------------------------------------------------------------
check("unconfirmed-fee forms carry FEE_FALLBACK_TEXT and no exact total", () => {
  const i130 = resolveFormPage("I-130")!;
  assert.ok(
    i130.govFeeLines.some((l) => l.feeText === FEE_FALLBACK_TEXT),
    "I-130's USCIS fee is TO BE CONFIRMED in the data"
  );
  assert.equal(i130.uscisComplete, false);
  const pending = resolveFormPage("I-956K")!;
  assert.equal(pending.govFeeLines.length, 1);
  assert.equal(pending.govFeeLines[0].feeText, FEE_FALLBACK_TEXT);
  assert.equal(pending.govFeeLines[0].feeCents, null);
  assert.equal(pending.uscisComplete, false);
  // A form whose every figure is confirmed CAN total: I-751 ($750).
  const i751 = resolveFormPage("I-751")!;
  assert.equal(i751.uscisComplete, true);
  assert.equal(i751.uscisKnownCents, 75000);
  // Multi-option fees are never summed: N-400.
  const n400 = resolveFormPage("N-400")!;
  assert.equal(n400.uscisComplete, false);
  assert.ok(n400.govFeeLines.some((l) => l.feeText.includes("$710 online")));
});

// ---- 7. Usually filed with --------------------------------------------------------------
check("every 'usually filed with' slug exists in BUNDLE_PAGES at the locked price", () => {
  const slugs = new Set(BUNDLE_PAGES.map((p) => p.slug));
  let refs = 0;
  for (const code of allFormPageCodes()) {
    const page = resolveFormPage(code)!;
    for (const ref of page.usuallyFiledWith) {
      refs += 1;
      assert.ok(slugs.has(ref.slug), `${code}: bad bundle slug ${ref.slug}`);
      const def = BUNDLE_PAGES.find((p) => p.slug === ref.slug)!;
      assert.equal(
        ref.priceCents,
        resolveBundlePage(def).priceCents,
        `${code}/${ref.slug}: price must be the locked bundle price`
      );
    }
  }
  assert.ok(refs > 0);
  const i485 = resolveFormPage("I-485")!;
  assert.ok(i485.usuallyFiledWith.some((b) => b.slug === "family-adjustment"));
  assert.equal(
    i485.usuallyFiledWith.find((b) => b.slug === "family-adjustment")!.priceCents,
    99900
  );
  assert.equal(resolveFormPage("I-956K")!.usuallyFiledWith.length, 0);
});

// ---- 8. Verified fee nuances ---------------------------------------------------------------
check("I-765 fee lines carry both the standalone and the $260 figures", () => {
  const i765 = resolveFormPage("I-765")!;
  const texts = i765.govFeeLines.map((l) => l.feeText).join(" | ");
  assert.ok(texts.includes("$470 online"), "standalone online figure");
  assert.ok(texts.includes("$520 paper"), "standalone paper figure");
  assert.ok(texts.includes("$260"), "$260 figure");
  assert.ok(
    texts.includes("pending fee-paid I-485 (filed after April 1, 2024)"),
    "$260 condition"
  );
  assert.ok(texts.includes("$570"), "TPS H.R. 1 figure");
  assert.ok(texts.includes("non-waivable"));
  assert.equal(i765.uscisComplete, false, "conditional figures are never summed");
});

check("I-589 carries $100, the annual fee in its honest unconfirmed state, the deadline and the $850 bundle data", () => {
  const i589 = resolveFormPage("I-589")!;
  const texts = i589.govFeeLines.map((l) => l.feeText).join(" | ");
  assert.ok(texts.includes("$100"));
  // S-14 (Dec 12, 2026 audit, founder-approved): the $105/year figure
  // is UNCONFIRMED — it must never be presented as locked or certain.
  assert.ok(texts.includes("not yet confirmed"), "annual fee carries its unconfirmed state");
  assert.ok(!texts.includes("$105/year"), "the unconfirmed $105/year figure is not stated as a fee");
  assert.ok(!texts.includes("non-waivable"), "no certainty claim on the annual fee");
  assert.ok(i589.deadlineChip?.includes("within 1 year"));
  assert.ok(
    i589.usuallyFiledWith.some((b) => b.slug === "humanitarian-asylum"),
    "the $850 all-in asylum bundle is the I-589 bundle ref"
  );
  assert.equal(
    i589.usuallyFiledWith.find((b) => b.slug === "humanitarian-asylum")!
      .priceCents,
    85000
  );
  assert.ok(FORM_PAGE_SRC.includes("/bundles/humanitarian-asylum"));
  // Parole H.R. 1 line on I-131.
  const i131 = resolveFormPage("I-131")!;
  assert.ok(
    i131.govFeeLines.some(
      (l) => l.feeText.includes("$1,050") && l.feeText.includes("non-waivable")
    )
  );
});

// ---- 9. Deadline chips -------------------------------------------------------------------------
check("deadline chips come only from existing data, only for the four forms", () => {
  assert.ok(resolveFormPage("I-751")!.deadlineChip?.includes("90-day window"));
  assert.ok(resolveFormPage("I-589")!.deadlineChip?.includes("within 1 year"));
  assert.ok(
    resolveFormPage("N-400")!.deadlineChip?.includes("file up to 90 days before")
  );
  assert.ok(resolveFormPage("I-90")!.deadlineChip, "I-90 card-expiry chip");
  for (const code of allFormPageCodes()) {
    if (!["I-751", "I-589", "N-400", "I-90"].includes(code)) {
      assert.equal(
        resolveFormPage(code)!.deadlineChip,
        null,
        `${code} must not invent a deadline chip`
      );
    }
  }
});

// ---- 10. Linking -------------------------------------------------------------------------------------
check("bundle page per-form sections link to existing /forms routes (Family + K-1)", () => {
  assert.ok(BUNDLE_PAGE_SRC.includes("formPageExists(baseFormCode(fc.code))"));
  assert.ok(BUNDLE_PAGE_SRC.includes("href={`/forms/${baseFormCode(fc.code)}`}"));
  assert.ok(BUNDLE_PAGE_SRC.includes("href={`/forms/${baseFormCode(f.code)}`}"));
  for (const slug of ["family-adjustment", "k1-fiance"]) {
    const page = resolveBundlePage(BUNDLE_PAGES.find((p) => p.slug === slug)!);
    for (const fc of page.formChecklists) {
      const base = fc.code.replace(/ \(Part 1\)$/, "");
      if (formPageExists(base)) {
        assert.ok(
          resolveFormPage(base),
          `${slug}/${fc.code}: link target must resolve to a page model`
        );
      }
    }
  }
  const family = resolveBundlePage(
    BUNDLE_PAGES.find((p) => p.slug === "family-adjustment")!
  );
  assert.ok(
    family.formChecklists.some((fc) => fc.code === "I-693 (Part 1)"),
    "family carries the I-693 (Part 1) display code"
  );
  assert.ok(formPageExists("I-693"), "its underlying code links to /forms/I-693");
  const k1 = resolveBundlePage(BUNDLE_PAGES.find((p) => p.slug === "k1-fiance")!);
  const ds160 = k1.formChecklists.find((fc) => fc.code === "DS-160");
  assert.ok(ds160, "K-1 carries a DS-160 section");
  assert.equal(
    formPageExists("DS-160"),
    false,
    "DS-160 has no /forms page — its section stays unlinked"
  );
});

check("no DS-260 / DS-160 dead links on any linked surface", () => {
  for (const [name, src] of [
    ["bundle page", BUNDLE_PAGE_SRC],
    ["pricing page", PRICING_SRC],
    ["service catalog", CATALOG_SRC],
    ["homepage", HOME_SRC],
    ["form page", FORM_PAGE_SRC],
  ] as const) {
    assert.ok(!src.includes('href="/forms/DS-260"'), `${name}: DS-260 dead link`);
    assert.ok(!src.includes('href="/forms/DS-160"'), `${name}: DS-160 dead link`);
    assert.ok(!src.includes("/forms/${\"DS-260\"}"), `${name}: DS-260 dead link`);
  }
  // Every hard-coded /forms/<code> link on the surfaces resolves.
  const surfaces = [BUNDLE_PAGE_SRC, PRICING_SRC, CATALOG_SRC, HOME_SRC];
  for (const src of surfaces) {
    for (const m of src.matchAll(/\/forms\/([A-Z0-9][A-Z0-9-]*)/g)) {
      assert.ok(
        formPageExists(m[1]),
        `/forms/${m[1]} is linked but has no page model`
      );
    }
  }
});

check("pricing, catalog and homepage carry the form links", () => {
  assert.ok(PRICING_SRC.includes("formCodes"));
  assert.ok(PRICING_SRC.includes("href={`/forms/${c}`}"));
  assert.ok(CATALOG_SRC.includes("href={`/forms/${bundle.formCode}`}"));
  assert.ok(HOME_SRC.includes("href={`/forms/${f}`}"));
});

check("the form page carries the documents-needed framing and the buy flow", () => {
  for (const needle of [
    "Your personal checklist starts with…",
    "the documents you need for Form",
    "The documents you need for this form open with your",
    "personal checklist when you start, built from the official",
    "generateStaticParams",
    "allFormPageCodes",
    "FormBuyBox",
    "Usually filed with",
    "See this bundle in full",
    "UNLOCK_G28",
    "LEVEL_MEANING",
    "COMPLETENESS_PROMISE",
    "(772) 971-6129",
    "TO BE CONFIRMED",
  ]) {
    assert.ok(FORM_PAGE_SRC.includes(needle), `form page missing: ${needle}`);
  }
  for (const needle of [
    '"use client"',
    'apiUrl("/api/checkout")',
    "Add to cart — check out securely",
    "window.location.assign(result.url)".replace("result.url", "data.url"),
    "Our preparation fees",
    "USCIS fees",
    "Paid to USCIS, never to us",
    "government fee confirmed before you pay",
    "Pay in 3",
    "disabled={!m.offered}",
  ]) {
    assert.ok(BUY_BOX_SRC.includes(needle), `buy box missing: ${needle}`);
  }
});

console.log(`\nsmoke-form-pages: ${passed}/${passed} checks passed`);
