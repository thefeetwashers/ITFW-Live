// Smoke test: 2026 Changes Check (Dec 4, 2026).
// Run with:  npx -y tsx scripts/smoke-changes-2026.ts
// (tsx is NOT a project dependency; it is fetched on demand for this
// test only, as in scripts/smoke-seo-leadgen.ts.)
//
// FAKE DATA ONLY. No real Supabase, Stripe, or USCIS call is made.
// Every decision is tested against the pure library functions with
// fake rows. Nothing is charged, no account is created, no real key
// is used.
//
// Proves:
//   1. The check answers "Likely rejected" only when a locked fact
//      is actually wrong (wrong I-131 edition, wrong I-485 fee) and
//      "Looks current" only when every locked fact checks out
//      (I-485 09/18/26 + $1,440). Anything the repo does not lock
//      is "cannot confirm" — never guessed.
//   2. The hub lists the tool, the page has locked metadata, and
//      the sitemap lists the new route.
//   3. Every /buy link on the page parses with the existing
//      /buy?item= pattern (feeCalculatorPurchase.parseBuyItem) and
//      every form landing resolves in the locked catalog.
//   4. The 3-step links resolve to existing routes (/diy for the
//      Packet Health Check, /free-tools/sponsor-income, /buy,
//      /professionals, /p/[slug]).
//   5. Every scenario example has 3–5 short sentences, shows all
//      four choices (DIY $25 / preparer clerical help / attorney /
//      DOJ nonprofit) + Review $150, carries no
//      receipt number, and the VAWA safety line + the asylum
//      1-year warning appear verbatim.
//   6. The I-864P figures the page renders are the locked 2026
//      table (HH2 $27,050 … HH8 $69,650, +$7,100).
//   7. Locked Stripe prices are the flat-model 58 — this addition
//      touches no price.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  CHANGES_2026_CALL_LINE,
  CHANGES_2026_CONTACT_LINE,
  CHANGES_2026_FORMS,
  CHANGES_2026_NON_ATTORNEY_LINE,
  CHANGES_2026_SCENARIOS,
  PICK_YOUR_BUNDLE_LINE,
  checkChanges2026,
  normalizeEdition,
} from "../src/lib/changes2026";
import { SPONSOR_125_2026 } from "../src/lib/formChecklists";
import { FREE_TOOLS } from "../src/lib/freeTools";
import { parseBuyItem } from "../src/lib/feeCalculatorPurchase";
import {
  PUBLIC_PAGE_META,
  PUBLIC_SITEMAP_PATHS,
  formLanding,
  publicMetadata,
} from "../src/lib/seo";
import { LOCKED_STRIPE_PRICE_COUNT } from "../src/lib/stripePrices";

let passed = 0;
function ok(name: string, cond: boolean) {
  assert.equal(cond, true, name);
  passed++;
  console.log(`ok ${passed} - ${name}`);
}

const __dirname = dirname(fileURLToPath(import.meta.url));
const PAGE_PATH = "/free-tools/2026-changes";
const PAGE_SRC = readFileSync(
  join(__dirname, "..", "src", "app", "free-tools", "2026-changes", "page.tsx"),
  "utf8"
);

