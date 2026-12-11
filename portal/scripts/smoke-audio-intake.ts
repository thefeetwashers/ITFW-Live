// Smoke test: audio read-aloud + one-question-per-screen intake — run with:
//   npx -y tsx scripts/smoke-audio-intake.ts
// (tsx is NOT a project dependency; it is fetched on demand for this
// test only, as in scripts/smoke-diy-save-resume.ts.)
//
// FAKE DATA ONLY. No real Supabase, Stripe, or USCIS call is made; no
// browser is needed (speechSynthesis is absent in Node, which is itself
// asserted). Every decision is tested against the pure functions with
// fake answers. Nothing is charged, no account is created, no real key
// is used, no draft is saved to a real database.
//
// Proves (design doc §7.2):
//   1. flattenSteppedQuestions over all 15 registry schemas: order
//      equals schema/section/field order; count equals the full-field
//      count minus `note` fields (recomputed here, never hardcoded);
//      every key unique within a form; `note` fields absent from the
//      list but none dropped (each note lands in a precedingNotes or
//      trailingNotes card); section `note:` strings appear once, on
//      the first question of their section (note-only sections carry
//      theirs inside their note field); `timeline_5yr` fields present
//      each; every form with timeline validators has a timeline step.
//   2. Resume mapping: stepIndexForFieldName for the Nth field is N;
//      unknown/null field name -> 0; last field -> last index.
//   3. resumePositionFor unchanged: first unanswered answerable
//      required field; sensitive + timeline excluded.
//   4. Speech map: SPEECH_LANG_TAG has exactly the 7 LanguageCode
//      keys; `ht` maps to "ht-HT" AND voice resolution reports no ht
//      voice on a list with no `ht*` entry (fallback, not a voice).
//   5. readAloudSupported() is false with no speechSynthesis (Node).
//   6. Sensitive rule: buildSpeakText takes no answer value and its
//      output never contains one; sanitizeDraftAnswers still strips a
//      sensitive key a stepped answer would produce.
//   7. Large print: `.intake-large-print` rules exist in the portal
//      globals.css, scoped to the intake root only (no `body` rule,
//      no static-site rule), and the engine root applies the class.
//   8. Locked price count is 59 (flat model, Dec 10, 2026; method ladder, Dec 11, 2026).
//   9. View-preference persistence key round-trips per case + form.
//  10. Per-question validation: required + blank blocks Next,
//      optional + blank advances, timeline step blocked iff gaps block.
//  11. Scope guards: /intake/page.tsx mounts no engine (v1 untouched);
//      the old 4-form portal engine copy has no read-aloud code.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  ALL_REGISTRY_FORM_CODES,
  getRegistrySchema,
  requiredFieldsForSchemas,
  schemasForSelectedForms,
  timelineValidatorsForSchemas,
} from "../src/lib/dynamicIntakeSchemas";
import {
  flattenSteppedQuestions,
  stepIndexForFieldName,
  currentStepIsComplete,
} from "../src/lib/steppedIntake";
import {
  DEFAULT_INTAKE_VIEW_PREFERENCE,
  NO_KREYOL_VOICE_NOTE,
  SPEECH_LANG_TAG,
  buildSpeakText,
  hasKreyolVoice,
  intakeViewKey,
  parseIntakeViewPreference,
  readAloudSupported,
  resolveVoice,
} from "../src/lib/readAloud";
import { LANGUAGES } from "../src/lib/i18n";
import { sanitizeDraftAnswers } from "../src/lib/diyDrafts";
import {
  answerableRequiredFields,
  resumePositionFor,
} from "../src/lib/diyTransfer";
import { LOCKED_STRIPE_PRICE_COUNT } from "../src/lib/stripePrices";

// No live backends in this test.
process.env.NEXT_PUBLIC_SUPABASE_URL = "";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "";
process.env.SUPABASE_SERVICE_ROLE_KEY = "";
process.env.STRIPE_SECRET_KEY = "";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`ok ${passed} - ${name}`);
}

// --- 1. Flatten over all 15 registry schemas ---------------------------
const allSchemas = schemasForSelectedForms([...ALL_REGISTRY_FORM_CODES]);
check("15 registry schemas load in ALL_REGISTRY_FORM_CODES order", () => {
  assert.equal(allSchemas.length, 15);
  assert.deepEqual(
    allSchemas.map((s) => s.formCode),
    [...ALL_REGISTRY_FORM_CODES]
  );
});

