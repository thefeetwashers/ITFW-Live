// Smoke — Practice Filing Studio (Dec 12, 2026, founder mandate).
//
// The Studio is a PRACTICE environment on our own platform. This
// smoke guards the locked boundaries:
//   * PRACTICE labelling is in the player's frame (every screen),
//     and the training chrome never imitates USCIS / a browser /
//     a .gov page.
//   * Every value is the fictional EXAMPLE person.
//   * The payment step is a STOP: the locked stop text is present,
//     and there is no card field anywhere in the lesson data or
//     an input in the player's payment branch.
//   * The receipt step links OUT to the REAL receipt field
//     (RecordUscisStatusForm, id "record-uscis-status", validated
//     by validateReceiptNumber, saved via POST /api/case-status
//     into case_watch) — the Studio builds no copy of it.
//   * Guided DIY stays offered:false — the Studio flips nothing;
//     no lesson claims a video exists.
//   * Coverage: both forms, both tracks, every flow stage; the
//     I-90 conditional-resident warning; the I-765 no-derivatives
//     teaching and Item 27 / Part 6 (paper) / Part 7 (I-90 paper).
//   * Discovery: sitemap, page meta, footer, free-tools hub.
//   * The production queue keeps the locked priority order.

import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  EXAMPLE_PERSON,
  GUIDED_DIY_RULE,
  PAYMENT_STOP_TEXT,
  PRACTICE_BANNER,
  RECEIPT_ENTRY,
  STUDIO_LESSONS,
  STUDIO_PRODUCTION_QUEUE,
  getStudioLesson,
} from "../src/lib/practiceStudio";
import { PUBLIC_PAGE_META, PUBLIC_SITEMAP_PATHS } from "../src/lib/seo";
import { SITE_FOOTER_COLUMNS } from "../src/components/layout/SiteFooter";
import { LOCKED_PRICE_BY_KEY } from "../src/lib/stripePrices";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel: string) => readFileSync(join(root, rel), "utf8");
let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`  ok ${passed}. ${name}`);
}

console.log("smoke-practice-studio (Practice Filing Studio, Dec 12, 2026)");

const playerSrc = read("src/components/practice-studio/PracticeStudioPlayer.tsx");
const libSrc = read("src/lib/practiceStudio.ts");

check("lessons: Lesson 0 + I-90 and I-765, online and paper, in order", () => {
  assert.deepEqual(
    STUDIO_LESSONS.map((l) => l.id),
    ["lesson-0-account-setup", "i-90-online", "i-90-paper", "i-765-online", "i-765-paper"],
  );
  for (const lesson of STUDIO_LESSONS) {
    assert.ok(lesson.steps.length >= 5, `${lesson.id}: a real walkthrough, not a stub`);
    assert.ok(lesson.intro.length > 80, `${lesson.id}: intro teaches, not a placeholder`);
    for (const step of lesson.steps) {
      assert.ok(step.teach.length >= 1, `${lesson.id}/${step.id}: teaching present`);
    }
  }
  assert.equal(getStudioLesson("i-90-online")?.formCode, "I-90");
  assert.equal(getStudioLesson("i-765-paper")?.track, "paper");
});

check("labelling: the PRACTICE banner is in the player frame, on every screen", () => {
  assert.ok(PRACTICE_BANNER.includes("PRACTICE"));
  assert.ok(PRACTICE_BANNER.includes("not USCIS"));
  // The banner renders in the component frame (outside StepBody),
  // so stepping through a lesson can never page it away.
  assert.ok(playerSrc.includes("PRACTICE_BANNER"), "player renders the banner constant");
  assert.ok(
    playerSrc.indexOf("PRACTICE_BANNER") < playerSrc.indexOf("function StepBody") ||
      playerSrc.includes("{PRACTICE_BANNER}"),
    "banner is rendered by the player, not left to step data",
  );
  assert.ok(playerSrc.includes("Training screen — not a real website"));
  assert.ok(playerSrc.includes("NIPTEI Practice Filing Studio"));
});

