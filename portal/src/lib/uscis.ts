// USCIS Case Status API — Sandbox client (server-only), Dec 3, 2026.
// Plan: portal/docs/uscis-live-status-plan-2026-12-03.md (§5 steps 1–3).
//
// WHAT THIS IS: the first code in the portal that talks to USCIS at
// all. Team App "ITFW Case Status" was APPROVED Nov 12, 2026 for
// SANDBOX ONLY (mock data). The sandbox was never wired before this
// file — every status in the portal until now was manually entered.
//
// HARD RULES (do not weaken — USCIS requires all of them):
//   * BACK-END MEDIATOR ONLY. The client secret must never reach the
//     browser: this module is imported by server routes only. Never
//     import it from a client component. Requests originating from any
//     client application are PROHIBITED by USCIS.
//   * SANDBOX = MOCK. Every response is labelled source
//     "uscis_sandbox", mock: true by the route. Never present sandbox
//     data as a live USCIS lookup. Production keys do NOT exist yet —
//     they come only from the USCIS letterhead email after a passed
//     demo, and USCIS_ENV flips to "production" only then.
//   * RECEIPT NUMBERS ARE MASKED in every log / error message
//     (maskReceiptNumber — prefix + last 4 only). The full receipt
//     travels only in the HTTPS request path, where the API needs it.
//     Tokens and secrets are NEVER logged.
//   * CONSENT (DHS Terms of Use III.D.3.a.i): the route checks a
//     receipt ONLY for a case the caller participates in. Never check
//     a receipt for someone who is not a user of the application.
//   * LIMITS (sandbox): 1,000 requests/day, 5 TPS (1 per 200 ms).
//     The rate guard below enforces both in-process and fails closed
//     at the daily cap — never a silent overage.
//   * ERRORS are RFC-9457 Problem Details JSON. USCIS requires the
//     application to handle ALL HTTPS responses, and the
//     error.message must be displayed on the front/backend. UscisApiError
//     carries the API's message verbatim for the UI — never a paraphrase.
//
// AUTH: OAuth 2.0 client credentials. POST the token URL with
// grant_type=client_credentials (form-urlencoded). The token lives
// 30 minutes (expires_in 1799) and there is NO refresh token — this
// module caches it in memory and fetches a new one before expiry.
//
// NO LIVE CALLS are made by this module on its own: it only runs when
// a server route calls it, and the route Bearer-verifies the caller
// first. With no USCIS env vars set, every function fails closed with
// an honest "not connected" error — never a fake status.
import {
  explainPublicStatus,
  maskReceiptNumber,
  validateReceiptNumber,
} from "./caseTracking";

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

/** Sandbox base. The production base URL does not exist for us yet —
// it comes only from the USCIS letterhead email after a passed demo. */
export const USCIS_SANDBOX_BASE_URL = "https://api-int.uscis.gov";
export const USCIS_SANDBOX_HOST = "api-int.uscis.gov";
export const USCIS_TOKEN_PATH = "/oauth/accesstoken";
export const USCIS_CASE_STATUS_PATH = "/case-status";

export type UscisEnv = "sandbox" | "production";

export interface UscisConfig {
  clientId: string;
  clientSecret: string;
  /** Base URL for token + case-status calls. */
  baseUrl: string;
  env: UscisEnv;
  /** 4-digit demo ID — set ONLY when USCIS issues it, removed after
   *  the demo (USCIS instruction). Sent as the `demo_id` header. */
  demoId: string | null;
}

export function missingUscisEnvs(): string[] {
  const missing: string[] = [];
  if (!process.env.USCIS_CLIENT_ID) missing.push("USCIS_CLIENT_ID");
  if (!process.env.USCIS_CLIENT_SECRET) missing.push("USCIS_CLIENT_SECRET");
  return missing;
}

/** Reads the USCIS config from env. Fails closed: a bad base URL or a
 *  production env pointing at the sandbox host is a config error, never
 *  silently corrected — credentials must never be sent to the wrong
 *  host. */
