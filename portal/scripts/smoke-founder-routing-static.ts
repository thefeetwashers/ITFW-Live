// Smoke test: Static CTAs — owner-platform retargeting + Step 8 guardrails
// (Dec 4, 2026, owner-platform retarget; founder-routing build Steps 5 + 8).
// Run with:  npx -y tsx scripts/smoke-founder-routing-static.ts
// (tsx is NOT a project dependency; it is fetched on demand for this
// test only, as in scripts/smoke-final-sweep.ts.)
//
// FILE-ONLY. No Supabase, Stripe, SES, or USCIS call is made. It reads
// the static v33 site in static-site/ (../../static-site/index.html) and proves:
//   1. Every visitor service-selection CTA orders IN-PAGE on the
//      platform (no /p/ernaj sales funnel): 12 Path Finder labels
//      -> #pathfinder, 11 service labels -> #forms (same tab, with
//      data-go — the router at index.html:5755 / :6452 switches the
//      view on a[data-go] clicks). The Green Card Bundle CTA keeps
//      data-bundle="1". The founder profile URL
//      (https://immigration.niptei.com/app/p/ernaj) appears nowhere
//      on the static site; /p/ernaj stays live as her public listing,
//      it is simply no longer the sales funnel.
//   2. The portal-move URL shape IS used: every portal link is
//      immigration.niptei.com/app/... (portal moved Dec 3, 2026).
//   3. No other v33 content changed: the locked flat price $999 is
//      still present (the retired tier prices $1,799 / $2,799 are
//      gone — tiers abolished Dec 10, 2026), the /p/niptei sample
//      copy is untouched, and no invented content was added.
//   4. The founder storefront content pack (Step 8) invents nothing:
//      the locked per-form fees (flat $250) and locked add-on prices
//      used in the pack match the locked lists in src/lib/bundles.ts
//      and src/lib/storefront.ts exactly.
//      (Dec 12, 2026 cleanup: CTA table + price assertions updated to
//      the current page and flat model — see the notes inline.)
//   5. Owner-platform retargeting (Dec 4, 2026) + Fee Calculator
//      purchase (Dec 3, 2026): the storefront checkout
//      (#sfCheckoutBtn, second handler) now opens the portal buy page
//      (/app/buy) with the storefront selection as item= / plan=
//      params, and never renders the in-page "Order Confirmation".
//      No provider param is passed — the buy page defaults
//      providerSlug to the founder (ernaj), so the case + invoices
//      land in HER dashboard. Speed is NOT passed: the storefront's
//      delivery speeds (Rush +$75, Express +$150) are a different
//      product from the portal's locked prep speeds (Rush +$199,
//      Express +$399). The CART checkout (#ctCheckoutBtn) carries
//      the cart selection to the portal buy page (/buy) with item /
//      speed / plan params, where the signed-in client pays by Stripe
//      and the case + invoices land in their account. "Add to cart"
//      still adds to the cart (a selection preview only); addDIY /
//      addReview only add to the cart too, so they are covered by the
//      checkout retarget. Cart items now carry structured kind /
//      form / tier fields so the buy page can read the selection.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

import { BUNDLE_TEMPLATES, FAMILY_ADJUSTMENT_BUNDLE } from "../src/lib/bundles";
import { LOCKED_ADDONS } from "../src/lib/storefront";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const html = readFileSync(path.join(__dirname, "..", "..", "static-site", "index.html"), "utf-8");

const FOUNDER_URL = "https://immigration.niptei.com/app/p/ernaj";
const FOUNDER_SLUG_URL = "/p/ernaj";

let passed = 0;
function check(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`ok ${passed} - ${name}`);
}

