// Smoke test for the review-verdict delivery build
// (Dec 12, 2026 — Back-Office Sequence #1: "Deliver the verdict") —
// run with:
//   npx -y tsx scripts/smoke-review-verdict-delivery.ts
// (tsx is NOT a project dependency; it is fetched on demand for
// this test only.)
//
// What it proves, with FAKE data only — no Supabase call is made,
// no SES call is made (the senders are injected fakes), nothing is
// emailed to anyone:
//   1. ACCEPT decision -> the composed verdict lands in the case's
//      thread (messages row, verbatim body, addressed to the
//      case's own client) + a message_sends portal_chat row + an
//      email-leg row + a notification_logs entry (stage_key
//      document_accepted).
//   2. RETAKE decision -> the same delivery, with the reviewer's
//      reason VERBATIM in the thread body (Spanish fixture) and
//      stage_key document_retake_requested.
//   3. SES UNCONFIGURED (the founder gate, today) -> the email leg
//      is recorded "not_configured" — not sent, email not switched
//      on — in message_sends AND notification_logs, the SES sender
//      is never invoked, and the thread + log still land.
//   4. SES configured + send succeeds -> email leg "sent" in both
//      logs, provider message id recorded, sent_at set.
//   5. SES configured + send fails -> email leg "failed"; the
//      thread delivery still stands.
//   6. No client email on file -> sender never invoked, leg
//      recorded "not_configured" (nothing to fail), log written.
//   7. ISOLATION: a verdict delivered for House A's case writes
//      NOTHING that references House B's case or client, in any
//      table.
//   8. Source guards: the review route calls the delivery lib and
//      no longer carries the "does NOT send it" comment; the
//      review queue UI reads the delivery outcome; the delivery
//      lib forks no BYO sender of its own.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { SupabaseClient } from "@supabase/supabase-js";
import { onReviewDecision } from "../src/lib/missingDocAutopilot";
import {
  deliverReviewVerdict,
  verdictSenderRole,
  verdictStageKey,
  type VerdictDeliveryDeps,
} from "../src/lib/reviewVerdictDelivery";
import type {
  EmailSendResult,
  SendEmailArgs,
} from "../src/lib/email";

// ---------------------------------------------------------------------------
// In-memory fake Supabase client — the smoke-webhook-async fake,
// with insert .select().single() returning the inserted row (the
// chain insertCaseThreadMessage and the notification-log insert
// use).
// ---------------------------------------------------------------------------
type Row = Record<string, unknown>;
let idCounter = 0;

class FakeQuery {
  private op: "insert" | "update" | "select" | null = null;
  private insertRows: Row[] = [];
  private updateValues: Row = {};
  private filters: [string, unknown][] = [];
  private singleMode: "single" | "maybeSingle" | null = null;

  constructor(
    private store: Record<string, Row[]>,
    private table: string
  ) {}

