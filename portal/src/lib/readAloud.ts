// Audio read-aloud for the intake engine (Dec 3, 2026) — Web Speech API
// (speechSynthesis) only. No audio is recorded, stored, or sent anywhere;
// no provider, no audio files, no cost. Pure helpers (no Supabase,
// Stripe, or JSX) so the smoke test can import them directly in Node.
//
// Honesty rules (locked):
//  * Intake questions are ENGLISH-ONLY in the schemas (RegistryField has
//    no translations field; translate.ts always returns not_configured).
//    Read-aloud reads the real English question text. The speechSynthesis
//    `lang` tag changes pronunciation, never wording — never present a
//    machine-translated question as verified.
//  * KREYÒL: no standard speechSynthesis voice exists for Haitian Creole
//    on ordinary devices. A BCP 47 tag ("ht-HT") is NOT a voice. Never
//    claim a Kreyòl voice exists; fall back to the closest available
//    voice, show the full question text on screen, and say so.
//  * NEVER speak an answer value, and never speak a sensitive value
//    (SSN / A-Number / passport / green-card number). buildSpeakText
//    takes NO answer value at all — it cannot leak one by construction.

import type { LanguageCode } from "./i18n";
import type { RegistryField } from "./dynamicIntakeSchemas";

/** LanguageCode -> speechSynthesis BCP 47 lang tag. Values follow the
 *  static-site LANGLOCALE precedent (static-site/index.html). Spanish
 *  uses es-ES to match that precedent; es-US may pronounce
 *  Latin-American Spanish more familiarly — that choice is UNVERIFIED,
 *  neither is claimed "correct". */
export const SPEECH_LANG_TAG: Record<LanguageCode, string> = {
  en: "en-US",
  es: "es-ES",
  ht: "ht-HT", // BCP 47 tag for Haitian Creole. A tag is NOT a voice — see §3.3 of the design.
  fr: "fr-FR",
  pt: "pt-BR",
  zh: "zh-CN",
  ar: "ar-SA",
};

/** Same capability check as interviewSimulator.ts readAloudSupported()
 *  (kept local here so this layer does not depend on the simulator file,
 *  which the stay-and-return coordinator may edit). Pure, no I/O. */
export function readAloudSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "speechSynthesis" in window &&
    typeof window.speechSynthesis?.speak === "function"
  );
}

/** Note shown next to the read-aloud controls (pattern from
 *  interviewSimulator.ts readAloudNote, adapted to intake steps). */
export const INTAKE_READ_ALOUD_NOTE =
  "Read aloud: your browser reads the question out loud (built-in speech). No audio is recorded or stored.";

/** Honest Kreyòl fallback copy. Never label the fallback as a
 *  "Kreyòl voice". */
export const NO_KREYOL_VOICE_NOTE =
  "No Kreyòl voice on this device — reading in English. The question is shown below in English. Translation pending — shown in English.";

/** Copy shown when the browser offers no built-in speech at all
 *  (pattern from interview-simulator/page.tsx). */
export const READ_ALOUD_UNSUPPORTED_NOTE =
  "Your browser does not offer built-in speech, so the Read aloud buttons are hidden.";

/** Minimal voice shape (subset of SpeechSynthesisVoice) so the
 *  resolution logic is pure and unit-testable with fake voice lists. */
export interface SpeechVoiceLike {
  lang: string;
  name?: string;
  default?: boolean;
}

export interface ResolvedVoice {
  /** The voice to use, or null when the list is empty. */
  voice: SpeechVoiceLike | null;
  /** True when a voice matching the requested language was found. */
  hasVoiceForLang: boolean;
  /** True when we fell back to the browser default / another voice. */
  fallbackUsed: boolean;
}

/** Voice selection: exact lang-tag match, then language-prefix match
 *  (any `es-*` for Spanish), then the browser default voice, then the
 *  first voice in the list. Never caches an empty list as "no voices"
 *  — the caller re-resolves after `voiceschanged` (see speakText). */
export function resolveVoice(
  voices: SpeechVoiceLike[],
  lang: LanguageCode
): ResolvedVoice {
  if (voices.length === 0) {
    return { voice: null, hasVoiceForLang: false, fallbackUsed: true };
  }
  const tag = SPEECH_LANG_TAG[lang];
  const exact = voices.find((v) => v.lang === tag);
  if (exact) return { voice: exact, hasVoiceForLang: true, fallbackUsed: false };
  const prefix = voices.find(
    (v) =>
      v.lang.toLowerCase() === lang ||
      v.lang.toLowerCase().startsWith(`${lang}-`)
  );
  if (prefix) return { voice: prefix, hasVoiceForLang: true, fallbackUsed: false };
  const def = voices.find((v) => v.default) ?? voices[0];
  return { voice: def, hasVoiceForLang: false, fallbackUsed: true };
}

/** True when the voice list contains any Haitian Creole voice. On a
 *  stock device this is false — that is the honest, expected result. */
