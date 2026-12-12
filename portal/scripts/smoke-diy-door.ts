// Smoke — the DIY Confidence Door + Honest Difficulty Grader
// (Dec 12, 2026, founder mandate).
//
// Guards the locked boundaries of the door:
//   * Rule sets exist for exactly the six commissioned forms
//     (I-90, I-765, N-400, I-130, I-485, I-589); every other form
//     gets the honest "grader coming" line, never a fake grade.
//   * Each form's rule set produces every applicable grade from
//     fixture answers, and every RED trigger fires on its danger
//     answer.
//   * I-589 never grades GREEN (its own guide's red-flag posture)
//     and carries the protected-lane override; VAWA / T / U forms
//     (I-360, I-914, I-918) are never graded at all.
//   * No answer is stored anywhere: neither the lib nor the
//     component contains a fetch, a storage API, or an /api call.
//   * Lesson 0 + the I-90 lessons are reachable signed-out (the
//     Studio pages carry no auth gate) and the door links them.
//   * No price figures and no eligibility claims in grader copy —
//     prices render only from the locked stripePrices lib, and
//     the grader grades difficulty, never eligibility.
//   * Discovery: sitemap + page meta + footer + homepage free
//     checks + Studio index + the six form pages all link the
//     door; the existing /diy flow is untouched.

import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  FORM_GRADERS,
  GRADER_COMING_FORM_CODES,
  gradeAnswers,
  getFormGrader,
  type FormGrader,
  type GraderAnswer,
} from "../src/lib/diyGrader";
import { STUDIO_LESSONS } from "../src/lib/practiceStudio";
import { PUBLIC_PAGE_META, PUBLIC_SITEMAP_PATHS } from "../src/lib/seo";
import { SITE_FOOTER_COLUMNS } from "../src/components/layout/SiteFooter";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel: string) => readFileSync(join(root, rel), "utf8");
let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`  ok ${passed}. ${name}`);
}

console.log("smoke-diy-door (DIY Confidence Door + Honest Difficulty Grader, Dec 12, 2026)");

const libSrc = read("src/lib/diyGrader.ts");
const componentSrc = read("src/components/diy-door/DiyGrader.tsx");
const doorSrc = read("src/app/do-it-yourself/page.tsx");

/** Answers that fire NOTHING on this form. */
function safeAnswers(form: FormGrader): Record<string, GraderAnswer> {
  const out: Record<string, GraderAnswer> = {};
  for (const q of form.questions) out[q.id] = q.firesOn === "yes" ? "no" : "yes";
  return out;
}

check("rule sets: exactly the six commissioned forms", () => {
  assert.deepEqual(
    FORM_GRADERS.map((g) => g.formCode),
    ["I-90", "I-765", "N-400", "I-130", "I-485", "I-589"],
  );
  for (const code of ["I-90", "I-765", "N-400", "I-130", "I-485", "I-589"]) {
    assert.ok(getFormGrader(code), `${code} has a grader`);
  }
});

check("every rule names its repo source — no invented risk rules", () => {
  for (const form of FORM_GRADERS) {
    assert.ok(form.questions.length >= 3, `${form.formCode} asks real questions`);
    for (const q of form.questions) {
      assert.ok(q.source.includes("src/lib/"), `${form.formCode}/${q.id} cites a repo source`);
      assert.ok(q.headline.length > 10 && q.explanation.length > 40, `${form.formCode}/${q.id} names its trap/danger in plain language`);
    }
  }
});