  insert(rows: Row | Row[]): this {
    this.op = "insert";
    this.insertRows = Array.isArray(rows) ? rows : [rows];
    return this;
  }
  update(values: Row): this {
    this.op = "update";
    this.updateValues = values;
    return this;
  }
  select(_columns?: string): this {
    if (this.op === null) this.op = "select";
    return this;
  }
  eq(column: string, value: unknown): this {
    this.filters.push([column, value]);
    return this;
  }
  single(): this {
    this.singleMode = "single";
    return this;
  }
  maybeSingle(): this {
    this.singleMode = "maybeSingle";
    return this;
  }
  then<TResult1 = unknown, TResult2 = never>(
    onfulfilled?: ((value: unknown) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
  ): Promise<TResult1 | TResult2> {
    return Promise.resolve(this.run()).then(
      onfulfilled as never,
      onrejected as never
    );
  }

  private run(): { data: unknown; error: { message: string } | null } {
    const rows = this.store[this.table] ?? (this.store[this.table] = []);
    const match = (r: Row) => this.filters.every(([c, v]) => r[c] === v);
    if (this.op === "insert") {
      const inserted = this.insertRows.map((r) => ({
        ...r,
        id: r.id ?? `fake-${++idCounter}`,
      }));
      rows.push(...inserted);
      if (this.singleMode === "single") {
        return inserted.length === 1
          ? { data: inserted[0], error: null }
          : { data: null, error: { message: "single row expected" } };
      }
      if (this.singleMode === "maybeSingle") {
        return { data: inserted[0] ?? null, error: null };
      }
      return { data: inserted, error: null };
    }
    if (this.op === "update") {
      const targets = rows.filter(match);
      for (const t of targets) Object.assign(t, this.updateValues);
      return { data: targets, error: null };
    }
    const out = rows.filter(match);
    if (this.singleMode === "single") {
      return out.length === 1
        ? { data: out[0], error: null }
        : { data: null, error: { message: "single row expected" } };
    }
    if (this.singleMode === "maybeSingle") {
      return { data: out[0] ?? null, error: null };
    }
    return { data: out, error: null };
  }
}

function fakeAdmin(store: Record<string, Row[]>): SupabaseClient {
  return {
    from: (table: string) => new FakeQuery(store, table) as never,
  } as unknown as SupabaseClient;
}

// ---------------------------------------------------------------------------
// Fixtures — two houses. House B exists only so the isolation
// section can prove a House A verdict writes nothing for it.
// ---------------------------------------------------------------------------
const CASE_A = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const CLIENT_A = "a1111111-1111-1111-1111-111111111111";
const REVIEWER_A = "a2222222-2222-2222-2222-222222222222";
const CLIENT_A_EMAIL = "client-a@example.com";
const CASE_B = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const CLIENT_B = "b1111111-1111-1111-1111-111111111111";
const REVIEWER_B = "b2222222-2222-2222-2222-222222222222";

const RETAKE_NOTE_ES =
  "La foto está borrosa — por favor tome una foto nueva de toda la página, con las cuatro esquinas visibles.";

function sesOffDeps(spy: { calls: SendEmailArgs[] }): VerdictDeliveryDeps {
  return {
    isEmailConfigured: () => false,
    sendEmail: async (args: SendEmailArgs) => {
      spy.calls.push(args);
      return {
        ok: false,
        code: "email_not_configured",
        error: "must never be called when unconfigured",
      } as EmailSendResult;
    },
  };
}

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`ok ${passed} - ${name}`);
}

