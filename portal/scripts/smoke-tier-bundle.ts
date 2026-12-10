// Smoke test: Tier + bundle clarification (Dec 3, 2026, founder decision).
// Run with:  npx -y tsx scripts/smoke-tier-bundle.ts
// (tsx is NOT a project dependency; it is fetched on demand for this
// test only, as in scripts/smoke-final-sweep.ts.)
//
// FILE-ONLY. No Supabase, Stripe, SES, or USCIS call is made. It proves:
//   §1  The public site (static-site/index.html) presents the founder's
//       tier definitions: TIER_DESC == tierDescriptions TIER_MEANING,
//       the bundle table ($999/$1,799/$2,799, savings $528/$649/$451),
//       both badges (Standard "Most Popular", Premium "Best option"),
//       the 7-form bundle with I-130A free + I-693 free booking, the
//       completeness promise, Review $99 / Human Review $199, Pay in 3,
//       the free 15-minute call, nothing pre-selected — and no leftover
//       "Premium has no defined extras" wording.
//   §2  The portal tier definitions (serviceTiers.ts) now differentiate
//       the tiers by SERVICE per the founder's definitions: Basic does
//       not file/submit, Standard files but does not handle the online
//       submission / mailed package, Premium handles everything. Prices
//       unchanged (132 locked Stripe prices; bundle $999/$1,799/$2,799).
//   §3  Catalog completeness: every form with locked tier prices has a
//       bundle template with matching fees (the 4 missing ones — I-765
//       standalone, I-751, I-539, I-129F — were added); the three
//       combined bundles (I-130+NVC, I-821+I-765, I-821D+I-765) still
//       carry NO invented combined price (TO BE CONFIRMED); I-130A is
//       free with I-130; the N-400 USCIS fee line is the verified
//       $710/$760/$380/$0.
//   §4  Cross-surface: static and portal agree on prices, tier
//       meanings, and the completeness promise wording.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

import {
  BUNDLE_TEMPLATES,
  FAMILY_ADJUSTMENT_BUNDLE,
  SERVICE_CATALOG_ORDER,
} from "../src/lib/bundles";
import {
  SERVICE_TIERS,
  SINGLE_FORM_TIER_PRICES,
  TEMPLATE_ID_FOR_FORM,
  createCaseFromOrder,
  tierDef,
} from "../src/lib/serviceTiers";
import {
  TIER_MEANING,
  TIER_SHORT,
  TIER_BADGE,
  COMPLETENESS_PROMISE,
} from "../src/lib/tierDescriptions";
import {
  LOCKED_STRIPE_PRICES,
  LOCKED_STRIPE_PRICE_COUNT,
  LOCKED_PRICE_BY_KEY,
} from "../src/lib/stripePrices";
import { getTemplate } from "../src/lib/formChecklists";
import {
  BUNDLES_CHEATSHEET,
  BUNDLE_FORM_LANDING_CODES,
} from "../src/lib/bundleCheatsheet";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const html = readFileSync(
  path.join(__dirname, "..", "..", "static-site", "index.html"),
  "utf-8"
);

let passed = 0;
function check(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`ok ${passed} - ${name}`);
}

// --- §1. Public site tier presentation ------------------------------------
// TIER_DESC (the JS array the form + bundle pickers render) must equal
// the portal's TIER_MEANING exactly.
const tierDescMatch = html.match(/var TIER_DESC=\[(.*?)\];/s);
assert.ok(tierDescMatch, "TIER_DESC array exists in the static site");
const tierDescRaw = tierDescMatch[1];
const tierDescItems = [...tierDescRaw.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) =>
  m[1].replace(/\\"/g, '"')
);
check("static TIER_DESC has 3 entries", () => {
  assert.equal(tierDescItems.length, 3);
});
check("static TIER_DESC == portal TIER_MEANING (Basic)", () => {
  assert.equal(tierDescItems[0], TIER_MEANING.basic);
});
check("static TIER_DESC == portal TIER_MEANING (Standard)", () => {
  assert.equal(tierDescItems[1], TIER_MEANING.standard);
});
check("static TIER_DESC == portal TIER_MEANING (Premium)", () => {
  assert.equal(tierDescItems[2], TIER_MEANING.premium);
});
check("static bundle table: prices + savings + badges", () => {
  assert.ok(html.includes("$999") && html.includes("$1,799") && html.includes("$2,799"));
  assert.ok(html.includes("$528") && html.includes("$649") && html.includes("$451"));
  assert.ok(html.includes("Most Popular") && html.includes("Best option"));
});
check("static bundle lists all 7 forms; I-130A free; I-693 free booking", () => {
  assert.ok(html.includes("I-130, I-485, I-130A, I-864, I-765, I-131, I-693"));
  assert.ok(html.includes("I-130A is included with I-130 at no extra charge"));
  assert.ok(html.includes("free medical-exam booking"));
  assert.ok(html.includes("$250–$500") || html.includes("$250-$500"));
});
check("static premium box: online submit + mailed package", () => {
  assert.ok(html.includes("We submit your application online on your behalf"));
  assert.ok(html.includes("gather the whole package and send it to immigration"));
});
check("static extras: Review $99 / Human Review $199, Pay in 3, 15-min call", () => {
  assert.ok(html.includes("Review $99") || html.includes("Review <b>$99"));
  assert.ok(html.includes("Human Review") && html.includes("$199"));
  assert.ok(html.includes("Pay in 3"));
  assert.ok(html.includes("free 15-minute call"));
});
check("static completeness promise wording", () => {
  assert.ok(html.includes("If USCIS rejects your packet because we used the wrong form edition or the wrong fee, we fix it free"));
  assert.ok(html.includes("not") && html.includes("a guarantee of approval"));
});
check("static tier pickers: nothing pre-selected", () => {
  assert.ok(html.includes("Nothing is pre-selected"));
});
check("static has no leftover 'Premium has no extras' wording", () => {
  for (const s of [
    "TO BE CONFIRMED by the founder",
    "same feature set",
    "differ only by price",
    "Premium extras are",
  ]) {
    assert.ok(!html.includes(s), `static site must not contain: ${s}`);
  }
});
check("static 'Our Service Fee' card carries the three meanings", () => {
  assert.ok(html.includes("check the form edition and blank fields"));
  assert.ok(html.includes("assemble the packet and file the form for you"));
  assert.ok(html.includes("gather the whole package and send it to immigration"));
});

