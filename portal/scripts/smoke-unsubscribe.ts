// Smoke — /unsubscribe + email opt-out storage (Dec 12, 2026).
//
// Guards the standing pre-send blocker fix:
//   * The page is public and no-login, one email field + one
//     button, with the honest unavailable state (nothing recorded,
//     phone/email route) instead of a fake success.
//   * Storage is migration 0063: one row per address (citext
//     UNIQUE), source + timestamp, RLS on with no public policies.
//   * The store logic: recorded / already_recorded (no twin rows)
//     / storage_unavailable (never a pretended success).
//   * Suppression is law in the nurture drafting path: an
//     opted-out lead gets no drafts, and a FAILED opt-out check
//     also yields no drafts (fail closed).
//   * The Marketing panel blocker is driven by the real storage
//     probe — the old hard-coded blocker string is gone.
//   * Every printed unsubscribe address is the one real URL:
//     the nurture draft line and the static site's bulk preview
//     both print immigration.niptei.com/app/unsubscribe, and the
//     legacy thefeetwashers.com/unsubscribe print is gone.

import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  createOptOutStore,
  buildSuppressedLeadNurtureSequence,
  normalizeEmail,
  partitionRecipientsByOptOut,
  type OptOutTable,
} from "../src/lib/emailOptOut";
import {
  buildLeadNurtureSequence,
  NURTURE_UNSUBSCRIBE_LINE,
  type NurtureLead,
} from "../src/lib/leadNurture";
import { UNSUBSCRIBE_URL } from "../src/lib/seo";
import {
  UNSUBSCRIBE_COPY,
  UNSUBSCRIBE_TRANSLATION_REVIEW_NOTE,
  parseUnsubscribeLang,
  type UnsubscribeLang,
} from "../src/lib/unsubscribeCopy";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = join(root, "..");
const read = (rel: string) => readFileSync(join(root, rel), "utf8");
let passed = 0;
function check(name: string, fn: () => void | Promise<void>) {
  return Promise.resolve()
    .then(fn)
    .then(() => {
      passed += 1;
      console.log(`  ok ${passed}. ${name}`);
    });
}

console.log("smoke-unsubscribe");

// --- Fake opt-out table (in-memory) -----------------------------------------
function fakeTable(failWith?: unknown) {
  const rows = new Map<string, { id: string }>();
  let inserts = 0;
  const table: OptOutTable = {
    async findByEmail(email) {
      if (failWith) throw failWith;
      return rows.get(email) ?? null;
    },
    async insert(email) {
      if (failWith) throw failWith;
      inserts += 1;
      const row = { id: `row-${rows.size + 1}` };
      rows.set(email, row);
      return row;
    },
    async probe() {
      if (failWith) throw failWith;
    },
  };
  return { table, rows, insertCount: () => inserts };
}

const MISSING_TABLE = { code: "42P01", message: "relation does not exist" };

