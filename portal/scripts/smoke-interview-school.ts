// Smoke test for Interview School tracks (Dec 11, 2026).
// src/lib/interviewSchool.ts — content library only, no sends.
//
// Run with: npx -y tsx scripts/smoke-interview-school.ts
//
// Asserts:
//   1. Exactly 5 tracks, in the expected order, each with a bring
//      guide, officer focus, how-it-works and after-interview copy.
//   2. Every track has >= 3 video lesson slots, ALL status
//      "recording" with NO videoUrl (nothing is recorded yet), and
//      the honest line is the locked sentence.
//   3. K-1 bank >= 10 and asylum bank >= 7 questions, all kind
//      "practice", all carrying the practice source label
//      ("NOT official" in the source basedOn text).
//   4. Both new bring guides (K-1, asylum) are non-empty.
//   5. trackForCase mapping for representative form sets.
//   6. personalPracticePrompts: non-empty for I-485, every prompt
//      points at the client's own filed answers, and no prompt
//      invents facts (no year numbers, no invented names).
//   7. Required honest copy: asylum track states the interpreter
//      rule, consular track explains administrative processing,
//      green-card track carries the Stokes note and the
//      "no official list" label.
import assert from "node:assert";

import {
  ASYLUM_QUESTIONS,
  INTERVIEW_TRACKS,
  K1_QUESTIONS,
  VIDEO_LESSONS_HONEST_LINE,
  WHAT_TO_BRING_ASYLUM,
  WHAT_TO_BRING_K1,
  personalPracticePrompts,
  trackForCase,
} from "../src/lib/interviewSchool";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`ok ${passed} - ${name}`);
}

function track(id: string) {
  const t = INTERVIEW_TRACKS.find((x) => x.id === id);
  assert.ok(t, `track missing: ${id}`);
  return t;
}

function trackText(id: string): string {
  return JSON.stringify(track(id)).toLowerCase();
}

// 1. Tracks
check("exactly 5 tracks in the expected order, fully populated", () => {
  assert.equal(INTERVIEW_TRACKS.length, 5);
  assert.deepEqual(
    INTERVIEW_TRACKS.map((t) => t.id),
    ["green-card", "n400", "consular", "k1", "asylum"]
  );
  for (const t of INTERVIEW_TRACKS) {
    assert.ok(t.title.length > 0, t.id);
    assert.ok(t.shortLabel.length > 0, t.id);
    assert.ok(t.howItWorks.length >= 3, t.id);
    assert.ok(t.officerFocus.length >= 3, t.id);
    assert.ok(t.afterInterview.length >= 2, t.id);
    assert.ok(t.bankIds.length >= 1, t.id);
    assert.ok(t.bringGuide.items.length > 0, t.id);
    assert.ok(t.bringGuide.checkFirst.length > 0, t.id);
    for (const section of [...t.howItWorks, ...t.afterInterview]) {
      assert.ok(section.heading.length > 0 && section.body.length > 0, t.id);
    }
  }
});

check("track bankIds are the expected banks", () => {
  assert.deepEqual(track("green-card").bankIds, ["i485"]);
  assert.deepEqual(track("n400").bankIds, ["n400-personal"]);
  assert.deepEqual(track("consular").bankIds, ["consular"]);
  assert.deepEqual(track("k1").bankIds, ["k1", "consular"]);
  assert.deepEqual(track("asylum").bankIds, ["asylum"]);
});

check("k1 and asylum tracks use the new bring guides; other tracks reuse interviewPrep guides", () => {
  assert.equal(track("k1").bringGuide, WHAT_TO_BRING_K1);
  assert.equal(track("asylum").bringGuide, WHAT_TO_BRING_ASYLUM);
  assert.equal(track("green-card").bringGuide.interviewType, "I-485 adjustment of status");
  assert.equal(track("n400").bringGuide.interviewType, "N-400 naturalization");
  assert.equal(track("consular").bringGuide.interviewType, "Consular (immigrant visa)");
});

