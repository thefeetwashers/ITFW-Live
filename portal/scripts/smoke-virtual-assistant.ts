// Smoke — Virtual Assistant (VA) office automation (Dec 12, 2026).
//
// Proves, with a recording fake Supabase + injected deps (no DB):
//  1. Roster hygiene: unique ids; no AUTO automation rides an
//     attorney-review template; draft class is exactly the two
//     judgment automations.
//  2. Sent path: upload_received with every gate open writes the
//     thread copy, the email delivery row, the notification log
//     (VA stage key) and the audit row — and the body carries the
//     Office Assistant sign-off, never a human's name.
//  3. SES off → queued not_configured; the thread still lands; the
//     sender is never invoked.
//  4. Opt-out → suppressed, no send. Opt-out check failure →
//     nothing sent (fail closed).
//  5. Pause switch → state "paused", zero sends, zero thread rows,
//     one va_notice_paused audit row. Settings unreadable → same
//     (fail closed).
//  6. Draft-mode id → refused before ANY write of any kind.
//  7. Desk notice → email + audit only; notification_logs is
//     never touched (its case_id is NOT NULL and a Desk case is
//     not a platform case); no fee anywhere in the notice.
//  8. Isolation: dispatches for House A and House B write only
//     their own houses' rows.
//  9. Settings store round-trip + parser hygiene (unknown ids
//     dropped, garbage → defaults).
// 10. Brief builder: honest empties, unavailable lines, headline
//     counts only readable sections.
// 11. Source guards: every hook point carries its VA wiring, the
//     panel is mounted, and vercel.json gained NO cron for the VA.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
  VA_AUTOMATIONS,
  VA_SIGNOFF,
  buildVaUploadReceipt,
  createVaSettingsStore,
  dispatchVaCaseNotice,
  dispatchVaDeskNotice,
  getVaAutomation,
  parseVaSettings,
  renderVaDeskStatusNotice,
  vaAiDraftingStatus,
  vaAutomationEnabled,
  vaRosterViolations,
  type VaSettings,
  type VaSettingsTable,
} from "../src/lib/virtualAssistant";
import { buildOfficeBrief } from "../src/lib/officeBrief";
import { createOptOutStore, type OptOutTable } from "../src/lib/emailOptOut";

const root = join(__dirname, "..");
const read = (rel: string) => readFileSync(join(root, rel), "utf8");
let n = 0;
function ok(label: string) {
  n += 1;
  console.log(`  ok ${n}. ${label}`);
}

// ---------------------------------------------------------------------------
// Recording fake Supabase (table-aware, chainable)
// ---------------------------------------------------------------------------
type Row = Record<string, unknown>;

function makeFakeAdmin() {
  const tables: Record<string, Row[]> = {
    messages: [],
    message_sends: [],
    notification_logs: [],
    audit_log: [],
    site_content: [],
  };
  let seq = 0;
  function chain(table: string) {
    const c: Record<string, unknown> = {
      insert(row: Row) {
        (tables[table] ??= []).push(row);
        return c;
      },
      upsert(row: Row) {
        const rows = (tables[table] ??= []);
        const i = rows.findIndex((r) => r.key === row.key);
        if (i >= 0) rows[i] = row;
        else rows.push(row);
        return Promise.resolve({ data: null, error: null });
      },
      select() {
        return c;
      },
      eq() {
        return c;
      },
      single: async () => ({ data: { id: `fake-${++seq}` }, error: null }),
      maybeSingle: async () => ({ data: null, error: null }),
      then: (resolve: (v: unknown) => void) =>
        resolve({ data: null, error: null }),
    };
    return c;
  }
  return {
    admin: { from: (t: string) => chain(t) } as never,
    tables,
  };
}

// ---------------------------------------------------------------------------
// Injected deps
// ---------------------------------------------------------------------------
function memorySettingsTable(initial: VaSettings | null = null, failRead = false) {
  let stored: VaSettings | null = initial;
  const table: VaSettingsTable = {
    async read() {
      if (failRead) throw new Error("store unavailable");
      return stored;
    },
    async write(content) {
      stored = content;
    },
  };
  return { table, get: () => stored };
}

function optOutTable(optedOut: Set<string>, fail = false): OptOutTable {
  return {
    async findByEmail(email) {
      if (fail) throw new Error("opt-out store unavailable");
      return optedOut.has(email) ? { id: "oo-1" } : null;
    },
    async insert() {
      return { id: "oo-1" };
    },
    async probe() {
      if (fail) throw new Error("opt-out store unavailable");
    },
  };
}

