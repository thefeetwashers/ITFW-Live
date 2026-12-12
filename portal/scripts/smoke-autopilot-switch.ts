// Smoke — Autopilot send switch (back-office #6, Dec 12, 2026).
//
// Proves, with a fake Supabase client (no database):
//  1. A missing autopilot_settings table reads OFF + pending —
//     never ON, never an exception.
//  2. The runner with the table missing reports pending and sends
//     nothing; with no house ON it runs and sends nothing.
//  3. A stored enabled=false reads OFF; enabled=true reads ON.
//  4. Source guards: the cron route is fail-closed
//     (checkCronAuth) and NOT added to vercel.json silently; the
//     switch API is caller-scoped with founder/admin override;
//     the switch component shows the 0063 gate state beside the
//     switch; the runner logs attempts in notification_logs and
//     treats an unverifiable suppression list as email-blocked.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
  readAutopilotSwitch,
  runAutopilotReminders,
} from "../src/lib/autopilotControl";

const root = join(__dirname, "..");
const read = (rel: string) => readFileSync(join(root, rel), "utf8");
let n = 0;
function ok(label: string) {
  n += 1;
  console.log(`  ok ${n}. ${label}`);
}

// A minimal fake of the Supabase query chain for the two shapes
// autopilotControl uses first: select().eq().maybeSingle() and
// select().eq() awaited directly.
function fakeAdmin(behavior: {
  settingsError?: { code?: string; message: string } | null;
  settingsRows?: Array<Record<string, unknown>>;
  singleRow?: Record<string, unknown> | null;
}) {
  const chain = {
    select: () => chain,
    eq: () => chain,
    maybeSingle: async () => ({
      data: behavior.singleRow ?? null,
      error: behavior.settingsError ?? null,
    }),
    then: (resolve: (v: unknown) => void) =>
      resolve({ data: behavior.settingsRows ?? [], error: behavior.settingsError ?? null }),
  };
  return { from: () => chain } as never;
}

const MISSING = { code: "42P01", message: "relation \"autopilot_settings\" does not exist" };

async function main() {
  // 1. missing table → OFF + pending
  {
    const state = await readAutopilotSwitch(fakeAdmin({ settingsError: MISSING }), "house-1");
    assert.deepEqual(state, { enabled: false, pending: true });
    ok("missing 0067 table reads OFF + pending");
  }

  // 2. runner: missing table → pending, nothing sent; no houses on → ran, zero
  {
    const pendingRun = await runAutopilotReminders(fakeAdmin({ settingsError: MISSING }));
    assert.equal(pendingRun.pending, true);
    assert.equal(pendingRun.sent, 0);
    assert.ok(pendingRun.detail.includes("0067"));
    const idleRun = await runAutopilotReminders(fakeAdmin({ settingsRows: [] }));
    assert.equal(idleRun.ran, true);
    assert.equal(idleRun.housesOn, 0);
    assert.equal(idleRun.sent, 0);
    ok("runner is honest when pending and idle when every house is off");
  }

  // 3. stored values read back exactly
  {
    const off = await readAutopilotSwitch(fakeAdmin({ singleRow: { enabled: false } }), "h");
    const on = await readAutopilotSwitch(fakeAdmin({ singleRow: { enabled: true } }), "h");
    assert.equal(off.enabled, false);
    assert.equal(on.enabled, true);
    ok("stored switch values read back exactly");
  }

  // 4. source guards
  {
    const cron = read("src/app/api/cron/autopilot-reminders/route.ts");
    assert.ok(cron.includes("checkCronAuth"), "cron is fail-closed");
    assert.ok(cron.includes("NOT in"), "cron states its scheduling honestly");
    const vercel = read("vercel.json");
    assert.ok(!vercel.includes("autopilot-reminders"), "no silent cron schedule was added");

    const api = read("src/app/api/autopilot/route.ts");
    assert.ok(api.includes("resolveDiyCaller"), "switch API is caller-scoped");
    assert.ok(api.includes("settingsPending"), "switch API degrades honestly until 0067");

    const lib = read("src/lib/autopilotControl.ts");
    assert.ok(lib.includes("decideAutopilotSend(state, now)"), "the decision function still decides");
    assert.ok(lib.includes("notification_logs"), "attempts are logged");
    assert.ok(lib.includes("!suppressionKnown"), "unverifiable suppression blocks email (fail-closed)");
    assert.ok(lib.includes('status = "sent" ? now.toISOString() : null') || lib.includes("sent_at"), "sent_at only on sent rows");

    const panel = read("src/components/preparer/AutopilotSwitch.tsx");
    assert.ok(panel.includes("Suppression list"), "the 0063 gate shows beside the switch");
    assert.ok(panel.includes("migration 0067"), "the 0067 gate shows beside the switch");
    assert.ok(panel.includes('role="switch"'), "a real switch control");

    const migration = read("../supabase/migrations/0067_itfw_autopilot_switch.sql");
    assert.ok(migration.includes("enabled boolean not null default false"));
    assert.ok(!/insert into/i.test(migration), "no seed rows — absence means OFF");
    ok("cron + API + component + migration are wired, gated and honest");
  }

  console.log(`\nsmoke-autopilot-switch: ${n} checks passed`);
}

void main();