// 2. Video lessons — honestly "recording", never watchable
check("every track has >= 3 video slots, all recording with no videoUrl", () => {
  for (const t of INTERVIEW_TRACKS) {
    assert.ok(t.videoLessons.length >= 3, t.id);
    t.videoLessons.forEach((slot, i) => {
      assert.equal(slot.trackId, t.id);
      assert.equal(slot.order, i + 1);
      assert.equal(slot.status, "recording", `${t.id}/${slot.id}`);
      assert.equal(slot.videoUrl, undefined, `${t.id}/${slot.id} must not carry a videoUrl`);
      assert.ok(slot.title.length > 0);
    });
  }
});

check("VIDEO_LESSONS_HONEST_LINE is the locked sentence", () => {
  assert.equal(
    VIDEO_LESSONS_HONEST_LINE,
    "Video lessons are being recorded — your practice questions and checklists are open now."
  );
});

// 3. New practice banks
check("K-1 bank: >= 10 questions, all practice with the practice source label", () => {
  assert.ok(K1_QUESTIONS.length >= 10, `got ${K1_QUESTIONS.length}`);
  for (const q of K1_QUESTIONS) {
    assert.equal(q.bankId, "k1", q.id);
    assert.equal(q.kind, "practice", q.id);
    assert.ok(q.source.label.length > 0, q.id);
    assert.ok(q.source.url.startsWith("https://"), q.id);
    assert.ok(q.source.basedOn.includes("NOT official"), `${q.id} missing practice label`);
    assert.ok(q.answerNote && q.answerNote.length > 0, q.id);
  }
});

check("asylum bank: >= 7 questions, all practice with the practice source label", () => {
  assert.ok(ASYLUM_QUESTIONS.length >= 7, `got ${ASYLUM_QUESTIONS.length}`);
  for (const q of ASYLUM_QUESTIONS) {
    assert.equal(q.bankId, "asylum", q.id);
    assert.equal(q.kind, "practice", q.id);
    assert.ok(q.source.basedOn.includes("NOT official"), `${q.id} missing practice label`);
    assert.ok(q.answerNote && q.answerNote.length > 0, q.id);
  }
});

check("asylum questions practise consistency with the client's OWN filed statement only", () => {
  const text = JSON.stringify(ASYLUM_QUESTIONS).toLowerCase();
  assert.ok(text.includes("your own statement"));
  assert.ok(text.includes("do not remember") || text.includes("don't remember") || text.includes("not remember"));
  assert.ok(text.includes("never invent") || text.includes("do not add"));
});

// 4. New bring guides
check("both new bring guides are non-empty with checkFirst guidance", () => {
  for (const guide of [WHAT_TO_BRING_K1, WHAT_TO_BRING_ASYLUM]) {
    assert.ok(guide.items.length >= 5);
    assert.ok(guide.checkFirst.length > 0);
    assert.ok(guide.source.basedOn.includes("NOT official"));
    for (const item of guide.items) assert.ok(item.item.length > 0 && item.why.length > 0);
  }
  const k1Items = WHAT_TO_BRING_K1.items.map((i) => i.item.toLowerCase()).join(" ");
  for (const needle of ["passport", "ds-160", "appointment letter", "medical exam", "i-134", "relationship evidence", "translations", "photos"]) {
    assert.ok(k1Items.includes(needle), `K-1 guide missing: ${needle}`);
  }
  const asylumItems = WHAT_TO_BRING_ASYLUM.items.map((i) => i.item.toLowerCase()).join(" ");
  for (const needle of ["interview notice", "interpreter", "i-589", "identity"]) {
    assert.ok(asylumItems.includes(needle), `asylum guide missing: ${needle}`);
  }
  assert.ok(asylumItems.includes("does not provide"), "asylum guide must state USCIS does not provide an interpreter");
});