// --- §2. Portal tier definitions ------------------------------------------
check("prices unchanged: 132 locked Stripe prices", () => {
  assert.equal(LOCKED_STRIPE_PRICE_COUNT, 132);
  assert.equal(LOCKED_STRIPE_PRICES.length, 132);
});
check("bundle prices unchanged", () => {
  assert.deepEqual(FAMILY_ADJUSTMENT_BUNDLE.price, {
    basic: 999,
    standard: 1799,
    premium: 2799,
  });
});
check("badges: Standard Most Popular, Premium Best option, Basic none", () => {
  assert.equal(TIER_BADGE.standard, "Most Popular");
  assert.equal(TIER_BADGE.premium, "Best option");
  assert.equal(TIER_BADGE.basic, null);
});
check("tierDef meanings come from tierDescriptions", () => {
  assert.equal(tierDef("basic").meaning, TIER_MEANING.basic);
  assert.equal(tierDef("standard").meaning, TIER_MEANING.standard);
  assert.equal(tierDef("premium").meaning, TIER_MEANING.premium);
  assert.equal(tierDef("standard").badge, "Most Popular");
  assert.equal(tierDef("premium").badge, "Best option");
});
check("Basic does NOT file/submit, has no Human Review", () => {
  const b = tierDef("basic");
  assert.ok(!b.features.includes("human_review"));
  assert.ok(!b.features.includes("provider_document_review"));
  assert.ok(
    b.notIncluded.some((n) => n.includes("do not file or submit"))
  );
});
check("Standard files but does NOT handle online submission / mailed package", () => {
  const s = tierDef("standard");
  assert.ok(!s.features.includes("human_review"));
  assert.ok(s.features.includes("provider_document_review"));
  assert.ok(
    s.notIncluded.some((n) => n.includes("No Human Review"))
  );
  assert.ok(
    s.notIncluded.some((n) => n.includes("submitting the application online on your behalf"))
  );
});
check("Premium has everything, including Human Review", () => {
  const p = tierDef("premium");
  assert.ok(p.features.includes("human_review"));
  assert.ok(p.features.length === 12);
  assert.deepEqual(p.notIncluded, [
    "USCIS government fees are separate — never included in the $2,799.",
  ]);
});
check("case plan plain-English leads with the tier meaning", () => {
  const plan = createCaseFromOrder({
    service: "family-adjustment-bundle",
    tier: "premium",
    paymentPlanType: "full_upfront",
  });
  assert.ok(plan.plainEnglish.includes(TIER_MEANING.premium));
  assert.ok(plan.plainEnglish.includes("gather the whole package"));
  assert.equal(plan.totalServiceFeeCents, 279900);
});
check("DIY / Review ladder prices are the locked ones", () => {
  assert.equal(LOCKED_PRICE_BY_KEY.diy_form.amountCents, 2500);
  assert.equal(LOCKED_PRICE_BY_KEY.diy_bundle.amountCents, 9900);
  assert.equal(LOCKED_PRICE_BY_KEY.review_form.amountCents, 9900);
  assert.equal(LOCKED_PRICE_BY_KEY.review_bundle.amountCents, 39900);
  assert.equal(LOCKED_PRICE_BY_KEY.review_human.amountCents, 19900);
});

// --- §3. Catalog completeness ---------------------------------------------
check("every priced form has a bundle template with matching fees", () => {
  for (const [code, prices] of Object.entries(SINGLE_FORM_TIER_PRICES)) {
    const t = BUNDLE_TEMPLATES.find((b) => b.formCode === code);
    assert.ok(t, `no bundle template for priced form ${code}`);
    assert.ok(t.serviceFee && "basic" in t.serviceFee, `${code} has tier fees`);
    assert.deepEqual(
      t.serviceFee,
      { basic: prices.basic, standard: prices.standard, premium: prices.premium },
      `${code} template fees must match the locked tier prices`
    );
  }
});
check("catalog order covers all priced forms + the 3 combined bundles", () => {
  for (const code of Object.keys(SINGLE_FORM_TIER_PRICES)) {
    assert.ok(
      (SERVICE_CATALOG_ORDER as readonly string[]).includes(code),
      `catalog order missing ${code}`
    );
  }
  for (const code of ["I-130+NVC", "I-821+I-765", "I-821D+I-765"]) {
    assert.ok(
      (SERVICE_CATALOG_ORDER as readonly string[]).includes(code),
      `catalog order missing combined bundle ${code}`
    );
  }
});
check("combined bundles still carry NO invented combined price", () => {
  for (const code of ["I-130+NVC", "I-821+I-765", "I-821D+I-765"]) {
    const t = BUNDLE_TEMPLATES.find((b) => b.formCode === code);
    assert.ok(t, `combined template ${code} exists`);
    assert.equal(t.serviceFee, undefined, `${code} must not invent a combined fee`);
    assert.ok(
      t.feeBreakdown?.some((l) => l.amount === "TO BE CONFIRMED"),
      `${code} fee breakdown must say TO BE CONFIRMED`
    );
  }
});
check("I-130A free with I-130; I-693 in the bundle", () => {
  assert.ok(FAMILY_ADJUSTMENT_BUNDLE.forms.includes("I-130A"));
  assert.ok(FAMILY_ADJUSTMENT_BUNDLE.forms.includes("I-693"));
  assert.ok(!LOCKED_PRICE_BY_KEY["i-130a_basic"]);
  assert.ok(!LOCKED_PRICE_BY_KEY["i-693_basic"]);
});
check("N-400 USCIS fee line is the verified $710/$760/$380/$0", () => {
  const t = BUNDLE_TEMPLATES.find((b) => b.formCode === "N-400");
  assert.ok(t);
  const line = t.feeBreakdown?.find((l) => l.label.startsWith("USCIS fee"));
  assert.ok(line && line.locked, "N-400 USCIS fee line must be locked");
  assert.ok(line.amount.includes("$710") && line.amount.includes("$760"));
  assert.ok(line.amount.includes("$380") && line.amount.includes("$0"));
});
check("standalone I-765 checklist template exists and maps correctly", () => {
  const t = getTemplate("i765");
  assert.ok(t, "i765 template exists");
  assert.deepEqual(t.tierPrices, { basic: 129, standard: 249, premium: 350 });
  assert.equal(TEMPLATE_ID_FOR_FORM["I-765"], "i765");
});
check("no Premium 'TO BE CONFIRMED' leftover in serviceTiers", () => {
  // Bundle tiers only (basic / standard / premium): the Member tier's
  // own priceNote legitimately says its extra features are TO BE
  // CONFIRMED by the founder — that is a locked statement about
  // membership, not a Premium leftover, so it is excluded here.
  const defs = SERVICE_TIERS.filter((d) =>
    ["basic", "standard", "premium"].includes(d.id)
  )
    .map((d) => JSON.stringify(d))
    .join(" ");
  assert.ok(!defs.includes("TO BE CONFIRMED by the founder"));
  assert.ok(!defs.includes("Premium extras are TO BE CONFIRMED"));
});

