// Code-level smoke test for the Ask NIPTEI AI layer (OpenRouter) — run with:
//   npx -y tsx scripts/smoke-ask-niptei-ai.ts
// (tsx is NOT a project dependency; it is fetched on demand for this
// test only. FAKE DATA ONLY: a fake env key, a fully mocked global
// fetch — NO real OpenRouter call is ever made, no real key exists
// in this process, and the questions below are invented for the
// test. Env vars and fetch are saved and restored in a finally.)
//
// What is proven:
//  A. No key → today's exact behaviour: 501 "AI not configured",
//     the rule engine's answer in the body, and fetch NEVER called.
//  B. Key + mocked provider success → 200, status "answered",
//     the AI answer labelled (answerSource "ai", aiGenerated,
//     aiProvider, aiModel), the disclaimer intact, and the request
//     carried the grounding system prompt (standing rules + locked
//     prices). The OPENROUTER_MODEL env override is honoured.
//  C. Key + provider failure (HTTP 500, malformed body, abort /
//     timeout) → 501 ai_call_failed, the note says the AI call
//     failed, and the answer is the engine's guide answer — never
//     dressed up as an AI answer.
//  D. Guardrails NEVER reach the AI layer (fetch call count stays
//     0): fees (locked data), eligibility (escalation), password
//     (secret warning), processing time (unknown_time_status_
//     outcome — the engine's never-invent answer stands, and in
//     instant mode it is still the exact "I do not know" sentence,
//     flagged for the professional).
//  E. Instant mode + AI success → the instant result carries the
//     AI text, labelled, with the system label intact.
//  F. Source guards: the engine runs first in the route; the API
//     URL lives only in the client lib; no hardcoded key anywhere.
//  G. Header guard: every header value the client lib sends must
//     be ASCII-only — undici fetch throws on header values above
//     U+00FF (a single em-dash in X-Title killed every live call
//     before it left the server; the mocked fetch in A–F cannot
//     see that failure, so it is guarded at the source level).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { POST as askPost, GET as askGet } from "../src/app/api/ask-niptei/route";
import { COPILOT_DISCLAIMER } from "../src/lib/askNiptei";
import { PLATFORM_COPILOT_MODEL } from "../src/lib/copilotByo";
import {
  OPENROUTER_API_URL,
  isAiEligible,
} from "../src/lib/copilotAi";
import { answerCopilot } from "../src/lib/askNiptei";
import { SYSTEM_LABEL, UNKNOWN_ANSWER_EXACT } from "../src/lib/instantChat";

let passed = 0;
function ok(name: string, cond: boolean) {
  assert.equal(cond, true, name);
  passed += 1;
  console.log(`  PASS ${name}`);
}

// --- env + fetch save/restore -------------------------------------
const savedKey = process.env.OPENROUTER_API_KEY;
const savedModel = process.env.OPENROUTER_MODEL;
const realFetch = globalThis.fetch;

interface FetchCall {
  url: string;
  init: { headers?: Record<string, string>; body?: string };
}
let fetchCalls: FetchCall[] = [];
type FetchScript = () => Promise<unknown>;
let fetchScript: FetchScript = async () => {
  throw new Error("fetch was not scripted for this case");
};
function installFetchMock() {
  fetchCalls = [];
  globalThis.fetch = (async (url: unknown, init: unknown) => {
    fetchCalls.push({
      url: String(url),
      init: (init ?? {}) as FetchCall["init"],
    });
    return fetchScript();
  }) as typeof fetch;
}
function openRouterSuccess(text: string) {
  return {
    ok: true,
    status: 200,
    json: async () => ({ choices: [{ message: { content: text } }] }),
  };
}

type Json = Record<string, any>;

const GENERAL_Q = "How do I bake sourdough bread at home?";
const AI_TEXT = "AI-TEST-ANSWER: a general educational answer from the mocked provider.";
const FAKE_KEY = "sk-or-smoke-fake-key-not-a-real-key";

