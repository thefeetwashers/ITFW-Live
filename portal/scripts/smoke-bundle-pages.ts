// Smoke test: Standalone bundle pages (Dec 11, 2026) —
// /bundles/<slug>, one page per bundle (Humanitarian split into its
// three priced paths), each with the locked "Why these forms travel
// together" explanation, the stages path, the cart-format price
// block and the gated checklist preview.
// Run with:
//   npx -y tsx scripts/smoke-bundle-pages.ts
// (tsx is NOT a project dependency; it is fetched on demand for this
// test only, as in the other smoke scripts.)
//
// Proves:
//   1. Coverage: every bundle in lib/bundlePrices.ts has a page —
//      the 15 single-price bundles, the 3 Humanitarian paths, and
//      the $0 Universal Supporting page (18 pages for 16 bundles).
//   2. Prices resolve, never re-typed: each page's price + Stripe
//      Price ID equals the locked Stripe amount for its bundle /
//      path in lib/bundlePrices.ts (asylum = $850 all-in).
//   3. Only Family Adjustment carries a saving ($251 on $1,250);
//      every other page's saving is 0.
//   4. The explanation copy is present, substantial, and promises
//      no outcome (no "guarantee", no "will be approved").
//   5. Fee lines resolve from the cheatsheet data: a stated single
//      figure is used verbatim (I-485 "$1,440 — paper only"), an
//      unconfirmed fee gets the honest fallback text, I-693 is the
//      doctor's fee (never summed as a USCIS fee is fine — it sums
//      as $0), and multi-option fees (N-400) are never summed.
//   6. Stages + checklist previews come from the cheatsheet data;
//      Humanitarian pages are filtered to their own path (asylum
//      page shows no VAWA documents, and vice versa).
//   7. The page component carries the locked design elements
//      (price at top, why heading, stages path, cart block with
//      method + subtotals, checklist heading, Prepared-For-You
//      bundle note) and seo.ts registers every page in the sitemap
//      with resolvable metadata.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert";

import {
  BUNDLE_PAGES,
  bundlePageDef,
  resolveBundlePage,
  FEE_FALLBACK_TEXT,
  I693_PART1_NOTE,
  DOS_FORM_NOTE,
  FRP_ENDED_NOTE,
  AR11_GUIDANCE_NOTE,
} from "../src/lib/bundlePages";
import { BUNDLE_PRICES } from "../src/lib/bundlePrices";
import { getLockedPriceById } from "../src/lib/stripePrices";
import { PUBLIC_SITEMAP_PATHS, metaForPublicPath } from "../src/lib/seo";

const ROOT = join(__dirname, "..");
const PAGE_SRC = readFileSync(
  join(ROOT, "src", "app", "bundles", "[slug]", "page.tsx"),
  "utf8"
);

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`ok ${passed} - ${name}`);
}

// ---- 1. Coverage -----------------------------------------------------------
check("18 standalone bundle pages (16 bundles, Humanitarian x3)", () => {
  assert.equal(BUNDLE_PAGES.length, 18);
  const slugs = new Set(BUNDLE_PAGES.map((p) => p.slug));
  assert.equal(slugs.size, 18, "slugs must be unique");
});

check("every bundlePrices bundle is covered by at least one page", () => {
  for (const b of BUNDLE_PRICES) {
    const pages = BUNDLE_PAGES.filter((p) => p.bundleId === b.id);
    assert.ok(pages.length >= 1, `bundle ${b.id} has no page`);
    if (b.paths) {
      assert.equal(pages.length, b.paths.length, `${b.id} needs one page per path`);
      for (const path of b.paths) {
        assert.ok(
          pages.some((p) => p.pathId === path.pathId),
          `${b.id} path ${path.pathId} has no page`
        );
      }
    } else {
      assert.equal(pages.length, 1, `${b.id} should have exactly one page`);
    }
  }
});

// ---- 2 + 3. Prices resolve from the locked data -----------------------------
check("every page's price + Price ID equals the locked Stripe amount", () => {
  for (const def of BUNDLE_PAGES) {
    const page = resolveBundlePage(def);
    if (def.bundleId === "universal-supporting") {
      assert.equal(page.priceCents, 0);
      assert.equal(page.priceId, undefined, "supporting bundle has no Price ID by design");
      continue;
    }
    assert.ok(page.priceId, `${def.slug} must carry a Stripe Price ID`);
    const locked = getLockedPriceById(page.priceId!);
    assert.ok(locked, `${def.slug} Price ID must be in the locked Stripe map`);
    assert.equal(page.priceCents, locked!.amountCents, `${def.slug} price drift`);
  }
});