const perFormCounts: Record<string, number> = {};
let totalSteps = 0;
for (const code of ALL_REGISTRY_FORM_CODES) {
  const schema = getRegistrySchema(code);
  assert.ok(schema, `schema exists for ${code}`);
  const flat = flattenSteppedQuestions([schema!]);
  const allFields = schema!.sections.flatMap((s) => s.fields);
  const nonNote = allFields.filter((f) => f.type !== "note");
  const notes = allFields.filter((f) => f.type === "note");
  const timelineFields = allFields.filter((f) => f.type === "timeline_5yr");
  perFormCounts[code] = flat.length;
  totalSteps += flat.length;
  check(`flatten ${code}: count = fields minus notes (${flat.length})`, () => {
    assert.equal(flat.length, nonNote.length);
  });
  check(`flatten ${code}: order = schema/section/field order`, () => {
    assert.deepEqual(
      flat.map((q) => q.key),
      nonNote.map((f) => f.name)
    );
    flat.forEach((q, i) => assert.equal(q.index, i));
  });
  check(`flatten ${code}: keys unique, no note fields in the list`, () => {
    assert.equal(new Set(flat.map((q) => q.key)).size, flat.length);
    assert.ok(flat.every((q) => q.field.type !== "note"));
  });
  check(`flatten ${code}: timeline steps present exactly once each`, () => {
    const steps = flat.filter((q) => q.field.type === "timeline_5yr");
    assert.equal(steps.length, timelineFields.length);
    assert.deepEqual(
      steps.map((q) => q.key).sort(),
      timelineFields.map((f) => f.name).sort()
    );
  });
  check(`flatten ${code}: no note dropped (preceding/trailing cards)`, () => {
    const carried = flat.flatMap((q) => [...q.precedingNotes, ...q.trailingNotes]);
    for (const n of notes) {
      const text = n.note ? `${n.label}: ${n.note}` : n.label;
      assert.ok(carried.includes(text), `note missing from cards: ${text}`);
    }
  });
  check(`flatten ${code}: section notes shown on the first question`, () => {
    for (const sec of schema!.sections) {
      if (!sec.note) continue;
      const secQuestions = flat.filter((q) => q.sectionId === sec.id);
      if (secQuestions.length > 0) {
        assert.equal(
          secQuestions[0].sectionNote,
          sec.note,
          `section ${sec.id} note missing from its first question`
        );
        assert.ok(
          secQuestions.slice(1).every((q) => q.sectionNote === undefined),
          `section ${sec.id} note repeated past its first question`
        );
      } else {
        // Note-only section: its section note must be carried inside
        // one of its own note fields (true for both such sections in
        // the registry: I-485 admissibility, I-589 warning).
        const noteTexts = sec.fields
          .filter((f) => f.type === "note")
          .map((f) => f.note ?? "");
        assert.ok(
          noteTexts.some((t) => t.includes(sec.note as string)),
          `note-only section ${sec.id}: section note carried nowhere`
        );
      }
    }
  });
  check(`flatten ${code}: timeline validators imply a timeline step`, () => {
    const kinds = timelineValidatorsForSchemas([schema!]);
    if (kinds.length > 0) {
      assert.ok(
        flat.some((q) => q.field.type === "timeline_5yr"),
        `${code} has timeline validators but no timeline step`
      );
    }
  });
}
check("flatten all 15 forms: total steps recomputed (not hardcoded)", () => {
  const combined = flattenSteppedQuestions(allSchemas);
  assert.equal(combined.length, totalSteps);
  assert.equal(
    combined.length,
    allSchemas
      .flatMap((s) => s.sections.flatMap((sec) => sec.fields))
      .filter((f) => f.type !== "note").length
  );
  console.log(`    per-form stepped counts: ${JSON.stringify(perFormCounts)}`);
  console.log(`    total stepped questions (all 15 forms): ${totalSteps}`);
});

// --- 2. Resume mapping ---------------------------------------------------
check("stepIndexForFieldName: Nth field -> N; unknown/null -> 0; last -> last", () => {
  const qs = flattenSteppedQuestions([getRegistrySchema("N-400")!]);
  assert.ok(qs.length > 2);
  assert.equal(stepIndexForFieldName(qs, qs[2].key), 2);
  assert.equal(stepIndexForFieldName(qs, qs[0].key), 0);
  assert.equal(
    stepIndexForFieldName(qs, qs[qs.length - 1].key),
    qs.length - 1
  );
  assert.equal(stepIndexForFieldName(qs, "no-such-field"), 0);
  assert.equal(stepIndexForFieldName(qs, null), 0);
  assert.equal(stepIndexForFieldName(qs, undefined), 0);
  assert.equal(stepIndexForFieldName([], qs[0].key), 0);
});

