// Smoke test: Owner Cheatsheet (Dec 10, 2026) — the founder's
// USCIS Filing Bundles desk reference as an owner/admin-only tool
// at /admin/cheatsheet, served by GET /api/admin/cheatsheet.
// Run with:
//   npx -y tsx scripts/smoke-owner-cheatsheet.ts
// (tsx is NOT a project dependency; it is fetched on demand for
// this test only, as in scripts/smoke-founder-routing-admin.ts.)
//
// FAKE DATA ONLY. No real Supabase call is made: the gate is
// driven through getOwnerCheatsheet() with fake callers (the same
// AdminCaller shape the admin routes build after
// resolveAdminCaller), and the route itself is called with the
// Supabase env vars cleared, which resolveAdminCaller answers
// 501 (fail closed) before any network call.
//
// Proves:
//   1. The gate: no caller -> 401; another preparer / client /
//      attorney / stored-'founder' role -> 403 with an error body
//      carrying NO cheatsheet content; role 'admin' -> 200 with
//      content; AND the founder's OWN preparer account -> 200
//      (cheatsheet-only widening, founder decision Dec 10, 2026:
//      matched by her exact account id via FOUNDER_ACCOUNT_ID,
//      never by role 'preparer' — the other-preparer case above
//      is what proves the match is to her account specifically).
//      (requireAdmin itself is unchanged: every other admin tool
//      still takes the admin login only.)
//   2. Content integrity: 16 bundles in order; service fees equal
//      the locked Dec 10, 2026 bundle prices (Family $999 with
//      the $251 saving shown, K-1 $1,500, TPS $750, Consular $500,
//      Employment $1,000, Humanitarian per-path $250/$250/$750,
//      Universal $0 included); government fees are the sheet's
//      figures on their own lines (I-485 $1,440 etc.).
//   3. The Dec 10 corrections: the retired tier prices from the
//      uploaded sheet (Basic/Standard/Premium $425/$475/$599…)
//      survive ONLY inside correction notes that say "retired";
//      I-907 carries the $0 not-a-billable-form note; AR-11
//      carries the locked $19.70 service fee.
//   4. The route fails closed (501) with Supabase unconfigured.
//   5. Privacy shape: /admin/cheatsheet is not a public sitemap
//      URL, and the page source holds no cheatsheet content (it
//      imports types only — content is served by the API).

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  getOwnerCheatsheet,
  type OwnerCheatsheet,
} from "../src/lib/ownerCheatsheet";
import type { AdminCaller } from "../src/lib/adminVerifications";
import { FOUNDER_ACCOUNT_ID } from "../src/lib/founder";
import { isPublicSitemapUrl } from "../src/lib/seo";
import { GET as cheatsheetGet } from "../src/app/api/admin/cheatsheet/route";

let passed = 0;
let failed = 0;
function check(name: string, cond: boolean) {
  if (cond) {
    passed++;
    console.log(`  ok - ${name}`);
  } else {
    failed++;
    console.log(`  FAIL - ${name}`);
  }
}

const adminCaller: AdminCaller = { accountId: "acct-admin", role: "admin" };
const founderCaller: AdminCaller = {
  accountId: FOUNDER_ACCOUNT_ID,
  role: "preparer",
};
const preparerCaller: AdminCaller = { accountId: "acct-prep", role: "preparer" };
const clientCaller: AdminCaller = { accountId: "acct-client", role: "client" };
const attorneyCaller: AdminCaller = { accountId: "acct-atty", role: "attorney" };
const founderRoleCaller: AdminCaller = { accountId: "acct-f", role: "founder" };

