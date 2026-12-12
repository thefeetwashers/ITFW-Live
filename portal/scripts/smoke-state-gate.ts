// Smoke test: STATE GEO-GATE (Dec 12, 2026 — Final Sweep B, item 1).
//
// The founder's posture (Dec 10 state research): who may charge
// for immigration form preparation is decided by the CLIENT's
// state. This smoke makes the shipped behaviour permanent:
//
//   1. The tier map matches the research: Tier 3 = OR, IL, CA,
//      NY, WA, AZ · Tier 2 = GA, NV, UT, MD, MN, NJ, CO, MI ·
//      Tier 1 = FL, TX, NC · everything else unresearched.
//   2. Per-tier decisions for a PREPARER service: Tier 1
//      proceeds · Tier 2 proceeds WITH the rider notice (and the
//      verified MD / MN notice texts ride verbatim) · Tier 3
//      blocks with the plain attorney/DOJ explanation · IL
//      blocks with the 815 ILCS 505/2AA reason · no state asks ·
//      a junk state asks with the invalid message.
//   3. THE UNLOCK RULE: an OPEN service (DIY, Guided DIY,
//      membership, rent, translation…) proceeds in EVERY tier —
//      Tier 3 included — with or without a stated state.
//   4. Classification comes from the server's resolved facts:
//      method review/with_you/for_you, the preparer Price keys
//      (incl. every bundle_* key), a bundle selection, and
//      professional custom items are "preparer"; diy /
//      guided_diy methods and the open Price keys are not.
//   5. The wiring is real: checkoutSession enforces
//      geoGateDecision and stamps client_state / geo_tier /
//      state_rider_status into the session metadata; /api/checkout
//      passes clientState through; the wizard routes pass the
//      state their flows already hold; the buy surfaces render
//      the one state question; migration 0064 exists; the Owner
//      state-coverage report reads the log.
//
// Run with: npx -y tsx scripts/smoke-state-gate.ts
import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
  MISSING_STATE_MESSAGE,
  TIER_1_STATES,
  TIER_2_STATES,
  TIER_2_STATE_NOTICES,
  TIER_3_STATES,
  classifyCheckoutService,
  geoGateDecision,
  illinoisBlockMessage,
  isPreparerPriceKey,
  normalizeStateCode,
  stateTier,
  tier2RiderNotice,
  tier3BlockMessage,
} from "../src/lib/stateGate";

let passed = 0;
const failures: string[] = [];
function check(name: string, cond: boolean, detail?: string) {
  if (cond) {
    passed += 1;
  } else {
    failures.push(detail ? `${name} — ${detail}` : name);
  }
}
function src(rel: string): string {
  return readFileSync(join(process.cwd(), rel), "utf8");
}

// --- 1. The tier map is the research map --------------------------------
check(
  "Tier 3 set is OR IL CA NY WA AZ",
  JSON.stringify([...TIER_3_STATES].sort()) ===
    JSON.stringify(["AZ", "CA", "IL", "NY", "OR", "WA"])
);
check(
  "Tier 2 set is GA NV UT MD MN NJ CO MI",
  JSON.stringify([...TIER_2_STATES].sort()) ===
    JSON.stringify(["CO", "GA", "MD", "MI", "MN", "NJ", "NV", "UT"])
);
check(
  "Tier 1 set is FL TX NC",
  JSON.stringify([...TIER_1_STATES].sort()) ===
    JSON.stringify(["FL", "NC", "TX"])
);
check("stateTier: FL=1", stateTier("FL") === 1);
check("stateTier: GA=2", stateTier("GA") === 2);
check("stateTier: CA=3", stateTier("CA") === 3);
check("stateTier: OH unresearched", stateTier("OH") === "unresearched");
check("stateTier: PR unresearched", stateTier("PR") === "unresearched");
check("normalize: lowercase + spaces", normalizeStateCode(" fl ") === "FL");
check("normalize: junk is null", normalizeStateCode("XX") === null);
check("normalize: full name is null", normalizeStateCode("Florida") === null);
check("normalize: non-string is null", normalizeStateCode(42) === null);

// --- 2. Per-tier decisions for a preparer service ------------------------
const prep = { serviceClass: "preparer" as const };
const fl = geoGateDecision({ ...prep, clientState: "FL" });
check("Tier 1 preparer proceeds", fl.action === "proceed" && fl.tier === 1);
check("Tier 1 carries no notice", fl.notice === undefined);