// --- §4. Cross-surface agreement -------------------------------------------
check("static and portal agree on bundle prices", () => {
  assert.ok(html.includes("Basic $999"));
  assert.ok(html.includes("Standard $1,799"));
  assert.ok(html.includes("Premium $2,799"));
});
check("static and portal agree on the tier short lines", () => {
  for (const tier of ["basic", "standard", "premium"] as const) {
    assert.ok(
      html.includes(TIER_SHORT[tier]),
      `static site must contain tier short line: ${TIER_SHORT[tier]}`
    );
  }
});
check("completeness promise identical on both surfaces", () => {
  // The static site renders the promise as a heading ("Our completeness
  // promise") followed by the sentence starting "If USCIS rejects…",
  // while the portal stores it as one string ("Our completeness
  // promise: if USCIS rejects…"). The PROMISE wording itself must be
  // identical — assert the full sentence, not the heading punctuation.
  assert.ok(
    html.includes(
      "If USCIS rejects your packet because we used the wrong form edition or the wrong fee, we fix it free"
    )
  );
  assert.ok(
    html.includes("not a guarantee of approval") ||
      html.includes("not</b> a guarantee of approval")
  );
  // The portal stores the promise as one string with a lowercase "if"
  // after the colon ("Our completeness promise: if USCIS rejects…"),
  // while the static site renders it as a sentence starting "If USCIS
  // rejects…". Same wording, different sentence position — compare
  // case-insensitively for the portal string.
  assert.ok(
    COMPLETENESS_PROMISE.toLowerCase().includes(
      "if uscis rejects your packet because we used the wrong form edition or the wrong fee, we fix it free"
    )
  );
});

// --- §5. Stream 4 fixes (Dec 3, 2026): gaps found in the audit ------------
// (a) The DACA bundle must be reachable in the portal catalog order —
//     the smoke test failed on arrival exactly here (check 23).
check("catalog order includes the DACA bundle I-821D+I-765", () => {
  assert.ok(
    (SERVICE_CATALOG_ORDER as readonly string[]).includes("I-821D+I-765")
  );
});
// (b) The DACA bundle checklist must cover every form the client signs —
//     USCIS requires Form I-765WS with every I-821D filing.
check("DACA bundle checklist includes Form I-765WS", () => {
  const t = BUNDLE_TEMPLATES.find((b) => b.formCode === "I-821D+I-765");
  assert.ok(t, "I-821D+I-765 template exists");
  assert.ok(
    t.checklist.some((c) => c.label.includes("I-765WS")),
    "checklist must mention I-765WS"
  );
  assert.ok(
    (t.note ?? "").includes("I-765WS"),
    "template note must mention I-765WS"
  );
});
// (c) Per-form landing pages must show the tier meanings, not just prices.
check("forms/[code] page renders the tier meanings", () => {
  const page = readFileSync(
    path.join(__dirname, "..", "src", "app", "forms", "[code]", "page.tsx"),
    "utf-8"
  );
  assert.ok(page.includes("TIER_MEANING"), "page must use TIER_MEANING");
  assert.ok(page.includes("TIER_BADGE"), "page must use TIER_BADGE");
  assert.ok(
    page.includes("COMPLETENESS_PROMISE"),
    "page must show the completeness promise"
  );
  assert.ok(page.includes("Pay in 3"), "page must mention Pay in 3");
  assert.ok(
    page.includes("(772) 971-6129"),
    "page must show the free-call number"
  );
  assert.ok(
    page.includes("TO BE CONFIRMED"),
    "combined-bundle pages must say TO BE CONFIRMED"
  );
});
// (d) Storefront checkout Step 2 must show tier meanings + badges, and
//     must NOT print bundle prices next to a single form's price.
check("storefront checkout shows tier meanings, no bundle-price labels", () => {
  const page = readFileSync(
    path.join(__dirname, "..", "src", "app", "p", "[slug]", "page.tsx"),
    "utf-8"
  );
  assert.ok(
    page.includes("TIER_MEANING"),
    "storefront must use TIER_MEANING in Step 2"
  );
  assert.ok(page.includes("TIER_BADGE"), "storefront must use TIER_BADGE");
  assert.ok(
    page.includes("COMPLETENESS_PROMISE"),
    "storefront must show the completeness promise"
  );
  assert.ok(!page.includes('basic: "Basic — $999"'), "Basic label must not carry the $999 bundle price");
  assert.ok(!page.includes('standard: "Standard — $1,799"'), "Standard label must not carry the $1,799 bundle price");
  assert.ok(!page.includes('premium: "Premium — $2,799"'), "Premium label must not carry the $2,799 bundle price");
});
// (e) Static site bundle card: I-130A free, I-693 free booking, I-864A
//     add-on, and the three combined bundles with TO BE CONFIRMED prices
//     and NO invented combined price.
check("static bundle card states I-130A free / I-693 free booking / I-864A $150", () => {
  assert.ok(html.includes("I-130A is included with I-130 at no extra charge"));
  assert.ok(html.includes("I-693 is a free medical-exam booking"));
  assert.ok(html.includes("Form I-864A is an add-on for $150"));
});
check("static combined-bundles block: all three, per-form prices, TBC only", () => {
  assert.ok(html.includes("More bundles — forms filed together"));
  assert.ok(html.includes("I-130 + NVC Consular Bundle"));
  assert.ok(html.includes("I-821 TPS + I-765 EAD"));
  assert.ok(html.includes("I-821D DACA Renewal + I-765 EAD"));
  assert.ok(html.includes("I-765WS"));
  assert.ok(html.includes("Combined price: TO BE CONFIRMED"));
  // Per-form locked prices shown; no invented combined dollar amount.
  assert.ok(html.includes("I-130 prep: Basic $299 / Standard $499 / Premium $750"));
  assert.ok(html.includes("I-821: Basic $189 / Standard $295 / Premium $400"));
  assert.ok(html.includes("I-765: Basic $129 / Standard $249 / Premium $350"));
});
// (f) Portal catalog bundle paragraph matches the static site on I-864A.
check("ServiceCatalog bundle paragraph mentions the I-864A $150 add-on", () => {
  const catalog = readFileSync(
    path.join(__dirname, "..", "src", "components", "portal", "ServiceCatalog.tsx"),
    "utf-8"
  );
  assert.ok(catalog.includes("I-864A"));
  assert.ok(catalog.includes("$150"));
});