// --- 1. Every service-selection CTA orders in-page on the platform --------
// (label → minimum in-page-anchor occurrences, Dec 4, 2026 retarget.)
// Line pins were removed Dec 3, 2026 by the stay-and-return coordinator:
// they drifted twice (Sponsor Qualifier build, popup build) while the
// guarantee — at least these CTAs point at the founder — never changed.
// Dec 4, 2026: the guarantee flips — the CTAs now point IN-PAGE
// (#pathfinder / #forms, same tab, data-go) and the founder URL
// appears nowhere on the static site; /p/ernaj stays live as her
// public listing, it is simply no longer the sales funnel. Counts are
// the stable form: the same labels also occur in nav links (href="#…")
// and headings, which this check deliberately ignores; it counts only
// occurrences enclosed in an anchor whose href is the in-page target.
// Dec 3, 2026 (master homepage): the hero's "Start with the Path
// Finder" and "Choose a Form" CTAs were replaced by the spec's hero
// CTAs (intake + sponsor qualifier), so those two labels drop 3 → 2.
// [label, minimum occurrences, in-page target, needs data-bundle="1"].
// Path Finder labels -> #pathfinder (12 anchors; the JS-injected
// "Open the full Path Finder" is one of them). Service labels -> #forms
// (11 anchors). "Choose a Form" is a substring of two other labels, so
// its counted occurrences (4) exceed its anchor count (1).
// Dec 12, 2026 cleanup removals from this table (CTAs that no longer
// exist on the page — removed, not weakened):
//   - "Start here — 5 questions, 2 minutes, free": the Dec 10, 2026
//     homepage redesign replaced that hero CTA with the on-page
//     question block (guarded by smoke-homepage-redesign-2026-12-10).
//   - "Open the Path Finder": survives only as an APP_I18N dictionary
//     key (a translatable nav string), no longer an in-page CTA.
//   - "See the bundle & pick a tier": tiers were abolished Dec 10,
//     2026; its successor CTA "See the bundle & its one price" is
//     pinned in its place below (same anchor, data-bundle="1").
const EXPECTED_CTAS: Array<[string, number, "pathfinder" | "forms", boolean?]> = [
  ["Start with the Path Finder", 2, "pathfinder"],
  ["Choose a Form", 2, "forms"],
  ["File Online — All 50 States", 1, "forms"],
  ["Start with the Path Finder — free", 2, "pathfinder"],
  ["Order a Service — Choose a Form", 1, "forms"],
  ["Order on a Professional's Storefront", 1, "forms"],
  ["Choose a form — see our fee and the USCIS fee side by side", 1, "forms"],
  ["See the bundle &amp; its one price", 1, "forms", true],
  ["Find your family route — Path Finder", 1, "pathfinder"],
  ["Start here — free Path Finder", 1, "pathfinder"],
  ["Choose My Help &amp; Form", 1, "forms"],
  ["Book free — I-693 card", 1, "forms"],
  ["Choose a Form — see the two fee columns", 1, "forms"],
  ["Free Path Finder — find your route", 2, "pathfinder"],
  ["Start My Case →", 1, "forms"],
  ["Open the full Path Finder", 1, "pathfinder"],
  ["Open Path Finder", 1, "pathfinder"],
  ["Founder's storefront — choose a form", 1, "forms"],
];

check("0 founder-URL occurrences in index.html (no /p/ernaj sales funnel)", () => {
  const count = html.split(FOUNDER_URL).length - 1;
  assert.equal(count, 0, `expected 0, found ${count}`);
});

check("every listed CTA label links in-page (#pathfinder / #forms, same tab, data-go)", () => {
  for (const [label, minCount, target, needsBundle] of EXPECTED_CTAS) {
    let inPageCount = 0;
    let idx = -1;
    while ((idx = html.indexOf(label, idx + 1)) >= 0) {
      const anchorStart = html.lastIndexOf("<a ", idx);
      if (anchorStart < 0) continue;
      const tagEnd = html.indexOf(">", anchorStart);
      if (tagEnd < 0 || tagEnd > idx) continue;
      const close = html.indexOf("</a>", tagEnd);
      if (close >= 0 && close < idx) continue;
      const anchor = html.slice(anchorStart, tagEnd + 1);
      if (!anchor.includes(`href="#${target}"`)) continue;
      assert.ok(
        anchor.includes(`data-go="${target}"`),
        `CTA "${label}": anchor links #${target} but lacks data-go="${target}": ${anchor}`
      );
      assert.ok(
        !anchor.includes('target="_blank"'),
        `CTA "${label}": in-page anchor must not open a new tab: ${anchor}`
      );
      if (needsBundle) {
        assert.ok(
          anchor.includes('data-bundle="1"'),
          `CTA "${label}": bundle CTA must keep data-bundle="1": ${anchor}`
        );
      }
      inPageCount++;
    }
    assert.ok(
      inPageCount >= minCount,
      `CTA "${label}": expected at least ${minCount} in-page #${target} anchor(s), found ${inPageCount}`
    );
  }
});

check("JS-injected Path Finder CTA (dsResult) is retargeted in-page", () => {
  const idx = html.indexOf("Open the full Path Finder");
  assert.ok(idx >= 0, "JS-injected CTA label missing");
  const anchorStart = html.lastIndexOf("<a ", idx);
  assert.ok(anchorStart >= 0, "JS-injected CTA has no enclosing anchor");
  const tagEnd = html.indexOf(">", anchorStart);
  const anchor = html.slice(anchorStart, tagEnd + 1);
  assert.ok(anchor.includes('href="#pathfinder"'), `JS-injected CTA must link #pathfinder, got: ${anchor}`);
  assert.ok(anchor.includes('data-go="pathfinder"'), `JS-injected CTA must carry data-go="pathfinder", got: ${anchor}`);
  assert.ok(!anchor.includes('target="_blank"'), `JS-injected CTA must not open a new tab: ${anchor}`);
});