export function getUscisConfig():
  | { ok: true; config: UscisConfig }
  | { ok: false; error: string } {
  const missing = missingUscisEnvs();
  if (missing.length > 0) {
    return {
      ok: false,
      error:
        "USCIS checking is not connected yet — missing: " +
        missing.join(", ") +
        ". Set them in Vercel (project immigration-niptei) and redeploy. Nothing was checked.",
    };
  }
  const env: UscisEnv =
    (process.env.USCIS_ENV ?? "").trim().toLowerCase() === "production"
      ? "production"
      : "sandbox";
  const rawBase = (process.env.USCIS_API_BASE_URL ?? "").trim();
  const baseUrl = rawBase || USCIS_SANDBOX_BASE_URL;
  let host = "";
  try {
    const parsed = new URL(baseUrl);
    if (parsed.protocol !== "https:") throw new Error("not https");
    host = parsed.hostname.toLowerCase();
  } catch {
    return {
      ok: false,
      error:
        "USCIS_API_BASE_URL is not a valid https URL. Fix it in Vercel and redeploy — nothing was checked.",
    };
  }
  if (!host.endsWith("uscis.gov")) {
    return {
      ok: false,
      error:
        "USCIS_API_BASE_URL must point at a uscis.gov host. Fix it in Vercel and redeploy — nothing was checked.",
    };
  }
  if (env === "production" && host === USCIS_SANDBOX_HOST) {
    return {
      ok: false,
      error:
        "USCIS_ENV is production but the base URL is still the sandbox host. Production credentials must never be sent to the sandbox host — set the production base URL from the USCIS letterhead email and redeploy. Nothing was checked.",
    };
  }
  if (env === "sandbox" && host !== USCIS_SANDBOX_HOST) {
    return {
      ok: false,
      error:
        "USCIS_ENV is sandbox but USCIS_API_BASE_URL is not the sandbox host (" +
        USCIS_SANDBOX_HOST +
        "). Fix it in Vercel and redeploy — nothing was checked.",
    };
  }
  const demoId = (process.env.USCIS_DEMO_ID ?? "").trim();
  if (demoId && !/^\d{4}$/.test(demoId)) {
    return {
      ok: false,
      error:
        "USCIS_DEMO_ID must be the 4-digit demo ID USCIS issued. Fix it in Vercel and redeploy — nothing was checked.",
    };
  }
  return {
    ok: true,
    config: {
      clientId: process.env.USCIS_CLIENT_ID as string,
      clientSecret: process.env.USCIS_CLIENT_SECRET as string,
      baseUrl,
      env,
      demoId: demoId || null,
    },
  };
}

/** "sandbox" | "production" for labelling a checked status. Reads env
 *  only — the label flips only when USCIS_ENV is production with
 *  production credentials, never by a request parameter. */
export function uscisEnvLabel(): UscisEnv {
  return (process.env.USCIS_ENV ?? "").trim().toLowerCase() === "production"
    ? "production"
    : "sandbox";
}

// ---------------------------------------------------------------------------
// Errors — RFC-9457 Problem Details (USCIS error shape)
// ---------------------------------------------------------------------------

/** USCIS API error. `message` is the API's own error.message verbatim
 *  (USCIS requires it to be displayed) — never a paraphrase, never a
 *  full receipt number (masked only). */
export class UscisApiError extends Error {
  status: number;
  code: string;
  traceId: string | null;

  constructor(args: {
    status: number;
    code: string;
    message: string;
    traceId?: string | null;
  }) {
    super(args.message);
    this.name = "UscisApiError";
    this.status = args.status;
    this.code = args.code;
    this.traceId = args.traceId ?? null;
  }

  /** Parses the RFC-9457 body `{ errors: [{ code, message, category,
   *  reference, status, traceId }] }`. Unknown shapes fall back to an
   *  honest generic message that still names the status + masked
   *  receipt — never the full receipt, never a guessed reason. */
  static fromProblem(
    status: number,
    body: unknown,
    maskedReceipt: string
  ): UscisApiError {
    const errors = (body as { errors?: unknown } | null)?.errors;
    if (Array.isArray(errors) && errors.length > 0) {
      const first = errors[0] as Record<string, unknown>;
      const message =
        typeof first.message === "string" && first.message.trim()
          ? first.message.trim()
          : `USCIS returned an error for receipt ${maskedReceipt}.`;
      return new UscisApiError({
        status,
        code:
          typeof first.code === "string" && first.code
            ? first.code
            : "uscis_error",
        message,
        traceId:
          typeof first.traceId === "string" ? first.traceId : null,
      });
    }
    return new UscisApiError({
      status,
      code: "uscis_error",
      message: `USCIS returned status ${status} for receipt ${maskedReceipt}. No error message was included — check the receipt and try again.`,
    });
  }
}

