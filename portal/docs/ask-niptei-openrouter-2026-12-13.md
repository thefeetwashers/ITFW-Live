# Ask NIPTEI — OpenRouter AI Layer

Design record, December 13, 2026. This document describes how the Ask NIPTEI
assistant (`POST /api/ask-niptei`) uses an AI layer, and the rules that layer
may never break. It records facts about the code as built; it contains no
credentials.

## 1. Design: the rule engine answers first

Every question goes to the platform's rule engine first
(`answerCopilot()` in `portal/src/lib/askNiptei.ts`). The rule engine answers
from locked data only: the form guides, the locked price book, the checklists,
the glossary, and the platform's standing rules.

The AI layer (`portal/src/lib/copilotAi.ts`) is invoked only for the
questions the locked guides cannot answer — the ones where the rule engine's
answer is its honest "I do not know" fallback (the `general` intent carrying
the `AI_ELIGIBLE_MARKER` sentence; the predicate is `isAiEligible()`). For
those questions, and only those, the AI layer composes an answer grounded in
the same locked facts and standing rules, which are restated to the model in
its system prompt.

Guardrail questions never reach the AI layer. Questions about fees and
prices, eligibility and legal decisions, processing times, and anything
carrying a secret or password warning are answered by the rule engine alone,
exactly as they were before the AI layer existed. When the key is present and
the engine has answered, the response carries
`answerSource: "locked_guide"` and no AI call is made.

AI answers are labelled as AI in the response payload: the answer envelope
carries `aiGenerated: true`, `answerSource: "ai"`, the provider name, and the
model id, alongside the same disclaimer and sources the guide answers carry.

The fallback is fail-honest. If the API key is absent, the route returns
exactly the behaviour the platform had before the AI layer: the guide answer
with a note stating that AI is not configured and that no AI provider was
called. If the key is present but the AI call fails, times out, or returns a
malformed response, the route returns the guide answer with a note stating
that the AI call failed. An AI answer is never dressed up as a guide answer,
and a guide answer is never dressed up as an AI answer.

## 2. Model

The platform model is set in code:

```ts
// portal/src/lib/copilotByo.ts
export const PLATFORM_COPILOT_MODEL: string = "anthropic/claude-sonnet-4.5";
```

A deployment may override it with the `OPENROUTER_MODEL` environment
variable; when that variable is unset or empty, the code constant above is
used. The client is a plain `fetch` call to OpenRouter's
OpenAI-compatible chat-completions endpoint — no provider SDK is installed.

## 3. The key

The OpenRouter API key lives in exactly one place: the
`OPENROUTER_API_KEY` environment variable in Vercel, on the
immigration-niptei project, Production scope. It is never in code, never in this document,
never logged, and never returned in a response. The client reads it from
`process.env.OPENROUTER_API_KEY` at call time only.

## 4. What is deliberately not wired

AI drafting for the Virtual Assistant is intentionally not wired. No caller
for its `mode: "ai"` path exists, and no request contract for it is defined
anywhere in the codebase, so there is nothing honest to wire it to. The
Virtual Assistant's AI mode continues to answer honestly that it is not
connected. `copilotAi.ts` is the single OpenRouter client; if a caller and a
contract for VA drafting are ever defined, that build will share this client
rather than adding a second one. The Virtual Assistant's draft-only law is
unchanged either way: anything with judgment in it is drafted for a human,
never auto-sent.