check("no USCIS imitation: no government URL, seal, or address bar in the player", () => {
  assert.ok(!playerSrc.includes("uscis.gov"), "player never references a USCIS URL");
  assert.ok(!playerSrc.includes("http"), "player renders no web address of any kind — no fake browser chrome");
  assert.ok(!libSrc.includes("myaccount.uscis.gov\""), "lib does not dress a link as the account site");
  // The only USCIS links allowed are the lessons' realFormUrl,
  // each the form's official page, labelled on the lesson page as
  // the real destination — never as the training screen.
  for (const lesson of STUDIO_LESSONS) {
    if (lesson.realFormUrl) {
      assert.ok(
        lesson.realFormUrl === "https://www.uscis.gov/i-90" ||
          lesson.realFormUrl === "https://www.uscis.gov/i-765" ||
          lesson.realFormUrl === "https://www.uscis.gov/file-online",
        `${lesson.id}: realFormUrl is the official form page`,
      );
    }
  }
});

check("example person only: fictional data, labelled EXAMPLE everywhere", () => {
  assert.equal(EXAMPLE_PERSON.name, "Jamie Example");
  assert.ok(EXAMPLE_PERSON.note.includes("EXAMPLE person"));
  assert.ok(EXAMPLE_PERSON.receiptNumber.includes("EXAMPLE"));
  for (const lesson of STUDIO_LESSONS) {
    const allText = JSON.stringify(lesson);
    assert.ok(allText.includes("EXAMPLE"), `${lesson.id}: steps carry EXAMPLE values`);
    assert.ok(!/\b\d{3}-\d{2}-\d{4}\b/.test(allText), `${lesson.id}: no SSN-shaped value`);
    assert.ok(!/\b\d{4}[\s-]?\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/.test(allText), `${lesson.id}: no card-number-shaped value`);
  }
});

check("Lesson 0: guided setup — the account is the client's own, password never held", () => {
  const l0 = getStudioLesson("lesson-0-account-setup")!;
  const text = JSON.stringify(l0);
  assert.ok(text.includes("never sees your password"));
  assert.ok(text.includes("never create"), "we never create the account for them");
  assert.ok(text.includes("two-factor"));
  assert.ok(text.includes("scam"), "the never-share rule is taught as scam defence");
});

check("payment stop: present in both online lessons, locked text, no card field anywhere", () => {
  assert.ok(PAYMENT_STOP_TEXT.includes("YOUR OWN card in YOUR OWN account"));
  assert.ok(PAYMENT_STOP_TEXT.includes("never see it, never type it"));
  for (const id of ["i-90-online", "i-765-online"]) {
    const lesson = getStudioLesson(id)!;
    const stops = lesson.steps.filter((s) => s.kind === "payment-stop");
    assert.equal(stops.length, 1, `${id}: exactly one payment stop`);
    assert.ok(stops[0].teach.includes(PAYMENT_STOP_TEXT), `${id}: stop step carries the locked text`);
    assert.ok(!stops[0].fields || stops[0].fields.length === 0, `${id}: stop step has no fields`);
  }
  for (const lesson of STUDIO_LESSONS) {
    for (const step of lesson.steps) {
      for (const f of step.fields ?? []) {
        assert.ok(
          !/card number|cvv|card expiry|expiration date/i.test(f.label),
          `${lesson.id}/${step.id}: no card field (${f.label})`,
        );
      }
    }
  }
  // The player's payment branch renders a disabled teaching prop,
  // never an input.
  const payBranch = playerSrc.slice(playerSrc.indexOf('kind === "payment-stop"'));
  const branch = payBranch.slice(0, payBranch.indexOf("return (", 200));
  assert.ok(branch.includes("Teaching prop only") || playerSrc.includes("Teaching prop only"));
  assert.ok(!branch.includes("<input"), "payment branch has no input element");
  assert.ok(!branch.includes("<FieldRow"), "payment branch renders no field rows");
});