async function main() {
  // ------------------------------------------------------------------
  // 1. ACCEPT, SES unconfigured (today's founder-gated reality)
  // ------------------------------------------------------------------
  {
    const store: Record<string, Row[]> = {};
    const spy = { calls: [] as SendEmailArgs[] };
    const followUp = onReviewDecision(
      { plainName: "Passport photo" },
      "accepted",
      null,
      "en"
    );
    assert.ok(followUp);
    const delivery = await deliverReviewVerdict(
      fakeAdmin(store),
      {
        caseId: CASE_A,
        clientId: CLIENT_A,
        reviewerId: REVIEWER_A,
        reviewerRole: "preparer",
        followUp,
        clientEmail: CLIENT_A_EMAIL,
      },
      sesOffDeps(spy)
    );

    check("accept: thread delivered", () => {
      assert.equal(delivery.thread.delivered, true);
      assert.ok(delivery.thread.messageId);
    });
    check("accept: thread row is the composed verdict, verbatim", () => {
      const msgs = store.messages ?? [];
      assert.equal(msgs.length, 1);
      assert.equal(msgs[0].body_original, followUp.body);
      assert.ok(String(msgs[0].body_original).includes("Received — this one is good: Passport photo."));
    });
    check("accept: thread row addressed to the case's own client only", () => {
      const m = (store.messages ?? [])[0];
      assert.equal(m.case_id, CASE_A);
      assert.equal(m.recipient_id, CLIENT_A);
      assert.equal(m.recipient_role, "client");
      assert.equal(m.sender_id, REVIEWER_A);
      assert.equal(m.sender_role, "preparer");
      assert.equal(m.original_language, "en");
    });
    check("accept: message_sends carries portal_chat sent + email not_configured", () => {
      const sends = store.message_sends ?? [];
      const chat = sends.find((s) => s.channel === "portal_chat");
      const email = sends.find((s) => s.channel === "email");
      assert.ok(chat);
      assert.equal(chat.delivery_status, "sent");
      assert.equal(chat.message_id, (store.messages ?? [])[0].id);
      assert.ok(email);
      assert.equal(email.delivery_status, "not_configured");
      assert.equal(email.message_id, (store.messages ?? [])[0].id);
    });
    check("accept: notification_logs entry exists with honest not_configured state", () => {
      const logs = store.notification_logs ?? [];
      assert.equal(logs.length, 1);
      assert.equal(logs[0].case_id, CASE_A);
      assert.equal(logs[0].recipient_account_id, CLIENT_A);
      assert.equal(logs[0].channel, "email");
      assert.equal(logs[0].stage_key, "document_accepted");
      assert.equal(logs[0].status, "not_configured");
      assert.equal(logs[0].sent_at, null);
      assert.equal(delivery.notificationLog.recorded, true);
    });
    check("accept + SES off: sender never invoked, email leg honestly not sent", () => {
      assert.equal(spy.calls.length, 0);
      assert.equal(delivery.email.status, "not_configured");
      assert.match(delivery.email.detail, /Not sent — email is not switched on/);
    });
  }

  // ------------------------------------------------------------------
  // 2. RETAKE, SES unconfigured, Spanish — the reason verbatim
  // ------------------------------------------------------------------
  {
    const store: Record<string, Row[]> = {};
    const spy = { calls: [] as SendEmailArgs[] };
    const followUp = onReviewDecision(
      { plainName: "Birth certificate" },
      "retake_requested",
      RETAKE_NOTE_ES,
      "es"
    );
    assert.ok(followUp);
    const delivery = await deliverReviewVerdict(
      fakeAdmin(store),
      {
        caseId: CASE_A,
        clientId: CLIENT_A,
        reviewerId: REVIEWER_A,
        reviewerRole: "preparer",
        followUp,
        clientEmail: CLIENT_A_EMAIL,
      },
      sesOffDeps(spy)
    );

    check("retake: thread body carries the reviewer's reason VERBATIM", () => {
      const m = (store.messages ?? [])[0];
      assert.ok(m);
      assert.ok(String(m.body_original).includes(RETAKE_NOTE_ES));
      assert.equal(m.body_original, followUp.body);
      assert.equal(m.original_language, "es");
    });
    check("retake: thread body names what to retake + the no-charge promise", () => {
      const body = String((store.messages ?? [])[0].body_original);
      assert.ok(body.includes("Necesitamos este documento otra vez: Birth certificate."));
      assert.ok(body.includes("Volver a subir un documento nunca tiene un cargo nuevo."));
      assert.equal(delivery.thread.delivered, true);
    });
    check("retake: notification log uses the retake stage key + language", () => {
      const logs = store.notification_logs ?? [];
      assert.equal(logs.length, 1);
      assert.equal(logs[0].stage_key, "document_retake_requested");
      assert.equal(logs[0].language, "es");
      assert.equal(logs[0].status, "not_configured");
    });
  }

  // ------------------------------------------------------------------
  // 3. ACCEPT, SES configured, send succeeds
  // ------------------------------------------------------------------
  {
    const store: Record<string, Row[]> = {};
    const calls: SendEmailArgs[] = [];
    const deps: VerdictDeliveryDeps = {
      isEmailConfigured: () => true,
      sendEmail: async (args: SendEmailArgs) => {
        calls.push(args);
        return { ok: true, messageId: "ses-fake-123" } as EmailSendResult;
      },
    };
    const followUp = onReviewDecision(
      { plainName: "Tax transcript" },
      "accepted",
      null,
      "en"
    );
    assert.ok(followUp);
    const delivery = await deliverReviewVerdict(
      fakeAdmin(store),
      {
        caseId: CASE_A,
        clientId: CLIENT_A,
        reviewerId: REVIEWER_A,
        reviewerRole: "attorney",
        followUp,
        clientEmail: CLIENT_A_EMAIL,
      },
      deps
    );

    check("SES on + success: sender invoked once with the composed subject + body", () => {
      assert.equal(calls.length, 1);
      assert.equal(calls[0].to, CLIENT_A_EMAIL);
      assert.equal(calls[0].subject, followUp.subject);
      assert.equal(calls[0].text, followUp.body);
    });
    check("SES on + success: email leg sent in message_sends + notification_logs", () => {
      assert.equal(delivery.email.status, "sent");
      const emailSend = (store.message_sends ?? []).find((s) => s.channel === "email");
      assert.ok(emailSend);
      assert.equal(emailSend.delivery_status, "sent");
      assert.equal(emailSend.provider_message_id, "ses-fake-123");
      const log = (store.notification_logs ?? [])[0];
      assert.equal(log.status, "sent");
      assert.ok(typeof log.sent_at === "string" && log.sent_at.length > 0);
    });
    check("SES on + success: thread sender role follows the reviewer", () => {
      assert.equal((store.messages ?? [])[0].sender_role, "attorney");
    });
  }

  // ------------------------------------------------------------------
  // 4. SES configured, send FAILS — thread still stands
  // ------------------------------------------------------------------
  {
    const store: Record<string, Row[]> = {};
    const deps: VerdictDeliveryDeps = {
      isEmailConfigured: () => true,
      sendEmail: async () =>
        ({
          ok: false,
          code: "sender_not_verified",
          error: "The sender address is not verified in AWS SES. No email was sent.",
        }) as EmailSendResult,
    };
    const followUp = onReviewDecision(
      { plainName: "Bank statement" },
      "retake_requested",
      "Only the first page came through — please send every page.",
      "en"
    );
    assert.ok(followUp);
    const delivery = await deliverReviewVerdict(
      fakeAdmin(store),
      {
        caseId: CASE_A,
        clientId: CLIENT_A,
        reviewerId: REVIEWER_A,
        reviewerRole: "preparer",
        followUp,
        clientEmail: CLIENT_A_EMAIL,
      },
      deps
    );

    check("SES failure: email leg failed in both logs, thread still delivered", () => {
      assert.equal(delivery.email.status, "failed");
      assert.equal(delivery.thread.delivered, true);
      assert.equal((store.messages ?? []).length, 1);
      assert.equal((store.notification_logs ?? [])[0].status, "failed");
      const emailSend = (store.message_sends ?? []).find((s) => s.channel === "email");
      assert.equal(emailSend?.delivery_status, "failed");
    });
  }

  // ------------------------------------------------------------------
  // 5. No client email on file — nothing to fail
  // ------------------------------------------------------------------
  {
    const store: Record<string, Row[]> = {};
    const calls: SendEmailArgs[] = [];
    const deps: VerdictDeliveryDeps = {
      isEmailConfigured: () => true,
      sendEmail: async (args: SendEmailArgs) => {
        calls.push(args);
        return { ok: true, messageId: "ses-never" } as EmailSendResult;
      },
    };
    const followUp = onReviewDecision(
      { plainName: "Passport photo" },
      "accepted",
      null,
      "en"
    );
    assert.ok(followUp);
    const delivery = await deliverReviewVerdict(
      fakeAdmin(store),
      {
        caseId: CASE_A,
        clientId: CLIENT_A,
        reviewerId: REVIEWER_A,
        reviewerRole: "preparer",
        followUp,
        clientEmail: null,
      },
      deps
    );

    check("no email on file: sender untouched, leg not_configured, log still written", () => {
      assert.equal(calls.length, 0);
      assert.equal(delivery.email.status, "not_configured");
      assert.match(delivery.email.detail, /no email address on file/i);
      assert.equal((store.notification_logs ?? [])[0].status, "not_configured");
      assert.equal(delivery.thread.delivered, true);
    });
  }

  // ------------------------------------------------------------------
  // 6. ISOLATION — House A's verdict writes nothing for House B
  // ------------------------------------------------------------------
  {
    const store: Record<string, Row[]> = {};
    const spy = { calls: [] as SendEmailArgs[] };
    const followUp = onReviewDecision(
      { plainName: "Marriage certificate" },
      "retake_requested",
      "The names are cut off at the edge — please retake the full page.",
      "en"
    );
    assert.ok(followUp);
    await deliverReviewVerdict(
      fakeAdmin(store),
      {
        caseId: CASE_A,
        clientId: CLIENT_A,
        reviewerId: REVIEWER_A,
        reviewerRole: "preparer",
        followUp,
        clientEmail: CLIENT_A_EMAIL,
      },
      sesOffDeps(spy)
    );

    check("isolation: no row in any table references House B's case", () => {
      for (const [table, rows] of Object.entries(store)) {
        for (const r of rows) {
          assert.notEqual(r.case_id, CASE_B, `${table} leaked House B case`);
        }
      }
    });
    check("isolation: no row in any table references House B's client or reviewer", () => {
      for (const [table, rows] of Object.entries(store)) {
        for (const r of rows) {
          assert.notEqual(r.recipient_id, CLIENT_B, `${table} leaked House B client`);
          assert.notEqual(r.recipient_account_id, CLIENT_B, `${table} leaked House B client`);
          assert.notEqual(r.sender_id, REVIEWER_B, `${table} leaked House B reviewer`);
        }
      }
    });
    check("isolation: every written row belongs to House A's case + client", () => {
      assert.ok((store.messages ?? []).every((r) => r.case_id === CASE_A && r.recipient_id === CLIENT_A));
      assert.ok((store.notification_logs ?? []).every((r) => r.case_id === CASE_A && r.recipient_account_id === CLIENT_A));
    });
  }

  // ------------------------------------------------------------------
  // 7. Pure helpers
  // ------------------------------------------------------------------
  check("verdictSenderRole maps route roles to thread roles", () => {
    assert.equal(verdictSenderRole("preparer", "provider"), "preparer");
    assert.equal(verdictSenderRole("attorney", "provider"), "attorney");
    assert.equal(verdictSenderRole("nonprofit", "provider"), "nonprofit");
    assert.equal(verdictSenderRole("preparer", "admin"), "admin");
    assert.equal(verdictSenderRole("founder", "provider"), "admin");
    assert.equal(verdictSenderRole("admin", "provider"), "admin");
  });
  check("verdictStageKey names the two verdicts", () => {
    assert.equal(verdictStageKey("approved"), "document_accepted");
    assert.equal(verdictStageKey("retake"), "document_retake_requested");
  });

  // ------------------------------------------------------------------
  // 8. Source guards
  // ------------------------------------------------------------------
  check("route delivers the verdict and the unsent comment is gone", () => {
    const src = readFileSync(
      new URL("../src/app/api/documents/review/route.ts", import.meta.url),
      "utf8"
    );
    assert.ok(src.includes("deliverReviewVerdict"));
    assert.ok(!src.includes("does NOT send it"));
    assert.ok(src.includes("delivery,"));
  });
  check("review queue UI surfaces the delivery outcome", () => {
    const src = readFileSync(
      new URL(
        "../src/components/preparer/DocumentReviewQueue.tsx",
        import.meta.url
      ),
      "utf8"
    );
    assert.ok(src.includes("The verdict is in the client's portal case thread."));
    assert.ok(src.includes("No email copy was sent — email is not switched on yet."));
  });
  check("delivery lib forks no sender of its own (rides SES + thread + log only)", () => {
    const src = readFileSync(
      new URL("../src/lib/reviewVerdictDelivery.ts", import.meta.url),
      "utf8"
    );
    assert.ok(!src.includes("sendByoMessage"));
    assert.ok(!src.includes("resolveSenderMessagingProvider"));
    assert.ok(src.includes("insertCaseThreadMessage"));
    assert.ok(src.includes("notification_logs"));
  });

  console.log(`\nsmoke-review-verdict-delivery: ${passed} checks passed`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
