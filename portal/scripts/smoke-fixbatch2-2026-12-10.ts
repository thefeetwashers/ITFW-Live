// Smoke test — FIX BATCH 2, Dec 10, 2026 (built locally, NOT pushed;
// founder go + approval tap still required). A live re-check on the
// batch-1 build (9895b0b8) proved the bundle handoff STILL failed on
// the Fee Calculator / homepage bundle-row path, and pinpointed why:
//
//   FIX 1 — ONE payment choice, where the visitor is. The bundle row
//   in the homepage table offered a tier combobox + "Add bundle" but
//   NO Pay in Full / Pay in 3 choice anywhere near it. The only
//   payment radios lived on the bundle card (bdPayChoice, in the
//   forms view) and inside the cart drawer (ctPayChoice), while
//   addToCart("BUNDLE")'s guard reads ONLY bdPayChoice — so even
//   with the drawer's "Pay in Full" checked, "Add bundle" answered
//   "Please choose how you want to pay" and the cart stayed 0.
//   (Batch 1's jsdom pass tested the cheatsheet bundle-card path,
//   which worked; it never walked the row path.) Fix: the bundle-1
//   row now carries its own mhPayChoice radios, shown when a tier is
//   picked with that tier's amounts, and mh / bd / ct are synced as
//   ONE selection state — checking a plan anywhere checks it
//   everywhere, so pcPlan() reads the same answer in every place.
//   Nothing is pre-selected. Reproduced in jsdom BEFORE the fix
//   (toast + cart 0) and passing AFTER, on both the drawer-choice
//   path and the row-native Pay in 3 path.
//
//   FIX 2 — the cart drawer's "Buy now — secure checkout →" button
//   is now visibly disabled (with an explanatory hint line) while
//   the cart is empty, instead of a tap that only wrote a message
//   inside the drawer. With a filled cart it navigates to /app/buy
//   with the item + plan (jsdom-verified both ways).
//
//   FIX 3 — /app/bundles returned 404 while links pointed at it
//   (/app/bundles#bundle-1). No source file at HEAD links there, but
//   the route now exists: src/app/bundles/page.tsx redirects to
//   /buy, the real bundles location (the target of the portal nav's
//   "Bundles & Prices" door), so no such link can land on a 404.
//
// Run with:  npx -y tsx scripts/smoke-fixbatch2-2026-12-10.ts
import { strict as assert } from "node:assert";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseBuyItem } from "../src/lib/feeCalculatorPurchase";
import { LOCKED_STRIPE_PRICE_COUNT } from "../src/lib/stripePrices";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const html = readFileSync(join(ROOT, "..", "static-site", "index.html"), "utf8");

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`PASS ${name}`);
}

// ---- Fix 1: the choice lives on the bundle row ----
check("bundle row 1 carries its own mhPayChoice radios (full + pay3)", () => {
  assert.match(html, /id="mhPayChoice"/);
  assert.match(html, /name="mhPayChoice" value="full"/);
  assert.match(html, /name="mhPayChoice" value="pay3"/);
  const row = html.indexOf('data-bundle="1"');
  const block = html.indexOf('id="mhPayChoice"');
  assert.ok(block > row, "payment block must sit in the bundle row, after the tier select");
});
check("no mhPayChoice radio is pre-checked in the markup", () => {
  assert.ok(!/name="mhPayChoice"[^>]*checked/.test(html));
});
check("mh / bd / ct are synced as one selection state", () => {
  assert.match(html, /PAY_GROUPS=\["mhPayChoice","bdPayChoice","ctPayChoice"\]/);
  assert.match(html, /function paySync\(fromName,value\)/);
  assert.match(html, /PAY_CHOICE=value\|\|\"\"/);
});
check("bundle card re-render re-applies the shared choice (MutationObserver)", () => {
  assert.match(html, /new MutationObserver\(function\(\)\{if\(PAY_CHOICE\)payApply\("bdPayChoice",PAY_CHOICE\)/);
});
check("row payment block shows the picked tier's amounts", () => {
  assert.match(html, /id="mhFullAmt"/);
  assert.match(html, /id="mhP3Amt"/);
  assert.match(html, /function mhPayRefresh\(\)/);
});
check("add guard also scrolls the on-row choice into view", () => {
  assert.match(html, /var mp=document\.getElementById\("mhPayChoice"\)/);
});

// ---- Fix 2: Buy now state follows the cart ----
check("Buy now button state is driven by the cart (disabled + hint when empty)", () => {
  assert.match(html, /function buyBtnState\(\)/);
  assert.match(html, /btn\.disabled=empty/);
  assert.match(html, /id="ctCheckoutHint"/);
});
check("checkout still builds the /app/buy URL with item + plan", () => {
  assert.match(html, /window\.open\("https:\/\/immigration\.niptei\.com\/app\/buy\?"/);
  const item = parseBuyItem("bundle:BUNDLE:standard");
  assert.ok(item, "the produced bundle item must parse on the buy page");
});

// ---- Fix 3: /app/bundles can no longer 404 ----
check("/app/bundles route exists and redirects to the real bundles location /buy", () => {
  const p = join(ROOT, "src", "app", "bundles", "page.tsx");
  assert.ok(existsSync(p), "src/app/bundles/page.tsx must exist");
  const src = readFileSync(p, "utf8");
  assert.match(src, /redirect\("\/buy"\)/);
});
check("portal nav 'Bundles & Prices' door target is /buy (same destination)", () => {
  const layout = readFileSync(join(ROOT, "src", "app", "layout.tsx"), "utf8");
  assert.match(layout, /\{ href: "\/buy", label: "Bundles & Prices" \}/);
});

// ---- Locked prices untouched ----
check("locked Stripe price count still 132", () => {
  assert.equal(LOCKED_STRIPE_PRICE_COUNT, 132);
});

console.log(`\n${passed} checks passed — smoke-fixbatch2-2026-12-10`);