async function main() {
  console.log("== gate ==");
  const anon = getOwnerCheatsheet(null);
  check("no caller -> 401", anon.status === 401);
  check(
    "no caller body carries no cheatsheet",
    !("cheatsheet" in anon.body) &&
      !JSON.stringify(anon.body).includes("$999")
  );
  for (const [label, caller] of [
    ["another preparer (not the founder)", preparerCaller],
    ["client", clientCaller],
    ["attorney", attorneyCaller],
    ["stored founder role", founderRoleCaller],
  ] as const) {
    const blocked = getOwnerCheatsheet(caller);
    check(`${label} -> 403`, blocked.status === 403);
    check(
      `${label} body carries no cheatsheet content`,
      !("cheatsheet" in blocked.body) &&
        !JSON.stringify(blocked.body).includes("I-485") &&
        !JSON.stringify(blocked.body).includes("$1,440")
    );
  }
  const founder = getOwnerCheatsheet(founderCaller);
  check(
    "founder's own preparer account -> 200 (Dec 10 widening)",
    founder.status === 200
  );
  check(
    "founder body has the cheatsheet",
    "cheatsheet" in founder.body &&
      JSON.stringify(founder.body).includes("$999")
  );
  check(
    "founder and admin are served the same content",
    JSON.stringify(founder.body) ===
      JSON.stringify(getOwnerCheatsheet(adminCaller).body)
  );
  const admin = getOwnerCheatsheet(adminCaller);
  check("admin -> 200", admin.status === 200);
  if (!("cheatsheet" in admin.body)) {
    check("admin body has a cheatsheet", false);
    return finish();
  }
  const sheet: OwnerCheatsheet = admin.body.cheatsheet;

  console.log("== content integrity ==");
  check("16 bundles", sheet.bundles.length === 16);
  check(
    "bundles numbered 1..16 in order",
    sheet.bundles.every((b, i) => b.number === i + 1)
  );
  const byNumber = new Map(sheet.bundles.map((b) => [b.number, b]));
  check(
    "Family service fee is the locked $999",
    byNumber.get(1)?.serviceFee.headline === "$999"
  );
  check(
    "Family detail shows $1,250 forms total and $251 saving",
    (byNumber.get(1)?.serviceFee.detail ?? "").includes("$1,250") &&
      (byNumber.get(1)?.serviceFee.detail ?? "").includes("$251")
  );
  check("Consular $500", byNumber.get(2)?.serviceFee.headline === "$500");
  check("K-1 $1,500", byNumber.get(3)?.serviceFee.headline === "$1,500");
  check("I-751 bundle $250", byNumber.get(4)?.serviceFee.headline === "$250");
  check("Citizenship $250", byNumber.get(5)?.serviceFee.headline === "$250");
  check("TPS $750", byNumber.get(7)?.serviceFee.headline === "$750");
  check(
    "Humanitarian is priced per path $250 / $250 / $750",
    byNumber.get(8)?.serviceFee.headline === "$250 · $250 · $750"
  );
  check(
    "Universal Supporting is $0 included",
    (byNumber.get(10)?.serviceFee.headline ?? "").startsWith("$0")
  );
  check("Parole $500", byNumber.get(13)?.serviceFee.headline === "$500");
  check(
    "Employment $1,000 (I-907 not counted)",
    byNumber.get(16)?.serviceFee.headline === "$1,000"
  );
  const totalForms = sheet.bundles.reduce((n, b) => n + b.forms.length, 0);
  check(`every bundle lists its forms (74 total, saw ${totalForms})`, totalForms === 74);
  const b1i485 = byNumber
    .get(1)
    ?.forms.find((f) => f.code === "I-485");
  check(
    "Bundle 1 I-485 government fee is the sheet's $1,440, on its own line",
    b1i485?.govFee === "$1,440" && b1i485?.govFeeKind === "uscis"
  );
  const ds260 = byNumber.get(2)?.forms.find((f) => f.code === "DS-260");
  check(
    "DS-260 is labelled a Dept. of State fee, not USCIS",
    ds260?.govFeeKind === "state"
  );
  check(
    "fee spot-checks carry the sheet's I-485 $1,440",
    sheet.feeSpotChecks.some(
      (r) => r.label === "I-485" && r.value.includes("$1,440")
    )
  );
  check(
    "owner note carries the verify-before-quoting warning",
    sheet.ownerNote.includes("verify the current amount")
  );

  console.log("== Dec 10 corrections ==");
  const allForms = [
    ...sheet.bundles.flatMap((b) => b.forms),
    ...sheet.n565.forms,
  ];
  const notes = allForms
    .map((f) => f.serviceNote ?? "")
    .filter((n) => n.length > 0);
  check(
    "every mention of the retired tier prices sits in a correction note saying so",
    notes
      .filter((n) => n.includes("Basic $"))
      .every((n) => n.includes("retired") || n.includes("Corrected"))
  );
  check(
    "no form presents a tier price as its service fee",
    allForms.every(
      (f) =>
        !(f.serviceNote ?? "").includes("Standard $425") ||
        (f.serviceNote ?? "").includes("retired")
    )
  );
  const i907 = byNumber.get(16)?.forms.find((f) => f.code === "I-907");
  check(
    "I-907 carries the corrected $0 not-a-billable-form note",
    (i907?.serviceNote ?? "").includes("$0") &&
      (i907?.serviceNote ?? "").includes("not a billable form")
  );
  const ar11 = byNumber.get(10)?.forms.find((f) => f.code === "AR-11");
  check(
    "AR-11 carries the locked $19.70 service fee",
    (ar11?.serviceNote ?? "").includes("$19.70")
  );
  const n565 = sheet.n565.forms.find((f) => f.code === "N-565");
  check(
    "N-565 service fee corrected to Prepared With You $250 flat",
    (n565?.serviceNote ?? "").includes("Prepared With You $250 flat")
  );
  check(
    "N-565 government fee kept as the sheet states ($505 / $555)",
    n565?.govFee === "$505 online / $555 paper"
  );

  console.log("== route fails closed ==");
  const savedEnv = {
    url: process.env.NEXT_PUBLIC_SUPABASE_URL,
    anon: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    svc: process.env.SUPABASE_SERVICE_ROLE_KEY,
  };
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  try {
    const res = await cheatsheetGet(
      new Request("http://localhost/api/admin/cheatsheet")
    );
    check("GET with Supabase unconfigured -> 501", res.status === 501);
    const body = (await res.json()) as { ok?: boolean };
    check("501 body is ok:false with no content", body.ok === false);
  } finally {
    if (savedEnv.url) process.env.NEXT_PUBLIC_SUPABASE_URL = savedEnv.url;
    if (savedEnv.anon) process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = savedEnv.anon;
    if (savedEnv.svc) process.env.SUPABASE_SERVICE_ROLE_KEY = savedEnv.svc;
  }

  console.log("== privacy shape ==");
  check(
    "/admin/cheatsheet is not a public sitemap URL",
    isPublicSitemapUrl("/admin/cheatsheet") === false
  );
  const pageSrc = readFileSync(
    resolve(__dirname, "../src/app/admin/cheatsheet/page.tsx"),
    "utf8"
  );
  check(
    "page imports the cheatsheet lib as types only (no runtime content import)",
    /import type \{[^}]*\} from "@\/lib\/ownerCheatsheet"/.test(pageSrc) &&
      !/import \{[^}]*\} from "@\/lib\/ownerCheatsheet"/.test(pageSrc)
  );
  check(
    "page source holds no cheatsheet figures ($1,440 absent)",
    !pageSrc.includes("$1,440") && !pageSrc.includes("PA-2026-05")
  );

  finish();
}

function finish() {
  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
