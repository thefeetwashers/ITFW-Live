// POST /api/ask-niptei — Ask NIPTEI Copilot.
// GET  /api/ask-niptei — AI configuration status.
//
// TWO LAYERS, rule engine first (grounding law — src/lib/askNiptei.ts
// and src/lib/copilotAi.ts):
//  * The rule engine (answerCopilot) answers EVERY question first,
//    from the platform's locked data only. Its guardrails are
//    untouchable: the secret warning, the legal-decision
//    escalation, and every locked-data answer (prices, fees,
//    checklists, bundles, DIY, fee waiver, RFE, interview,
//    glossary, quoted forms, news, times/status) come back exactly
//    as the engine wrote them and NEVER reach the AI layer.
//  * The AI layer (OpenRouter, src/lib/copilotAi.ts) is invoked
//    ONLY for a question the engine could not answer from locked
//    data (the "general" fallback — the honest "I do not know"
//    capability menu), and ONLY when OPENROUTER_API_KEY is set in
//    this deployment. Its answers are labelled as AI answers in
//    the payload (answerSource: "ai", aiGenerated, aiProvider,
//    aiModel) and keep the engine's disclaimer and sources.
//
// FAIL-HONEST, in every state:
//  * No key set → this route returns 501 "AI not configured" with
//    the engine's answer, exactly as it always has. No live call
//    is made and no fake AI answer is ever returned.
//  * Key set, engine answered → 200, answerSource "locked_guide".
//  * Key set, question eligible, AI answered → 200,
//    status "answered", answerSource "ai".
//  * Key set, question eligible, AI call failed (provider error,
//    timeout, malformed response) → 501 with the engine's answer
//    and a note that says the AI call failed — never a fake AI
//    answer dressed up as one.
//  * Google Translate is NOT connected — the English version of a
//    non-English question is null (original shown as typed). The
//    AI layer, when it answers, answers in the client's language
//    itself; it does not backfill questionEnglish.
//  * Escalations (legal-decision questions) are logged in the
//    response as a copilot_escalation entry (persisted: false in
//    this build — no Supabase; persist to audit_log when live).
//  * Instant-chat mode (POST { instantChat: true, ... }): the same
//    engine, normalised through src/lib/instantChat.ts — a known
//    question gets a sourced answer with the system label, an
//    unknown question gets exactly "I do not know — check
//    uscis.gov / ask your preparer / ask an attorney", and a
//    legal-decision question escalates with no legal answer. When
//    the AI layer answers an eligible question, `instant` carries
//    the AI text (labelled aiGenerated) instead of the "I do not
//    know" sentence; on any AI failure the instant result stays
//    exactly what the engine produced.
//  * No key or secret is ever logged or returned here — only
//    Boolean(process.env.OPENROUTER_API_KEY), read inside
//    src/lib/copilotAi.ts.
import { NextResponse } from "next/server";
import {
  answerCopilot,
  buildCopilotEscalationLogEntry,
  type LanguageCode,
} from "@/lib/askNiptei";
import { answerInstantly } from "@/lib/instantChat";
import type { AuditItem } from "@/lib/audit";
import type { TimelineGap } from "@/lib/validator";
import { PLATFORM_COPILOT_ENV_VAR } from "@/lib/copilotByo";
import {
  askCopilotAi,
  buildAiAnswerEnvelope,
  isAiEligible,
  isPlatformAiConfigured,
  platformAiModel,
} from "@/lib/copilotAi";
import { LANGUAGES } from "@/lib/i18n";

export const runtime = "nodejs";

const LANG_CODES: Set<string> = new Set(LANGUAGES.map((l) => l.code));

export async function GET() {
  const configured = isPlatformAiConfigured();
  const model = platformAiModel();
  return NextResponse.json(
    {
      status: configured ? "configured" : "not_configured",
      provider: "OpenRouter",
      envVar: PLATFORM_COPILOT_ENV_VAR,
      configured,
      envKeyPresent: configured,
      model,
      note: configured
        ? "AI is configured — the rule engine answers first from the locked FAQ / form guides; only a question the guides cannot answer goes to the AI layer (OpenRouter), and its answer is labelled as an AI answer. Guardrail questions (legal decisions, secrets, times / status / outcomes) and locked-data questions never reach the AI layer."
        : "AI not configured — the OpenRouter client is installed and a model is chosen, but OPENROUTER_API_KEY is not set in this deployment, so no live call is made. The copilot answers from the locked FAQ / form guides instead and never returns a fake AI answer. Google Translate is NOT connected either.",
      languages: Array.from(LANG_CODES),
    },
    { status: configured ? 200 : 501 }
  );
}