check("asylum page is $850 all-in (the locked exception)", () => {
  const page = resolveBundlePage(bundlePageDef("humanitarian-asylum")!);
  assert.equal(page.priceCents, 85000);
});

check("savings are computed from the code data (billable x $250 - price)", () => {
  // Founder addendum (Dec 11, 2026): show "you save $X" ONLY where
  // billableForms x $250 - bundle price > 0, computed from the code —
  // the pasted table's $751 Family figure (counting I-130A + I-693
  // as paid forms) is rejected. Verified against the code: only
  // Family Adjustment is positive ($251). The addendum's expected
  // $250 savings for Consular / K-1 / Humanitarian Parole do NOT
  // verify from the code data — those bundles price exactly at
  // billable x $250, so their computed saving is $0 and no saving
  // is shown.
  for (const def of BUNDLE_PAGES) {
    const page = resolveBundlePage(def);
    if (def.pathId) {
      assert.equal(page.savingCents, 0, `${def.slug} path must claim no saving`);
      continue;
    }
    const expected = Math.max(0, page.formsTotalCents - page.priceCents);
    assert.equal(page.savingCents, expected, `${def.slug} saving must be computed`);
  }
  const family = resolveBundlePage(bundlePageDef("family-adjustment")!);
  assert.equal(family.formsTotalCents, 125000);
  assert.equal(family.savingCents, 25100);
  assert.equal(family.priceCents, 99900);
  for (const slug of ["consular-family", "k1-fiance", "humanitarian-parole"]) {
    assert.equal(
      resolveBundlePage(bundlePageDef(slug)!).savingCents,
      0,
      `${slug} prices exactly at billable x $250 — no saving may be shown`
    );
  }
});

// ---- 4. Explanation copy -----------------------------------------------------
check("every page has substantial why-copy that promises no outcome", () => {
  for (const def of BUNDLE_PAGES) {
    assert.ok(def.why.length >= 200, `${def.slug} why-copy too thin`);
    assert.ok(
      !/guarantee|will be approved|approval is assured/i.test(def.why),
      `${def.slug} why-copy must never promise approval`
    );
    assert.ok(def.metaDescription.length >= 50, `${def.slug} meta too thin`);
  }
});

check("honesty lines survive verbatim in the sensitive copies", () => {
  const asylum = bundlePageDef("humanitarian-asylum")!;
  assert.ok(asylum.why.includes("we never invent them"));
  assert.ok(asylum.why.includes("$850 all-in"));
  const waivers = bundlePageDef("inadmissibility-waivers")!;
  assert.ok(waivers.why.includes("our preparers help clerically only"));
  assert.ok(waivers.why.includes("attorney or DOJ representative is recommended"));
  const vawa = bundlePageDef("humanitarian-vawa")!;
  assert.ok(vawa.why.includes("never charges for the safety information itself"));
});

// ---- 5. Fee-line resolution ---------------------------------------------------
check("fee lines resolve from the cheatsheet data, never invented", () => {
  const family = resolveBundlePage(bundlePageDef("family-adjustment")!);
  const i485 = family.feeLines.find((l) => l.code === "I-485");
  assert.equal(i485?.feeText, "$1,440 — paper only");
  assert.equal(i485?.feeCents, 144000);
  const i130 = family.feeLines.find((l) => l.code === "I-130");
  assert.equal(i130?.feeText, FEE_FALLBACK_TEXT, "I-130 fee is unconfirmed in the data");
  assert.equal(i130?.feeCents, null);
  const i693 = family.feeLines.find((l) => l.code === "I-693 (Part 1)");
  assert.equal(i693?.feeCents, 0);
  assert.ok(i693?.feeText.includes("paid to the doctor"));
  assert.equal(family.uscisComplete, false, "family has unconfirmed fees — no exact total");
  assert.ok(family.uscisKnownCents >= 144000);
});

check("multi-option fees are shown verbatim but never summed (N-400)", () => {
  const cit = resolveBundlePage(bundlePageDef("citizenship")!);
  const n400 = cit.feeLines.find((l) => l.code === "N-400");
  assert.equal(n400?.feeText, FEE_FALLBACK_TEXT);
  assert.equal(n400?.feeCents, null);
  assert.equal(cit.uscisComplete, false);
});

