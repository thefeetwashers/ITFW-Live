// Smoke test for the Online Filing Companion (Dec 4, 2026) — run with:
//   npx -y tsx scripts/smoke-filing-companion.ts
// (tsx is NOT a project dependency; it is fetched on demand for this
// test only.)
//
// What it proves, with FAKE data only — no Stripe, no Supabase, no
// real account, nothing charged, nothing deleted:
//   1. Lib: filingMethodForForm derives ONLY from the locked
//      cheatsheet data — I-485 and I-751 are paper, N-400 is online
//      or paper, every other form (I-130, I-765, I-90, I-864,
//      I-129F, I-589, I-821, unknown codes) is unverified.
//   2. Lib: formInfoForCode returns the locked label + fee line
//      (I-485 "$1,440 — paper only"); unknown codes return null
//      (never an invented label or fee).
//   3. Lib: the online walkthrough (N-400) has the myUSCIS sign-in
//      step first, with the plain link flag and the "never asks for
//      your password" line; no step claims the platform files or
//      submits anything; the review step carries the four
//      Before-You-Mail gates.
//   4. Lib: the paper walkthrough (I-485) has the lockbox
//      [VERIFY BEFORE MAILING] placeholder, the G-1450/G-1650 fee
//      step ("never send a paper check"), and no myUSCIS link on any
//      step.
//   5. Lib: the unverified walkthrough (I-130) opens with the
//      "check at uscis.gov" warning and claims no filing method.
//   6. Lib: G-28 is attorney-only — no steps, no walkthrough, the
//      attorney/DOJ note only. G-1450 / G-1650 / I-942 are skipped
//      with a reason, never a walkthrough.
//   7. Lib: the role gate — admin sees every case; the case's own
//      client and the assigned provider see it; any other client,
//      provider, or denied scope does not.
//   8. Lib: prepared answers — forbidden keys (ssn, a_number,
//      passport, green_card) are dropped; dates of birth and
//      identifier-like values are masked; ordinary answers are shown
//      in full; answers are deduplicated and filtered by form.
//   9. Lib: the honesty copy never asks for a myUSCIS password, never
//      claims the platform files into USCIS, and always says filing
//      happens in the client's own account or on paper.
//  10. Source checks: no password input anywhere in the new
//      component/page; no fetch or POST to any USCIS host in the new
//      files; the myUSCIS link is a plain anchor (new tab, no
//      credential, no auto-submit); no "we file into USCIS" / "we
//      submit" claim in the new files.
//  11. Route: GET with no ?caseId= → 400; GET with a caseId and the
//      Supabase env vars stripped → 501 (fails closed, no network,
//      no Supabase call). The route never returns a case without a
//      verified caller.
//  12. Prices unchanged: the locked Stripe price map is still 132.
//
// LIVE (only if a signed-in session could be driven — it cannot be
// from this script): the companion page for a real case is a
// live-verification step for the browser, not this smoke. This
// smoke never claims a live check.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { LOCKED_STRIPE_PRICE_COUNT } from "../src/lib/stripePrices";
import {
  buildCompanionFormPlan,
  canViewFilingCompanionForCase,
  companionAnswersForForm,
  displayAnswerFor,
  filingMethodForForm,
  formInfoForCode,
  isSkippedCompanionCode,
  FILING_COMPANION_INTRO,
  FILING_COMPANION_MYUSCIS_HONESTY,
  FILING_COMPANION_NO_FILING_CLAIM,
  FILING_COMPANION_NO_ADVICE,
  type MyCasesScope,
} from "../src/lib/filingCompanion";

let passed = 0;
function check(name: string, fn: () => void | Promise<void>) {
  return (async () => {
    await fn();
    passed += 1;
    console.log(`  ✓ ${name}`);
  })();
}

function stepText(plan: ReturnType<typeof buildCompanionFormPlan>): string {
  return plan.steps.map((s) => `${s.title} ${s.body}`).join("\n");
}