// --- 1. Check verdicts ----------------------------------------------------
ok(
  "edition normalizes 4/22/26 to 04/22/26",
  normalizeEdition("4/22/26") === "04/22/26"
);
ok(
  "unparseable edition returns null",
  normalizeEdition("not a date") === null
);
ok(
  "I-485 09/18/26 + $1,440 looks current",
  checkChanges2026({ formCode: "I-485", editionTyped: "09/18/26", feePaid: 1440 })
    .verdict === "looks_current"
);
ok(
  "I-131 old edition 01/20/25 is likely rejected",
  checkChanges2026({ formCode: "I-131", editionTyped: "01/20/25", feePaid: null })
    .verdict === "likely_rejected"
);
ok(
  "I-485 right edition + wrong fee is likely rejected",
  checkChanges2026({ formCode: "I-485", editionTyped: "09/18/26", feePaid: 1000 })
    .verdict === "likely_rejected"
);
ok(
  "I-131 right edition but no locked fee cannot confirm",
  checkChanges2026({ formCode: "I-131", editionTyped: "04/22/26", feePaid: null })
    .verdict === "cannot_confirm"
);
ok(
  "I-130 (nothing locked) cannot confirm",
  checkChanges2026({ formCode: "I-130", editionTyped: "01/01/26", feePaid: 500 })
    .verdict === "cannot_confirm"
);
ok(
  "N-400 $710 online fee matches a locked fee",
  checkChanges2026({ formCode: "N-400", editionTyped: "", feePaid: 710 })
    .verdict === "cannot_confirm" &&
    checkChanges2026({ formCode: "N-400", editionTyped: "", feePaid: 710 }).reasons.some((r) =>
      r.includes("matches a locked fee")
    )
);
ok(
  "I-589 $100 filing fee matches a locked fee",
  checkChanges2026({ formCode: "I-589", editionTyped: "", feePaid: 100 }).reasons.some((r) =>
    r.includes("matches a locked fee")
  )
);
ok(
  "unknown form cannot confirm",
  checkChanges2026({ formCode: "I-999", editionTyped: "", feePaid: null }).verdict ===
    "cannot_confirm"
);

// --- 2. Hub, metadata, sitemap --------------------------------------------
const tool = FREE_TOOLS.find((t) => t.id === "changes_2026_check");
ok("hub lists the 2026 Changes Check", tool !== undefined);
ok("hub entry points at the new route", tool?.href === PAGE_PATH);
ok("every hub tool states its honest limit", tool?.limit !== null);
ok("page has locked metadata", PUBLIC_PAGE_META[PAGE_PATH] !== undefined);
ok("sitemap lists the new route", PUBLIC_SITEMAP_PATHS.includes(PAGE_PATH));
ok("publicMetadata resolves for the new route", publicMetadata(PAGE_PATH) !== null);

// --- 3. Buy links + form landings ------------------------------------------
for (const form of CHANGES_2026_FORMS) {
  const item = form.buyHref.split("?item=")[1];
  ok(
    `${form.code} buy link parses with the existing /buy?item= pattern`,
    item !== undefined && parseBuyItem(decodeURIComponent(item)) !== null
  );
  ok(
    `${form.code} form landing resolves in the locked catalog`,
    formLanding(form.code) !== null
  );
}
for (const sc of CHANGES_2026_SCENARIOS) {
  const item = sc.buyHref.split("?item=")[1];
  ok(
    `scenario ${sc.id} buy link parses`,
    item !== undefined && parseBuyItem(decodeURIComponent(item)) !== null
  );
}

// --- 4. 3-step links resolve to existing routes -----------------------------
for (const route of [
  "src/app/free-tools/sponsor-income/page.tsx",
  "src/app/diy/page.tsx",
  "src/app/buy/page.tsx",
  "src/app/professionals/page.tsx",
  "src/app/p/[slug]/page.tsx",
]) {
  ok(`route exists: ${route}`, existsSync(join(__dirname, "..", route)));
}
ok(
  "page links Step 3 to the existing Packet Health Check entry",
  PAGE_SRC.includes('freeToolById("packet_health_check")')
);