check("supporting forms carry no USCIS fee and no checkout", () => {
  const sup = resolveBundlePage(bundlePageDef("universal-supporting")!);
  assert.ok(sup.feeLines.every((l) => l.feeCents === 0));
  assert.equal(sup.uscisComplete, true);
  assert.equal(sup.uscisKnownCents, 0);
});

// ---- 6. Stages + checklists from the data, paths filtered ---------------------
check("stages and checklist previews come from the cheatsheet data", () => {
  for (const def of BUNDLE_PAGES) {
    const page = resolveBundlePage(def);
    assert.ok(page.stages.length >= 1, `${def.slug} has no stages`);
    assert.ok(page.documents.length >= 1, `${def.slug} has no checklist`);
    for (const s of page.stages) assert.ok(s.forms.length >= 1);
  }
  const k1 = resolveBundlePage(bundlePageDef("k1-fiance")!);
  assert.equal(k1.stages.length, 3, "K-1 is a three-stage path");
  const consular = resolveBundlePage(bundlePageDef("consular-family")!);
  assert.equal(consular.stages.length, 2, "consular is a two-stage path");
});

check("humanitarian pages are filtered to their own path", () => {
  const asylum = resolveBundlePage(bundlePageDef("humanitarian-asylum")!);
  assert.equal(asylum.stages.length, 1);
  assert.ok(asylum.documents.every((d) => d.startsWith("ASYLUM")));
  const vawa = resolveBundlePage(bundlePageDef("humanitarian-vawa")!);
  assert.equal(vawa.stages.length, 1);
  assert.ok(vawa.documents.every((d) => d.startsWith("VAWA")));
  const uvisa = resolveBundlePage(bundlePageDef("humanitarian-u-visa")!);
  assert.equal(uvisa.stages.length, 1);
  assert.ok(uvisa.documents.every((d) => d.startsWith("U VISA")));
});

// ---- 7. Page component + seo registration --------------------------------------
check("page component carries the locked design elements", () => {
  for (const needle of [
    "Why these forms travel together",
    "Your personal checklist starts with…",
    "Prepared With You",
    "Prepared For You is not sold on bundles",
    "Our preparation fees",
    "Government fees",
    "Pay in Full only",
    "CheckoutButton",
    "generateStaticParams",
    "notFound()",
  ]) {
    assert.ok(PAGE_SRC.includes(needle), `page.tsx missing: ${needle}`);
  }
});

check("seo registers every bundle page with resolvable metadata", () => {
  for (const def of BUNDLE_PAGES) {
    const path = `/bundles/${def.slug}`;
    assert.ok(PUBLIC_SITEMAP_PATHS.includes(path), `${path} missing from sitemap`);
    const meta = metaForPublicPath(path);
    assert.ok(meta, `${path} metadata must resolve`);
    assert.ok(meta!.title.includes(def.title), `${path} meta title drift`);
  }
  assert.equal(metaForPublicPath("/bundles/no-such-bundle"), null);
});

// ---- 8. Founder addendum: I-693 (Part 1) + DS form labels ----------------------
check("I-693 is labelled (Part 1) with the civil-surgeon note on bundles 1/3/12/16", () => {
  for (const slug of ["family-adjustment", "k1-fiance", "cuban-adjustment", "employment-based"]) {
    const page = resolveBundlePage(bundlePageDef(slug)!);
    const stageForm = page.stages
      .flatMap((s) => s.forms)
      .find((f) => f.code === "I-693 (Part 1)");
    assert.ok(stageForm, `${slug} must label I-693 (Part 1)`);
    assert.equal(stageForm!.note, I693_PART1_NOTE);
    const feeLine = page.feeLines.find((l) => l.code === "I-693 (Part 1)");
    assert.ok(feeLine, `${slug} fee line must carry the (Part 1) label`);
    assert.ok(feeLine!.feeText.includes("paid to the doctor"));
  }
});

check("DS-260 / DS-160 are labelled Department of State, not USCIS", () => {
  const consular = resolveBundlePage(bundlePageDef("consular-family")!);
  const ds260 = consular.stages.flatMap((s) => s.forms).find((f) => f.code === "DS-260");
  assert.ok(ds260?.note?.includes(DOS_FORM_NOTE));
  const k1 = resolveBundlePage(bundlePageDef("k1-fiance")!);
  const ds160 = k1.stages.flatMap((s) => s.forms).find((f) => f.code === "DS-160");
  assert.ok(ds160?.note?.includes(DOS_FORM_NOTE));
});

