// Launch Readiness — the Phase-0 pre-flight board (Dec 12, 2026,
// Expert Additions Round 2, item 1).
//
// ONE question, answered honestly: can this platform take and
// fulfil money today? Every line on the board is one link in that
// chain, and every line carries HOW its state is known:
//
//   * "probe" — measured live in this request: a real read against
//     the table the link depends on (the same probe pattern as
//     probeEmailOptOutStorage in src/lib/emailOptOut.ts). "ready"
//     is only ever said when the table actually answered.
//   * "env" — server configuration presence, BOOLEAN ONLY. The
//     board names which env vars are unset (names only — the same
//     practice as src/lib/email.ts, which names its missing envs in
//     its own errors); a value is never read out, logged, or
//     returned.
//   * "code" — a fact about the shipped code itself (what the code
//     does or does not contain). Labelled as a code fact, never
//     dressed up as a live measurement.
//
// What the code CANNOT know is said plainly as "unprobeable":
// whether the Stripe webhook endpoint is registered in the Stripe
// Dashboard, and which payment methods are switched on there, live
// behind the founder's Dashboard login — Sitting B verifies them.
// Nothing on this board is asserted without one of those three
// evidences, and no state is ever upgraded by hope.
//
// Gate: the owner gate (requireOwner in src/lib/adminVerifications.ts)
// — role 'admin' OR the founder's own account id. Fails closed.
//
// SERVER-ONLY: imports the SES sender lib. No client component may
// import this file; the board reaches the browser only through
// GET /api/admin/launch-readiness after the gate.
import { isMissingSchemaError } from "./apiErrors";
import { isEmailConfigured, missingEmailEnvs } from "./email";
import { GUIDED_DIY_AVAILABLE_FORM_CODES } from "./stripePrices";
import {
  requireOwner,
  type AdminCaller,
  type AdminClient,
} from "./adminVerifications";

export type ReadinessState =
  | "ready"
  | "missing"
  | "gated"
  | "unprobeable"
  | "error";

export type ReadinessEvidence = "probe" | "env" | "code";

export interface ReadinessLine {
  key: string;
  label: string;
  state: ReadinessState;
  evidence: ReadinessEvidence;
  detail: string;
}

export interface LaunchReadiness {
  checkedAt: string;
  lines: ReadinessLine[];
  /** Plain sentences computed FROM the line states — never typed
   *  independently of them. */
  verdicts: string[];
}

type TableProbe = "ready" | "missing" | "error";

/** Probe one table the way the opt-out probe does: a real select;
 *  "ready" only when it answers; a missing-schema error (42P01 /
 *  42703, by Postgres CODE — src/lib/apiErrors.ts) means the
 *  migration has not run; anything else is an honest "error". */
async function probeTable(
  admin: AdminClient,
  table: string
): Promise<TableProbe> {
  try {
    const { error } = await admin.from(table).select("id").limit(1);
    if (!error) return "ready";
    return isMissingSchemaError(error) ? "missing" : "error";
  } catch (error) {
    return isMissingSchemaError(error) ? "missing" : "error";
  }
}

function envPresent(name: string): boolean {
  return Boolean(process.env[name]?.trim());
}

function migrationLine(
  key: string,
  label: string,
  probe: TableProbe,
  readyDetail: string,
  missingDetail: string
): ReadinessLine {
  if (probe === "ready")
    return { key, label, state: "ready", evidence: "probe", detail: readyDetail };
  if (probe === "missing")
    return {
      key,
      label,
      state: "missing",
      evidence: "probe",
      detail: missingDetail,
    };
  return {
    key,
    label,
    state: "error",
    evidence: "probe",
    detail:
      "The check itself failed, so this link's state cannot be proven either way. Nothing is assumed — the board reports the check failure, not a guess.",
  };
}

/** Build the board. Owner gate first; every probe runs only after
 *  the gate passes. */