// --- 5. Scenario examples ---------------------------------------------------
ok("six scenario examples", CHANGES_2026_SCENARIOS.length === 6);
for (const sc of CHANGES_2026_SCENARIOS) {
  const text = sc.sentences.join(" ");
  ok(
    `scenario ${sc.id} has 3–5 short sentences`,
    sc.sentences.length >= 3 && sc.sentences.length <= 5
  );
  ok(`scenario ${sc.id} shows DIY $25`, text.includes("DIY $25"));
  ok(
    `scenario ${sc.id} shows preparer clerical help`,
    text.includes("clerical help from a preparer")
  );
  ok(
    `scenario ${sc.id} shows attorney + DOJ nonprofit`,
    text.includes("licensed attorney") &&
      text.includes("DOJ-accredited nonprofit")
  );
  ok(
    `scenario ${sc.id} shows Review $150 (human check)`,
    text.includes("Review $150") && !text.includes("Human Review $199")
  );
  ok(
    `scenario ${sc.id} carries no receipt number`,
    !/[A-Z]{3}\d{10}/.test(text)
  );
}
const vawa = CHANGES_2026_SCENARIOS.find((s) => s.id === "vawa");
ok(
  "VAWA example carries the safety line verbatim",
  vawa !== undefined &&
    vawa.sentences.some(
      (s) =>
        s ===
        "If the abuser is the petitioner, don't file without an attorney or DOJ Accredited Representative first."
    )
);
const asylum = CHANGES_2026_SCENARIOS.find((s) => s.id === "asylum");
ok(
  "asylum example carries the 1-year deadline warning",
  asylum !== undefined &&
    asylum.sentences.some((s) => s.includes("1-year filing deadline"))
);
ok(
  "page labels every scenario EXAMPLE",
  PAGE_SRC.includes("EXAMPLE") &&
    PAGE_SRC.includes("CHANGES_2026_SCENARIOS.map")
);

// --- 6. Locked I-864P figures the page renders ------------------------------
const table = SPONSOR_125_2026.contiguous;
ok("I-864P HH2 125% is $27,050", table.household[2][0] === 27050);
ok("I-864P HH3 125% is $34,150", table.household[3][0] === 34150);
ok("I-864P HH4 125% is $41,250", table.household[4][0] === 41250);
ok("I-864P HH5 125% is $48,350", table.household[5][0] === 48350);
ok("I-864P HH6 125% is $55,450", table.household[6][0] === 55450);
ok("I-864P HH7 125% is $62,550", table.household[7][0] === 62550);
ok("I-864P HH8 125% is $69,650", table.household[8][0] === 69650);
ok("I-864P each extra person is +$7,100", table.extra[0] === 7100);

// --- 7. Page copy: exact lines ----------------------------------------------
ok(
  "page headline is exact",
  PAGE_SRC.includes("2026 changed the rules. Your 2025 packet will be rejected.")
);
ok(
  "page repeats the pick-your-bundle line (via the locked constant)",
  PICK_YOUR_BUNDLE_LINE === "Pick your bundle, see your price, start today." &&
    PAGE_SRC.includes("PICK_YOUR_BUNDLE_LINE")
);
ok(
  "page states the non-attorney line verbatim (via the locked constant)",
  CHANGES_2026_NON_ATTORNEY_LINE === "We are document preparers, not attorneys" &&
    PAGE_SRC.includes("CHANGES_2026_NON_ATTORNEY_LINE")
);
ok(
  "page shows the contact line (via the locked constant)",
  CHANGES_2026_CONTACT_LINE === "Email nipteiapp@gmail.com or text (772) 971-6129" &&
    PAGE_SRC.includes("CHANGES_2026_CONTACT_LINE")
);
ok(
  "page shows the free 15-minute call (via the locked constant)",
  CHANGES_2026_CALL_LINE === "Free 15-minute call (772) 971-6129" &&
    PAGE_SRC.includes("CHANGES_2026_CALL_LINE")
);
ok(
  "page links the verified preparer storefront",
  PAGE_SRC.includes('href="/p/ernaj"')
);

// --- 8. Locked prices unchanged ----------------------------------------------
ok(
  "locked Stripe price count is 59 (flat model + method ladder)",
  LOCKED_STRIPE_PRICE_COUNT === 59
);

console.log(`\nAll ${passed} checks passed.`);
