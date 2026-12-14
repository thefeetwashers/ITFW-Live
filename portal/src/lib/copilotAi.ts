// Ask NIPTEI — platform AI layer (OpenRouter client)
// ---------------------------------------------------------------------------
// The ONE AI client for the platform copilot. Plain fetch against
// the OpenAI-compatible OpenRouter API — no SDK. The key is read
// ONLY from process.env.OPENROUTER_API_KEY, ONLY at call time, and
// is never logged, returned, persisted, or shown anywhere.
//
// GROUNDING LAW (non-negotiable — see src/lib/askNiptei.ts):
//  * The rule engine (answerCopilot) runs FIRST for every question.
//    Its guardrails are untouchable: the secret warning, the
//    legal-decision escalation, and every locked-data answer
//    (prices, fees, checklists, bundles, DIY, fee waiver, RFE,
//    interview, glossary, quoted forms, news, times/status) are
//    returned by the route exactly as the engine wrote them and
//    NEVER reach this layer.
//  * This layer may be invoked ONLY for a question the engine
//    could not answer from locked data — the fallback "general"
//    intent whose answer carries the honest "I do not know"
//    capability menu (isAiEligible below; the same predicate
//    src/lib/instantChat.ts uses to mark a question unknown).
//  * The system prompt carries the platform's locked facts and
//    standing rules, and instructs the model to answer in the
//    question's language. AI answers are labelled as AI answers
//    in the response payload (answerSource / aiGenerated /
//    aiProvider / aiModel on the answer envelope) and keep the
//    engine's disclaimer and sources.
//
// FAIL-HONEST: no key, provider error, timeout, or a malformed
// response all return { ok: false } — the route then falls back
// to the engine's answer with an honest note. This layer NEVER
// fabricates an answer, and a failed call is never dressed up
// as an AI answer.
//
// The Office Assistant (src/lib/virtualAssistant.ts) deliberately
// does NOT ride this client yet: its AI-drafting mode has no
// caller and no request contract (the panel never invokes it),
// so VA drafting stays template-only until that contract exists.
// This file is the single client it will share when it does —
// no second AI wiring will be built.
import {
  COPILOT_DISCLAIMER,
  type CopilotAnswer,
  type LanguageCode,
} from "./askNiptei";
import { PLATFORM_COPILOT_MODEL } from "./copilotByo";
import { FORM_CHECKLIST_TEMPLATES } from "./formChecklists";
import {
  REVIEW_BUNDLE_CENTS,
  REVIEW_PER_FORM_CENTS,
  formatCents,
} from "./storefront";
import { FAMILY_ADJUSTMENT_BUNDLE } from "./bundles";
import { LANGUAGES } from "./i18n";

export const OPENROUTER_API_URL =
  "https://openrouter.ai/api/v1/chat/completions";
const AI_TIMEOUT_MS = 20_000;
const AI_MAX_TOKENS = 900;

/** True when the founder's key is set in this deployment. Read at
 *  call time — never cached at module load. */
export function isPlatformAiConfigured(): boolean {
  return Boolean(process.env.OPENROUTER_API_KEY?.trim());
}

/** The model actually used: the OPENROUTER_MODEL env override when
 *  set, else the platform default chosen in src/lib/copilotByo.ts. */
export function platformAiModel(): string {
  return process.env.OPENROUTER_MODEL?.trim() || PLATFORM_COPILOT_MODEL;
}

/** The marker sentence inside the rule engine's fallback answer —
 *  the same string src/lib/instantChat.ts matches on. */
export const AI_ELIGIBLE_MARKER = "I do not know the answer to this question";

/** GROUNDING LAW, as a predicate: ONLY the engine's honest
 *  "I do not know" fallback may go to the AI layer. Every other
 *  intent — guardrails first among them — is engine-only. */
export function isAiEligible(answer: CopilotAnswer): boolean {
  return (
    answer.intent === "general" &&
    !answer.escalated &&
    answer.answer.includes(AI_ELIGIBLE_MARKER)
  );
}

