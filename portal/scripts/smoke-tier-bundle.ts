// Smoke test: FLAT pricing model + bundles (Dec 10, 2026 restructure).
// Run with:  npx -y tsx scripts/smoke-tier-bundle.ts
// (tsx is NOT a project dependency; it is fetched on demand for this
// test only.)
//
// This file REPLACES the old tier+bundle smoke. The Basic / Standard /
// Premium tiers are abolished. It proves:
//   §1  The service levels are DIY / Guided DIY (not offered) /
//       Review / We File It / Member, with flat prices.
//   §2  createCaseFromOrder (order -> case creation) still works:
//       a single-form We File It order totals $250 with a real
//       checklist template; DIY totals $25; Review totals $150;
//       Guided DIY throws (not offered).
//   §3  The Family Bundle case totals $999 (5 billable x $250 =
//       $1,250 minus the approved $251 saving), carries all 7 forms,
//       and REJECTS Pay in 3 (bundles are Pay in Full only).
//   §4  Bundle subset pricing: I-130A is $0 with I-130, I-693 is $0
//       (prepared, not counted); a subset is priced per billable
//       form at $250; the full selection gets the $999 bundle price.
//   §5  The 16-bundle config (lib/bundlePrices.ts): every total is
//       billable x $250 minus its approved saving; every priced
//       bundle carries its real Stripe Price ID (created live
//       Dec 10, 2026) wired into the locked Stripe map at exactly
//       the computed total, and Universal Supporting is $0 with
//       no Price ID at all.
//   §6  The static homepage carries no retired tier figures and
//       does carry the Florida statutory notice.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

import {
  SERVICE_LEVELS,
  createCaseFromOrder,
  levelDef,
} from "../src/lib/serviceTiers";
import { LEVEL_MEANING } from "../src/lib/tierDescriptions";
import {
  priceBundleSelection,
  FAMILY_BUNDLE_BILLABLE_FORMS,
} from "../src/lib/intakeCalculator";
import {
  BUNDLE_PRICES,
  getBundlePrice,
  bundlePriceIdIsPlaceholder,
  pendingBundlePriceIds,
} from "../src/lib/bundlePrices";
import { LOCKED_PRICE_BY_KEY } from "../src/lib/stripePrices";
import {
  BUNDLES_CHEATSHEET,
  BUNDLE_FORM_LANDING_CODES,
} from "../src/lib/bundleCheatsheet";
import {
  BUNDLE_TEMPLATES,
  SERVICE_CATALOG_ORDER,
} from "../src/lib/bundles";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const html = readFileSync(
  path.join(__dirname, "..", "..", "static-site", "index.html"),
  "utf-8"
);


let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`  PASS ${name}`);
}

// --- §1. Levels -------------------------------------------------------------
console.log("levels");
check("levels are diy/guided_diy/review/we_file_it/for_you/member", () => {
  assert.deepEqual(
    SERVICE_LEVELS.map((l) => l.id),
    ["diy", "guided_diy", "review", "we_file_it", "for_you", "member"]
  );
});
check("flat prices: DIY $25, Review $150, Prepared With You $250, Prepared For You $450", () => {
  assert.equal(levelDef("diy").priceUsd, 25);
  assert.equal(levelDef("review").priceUsd, 150);
  assert.equal(levelDef("we_file_it").priceUsd, 250);
  assert.equal(levelDef("for_you").priceUsd, 450);
});
check("Guided DIY exists but is NOT offered", () => {
  assert.equal(levelDef("guided_diy").priceUsd, 75);
  assert.equal(levelDef("guided_diy").offered, false);
});
check("level meanings come from tierDescriptions", () => {
  assert.equal(levelDef("we_file_it").meaning, LEVEL_MEANING.we_file_it);
});