check("receipt step: wired OUT to the real tracker receipt field — no studio copy", () => {
  assert.equal(RECEIPT_ENTRY.href, "/case-status#record-uscis-status");
  const formSrc = read("src/components/case-status/RecordUscisStatusForm.tsx");
  assert.ok(formSrc.includes('id="record-uscis-status"'), "the real form carries the anchor the lesson links to");
  assert.ok(formSrc.includes("validateReceiptNumber"), "the real field validates with the tracker validator");
  assert.ok(formSrc.includes("lib/caseTracking"), "validator comes from lib/caseTracking");
  const apiSrc = read("src/app/api/case-status/route.ts");
  assert.ok(apiSrc.includes("case_watch"), "the save path persists to case_watch — the tracker table");
  assert.ok(playerSrc.includes("RECEIPT_ENTRY.href"), "the player's receipt step links to the real field");
  // The Studio itself must not grow a second receipt input.
  assert.ok(!libSrc.includes("receipt-input"), "no studio receipt field in the data");
  for (const id of ["i-90-online", "i-90-paper", "i-765-online", "i-765-paper"]) {
    const lesson = getStudioLesson(id)!;
    const receipts = lesson.steps.filter((s) => s.kind === "receipt");
    assert.equal(receipts.length, 1, `${id}: exactly one receipt step`);
    const text = JSON.stringify(receipts[0]);
    assert.ok(text.includes("May 2027"), `${id}: monitoring honesty (no live feed before May 2027) is taught`);
    assert.ok(text.includes("I-797C"), `${id}: the receipt notice is named`);
  }
});

check("Guided DIY honesty: flag still off, no video claimed, rule stated", () => {
  const guided = LOCKED_PRICE_BY_KEY["guided_diy_form"];
  assert.ok(guided, "guided_diy_form price exists");
  assert.equal(guided.offered, false, "Guided DIY is STILL not offered — the Studio flipped nothing");
  for (const lesson of STUDIO_LESSONS) {
    assert.equal(lesson.videoStatus, "not_recorded", `${lesson.id}: no video exists yet`);
  }
  assert.ok(GUIDED_DIY_RULE.includes("only when that form's teaching VIDEO exists"));
  const indexSrc = read("src/app/practice-studio/page.tsx");
  assert.ok(indexSrc.includes("GUIDED_DIY_RULE"), "index states the rule to clients");
  assert.ok(indexSrc.includes("Video: being recorded"), "index labels videos as not yet existing");
});

check("coverage: every flow stage in both online lessons; paper Parts complete", () => {
  for (const id of ["i-90-online", "i-765-online"]) {
    const kinds = new Set(getStudioLesson(id)!.steps.map((s) => s.kind));
    for (const kind of ["screen", "upload", "review", "sign", "payment-stop", "receipt"] as const) {
      assert.ok(kinds.has(kind), `${id}: missing stage ${kind}`);
    }
  }
  const i90p = JSON.stringify(getStudioLesson("i-90-paper"));
  assert.ok(i90p.includes("Part 7"), "I-90 paper teaches Part 7 (additional information)");
  assert.ok(i90p.includes("Page Number · Part Number · Item Number") || i90p.includes("Page, Part, and Item"));
  const i765p = JSON.stringify(getStudioLesson("i-765-paper"));
  assert.ok(i765p.includes("Part 6"), "I-765 paper teaches Part 6 (additional information)");
  assert.ok(i765p.includes("Item 27"), "I-765 paper teaches Item 27, the category box");
  assert.ok(i765p.includes("08/21/25"), "I-765 paper teaches the accepted edition");
  assert.ok(i765p.includes("09/15/26"), "I-765 paper teaches the rejected edition warning");
});