export async function getLaunchReadiness(
  admin: AdminClient,
  caller: AdminCaller | null
): Promise<{ status: number; body: Record<string, unknown> }> {
  const gateError = requireOwner(caller);
  if (gateError) {
    return {
      status: caller ? 403 : 401,
      body: { ok: false, error: gateError },
    };
  }

  const [lockboxProbe, deskProbe, optOutProbe, signoffProbe] =
    await Promise.all([
      probeTable(admin, "uscis_filing_addresses"),
      probeTable(admin, "filing_desk_cases"),
      probeTable(admin, "email_opt_outs"),
      probeTable(admin, "supervisor_signoffs"),
    ]);

  const stripeSecret = envPresent("STRIPE_SECRET_KEY");
  const stripePublishable = envPresent("STRIPE_PUBLISHABLE_KEY");
  const webhookSecret = envPresent("STRIPE_WEBHOOK_SECRET");
  const sesReady = isEmailConfigured();
  const sesMissing = missingEmailEnvs();
  const aiKey = envPresent("OPENROUTER_API_KEY");
  const guidedForms = GUIDED_DIY_AVAILABLE_FORM_CODES;

  const lines: ReadinessLine[] = [
    {
      key: "stripe_keys",
      label: "Stripe keys (taking money)",
      state: stripeSecret && stripePublishable ? "ready" : "missing",
      evidence: "env",
      detail:
        stripeSecret && stripePublishable
          ? "Both Stripe keys are set in this deployment (secret + publishable — presence checked, values never read out). Checkout can be created."
          : `Not all Stripe keys are set in this deployment (missing: ${[
              !stripeSecret ? "STRIPE_SECRET_KEY" : null,
              !stripePublishable ? "STRIPE_PUBLISHABLE_KEY" : null,
            ]
              .filter(Boolean)
              .join(", ")}). Until they are set, checkout cannot be created and no money can be taken.`,
    },
    {
      key: "stripe_webhook_secret",
      label: "Stripe webhook secret (recording money)",
      state: webhookSecret ? "ready" : "missing",
      evidence: "env",
      detail: webhookSecret
        ? "STRIPE_WEBHOOK_SECRET is set, so the webhook route can verify Stripe's signature and record a completed payment. A payment is only ever recorded through that verified webhook — never from a success page."
        : "STRIPE_WEBHOOK_SECRET is not set. The webhook route refuses every call while it is unset (501, fail closed), so Stripe could collect a payment the platform never records. This is the one link that must be green before real money moves.",
    },
    {
      key: "stripe_webhook_endpoint",
      label: "Stripe webhook endpoint registration",
      state: "unprobeable",
      evidence: "code",
      detail:
        "Cannot be probed from here: whether the endpoint https://immigration.niptei.com/app/api/stripe/webhook is registered in the Stripe Dashboard (with checkout.session.completed switched on) lives behind the founder's Dashboard login. The receiving route IS in this build and rejects unsigned calls. Sitting B verifies the registration — do not treat this line as green until she has seen it there.",
    },
    {
      key: "payment_methods",
      label: "Payment methods clients see",
      state: "unprobeable",
      evidence: "code",
      detail:
        "The code never pins payment_method_types (proven by smoke-stripe §10): Checkout shows whatever the immigration Stripe account has enabled in the Dashboard — cards, Link, the wallets, Cash App Pay. Which of those are switched on cannot be probed from the code — Sitting B verifies them in the Dashboard. On the code side, ACH bank debit is safe to enable: its settlement and failure events are handled by the same recording path as a card payment, exactly once (the Dec 12 ACH build); whether it is switched on is again a Dashboard state this board cannot see.",
    },
    migrationLine(
      "migration_0061_lockbox",
      "Migration 0061 — lockbox address table",
      lockboxProbe,
      "The uscis_filing_addresses table answers. The app also carries its own verified copy of the same 9 rows, so shipments work either way — this line proves the database mirror is in place.",
      "Migration 0061 has not run yet (Sitting A). Shipments still work — the app reads its built-in verified lockbox list — but the database table is not there."
    ),
    migrationLine(
      "migration_0062_filing_desk",
      "Migration 0062 — Filing Desk tables",
      deskProbe,
      "The filing_desk_cases table answers. The Filing Desk can hold real attorney cases.",
      "Migration 0062 has not run yet (Sitting A). Until it does, the Filing Desk answers honestly that it is not ready, and no attorney case can be stored."
    ),
    migrationLine(
      "migration_0063_opt_outs",
      "Migration 0063 — email opt-out storage",
      optOutProbe,
      "The email_opt_outs table answers, so an unsubscribe can be recorded and checked. The nurture sending blocker lifts itself when this probe passes.",
      "Migration 0063 has not run yet (Sitting A). The /unsubscribe page is live, but its storage is not — an opt-out cannot be recorded or checked, so no nurture email may send (suppression is fail-closed)."
    ),
    migrationLine(
      "migration_0053_signoff",
      "Migration 0053 — supervisor sign-off table",
      signoffProbe,
      "The supervisor_signoffs table answers. A law student's work can be submitted and signed off.",
      "Migration 0053 has not run yet (Sitting A). Until it does, the sign-off route answers honestly that the migration is pending, and the export gate stays closed for student-assigned cases only."
    ),
    {
      key: "ses_email",
      label: "Email sending (AWS SES)",
      state: sesReady ? "ready" : "gated",
      evidence: "env",
      detail: sesReady
        ? "The SES keys are set in this deployment, so platform email can be attempted. (Whether the niptei.com identity is verified and out of sandbox is proven by the first real sends — a failed send records its real state, never a fake success.)"
        : `Email sending is off: the SES keys are not set in this deployment (missing: ${sesMissing.join(", ")}). Confirmation and notice emails record "not configured" instead of sending — nothing is faked. Sitting C (the founder's SES sitting) turns this on.`,
    },
    {
      key: "ask_niptei_ai",
      label: "Ask NIPTEI live AI (OpenRouter)",
      state: aiKey ? "ready" : "gated",
      evidence: "env",
      detail: aiKey
        ? "OPENROUTER_API_KEY is present in this deployment (presence checked, value never read out)."
        : "OPENROUTER_API_KEY is not set. The assistant answers from the locked FAQ and form guides instead and never returns a fake AI answer. The founder pastes the key in Vercel herself — it never travels through chat.",
    },
    {
      key: "guided_diy_gate",
      label: "Guided DIY courses open for sale",
      state: guidedForms.length > 0 ? "ready" : "gated",
      evidence: "code",
      detail:
        guidedForms.length > 0
          ? `Guided DIY is open for: ${guidedForms.join(", ")} — only forms whose teaching video is recorded and verified are on the list, and checkout accepts the course for those forms only.`
          : "No form's Guided DIY is open — the per-form list (GUIDED_DIY_AVAILABLE_FORM_CODES) is empty because no teaching video is recorded and verified yet. Checkout refuses Guided DIY for every form, and the refusal says so plainly.",
    },
    {
      key: "two_house_rls",
      label: "Two-House Law — database enforcement",
      state: "gated",
      evidence: "code",
      detail:
        "A fact about the shipped code, not a probe: the database-teeth migration now EXISTS in this build — 0068_itfw_two_house_admin_frame.sql (back-office #9) replaces the old blanket admin read with main-house-or-logged-grant reads. But a drafted migration is not an applied one: until the founder runs 0068 in Sitting A, the database still carries the old blanket read and tenant isolation rests on the application layer (src/lib/isolation.ts). This line turns ready only when 0068 has actually run — and only Sitting A can prove that; nothing here can probe it (the platform's own database client bypasses row-level security by design).",
    },
  ];

  const byKey = new Map(lines.map((l) => [l.key, l]));
  const verdicts: string[] = [];
  const keysReady =
    byKey.get("stripe_keys")?.state === "ready" &&
    byKey.get("stripe_webhook_secret")?.state === "ready";
  if (keysReady) {
    verdicts.push(
      "Taking and recording money: every link the code can check passes — keys set, webhook secret set, the recording path is the verified webhook only. The ONE link no code can check is the webhook endpoint's registration in the Stripe Dashboard (Sitting B). Until the founder has seen it there, treat the first real order as the proof, watched by hand."
    );
  } else {
    const blockers: string[] = [];
    if (byKey.get("stripe_keys")?.state !== "ready")
      blockers.push("the Stripe keys are not all set");
    if (byKey.get("stripe_webhook_secret")?.state !== "ready")
      blockers.push("the webhook secret is not set, so a payment could never be recorded");
    verdicts.push(
      `Taking and recording money: NOT ready — ${blockers.join("; ")}. No real order should be taken until these pass.`
    );
  }
  if (deskProbe !== "ready")
    verdicts.push(
      "Filing Desk: not ready — migration 0062 (Sitting A) is the only thing between the built Desk and real attorney cases."
    );
  else verdicts.push("Filing Desk: ready — its tables answer.");
  if (optOutProbe !== "ready" || !sesReady)
    verdicts.push(
      "Follow-up email: cannot send yet — it needs BOTH the opt-out storage (migration 0063) and SES switched on (Sitting C). The blocker is honest and lifts itself when both probes pass."
    );
  else
    verdicts.push(
      "Follow-up email: the opt-out storage answers and SES is configured, so the sending gates can pass."
    );
  verdicts.push(
    "Tenant isolation: application-layer only today. The database-teeth migration is the known gap — it belongs before tenant scale-up, not before the founder's own first orders."
  );

  const readiness: LaunchReadiness = {
    checkedAt: new Date().toISOString(),
    lines,
    verdicts,
  };
  return { status: 200, body: { ok: true, readiness } };
}