// ---- 9. Verified notes (Dec 11, 2026 verification pass) ------------------------
check("TPS page states the verified designations and the Lebanon and Sudan terminations", () => {
  const tps = resolveBundlePage(bundlePageDef("tps")!);
  assert.ok(!tps.sequence.includes("Lebanon"), "stale sequence must not list Lebanon as active");
  assert.ok(
    tps.extraNotes.some((n) => n.includes("El Salvador · Ukraine — designated")),
    "designated line missing"
  );
  assert.ok(tps.extraNotes.some((n) => n === "Lebanon: TPS terminates February 12, 2027."));
  assert.ok(
    tps.extraNotes.some((n) => n.startsWith("Sudan: TPS terminates February 16, 2027")),
    "Sudan termination line missing"
  );
  assert.ok(
    !tps.extraNotes.join(" ").includes("extension"),
    "no new ES/Ukraine extension may be claimed"
  );
});

check("FRP-ended note appears on Consular Family and Humanitarian Parole only", () => {
  for (const slug of ["consular-family", "humanitarian-parole"]) {
    const page = resolveBundlePage(bundlePageDef(slug)!);
    assert.ok(page.extraNotes.includes(FRP_ENDED_NOTE), `${slug} missing the FRP note`);
    assert.ok(FRP_ENDED_NOTE.includes("Standard I-130 family petitions are not affected"));
  }
  const family = resolveBundlePage(bundlePageDef("family-adjustment")!);
  assert.ok(!family.extraNotes.includes(FRP_ENDED_NOTE));
});

check("AR-11 Jan 2027 guidance + G-1651 payment note on the Supporting page", () => {
  const sup = resolveBundlePage(bundlePageDef("universal-supporting")!);
  assert.ok(sup.extraNotes.includes(AR11_GUIDANCE_NOTE));
  assert.ok(AR11_GUIDANCE_NOTE.includes("USPS mail forwarding does NOT count"));
  assert.ok(sup.priceNote?.includes("G-1651"), "payment-methods note missing");
  assert.ok(sup.priceNote?.includes("G-1450") && sup.priceNote?.includes("G-1650"));
});

check("I-907 shows the verified $2,965 premium fee, unsummed, still $0 toward our price", () => {
  const eb = resolveBundlePage(bundlePageDef("employment-based")!);
  const line = eb.feeLines.find((l) => l.code === "I-907");
  assert.ok(line?.feeText.includes("$2,965"), "I-907 fee must be the verified figure");
  assert.equal(line?.feeCents, null, "optional premium fee is never summed");
});

check("I-765 shows $260 with its condition where it rides with a fee-paid I-485", () => {
  for (const slug of ["family-adjustment", "k1-fiance", "cuban-adjustment", "employment-based", "humanitarian-vawa"]) {
    const page = resolveBundlePage(bundlePageDef(slug)!);
    const line = page.feeLines.find((l) => l.code === "I-765");
    assert.ok(line?.feeText.startsWith("$260"), `${slug} I-765 must show the $260 line`);
    assert.ok(line!.feeText.includes("pending fee-paid I-485 (filed after April 1, 2024)"));
    assert.equal(line?.feeCents, null, "conditional fee is never summed");
  }
  const tps = resolveBundlePage(bundlePageDef("tps")!);
  const tpsLine = tps.feeLines.find((l) => l.code === "I-765");
  assert.ok(!tpsLine?.feeText.startsWith("$260"), "TPS I-765 keeps its own data fee");
});

check("consular fees: DS-260 $325/person, AoS review $120/case, Immigrant Fee $235", () => {
  const consular = resolveBundlePage(bundlePageDef("consular-family")!);
  const ds260 = consular.feeLines.find((l) => l.code === "DS-260");
  assert.ok(ds260?.feeText.includes("$325 per person"));
  const aos = consular.feeLines.find((l) => l.code === "I-864 — NVC review");
  assert.ok(aos?.feeText.includes("$120 per case"));
  const immigrant = consular.feeLines.find((l) => l.code === "USCIS Immigrant Fee");
  assert.equal(immigrant?.feeText, "$235");
  assert.ok(consular.priceNote?.includes("$445"), "one-person $445 label missing");
  const k1 = resolveBundlePage(bundlePageDef("k1-fiance")!);
  const ds160 = k1.feeLines.find((l) => l.code === "DS-160");
  assert.ok(ds160?.feeText.includes("$265 — K visa fee"), "DS-160 on K-1 is the K visa fee only");
});