// --- §6. Stream 4, expanded 10-bundle brief (Dec 3, 2026) ----------------
// All ten USCIS filing bundles from the founder's brief, each listing its
// own options/categories inside it, with the single-form option kept.
// Only the Family Adjustment Bundle has a locked combined price.
check("all ten bundles set up: family + 9 bundle templates", () => {
  assert.deepEqual(FAMILY_ADJUSTMENT_BUNDLE.price, {
    basic: 999,
    standard: 1799,
    premium: 2799,
  });
  for (const code of [
    "I-130+NVC", // 2. Consular Processing Family
    "I-129F+K1", // 3. Fiancé(e) K-1 & Marriage
    "I-751", // 4. Remove Conditions
    "N-400", // 5. Citizenship
    "I-90", // 6. Green Card Renewal/Replacement
    "I-821+I-765", // 7. TPS Bundle
    "I-589", // 8a. Humanitarian — asylum
    "I-918", // 8b. Humanitarian — U visa
    "I-360", // 8c. Humanitarian — VAWA
    "I-821D+I-765", // 9. DACA Renewal
    "G-1450", // 10. Universal supporting
  ]) {
    assert.ok(
      BUNDLE_TEMPLATES.find((b) => b.formCode === code),
      `bundle template ${code} must exist`
    );
  }
});
check("new combined bundles carry NO invented combined price", () => {
  for (const code of ["I-129F+K1", "I-918", "I-360"]) {
    const t = BUNDLE_TEMPLATES.find((b) => b.formCode === code);
    assert.ok(t, `combined template ${code} exists`);
    assert.equal(t.serviceFee, undefined, `${code} must not invent a combined fee`);
    assert.ok(
      t.feeBreakdown?.some((l) => l.amount === "TO BE CONFIRMED"),
      `${code} fee breakdown must say TO BE CONFIRMED`
    );
  }
  // Universal supporting forms are $0 by design, not a priced service.
  const u = BUNDLE_TEMPLATES.find((b) => b.formCode === "G-1450");
  assert.ok(u);
  assert.equal(u.serviceFee, undefined);
  assert.ok(
    u.feeBreakdown?.some((l) => l.amount.startsWith("$0")),
    "universal supporting forms must be $0"
  );
});
check("catalog order includes the four new bundle codes", () => {
  for (const code of ["I-129F+K1", "I-918", "I-360", "G-1450"]) {
    assert.ok(
      (SERVICE_CATALOG_ORDER as readonly string[]).includes(code),
      `catalog order missing ${code}`
    );
  }
});
check("I-942 is never listed as a form (eliminated)", () => {
  // bundles.ts may mention I-942 exactly once, in the sentence saying
  // it is no longer a separate form. The cheatsheet data may mention it
  // exactly once, in "Form I-942 no longer exists". The static site
  // must not mention it at all.
  const bundlesSrc = readFileSync(
    path.join(__dirname, "..", "src", "lib", "bundles.ts"),
    "utf-8"
  );
  assert.equal(
    (bundlesSrc.match(/I-942/g) || []).length,
    1,
    "bundles.ts must mention I-942 only in the 'no longer' sentence"
  );
  assert.ok(bundlesSrc.includes("I-942 is no longer a separate form"));
  const sheetJson = JSON.stringify(BUNDLES_CHEATSHEET);
  assert.equal(
    (sheetJson.match(/I-942/g) || []).length,
    1,
    "cheatsheet data must mention I-942 only in 'no longer exists'"
  );
  assert.ok(sheetJson.includes("Form I-942 no longer exists"));
  assert.ok(!html.includes("I-942"), "static site must never list I-942");
  for (const t of BUNDLE_TEMPLATES) {
    assert.ok(
      !t.checklist.some((c) => c.label.includes("I-942")),
      `${t.formCode} checklist must not list I-942`
    );
  }
});
check("I-864W is never listed as a fileable form (discontinued)", () => {
  for (const t of BUNDLE_TEMPLATES) {
    assert.ok(
      !t.checklist.some((c) => c.label === "Form I-864W"),
      `${t.formCode} must not list I-864W as a form to file`
    );
  }
  // Every I-864W mention in the templates / cheatsheet must say it is
  // discontinued, and the exemption must point at Form I-485 instead.
  const vawa = BUNDLE_TEMPLATES.find((b) => b.formCode === "I-360");
  assert.ok(vawa && (vawa.note ?? "").includes("I-864W has been discontinued"));
  assert.ok(
    vawa.checklist.some((c) =>
      c.label.includes("requested ON Form I-485")
    ),
    "VAWA checklist must point the exemption at Form I-485"
  );
  for (const b of BUNDLES_CHEATSHEET) {
    for (const s of b.stages) {
      for (const f of s.forms) {
        assert.notEqual(f.code, "I-864W", "cheatsheet must not list I-864W");
      }
    }
  }
});
check("cheatsheet data: 16 bundles, stages, locked forms, TPS note, links resolve", () => {
  assert.equal(BUNDLES_CHEATSHEET.length, 16);
  for (const b of BUNDLES_CHEATSHEET) {
    assert.ok(b.stages.length >= 1, `${b.id} must have stages`);
    assert.ok(
      b.href === "/portal" ||
        (b.href.startsWith("/forms/") &&
          BUNDLE_TEMPLATES.some(
            (t) => t.formCode === b.href.slice("/forms/".length)
          )),
      `${b.id} href must resolve to a real page: ${b.href}`
    );
    assert.ok(
      b.priceNote.toLowerCase().includes("locked") ||
        b.priceNote.includes("not set"),
      `${b.id} price note must say locked or not set`
    );
  }
  // Clerical-only forms are flagged in the data (preparer / law-student
  // views render them as clerical help only + "Attorney / DOJ
  // recommended"; only G-28 is a hard lock).
  const tps = BUNDLES_CHEATSHEET.find((b) => b.id === "tps");
  assert.ok(tps);
  assert.ok(
    tps.stages.some((s) =>
      s.forms.some((f) => f.code === "I-601" && f.clericalOnly)
    ),
    "TPS bundle must flag I-601 as clerical-only"
  );
  assert.ok(
    tps.sequence.includes("El Salvador") &&
      tps.sequence.includes("Lebanon") &&
      tps.sequence.includes("Sudan") &&
      tps.sequence.includes("Ukraine"),
    "TPS bundle must name the four active countries"
  );
  const consular = BUNDLES_CHEATSHEET.find((b) => b.id === "consular-family");
  assert.ok(consular);
  assert.ok(
    consular.stages.some((s) =>
      s.forms.some((f) => f.code === "I-601A" && f.clericalOnly)
    ),
    "consular bundle must flag I-601A as clerical-only"
  );
  assert.ok(
    consular.stages.some((s) =>
      s.forms.some((f) => f.code === "I-212" && f.clericalOnly)
    ),
    "consular bundle must flag I-212 as clerical-only"
  );
  const humanitarian = BUNDLES_CHEATSHEET.find((b) => b.id === "humanitarian");
  assert.ok(humanitarian);
  assert.ok(
    humanitarian.stages.some((s) =>
      s.forms.some((f) => f.code === "I-589" && f.clericalOnly)
    ),
    "humanitarian bundle must flag I-589 as clerical-only"
  );
  // K-1 stages and the I-751 90-day window must be shown.
  const k1 = BUNDLES_CHEATSHEET.find((b) => b.id === "k1-fiance");
  assert.ok(k1);
  assert.equal(k1.stages.length, 3, "K-1 must show Stage 1/2/3");
  const rcr = BUNDLES_CHEATSHEET.find((b) => b.id === "remove-conditions");
  assert.ok(rcr && rcr.sequence.includes("90-day window"));
  // Every form code the cheatsheet links must have a landing page.
  for (const code of BUNDLE_FORM_LANDING_CODES) {
    assert.ok(
      BUNDLE_TEMPLATES.some((t) => t.formCode === code),
      `cheatsheet landing code ${code} must be a bundle template`
    );
  }
});
check("cheatsheet component is role-aware (unlock rule: G-28 only is locked)", () => {
  const comp = readFileSync(
    path.join(
      __dirname,
      "..",
      "src",
      "components",
      "cheatsheets",
      "BundlesCheatsheet.tsx"
    ),
    "utf-8"
  );
  // G-28 alone stays attorney / DOJ only.
  assert.ok(comp.includes("Get an attorney"));
  assert.ok(comp.includes('href="/professionals"'));
  assert.ok(comp.includes("Find Attorney / DOJ"));
  assert.ok(comp.includes("Attorney / DOJ only"));
  // Unlock rule: client chooses; clerical help only on waivers/asylum.
  assert.ok(comp.includes("Client chooses"));
  assert.ok(comp.includes("DIY $25"));
  assert.ok(comp.includes("Clerical help only"));
  assert.ok(comp.includes("Attorney / DOJ recommended"));
  assert.ok(comp.includes("Review $99"));
  assert.ok(comp.includes("Human Review"));
  assert.ok(comp.includes("$199"));
  assert.ok(comp.includes("ASYLUM_ONE_YEAR_WARNING"));
  assert.ok(
    readFileSync(
      path.join(__dirname, "..", "src", "lib", "bundleCheatsheet.ts"),
      "utf-8"
    ).includes("1-year filing deadline")
  );
  // Optional handoff on every unlocked form — the client's choice.
  assert.ok(comp.includes("or hand off to an attorney / DOJ if you prefer"));
  assert.ok(comp.toLowerCase().includes("reference only"));
  assert.ok(comp.includes("changes no prices and creates no cases"));
});
check("cheatsheet mounted in all four professional dashboards", () => {
  const mounts: [string, string][] = [
    ["preparer-dashboard", "preparer"],
    ["student-dashboard", "law_student"],
    ["attorney-dashboard", "attorney"],
    ["doj-dashboard", "doj"],
  ];
  for (const [dir, role] of mounts) {
    const page = readFileSync(
      path.join(__dirname, "..", "src", "app", dir, "page.tsx"),
      "utf-8"
    );
    assert.ok(page.includes("ProfessionalDashboardShell"), `${dir} must use the one dashboard system (ProfessionalDashboardShell)`);
    assert.ok(page.includes("BundlesCheatsheet") || page.includes("cheatsheetRole"), `${dir} must mount BundlesCheatsheet (directly or via the shell)`);
    assert.ok(
      page.includes(`cheatsheetRole="${role}"`) || page.includes(`role="${role}"`),
      `${dir} must pass its cheatsheet role ("${role}")`
    );
  }
});
check("static More-bundles block lists all ten bundles + TPS note", () => {
  for (const s of [
    "Fiancé(e) K-1",
    "Remove Conditions — I-751",
    "Citizenship — N-400",
    "Green Card Renewal / Replacement — I-90",
    "Humanitarian",
    "Universal supporting forms",
    "I-918 + Supplement B",
    "I-360 + I-485",
    "G-1450 (card payment)",
    "TPS is active for El Salvador, Lebanon, Sudan, and Ukraine only",
    "check uscis.gov/TPS before filing",
    "I-129F prep: Basic $750 / Standard $925 / Premium $1,095",
    "I-751 prep: Basic $139 / Standard $295 / Premium $449",
    "N-400 prep: Basic $199 / Standard $400 / Premium $600",
    "I-90 prep: Basic $129 / Standard $240 / Premium $350",
    "I-589 prep: Basic $900 / Standard $1,050 / Premium $1,200",
  ]) {
    assert.ok(html.includes(s), `static site must contain: ${s}`);
  }
  // The bundle card still shows no invented combined price: the only
  // combined-price line in the block is TO BE CONFIRMED.
  assert.ok(html.includes("Combined price: TO BE CONFIRMED"));
});