function makeDeps(opts: {
  sesOn?: boolean;
  optedOut?: Set<string>;
  optOutFails?: boolean;
  settings?: VaSettings | null;
  settingsFailRead?: boolean;
}) {
  const sent: Array<{ to: string; subject: string; text: string }> = [];
  const mem = memorySettingsTable(opts.settings ?? null, opts.settingsFailRead ?? false);
  const deps = {
    sendEmail: async (args: { to: string; subject: string; text: string }) => {
      sent.push(args);
      return { ok: true as const, messageId: "ses-fake-1" };
    },
    isEmailConfigured: () => opts.sesOn ?? true,
    optOutStore: createOptOutStore(optOutTable(opts.optedOut ?? new Set(), opts.optOutFails ?? false)),
    settingsStore: createVaSettingsStore(mem.table),
  };
  return { deps, sent, mem };
}

const CASE_A = "11111111-1111-4111-8111-111111111111";
const CLIENT_A = "22222222-2222-4222-8222-222222222222";
const PRO_A = "33333333-3333-4333-8333-333333333333";
const CASE_B = "44444444-4444-4444-8444-444444444444";
const CLIENT_B = "55555555-5555-4555-8555-555555555555";
const PRO_B = "66666666-6666-4666-8666-666666666666";

function noticeArgs(caseId: string, clientId: string, senderId: string, email: string) {
  return {
    automationId: "upload_received" as const,
    caseId,
    clientId,
    senderId,
    senderRole: "preparer" as const,
    subject: "We received your document",
    body: "Hello Ana,\n\nWe received your document.",
    language: "en",
    clientEmail: email,
    clientPreference: "all",
  };
}