async function main() {
  // --- 1. The one real URL ---------------------------------------------------
  await check("UNSUBSCRIBE_URL is the one real address", () => {
    assert.equal(UNSUBSCRIBE_URL, "https://immigration.niptei.com/app/unsubscribe");
    assert.ok(
      NURTURE_UNSUBSCRIBE_LINE.includes(UNSUBSCRIBE_URL),
      "every nurture draft prints the real unsubscribe URL",
    );
  });

  await check("no placeholder unsubscribe token survives anywhere", () => {
    assert.ok(!read("src/lib/leadNurture.ts").includes("{{unsubscribe_url}}"));
    assert.ok(!read("src/app/api/owner-panels/route.ts").includes("{{unsubscribe_url}}"));
  });

  // --- 2. Migration 0063 ------------------------------------------------------
  await check("migration 0063 creates the opt-out store, one row per address", () => {
    const sql = readFileSync(
      join(repoRoot, "supabase/migrations/0063_itfw_email_opt_outs.sql"),
      "utf8",
    );
    assert.ok(sql.includes("create table if not exists public.email_opt_outs"));
    assert.ok(sql.includes("email citext not null unique"), "one row per address, case-insensitive");
    assert.ok(sql.includes("'unsubscribe_page'") && sql.includes("'reply_stop'"));
    assert.ok(sql.includes("created_at timestamptz not null default now()"));
    assert.ok(sql.includes("enable row level security"));
    assert.ok(!/create policy/i.test(sql), "no public policies — service-role API only");
    assert.ok(sql.includes("NOT APPLIED"), "the founder-run gate is stated in the migration");
  });

  // --- 3. The page: public, no-login, one action ------------------------------
  await check("the /unsubscribe page exists, is noindex, and needs no login", () => {
    const page = read("src/app/unsubscribe/page.tsx");
    assert.ok(page.includes("UnsubscribeForm"));
    assert.ok(page.includes("index: false"), "utility page stays out of the index");
    assert.ok(!page.includes("resolveDiyCaller"), "no caller resolution — no login");
    assert.ok(!page.includes("getSupabase"), "the page itself touches no database");
  });

  await check("the form is one field + one button, with honest states", () => {
    const form = read("src/components/unsubscribe/UnsubscribeForm.tsx");
    assert.equal(
      (form.match(/type="submit"/g) ?? []).length,
      1,
      "exactly one submit button — no maze",
    );
    assert.ok(form.includes('apiUrl("/api/unsubscribe")'), "posts through the basePath helper");
    assert.equal(
      (form.match(/<button/g) ?? []).length,
      1,
      "one button total — no confirmation maze, no second step",
    );
    assert.ok(form.includes("storage_unavailable") || form.includes("unavailable"));
    const copy = read("src/lib/unsubscribeCopy.ts");
    assert.ok(copy.includes("(772) 971-6129"), "the unavailable state gives the phone route");
    assert.ok(copy.includes("nipteiapp@gmail.com"), "and the email route");
  });

  await check("copy is complete in EN / ES / HT with the review note", () => {
    const langs: UnsubscribeLang[] = ["en", "es", "ht"];
    for (const lang of langs) {
      const c = UNSUBSCRIBE_COPY[lang];
      for (const key of Object.keys(UNSUBSCRIBE_COPY.en) as (keyof typeof c)[]) {
        assert.ok(c[key].trim().length > 0, `${lang}.${key} is present`);
      }
    }
    assert.equal(UNSUBSCRIBE_TRANSLATION_REVIEW_NOTE.en, "");
    assert.ok(UNSUBSCRIBE_TRANSLATION_REVIEW_NOTE.es.length > 0);
    assert.ok(UNSUBSCRIBE_TRANSLATION_REVIEW_NOTE.ht.length > 0);
    assert.equal(parseUnsubscribeLang("es"), "es");
    assert.equal(parseUnsubscribeLang("ht"), "ht");
    assert.equal(parseUnsubscribeLang("fr"), "en", "unknown languages fall back to English");
    assert.equal(parseUnsubscribeLang(undefined), "en");
  });

  // --- 4. The API route ---------------------------------------------------------
  await check("the API route is rate-limited, audited, and honestly stated", () => {
    const route = read("src/app/api/unsubscribe/route.ts");
    assert.ok(route.includes("checkRateLimit"), "public route is rate limited");
    assert.ok(route.includes('status: "storage_unavailable"') && route.includes("503"));
    assert.ok(route.includes("Migration 0063"), "the 503 names the migration that unlocks it");
    assert.ok(route.includes('"email_opt_out_recorded"'), "the opt-out is audit-logged");
    assert.ok(route.includes("createSupabaseOptOutStore"), "writes go through the store");
    assert.ok(
      read("src/lib/auditLog.ts").includes('"email_opt_out_recorded"'),
      "the audit action exists in the union",
    );
  });

  // --- 5. Store logic -----------------------------------------------------------
  await check("record: first opt-out records, second finds the same row", async () => {
    const fake = fakeTable();
    const store = createOptOutStore(fake.table);
    const first = await store.record("Person@Example.com", "unsubscribe_page");
    assert.equal(first.status, "recorded");
    const second = await store.record("person@example.com", "reply_stop");
    assert.equal(second.status, "already_recorded");
    assert.equal(fake.insertCount(), 1, "no twin row is ever inserted");
    assert.equal(fake.rows.size, 1);
  });

  await check("record: missing storage reports unavailable, never success", async () => {
    const store = createOptOutStore(fakeTable(MISSING_TABLE).table);
    const result = await store.record("a@b.com", "unsubscribe_page");
    assert.equal(result.status, "storage_unavailable");
  });

  await check("normalizeEmail trims, lowercases, and rejects non-addresses", () => {
    assert.equal(normalizeEmail("  Ana@Example.COM "), "ana@example.com");
    assert.equal(normalizeEmail("not-an-email"), null);
    assert.equal(normalizeEmail(""), null);
    assert.equal(normalizeEmail(42), null);
    assert.equal(normalizeEmail("a@b"), null);
  });

  await check("partition: opted-out addresses are suppressed, others pass", async () => {
    const fake = fakeTable();
    const store = createOptOutStore(fake.table);
    await store.record("out@example.com", "unsubscribe_page");
    const part = await partitionRecipientsByOptOut(store, [
      "out@example.com",
      "in@example.com",
    ]);
    assert.deepEqual(part.suppressed, ["out@example.com"]);
    assert.deepEqual(part.allowed, ["in@example.com"]);
    assert.equal(part.checkFailed, false);
  });

  await check("partition: a failed check allows NOBODY (fail closed)", async () => {
    const store = createOptOutStore(fakeTable(MISSING_TABLE).table);
    const part = await partitionRecipientsByOptOut(store, ["in@example.com"]);
    assert.equal(part.checkFailed, true);
    assert.deepEqual(part.allowed, []);
  });

  // --- 6. Nurture suppression ---------------------------------------------------
  const baseLead: NurtureLead = {
    fullName: "Fake Person",
    preferredLanguage: "en",
    serviceRequested: "I-485",
    formCode: "I-485",
    nurtureOptIn: true,
    email: "lead@example.com",
  };

  await check("builder: an opted-out lead gets no drafts, opt-in or not", () => {
    const seq = buildLeadNurtureSequence({ ...baseLead, optedOut: true });
    assert.equal(seq.emails.length, 0);
    assert.equal(seq.suppressed, true);
    assert.equal(seq.suppressionReason, "opted_out");
  });

  await check("wrapper: an address on the list suppresses the sequence", async () => {
    const fake = fakeTable();
    const store = createOptOutStore(fake.table);
    await store.record("lead@example.com", "nurture_email_link");
    const seq = await buildSuppressedLeadNurtureSequence(baseLead, store);
    assert.equal(seq.emails.length, 0);
    assert.equal(seq.suppressed, true);
    assert.equal(seq.suppressionReason, "opted_out");
  });

  await check("wrapper: a failed opt-out check drafts NOTHING (fail closed)", async () => {
    const store = createOptOutStore(fakeTable(MISSING_TABLE).table);
    const seq = await buildSuppressedLeadNurtureSequence(baseLead, store);
    assert.equal(seq.emails.length, 0);
    assert.equal(seq.suppressed, true);
    assert.equal(seq.suppressionReason, "check_failed");
  });

  await check("wrapper: a clean address drafts normally", async () => {
    const store = createOptOutStore(fakeTable().table);
    const seq = await buildSuppressedLeadNurtureSequence(baseLead, store);
    assert.ok(seq.emails.length > 0);
    assert.equal(seq.suppressed, false);
    assert.ok(
      seq.emails.every((e) => e.body.includes(UNSUBSCRIBE_URL)),
      "every drafted email prints the real unsubscribe URL",
    );
  });

  // --- 7. The panel blocker is probe-driven --------------------------------------
  await check("owner-panels: the blocker comes from the real probe", () => {
    const route = read("src/app/api/owner-panels/route.ts");
    assert.ok(route.includes("probeEmailOptOutStorage"), "the route probes the storage");
    assert.ok(
      !route.includes("no working /unsubscribe page yet"),
      "the old hard-coded blocker string is gone",
    );
    assert.ok(route.includes('sendingBlocked: optOutProbe !== "ready"'));
    assert.ok(route.includes("migration 0063"), "the standing blocker names the missing migration");
    const panel = read("src/components/preparer/MarketingEnginePanel.tsx");
    assert.ok(panel.includes("optOutsRecorded"), "the panel shows the recorded count when ready");
  });

  // --- 8. The static site's printed address --------------------------------------
  await check("static site prints the real URL, not the legacy 404", () => {
    const html = readFileSync(join(repoRoot, "static-site/index.html"), "utf8");
    assert.ok(html.includes("immigration.niptei.com/app/unsubscribe"));
    assert.ok(!html.includes("thefeetwashers.com/unsubscribe"));
  });

  console.log(`smoke-unsubscribe: ${passed} checks passed`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