const md = geoGateDecision({ ...prep, clientState: "MD" });
check("Tier 2 (MD) proceeds", md.action === "proceed" && md.tier === 2);
check(
  "Tier 2 notice is pending-signature honesty",
  !!md.notice &&
    md.notice.includes("drafted but not yet adopted") &&
    md.notice.includes("not part of your contract today")
);
check(
  "MD notice quotes §14-3305 verbatim",
  !!md.notice &&
    md.notice.includes(
      "I am not an attorney licensed to practice law in Maryland"
    )
);
const mn = geoGateDecision({ ...prep, clientState: "MN" });
check(
  "MN notice quotes §325E.031 statements",
  !!mn.notice &&
    mn.notice.includes("I AM NOT AN ATTORNEY LICENSED TO PRACTICE LAW") &&
    mn.notice.includes("I AM NOT ACCREDITED TO REPRESENT YOU")
);
const ga = geoGateDecision({ ...prep, clientState: "GA" });
check(
  "Tier 2 without a verified notice shows the generic rider paragraph only",
  ga.action === "proceed" && !!ga.notice && !ga.notice.includes("required notice")
);
check(
  "Verified notices exist ONLY for MD and MN",
  JSON.stringify(Object.keys(TIER_2_STATE_NOTICES).sort()) ===
    JSON.stringify(["MD", "MN"])
);

const ca = geoGateDecision({ ...prep, clientState: "CA" });
check("Tier 3 (CA) blocks", ca.action === "block" && ca.tier === 3);
check(
  "Tier 3 message is the plain attorney/DOJ explanation",
  ca.message === tier3BlockMessage("CA") &&
    ca.message.includes(
      "a non-attorney preparer may not prepare your forms for a fee"
    ) &&
    ca.message.includes("file your own forms free here") &&
    ca.message.includes("nothing was charged")
);
const il = geoGateDecision({ ...prep, clientState: "IL" });
check("IL blocks", il.action === "block");
check(
  "IL message carries the statute reason (815 ILCS 505/2AA, $75 cap)",
  il.message === illinoisBlockMessage() &&
    il.message.includes("815 ILCS 505/2AA") &&
    il.message.includes("$75")
);
for (const st of TIER_3_STATES) {
  const d = geoGateDecision({ ...prep, clientState: st });
  check(`Tier 3 ${st} blocks`, d.action === "block");
}

const none = geoGateDecision({ ...prep, clientState: undefined });
check(
  "Preparer with NO state asks (never silently proceeds)",
  none.action === "ask_state" && none.message === MISSING_STATE_MESSAGE
);
const empty = geoGateDecision({ ...prep, clientState: "  " });
check("Preparer with blank state asks", empty.action === "ask_state");
const junk = geoGateDecision({ ...prep, clientState: "XX" });
check(
  "Preparer with a junk state asks with the invalid message",
  junk.action === "ask_state" && junk.message !== MISSING_STATE_MESSAGE
);
const oh = geoGateDecision({ ...prep, clientState: "OH" });
check(
  "Unresearched state proceeds (logged posture)",
  oh.action === "proceed" && oh.tier === "unresearched"
);

// --- 3. The unlock rule: open services are never gated -------------------
for (const st of ["CA", "IL", "NY", "OR", "WA", "AZ", "GA", "FL"]) {
  const d = geoGateDecision({ serviceClass: "open", clientState: st });
  check(`Open service proceeds in ${st}`, d.action === "proceed");
}
check(
  "Open service proceeds with NO state at all",
  geoGateDecision({ serviceClass: "open" }).action === "proceed"
);
check(
  "Open service proceeds even with a junk state (never accused)",
  geoGateDecision({ serviceClass: "open", clientState: "XX" }).action ===
    "proceed"
);

// --- 4. Classification from resolved facts -------------------------------
check(
  "method with_you is preparer",
  classifyCheckoutService({ method: "with_you", priceKeys: [] }) === "preparer"
);
check(
  "method for_you is preparer",
  classifyCheckoutService({ method: "for_you", priceKeys: [] }) === "preparer"
);
check(
  "method review is preparer",
  classifyCheckoutService({ method: "review", priceKeys: [] }) === "preparer"
);
check(
  "method diy is open",
  classifyCheckoutService({ method: "diy", priceKeys: ["diy_form"] }) === "open"
);
check(
  "method guided_diy is open",
  classifyCheckoutService({ method: "guided_diy", priceKeys: ["guided_diy_form"] }) ===
    "open"
);
check(
  "we_file_it_form key is preparer even with no method",
  classifyCheckoutService({ priceKeys: ["we_file_it_form"] }) === "preparer"
);
check(
  "bundle key is preparer",
  isPreparerPriceKey("bundle_family") &&
    classifyCheckoutService({ priceKeys: ["bundle_family"] }) === "preparer"
);
check(
  "bundle SELECTION is preparer even before keys resolve",
  classifyCheckoutService({ priceKeys: [], bundleSelection: true }) ===
    "preparer"
);
check(
  "professional custom items are preparer",
  classifyCheckoutService({ priceKeys: [], customItemCount: 2 }) === "preparer"
);
check(
  "speed fee alone does not make a checkout preparer (it rides a prep order)",
  classifyCheckoutService({ priceKeys: ["speed_rush"] }) === "open"
);
check(
  "speed fee + prep key is preparer (via the prep key)",
  classifyCheckoutService({ priceKeys: ["speed_rush", "we_file_it_form"] }) ===
    "preparer"
);
for (const key of [
  "diy_form",
  "diy_bundle",
  "guided_diy_form",
  "ar11",
  "member_monthly",
  "subscription_preparer",
  "subscription_employer",
  "addon_translation_page",
  "addon_rfe_decoder",
  "addon_consultation",
]) {
  check(`open key stays open: ${key}`, !isPreparerPriceKey(key));
}
for (const key of [
  "we_file_it_form",
  "prepared_for_you_form",
  "review_form",
  "review_bundle",
  "rfe_simple",
  "rfe_mid",
  "rfe_complex",
  "addon_packet_rescue",
  "addon_letter",
  "addon_i864a",
  "addon_household_member",
  "addon_sponsor_handling",
  "i-140g_flat",
]) {
  check(`preparer key is preparer: ${key}`, isPreparerPriceKey(key));
}
check(
  "Tier 2 notice builder matches the decision's notice",
  tier2RiderNotice("MD") === md.notice
);