// ---------------------------------------------------------------------------
// Rate guard — 5 TPS (1 request per 200 ms), 1,000/day (sandbox)
// ---------------------------------------------------------------------------

export const USCIS_MIN_INTERVAL_MS = 200; // 5 TPS
export const USCIS_MAX_PER_DAY = 1000;

export interface UscisRateState {
  /** UTC date (YYYY-MM-DD) the counter belongs to. */
  windowDate: string;
  count: number;
  /** Epoch ms the last (or next scheduled) call happened at. */
  lastCallAtMs: number | null;
}

export function initialUscisRateState(): UscisRateState {
  return { windowDate: "", count: 0, lastCallAtMs: null };
}

/** Pure rate check: how long to wait before the next call, and whether
 *  the daily cap is hit. Never mutates its input — returns the next
 *  state alongside the decision, so tests can drive it with a fake
 *  clock and the live path keeps one module-level state. */
export function nextUscisCallDelayMs(
  state: UscisRateState,
  nowMs: number
): {
  delayMs: number;
  dailyExceeded: boolean;
  nextState: UscisRateState;
} {
  const windowDate = new Date(nowMs).toISOString().slice(0, 10);
  const dayState =
    state.windowDate === windowDate
      ? state
      : { windowDate, count: 0, lastCallAtMs: null };
  if (dayState.count >= USCIS_MAX_PER_DAY) {
    return { delayMs: 0, dailyExceeded: true, nextState: dayState };
  }
  const delayMs =
    dayState.lastCallAtMs === null
      ? 0
      : Math.max(0, USCIS_MIN_INTERVAL_MS - (nowMs - dayState.lastCallAtMs));
  return {
    delayMs,
    dailyExceeded: false,
    nextState: {
      windowDate,
      count: dayState.count + 1,
      lastCallAtMs: nowMs + delayMs,
    },
  };
}

// Module-level rate state for the live path (one process, one counter).
let rateState: UscisRateState = initialUscisRateState();

// ---------------------------------------------------------------------------
// Access token — 30-minute cache, no refresh token
// ---------------------------------------------------------------------------

interface UscisTokenCache {
  token: string;
  /** Epoch ms the token stops being usable. Refreshed 30 s early. */
  expiresAtMs: number;
}

let tokenCache: UscisTokenCache | null = null;

export interface UscisCallDeps {
  /** Injectable fetch (smoke tests stub it). Defaults to global fetch. */
  fetchImpl?: typeof fetch;
  /** Injectable clock (smoke tests drive expiry). Defaults to Date.now. */
  nowMs?: number;
  /** Injectable sleep for the rate guard. Defaults to setTimeout. */
  sleepMs?: (ms: number) => Promise<void>;
}

const defaultSleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

/** OAuth 2.0 client-credentials token. Cached in memory until 30 s
 *  before expiry, then re-fetched — there is no refresh token
 *  (refresh_token_expires_in is "0"). The token is never logged. */