// --- §7. Stream 4, bundles 11–16 + six cheatsheet additions + brand rule ---
// (Dec 3, 2026, founder ~4:07–4:15 PM).
import {
  BEFORE_YOU_MAIL_GATES,
  LOCKBOX_NOTE,
  RED_FLAGS_STRIP,
  DEADLINES_STRIP,
} from "../src/lib/bundleCheatsheet";

check("all sixteen bundles set up: 11–16 templates exist, no invented combined price", () => {
  for (const code of [
    "I-485+CAA", // 12. Cuban Adjustment Act
    "I-131+PAROLE", // 13. Humanitarian Parole & Re-Parole
    "I-914", // 14. T Nonimmigrant Status
    "I-601A", // 15. Inadmissibility Waivers
    "I-140+I-485", // 16. Employment-Based
  ]) {
    const t = BUNDLE_TEMPLATES.find((b) => b.formCode === code);
    assert.ok(t, `bundle template ${code} must exist`);
    assert.equal(t!.serviceFee, undefined, `${code} must not invent a combined fee`);
    assert.ok(
      t!.feeBreakdown?.some((l) => l.amount === "TO BE CONFIRMED"),
      `${code} fee breakdown must say TO BE CONFIRMED`
    );
    assert.ok(
      (SERVICE_CATALOG_ORDER as readonly string[]).includes(code),
      `catalog order missing ${code}`
    );
  }
  // Bundle 11 rides on the existing I-539 template (enriched, not duplicated).
  const i539 = BUNDLE_TEMPLATES.find((b) => b.formCode === "I-539");
  assert.ok(i539, "I-539 template must exist for bundle 11");
  assert.ok(
    i539!.checklist.some((c) => c.label.startsWith("Form I-134")),
    "I-539 checklist must carry the I-134 (host/sponsor) item"
  );
  assert.ok(
    i539!.checklist.some((c) => c.label.startsWith("Form I-765")),
    "I-539 checklist must carry the I-765 (OPT/CPT/dependent) item"
  );
  // I-140 / I-129 / I-907 are quoted, never priced: no locked price exists
  // in SINGLE_FORM_TIER_PRICES for them.
  for (const code of ["I-140", "I-129", "I-907"]) {
    assert.equal(
      SINGLE_FORM_TIER_PRICES[code],
      undefined,
      `${code} must have no locked single-form price (quoted only)`
    );
  }
  const eb = BUNDLE_TEMPLATES.find((b) => b.formCode === "I-140+I-485");
  assert.ok(eb && eb.note?.includes("quoted individually"));
});

