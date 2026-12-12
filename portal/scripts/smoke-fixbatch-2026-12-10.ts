// Smoke test — FIX BATCH Dec 10, 2026 (built locally, founder go
// still required before any push). Three live-check defects:
//
//   DEFECT 1 — the static Fee Calculator / bundle selection never
//   reached /app/buy ("No service was selected"). Root cause: the
//   forms/cart script dereferenced #cartOpen and #cartCount,
//   elements that did not exist anywhere in the markup.
//   renderCart() threw on every render, and the #cartOpen wiring
//   threw mid-script, killing everything after it in that block:
//   the cart drawer wiring, the burger handler, the bundle-card
//   render (so the bundle's Pay in Full / Pay in 3 radios never
//   existed and addToCart("BUNDLE") always stopped at its
//   payment-choice guard), the forms render and the Fee
//   Calculator init. The fix adds the missing header Cart button
//   (existing unused .cartbtn style) carrying #cartOpen +
//   #cartCount, and guards the three dereferences so a missing
//   element can never kill the block again.
//
//   DEFECT 2 — mobile: (a) the yellow .lt-start utility link was
//   white-space:nowrap inside a nowrap flex bar and clipped at
//   the right edge — it now wraps, and the bar wraps at <=620px
//   with the link taking its own full row; (b) the fixed
//   #mhStickyBar quick-contact bar covered page bottoms —
//   body.mh-bar-on now carries 96px bottom padding and the toast
//   lifts above the bar; the bar (z 60) stays below the cart
//   drawer (z 100) and modals (z 110).
//
//   DEFECT 3 — the <=820px "☰ Menu" button did nothing: its
//   onclick lived after the throwing #cartOpen line. The drawer
//   CSS (nav.main hidden, nav.main.open flex) was already right.
//
// Run with:  npx -y tsx scripts/smoke-fixbatch-2026-12-10.ts
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  parseBuyItem,
  buyItemPrepPriceDollars,
  isBuyableServiceItem,
} from "../src/lib/feeCalculatorPurchase";
import { LOCKED_STRIPE_PRICE_COUNT } from "../src/lib/stripePrices";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const html = readFileSync(join(ROOT, "..", "static-site", "index.html"), "utf8");

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`PASS ${name}`);
}

// ---- Defect 1: the elements the cart script dereferences exist ----
check("header carries #cartOpen button with #cartCount badge", () => {
  assert.match(html, /id="cartOpen"/);
  assert.match(html, /id="cartCount"/);
  assert.match(html, /class="cartbtn" id="cartOpen"/);
});
check("no unguarded cart dereference remains", () => {
  assert.ok(!html.includes('document.getElementById("cartOpen").onclick'));
  assert.ok(!html.includes('document.getElementById("cartClose").onclick'));
  assert.ok(!html.includes('document.getElementById("cartCount").textContent'));
  assert.match(html, /if\(cartOpenBtn\)cartOpenBtn\.onclick/);
  assert.match(html, /if\(cartCountEl\)cartCountEl\.textContent/);
});
check("bundle card render + init calls survive in the block", () => {
  assert.match(html, /getElementById\("bundleCard"\)\.innerHTML=bundleHTML\(\)/);
  assert.match(html, /initBundlePay\(\);/);
});

// ---- Defect 1: the handoff contract, both ends ----
check("static cart checkout builds item=<kind>:<form>:<tier> for /app/buy", () => {
  assert.match(html, /"item="\+encodeURIComponent\(kind\+":"\+\(form\|\|""\)\+":"\+tierName\)/);
  assert.match(html, /\["basic","standard","premium"\]\[tier\]/);
  assert.match(html, /window\.open\("https:\/\/immigration\.niptei\.com\/app\/buy\?"/);
});
check("buy page consumes the bundle handoff at the flat $999 (tiers retired Dec 10, 2026)", () => {
  // Dec 12, 2026 cleanup: the tier model was abolished Dec 10, 2026.
  // parseBuyItem no longer carries a tier — a bundle handoff resolves
  // to the one locked bundle price, $999, whatever legacy tier word
  // the third segment holds.
  const item = parseBuyItem("bundle:BUNDLE:standard");
  assert.ok(item);
  assert.equal(item.kind, "bundle");
  assert.equal(buyItemPrepPriceDollars(item), 999);
  assert.equal(isBuyableServiceItem(item), true);
});
check("legacy Basic / Premium handoff words resolve to the same flat $999 (never $1,799 / $2,799)", () => {
  assert.equal(buyItemPrepPriceDollars(parseBuyItem("bundle:BUNDLE:basic")!), 999);
  assert.equal(buyItemPrepPriceDollars(parseBuyItem("bundle:BUNDLE:premium")!), 999);
});
check("plan mapping: pay3 -> installments_3 on both static ends", () => {
  assert.match(html, /if\(plan==="pay3"\)planParam="installments_3"/);
  assert.match(html, /if\(sfP==="pay3"\)sfPlanParam="installments_3"/);
});

// ---- Defect 3: burger wiring + drawer CSS ----
check("burger toggles #mainNav .open", () => {
  assert.match(html, /getElementById\("burger"\)\.onclick=function\(\)\{document\.getElementById\("mainNav"\)\.classList\.toggle\("open"\)/);
});
check("mobile drawer CSS: nav hidden until .open", () => {
  assert.match(html, /@media\(max-width:820px\)\{nav\.main\{display:none/);
  assert.match(html, /nav\.main\.open\{display:flex\}/);
  assert.match(html, /#burger\{display:inline-block\}/);
});

// ---- Defect 2a: utility bar wraps instead of clipping ----
check(".lt-start wraps its text (no nowrap / ellipsis clip)", () => {
  const rule = html.match(/\.lt-start\{[^}]*\}/);
  assert.ok(rule);
  assert.ok(rule[0].includes("white-space:normal"), rule[0]);
  assert.ok(!rule[0].includes("text-overflow:ellipsis"), rule[0]);
});
check("at <=620px the language bar wraps and .lt-start takes a full row", () => {
  assert.match(html, /@media \(max-width:620px\)\{[\s\S]{0,300}?\.langtopbar\{flex-wrap:wrap\}/);
  assert.match(html, /\.lt-start\{font-size:\.78rem;flex:1 1 100%\}/);
});

// ---- Defect 2b: sticky bar clearance + stacking ----
check("body gets 96px bottom clearance while the sticky bar is on", () => {
  assert.match(html, /body\.mh-bar-on\{padding-bottom:96px\}/);
  assert.match(html, /body\.mh-bar-on #view-home\.active\{padding-bottom:96px\}/);
});
check("toast lifts above the sticky bar", () => {
  assert.match(html, /body\.mh-bar-on \.toast\{bottom:104px\}/);
});
check("stacking: sticky bar (60) below cart drawer (100) below modal (110)", () => {
  const z = (re: RegExp) => Number(html.match(re)![1]);
  const bar = z(/#mhStickyBar\{[^}]*z-index:(\d+)/);
  const drawer = z(/#cartDrawer\{[^}]*z-index:(\d+)/);
  const modal = z(/\.modal\{[^}]*z-index:(\d+)/);
  assert.ok(bar < drawer && drawer < modal, `${bar} < ${drawer} < ${modal}`);
});

// ---- Locked prices untouched ----
check("locked Stripe prices still 59 (flat model + method ladder)", () => {
  assert.equal(LOCKED_STRIPE_PRICE_COUNT, 59);
});

console.log(`\nsmoke-fixbatch-2026-12-10: ${passed}/${passed} passed`);
