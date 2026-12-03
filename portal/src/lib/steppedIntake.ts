// One-question-per-screen intake — pure flattening + per-step validation
// (Dec 3, 2026). Pure helpers (no Supabase, Stripe, or JSX) so the smoke
// test can import them directly in Node. Derived from the SAME schemas
// the engine already computes (schemasForSelectedForms) — never a second
// schema load, never a re-sort.
//
// Rules (from the design doc):
//  * Order is schema order, then section order, then field order.
//  * `note` fields are information, not questions: excluded from
//    numbering, carried as info cards on the next question (or trailing
//    on the last question of a section/form when nothing follows).
//  * `timeline_5yr` fields are one step each; the step embeds the
//    existing Timeline Builder UI (the engine renders it there).
//  * Registry fields have NO conditional mechanism (no showWhen), so
//    today the list is unconditional. Do not invent conditional logic.
//  * Validation reuses the engine's unfilledRequired predicate —
//    required + blank blocks advancing; optional never blocks.

import type {
  RegistryField,
  RegistryFormSchema,
} from "./dynamicIntakeSchemas";

export interface SteppedQuestion {
  /** field.name — stable, matches questionnaire_responses.question_key. */
  key: string;
  formCode: string;
  sectionId: string;
  sectionHeading: string;
  field: RegistryField;
  /** 0-based index in the flattened list. */
  index: number;
  /** The owning section's `note` (RegistrySection.note), shown once —
   *  on the FIRST question of that section — as an unnumbered info
   *  card. Sections without questions never own a step, so their note
   *  is covered by their note field instead (both note-only sections
   *  in the registry — I-485 admissibility, I-589 warning — carry
   *  their section note inside the note field text). */
  sectionNote?: string;
  /** Note-field texts that precede this question in its section
   *  ("Label: note text"), shown as unnumbered info cards above it. */
  precedingNotes: string[];
  /** Note-field texts after the last question of a section/form —
   *  shown below that question instead of being dropped. */
  trailingNotes: string[];
}

/** Flatten selected registry schemas into the ordered stepped list. */
export function flattenSteppedQuestions(
  schemas: RegistryFormSchema[]
): SteppedQuestion[] {
  const out: SteppedQuestion[] = [];
  for (const schema of schemas) {
    // Notes pending from a note-only section (e.g. I-589's opening
    // "Clerical prep only" warning section) carry into the NEXT
    // section's first question — they must never be dropped just
    // because no question has been emitted yet.
    let pendingNotes: string[] = [];
    for (const section of schema.sections) {
      let sectionNoteShown = false;
      for (const field of section.fields) {
        if (field.type === "note") {
          pendingNotes.push(
            field.note ? `${field.label}: ${field.note}` : field.label
          );
          continue;
        }
        const sectionNote =
          !sectionNoteShown && section.note ? section.note : undefined;
        sectionNoteShown = true;
        out.push({
          key: field.name,
          formCode: schema.formCode,
          sectionId: section.id,
          sectionHeading: section.heading,
          field,
          index: out.length,
          sectionNote,
          precedingNotes: pendingNotes,
          trailingNotes: [],
        });
        pendingNotes = [];
      }
      // Notes left over at the end of a section belong to the last
      // question rendered (shown below it), never dropped — but only
      // when a question exists yet; otherwise they stay pending for
      // the next section's first question (see above).
      if (pendingNotes.length > 0 && out.length > 0) {
        out[out.length - 1].trailingNotes.push(...pendingNotes);
        pendingNotes = [];
      }
    }
    // A form made only of notes would leave notes pending with no
    // question to carry them; no registry form is like that, and the
    // section-end flush above covers every real form.
  }
  return out;
}

/** Step index for a resume field name (diy_drafts.current_field_name).
 *  Unknown / null / absent field name -> 0 (start at the first
 *  question). Never returns an index past the end of the list. */
export function stepIndexForFieldName(
  questions: SteppedQuestion[],
  fieldName: string | null | undefined
): number {
  if (!fieldName || questions.length === 0) return 0;
  const idx = questions.findIndex((q) => q.key === fieldName);
  if (idx < 0) return 0;
  return Math.min(idx, questions.length - 1);
}

/** Minimal answer shape (same as the engine's AnswerValue). */
export interface StepAnswer {
  original: string;
  mapped: string;
}

export function stepAnswerPresent(answer: StepAnswer | undefined): boolean {
  return Boolean(answer && (answer.mapped.trim() || answer.original.trim()));
}

export interface StepCompleteOptions {
  /** Engine-level timeline gate (blockingGaps.length > 0). Timeline
   *  steps may not be advanced past while gaps block submission. */
  timelineBlocked: boolean;
}

/** Per-question "Next" validation — the same predicate the engine
 *  already uses for unfilledRequired (required + blank = blocked).
 *  Optional questions always advance (Next IS skip for optional
 *  questions — no separate Skip button). Note steps never block.
 *
 *  Sensitive-required tension (design §4.4): a required sensitive
 *  field (only passport in the registry) advances once answered IN
 *  THIS SESSION; the draft save strips it, so on resume the question
 *  is blank again and the submit gate (unfilledRequired, unchanged)
 *  still enforces it. This helper does NOT weaken that submit gate. */
export function currentStepIsComplete(
  question: SteppedQuestion,
  answers: Record<string, StepAnswer>,
  opts: StepCompleteOptions
): boolean {
  if (question.field.type === "note") return true; // never a step — defensive only
  if (question.field.type === "timeline_5yr") return !opts.timelineBlocked;
  if (!question.field.required) return true;
  return stepAnswerPresent(answers[question.key]);
}
