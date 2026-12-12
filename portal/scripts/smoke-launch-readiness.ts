// Smoke test: LAUNCH READINESS BOARD (Dec 12, 2026 — Expert
// Additions Round 2, item 1). Run with:
//   npx -y tsx scripts/smoke-launch-readiness.ts
//
// FAKE DATA ONLY. No real Supabase, Stripe, SES or USCIS call is
// made: the lib is driven through an in-memory fake AdminClient
// (the smoke-owner-view pattern), env vars are set/cleared in this
// process only, and the route is called with Supabase env cleared
// (501, fail closed). Nothing is charged, sent, or written.
//
// Proves:
//   1. The owner gate: founder login (role 'preparer', founder id)
//      and admin pass; a tenant preparer gets 403; no caller 401.
//   2. Probed lines: with every table answering, all four migration
//      lines are "ready"; when filing_desk_cases answers with a
//      42P01 missing-schema error, its line — and only its line —
//      turns "missing", and the Desk verdict follows it.
//   3. Env lines are presence-only: with the Stripe/SES/AI envs set,
//      those lines are "ready"/"gated" as appropriate; cleared,
//      they fall honestly and the money verdict says NOT ready.
//   4. The lines no code can prove stay "unprobeable" (webhook
//      endpoint registration, Dashboard payment methods), the
//      Two-House RLS line stays "gated" (a code fact: migration
//      0068 is drafted in the tree, Sitting A applies it), and the
//      Guided DIY line is "gated" while the form list is empty.
//   5. Route level: GET /api/admin/launch-readiness with Supabase
//      env cleared -> 501. Source guards: the page is noindex, the
//      Owner landing links the board, and the lib names no secret
//      value pattern anywhere.
//
// This script is excluded from tsc (see tsconfig.json "exclude").
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { FOUNDER_ACCOUNT_ID } from "../src/lib/founder";
import {
  getLaunchReadiness,
  type LaunchReadiness,
  type ReadinessLine,
} from "../src/lib/launchReadiness";
import type {
  AdminClient,
  AdminCaller,
  DbResult,
} from "../src/lib/adminVerifications";
import { GET as readinessGet } from "../src/app/api/admin/launch-readiness/route";

function file(rel: string): string {
  return readFileSync(`${__dirname}/${rel}`, "utf8");
}

let passed = 0;
function check(name: string, cond: boolean) {
  assert.ok(cond, name);
  passed += 1;
  console.log(`PASS ${name}`);
}

// ------------------------------------------------------------------
// Fake AdminClient: a table -> error map. A null error means the
// table answered; a { code: "42P01" } error means the migration has
// not run (isMissingSchemaError reads the Postgres CODE).
// ------------------------------------------------------------------
class FakeQuery {
  constructor(private readonly result: DbResult) {}
  insert(): FakeQuery {
    return this;
  }
  update(): FakeQuery {
    return this;
  }
  select(): FakeQuery {
    return this;
  }
  eq(): FakeQuery {
    return this;
  }
  in(): FakeQuery {
    return this;
  }
  order(): FakeQuery {
    return this;
  }
  limit(): FakeQuery {
    return this;
  }
  async single(): Promise<DbResult> {
    return this.result;
  }
  async maybeSingle(): Promise<DbResult> {
    return this.result;
  }
  then<TResult1 = DbResult, TResult2 = never>(
    onfulfilled?:
      | ((value: DbResult) => TResult1 | PromiseLike<TResult1>)
      | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
  ): Promise<TResult1 | TResult2> {
    return Promise.resolve(this.result).then(onfulfilled, onrejected);
  }
}

function fakeAdmin(tableErrors: Record<string, { message: string; code?: string } | null>): AdminClient {
  return {
    from(table: string) {
      const err = tableErrors[table] ?? null;
      return new FakeQuery({ data: [], error: err }) as never;
    },
  } as unknown as AdminClient;
}

const ALL_TABLES_READY: Record<string, null> = {
  uscis_filing_addresses: null,
  filing_desk_cases: null,
  email_opt_outs: null,
  supervisor_signoffs: null,
};

const FOUNDER: AdminCaller = { accountId: FOUNDER_ACCOUNT_ID, role: "preparer" };
const ADMIN: AdminCaller = { accountId: "admin-account-id", role: "admin" };
const TENANT: AdminCaller = { accountId: "tenant-preparer-id", role: "preparer" };

const ENV_KEYS = [
  "STRIPE_SECRET_KEY",
  "STRIPE_PUBLISHABLE_KEY",
  "STRIPE_WEBHOOK_SECRET",
  "AWS_ACCESS_KEY_ID",
  "AWS_SECRET_ACCESS_KEY",
  "OPENROUTER_API_KEY",
] as const;
const savedEnv: Record<string, string | undefined> = {};
for (const k of ENV_KEYS) savedEnv[k] = process.env[k];
function setAllEnvs() {
  for (const k of ENV_KEYS) process.env[k] = "smoke-value";
}
function clearAllEnvs() {
  for (const k of ENV_KEYS) delete process.env[k];
}
function restoreEnvs() {
  for (const k of ENV_KEYS) {
    if (savedEnv[k] === undefined) delete process.env[k];
    else process.env[k] = savedEnv[k];
  }
}

function line(body: Record<string, unknown>, key: string): ReadinessLine {
  const readiness = body.readiness as LaunchReadiness;
  const found = readiness.lines.find((l) => l.key === key);
  assert.ok(found, `line ${key} exists`);
  return found as ReadinessLine;
}