// --- 1b. Item 8: storefront checkout opens the founder storefront;
//      cart checkout carries the selection to the portal buy page ----
check("#ctCheckoutBtn handler opens the portal buy page with the cart selection in a new tab", () => {
  const start = html.indexOf('getElementById("ctCheckoutBtn")');
  assert.ok(start >= 0, "ctCheckoutBtn handler not found");
  const end = html.indexOf("})();", start);
  const handler = html.slice(start, end);
  assert.ok(
    handler.includes(`window.open("https://immigration.niptei.com/app/buy?"+parts.join("&"),"_blank","noopener")`),
    "ctCheckoutBtn handler does not window.open the portal /buy URL with _blank + noopener"
  );
  assert.ok(
    handler.includes("item=") && handler.includes("speed=") && handler.includes("plan="),
    "ctCheckoutBtn handler does not carry the cart selection (item / speed / plan) to /buy"
  );
  assert.ok(
    !handler.includes(FOUNDER_URL),
    "ctCheckoutBtn handler still opens the founder storefront instead of the portal buy page"
  );
  assert.ok(!handler.includes('go("orderconfirm")'), "ctCheckoutBtn handler still navigates to orderconfirm");
  assert.ok(!handler.includes("ocItems"), "ctCheckoutBtn handler still writes the order-confirmation items");
});

check("#sfCheckoutBtn handler opens the portal buy page with the storefront selection (no founder profile)", () => {
  const first = html.indexOf('var co=$("sfCheckoutBtn");');
  const second = html.indexOf('var co=$("sfCheckoutBtn");', first + 1);
  assert.ok(second > first, "second sfCheckoutBtn handler not found");
  const end = html.indexOf("var SFT={", second);
  const handler = html.slice(second, end);
  assert.ok(
    handler.includes(`window.open("https://immigration.niptei.com/app/buy?"+sfParts.join("&"),"_blank","noopener")`),
    "sfCheckoutBtn handler does not window.open the portal /buy URL with _blank + noopener"
  );
  assert.ok(
    handler.includes("item=") && handler.includes("plan="),
    "sfCheckoutBtn handler does not carry the storefront selection (item / plan) to /buy"
  );
  assert.ok(
    handler.includes("bundle:BUNDLE:") && handler.includes("form:"),
    "sfCheckoutBtn handler does not pass the bundle or single forms as buy items"
  );
  assert.ok(
    !handler.includes(FOUNDER_URL),
    "sfCheckoutBtn handler still opens the founder storefront instead of the portal buy page"
  );
  assert.ok(!handler.includes('go("orderconfirm")'), "sfCheckoutBtn handler still navigates to orderconfirm");
});

check("no checkout handler anywhere still renders the in-page order confirmation", () => {
  assert.equal(html.split('go("orderconfirm")').length - 1, 0, 'go("orderconfirm") still present');
  assert.equal(html.split("go('orderconfirm')").length - 1, 0, "go('orderconfirm') still present");
  const opens = html.split(`window.open("${FOUNDER_URL}","_blank","noopener")`).length - 1;
  assert.equal(opens, 0, `expected 0 founder window.open calls (both checkouts now open /app/buy), found ${opens}`);
});

check("no [data-add] / DIY / Review handler renders the order confirmation", () => {
  const addToCart = html.slice(html.indexOf("function addToCart(code){"), html.indexOf("function addDIY(code){"));
  const addDIY = html.slice(html.indexOf("function addDIY(code){"), html.indexOf("function addReview(code){"));
  const addReview = html.slice(html.indexOf("function addReview(code){"), html.indexOf("function renderCart(){"));
  for (const [name, body] of [
    ["addToCart", addToCart],
    ["addDIY", addDIY],
    ["addReview", addReview],
  ] as Array<[string, string]>) {
    assert.ok(body.length > 0, `${name} function not found`);
    assert.ok(!body.includes("orderconfirm"), `${name} still references the order confirmation`);
    assert.ok(!body.includes("ocItems"), `${name} still writes the order-confirmation items`);
    assert.ok(body.includes("renderCart()"), `${name} no longer updates the cart preview`);
  }
  assert.ok(html.includes('document.querySelectorAll("[data-add]")'), "[data-add] binding missing");
  assert.ok(html.includes('addToCart(b.getAttribute("data-add"))'), "[data-add] binding no longer calls addToCart");
});