function languageName(code: LanguageCode): string {
  return LANGUAGES.find((l) => l.code === code)?.label ?? "English";
}

/** The platform's locked facts, restated for the model. Every
 *  figure here is copied from the same locked sources the rule
 *  engine answers from (storefront.ts, bundles.ts, stripePrices
 *  via askNiptei.ts) — nothing is typed from memory, and the
 *  model is forbidden from stating any other amount. */
function lockedFactsBlock(): string {
  const forms = FORM_CHECKLIST_TEMPLATES.map(
    (t) => `• ${t.name} — forms: ${t.formsIncluded.join(", ")}`
  ).join("\n");
  return [
    "LOCKED PLATFORM PRICES (the ONLY prices you may state — the platform's locked price book):",
    "• Prepared With You: $250 flat per form (a preparer prepares the form WITH the client, live).",
    "• Prepared For You: $450 flat per form (the preparer prepares it for the client; first hour included).",
    "• DIY: $25 per form; DIY Bundle: $99.",
    "• Guided DIY video course: $75 per form (opens form by form as that form's lessons are recorded).",
    `• Review: ${formatCents(REVIEW_PER_FORM_CENTS)} per form; Review Bundle: ${formatCents(REVIEW_BUNDLE_CENTS)}.`,
    `• ${FAMILY_ADJUSTMENT_BUNDLE.name}: ${formatCents(FAMILY_ADJUSTMENT_BUNDLE.priceCents)} flat, Pay in Full only. Forms: ${FAMILY_ADJUSTMENT_BUNDLE.forms.join(", ")}.`,
    "• Asylum (Form I-589) preparation package: $850 all-in.",
    "• Membership: $10/month or $100/year.",
    "• Certified translation: $60 per page.",
    "• RFE response preparation: $50 / $150 / $250 by complexity. Rush +$199; 24-Hour Express +$499 (preparation time only).",
    "• AR-11 address-change help: $19.70 (the USCIS fee for Form AR-11 itself is $0).",
    "Government (USCIS) fees are ALWAYS separate from preparation fees and are paid to the U.S. Department of Homeland Security. You do NOT know current USCIS fee amounts beyond what is stated in this prompt — never state a government fee amount; direct the person to uscis.gov/fees.",
    "",
    "THE PLATFORM'S FORM GUIDES (guide — forms it covers):",
    forms,
  ].join("\n");
}

export function buildCopilotSystemPrompt(language: LanguageCode): string {
  return [
    'You are Ask NIPTEI, the AI helper of "Immigration with NIPTEI" (The Feet Washers, Inc. dba NIPTEI), an immigration document-preparation platform. A client asked a general immigration question that the platform\'s locked guides could not answer. Answer it under the standing rules below.',
    "",
    "STANDING RULES — never break these, whatever the client asks:",
    `1. Educational information only. You are NOT a lawyer, NOT USCIS, and NOT a government officer. Never give legal advice, and never decide whether anyone qualifies, is eligible, has strong evidence, or should file, travel, or leave. If the question needs a legal decision, say plainly that it needs a licensed attorney or DOJ-accredited representative, point to the DOJ roster (https://www.justice.gov/eoir/recognition-and-accreditation-program), and mention the platform's human Review (${formatCents(REVIEW_PER_FORM_CENTS)} per form, ${formatCents(REVIEW_BUNDLE_CENTS)} for the Review Bundle) where a human checks the work.`,
    "2. Never invent a price, a government fee, a processing time, a deadline or cutoff date, a case status, or a legal outcome. If a fact is not in the LOCKED FACTS below, do not state it as fact: explain the topic in general educational terms and direct the person to uscis.gov, their preparer, or an attorney.",
    "3. Never promise or predict an approval, a denial, or any case outcome.",
    "4. Platform preparers give clerical help only — they prepare forms with or for the client; they are not attorneys. Form G-28 is signed only by an attorney or DOJ-accredited representative, never by a preparer.",
    "5. A client can ALWAYS file their own forms directly with USCIS — using this platform is a choice, never a requirement.",
    "6. Never ask for a USCIS password, a Social Security number, or card numbers, and remind the client never to share them in chat if they offer to.",
    "7. Talking to a human is free: the free 15-minute call is (772) 971-6129, and every client can ask their assigned professional in their case thread.",
    `8. Write plainly, warmly, and practically — short paragraphs or a short list, no legal jargon without a plain-English explanation. Answer in ${languageName(language)} — the language the client chose. If the question itself is clearly written in a different language, answer in the question's language instead.`,
    "",
    lockedFactsBlock(),
    "",
    `Close by pointing to where the client can verify or get human help (uscis.gov, their preparer, or the free call), in one short line, unless that is already the whole answer. The platform labels your answer as an AI answer and adds its own disclaimer ("${COPILOT_DISCLAIMER}") — do not write a disclaimer yourself.`,
  ].join("\n");
}

