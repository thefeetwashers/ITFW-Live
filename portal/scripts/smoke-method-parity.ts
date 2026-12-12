// Smoke test: METHOD PARITY (Dec 12, 2026 — founder directive).
//
// The founder's rule: every form that offers Prepared With You
// $250 must also offer Prepared For You $450, side by side, on the
// same screen — the client chooses, nothing pre-selected. This
// smoke makes the rule permanent: it iterates EVERY form page code
// and every static-directory form card, and fails the day one side
// of the pair appears without the other — or the day an exception
// is added silently (the exception lists below are named, one by
// one; a form that falls out of the ladder without being named
// here fails, and a named exception whose state changes fails).
//
// Proves:
//   1. Portal: every non-exception form page resolves buyKind
//      "ladder" with with_you offered at 25000 (we_file_it_form)
//      AND for_you offered at 45000 (prepared_for_you_form, the
//      locked Price price_1UlYQgPfd9SRUcvh458C6RyH), and the For
//      You note carries the course-entitlement line.
//   2. Portal exceptions keep their exact locked states: AR-11
//      (ar11, single $19.70), I-140G (flat $1,499), G-28 / G-28I
//      (attorney_only), I-526 / I-526E / I-829 / I-907 (quoted),
//      I-693 (medical), G-1450 (included), the 7 combo codes
//      (bundle_template — no per-form buy box; the ladder lives on
//      each member form's own page) — plus the Dec 12, 2026
//      founder-approved parity fixes: G-1055 / I-864P / I-912P
//      (reference — free USCIS references, never sold), I-130A /
//      G-1650 / G-1651 / G-1145 / G-325A / G-1256 (included — $0
//      riders), G-845 / G-884 / G-1566 / G-1041 / G-1041A and the
//      I-956 series (quoted — no locked price).
//   3. The For You locked lines: a regular form's note carries the
//      +$75 / 45-minute overage lines; Form I-589's note carries
//      the asylum EXEMPTION instead and never the +$75 meter.
//   4. Static homepage directory: the per-form data (PRICED /
//      QUOTED, evaluated from the page source) plus the page's own
//      forYouOffered gate give the $450 option to exactly the
//      cards that sell Prepared With You $250 — minus the two
//      named static exceptions (AR-11, I-360 protected lane) —
//      and the wiring (data-foryou button, addForYou at price 450,
//      the For You tier box with its locked lines, the compare
//      modal) is present in the source. Bundles are untouched:
//      no data-foryou="BUNDLE" exists.
//
// Run with: npx -y tsx scripts/smoke-method-parity.ts
import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
  allFormPageCodes,
  resolveFormPage,
  type FormBuyKind,
} from "../src/lib/formPages";
import { LOCKED_PRICE_BY_KEY } from "../src/lib/stripePrices";
import { PREPARED_FOR_YOU_COURSE_LINE } from "../src/lib/tierDescriptions";