// --- 3. resumePositionFor unchanged ---------------------------------------
check("resumePositionFor: first unanswered answerable required field", () => {
  const pos = resumePositionFor("I-130", {});
  assert.ok(pos, "position exists for I-130 with no answers");
  const first = answerableRequiredFields("I-130")[0];
  assert.equal(pos!.fieldName, first.name);
  // Answering it moves the position to the next answerable required field.
  const pos2 = resumePositionFor("I-130", { [first.name]: "answered" });
  assert.ok(pos2 && pos2.fieldName !== first.name);
  // Sensitive + timeline fields are never the resume position.
  const sensitive = requiredFieldsForSchemas([getRegistrySchema("I-130")!])
    .map(({ field }) => field)
    .filter((f) => f.sensitive);
  for (const f of sensitive) {
    const p = resumePositionFor("I-130", {});
    assert.notEqual(p?.fieldName, f.name);
  }
});

// --- 4. Speech map + honest Kreyol fallback -------------------------------
check("SPEECH_LANG_TAG: exactly the 7 LanguageCode keys", () => {
  assert.deepEqual(Object.keys(SPEECH_LANG_TAG).sort(), [
    "ar",
    "en",
    "es",
    "fr",
    "ht",
    "pt",
    "zh",
  ]);
  assert.deepEqual(
    LANGUAGES.map((l) => l.code).sort(),
    Object.keys(SPEECH_LANG_TAG).sort()
  );
  assert.equal(SPEECH_LANG_TAG.en, "en-US");
  assert.equal(SPEECH_LANG_TAG.es, "es-ES");
  assert.equal(SPEECH_LANG_TAG.ht, "ht-HT");
  assert.equal(SPEECH_LANG_TAG.fr, "fr-FR");
  assert.equal(SPEECH_LANG_TAG.pt, "pt-BR");
  assert.equal(SPEECH_LANG_TAG.zh, "zh-CN");
  assert.equal(SPEECH_LANG_TAG.ar, "ar-SA");
});
check("Kreyol: no ht voice on a stock voice list -> fallback, not a voice", () => {
  const stockVoices = [
    { lang: "en-US", name: "English", default: true },
    { lang: "es-ES", name: "Spanish" },
  ];
  assert.equal(hasKreyolVoice(stockVoices), false);
  const resolved = resolveVoice(stockVoices, "ht");
  assert.equal(resolved.hasVoiceForLang, false);
  assert.equal(resolved.fallbackUsed, true);
  assert.ok(resolved.voice, "a fallback voice is still returned");
  assert.equal(hasKreyolVoice([{ lang: "ht-HT", name: "Kreyol" }]), true);
  assert.equal(resolveVoice(stockVoices, "es").hasVoiceForLang, true);
  assert.ok(
    NO_KREYOL_VOICE_NOTE.includes("No Kreyòl voice on this device"),
    "fallback copy never labels the fallback a Kreyol voice"
  );
  assert.ok(
    !NO_KREYOL_VOICE_NOTE.toLowerCase().includes("kreyòl voice on this device — reading in kreyòl"),
    "fallback copy does not claim a Kreyol voice"
  );
});

// --- 5. readAloudSupported false without a browser -------------------------
check("readAloudSupported() is false in Node (no speechSynthesis)", () => {
  assert.equal(readAloudSupported(), false);
});

// --- 6. Sensitive rule ------------------------------------------------------
check("buildSpeakText never includes an answer value (takes no value)", () => {
  const i130 = getRegistrySchema("I-130")!;
  const ssn = i130.sections
    .flatMap((s) => s.fields)
    .find((f) => f.sensitive === true);
  assert.ok(ssn, "I-130 has a sensitive field");
  const spoken = buildSpeakText(ssn!);
  assert.ok(spoken.includes(ssn!.label));
  assert.ok(!spoken.includes("123-45-6789"), "dummy SSN value is absent");
  assert.ok(!spoken.includes("A123456789"), "dummy A-Number value is absent");
  // A select field speaks its options; a date field says the format.
  const select = i130.sections
    .flatMap((s) => s.fields)
    .find((f) => f.type === "select");
  assert.ok(select && buildSpeakText(select).includes("Choose one of:"));
  const date = i130.sections
    .flatMap((s) => s.fields)
    .find((f) => f.type === "date");
  if (date) assert.ok(buildSpeakText(date).includes("Answer with a date."));
});
check("sanitizeDraftAnswers still strips a sensitive stepped key", () => {
  const out = sanitizeDraftAnswers({
    i130_petitioner_ssn: "123-45-6789",
    i130_petitioner_address: "123 Main St",
  });
  assert.ok(!("i130_petitioner_ssn" in out.answers));
  assert.ok(out.strippedKeys.includes("i130_petitioner_ssn"));
  assert.equal(out.answers["i130_petitioner_address"], "123 Main St");
});