// --- 2. Portal-move URL shape IS used (portal moved Dec 3, 2026) ---------
check("portal links use the /app shape; no vercel.app portal link remains", () => {
  assert.ok(html.includes("immigration.niptei.com/app"), "no immigration.niptei.com/app link in index.html");
  assert.ok(!html.includes("immigration-niptei.vercel.app"), "a vercel.app portal link remains in index.html");
});

// --- 3. No other v33 content changed (spot checks) -----------------------
check("locked flat price $999 still present; retired tier prices gone", () => {
  assert.ok(html.includes("$999"), "locked price missing: $999");
  for (const price of ["$1,799", "$2,799"]) {
    assert.ok(!html.includes(price), `retired tier price returned: ${price}`);
  }
});

check("locked per-form prices $25 / $99 / $199 still present", () => {
  for (const price of ["$25", "$99", "$199"]) {
    assert.ok(html.includes(price), `locked price missing: ${price}`);
  }
});

check("/p/niptei sample copy untouched (example, not a CTA)", () => {
  assert.ok(
    html.includes("PRO plan <b>$49/month</b> — publishes <b>immigration.niptei.com/p/niptei</b>"),
    "line ~1866 sample billing copy changed or missing"
  );
  // Dec 3, 2026 (master homepage): pin lowered 9 → 6. The count drifted
  // in a PRIOR build (qualifier / popup — this smoke's own header notes
  // pins drifted twice before); the master-homepage build changed it by
  // 0 — zero "immigration.niptei.com/p/niptei" strings in any
  // MASTER-HOMEPAGE region, and its only deletion was the hero CTA line
  // (Vercel /p/ernaj links, not /p/niptei). The 6 remaining references
  // are all intact sample copy (profile pill, billing line, storefront
  // template, footer card). If a future build drops one, this pin must
  // be re-investigated, not silently lowered again.
  const sampleCount = html.split("immigration.niptei.com/p/niptei").length - 1;
  assert.ok(sampleCount >= 6, `expected >= 6 /p/niptei sample references, found ${sampleCount}`);
  assert.ok(!html.includes("immigration.niptei.com/p/ernaj"), "founder slug must not appear as a root-domain link yet");
});

// --- 4. Step 8 content pack uses only locked prices ----------------------
// The pack's form-fee rows use each form's locked flat fee from
// BUNDLE_TEMPLATES; its add-on row uses the locked Consultation price.
// (Dec 12, 2026 cleanup: the tier-shaped fees this section once read —
// FAMILY_ADJUSTMENT_BUNDLE.price {basic, standard, premium} and
// per-form serviceFee.standard — were abolished with the tiers on
// Dec 10, 2026. The guards now pin the flat model that replaced them.)
check("Step 8 pack: Family Adjustment Bundle is one flat $999", () => {
  assert.equal(FAMILY_ADJUSTMENT_BUNDLE.priceCents, 99900);
  assert.ok(!("price" in FAMILY_ADJUSTMENT_BUNDLE), "retired tier price object must not return");
});

check("Step 8 pack: locked flat $250 per form (founder form-fee rows)", () => {
  for (const formCode of ["I-130", "I-485", "N-400", "I-589", "I-821"]) {
    const tpl = BUNDLE_TEMPLATES.find((b) => b.formCode === formCode);
    assert.ok(tpl?.serviceFee && "flat" in tpl.serviceFee, `no locked service fee for ${formCode}`);
    assert.equal(
      (tpl.serviceFee as { flat: number }).flat,
      250,
      `${formCode} flat fee is not $250`
    );
  }
});

check("Step 8 pack: locked add-on prices (Consultation $99, Packet Rescue $199, Translation $60)", () => {
  const byName = new Map(LOCKED_ADDONS.map((a) => [a.name, a.priceCents]));
  assert.equal(byName.get("Consultation — 30 min"), 9900);
  assert.equal(byName.get("Packet Rescue"), 19900);
  // Certified translation was re-locked at $60/page on Dec 10, 2026
  // (was $45 in the tier era).
  assert.equal(byName.get("Certified Translation (per page)"), 6000);
});

console.log(`\nAll ${passed} founder-routing static checks passed.`);
console.log(`Founder storefront (listing only, not the sales funnel): ${FOUNDER_URL} (slug ${FOUNDER_SLUG_URL}).`);
console.log("Service CTAs order in-page (#forms / #pathfinder); cart + storefront checkout go to /app/buy (founder default).");