check("cheatsheet covers all 16 bundles with fee column + proof lines", () => {
  assert.equal(BUNDLES_CHEATSHEET.length, 16, "cheatsheet must list 16 bundles");
  for (const b of BUNDLES_CHEATSHEET) {
    assert.ok(b.number >= 1 && b.number <= 16, `${b.id} number in range`);
    assert.ok(b.proofToGather && b.proofToGather.length > 20, `${b.id} needs a proof-to-gather line`);
    assert.ok(
      b.priceNote.includes("TO BE CONFIRMED") ||
        b.priceNote.toLowerCase().includes("locked"),
      `${b.id} priceNote must say TO BE CONFIRMED or locked`
    );
  }
  // (a) Verified USCIS fees only, in the fee column.
  const sheet = JSON.stringify(BUNDLES_CHEATSHEET);
  for (const fee of [
    "$1,440 — paper only", // I-485
    "$750 — paper only", // I-751
    "$710 online / $760 paper / $380 reduced / $0 waiver", // N-400
    "Initial $520 + $30 biometrics", // I-821
    "$100 + $105/year", // I-589
    "$0 VAWA / SIJS, $515 other", // I-360
    "H.R. 1 fee $570 IN ADDITION", // first TPS I-765
  ]) {
    assert.ok(sheet.includes(fee), `cheatsheet must carry verified fee: ${fee}`);
  }
  // I-130 fee stays TO BE CONFIRMED (never a flat number).
  assert.ok(sheet.includes("TO BE CONFIRMED — confirm at uscis.gov/fees"));
  // I-914 edition claim is unverified — the cheatsheet says so, never a date.
  assert.ok(sheet.includes("Verify the current edition at uscis.gov"));
  assert.ok(!sheet.includes("09/14/26"), "cheatsheet must never state the unverified I-914 edition date");
  // I-131 04/22/26 edition is verified and stated.
  assert.ok(sheet.includes("04/22/26 edition ONLY from Dec 21, 2026"));
});

check("cheatsheet additions (b)–(e) present: gates, lockbox, red flags, deadlines", () => {
  assert.equal(BEFORE_YOU_MAIL_GATES.length, 4, "4 gates");
  assert.ok(BEFORE_YOU_MAIL_GATES[0].includes("N-648 180-day check"));
  assert.ok(BEFORE_YOU_MAIL_GATES[1].includes("Sponsor Qualifier"));
  assert.ok(LOCKBOX_NOTE.includes("Dec 1, 2026"));
  assert.ok(LOCKBOX_NOTE.includes("Jan 4, 2027"));
  assert.ok(RED_FLAGS_STRIP.some((f) => f.includes("credit freeze")));
  assert.ok(RED_FLAGS_STRIP.some((f) => f.includes("90-day rule")));
  assert.ok(RED_FLAGS_STRIP.some((f) => f.includes("Advance Parole")));
  assert.ok(RED_FLAGS_STRIP.some((f) => f.includes("181+ days")));
  assert.ok(RED_FLAGS_STRIP.some((f) => f.toLowerCase().includes("never file form g-28")));
  assert.ok(DEADLINES_STRIP.some((d) => d.includes("I-751: 90-day")));
  assert.ok(DEADLINES_STRIP.some((d) => d.includes("N-400: 90-day early")));
  assert.ok(DEADLINES_STRIP.some((d) => d.includes("AR-11") && d.includes("10 days")));
  assert.ok(DEADLINES_STRIP.some((d) => d.includes("TPS: re-registration")));
});

check("brand rule: no hard-coded brand or phone in the cheatsheet files", () => {
  const sheetSrc = readFileSync(
    path.join(__dirname, "..", "src", "lib", "bundleCheatsheet.ts"),
    "utf-8"
  );
  const panelSrc = readFileSync(
    path.join(__dirname, "..", "src", "components", "cheatsheets", "BundlesCheatsheet.tsx"),
    "utf-8"
  );
  for (const src of [sheetSrc, panelSrc]) {
    assert.ok(!/ncogdinc/i.test(src), "cheatsheet files must never contain NCOGDINC");
    assert.ok(!src.includes("971-6129"), "cheatsheet files must never hard-code the phone");
    assert.ok(!src.includes("Fort Pierce"), "cheatsheet files must never hard-code Fort Pierce");
  }
  // The data file uses the {PHONE} token (substituted at render time) and
  // the panel falls back to the neutral "Your practice".
  assert.ok(sheetSrc.includes("{PHONE}"), "priceNotes must use the {PHONE} token");
  assert.ok(panelSrc.includes('"Your practice"'), "panel must fall back to 'Your practice'");
  assert.ok(panelSrc.includes("brandName"), "panel must accept a brandName prop");
  assert.ok(panelSrc.includes("phone"), "panel must accept a phone prop");
});

check("static More-bundles block lists bundles 11–16, no invented prices", () => {
  for (const s of [
    "Extend / Change Status — I-539",
    "Cuban Adjustment Act (CAA)",
    "Humanitarian Parole",
    "T Visa — I-914",
    "Inadmissibility Waivers — I-601A / I-601 / I-212",
    "Employment-Based Green Card — I-140 + I-485",
    "04/22/26 is mandatory from Dec 21, 2026",
    "I-140, I-129 and I-907 are quoted individually",
  ]) {
    assert.ok(html.includes(s), `static site must contain: ${s}`);
  }
  assert.ok(!html.includes("NCOGDINC") && !/ncogdinc/i.test(html), "static site must never contain NCOGDINC");
});

// --- §8. Stream 4, unlock rule (founder Dec 3, 2026 ~4:21 PM) --------------
import {
  BUNDLES_CHEATSHEET_CLERICAL_ONLY_CODES,
  BUNDLES_CHEATSHEET_LOCKED_CODES,
  UNLOCK_CLIENT_CHOOSES_BANNER,
  CLERICAL_BOUNDARY,
  G28_EXPLAINER,
} from "../src/lib/bundleCheatsheet";