// --- 7. Large print ---------------------------------------------------------
check("large-print class exists in portal globals.css, scoped, portal-only", () => {
  const css = readFileSync(
    join(__dirname, "..", "src", "app", "globals.css"),
    "utf8"
  );
  assert.ok(css.includes(".intake-large-print"), "class present");
  assert.ok(css.includes("font-size: 1.25rem"), "root size present");
  assert.ok(!css.includes("body.intake-large-print"), "no body-level rule");
  assert.ok(!css.toLowerCase().includes("static-site"), "no static-site rule");
  const engine = readFileSync(
    join(__dirname, "..", "src", "components", "DynamicFormIntakeEngine.tsx"),
    "utf8"
  );
  assert.ok(
    engine.includes('intake-large-print'),
    "engine root applies the class"
  );
});

// --- 8. Locked price count ---------------------------------------------------
check("LOCKED_STRIPE_PRICE_COUNT is 59 (flat model + method ladder)", () => {
  assert.equal(LOCKED_STRIPE_PRICE_COUNT, 59);
});

// --- 9. View-preference persistence ------------------------------------------
check("intake view key + parse round-trip (per case + form)", () => {
  const caseId = "11111111-2222-3333-4444-555555555555";
  assert.equal(
    intakeViewKey(caseId, "N-400"),
    `niptei-intake-view-${caseId}-N-400`
  );
  assert.equal(
    intakeViewKey(caseId, ""),
    `niptei-intake-view-${caseId}-default`
  );
  const pref = {
    stepped: true,
    readAloud: true,
    autoReadAloud: false,
    largePrint: true,
  };
  assert.deepEqual(parseIntakeViewPreference(JSON.stringify(pref)), pref);
  assert.deepEqual(
    parseIntakeViewPreference(null),
    DEFAULT_INTAKE_VIEW_PREFERENCE
  );
  assert.deepEqual(
    parseIntakeViewPreference("not-json{{{"),
    DEFAULT_INTAKE_VIEW_PREFERENCE
  );
  assert.deepEqual(parseIntakeViewPreference("{}"), {
    ...DEFAULT_INTAKE_VIEW_PREFERENCE,
  });
});

// --- 10. Per-question validation ----------------------------------------------
check("currentStepIsComplete: required blank blocks, optional advances", () => {
  const qs = flattenSteppedQuestions([getRegistrySchema("N-400")!]);
  const required = qs.find((q) => q.field.required);
  const optional = qs.find((q) => !q.field.required);
  assert.ok(required && optional, "N-400 has required + optional steps");
  assert.equal(
    currentStepIsComplete(required!, {}, { timelineBlocked: false }),
    false
  );
  assert.equal(
    currentStepIsComplete(
      required!,
      { [required!.key]: { original: "an answer", mapped: "" } },
      { timelineBlocked: false }
    ),
    true
  );
  assert.equal(
    currentStepIsComplete(optional!, {}, { timelineBlocked: false }),
    true
  );
  const timelineStep = flattenSteppedQuestions([
    getRegistrySchema("I-130")!,
  ]).find((q) => q.field.type === "timeline_5yr");
  if (timelineStep) {
    assert.equal(
      currentStepIsComplete(timelineStep, {}, { timelineBlocked: true }),
      false
    );
    assert.equal(
      currentStepIsComplete(timelineStep, {}, { timelineBlocked: false }),
      true
    );
  }
});

// --- 11. Scope guards ----------------------------------------------------------
check("engine has the stepped branch + controls; /intake untouched in v1", () => {
  const engine = readFileSync(
    join(__dirname, "..", "src", "components", "DynamicFormIntakeEngine.tsx"),
    "utf8"
  );
  for (const marker of [
    "renderSteppedCard",
    "One question at a time",
    "Hear this question",
    "Hear it again",
    "Review my answers",
    "renderTimelineSection",
    "intake-save-generate",
    "NO_KREYOL_VOICE_NOTE",
    "niptei-intake-view-",
  ]) {
    assert.ok(engine.includes(marker), `engine contains ${marker}`);
  }
  const intake = readFileSync(
    join(__dirname, "..", "src", "app", "intake", "page.tsx"),
    "utf8"
  );
  assert.ok(
    !intake.includes("DynamicFormIntakeEngine"),
    "/intake/page.tsx mounts no engine in v1"
  );
  const portalCopy = readFileSync(
    join(
      __dirname,
      "..",
      "src",
      "components",
      "portal",
      "DynamicFormIntakeEngine.tsx"
    ),
    "utf8"
  );
  assert.ok(
    !portalCopy.includes("readAloud") && !portalCopy.includes("stepped"),
    "old 4-form portal engine copy untouched by this layer"
  );
});

console.log(`\nsmoke-audio-intake: ${passed} checks passed.`);