// ---- 10. "See this bundle in full" links wherever bundles are listed ------------
check("pricing page lists every bundle with a 'See this bundle in full' link", () => {
  const pricing = readFileSync(join(ROOT, "src", "app", "pricing", "page.tsx"), "utf8");
  assert.ok(pricing.includes("See this bundle in full"));
  for (const def of BUNDLE_PAGES) {
    assert.ok(
      pricing.includes(`slug: "${def.slug}"`),
      `pricing page missing slug for ${def.slug}`
    );
  }
});

check("portal homepage family card + static table carry the full-page links", () => {
  const home = readFileSync(join(ROOT, "src", "app", "page.tsx"), "utf8");
  assert.ok(home.includes("See this bundle in full"));
  assert.ok(home.includes('href="/bundles/family-adjustment"'));
  const staticHtml = readFileSync(join(ROOT, "..", "static-site", "index.html"), "utf8");
  const occurrences = staticHtml.split("See this bundle in full").length - 1;
  assert.equal(occurrences, 18, "static table: one link per bundle page (Humanitarian x3)");
  for (const def of BUNDLE_PAGES) {
    assert.ok(
      staticHtml.includes(`https://immigration.niptei.com/app/bundles/${def.slug}`),
      `static table missing link for ${def.slug}`
    );
  }
});

check("page component renders the notice box, price note and form notes", () => {
  for (const needle of ["extraNotes", "priceNote", "f.note", "page.sequence"]) {
    assert.ok(PAGE_SRC.includes(needle), `page.tsx missing: ${needle}`);
  }
});

// ---- 15. Per-form checklists (founder addition, Dec 11 ~2:21 PM) ---------------
check("every page has a checklist section for EVERY form in the bundle", () => {
  for (const def of BUNDLE_PAGES) {
    const page = resolveBundlePage(def);
    const formCodes = new Set(
      page.stages.flatMap((s) => s.forms.map((f) => f.code))
    );
    assert.equal(
      page.formChecklists.length,
      formCodes.size,
      `${def.slug}: checklist sections != bundle forms`
    );
    for (const fc of page.formChecklists) {
      assert.ok(formCodes.has(fc.code), `${def.slug}: stray section ${fc.code}`);
      assert.ok(
        fc.freeItems.length <= 3,
        `${def.slug}/${fc.code}: more than 3 free items`
      );
      if (fc.source !== "none") {
        assert.ok(fc.totalItems >= fc.freeItems.length && fc.totalItems > 0);
      } else {
        assert.equal(fc.totalItems, 0);
        assert.equal(fc.freeItems.length, 0);
      }
    }
  }
});

check("per-form checklist items come from the real template data", () => {
  const family = resolveBundlePage(bundlePageDef("family-adjustment")!);
  const i130 = family.formChecklists.find((c) => c.code === "I-130");
  assert.equal(i130?.source, "template");
  assert.equal(i130?.totalItems, 5);
  assert.equal(i130?.freeItems.length, 3);
  const i864 = family.formChecklists.find((c) => c.code === "I-864");
  assert.equal(i864?.source, "template");
  assert.equal(i864?.totalItems, 8); // the standalone I-864 template
  const asylum = resolveBundlePage(bundlePageDef("humanitarian-asylum")!);
  const i589 = asylum.formChecklists.find((c) => c.code === "I-589");
  assert.equal(i589?.source, "template");
  assert.equal(i589?.totalItems, 5);
  const waivers = resolveBundlePage(bundlePageDef("inadmissibility-waivers")!);
  const i601a = waivers.formChecklists.find((c) => c.code === "I-601A");
  assert.notEqual(i601a?.source, "template"); // no template exists — never faked
  const k1 = resolveBundlePage(bundlePageDef("k1-fiance")!);
  assert.ok(k1.formChecklists.some((c) => c.code === "I-693 (Part 1)"));
});

check("page component renders per-form checklist sections", () => {
  for (const needle of [
    "page.formChecklists",
    "fc.freeItems",
    "Also on your list for this bundle",
    "page.alsoGather",
  ]) {
    assert.ok(PAGE_SRC.includes(needle), `page.tsx missing: ${needle}`);
  }
});

console.log(`\nsmoke-bundle-pages: ${passed}/${passed} checks passed`);