let passed = 0;
const failures: string[] = [];
function ok(name: string, cond: boolean, detail?: string) {
  if (cond) {
    passed++;
    console.log(`  ok ${passed}. ${name}`);
  } else {
    failures.push(detail ? `${name} — ${detail}` : name);
    console.log(`  FAIL. ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

// ---------------------------------------------------------------------------
// Portal — the named exceptions, one by one. Any form NOT named
// here must resolve the full ladder with parity. Any form named
// here must keep exactly this buyKind.
// ---------------------------------------------------------------------------
const PORTAL_EXCEPTIONS: Record<string, { buyKind: FormBuyKind; why: string }> = {
  "AR-11": { buyKind: "ar11", why: "single locked $19.70 price — no method ladder" },
  "I-140G": { buyKind: "flat", why: "its own locked flat $1,499 price" },
  "G-28": { buyKind: "attorney_only", why: "attorney / DOJ only — never sold by a preparer" },
  "G-28I": { buyKind: "attorney_only", why: "attorney / DOJ only — never sold by a preparer" },
  "I-526": { buyKind: "quoted", why: "EB-5 — quoted individually, attorney case" },
  "I-526E": { buyKind: "quoted", why: "EB-5 — quoted individually, attorney case" },
  "I-829": { buyKind: "quoted", why: "EB-5 — quoted individually, attorney case" },
  "I-907": { buyKind: "quoted", why: "premium processing — quoted/add-on treatment; counts $0 in bundles" },
  "I-693": { buyKind: "medical", why: "the civil surgeon completes it — Part 1 help only, no buy box" },
  "G-1450": { buyKind: "included", why: "$0 supporting form — included with any case" },
  // Dec 12, 2026 parity fixes (founder-approved): the portal may
  // not sell what the directory gives free or never sold online.
  "G-1055": { buyKind: "reference", why: "free USCIS reference — the fee schedule itself; never sold" },
  "I-864P": { buyKind: "reference", why: "free USCIS reference — the poverty-guidelines table; never sold" },
  "I-912P": { buyKind: "reference", why: "free USCIS reference — the fee-waiver poverty-guidelines table; never sold" },
  "I-130A": { buyKind: "included", why: "free with Form I-130 — never sold alone" },
  "G-1650": { buyKind: "included", why: "$0 payment-authorization rider — included with any case (the G-1450 class)" },
  "G-1651": { buyKind: "included", why: "$0 payment rider — included with any case (the G-1450 class)" },
  "G-1145": { buyKind: "included", why: "$0 e-notification rider — included with any case (the G-1450 class)" },
  "G-325A": { buyKind: "included", why: "$0 biographic sheet that rides with an I-765 filing — included" },
  "G-1256": { buyKind: "included", why: "$0 interpreter declaration signed at the interview — included" },
  "G-845": { buyKind: "quoted", why: "standalone USCIS request, no locked price — quoted individually" },
  "G-884": { buyKind: "quoted", why: "standalone USCIS request, no locked price — quoted individually" },
  "G-1566": { buyKind: "quoted", why: "standalone USCIS request, no locked price — quoted individually" },
  "G-1041": { buyKind: "quoted", why: "genealogy index search, no locked price — quoted individually" },
  "G-1041A": { buyKind: "quoted", why: "genealogy records request, no locked price — quoted individually" },
  "I-956": { buyKind: "quoted", why: "EB-5 regional center — quoted individually, attorney case" },
  "I-956F": { buyKind: "quoted", why: "EB-5 regional center — quoted individually, attorney case" },
  "I-956G": { buyKind: "quoted", why: "EB-5 regional center — quoted individually, attorney case" },
  "I-956H": { buyKind: "quoted", why: "EB-5 regional center — quoted individually, attorney case" },
  "I-956K": { buyKind: "quoted", why: "EB-5 regional center — quoted individually, attorney case" },
  "I-130+NVC": { buyKind: "bundle_template", why: "combo page — the ladder lives on each member form's page" },
  "I-821+I-765": { buyKind: "bundle_template", why: "combo page — the ladder lives on each member form's page" },
  "I-821D+I-765": { buyKind: "bundle_template", why: "combo page — the ladder lives on each member form's page" },
  "I-129F+K1": { buyKind: "bundle_template", why: "combo page — the ladder lives on each member form's page" },
  "I-485+CAA": { buyKind: "bundle_template", why: "combo page — the ladder lives on each member form's page" },
  "I-131+PAROLE": { buyKind: "bundle_template", why: "combo page — the ladder lives on each member form's page" },
  "I-140+I-485": { buyKind: "bundle_template", why: "combo page — the ladder lives on each member form's page" },
};

console.log("== Portal form pages ==");
const codes = allFormPageCodes();
ok(`catalog resolves ${codes.length} page codes`, codes.length === 112, `got ${codes.length}`);

const fyPrice = LOCKED_PRICE_BY_KEY.prepared_for_you_form;
ok(
  "locked For You Price is price_1UlYQgPfd9SRUcvh458C6RyH at 45000 and offered",
  fyPrice.priceId === "price_1UlYQgPfd9SRUcvh458C6RyH" &&
    fyPrice.amountCents === 45000 &&
    fyPrice.offered !== false,
  `${fyPrice.priceId} / ${fyPrice.amountCents} / offered=${fyPrice.offered}`
);
const wyPrice = LOCKED_PRICE_BY_KEY.we_file_it_form;
ok(
  "locked With You Price is 25000 and offered",
  wyPrice.amountCents === 25000 && wyPrice.offered !== false,
  `${wyPrice.amountCents} / offered=${wyPrice.offered}`
);

let ladderCount = 0;
const parityBreaks: string[] = [];
const exceptionBreaks: string[] = [];
for (const code of codes) {
  const page = resolveFormPage(code);
  if (!page) {
    parityBreaks.push(`${code}: no page model`);
    continue;
  }
  const named = PORTAL_EXCEPTIONS[code];
  if (named) {
    if (page.buyKind !== named.buyKind)
      exceptionBreaks.push(`${code}: buyKind ${page.buyKind}, expected ${named.buyKind} (${named.why})`);
    continue;
  }
  if (page.buyKind !== "ladder") {
    parityBreaks.push(
      `${code}: buyKind ${page.buyKind} but the form is NOT in the named exception list — name it there with its reason, or restore the ladder`
    );
    continue;
  }
  ladderCount++;
  const wy = page.methods.find((m) => m.key === "with_you");
  const fy = page.methods.find((m) => m.key === "for_you");
  if (!wy?.offered || wy.cents !== 25000 || wy.priceKey !== "we_file_it_form")
    parityBreaks.push(`${code}: with_you offered=${wy?.offered} cents=${wy?.cents} key=${wy?.priceKey}`);
  if (!fy?.offered || fy.cents !== 45000 || fy.priceKey !== "prepared_for_you_form")
    parityBreaks.push(`${code}: for_you offered=${fy?.offered} cents=${fy?.cents} key=${fy?.priceKey}`);
  if (!fy?.note?.includes(PREPARED_FOR_YOU_COURSE_LINE))
    parityBreaks.push(`${code}: For You note lost the course-entitlement line`);
}
ok(
  `parity holds on every ladder form (${ladderCount} forms)`,
  parityBreaks.length === 0,
  parityBreaks.slice(0, 6).join(" · ")
);
ok(
  "every named portal exception keeps its exact buyKind",
  exceptionBreaks.length === 0,
  exceptionBreaks.join(" · ")
);
const staleExceptions = Object.keys(PORTAL_EXCEPTIONS).filter((c) => !codes.includes(c));
ok(
  "no stale entries in the exception list (every named code exists)",
  staleExceptions.length === 0,
  staleExceptions.join(", ")
);

// The For You locked lines — overage wording vs the asylum exemption.
const fyNote = (code: string) =>
  resolveFormPage(code)?.methods.find((m) => m.key === "for_you")?.note ?? "";
ok(
  "I-765 For You note: +$75 per extra half hour, 45-minute warning, course line",
  fyNote("I-765").includes("+$75 per extra half hour") &&
    fyNote("I-765").includes("45 minutes") &&
    fyNote("I-765").includes(PREPARED_FOR_YOU_COURSE_LINE)
);
ok(
  "I-589 For You note: asylum exemption stated, the +$75 meter never claimed",
  fyNote("I-589").includes("asylum is exempt from the extra half-hour charge") &&
    !fyNote("I-589").includes("+$75 per extra half hour") &&
    fyNote("I-589").includes(PREPARED_FOR_YOU_COURSE_LINE),
  fyNote("I-589")
);

// ---------------------------------------------------------------------------
// Static homepage directory — per-form data evaluated from source.
// ---------------------------------------------------------------------------
console.log("== Static homepage form directory ==");
const html = readFileSync(join(__dirname, "..", "..", "static-site", "index.html"), "utf8");

function extractArrayLiteral(source: string, marker: string): unknown[] {
  const start = source.indexOf(marker);
  if (start < 0) throw new Error(`marker not found: ${marker}`);
  const open = source.indexOf("[", start);
  let depth = 0;
  let inStr: string | null = null;
  for (let i = open; i < source.length; i++) {
    const ch = source[i];
    if (inStr) {
      if (ch === "\\") i++;
      else if (ch === inStr) inStr = null;
      continue;
    }
    if (ch === '"' || ch === "'") inStr = ch;
    else if (ch === "[") depth++;
    else if (ch === "]") {
      depth--;
      if (depth === 0) {
        // eslint-disable-next-line no-new-func
        return new Function(`return ${source.slice(open, i + 1)}`)() as unknown[];
      }
    }
  }
  throw new Error(`unterminated array: ${marker}`);
}

type StaticForm = { code: string; priced: boolean; tiers: unknown };
const pricedRaw = extractArrayLiteral(html, "var PRICED=[") as unknown[][];
const quotedRaw = extractArrayLiteral(html, "var QUOTED=[") as unknown[][];
const staticForms: StaticForm[] = [
  ...pricedRaw.map((p) => ({ code: String(p[0]), priced: true, tiers: p[5] })),
  ...quotedRaw.map((q) => ({ code: String(q[0]), priced: false, tiers: null })),
];
ok(
  `static directory data parses (${staticForms.length} cards)`,
  staticForms.length === 107,
  `got ${staticForms.length}`
);

// The page's own gate, pinned verbatim: the exception list inside
// it (AR-11, I-360) cannot change silently.
ok(
  "static forYouOffered gate present with exactly its named exceptions (AR-11, I-360)",
  html.includes(
    'function forYouOffered(f){return !!(f.priced&&f.tiers&&f.code!=="AR-11"&&f.code!=="I-360");}'
  )
);
const forYouOffered = (f: StaticForm) =>
  !!(f.priced && f.tiers && f.code !== "AR-11" && f.code !== "I-360");
const withYouSellers = staticForms.filter((f) => f.priced && f.tiers);
const staticForYou = staticForms.filter(forYouOffered);
const STATIC_NAMED_EXCLUSIONS = ["AR-11", "I-360"];
const unexpectedExcluded = withYouSellers
  .filter((f) => !forYouOffered(f) && !STATIC_NAMED_EXCLUSIONS.includes(f.code))
  .map((f) => f.code);
ok(
  `every static With You card gains For You except the named exclusions (${staticForYou.length} gain it)`,
  unexpectedExcluded.length === 0 &&
    STATIC_NAMED_EXCLUSIONS.every((c) =>
      withYouSellers.some((f) => f.code === c)
    ),
  unexpectedExcluded.join(", ")
);
ok(
  "static For You set is exactly the 30 expected cards",
  staticForYou.length === 30 &&
    ["I-765", "I-485", "I-589", "I-912", "G-325R", "N-600"].every((c) =>
      staticForYou.some((f) => f.code === c)
    ) &&
    ["AR-11", "I-360", "I-693", "I-130A", "I-526E", "G-28", "I-907", "I-956"].every(
      (c) => !staticForYou.some((f) => f.code === c)
    ),
  `count=${staticForYou.length}`
);
// Cross-check: every static For You code is a portal ladder form.
const portalLadder = new Set(
  codes.filter((c) => !PORTAL_EXCEPTIONS[c])
);
const crossBreaks = staticForYou.filter((f) => !portalLadder.has(f.code)).map((f) => f.code);
ok(
  "every static For You code is a ladder form on the portal too",
  crossBreaks.length === 0,
  crossBreaks.join(", ")
);
// Wiring in source.
ok(
  "static wiring: data-foryou button, addForYou at $450, labelled With You button",
  html.includes('data-foryou="') &&
    html.includes("function addForYou(code)") &&
    html.includes('name:code+" — Prepared For You",price:450') &&
    html.includes("Add to cart — Prepared With You · $250") &&
    html.includes("Add to cart — Prepared For You · $450") &&
    html.includes('querySelectorAll("[data-foryou]")')
);
ok(
  "static For You tier box carries the locked lines (overage, 45-minute warning, course line, asylum exemption)",
  html.includes("<b>Prepared For You</b>") &&
    html.includes("each extra half hour is $75, the same for every form, and we tell you at 45 minutes where we stand") &&
    html.includes("Includes the Guided DIY video course for this form — yours the day it opens, at no extra charge.") &&
    html.includes("asylum is exempt from the extra half-hour charge")
);
ok(
  "bundles untouched by parity: no data-foryou on the bundle, bundle stays With You only",
  !html.includes('data-foryou="BUNDLE"') &&
    html.includes("Prepared With You — the whole bundle")
);

console.log(
  failures.length === 0
    ? `\nsmoke-method-parity: ${passed}/${passed} checks passed`
    : `\nsmoke-method-parity: ${failures.length} FAILURE(S)`
);
process.exit(failures.length === 0 ? 0 : 1);