// 5. trackForCase
check("trackForCase maps representative form sets", () => {
  assert.equal(trackForCase(["I-589"]), "asylum");
  assert.equal(trackForCase(["I-129F", "DS-160"]), "k1");
  assert.equal(trackForCase(["I-130", "I-485"]), "green-card");
  assert.equal(trackForCase(["N-400"]), "n400");
  assert.equal(trackForCase(["I-130", "DS-260"]), "consular");
  assert.equal(trackForCase(["I-90"]), null);
});

check("trackForCase is case-insensitive, tolerates spaces, and honours priority order", () => {
  assert.equal(trackForCase([" i-589 "]), "asylum");
  assert.equal(trackForCase(["n-400"]), "n400");
  assert.equal(trackForCase(["I - 129F", "DS-260"]), "k1");
  assert.equal(trackForCase(["DS-260", "I-485"]), "green-card");
  assert.equal(trackForCase(["I-485", "I-589"]), "asylum");
  assert.equal(trackForCase([]), null);
});

// 6. Personal practice prompts
check("personalPracticePrompts(['I-485']) is non-empty and points at the client's own filed answers", () => {
  const prompts = personalPracticePrompts(["I-485"]);
  assert.ok(prompts.length >= 2);
  for (const p of prompts) {
    assert.equal(p.formCode, "I-485");
    assert.ok(/your|filed/.test(p.prompt.toLowerCase()), p.prompt);
    assert.ok(p.why.length > 0);
  }
});

check("no personal prompt invents client facts (no years, no invented names)", () => {
  const all = personalPracticePrompts(["I-130", "I-485", "N-400", "DS-260", "I-129F", "I-589"]);
  assert.ok(all.length >= 12, `got ${all.length}`);
  for (const p of all) {
    const text = `${p.prompt} ${p.why}`;
    assert.ok(!/\b(19|20)\d{2}\b/.test(text), `invented year in: ${text}`);
    assert.ok(!text.includes("Maria"), `invented name in: ${text}`);
  }
  assert.deepEqual(personalPracticePrompts(["I-90"]), []);
});

check("asylum personal prompts keep the protected-lane framing", () => {
  const prompts = personalPracticePrompts(["I-589"]);
  assert.ok(prompts.length >= 2);
  const text = JSON.stringify(prompts).toLowerCase();
  assert.ok(text.includes("your own"));
  assert.ok(text.includes("only"));
});

// 7. Required honest copy
check("asylum track copy states the interpreter rule prominently", () => {
  const text = trackText("asylum");
  assert.ok(text.includes("interpreter"));
  assert.ok(text.includes("does not provide"), "must state USCIS does not provide an interpreter");
  assert.ok(text.includes("bring your own"));
  assert.ok(text.includes("no new claims") || text.includes("no new legal claims"));
});

check("consular track contains the administrative processing explainer", () => {
  const text = trackText("consular");
  assert.ok(text.includes("administrative processing"));
  assert.ok(text.includes("221(g)"));
  assert.ok(text.includes("ceac"));
  assert.ok(text.includes("no timeline") || text.includes("no guaranteed date") || text.includes("cannot be promised") || text.includes("can be promised"));
});

check("green-card track contains the Stokes note and the 'no official list' label", () => {
  const text = trackText("green-card");
  assert.ok(text.includes("stokes"));
  assert.ok(text.includes("no official list"));
  assert.ok(text.includes("uscis publishes no official list"));
  assert.ok(text.includes("i-751"), "conditional-card I-751 note missing");
});

check("k1 track teaches the 90-day clock and the follow-on I-485", () => {
  const text = trackText("k1");
  assert.ok(text.includes("90 days"));
  assert.ok(text.includes("i-485"));
});

check("n400 track notes civics is wired separately and covers the English test parts", () => {
  const text = trackText("n400");
  assert.ok(text.includes("civics"));
  assert.ok(text.includes("separately"));
  assert.ok(text.includes("english"));
  assert.ok(text.includes("selective service"));
  assert.ok(text.includes("good moral character"));
});

console.log(`\nAll ${passed} interview-school checks passed.`);
