import { NextResponse } from "next/server";
import { maskReceiptNumber, validateReceiptNumber } from "@/lib/caseTracking";
import type { LanguageCode } from "@/lib/i18n";
import {
  checkRateLimit,
  rateLimitKey,
  rateLimitResponse,
} from "@/lib/rateLimit";
import {
  UscisApiError,
  extractUscisGovLinks,
  getCaseStatus,
  getUscisConfig,
  sanitizeUscisText,
  uscisEnvLabel,
} from "@/lib/uscis";
import {
  PUBLIC_CHECKER_RATE_LIMIT,
  USCIS_CASE_STATUS_ONLINE_URL,
  checkerStrings,
  initialPublicBudgetState,
  nextPublicBudgetCheck,
  translatePublicExplanation,
} from "@/lib/publicCaseStatus";

export const dynamic = "force-dynamic";
export const revalidate = 0;

// GET /api/public/case-status — FREE PUBLIC case-status checker,
// Dec 3, 2026. Report: portal/docs/public-case-status-checker-2026-12-03.md.
//
// A visitor types a 13-character USCIS receipt number and gets the
// case status in their language — NO sign-in, NO account, NO Bearer
// token, NO database call, NOTHING stored. This is the visitor
// checking their OWN receipt, the same as USCIS Case Status Online
// (which asks for a receipt number and no login).
//
// SECURITY (same rules as the signed-in route, adapted for public):
//   * NO authentication is read or required. The route never calls
//     resolveDiyCaller, never reads the Authorization header, and
//     never touches Supabase — there is no account to check against
//     and nothing to store the receipt in.
//   * The secret never leaves the server: lib/uscis.ts runs
//     server-side only (back-end mediator — USCIS prohibits requests
//     from any client application).
//   * Receipt numbers are masked in every response and error
//     (prefix + last 4 only). The full receipt travels only in the
//     HTTPS request path to USCIS.
//   * ABUSE PROTECTION: per-IP rate limit (10 checks/minute) plus a
//     public daily budget (500/day, in-process) so the public checker
//     cannot burn the shared USCIS sandbox cap (1,000/day, enforced
//     in lib/uscis.ts) and starve the signed-in path. Both fail
//     closed with honest messages.
//   * Every response is labelled source "uscis_sandbox", mock: true.
//     Sandbox data is mock data. It is NEVER presented as a live
//     USCIS lookup. Production keys do NOT exist; the label flips
//     only when USCIS_ENV is "production" with production credentials.
//   * The USCIS status text itself is NEVER translated — it is
//     returned exactly as USCIS returns it. Only the plain-English
//     explanation is translated (translatedExplanation).
//   * API errors pass through with the API's error.message verbatim
//     (USCIS requires error.message to be displayed) — same status.
//
// Query: ?receipt=IOE…&lang=en. lang must be one of the 7 platform
// codes (en/es/ht/fr/pt/zh/ar); anything else falls back to "en".

// Public daily budget state (module-level, one server instance).
let publicBudget = initialPublicBudgetState();

function parseLang(value: string | null): LanguageCode {
  const code = (value ?? "").trim().toLowerCase();
  if (
    code === "en" ||
    code === "es" ||
    code === "ht" ||
    code === "fr" ||
    code === "pt" ||
    code === "zh" ||
    code === "ar"
  ) {
    return code;
  }
  return "en";
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const lang = parseLang(url.searchParams.get("lang"));
  const t = checkerStrings(lang);
  const receipt = (url.searchParams.get("receipt") ?? "").trim();

  // Per-IP rate limit — abuse protection, before any USCIS call.
  const rl = checkRateLimit(
    rateLimitKey("public-case-status", req),
    PUBLIC_CHECKER_RATE_LIMIT.limit,
    PUBLIC_CHECKER_RATE_LIMIT.windowMs
  );
  if (!rl.allowed) {
    return rateLimitResponse(rl.retryAfterSeconds, "case-status checks");
  }

  if (!receipt) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "A receipt number is required — the 13-character number from the USCIS receipt notice.",
      },
      { status: 400 }
    );
  }
  const validation = validateReceiptNumber(receipt);
  if (!validation.valid || !validation.normalized) {
    return NextResponse.json(
      {
        ok: false,
        error:
          `Invalid receipt number (${validation.masked}): ` +
          (validation.errors.join(" ") ||
            "Use the 13-character receipt from the USCIS receipt notice (IOE, EAC, WAC, LIN, SRC, NBC or MSC + 10 digits)."),
      },
      { status: 400 }
    );
  }
  const normalized = validation.normalized;
  const masked = maskReceiptNumber(normalized);

  // Public daily budget — keeps headroom for the signed-in path.
  const budget = nextPublicBudgetCheck(publicBudget, Date.now());
  publicBudget = budget.nextState;
  if (!budget.allowed) {
    return NextResponse.json(
      { ok: false, error: t.dailyLimitReached },
      { status: 429 }
    );
  }

  const configResult = getUscisConfig();
  if (!configResult.ok) {
    return NextResponse.json(
      { ok: false, error: configResult.error },
      { status: 501 }
    );
  }
  const env = uscisEnvLabel();
  const source = env === "production" ? "uscis_production" : "uscis_sandbox";
  const mock = env !== "production";

  try {
    const status = await getCaseStatus(normalized);
    // SANITISED (same rule as the signed-in route): the Sandbox
    // API's description contains a real HTML anchor. Raw API text is
    // never returned to the UI: tags are stripped (anchors become
    // "label (URL)"), and the USCIS-owned links are returned
    // separately so the page can render them as real anchors.
    const rawDescEn = status.currentStatusDescEn;
    const rawDescEs = status.currentStatusDescEs;
    const translated = translatePublicExplanation(
      status.currentStatusTextEn ?? "",
      lang
    );
    return NextResponse.json({
      ok: true,
      source,
      mock,
      lang,
      receiptMasked: masked,
      formType: status.formType,
      submittedDate: status.submittedDate,
      modifiedDate: status.modifiedDate,
      currentStatusTextEn: sanitizeUscisText(status.currentStatusTextEn),
      currentStatusDescEn: sanitizeUscisText(rawDescEn),
      currentStatusTextEs: sanitizeUscisText(status.currentStatusTextEs),
      currentStatusDescEs: sanitizeUscisText(rawDescEs),
      links: [
        ...extractUscisGovLinks(rawDescEn),
        ...extractUscisGovLinks(rawDescEs),
      ].filter(
        (l, i, arr) => arr.findIndex((x) => x.url === l.url) === i
      ),
      history: status.history,
      message: status.message,
      // English explanation (from the platform's own public-status
      // list — unknown text is never guessed).
      explanation: status.explanation,
      // The same explanation in the visitor's language. The USCIS
      // status text itself is never translated.
      translatedExplanation: translated,
      uscisCaseStatusUrl: USCIS_CASE_STATUS_ONLINE_URL,
      checkedAt: new Date().toISOString(),
    });
  } catch (err) {
    if (err instanceof UscisApiError) {
      // The API's error.message goes to the UI verbatim (USCIS demo
      // requirement) — same status the API returned.
      return NextResponse.json(
        {
          ok: false,
          source,
          mock,
          lang,
          receiptMasked: masked,
          error: err.message,
          code: err.code,
        },
        { status: err.status }
      );
    }
    return NextResponse.json(
      {
        ok: false,
        source,
        mock,
        lang,
        receiptMasked: masked,
        error: err instanceof Error ? err.message : "USCIS check failed.",
      },
      { status: 502 }
    );
  }
}