export async function getUscisAccessToken(
  deps: UscisCallDeps = {}
): Promise<string> {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const nowMs = deps.nowMs ?? Date.now();
  if (tokenCache && tokenCache.expiresAtMs - nowMs > 30_000) {
    return tokenCache.token;
  }
  const configResult = getUscisConfig();
  if (!configResult.ok) throw new Error(configResult.error);
  const { config } = configResult;
  const headers: Record<string, string> = {
    "Content-Type": "application/x-www-form-urlencoded",
  };
  if (config.demoId) headers["demo_id"] = config.demoId;
  const body = new URLSearchParams({
    grant_type: "client_credentials",
    client_id: config.clientId,
    client_secret: config.clientSecret,
  });
  let res: Response;
  try {
    res = await fetchImpl(`${config.baseUrl}${USCIS_TOKEN_PATH}`, {
      method: "POST",
      headers,
      body: body.toString(),
    });
  } catch (err) {
    throw new Error(
      "Could not reach the USCIS token endpoint — check the network and try again. No token was issued."
    );
  }
  const data = (await res.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;
  if (!res.ok) {
    throw UscisApiError.fromProblem(res.status, data, "—");
  }
  const token = typeof data?.access_token === "string" ? data.access_token : "";
  if (!token) {
    throw new Error(
      "USCIS issued a token response without an access_token. Nothing was checked."
    );
  }
  const expiresIn =
    typeof data?.expires_in === "number" && data.expires_in > 0
      ? data.expires_in
      : 1799;
  tokenCache = { token, expiresAtMs: nowMs + expiresIn * 1000 };
  return token;
}

// ---------------------------------------------------------------------------
// Sanitising USCIS text for display + storage (Dec 3, 2026 —
// case-status SAVE fix). The Sandbox API's English description for
// the documented receipt contains a real HTML anchor (the
// address-change link, uscis.gov/addresschange). Raw API text must
// NEVER be rendered as HTML and never be stored/emailed with tags
// in it: React escapes it, so the panel showed the literal
// `<a href="...">` markup as text. These helpers are pure (no env,
// no network) so the smoke test can drive them directly.
// ---------------------------------------------------------------------------

/** USCIS-owned hosts a link in API text is allowed to point at.
 *  Anything else is rendered as plain text only, never as a link. */
const USCIS_LINK_HOSTS = new Set([
  "www.uscis.gov",
  "uscis.gov",
  "egov.uscis.gov",
]);

export interface UscisTextLink {
  label: string;
  url: string;
}

/**
 * Plain-text version of USCIS API text. `<a href="URL">label</a>`
 * becomes `label (URL)` (the address stays visible and copyable);
 * every other tag is dropped, keeping its text; common entities are
 * decoded AFTER the tags are gone, so decoded `<` / `>` can only
 * ever appear as literal text, never as markup. Returns null for
 * null input. Never throws on odd input.
 */
export function sanitizeUscisText(value: string | null): string | null {
  if (value === null) return null;
  let out = value.replace(
    /<a\s[^>]*href\s*=\s*["']([^"']+)["'][^>]*>(.*?)<\/a\s*>/gi,
    (_m, href: string, label: string) => {
      const cleanLabel = (label ?? "").replace(/<[^>]*>/g, "").trim();
      const cleanHref = (href ?? "").trim();
      if (!cleanHref) return cleanLabel;
      return cleanLabel ? `${cleanLabel} (${cleanHref})` : cleanHref;
    }
  );
  out = out.replace(/<[^>]*>/g, "");
  out = out
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'");
  out = out.replace(/\s+/g, " ").trim();
  return out;
}

/**
 * Real links to render as anchors under sanitised USCIS text:
 * only `<a href>` tags whose host is a USCIS-owned host (above).
 * Anything else — other hosts, bare URLs, malformed hrefs — is
 * ignored here (bare URLs stay visible as plain text after
 * sanitising). Deduplicated by URL, in first-seen order.
 */
export function extractUscisGovLinks(value: string | null): UscisTextLink[] {
  if (!value) return [];
  const links: UscisTextLink[] = [];
  const re = /<a\s[^>]*href\s*=\s*["']([^"']+)["'][^>]*>(.*?)<\/a\s*>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(value)) !== null) {
    const href = (m[1] ?? "").trim();
    let host = "";
    try {
      host = new URL(href).hostname.toLowerCase();
    } catch {
      continue;
    }
    if (!USCIS_LINK_HOSTS.has(host)) continue;
    const label = (m[2] ?? "").replace(/<[^>]*>/g, "").trim() || href;
    if (!links.some((l) => l.url === href)) links.push({ label, url: href });
  }
  return links;
}

// ---------------------------------------------------------------------------
// Case status
// ---------------------------------------------------------------------------