async function main() {
  // 1. Roster hygiene -------------------------------------------------
  {
    const ids = VA_AUTOMATIONS.map((a) => a.id);
    assert.equal(new Set(ids).size, ids.length, "automation ids unique");
    assert.deepEqual(vaRosterViolations(), []);
    const draftIds = VA_AUTOMATIONS.filter((a) => a.mode === "draft").map((a) => a.id).sort();
    assert.deepEqual(draftIds, ["reply_drafting", "rfe_explanation"]);
    ok("roster: unique ids, no auto automation on an attorney-review template, draft class = judgment only");
  }

  // 2. Sent path --------------------------------------------------------
  {
    const { admin, tables } = makeFakeAdmin();
    const { deps, sent } = makeDeps({});
    const res = await dispatchVaCaseNotice(admin, noticeArgs(CASE_A, CLIENT_A, PRO_A, "ana@example.com"), deps);
    assert.equal(res.state, "sent");
    assert.equal(res.thread.delivered, true);
    assert.equal(sent.length, 1);
    assert.ok(sent[0].text.includes("Office Assistant"), "body signs as the Office Assistant");
    assert.ok(sent[0].text.includes(VA_SIGNOFF.trim().slice(0, 20)));
    assert.equal(tables.messages.length, 1);
    assert.equal(tables.messages[0].case_id, CASE_A);
    assert.equal(tables.message_sends.length, 2, "portal + email delivery rows");
    assert.equal(tables.notification_logs.length, 1);
    assert.equal(tables.notification_logs[0].stage_key, "va:upload_received");
    assert.equal(tables.notification_logs[0].status, "sent");
    assert.ok(tables.audit_log.some((r) => r.action === "va_notice_sent"));
    ok("sent path: thread + delivery rows + VA-stage notification log + audit, signed as the office");
  }

  // 3. SES off → queued, thread lands, sender untouched ------------------
  {
    const { admin, tables } = makeFakeAdmin();
    const { deps, sent } = makeDeps({ sesOn: false });
    const res = await dispatchVaCaseNotice(admin, noticeArgs(CASE_A, CLIENT_A, PRO_A, "ana@example.com"), deps);
    assert.equal(res.state, "queued");
    assert.equal(res.email.status, "not_configured");
    assert.equal(sent.length, 0);
    assert.equal(tables.messages.length, 1, "portal copy still lands");
    assert.equal(tables.notification_logs[0].status, "not_configured");
    assert.ok(tables.audit_log.some((r) => r.action === "va_notice_queued"));
    ok("SES off: queued not_configured, thread landed, no fake send");
  }

  // 4. Suppression + fail-closed opt-out ---------------------------------
  {
    const { admin } = makeFakeAdmin();
    const { deps, sent } = makeDeps({ optedOut: new Set(["ana@example.com"]) });
    const res = await dispatchVaCaseNotice(admin, noticeArgs(CASE_A, CLIENT_A, PRO_A, "ana@example.com"), deps);
    assert.equal(res.state, "suppressed");
    assert.equal(sent.length, 0);

    const failing = makeDeps({ optOutFails: true });
    const res2 = await dispatchVaCaseNotice(admin, noticeArgs(CASE_A, CLIENT_A, PRO_A, "ana@example.com"), failing.deps);
    assert.notEqual(res2.state, "sent");
    assert.equal(failing.sent.length, 0);
    ok("opt-out suppresses; an unanswerable opt-out check sends nothing (fail closed)");
  }

  // 5. Pause + unreadable settings ---------------------------------------
  {
    const pausedSettings: VaSettings = {
      version: 1,
      automations: { upload_received: { enabled: false } },
      updatedAt: null,
      updatedBy: null,
    };
    const { admin, tables } = makeFakeAdmin();
    const { deps, sent } = makeDeps({ settings: pausedSettings });
    const res = await dispatchVaCaseNotice(admin, noticeArgs(CASE_A, CLIENT_A, PRO_A, "ana@example.com"), deps);
    assert.equal(res.state, "paused");
    assert.equal(sent.length, 0);
    assert.equal(tables.messages.length, 0, "paused sends nothing — not even the thread copy");
    assert.equal(tables.notification_logs.length, 0);
    assert.ok(tables.audit_log.some((r) => r.action === "va_notice_paused"));

    const broken = makeDeps({ settingsFailRead: true });
    const fake2 = makeFakeAdmin();
    const res2 = await dispatchVaCaseNotice(fake2.admin, noticeArgs(CASE_A, CLIENT_A, PRO_A, "ana@example.com"), broken.deps);
    assert.equal(res2.state, "paused");
    assert.equal(broken.sent.length, 0);
    ok("pause switch and unreadable settings both stop the send and record va_notice_paused");
  }

  // 6. Draft-mode refusal --------------------------------------------------
  {
    const { admin, tables } = makeFakeAdmin();
    const { deps, sent } = makeDeps({});
    const res = await dispatchVaCaseNotice(
      admin,
      { ...noticeArgs(CASE_A, CLIENT_A, PRO_A, "ana@example.com"), automationId: "rfe_explanation" as const },
      deps,
    );
    assert.equal(res.state, "draft_only");
    assert.equal(sent.length, 0);
    assert.equal(tables.messages.length, 0);
    assert.equal(tables.message_sends.length, 0);
    assert.equal(tables.notification_logs.length, 0);
    assert.equal(tables.audit_log.length, 0, "a refused draft-mode dispatch writes nothing at all");
    ok("judgment class: draft-mode id refused before any write — no send path exists");
  }

  // 7. Desk notice ----------------------------------------------------------
  {
    const { admin, tables } = makeFakeAdmin();
    const { deps, sent } = makeDeps({});
    const notice = renderVaDeskStatusNotice({
      firstName: "Jordan",
      forms: ["I-130"],
      status: "in_preparation",
      clientReference: "REF-EXAMPLE-1",
    });
    assert.ok(!notice.subject.includes("$") && !notice.body.includes("$"), "no fee in the Desk notice");
    const res = await dispatchVaDeskNotice(
      admin,
      {
        deskCaseId: "77777777-7777-4777-8777-777777777777",
        attorneyId: "88888888-8888-4888-8888-888888888888",
        attorneyEmail: "atty@example.com",
        attorneyPreference: "all",
        subject: notice.subject,
        body: notice.body,
        deskStatus: "in_preparation",
        actorId: PRO_A,
      },
      deps,
    );
    assert.equal(res.state, "sent");
    assert.equal(sent.length, 1);
    assert.equal(tables.notification_logs.length, 0, "Desk notices never fake a notification_logs row");
    assert.ok(tables.audit_log.some((r) => r.action === "va_desk_notice_sent"));
    const auditJson = JSON.stringify(tables.audit_log);
    assert.ok(!auditJson.includes("REF-EXAMPLE-1"), "client reference never enters the audit detail");
    ok("Desk notice: email + audit only, no fake log row, no fee, no reference in the audit trail");
  }

  // 8. Isolation --------------------------------------------------------------
  {
    const { admin, tables } = makeFakeAdmin();
    const { deps } = makeDeps({});
    await dispatchVaCaseNotice(admin, noticeArgs(CASE_A, CLIENT_A, PRO_A, "ana@example.com"), deps);
    await dispatchVaCaseNotice(admin, noticeArgs(CASE_B, CLIENT_B, PRO_B, "bob@example.com"), deps);
    const aMsgs = tables.messages.filter((r) => r.case_id === CASE_A);
    const bMsgs = tables.messages.filter((r) => r.case_id === CASE_B);
    assert.equal(aMsgs.length, 1);
    assert.equal(bMsgs.length, 1);
    assert.equal(aMsgs[0].recipient_id, CLIENT_A);
    assert.equal(bMsgs[0].recipient_id, CLIENT_B);
    assert.ok(tables.notification_logs.every((r) => r.case_id === CASE_A || r.case_id === CASE_B));
    assert.ok(
      tables.audit_log.every((r) => r.case_id === CASE_A || r.case_id === CASE_B),
      "every VA audit row belongs to the case it acted on",
    );
    ok("isolation: House A and House B dispatches write only their own rows");
  }

  // 9. Settings store -----------------------------------------------------------
  {
    const mem = memorySettingsTable();
    const store = createVaSettingsStore(mem.table);
    const loaded = await store.load();
    assert.equal(loaded.ok, true);
    if (loaded.ok) {
      assert.equal(vaAutomationEnabled(loaded.settings, "upload_received"), true, "roster default on");
    }
    const off = await store.setEnabled("upload_received", false, PRO_A);
    assert.equal(off.ok, true);
    const again = await store.load();
    assert.equal(again.ok && vaAutomationEnabled(again.settings, "upload_received"), false);
    const parsed = parseVaSettings({
      automations: { upload_received: { enabled: false }, not_a_real_id: { enabled: false } },
    });
    assert.deepEqual(Object.keys(parsed.automations), ["upload_received"], "unknown ids dropped");
    assert.deepEqual(parseVaSettings("garbage").automations, {});
    assert.equal(getVaAutomation("upload_received")?.defaultEnabled, true);
    ok("settings store: round-trip through site_content shape, parser drops unknown ids, garbage → defaults");
  }

  // 10. Brief builder --------------------------------------------------------------
  {
    const brief = buildOfficeBrief({
      generatedAt: "2026-12-12T13:00:00.000Z",
      windowLabel: "Last 24 hours",
      sections: {
        leads: { count: 2, lines: ["Ana — I-485"], emptyNote: "none" },
        desk: { count: 0, lines: [], emptyNote: "none", unavailable: "Desk unavailable (0062)." },
      },
    });
    assert.ok(brief.headline.includes("2 items") || brief.headline.includes("2 item"));
    assert.ok(brief.text.includes("Desk unavailable (0062)."), "unavailable section says so in the email text");
    assert.ok(brief.text.includes("New leads"), "section titles render");
    const quiet = buildOfficeBrief({ generatedAt: "2026-12-12T13:00:00.000Z", windowLabel: "Last 24 hours", sections: {} });
    assert.ok(quiet.headline.includes("quiet"), "an empty window is a quiet window, not invented work");
    ok("brief builder: real counts only, unavailable sections say so, empty window is honest");
  }

  // 11. Upload receipt + AI status ---------------------------------------------------
  {
    const receipt = buildVaUploadReceipt({ firstName: "Ana", formLabel: "I-485", language: "en" });
    assert.ok(receipt, "receipt renders from the approved template");
    assert.ok(receipt!.body.length > 0 && receipt!.subject.length > 0);
    const ai = vaAiDraftingStatus();
    assert.equal(ai.configured, false, "no OpenRouter client exists — AI drafting is honestly not configured");
    ok("upload receipt renders from receipt_confirmation; AI drafting reports not_configured");
  }

  // 12. Source guards ------------------------------------------------------------------
  {
    const upload = read("src/app/api/documents/upload/route.ts");
    assert.ok(upload.includes("dispatchVaCaseNotice"), "upload route dispatches the VA receipt");
    assert.ok(upload.includes("upload_received"), "upload route names the automation");
    const desk = read("src/app/api/filing-desk/route.ts");
    assert.ok(desk.includes("dispatchVaDeskNotice"), "Desk route dispatches the VA notice");
    const bookings = read("src/app/api/bookings/route.ts");
    assert.ok(bookings.includes("va_appointment_confirmation"), "bookings route records the VA confirmation");
    const deadline = read("src/app/api/cron/deadline-reminders/route.ts");
    assert.ok(deadline.includes("deadline_digest"), "deadline cron honours the VA pause for its digest");
    const payIn3 = read("src/app/api/cron/pay-in-3-reminders/route.ts");
    assert.ok(payIn3.includes("payment_due_nudge"), "Pay-in-3 cron honours the VA pause");
    const caseStatus = read("src/app/api/case-status/route.ts");
    assert.ok(caseStatus.includes("case_status_notice"), "case-status route honours the VA pause on its email leg");
    const dash = read("src/components/preparer/PreparerDashboard.tsx");
    assert.ok(dash.includes("VirtualAssistantPanel"), "panel mounted in the preparer dashboard");
    const nav = read("src/components/preparer/CommandCenterNav.tsx");
    assert.ok(nav.includes("assistant"), "Command Center nav carries the Assistant room");
    const vercel = read("vercel.json");
    assert.ok(!vercel.includes("virtual-assistant"), "no new cron was added for the VA");
    const panel = read("src/components/preparer/VirtualAssistantPanel.tsx");
    assert.ok(panel.includes("Office Assistant"), "panel carries the office identity");
    ok("source guards: all hooks wired, panel mounted, no new cron");
  }

  console.log(`\nsmoke-virtual-assistant: ${n}/${n} passed`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