// --- 5. Wiring guards ------------------------------------------------------
const checkoutLib = src("src/lib/checkoutSession.ts");
check(
  "checkoutSession enforces geoGateDecision",
  checkoutLib.includes("geoGateDecision({") &&
    checkoutLib.includes("classifyCheckoutService({")
);
check(
  "checkoutSession stamps the state into session metadata",
  checkoutLib.includes("metadata.client_state = gate.state") &&
    checkoutLib.includes("metadata.geo_tier = String(gate.tier)") &&
    checkoutLib.includes('metadata.state_rider_status = "pending_signature"')
);
check(
  "checkoutSession logs best-effort to checkout_state_log",
  checkoutLib.includes('"checkout_state_log"') &&
    checkoutLib.includes('outcome: gate.action === "proceed" ? "proceed" : "blocked_tier3"')
);
check(
  "checkoutSession accepts clientState input",
  checkoutLib.includes("clientState?: string")
);

const checkoutRoute = src("src/app/api/checkout/route.ts");
check(
  "/api/checkout passes clientState + returns geoGate",
  checkoutRoute.includes("clientState: asString(body.clientState)") &&
    checkoutRoute.includes("failure.geoGate = result.geoGate")
);

const popupRoute = src("src/app/api/popup-onboarding/route.ts");
check(
  "popup route passes the form's stated state",
  popupRoute.includes('clientState: asString(form.get("clientState"))')
);
const storefrontRoute = src("src/app/api/storefront-checkout/route.ts");
check(
  "storefront route passes body state / mailing-address state",
  storefrontRoute.includes("asString(body.clientState) || mailingAddress?.state")
);
const feeRoute = src("src/app/api/fee-calculator-purchase/route.ts");
check(
  "fee-calculator route passes body.clientState",
  feeRoute.includes("clientState: asString(body.clientState)")
);

const buyBox = src("src/components/forms/FormBuyBox.tsx");
check(
  "FormBuyBox renders the state field for ladder/flat and sends clientState",
  buyBox.includes("<ClientStateField") && buyBox.includes("body.clientState = clientState")
);
const checkoutButton = src("src/components/CheckoutButton.tsx");
check(
  "CheckoutButton supports needsClientState",
  checkoutButton.includes("needsClientState") &&
    checkoutButton.includes("stateBlocksPreparer(clientState)")
);
const bundleBlock = src("src/components/bundles/BundleSelectorBlock.tsx");
check(
  "BundleSelectorBlock opts into the state question",
  bundleBlock.includes("needsClientState")
);
const buyForm = src("src/app/buy/BuyForm.tsx");
check(
  "BuyForm asks the state once and sends it on both purchase paths",
  buyForm.includes("<ClientStateField") &&
    (buyForm.match(/clientState,/g) ?? []).length >= 2
);

const migration = readFileSync(
  join(process.cwd(), "../supabase/migrations/0064_itfw_checkout_state_log.sql"),
  "utf8"
);
check(
  "migration 0064 creates checkout_state_log with RLS on",
  migration.includes("create table if not exists public.checkout_state_log") &&
    migration.includes("enable row level security")
);

const ownerPanels = src("src/app/api/owner-panels/route.ts");
check(
  "Owner panels report state coverage from the log",
  ownerPanels.includes("stateCoverage") &&
    ownerPanels.includes('"checkout_state_log"') &&
    ownerPanels.includes("loggingActive")
);
const coveragePanel = src("src/components/preparer/StateCoveragePanel.tsx");
check(
  "StateCoveragePanel renders the honest not-started state",
  coveragePanel.includes("loggingActive") &&
    coveragePanel.includes("unresearchedStates")
);

const field = src("src/components/ClientStateField.tsx");
check(
  "ClientStateField uses the lib's own words (one wording everywhere)",
  field.includes("blockMessageForState") && field.includes("tier2RiderNotice")
);

// ---------------------------------------------------------------------------
console.log(`smoke-state-gate: ${passed} passed, ${failures.length} failed`);
for (const f of failures) console.log(`  FAIL: ${f}`);
process.exit(failures.length === 0 ? 0 : 1);