function postReq(payload: Record<string, unknown>): Request {
  return new Request("http://localhost/api/ask-niptei", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

async function main() {
  try {
    // Precondition: the general question really is the engine's
    // honest "I do not know" fallback — the only AI-eligible kind.
    {
      const g = answerCopilot(GENERAL_Q);
      ok("precondition: general question lands in the fallback", g.intent === "general");
      ok("precondition: fallback is AI-eligible", isAiEligible(g) === true);
    }

    // A. NO KEY — today's exact behaviour --------------------------
    console.log("A) no key → 501 + guide answer, fetch never called");
    delete process.env.OPENROUTER_API_KEY;
    delete process.env.OPENROUTER_MODEL;
    installFetchMock();
    fetchScript = async () => openRouterSuccess("SHOULD-NEVER-BE-USED");
    {
      const res = await askPost(postReq({ question: GENERAL_Q }));
      ok("A: status 501", res.status === 501);
      const data = (await res.json()) as Json;
      ok("A: status field not_configured", data.status === "not_configured");
      ok("A: error names AI not configured", String(data.error ?? "").includes("AI not configured"));
      ok("A: configured false", data.configured === false);
      ok("A: model names the chosen platform model", data.model === PLATFORM_COPILOT_MODEL);
      const ans = data.answer as unknown as { intent: string; answer: string };
      ok("A: answer is the engine fallback", ans.intent === "general" && ans.answer.includes("I do not know the answer to this question"));
      ok("A: fetch was NEVER called", fetchCalls.length === 0);
      const get = await askGet();
      ok("A: GET 501 when no key", get.status === 501);
      const gd = (await get.json()) as Json;
      ok("A: GET configured false + model named", gd.configured === false && gd.model === PLATFORM_COPILOT_MODEL);
    }

    // B. KEY + MOCKED SUCCESS --------------------------------------
    console.log("B) key + mocked success → 200 labelled AI answer");
    process.env.OPENROUTER_API_KEY = FAKE_KEY;
    installFetchMock();
    fetchScript = async () => openRouterSuccess(AI_TEXT);
    {
      const res = await askPost(postReq({ question: GENERAL_Q }));
      ok("B: status 200", res.status === 200);
      const data = (await res.json()) as Json;
      ok("B: status answered", data.status === "answered");
      ok("B: provider OpenRouter", data.provider === "OpenRouter");
      ok("B: configured true", data.configured === true);
      ok("B: top-level answerSource ai", data.answerSource === "ai");
      ok("B: model is the platform default", data.model === PLATFORM_COPILOT_MODEL);
      const ans = data.answer as unknown as {
        answer: string; disclaimer: string; aiGenerated?: boolean;
        answerSource?: string; aiProvider?: string; aiModel?: string;
        sources: unknown[];
      };
      ok("B: answer text is the AI text", ans.answer === AI_TEXT);
      ok("B: answer labelled aiGenerated", ans.aiGenerated === true);
      ok("B: answer labelled answerSource ai", ans.answerSource === "ai");
      ok("B: answer labelled aiProvider OpenRouter", ans.aiProvider === "OpenRouter");
      ok("B: answer labelled aiModel", ans.aiModel === PLATFORM_COPILOT_MODEL);
      ok("B: disclaimer intact", ans.disclaimer === COPILOT_DISCLAIMER);
      ok("B: sources carried over", Array.isArray(ans.sources) && ans.sources.length >= 1);
      ok("B: fetch called exactly once", fetchCalls.length === 1);
      const call = fetchCalls[0];
      ok("B: fetch went to the OpenRouter chat completions URL", call.url === OPENROUTER_API_URL);
      ok("B: Authorization carries the env key", call.init.headers?.Authorization === `Bearer ${FAKE_KEY}`);
      const sent = JSON.parse(call.init.body ?? "{}") as {
        model: string;
        messages: Array<{ role: string; content: string }>;
      };
      ok("B: request model is the platform default", sent.model === PLATFORM_COPILOT_MODEL);
      const sys = sent.messages.find((m) => m.role === "system")?.content ?? "";
      ok("B: system prompt carries the standing rules", sys.includes("NOT a lawyer") && sys.includes("never decide whether anyone qualifies"));
      ok("B: system prompt carries locked prices", sys.includes("Prepared With You: $250") && sys.includes("$999"));
      ok("B: system prompt carries the G-28 rule", sys.includes("G-28"));
      ok("B: system prompt carries the self-file rule", sys.includes("file their own forms directly with USCIS"));
      const usr = sent.messages.find((m) => m.role === "user")?.content ?? "";
      ok("B: user message carries the original question", usr.includes(GENERAL_Q));
    }
    // B2. OPENROUTER_MODEL override --------------------------------
    console.log("B2) OPENROUTER_MODEL override honoured");
    process.env.OPENROUTER_MODEL = "openai/gpt-5-mini";
    installFetchMock();
    fetchScript = async () => openRouterSuccess(AI_TEXT);
    {
      const res = await askPost(postReq({ question: GENERAL_Q }));
      const data = (await res.json()) as Json;
      ok("B2: status 200", res.status === 200);
      ok("B2: payload model is the override", data.model === "openai/gpt-5-mini");
      const sent = JSON.parse(fetchCalls[0].init.body ?? "{}") as { model: string };
      ok("B2: request model is the override", sent.model === "openai/gpt-5-mini");
    }
    delete process.env.OPENROUTER_MODEL;

    // C. KEY + PROVIDER FAILURE — honest fallback ------------------
    console.log("C) key + provider failure → 501 ai_call_failed + guide answer");
    const failureScripts: Array<[string, FetchScript]> = [
      ["HTTP 500", async () => ({ ok: false, status: 500, json: async () => ({}) })],
      ["malformed body", async () => ({ ok: true, status: 200, json: async () => ({}) })],
      ["abort/timeout", async () => { const e = new Error("The operation was aborted"); e.name = "AbortError"; throw e; }],
    ];
    for (const [label, script] of failureScripts) {
      installFetchMock();
      fetchScript = script;
      const res = await askPost(postReq({ question: GENERAL_Q }));
      ok(`C(${label}): status 501`, res.status === 501);
      const data = (await res.json()) as Json;
      ok(`C(${label}): status ai_call_failed`, data.status === "ai_call_failed");
      ok(`C(${label}): configured stays true (the key IS set)`, data.configured === true);
      ok(`C(${label}): note says the AI call failed`, String(data.note ?? "").includes("AI call failed"));
      const ans = data.answer as unknown as { answer: string; aiGenerated?: boolean };
      ok(`C(${label}): answer is the guide fallback, NOT an AI answer`, ans.answer.includes("I do not know the answer to this question") && ans.aiGenerated === undefined);
    }

    // D. GUARDRAILS NEVER REACH THE AI LAYER -----------------------
    console.log("D) guardrails + locked data → engine only, fetch never called");
    installFetchMock();
    fetchScript = async () => openRouterSuccess("SHOULD-NEVER-BE-USED");
    {
      const fees = await askPost(postReq({ question: "What are the fees for I-485?" }));
      const fd = (await fees.json()) as Json;
      const fa = fd.answer as unknown as { intent: string };
      ok("D: fees answered by the engine", fees.status === 200 && fd.answerSource === "locked_guide" && fa.intent === "fees");
    }
    {
      const legal = await askPost(postReq({ question: "Am I eligible for asylum?" }));
      const ld = (await legal.json()) as Json;
      const la = ld.answer as unknown as { escalated: boolean };
      ok("D: eligibility escalates in the engine", la.escalated === true && ld.escalationLogged !== null);
    }
    {
      const secret = await askPost(postReq({ question: "What is my password for USCIS?" }));
      const sd = (await secret.json()) as Json;
      const sa = sd.answer as unknown as { intent: string };
      ok("D: password question gets the secret warning", sa.intent === "secret_warning");
    }
    {
      const time = await askPost(postReq({ question: "How long will my case take?", instantChat: true, caseId: "fake-case-1" }));
      const td = (await time.json()) as Json;
      const inst = td.instant as unknown as { answer: string; flaggedForProfessional: boolean };
      ok("D: processing-time answer is the engine's, never the AI's", inst.answer === UNKNOWN_ANSWER_EXACT);
      ok("D: processing-time question still flagged for the professional", inst.flaggedForProfessional === true);
    }
    ok("D: fetch was NEVER called for any guardrail/locked question", fetchCalls.length === 0);

    // E. INSTANT MODE + AI SUCCESS ---------------------------------
    console.log("E) instant mode + AI success → labelled AI text in the thread result");
    installFetchMock();
    fetchScript = async () => openRouterSuccess(AI_TEXT);
    {
      const res = await askPost(postReq({ question: GENERAL_Q, instantChat: true, caseId: "fake-case-1" }));
      ok("E: status 200", res.status === 200);
      const data = (await res.json()) as Json;
      const inst = data.instant as unknown as {
        answer: string; unknown: boolean; aiGenerated?: boolean;
        aiModel?: string; systemLabel: string; flaggedForProfessional: boolean;
      };
      ok("E: instant answer is the AI text", inst.answer === AI_TEXT);
      ok("E: instant no longer marked unknown", inst.unknown === false);
      ok("E: instant labelled aiGenerated", inst.aiGenerated === true);
      ok("E: instant labelled with the model", inst.aiModel === PLATFORM_COPILOT_MODEL);
      ok("E: instant keeps the system label", inst.systemLabel === SYSTEM_LABEL);
      ok("E: instant not flagged (it was answered)", inst.flaggedForProfessional === false);
    }

    // F. SOURCE GUARDS ----------------------------------------------
    console.log("F) source guards");
    {
      const routeSrc = readFileSync("src/app/api/ask-niptei/route.ts", "utf8");
      const aiSrc = readFileSync("src/lib/copilotAi.ts", "utf8");
      const engineSrc = readFileSync("src/lib/askNiptei.ts", "utf8");
      ok("F: route runs the rule engine (answerCopilot) itself", routeSrc.includes("answerCopilot(question, engineOpts)"));
      ok("F: route gates the AI layer behind isAiEligible", routeSrc.includes("isAiEligible(answer)"));
      ok("F: OpenRouter URL lives only in the client lib", aiSrc.includes("openrouter.ai/api/v1/chat/completions") && !routeSrc.includes("openrouter.ai"));
      ok("F: key read from env in the client lib", aiSrc.includes("process.env.OPENROUTER_API_KEY"));
      ok("F: no hardcoded key in the client lib or route", !aiSrc.includes("sk-or-v1-") && !routeSrc.includes("sk-or-"));
      ok("F: engine guardrails untouched (secret warning + escalation still in the engine)", engineSrc.includes("secret_warning") && engineSrc.includes("ESCALATION_PATTERNS"));
      const get = await askGet();
      const gd = (await get.json()) as Json;
      ok("F: GET with key → 200 configured", get.status === 200 && gd.configured === true && gd.status === "configured");
    }

    // G. HEADER GUARD — ASCII-only header values --------------------
    console.log("G) header values in the client lib are ASCII-only");
    {
      const aiSrc = readFileSync("src/lib/copilotAi.ts", "utf8");
      const ASCII_ONLY = /^[\x00-\x7F]*$/;
      const title = aiSrc.match(/"X-Title":\s*"([^"]*)"/);
      ok("G: X-Title literal is present", title !== null);
      ok("G: X-Title literal is ASCII-only", ASCII_ONLY.test(title?.[1] ?? ""));
      const hStart = aiSrc.indexOf("headers:");
      ok("G: fetch headers block is present", hStart >= 0);
      const hSlice = hStart >= 0 ? aiSrc.slice(hStart, hStart + 500) : "";
      const literals = [...hSlice.matchAll(/"([^"\n]*)"|`([^`\n]*)`/g)]
        .map((m) => m[1] ?? m[2] ?? "");
      ok("G: headers block carries string literals", literals.length >= 3);
      ok(
        "G: every header literal is ASCII-only",
        literals.every((lit) => ASCII_ONLY.test(lit.replace(/\$\{[^}]*\}/g, "")))
      );
    }

    console.log(`\nsmoke-ask-niptei-ai: ${passed} checks passed.`);
  } finally {
    if (savedKey === undefined) delete process.env.OPENROUTER_API_KEY;
    else process.env.OPENROUTER_API_KEY = savedKey;
    if (savedModel === undefined) delete process.env.OPENROUTER_MODEL;
    else process.env.OPENROUTER_MODEL = savedModel;
    globalThis.fetch = realFetch;
  }
}

main().catch((err) => {
  console.error("smoke-ask-niptei-ai FAILED:", err);
  process.exit(1);
});