export async function POST(req: Request) {
  let body: {
    question?: unknown;
    language?: unknown;
    serviceRequested?: unknown;
    auditItems?: unknown;
    timelineGaps?: unknown;
    instantChat?: unknown;
    caseId?: unknown;
    caseForms?: unknown;
  } = {};
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  const question = typeof body.question === "string" ? body.question.trim() : "";
  if (!question) {
    return NextResponse.json({ error: "question is required." }, { status: 400 });
  }
  const language = (
    typeof body.language === "string" && LANG_CODES.has(body.language)
      ? body.language
      : "en"
  ) as LanguageCode;

  const engineOpts = {
    language,
    auditItems: Array.isArray(body.auditItems)
      ? (body.auditItems as AuditItem[])
      : undefined,
    timelineGaps: Array.isArray(body.timelineGaps)
      ? (body.timelineGaps as TimelineGap[])
      : undefined,
    serviceRequested:
      typeof body.serviceRequested === "string"
        ? (body.serviceRequested as NonNullable<Parameters<typeof answerCopilot>[1]>["serviceRequested"])
        : undefined,
    caseForms: Array.isArray(body.caseForms)
      ? (body.caseForms as unknown[]).filter((f): f is string => typeof f === "string")
      : undefined,
  };

  // LAYER 1 — the rule engine always runs first.
  const answer = answerCopilot(question, engineOpts);
  const escalation = answer.escalated
    ? buildCopilotEscalationLogEntry(answer)
    : null;

  // Instant-chat mode: normalise the same engine answer through
  // src/lib/instantChat.ts so the thread gets the system label, the
  // exact "I do not know" sentence for unknowns, and the escalation
  // flag for legal-decision questions. `instant` is the thread-ready
  // result; `answer` / `escalationLogged` keep their existing shape
  // so existing callers (AskNipteiChat) are unaffected.
  const instantChat = body.instantChat === true;
  const instant = instantChat ? answerInstantly(question, engineOpts) : null;
  const instantFields = instantChat
    ? {
        instant,
        caseId: typeof body.caseId === "string" ? body.caseId : null,
        instantNote:
          "Instant answer for the case chat — Ask NIPTEI, answered by the system, not a person. Educational information only, not legal advice, not USCIS.",
      }
    : {};

  const configured = isPlatformAiConfigured();
  const model = platformAiModel();

  // NO KEY — today's exact behaviour: 501 "AI not configured", the
  // engine's answer in the body, no live call made. (The one value
  // that changed: `model` now names the platform's chosen model —
  // a model IS chosen in code now; `configured` stays false.)
  if (!configured) {
    return NextResponse.json(
      {
        status: "not_configured",
        error: "AI not configured",
        provider: "OpenRouter",
        envVar: PLATFORM_COPILOT_ENV_VAR,
        configured: false,
        envKeyPresent: false,
        model,
        note: "AI not configured — this is a non-AI answer from the locked FAQ / form guides, not a generated AI answer. No AI provider was called.",
        answer,
        escalationLogged: escalation,
        ...instantFields,
      },
      { status: 501 }
    );
  }

  // KEY SET, engine answered from locked data (every guardrail and
  // every locked-data intent): the engine's answer stands exactly
  // as written and the AI layer is never invoked.
  if (!isAiEligible(answer)) {
    return NextResponse.json(
      {
        status: "answered",
        provider: "OpenRouter",
        envVar: PLATFORM_COPILOT_ENV_VAR,
        configured: true,
        envKeyPresent: true,
        model,
        answerSource: "locked_guide",
        answer,
        escalationLogged: escalation,
        ...instantFields,
      },
      { status: 200 }
    );
  }

  // LAYER 2 — eligible question (the engine honestly did not know):
  // one AI call, grounded in the locked facts. Any failure falls
  // back to the engine's answer with an honest note.
  const ai = await askCopilotAi({ question, language });
  if (!ai.ok) {
    return NextResponse.json(
      {
        status: "ai_call_failed",
        error: "AI call failed",
        provider: "OpenRouter",
        envVar: PLATFORM_COPILOT_ENV_VAR,
        configured: true,
        envKeyPresent: true,
        model,
        note: `AI is configured (OpenRouter, model ${model}) but the AI call failed (${ai.reason}: ${ai.detail}) — this is a non-AI answer from the locked FAQ / form guides, not a generated AI answer.`,
        answer,
        escalationLogged: escalation,
        ...instantFields,
      },
      { status: 501 }
    );
  }

  const aiAnswer = buildAiAnswerEnvelope(answer, ai.text, ai.model);
  const aiInstantFields = instantChat
    ? {
        instant: {
          ...(instant as NonNullable<typeof instant>),
          answer: ai.text,
          unknown: false,
          needsProfessional: false,
          flaggedForProfessional: false,
          engineAnswer: aiAnswer,
          aiGenerated: true,
          aiProvider: "OpenRouter" as const,
          aiModel: ai.model,
        },
        caseId: typeof body.caseId === "string" ? body.caseId : null,
        instantNote:
          "Instant answer for the case chat — Ask NIPTEI, answered by the system, not a person. Educational information only, not legal advice, not USCIS.",
      }
    : {};

  return NextResponse.json(
    {
      status: "answered",
      provider: "OpenRouter",
      envVar: PLATFORM_COPILOT_ENV_VAR,
      configured: true,
      envKeyPresent: true,
      model: ai.model,
      answerSource: "ai",
      answer: aiAnswer,
      escalationLogged: escalation,
      ...aiInstantFields,
    },
    { status: 200 }
  );
}