check("unlock rule: G-28 alone is locked; waivers/asylum are clerical-only", () => {
  assert.deepEqual(BUNDLES_CHEATSHEET_LOCKED_CODES, ["G-28"]);
  assert.deepEqual(
    [...BUNDLES_CHEATSHEET_CLERICAL_ONLY_CODES].sort(),
    ["I-212", "I-589", "I-601", "I-601A"]
  );
  let lockedCount = 0;
  let clericalCount = 0;
  for (const b of BUNDLES_CHEATSHEET) {
    for (const s of b.stages) {
      for (const f of s.forms) {
        if (f.locked) {
          lockedCount += 1;
          assert.equal(f.code, "G-28", "only G-28 may carry locked: true");
        }
        if (f.clericalOnly) {
          clericalCount += 1;
          assert.ok(
            ["I-601", "I-601A", "I-212", "I-589"].includes(f.code),
            `only waivers/asylum may be clerical-only, got ${f.code}`
          );
        }
      }
    }
  }
  assert.equal(lockedCount, 1, "exactly one locked form (G-28)");
  assert.equal(clericalCount, 7, "seven clerical-only rows");
  assert.ok(UNLOCK_CLIENT_CHOOSES_BANNER.includes("DIY $25"));
  assert.ok(CLERICAL_BOUNDARY.includes("does NOT choose the form"));
  assert.ok(CLERICAL_BOUNDARY.includes("does NOT write the legal argument"));
  assert.ok(G28_EXPLAINER.toLowerCase().includes("entry of appearance"));
  // bundles.ts agrees: the waivers template + I-589 note carry the unlock
  // wording, and no waiver/asylum line says "attorney / DOJ only".
  const waivers = BUNDLE_TEMPLATES.find((b) => b.formCode === "I-601A");
  assert.ok(waivers && (waivers.note ?? "").includes("DIY $25, always unlocked"));
  assert.ok(waivers && (waivers.note ?? "").includes("does NOT write the hardship statement"));
  const asylum = BUNDLE_TEMPLATES.find((b) => b.formCode === "I-589");
  assert.ok(asylum && (asylum.note ?? "").includes("1 year of U.S. arrival"));
  for (const t of [waivers!, asylum!]) {
    for (const c of t.checklist) {
      assert.ok(!c.label.includes("attorney / DOJ only"), `${t.formCode} checklist must not say attorney / DOJ only`);
    }
  }
});

// --- §9. Stream 4, full document checklists + spouse-medical flag ---------
// (founder Dec 3, 2026 ~4:18 PM).
import {
  SPOUSE_MEDICAL_FLAG_QUESTION_EN,
  SPOUSE_MEDICAL_FLAG_YES_COPY,
  spouseMedicalExtraItems,
} from "../src/lib/spouseMedicalFlag";

check("full document checklists: all 16 bundles, PDF + template sourced", () => {
  for (const b of BUNDLES_CHEATSHEET) {
    assert.ok(
      b.documents && b.documents.length >= 2,
      `${b.id} must carry a full document checklist (got ${b.documents?.length ?? 0})`
    );
  }
  const byId = new Map(BUNDLES_CHEATSHEET.map((b) => [b.id, b]));
  // PDF-sourced bundles carry their PDF items verbatim.
  assert.ok(byId.get("remove-conditions")!.documents!.some((d) => d.includes("joint IRS tax return transcripts (last 2 years)")));
  assert.ok(byId.get("k1-fiance")!.documents!.some((d) => d.includes("Intent to marry statements")));
  assert.ok(byId.get("humanitarian")!.documents!.some((d) => d.includes("5-year history details")));
  assert.ok(byId.get("extend-change-status")!.documents!.some((d) => d.includes("Written explanation statement")));
  assert.ok(byId.get("cuban-adjustment")!.documents!.some((d) => d.includes("1-year physical presence")));
  assert.ok(byId.get("humanitarian-parole")!.documents!.some((d) => d.includes("04/22/26 edition ONLY")));
  // N-648 link lives on the citizenship checklist.
  assert.ok(byId.get("citizenship")!.documents!.some((d) => d.includes("N-648") && d.includes("180 days")));
  // The panel renders the checklist + links each bundle to it.
  const panel = readFileSync(
    path.join(__dirname, "..", "src", "components", "cheatsheets", "BundlesCheatsheet.tsx"),
    "utf-8"
  );
  assert.ok(panel.includes("Full document checklist"));
  assert.ok(panel.includes("forms + full document checklist"));
});

check("spouse-medical flag: question, EN/ES/HT copy, 2 auto-add items, N-648 link", () => {
  assert.ok(SPOUSE_MEDICAL_FLAG_QUESTION_EN.includes("in medical care or living with a disability"));
  for (const lang of ["en", "es", "ht"] as const) {
    const copy = SPOUSE_MEDICAL_FLAG_YES_COPY[lang];
    assert.ok(copy.upFront.includes("ALL medical records") || copy.upFront.includes("TODOS los registros") || copy.upFront.includes("TOUT dosye medikal"), `${lang} up-front copy must ask for ALL medical records`);
    assert.ok(copy.upFront.includes("condition, diagnosis, treatment") || copy.upFront.includes("condición, diagnóstico, tratamiento") || copy.upFront.includes("kondisyon, dyagnostik, tretman"), `${lang} up-front copy must list the four doctor-letter items`);
    assert.ok(copy.n648.includes("N-648") && copy.n648.includes("180"), `${lang} copy must link N-648 + the 180-day clock`);
    assert.ok(copy.waiver.includes("I-601"), `${lang} copy must keep the waiver attorney/DOJ-only`);
    assert.ok(copy.noAdvice.toLowerCase().includes("do not give medical advice") || copy.noAdvice.toLowerCase().includes("no damos consejos médicos") || copy.noAdvice.toLowerCase().includes("nou pa bay konsèy medikal"), `${lang} copy must disclaim medical advice`);
  }
  const extra = spouseMedicalExtraItems();
  assert.equal(extra.inbox.length, 2, "exactly two auto-add items");
  assert.equal(extra.audit.length, 2);
  assert.ok(extra.inbox[0].title.includes("ALL medical records"));
  assert.ok(extra.inbox[1].title.includes("Doctor's letter"));
  // Wiring: intake page asks the question; the calculator carries the
  // flag; the confirm route + shared lib add the items at case creation.
  const intakePage = readFileSync(path.join(__dirname, "..", "src", "app", "intake", "page.tsx"), "utf-8");
  assert.ok(intakePage.includes("SPOUSE_MEDICAL_FLAG_QUESTION_EN"));
  assert.ok(intakePage.includes("SPOUSE_MEDICAL_FLAG_STORAGE_KEY"));
  const calc = readFileSync(path.join(__dirname, "..", "src", "components", "SmartIntakeCalculator.tsx"), "utf-8");
  assert.ok(calc.includes("spouseMedicalFlag"));
  const confirmRoute = readFileSync(path.join(__dirname, "..", "src", "app", "api", "confirm-intake-order", "route.ts"), "utf-8");
  assert.ok(confirmRoute.includes("spouseMedicalFlag"));
  const orderLib = readFileSync(path.join(__dirname, "..", "src", "lib", "intakeOrder.ts"), "utf-8");
  assert.ok(orderLib.includes("spouseMedicalExtraItems"));
  const checklistsLib = readFileSync(path.join(__dirname, "..", "src", "lib", "formChecklists.ts"), "utf-8");
  assert.ok(checklistsLib.includes("extraItems"));
});

// --- §10. Stream 4, Addition A (completion check) + Addition B --------
// (selection email, paid-only + non-refundable) — founder Dec 3, 2026.
import {
  bundleCompletion,
  matchBundleForCase,
} from "../src/lib/bundleCompletion";
import {
  NON_REFUNDABLE_NOTICE,
  buildBundleSelectionEmail,
  bundleSelectionSubject,
} from "../src/lib/bundleSelectionEmail";
import { BUNDLES_CHEATSHEET } from "../src/lib/bundleCheatsheet";