/** The USCIS Case Status API payload, mapped to our field names. The
 *  raw English status text is kept alongside the explanation — unknown
 *  text is never guessed (explainPublicStatus handles that). */
export interface UscisCaseStatus {
  receiptNumber: string;
  formType: string | null;
  submittedDate: string | null;
  modifiedDate: string | null;
  currentStatusTextEn: string | null;
  currentStatusDescEn: string | null;
  currentStatusTextEs: string | null;
  currentStatusDescEs: string | null;
  /** hist_case_status passthrough (may be null in sandbox). */
  history: unknown;
  message: string | null;
  /** Plain-English explanation of the public status text (from the
   *  platform's own list of USCIS public status words — unknown text
   *  is never guessed). */
  explanation: ReturnType<typeof explainPublicStatus>;
}

/** One sandbox case-status check. Validates the receipt first (no
 *  fetch on an invalid receipt), enforces the rate guard, then calls
 *  GET /case-status/{receiptNumber}. Throws UscisApiError on any API
 *  error — the route surfaces its message verbatim. */
export async function getCaseStatus(
  receipt: string,
  deps: UscisCallDeps = {}
): Promise<UscisCaseStatus> {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const nowMs = deps.nowMs ?? Date.now();
  const sleep = deps.sleepMs ?? defaultSleep;
  const validation = validateReceiptNumber(receipt);
  if (!validation.valid || !validation.normalized) {
    throw new Error(
      `Invalid receipt number (${validation.masked}): ` +
        (validation.errors.join(" ") ||
          "Use the 13-character receipt from the USCIS receipt notice (IOE, EAC, WAC, LIN, SRC, NBC or MSC + 10 digits).")
    );
  }
  const normalized = validation.normalized;
  const masked = maskReceiptNumber(normalized);
  const configResult = getUscisConfig();
  if (!configResult.ok) throw new Error(configResult.error);
  const { config } = configResult;

  // Rate guard — in-process counter + spacing. Fail closed at the cap.
  const guard = nextUscisCallDelayMs(rateState, nowMs);
  rateState = guard.nextState;
  if (guard.dailyExceeded) {
    throw new UscisApiError({
      status: 429,
      code: "rate_limit_exceeded",
      message:
        "The USCIS daily check limit (1,000) has been reached for today. Try again tomorrow — nothing was checked.",
    });
  }
  if (guard.delayMs > 0) await sleep(guard.delayMs);

  const token = await getUscisAccessToken(deps);
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
  };
  if (config.demoId) headers["demo_id"] = config.demoId;
  let res: Response;
  try {
    res = await fetchImpl(
      `${config.baseUrl}${USCIS_CASE_STATUS_PATH}/${normalized}`,
      { method: "GET", headers }
    );
  } catch {
    throw new Error(
      `Could not reach USCIS for receipt ${masked} — check the network and try again. Nothing was checked.`
    );
  }
  const data = (await res.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;
  if (!res.ok) {
    throw UscisApiError.fromProblem(res.status, data, masked);
  }
  const raw = (data?.case_status ?? null) as Record<string, unknown> | null;
  if (!raw) {
    throw new UscisApiError({
      status: 502,
      code: "uscis_bad_response",
      message: `USCIS returned a response without a case status for receipt ${masked}. Try again — nothing was saved.`,
    });
  }
  const textEn =
    typeof raw.current_case_status_text_en === "string"
      ? raw.current_case_status_text_en
      : null;
  const str = (v: unknown): string | null =>
    typeof v === "string" && v ? v : null;
  return {
    receiptNumber: str(raw.receiptNumber) ?? normalized,
    formType: str(raw.formType),
    submittedDate: str(raw.submittedDate),
    modifiedDate: str(raw.modifiedDate),
    currentStatusTextEn: textEn,
    currentStatusDescEn: str(raw.current_case_status_desc_en),
    currentStatusTextEs: str(raw.current_case_status_text_es),
    currentStatusDescEs: str(raw.current_case_status_desc_es),
    history: raw.hist_case_status ?? null,
    message: str(data?.message),
    explanation: explainPublicStatus(textEn ?? ""),
  };
}