check("form-specific guardrails: I-751 warning, I-765 no-derivatives, children answered", () => {
  for (const id of ["i-90-online", "i-90-paper"]) {
    const text = JSON.stringify(getStudioLesson(id));
    assert.ok(text.includes("I-751"), `${id}: conditional residents are routed to I-751`);
    assert.ok(/conditional/i.test(text), `${id}: the conditional warning is explicit`);
  }
  for (const id of ["i-765-online", "i-765-paper"]) {
    const lesson = getStudioLesson(id)!;
    assert.ok(
      lesson.intro.includes("their OWN I-765") || lesson.intro.includes("own I-765"),
      `${id}: intro teaches each person files their own`,
    );
    assert.ok(/child/i.test(lesson.intro), `${id}: the children question is answered in the intro`);
  }
  const i765o = JSON.stringify(getStudioLesson("i-765-online"));
  assert.ok(i765o.includes("(c)(9)") && i765o.includes("(c)(8)"), "online lesson teaches the common categories");
  assert.ok(i765o.includes("150 days"), "the asylum EAD clock is taught");
  const i90o = JSON.stringify(getStudioLesson("i-90-online"));
  assert.ok(i90o.includes("G-1055"), "fee truth routes to the Fee Schedule");
});

check("discovery: sitemap, meta, footer, and the free-tools hub all point at the Studio", () => {
  for (const p of [
    "/practice-studio",
    "/practice-studio/lesson-0-account-setup",
    "/practice-studio/i-90-online",
    "/practice-studio/i-90-paper",
    "/practice-studio/i-765-online",
    "/practice-studio/i-765-paper",
  ]) {
    assert.ok(PUBLIC_SITEMAP_PATHS.includes(p), `sitemap includes ${p}`);
  }
  assert.ok(PUBLIC_PAGE_META["/practice-studio"], "page meta exists");
  assert.ok(PUBLIC_PAGE_META["/practice-studio"].description.includes("not USCIS"));
  const footerHrefs = SITE_FOOTER_COLUMNS.flatMap((c) => c.links.map((l) => l.href));
  assert.ok(footerHrefs.includes("/practice-studio"), "footer Free tools column links the Studio");
  assert.ok(read("src/app/free-tools/page.tsx").includes('href="/practice-studio"'), "free-tools hub links the Studio");
});

check("production queue: locked priority order, everything still queued", () => {
  assert.deepEqual(
    STUDIO_PRODUCTION_QUEUE.slice(0, 4).map((q) => q.formCode),
    ["N-400", "I-130", "I-485", "I-589"],
  );
  for (const item of STUDIO_PRODUCTION_QUEUE) {
    assert.equal(item.status, "queued", `${item.formCode}: not built in this pass`);
  }
});

check("video production pack: scripts + storyboards exist, ES/HT flagged for the pipeline", () => {
  const packPath = join(root, "docs/practice-studio-video-pack-i90-i765.md");
  assert.ok(existsSync(packPath), "the pack file exists");
  const pack = readFileSync(packPath, "utf8");
  assert.ok(pack.includes("NOT recorded"), "pack states the videos do not exist yet");
  assert.ok(pack.includes("locked-translation pipeline"), "ES/HT flagged for human translation, not machine-invented");
  assert.ok(pack.includes("Do NOT machine-translate"), "machine translation of scripts is barred");
  assert.ok(pack.includes("Item 27"), "storyboards cover the I-765 category box");
  assert.ok(pack.includes("STOP — the payment step"), "storyboards film the payment step as a stop");
  assert.ok(pack.includes("per-form gate"), "pack names the per-form gate build required before any Guided DIY flip");
  for (const v of ["VIDEO 0", "VIDEO 1", "VIDEO 2", "VIDEO 3", "VIDEO 4"]) {
    assert.ok(pack.includes(v), `pack contains ${v}`);
  }
});

console.log(`smoke-practice-studio: ${passed}/${passed} checks passed`);