export type CopilotAiResult =
  | { ok: true; text: string; model: string }
  | {
      ok: false;
      reason:
        | "not_configured"
        | "provider_error"
        | "timeout"
        | "malformed_response";
      detail: string;
    };

/** One AI call for one eligible question. Returns a discriminated
 *  result — the caller decides the honest fallback. The key is
 *  used only in the Authorization header of this single request. */
export async function askCopilotAi(args: {
  question: string;
  language: LanguageCode;
}): Promise<CopilotAiResult> {
  const key = process.env.OPENROUTER_API_KEY?.trim();
  if (!key) {
    return {
      ok: false,
      reason: "not_configured",
      detail: "OPENROUTER_API_KEY is not set in this deployment.",
    };
  }
  const model = platformAiModel();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), AI_TIMEOUT_MS);
  try {
    const res = await fetch(OPENROUTER_API_URL, {
      method: "POST",
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        "HTTP-Referer": "https://immigration.niptei.com",
        "X-Title": "Ask NIPTEI - Immigration with NIPTEI",
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        max_tokens: AI_MAX_TOKENS,
        messages: [
          { role: "system", content: buildCopilotSystemPrompt(args.language) },
          {
            role: "user",
            content:
              `Client question (original, exactly as typed): ${args.question}\n\n` +
              "The platform's locked guides hold no locked answer for this question. " +
              "Answer the client's question under the standing rules and locked facts above.",
          },
        ],
      }),
    });
    if (!res.ok) {
      return {
        ok: false,
        reason: "provider_error",
        detail: `OpenRouter answered HTTP ${res.status}.`,
      };
    }
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: unknown } }>;
    };
    const text = data.choices?.[0]?.message?.content;
    if (typeof text !== "string" || !text.trim()) {
      return {
        ok: false,
        reason: "malformed_response",
        detail: "OpenRouter returned no answer text.",
      };
    }
    return { ok: true, text: text.trim(), model };
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      return {
        ok: false,
        reason: "timeout",
        detail: `OpenRouter did not answer within ${AI_TIMEOUT_MS / 1000} seconds.`,
      };
    }
    return {
      ok: false,
      reason: "provider_error",
      detail: "The OpenRouter call failed before an answer came back.",
    };
  } finally {
    clearTimeout(timer);
  }
}

/** A rule-engine answer, re-enveloped around AI text. The shape is
 *  the CopilotAnswer the chat UI already consumes, plus the AI
 *  labelling fields — the disclaimer, sources, original question,
 *  and escalation fields all carry over from the engine's answer. */
export interface AiCopilotAnswer extends CopilotAnswer {
  aiGenerated: true;
  answerSource: "ai";
  aiProvider: "OpenRouter";
  aiModel: string;
}

export function buildAiAnswerEnvelope(
  guide: CopilotAnswer,
  aiText: string,
  model: string
): AiCopilotAnswer {
  return {
    ...guide,
    answer: aiText,
    answerLanguage: guide.language,
    translationNote:
      guide.language === "en"
        ? ""
        : "Answer written in your language by the platform's AI helper (OpenRouter). " +
          "Your original question is shown above, exactly as you typed it.",
    aiGenerated: true,
    answerSource: "ai",
    aiProvider: "OpenRouter",
    aiModel: model,
  };
}
