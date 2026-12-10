// Smoke test for interview reminders (Addendum 2, item F — Dec 10, 2026).
// src/lib/interviewReminders.ts — generation only, no sends.
//
// Run with: npx -y tsx scripts/smoke-interview-reminders.ts
//
// Asserts:
//   1. Schedule: exactly 3 points (7d before, 2d before, morning-of at
//      08:00 local), in order, every sendAt strictly before the
//      appointment; a morning-of point at/after an early appointment
//      is dropped, never moved after it.
//   2. Trilingual payload completeness: en/es/ht each carry date/time,
//      location, every bring-list item, and the education line
//      (English verbatim in EN; its ES/HT translations in ES/HT).
//   3. Unknown language falls back to English.
//   4. Referral helper: true for each legal-problem signal (alone or
//      mixed with unknown strings), false for none / empty / unknown
//      only / null / undefined; PRACTICE_REFERRAL_NOTE names the
//      attorney / DOJ door.
import assert from "node:assert";

import {
  PRACTICE_EDUCATION_LINE,
  PRACTICE_EDUCATION_LINE_ES,
  PRACTICE_EDUCATION_LINE_HT,
  PRACTICE_REFERRAL_NOTE,
  LEGAL_PROBLEM_SIGNALS,
  buildInterviewReminderSchedule,
  shouldReferToAttorney,
} from "../src/lib/interviewReminders";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`ok ${passed} - ${name}`);
}

const BRING = ["Interview notice", "Passport", "Birth certificate — Maria Santos"];
const APPT = {
  dateTime: "2026-04-15T14:30:00",
  location: "USCIS Field Office, Example City",
  type: "uscis-interview" as const,
};
const apptMs = new Date(APPT.dateTime).getTime();

// 1. Schedule timing
check("schedule has exactly 3 points in order, all before the appointment", () => {
  const s = buildInterviewReminderSchedule({ appointment: APPT, language: "en", bringList: BRING });
  assert.equal(s.length, 3);
  assert.deepEqual(
    s.map((r) => r.kind),
    ["seven_days_before", "two_days_before", "morning_of"]
  );
  for (const r of s) assert.ok(new Date(r.sendAt).getTime() < apptMs, `${r.kind} must be before the appointment`);
  assert.ok(new Date(s[0].sendAt).getTime() < new Date(s[1].sendAt).getTime());
  assert.ok(new Date(s[1].sendAt).getTime() < new Date(s[2].sendAt).getTime());
  // 7d / 2d points keep the appointment time of day.
  assert.equal(new Date(s[0].sendAt).getDate(), 8);
  assert.equal(new Date(s[1].sendAt).getDate(), 13);
  // Morning-of is 08:00 local on the appointment day.
  const morning = new Date(s[2].sendAt);
  assert.equal(morning.getDate(), 15);
  assert.equal(morning.getHours(), 8);
  assert.equal(morning.getMinutes(), 0);
});

check("morning-of at/after an early appointment is dropped, not moved", () => {
  const early = { ...APPT, dateTime: "2026-04-15T07:00:00" };
  const s = buildInterviewReminderSchedule({ appointment: early, language: "en", bringList: BRING });
  assert.equal(s.length, 2);
  assert.ok(s.every((r) => r.kind !== "morning_of"));
  assert.ok(s.every((r) => new Date(r.sendAt).getTime() < new Date(early.dateTime).getTime()));
});

check("custom morning hour is honoured; invalid appointment yields no schedule", () => {
  const s = buildInterviewReminderSchedule({ appointment: APPT, language: "en", bringList: BRING, morningHourLocal: 7 });
  assert.equal(new Date(s[2].sendAt).getHours(), 7);
  assert.deepEqual(
    buildInterviewReminderSchedule({ appointment: { ...APPT, dateTime: "not-a-date" }, bringList: BRING }),
    []
  );
});

// 2. Trilingual payload completeness
const EDUCATION: Record<string, string> = {
  en: PRACTICE_EDUCATION_LINE,
  es: PRACTICE_EDUCATION_LINE_ES,
  ht: PRACTICE_EDUCATION_LINE_HT,
};
for (const lang of ["en", "es", "ht"] as const) {
  check(`${lang} payloads carry date/time, location, bring-list and education line`, () => {
    const s = buildInterviewReminderSchedule({ appointment: APPT, language: lang, bringList: BRING });
    assert.equal(s.length, 3);
    for (const r of s) {
      assert.equal(r.language, lang);
      assert.ok(r.subject.length > 0);
      assert.ok(r.body.includes(APPT.location), "location missing");
      assert.ok(r.body.includes("2026"), "date/time missing");
      for (const item of BRING) {
        assert.ok(r.body.includes(item), `bring item missing: ${item}`);
        assert.ok(r.bringList.includes(item));
      }
      assert.ok(r.body.includes(EDUCATION[lang]), "education line missing");
    }
  });
}

check("EN education line is verbatim the locked sentence", () => {
  assert.equal(
    PRACTICE_EDUCATION_LINE,
    "Practice in your portal can help you feel ready — no one can promise an outcome."
  );
});

// 3. Fallback
check("unknown language falls back to English", () => {
  const s = buildInterviewReminderSchedule({ appointment: APPT, language: "fr", bringList: BRING });
  assert.ok(s.every((r) => r.language === "en"));
  assert.ok(s[0].body.includes(PRACTICE_EDUCATION_LINE));
});

// 4. Referral helper
check("shouldReferToAttorney is true for every legal-problem signal", () => {
  assert.equal(LEGAL_PROBLEM_SIGNALS.length, 5);
  for (const signal of LEGAL_PROBLEM_SIGNALS) {
    assert.equal(shouldReferToAttorney([signal]), true, signal);
  }
  assert.equal(shouldReferToAttorney(["nervous", "criminal_history"]), true);
});

check("shouldReferToAttorney is false for no / unknown signals", () => {
  assert.equal(shouldReferToAttorney([]), false);
  assert.equal(shouldReferToAttorney(["nervous", "first_interview"]), false);
  assert.equal(shouldReferToAttorney(null), false);
  assert.equal(shouldReferToAttorney(undefined), false);
});

check("PRACTICE_REFERRAL_NOTE routes to attorney / DOJ, not coaching", () => {
  assert.ok(PRACTICE_REFERRAL_NOTE.includes("attorney"));
  assert.ok(PRACTICE_REFERRAL_NOTE.includes("DOJ-accredited"));
});

console.log(`\nAll ${passed} interview-reminder checks passed.`);