check("bundle completion check: live states from the real packet audit", () => {
  const bundle = BUNDLES_CHEATSHEET.find((b) => b.id === "family-adjustment")!;
  // A case whose forms match the family bundle, with a passing I-130
  // audit row, a failing I-485 row, and a paid I-130 invoice.
  const completion = bundleCompletion({
    bundle,
    auditItems: [
      { id: "a1", rule: "incomplete_form_section", label: "I-130 — Petition for Alien Relative", weight: 10, status: "pass", blocking: false },
      { id: "a2", rule: "missing_signature", label: "I-485 — signature missing", weight: 10, status: "fail", blocking: true },
    ],
    invoices: [
      { formCode: "I-130", status: "paid", paidAt: "2026-12-03T00:00:00Z" },
      { formCode: "I-485", status: "open", paidAt: null },
    ],
  });
  assert.equal(completion.bundleId, "family-adjustment");
  assert.equal(completion.readyToFile, false, "one missing item blocks ready-to-file");
  const i130 = completion.items.find((i) => i.label === "I-130")!;
  const i485 = completion.items.find((i) => i.label === "I-485")!;
  assert.equal(i130.state, "complete");
  assert.equal(i130.feePaid, true);
  assert.equal(i485.state, "missing");
  assert.equal(i485.feePaid, false);
  assert.ok(completion.completeCount < completion.totalCount);
  assert.ok(completion.items.some((i) => i.kind === "document"), "proof-to-gather lines are checklist items");
  // Matching: a family case matches the family bundle; an unmatched
  // case matches nothing (never a guessed bundle).
  assert.equal(matchBundleForCase(["I-130", "I-485", "I-864"])?.id, "family-adjustment");
  assert.equal(matchBundleForCase(["I-999"]), null);
  // Wiring: RealCasesSection mounts the check; my-cases returns the
  // audit rows; the override route + migration exist.
  const realCases = readFileSync(path.join(__dirname, "..", "src", "components", "portal", "RealCasesSection.tsx"), "utf-8");
  assert.ok(realCases.includes("BundleCompletionCheck"));
  const myCases = readFileSync(path.join(__dirname, "..", "src", "app", "api", "my-cases", "route.ts"), "utf-8");
  assert.ok(myCases.includes("auditItems: auditItems.map"));
  assert.ok(existsSync(path.join(__dirname, "..", "src", "app", "api", "cases", "[id]", "bundle-completion-override", "route.ts")));
  assert.ok(existsSync(path.join(__dirname, "..", "..", "supabase", "migrations", "0054_itfw_bundle_completion_overrides.sql")));
  const panel = readFileSync(path.join(__dirname, "..", "src", "components", "cheatsheets", "BundlesCheatsheet.tsx"), "utf-8");
  assert.ok(panel.includes("completionByBundle"), "panel accepts live completion per bundle");
  assert.ok(panel.includes("of") && panel.includes("complete"), "panel shows N of M complete");
});

check("bundle selection email: paid-only, non-refundable, scanner standard", () => {
  const bundle = BUNDLES_CHEATSHEET.find((b) => b.id === "family-adjustment")!;
  const { subject, text } = buildBundleSelectionEmail({
    clientFirstName: "Maria Lopez",
    bundle,
    tierLabel: "Premium",
    paidServiceFeeCents: 279900,
    paidUscisFeeCents: 144000,
    caseId: "case-123",
    language: "en",
  });
  assert.ok(!subject.includes("$"), "no money in the subject");
  assert.ok(!/\b\d{3}-\d{2}-\d{4}\b/.test(text), "no SSN-shaped value in the email");
  assert.ok(text.includes("Hi Maria,"), "personal greeting");
  assert.ok(text.includes("I-130") && text.includes("I-485"), "forms listed with plain names");
  assert.ok(text.includes("Our service fee: $2799.00"), "our fee shown separately");
  assert.ok(text.includes("USCIS government fee (ESTIMATE): $1440.00"), "USCIS fee labelled ESTIMATE");
  assert.ok(text.includes("uscis.gov/fees"), "uscis.gov/fees line");
  assert.ok(text.includes("Documents to gather"), "proof-to-gather checklist");
  assert.ok(text.includes("Next step:"), "Next step line");
  assert.ok(text.includes("Case reference: case-123"), "case reference");
  assert.ok(text.includes(NON_REFUNDABLE_NOTICE), "non-refundable restated in the email");
  assert.ok(text.includes("Review $99"), "attorney/DOJ option with Review $99");
  assert.ok(text.includes("(772) 971-6129"), "footer with phone");
  // ES + HT versions carry the same structure.
  for (const lang of ["es", "ht"] as const) {
    const built = buildBundleSelectionEmail({
      clientFirstName: "Maria Lopez",
      bundle,
      tierLabel: "Premium",
      paidServiceFeeCents: 279900,
      paidUscisFeeCents: 144000,
      caseId: "case-123",
      language: lang,
    });
    assert.ok(built.text.includes("ESTIMADO") || built.text.includes("ESTIME"), `${lang} USCIS fee labelled estimate`);
    assert.ok(built.text.includes("no es reembolsable") || built.text.includes("pa ranbousab"), `${lang} non-refundable restated`);
  }
  // Wiring: webhook paid branch sends it (best-effort, never fails the
  // webhook); manual resend route exists; the sender gates on paid.
  const webhook = readFileSync(path.join(__dirname, "..", "src", "app", "api", "stripe", "webhook", "route.ts"), "utf-8");
  assert.ok(webhook.includes("sendBundleSelectionEmail"), "webhook paid branch sends the selection email");
  assert.ok(existsSync(path.join(__dirname, "..", "src", "app", "api", "cases", "[id]", "bundle-selection-email", "route.ts")));
  const sender = readFileSync(path.join(__dirname, "..", "src", "lib", "bundleSelectionEmail.ts"), "utf-8");
  assert.ok(sender.includes("Not paid yet"), "sender enforces the paid-only gate");
  assert.ok(sender.includes("Already sent for this case"), "sender is idempotent");
  // Non-refundable notice at the payment step (guided intake confirm
  // screen — the last screen before the payment link; the Stripe
  // hosted step itself is a follow-up in checkoutSession.ts, which is
  // mid-push with the popup build).
  const calc = readFileSync(path.join(__dirname, "..", "src", "components", "SmartIntakeCalculator.tsx"), "utf-8");
  assert.ok(calc.includes("NON_REFUNDABLE_NOTICE"), "intake shows the non-refundable notice before payment");
  assert.equal(bundleSelectionSubject(bundle).includes("$"), false);
});

console.log(`\nPASS smoke-tier-bundle: ${passed} checks`);