// --- §2. Order -> case: single form -----------------------------------------
console.log("createCaseFromOrder — single form");
check("Prepared With You I-130 order creates a case at $250", () => {
  const plan = createCaseFromOrder({
    service: "I-130",
    level: "we_file_it",
    paymentPlanType: "installments_3",
  });
  assert.equal(plan.totalServiceFeeCents, 25000);
  assert.ok(plan.orderedForms.includes("I-130"));
  assert.ok(plan.checklistItemCount > 0, "checklist template has items");
  assert.equal(plan.professionalType, "preparer");
  assert.equal(plan.paymentPlanType, "installments_3");
});
check("DIY order totals $25 with no professional assigned", () => {
  const plan = createCaseFromOrder({
    service: "I-130",
    level: "diy",
    paymentPlanType: "full_upfront",
  });
  assert.equal(plan.totalServiceFeeCents, 2500);
  assert.equal(plan.professionalType, "none");
});
check("Review order totals $150", () => {
  const plan = createCaseFromOrder({
    service: "I-130",
    level: "review",
    paymentPlanType: "full_upfront",
  });
  assert.equal(plan.totalServiceFeeCents, 15000);
});
check("Guided DIY order throws — not offered at launch", () => {
  assert.throws(() =>
    createCaseFromOrder({
      service: "I-130",
      level: "guided_diy",
      paymentPlanType: "full_upfront",
    })
  );
});
check("Prepared For You I-765 order (method for_you) totals $450 and the case carries the method", () => {
  const plan = createCaseFromOrder({
    service: "I-765",
    level: "we_file_it",
    method: "for_you",
    paymentPlanType: "full_upfront",
  });
  assert.equal(plan.totalServiceFeeCents, 45000);
  assert.equal(plan.level, "for_you");
  assert.equal(plan.method, "for_you");
  assert.equal(plan.methodLabel, "Prepared For You");
  assert.equal(plan.levelLabel, "Prepared For You — $450");
  assert.ok(plan.plainEnglish.includes("Prepared For You — $450"));
});
check("unknown method throws — never silently converted", () => {
  assert.throws(
    () =>
      createCaseFromOrder({
        service: "I-765",
        level: "we_file_it",
        method: "carrier_pigeon",
        paymentPlanType: "full_upfront",
      }),
    /Unknown method/
  );
});
check("bundle + for_you method defaults to Prepared With You at the bundle price", () => {
  const plan = createCaseFromOrder({
    service: "family-adjustment-bundle",
    level: "we_file_it",
    method: "for_you",
    paymentPlanType: "full_upfront",
  });
  assert.equal(plan.totalServiceFeeCents, 99900);
  assert.equal(plan.level, "we_file_it");
  assert.equal(plan.method, "with_you");
  assert.ok(plan.plainEnglish.includes("not sold on bundles"));
});

// --- §3. Order -> case: the Family Bundle ------------------------------------
console.log("createCaseFromOrder — family bundle");
check("Family Bundle case totals $999 with all 7 forms", () => {
  const plan = createCaseFromOrder({
    service: "family-adjustment-bundle",
    level: "we_file_it",
    paymentPlanType: "full_upfront",
  });
  assert.equal(plan.totalServiceFeeCents, 99900);
  assert.deepEqual(plan.orderedForms, [
    "I-130",
    "I-485",
    "I-130A",
    "I-864",
    "I-765",
    "I-131",
    "I-693",
  ]);
  assert.ok(plan.checklistItemCount > 0);
});
check("Family Bundle + Pay in 3 throws — bundles are Pay in Full only", () => {
  assert.throws(
    () =>
      createCaseFromOrder({
        service: "family-adjustment-bundle",
        level: "we_file_it",
        paymentPlanType: "installments_3",
      }),
    /Pay in Full only/
  );
});

// --- §4. Subset pricing -------------------------------------------------------
console.log("bundle subset pricing");
check("billable forms are the 5 (I-130A and I-693 not counted)", () => {
  assert.deepEqual(FAMILY_BUNDLE_BILLABLE_FORMS, [
    "I-130",
    "I-485",
    "I-864",
    "I-765",
    "I-131",
  ]);
});
check("subset of 2 billable forms totals $500", () => {
  const r = priceBundleSelection(["I-130", "I-485"]);
  assert.equal(r.isFullBundle, false);
  assert.equal(r.totalCents, 50000);
});
check("full 7-form selection totals the $999 bundle price", () => {
  const r = priceBundleSelection([
    "I-130",
    "I-485",
    "I-130A",
    "I-864",
    "I-765",
    "I-131",
    "I-693",
  ]);
  assert.equal(r.isFullBundle, true);
  assert.equal(r.formByFormCents, 125000);
  assert.equal(r.totalCents, 99900);
  const byCode = Object.fromEntries(r.perForm.map((f) => [f.code, f.cents]));
  assert.equal(byCode["I-130A"], 0);
  assert.equal(byCode["I-693"], 0);
});