async function main() {
  console.log("ONLINE FILING COMPANION — smoke (Dec 4, 2026)");

  // --- 1. Filing method derives from the locked cheatsheet ---------
  await check("filingMethodForForm: I-485 + I-751 paper, N-400 online-or-paper, rest unverified", () => {
    assert.equal(filingMethodForForm("I-485"), "paper");
    assert.equal(filingMethodForForm("I-751"), "paper");
    assert.equal(filingMethodForForm("N-400"), "online_or_paper");
    for (const code of ["I-130", "I-130A", "I-864", "I-765", "I-131", "I-90", "I-539", "I-129F", "I-589", "I-821", "I-360", "I-693"]) {
      assert.equal(filingMethodForForm(code), "unverified", `${code} must be unverified`);
    }
    assert.equal(filingMethodForForm("I-999"), "unverified");
    assert.equal(filingMethodForForm(""), "unverified");
  });

  // --- 2. Form info comes from the locked data only -----------------
  await check("formInfoForCode: locked label + fee line; unknown code → null", () => {
    const i485 = formInfoForCode("I-485");
    assert.ok(i485, "I-485 must be in the cheatsheet");
    assert.ok(i485.label.includes("Adjustment of Status"), `I-485 label: ${i485.label}`);
    assert.ok((i485.feeLine ?? "").includes("$1,440"), `I-485 fee line: ${i485.feeLine}`);
    assert.equal(i485.requirement, "required");
    assert.equal(formInfoForCode("I-999"), null);
    assert.equal(formInfoForCode(""), null);
  });

  // --- 3. Online walkthrough ----------------------------------------
  await check("online walkthrough (N-400): myUSCIS sign-in first, no filing claim, 4 gates", () => {
    const plan = buildCompanionFormPlan({
      code: "N-400",
      answers: [],
      vaultDocuments: [],
      lockboxNote: "[VERIFY BEFORE MAILING]",
    });
    assert.equal(plan.filingMethod, "online_or_paper");
    assert.equal(plan.attorneyOnly, false);
    assert.equal(plan.steps.length, 7);
    const first = plan.steps[0];
    assert.equal(first.id, "myuscis-signin");
    assert.equal(first.myuscisLink, true);
    assert.ok(first.body.includes("never asks for your password"));
    assert.ok(first.body.includes("myaccount.uscis.gov"));
    const text = stepText(plan);
    assert.ok(!/we (will )?file/i.test(text), "no step may claim we file");
    assert.ok(!/we submit/i.test(text), "no step may claim we submit");
    assert.ok(!/we sign in for you/i.test(text), "no step may claim we sign in");
    const review = plan.steps.find((s) => s.id === "review");
    assert.ok(review, "review step present");
    assert.equal(review?.bullets?.length, 4, "the four Before-You-Mail gates");
    const fee = plan.steps.find((s) => s.id === "fee");
    assert.ok(fee && (fee.body.includes("$710") || fee.body.includes("uscis.gov/fees")));
    const after = plan.steps.find((s) => s.id === "after");
    assert.ok(after && after.body.includes("Case Status Online"));
  });

  // --- 4. Paper walkthrough -----------------------------------------
  await check("paper walkthrough (I-485): lockbox placeholder, G-1450/G-1650, no paper check, no myUSCIS link", () => {
    const plan = buildCompanionFormPlan({
      code: "I-485",
      answers: [],
      vaultDocuments: [],
      lockboxNote: "[VERIFY BEFORE MAILING — confirm the current lockbox address for your state at uscis.gov before mailing. Do not mail to an address from memory.]",
    });
    assert.equal(plan.filingMethod, "paper");
    assert.equal(plan.steps.length, 6);
    assert.ok(!plan.steps.some((s) => s.myuscisLink), "paper walkthrough has no myUSCIS link");
    const text = stepText(plan);
    assert.ok(text.includes("[VERIFY BEFORE MAILING"), "lockbox placeholder present");
    assert.ok(text.includes("G-1450") && text.includes("G-1650"), "fee payment forms named");
    assert.ok(text.includes("Never send a paper check"), "paper-check refusal present");
    assert.ok(!/we (will )?file/i.test(text), "no step may claim we file");
    const sign = plan.steps.find((s) => s.id === "sign");
    assert.ok(sign && sign.body.includes("Nobody else signs for you"));
  });

  // --- 5. Unverified walkthrough -------------------------------------
  await check("unverified walkthrough (I-130): verify-at-uscis.gov warning first, no method claimed", () => {
    const plan = buildCompanionFormPlan({
      code: "I-130",
      answers: [],
      vaultDocuments: [],
      lockboxNote: "[VERIFY BEFORE MAILING]",
    });
    assert.equal(plan.filingMethod, "unverified");
    const first = plan.steps[0];
    assert.equal(first.id, "verify");
    assert.equal(first.kind, "warning");
    assert.ok(first.body.includes("We have not verified whether this form can be filed online"));
    assert.ok(first.body.includes("uscis.gov"));
    assert.ok(!plan.steps.some((s) => s.myuscisLink), "unverified walkthrough has no myUSCIS link");
  });

  // --- 6. G-28 + skipped codes ---------------------------------------
  await check("G-28 attorney-only (no steps); G-1450/G-1650/I-942 skipped with a reason", () => {
    const g28 = buildCompanionFormPlan({
      code: "G-28",
      answers: [],
      vaultDocuments: [],
      lockboxNote: "[VERIFY BEFORE MAILING]",
    });
    assert.equal(g28.attorneyOnly, true);
    assert.equal(g28.steps.length, 0);
    assert.ok((g28.note ?? "").includes("attorney"));
    assert.ok(isSkippedCompanionCode("G-1450")?.includes("Payment form"));
    assert.ok(isSkippedCompanionCode("G-1650")?.includes("Payment form"));
    assert.ok(isSkippedCompanionCode("I-942")?.includes("no longer exists"));
    assert.equal(isSkippedCompanionCode("I-130"), null);
  });

  // --- 7. Role gate ---------------------------------------------------
  await check("role gate: admin / own client / assigned provider only", () => {
    const admin: MyCasesScope = { kind: "admin" };
    const client: MyCasesScope = { kind: "client", column: "client_id" };
    const provider: MyCasesScope = { kind: "provider", column: "assigned_provider_id" };
    const denied: MyCasesScope = { kind: "denied", reason: "x" };
    assert.equal(canViewFilingCompanionForCase(admin, false, false), true);
    assert.equal(canViewFilingCompanionForCase(client, true, false), true);
    assert.equal(canViewFilingCompanionForCase(client, false, false), false);
    assert.equal(canViewFilingCompanionForCase(provider, false, true), true);
    assert.equal(canViewFilingCompanionForCase(provider, false, false), false);
    assert.equal(canViewFilingCompanionForCase(denied, true, true), false);
  });

  // --- 8. Prepared answers -------------------------------------------
  await check("answers: forbidden keys dropped, DOB + identifiers masked, ordinary answers shown", () => {
    assert.equal(displayAnswerFor("ssn", "123-45-6789"), null);
    assert.equal(displayAnswerFor("a_number", "A123456789"), null);
    assert.equal(displayAnswerFor("passport_number", "X1234567"), null);
    assert.equal(displayAnswerFor("green_card_number", "SRC123"), null);
    const dob = displayAnswerFor("date_of_birth", "1990-05-01");
    assert.ok(dob && dob.masked && dob.display.includes("Hidden"));
    const phone = displayAnswerFor("phone_number", "(772) 971-6129");
    assert.ok(phone && phone.masked, "digit-heavy values are masked");
    const name = displayAnswerFor("i131_applicant_name", "Maria Santos");
    assert.ok(name && !name.masked && name.display === "Maria Santos");
    assert.equal(name?.label, "Applicant full legal name");
    assert.equal(displayAnswerFor("some_key", "   "), null);
    const rows = [
      { question_key: "i131_applicant_name", form_code: "I-131", mapped_english_value: "Maria Santos" },
      { question_key: "i131_applicant_name", form_code: "I-131", mapped_english_value: "Maria Santos" },
      { question_key: "ssn", form_code: "I-131", mapped_english_value: "123-45-6789" },
      { question_key: "i485_name", form_code: "I-485", mapped_english_value: "Other Person" },
    ];
    const for131 = companionAnswersForForm(rows, "I-131");
    assert.equal(for131.length, 1, "deduped + forbidden key dropped + other form excluded");
    assert.equal(for131[0].display, "Maria Santos");
  });

  // --- 9. Honesty copy ------------------------------------------------
  await check("honesty copy: never a password ask, never a filing claim", () => {
    assert.ok(FILING_COMPANION_MYUSCIS_HONESTY.includes("never ask for your myUSCIS password"));
    assert.ok(FILING_COMPANION_MYUSCIS_HONESTY.includes("never store it or send it anywhere"));
    assert.ok(FILING_COMPANION_NO_FILING_CLAIM.includes("does not file anything with USCIS"));
    assert.ok(FILING_COMPANION_INTRO.includes("you file it yourself"));
    assert.ok(FILING_COMPANION_NO_ADVICE.includes("licensed attorney"));
    for (const text of [FILING_COMPANION_INTRO, FILING_COMPANION_MYUSCIS_HONESTY, FILING_COMPANION_NO_FILING_CLAIM, FILING_COMPANION_NO_ADVICE]) {
      assert.ok(!/we file (it|anything|into)/i.test(text), `filing claim in: ${text.slice(0, 60)}`);
      assert.ok(!/we submit/i.test(text));
    }
  });

  // --- 10. Source checks ----------------------------------------------
  await check("source: no password input, no USCIS host fetch, plain myUSCIS anchor only", () => {
    const lib = readFileSync("src/lib/filingCompanion.ts", "utf8");
    const panel = readFileSync("src/components/filing-companion/FilingCompanionPanel.tsx", "utf8");
    const page = readFileSync("src/app/portal/filing-companion/page.tsx", "utf8");
    const route = readFileSync("src/app/api/filing-companion/route.ts", "utf8");
    for (const [name, src] of [["lib", lib], ["panel", panel], ["page", page], ["route", route]] as const) {
      assert.ok(!src.includes('type="password"'), `${name}: password input found`);
      assert.ok(!src.includes("api-int.uscis.gov"), `${name}: USCIS API host found`);
      assert.ok(!src.includes("api.uscis.gov"), `${name}: USCIS API host found`);
      assert.ok(!/fetch\([^)]*uscis\.gov/i.test(src), `${name}: fetch to a USCIS host found`);
      assert.ok(!/we file into USCIS/i.test(src), `${name}: filing-into-USCIS claim found`);
      assert.ok(!/we (will )?submit .*to USCIS/i.test(src), `${name}: submit-to-USCIS claim found`);
    }
    assert.ok(panel.includes("href={MYUSCIS_URL}"), "panel links with the plain MYUSCIS_URL anchor");
    assert.ok(panel.includes('target="_blank"'), "myUSCIS link opens in a new tab");
    assert.ok(!panel.includes("password"), "panel must not mention password at all");
    assert.ok(!page.includes('type="password"'), "page has no password input");
  });

  // --- 11. Route fails closed ------------------------------------------
  await check("route: no caseId → 400; Supabase unconfigured → 501, no network", async () => {
    const savedUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const savedAnon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    const savedService = process.env.SUPABASE_SERVICE_ROLE_KEY;
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    try {
      const { GET } = await import("../src/app/api/filing-companion/route");
      const noCase = await GET(new Request("http://localhost/api/filing-companion"));
      assert.equal(noCase.status, 400, "no caseId must be 400");
      const withCase = await GET(
        new Request("http://localhost/api/filing-companion?caseId=00000000-0000-0000-0000-000000000000")
      );
      assert.equal(withCase.status, 501, "unconfigured Supabase must be 501");
      const bogus = await GET(
        new Request("http://localhost/api/filing-companion?caseId=00000000-0000-0000-0000-000000000000", {
          headers: { Authorization: "Bearer bogus" },
        })
      );
      assert.equal(bogus.status, 501, "bogus token + unconfigured env must still be 501, never a case");
    } finally {
      if (savedUrl !== undefined) process.env.NEXT_PUBLIC_SUPABASE_URL = savedUrl;
      if (savedAnon !== undefined) process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = savedAnon;
      if (savedService !== undefined) process.env.SUPABASE_SERVICE_ROLE_KEY = savedService;
    }
  });

  // --- 12. Locked prices unchanged --------------------------------------
  await check("locked Stripe price map is still 132", () => {
    assert.equal(LOCKED_STRIPE_PRICE_COUNT, 132);
  });

  console.log(`\nONLINE FILING COMPANION — ${passed} checks passed`);
}

main().catch((err) => {
  console.error("SMOKE FAILED:", err);
  process.exit(1);
});