export function hasKreyolVoice(voices: SpeechVoiceLike[]): boolean {
  return voices.some((v) => v.lang.toLowerCase().startsWith("ht"));
}

/** Text spoken for one field: label first, then help, then options
 *  (select / checkbox_group), then a required marker. For date/number
 *  fields the expected format is said in words. Sensitive fields speak
 *  label + help ONLY — the value is never passed in and never spoken.
 *  `note` fields speak their informational text; `timeline_5yr` steps
 *  speak the label + help and invite the client to use the Timeline
 *  Builder. No answer value is ever included. */
export function buildSpeakText(field: RegistryField): string {
  const parts: string[] = [field.label];
  if (field.help) parts.push(field.help);
  if (field.type === "select" || field.type === "checkbox_group") {
    const options = field.options ?? [];
    if (options.length > 0) {
      parts.push(
        field.type === "select"
          ? `Choose one of: ${options.join(", ")}.`
          : `Choose all that apply: ${options.join(", ")}.`
      );
    }
  }
  if (field.type === "date") parts.push("Answer with a date.");
  if (field.type === "number") parts.push("Answer with a number.");
  if (field.type === "note" && field.note) parts.push(field.note);
  if (field.type === "timeline_5yr") {
    parts.push("Use the 5-Year Timeline Builder on this step to add your addresses and jobs.");
  }
  if (field.required) parts.push("Required.");
  return parts.join(" ");
}

export interface SpeakOptions {
  /** Called when speaking ends or errors. */
  onDone?: () => void;
}

/** Speak text with the voice for `lang`. Cancels any in-progress speech
 *  first. Handles Chrome's async voices: if getVoices() is empty on
 *  first call, waits once for `voiceschanged` (up to 1s) before speaking.
 *  Browser-only — no-op (calls onDone) when speech is unsupported. */
export function speakText(
  text: string,
  lang: LanguageCode,
  opts: SpeakOptions = {}
): void {
  if (!readAloudSupported() || !text.trim()) {
    opts.onDone?.();
    return;
  }
  const synth = window.speechSynthesis;
  const speakNow = () => {
    synth.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = SPEECH_LANG_TAG[lang];
    const voices = synth.getVoices() as SpeechVoiceLike[];
    const resolved = resolveVoice(voices, lang);
    if (resolved.voice) {
      const match = synth
        .getVoices()
        .find((v) => v.name === resolved.voice?.name && v.lang === resolved.voice?.lang);
      if (match) utterance.voice = match;
    }
    utterance.onend = () => opts.onDone?.();
    utterance.onerror = () => opts.onDone?.();
    synth.speak(utterance);
  };
  if (synth.getVoices().length === 0) {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      speakNow();
    };
    const timer = window.setTimeout(finish, 1000);
    const onVoices = () => {
      window.clearTimeout(timer);
      synth.removeEventListener("voiceschanged", onVoices);
      finish();
    };
    synth.addEventListener("voiceschanged", onVoices);
  } else {
    speakNow();
  }
}

/** Stop any in-progress speech. Browser-only, safe to call anywhere. */
export function stopSpeaking(): void {
  if (readAloudSupported()) window.speechSynthesis.cancel();
}

// --- View-preference persistence (localStorage, per device) ---------------
// The mode is a per-device reading preference, NOT case data — so it
// lives in localStorage, not in diy_drafts (which has no view column
// and must not gain one for a display preference). Answers + resume
// position already persist server-side; on return the step index is
// derived from the draft's currentFieldName. Cross-device view sync is
// NOT promised: a different device gets the default (full view) and
// the answers + resume question still restore from the draft.

export interface IntakeViewPreference {
  stepped: boolean;
  readAloud: boolean;
  autoReadAloud: boolean;
  largePrint: boolean;
}

export const DEFAULT_INTAKE_VIEW_PREFERENCE: IntakeViewPreference = {
  stepped: false,
  readAloud: false,
  autoReadAloud: false,
  largePrint: false,
};

/** Storage key, scoped by case + form so a client doing I-130 stepped
 *  and N-400 full-view keeps both preferences. */
export function intakeViewKey(caseId: string, formCode: string): string {
  const form = formCode?.trim() ? formCode.trim() : "default";
  return `niptei-intake-view-${caseId}-${form}`;
}

/** Parse a stored preference; unknown/missing fields fall back to the
 *  defaults, never throw. */
export function parseIntakeViewPreference(raw: string | null): IntakeViewPreference {
  if (!raw) return { ...DEFAULT_INTAKE_VIEW_PREFERENCE };
  try {
    const parsed = JSON.parse(raw) as Partial<IntakeViewPreference>;
    return {
      stepped: parsed.stepped === true,
      readAloud: parsed.readAloud === true,
      autoReadAloud: parsed.autoReadAloud === true,
      largePrint: parsed.largePrint === true,
    };
  } catch {
    return { ...DEFAULT_INTAKE_VIEW_PREFERENCE };
  }
}