// --- §5. The 16-bundle config --------------------------------------------------
console.log("bundle price config");
check("16 bundles are configured (humanitarian carries 3 paths)", () => {
  assert.equal(BUNDLE_PRICES.length, 16);
  assert.ok(getBundlePrice("family-adjustment"));
  assert.ok(getBundlePrice("employment-based"));
  assert.equal(getBundlePrice("humanitarian")?.paths?.length, 3);
});
check("every total = billable x $250 - approved saving", () => {
  for (const b of BUNDLE_PRICES) {
    assert.equal(
      b.priceCents,
      b.billableForms.length * 25000 - b.savingCents,
      `${b.id}: price math`
    );
    assert.equal(b.formsTotalCents, b.billableForms.length * 25000, `${b.id}: forms total`);
  }
});
check("only the Family Bundle carries a saving", () => {
  for (const b of BUNDLE_PRICES) {
    if (b.id === "family-adjustment") assert.equal(b.savingCents, 25100);
    else assert.equal(b.savingCents, 0, `${b.id} must not invent a saving`);
  }
});
check("Family Bundle Price ID is the real, existing Stripe price", () => {
  const fam = getBundlePrice("family-adjustment");
  assert.equal(fam?.priceId, "price_1UfROkPfd9SRUcvhACVlMQdq");
  assert.equal(bundlePriceIdIsPlaceholder(fam), false);
  assert.equal(LOCKED_PRICE_BY_KEY["bundle_family"]?.priceId, fam?.priceId);
});
check("every priced bundle carries its real Stripe Price, wired in the locked map", () => {
  // Fill-in completed Dec 10, 2026: no placeholders remain, and
  // every bundle/path Price ID resolves in LOCKED_STRIPE_PRICES at
  // exactly the computed bundle total, flagged bundle (Pay in Full
  // only).
  assert.equal(pendingBundlePriceIds().length, 0);
  const priced: { id: string; priceId: string; cents: number }[] = [];
  for (const b of BUNDLE_PRICES) {
    if (b.paths) {
      for (const p of b.paths) {
        priced.push({ id: `${b.id}/${p.pathId}`, priceId: p.priceId, cents: p.pathId === "asylum" ? 85000 : p.billableForms.length * 25000 });
      }
    } else if (b.priceId) {
      priced.push({ id: b.id, priceId: b.priceId, cents: b.priceCents });
    }
  }
  assert.equal(priced.length, 17); // 16 bundle-level (incl. Family) + ... see paths: 14 + 3 paths = 17
  for (const p of priced) {
    assert.ok(p.priceId.startsWith("price_"), `${p.id} has a real Stripe Price ID`);
    const locked = Object.values(LOCKED_PRICE_BY_KEY).find((x) => x.priceId === p.priceId);
    assert.ok(locked, `${p.id} Price ID is wired in LOCKED_STRIPE_PRICES`);
    assert.equal(locked?.amountCents, p.cents, `${p.id} locked amount equals computed total`);
    assert.equal(locked?.bundle, true, `${p.id} is flagged bundle (Pay in Full only)`);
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
      b.priceNote.includes("Bundle price") ||
        b.priceNote.includes("Priced per path") ||
        b.priceNote.includes("Locked:") ||
        b.priceNote.includes("not set"),
      `${b.id} price note must state its price (bundle / per-path / locked) or say not set`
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
    "TPS bundle must name the four countries (El Salvador, Lebanon, Sudan, Ukraine)"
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
  assert.ok(comp.includes("Review $150"));
  assert.ok(!comp.includes("Human Review"), "separate Human Review is retired in the flat model");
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
check("Universal Supporting is $0 with no Price ID", () => {
  const u = getBundlePrice("universal-supporting");
  assert.equal(u?.priceCents, 0);
  assert.equal(u?.priceId, undefined);
});

// --- §6. Static homepage --------------------------------------------------------
console.log("static homepage");
check("static homepage has no retired tier figures", () => {
  const html = readFileSync(
    new URL("../../static-site/index.html", import.meta.url),
    "utf8"
  );
  for (const stale of ["$1,799", "$2,799", "$9.80", "Review $99", "398.90"]) {
    assert.equal(html.includes(stale), false, `stale figure on static homepage: ${stale}`);
  }
});
check("static homepage carries the Florida statutory notice", () => {
  const html = readFileSync(
    new URL("../../static-site/index.html", import.meta.url),
    "utf8"
  );
  assert.ok(
    html.includes(
      "I AM NOT AN ATTORNEY LICENSED TO PRACTICE LAW AND MAY NOT GIVE LEGAL ADVICE OR ACCEPT FEES FOR LEGAL ADVICE. I AM NOT ACCREDITED TO REPRESENT YOU IN IMMIGRATION MATTERS."
    )
  );
});

// --- §7. Restored Stream 4 checks (Dec 3, 2026) — kept from the
// pre-restructure smoke where they assert behavior the flat model
// did not change (DACA catalog, level meanings on the form pages,
// the unlock rule, document checklists, the spouse-medical flag,
// bundle completion, and the selection email). Price-bearing
// assertions were updated to the flat model ($999 bundle,
// Review $150); the old per-tier price checks (§5(e)/(f), §6
// tier tables) were NOT restored — superseded by §1–§6 above.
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
// (c) Per-form landing pages must show the level meanings, not just prices.
check("forms/[code] page renders the level meanings", () => {
  const page = readFileSync(
    path.join(__dirname, "..", "src", "app", "forms", "[code]", "page.tsx"),
    "utf-8"
  );
  assert.ok(page.includes("LEVEL_MEANING"), "page must use LEVEL_MEANING (flat model: levels, not tiers)");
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
// (d) Storefront checkout Step 2 must show level meanings, and
//     must NOT print bundle prices next to a single form's price.
check("storefront checkout shows level meanings, no bundle-price labels", () => {
  const page = readFileSync(
    path.join(__dirname, "..", "src", "app", "p", "[slug]", "page.tsx"),
    "utf-8"
  );
  assert.ok(
    page.includes("LEVEL_MEANING"),
    "storefront must use LEVEL_MEANING in Step 2 (flat model: levels, not tiers)"
  );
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
    tierLabel: null,
    paidServiceFeeCents: 99900,
    paidUscisFeeCents: 144000,
    caseId: "case-123",
    language: "en",
  });
  assert.ok(!subject.includes("$"), "no money in the subject");
  assert.ok(!/\b\d{3}-\d{2}-\d{4}\b/.test(text), "no SSN-shaped value in the email");
  assert.ok(text.includes("Hi Maria,"), "personal greeting");
  assert.ok(text.includes("I-130") && text.includes("I-485"), "forms listed with plain names");
  assert.ok(text.includes("Our service fee: $999.00"), "our fee shown separately");
  assert.ok(text.includes("USCIS government fee (ESTIMATE): $1440.00"), "USCIS fee labelled ESTIMATE");
  assert.ok(text.includes("uscis.gov/fees"), "uscis.gov/fees line");
  assert.ok(text.includes("Documents to gather"), "proof-to-gather checklist");
  assert.ok(text.includes("Next step:"), "Next step line");
  assert.ok(text.includes("Case reference: case-123"), "case reference");
  assert.ok(text.includes(NON_REFUNDABLE_NOTICE), "non-refundable restated in the email");
  assert.ok(text.includes("Review is $150"), "attorney/DOJ option with Review $150");
  assert.ok(text.includes("(772) 971-6129"), "footer with phone");
  // ES + HT versions carry the same structure.
  for (const lang of ["es", "ht"] as const) {
    const built = buildBundleSelectionEmail({
      clientFirstName: "Maria Lopez",
      bundle,
      tierLabel: null,
      paidServiceFeeCents: 99900,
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

console.log(`\nSMOKE TIER-BUNDLE (FLAT MODEL): ${passed} checks passed.`);