check("each form produces its applicable grades from fixture answers", () => {
  // I-90: green / yellow (conditional) / red (removal)
  const i90 = getFormGrader("I-90")!;
  assert.equal(gradeAnswers(i90, safeAnswers(i90)).grade, "green");
  assert.equal(gradeAnswers(i90, { ...safeAnswers(i90), "i90-conditional": "yes" }).grade, "yellow");
  assert.equal(gradeAnswers(i90, { ...safeAnswers(i90), "danger-removal": "yes" }).grade, "red");
  // I-765: green / yellow (category, edition, clock) / red (arrest)
  const i765 = getFormGrader("I-765")!;
  assert.equal(gradeAnswers(i765, safeAnswers(i765)).grade, "green");
  assert.equal(gradeAnswers(i765, { ...safeAnswers(i765), "i765-category": "no" }).grade, "yellow");
  assert.equal(gradeAnswers(i765, { ...safeAnswers(i765), "i765-paper-edition": "yes" }).grade, "yellow");
  assert.equal(gradeAnswers(i765, { ...safeAnswers(i765), "i765-asylum-clock": "yes" }).grade, "yellow");
  assert.equal(gradeAnswers(i765, { ...safeAnswers(i765), "danger-arrest": "yes" }).grade, "red");
  // N-400: green / yellow (window, trip, fee-paper) / red (fraud-denial)
  const n400 = getFormGrader("N-400")!;
  assert.equal(gradeAnswers(n400, safeAnswers(n400)).grade, "green");
  assert.equal(gradeAnswers(n400, { ...safeAnswers(n400), "n400-early-window": "yes" }).grade, "yellow");
  assert.equal(gradeAnswers(n400, { ...safeAnswers(n400), "n400-long-trip": "yes" }).grade, "yellow");
  assert.equal(gradeAnswers(n400, { ...safeAnswers(n400), "n400-fee-paper": "yes" }).grade, "yellow");
  assert.equal(gradeAnswers(n400, { ...safeAnswers(n400), "danger-fraud-denial": "yes" }).grade, "red");
  // I-130: green / yellow (61-62) / red (beneficiary removal)
  const i130 = getFormGrader("I-130")!;
  assert.equal(gradeAnswers(i130, safeAnswers(i130)).grade, "green");
  assert.equal(gradeAnswers(i130, { ...safeAnswers(i130), "i130-6162": "no" }).grade, "yellow");
  assert.equal(gradeAnswers(i130, { ...safeAnswers(i130), "i130-beneficiary-removal": "yes" }).grade, "red");
  // I-485: green / yellow (visa, I-693) / red (unlawful presence)
  const i485 = getFormGrader("I-485")!;
  assert.equal(gradeAnswers(i485, safeAnswers(i485)).grade, "green");
  assert.equal(gradeAnswers(i485, { ...safeAnswers(i485), "i485-visa-available": "no" }).grade, "yellow");
  assert.equal(gradeAnswers(i485, { ...safeAnswers(i485), "i485-i693": "no" }).grade, "yellow");
  assert.equal(gradeAnswers(i485, { ...safeAnswers(i485), "i485-unlawful-presence": "yes" }).grade, "red");
  // I-589: NEVER green — baseline yellow; deadline/proceedings red; final-action yellow
  const i589 = getFormGrader("I-589")!;
  assert.equal(gradeAnswers(i589, safeAnswers(i589)).grade, "yellow");
  assert.equal(gradeAnswers(i589, { ...safeAnswers(i589), "i589-final-action": "yes" }).grade, "yellow");
  assert.equal(gradeAnswers(i589, { ...safeAnswers(i589), "i589-deadline": "yes" }).grade, "red");
  assert.equal(gradeAnswers(i589, { ...safeAnswers(i589), "i589-proceedings": "yes" }).grade, "red");
});

check("every RED trigger fires on its danger answer, on every form", () => {
  for (const form of FORM_GRADERS) {
    for (const q of form.questions.filter((x) => x.kind === "danger")) {
      const answers = { ...safeAnswers(form), [q.id]: q.firesOn };
      const r = gradeAnswers(form, answers);
      assert.equal(r.grade, "red", `${form.formCode}/${q.id} must grade RED`);
      assert.ok(r.dangers.some((d) => d.id === q.id), `${form.formCode}/${q.id} is named in the result`);
    }
    for (const q of form.questions.filter((x) => x.kind === "trap")) {
      const answers = { ...safeAnswers(form), [q.id]: q.firesOn };
      const r = gradeAnswers(form, answers);
      assert.notEqual(r.grade, "green", `${form.formCode}/${q.id} must not grade GREEN`);
      assert.ok(r.traps.some((t) => t.id === q.id), `${form.formCode}/${q.id} is named in the result`);
    }
  }
});

check("protected lane: I-589 override; VAWA / T / U are never graded", () => {
  const i589 = getFormGrader("I-589")!;
  assert.equal(i589.protectedLane, true);
  assert.equal(i589.baseline, "yellow");
  assert.ok(i589.baselineNote && i589.baselineNote.length > 40, "the never-green reason is stated");
  for (const code of ["I-360", "I-914", "I-918"]) {
    assert.equal(getFormGrader(code), null, `${code} has no grader — protected lane`);
    assert.ok(!GRADER_COMING_FORM_CODES.includes(code), `${code} is not even 'grader coming'`);
  }
  assert.ok(componentSrc.includes("/safety"), "the grader renders the safety block");
  assert.ok(doorSrc.includes("/safety"), "the door's safety strip precedes the grader");
  assert.ok(
    doorSrc.indexOf('aria-label="Safety first"') < doorSrc.indexOf("<DiyGrader"),
    "safety strip is above the grader on the door",
  );
});