async function main() {
  // --- 1. The gate -------------------------------------------------
  setAllEnvs();
  {
    const noCaller = await getLaunchReadiness(fakeAdmin(ALL_TABLES_READY), null);
    check("no caller -> 401", noCaller.status === 401);
    const tenant = await getLaunchReadiness(fakeAdmin(ALL_TABLES_READY), TENANT);
    check("tenant preparer -> 403", tenant.status === 403);
    check(
      "tenant body carries no lines",
      !("readiness" in (tenant.body as Record<string, unknown>))
    );
    const founder = await getLaunchReadiness(fakeAdmin(ALL_TABLES_READY), FOUNDER);
    check("founder login -> 200", founder.status === 200);
    const admin = await getLaunchReadiness(fakeAdmin(ALL_TABLES_READY), ADMIN);
    check("admin login -> 200", admin.status === 200);
  }

  // --- 2. Everything green that can be green -----------------------
  {
    const { body } = await getLaunchReadiness(fakeAdmin(ALL_TABLES_READY), FOUNDER);
    check("stripe_keys ready", line(body, "stripe_keys").state === "ready");
    check(
      "stripe_webhook_secret ready",
      line(body, "stripe_webhook_secret").state === "ready"
    );
    for (const key of [
      "migration_0061_lockbox",
      "migration_0062_filing_desk",
      "migration_0063_opt_outs",
      "migration_0053_signoff",
    ]) {
      check(`${key} ready (probed)`, line(body, key).state === "ready");
      check(`${key} evidence is probe`, line(body, key).evidence === "probe");
    }
    check("ses ready", line(body, "ses_email").state === "ready");
    check("ask niptei ready", line(body, "ask_niptei_ai").state === "ready");
    check(
      "guided diy gated while the form list is empty",
      line(body, "guided_diy_gate").state === "gated"
    );
    check(
      "webhook endpoint unprobeable",
      line(body, "stripe_webhook_endpoint").state === "unprobeable"
    );
    check(
      "payment methods unprobeable",
      line(body, "payment_methods").state === "unprobeable"
    );
    check(
      "two-house RLS gated on Sitting A (code fact)",
      line(body, "two_house_rls").state === "gated" &&
        line(body, "two_house_rls").evidence === "code" &&
        line(body, "two_house_rls").detail.includes("0068")
    );
    const readiness = body.readiness as LaunchReadiness;
    check(
      "money verdict passes with the Dashboard caveat",
      readiness.verdicts[0].includes("every link the code can check passes") &&
        readiness.verdicts[0].includes("Sitting B")
    );
    check(
      "follow-up verdict green when 0063 + SES pass",
      readiness.verdicts.some((v) => v.startsWith("Follow-up email: the opt-out storage answers"))
    );
  }

  // --- 3. One migration missing ------------------------------------
  {
    const tables = {
      ...ALL_TABLES_READY,
      filing_desk_cases: { message: "relation does not exist", code: "42P01" },
    };
    const { body } = await getLaunchReadiness(fakeAdmin(tables), FOUNDER);
    check(
      "0062 line missing on 42P01",
      line(body, "migration_0062_filing_desk").state === "missing"
    );
    check(
      "0061 line still ready",
      line(body, "migration_0061_lockbox").state === "ready"
    );
    const readiness = body.readiness as LaunchReadiness;
    check(
      "desk verdict follows the probe",
      readiness.verdicts.some((v) => v.startsWith("Filing Desk: not ready"))
    );
  }

  // --- 4. Envs cleared ----------------------------------------------
  clearAllEnvs();
  {
    const { body } = await getLaunchReadiness(fakeAdmin(ALL_TABLES_READY), FOUNDER);
    check("stripe_keys missing", line(body, "stripe_keys").state === "missing");
    check(
      "webhook secret missing",
      line(body, "stripe_webhook_secret").state === "missing"
    );
    check("ses gated", line(body, "ses_email").state === "gated");
    check(
      "ses detail names the missing envs, never a value",
      line(body, "ses_email").detail.includes("AWS_ACCESS_KEY_ID") &&
        !line(body, "ses_email").detail.includes("smoke-value")
    );
    check("ask niptei gated", line(body, "ask_niptei_ai").state === "gated");
    const readiness = body.readiness as LaunchReadiness;
    check(
      "money verdict says NOT ready",
      readiness.verdicts[0].includes("NOT ready")
    );
  }
  setAllEnvs();

  // --- 5. Route fail-closed + source guards --------------------------
  {
    const savedUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const savedAnon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    const savedService = process.env.SUPABASE_SERVICE_ROLE_KEY;
    process.env.NEXT_PUBLIC_SUPABASE_URL = "";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "";
    const res = await readinessGet(new Request("http://localhost/api/admin/launch-readiness"));
    check("route 501 with Supabase unconfigured", res.status === 501);
    process.env.NEXT_PUBLIC_SUPABASE_URL = savedUrl;
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = savedAnon;
    process.env.SUPABASE_SERVICE_ROLE_KEY = savedService;
  }
  {
    const page = file("../src/app/admin/launch-readiness/page.tsx");
    check("page is noindex", page.includes("index: false"));
    const landing = file("../src/components/admin/OwnerLanding.tsx");
    check(
      "owner landing links the board",
      landing.includes("/admin/launch-readiness")
    );
    const lib = file("../src/lib/launchReadiness.ts");
    check(
      "lib contains no secret-value patterns",
      !/sk_(live|test)_/.test(lib) && !/whsec_/.test(lib)
    );
    const route = file("../src/app/api/admin/launch-readiness/route.ts");
    check(
      "route resolves the caller and calls the lib",
      route.includes("resolveAdminCaller") && route.includes("getLaunchReadiness")
    );
  }

  restoreEnvs();
  console.log(`\n${passed} assertions passed — launch readiness board.`);
}

main().catch((err) => {
  restoreEnvs();
  console.error("SMOKE FAILED:", err);
  process.exit(1);
});