check("no answer is stored anywhere — lib and component are storage-free", () => {
  for (const [name, src] of [["lib", libSrc], ["component", componentSrc]] as const) {
    for (const banned of ["fetch(", "localStorage", "sessionStorage", "indexedDB", "/api/", "sendBeacon", "XMLHttpRequest"]) {
      assert.ok(!src.includes(banned), `${name} must not contain ${banned}`);
    }
  }
  assert.ok(componentSrc.includes("Your answers stay on this page"), "the no-storage promise is printed on the page");
});

check("Lesson 0 + I-90 lessons are public and the door links them free", () => {
  const lessonPage = read("src/app/practice-studio/[lesson]/page.tsx");
  const studioIndex = read("src/app/practice-studio/page.tsx");
  for (const src of [lessonPage, studioIndex]) {
    assert.ok(!src.includes("auth.getUser") && !src.includes("requireAuth") && !src.includes("getSession"),
      "Studio pages carry no auth gate — lessons are reachable signed-out");
  }
  for (const id of ["lesson-0-account-setup", "i-90-online", "i-90-paper", "i-765-online", "i-765-paper"]) {
    assert.ok(STUDIO_LESSONS.some((l) => l.id === id), `lesson ${id} exists`);
    assert.ok(doorSrc.includes(id), `the door offers ${id} as a free first taste`);
  }
  assert.ok(doorSrc.includes("no account, no email"), "the door states the free terms plainly");
});

check("no price figures and no eligibility claims in grader copy", () => {
  assert.ok(!libSrc.includes("$"), "the grader lib states no price — prices live in stripePrices only");
  for (const src of [libSrc, componentSrc, doorSrc]) {
    for (const banned of ["you are eligible", "not eligible", "guaranteed approval", "we guarantee", "you qualify.", "you qualify!"]) {
      assert.ok(!src.toLowerCase().includes(banned), `copy must not claim: ${banned}`);
    }
  }
  // The disclaimers must be PRESENT: the grader states, on the page,
  // that it does not decide eligibility — only USCIS does.
  const flat = (s: string) => s.replace(/\s+/g, " ");
  assert.ok(flat(componentSrc).includes("decide whether you qualify"), "the grader prints its not-an-eligibility-decision disclaimer");
  assert.ok(flat(doorSrc).includes("whether you qualify for a benefit"), "the door prints the same disclaimer");
  assert.ok(componentSrc.includes("LOCKED_PRICE_BY_KEY"), "the component reads prices from the locked lib");
  assert.ok(doorSrc.includes("LOCKED_PRICE_BY_KEY"), "the door reads prices from the locked lib");
});

check("discovery: sitemap, meta, footer, homepage, Studio, form pages", () => {
  assert.ok(PUBLIC_SITEMAP_PATHS.includes("/do-it-yourself"), "sitemap carries the door");
  assert.ok(PUBLIC_PAGE_META["/do-it-yourself"], "page meta exists for the door");
  const freeTools = SITE_FOOTER_COLUMNS.find((c) => c.heading === "Free tools");
  assert.ok(freeTools?.links.some((l) => l.href === "/do-it-yourself"), "footer Free tools links the door");
  assert.ok(read("src/app/page.tsx").includes("/do-it-yourself"), "homepage free-checks row links the door");
  assert.ok(read("src/app/practice-studio/page.tsx").includes("/do-it-yourself"), "Studio index links the door");
  const formPage = read("src/app/forms/[code]/page.tsx");
  assert.ok(formPage.includes("/do-it-yourself?form="), "form pages link the door with the form preselected");
  for (const code of ["I-90", "I-765", "N-400", "I-130", "I-485", "I-589"]) {
    assert.ok(formPage.includes(`"${code}"`), `form page door covers ${code}`);
  }
});

check("one home only: the existing /diy flow is untouched", () => {
  assert.ok(existsSync(join(root, "src/app/do-it-yourself/page.tsx")), "the door exists at /do-it-yourself");
  assert.ok(read("src/app/diy/page.tsx").includes("Guided DIY filing flow"), "/diy remains the guided filing flow");
  assert.ok(!doorSrc.includes("DiyGuidedFlow"), "the door does not duplicate the /diy flow");
});

console.log(`smoke-diy-door: ${passed} checks passed`);
