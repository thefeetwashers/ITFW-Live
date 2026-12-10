// Smoke test for the Missing-Document Autopilot
// (src/lib/missingDocAutopilot.ts + the panel rows it feeds).
//
// Code-level only, DRY-RUN only — decideAutopilotSend() never
// sends, and this script uses fake clients, fake slots and fake
// tokens only. No real message (email / WhatsApp / SMS) is sent,
// no real account is touched. Run with:
//   npx -y tsx scripts/smoke-missing-doc-autopilot.ts
//
// Asserts:
//   1. Trilingual request generation (en/es/ht): each message
//      contains the plain document name, the why-line, a good AND
//      bad EXAMPLE pair with the EXAMPLE badge, the due date +
//      countdown, the truthful consequence line, and the
//      audio-available flag + speech tag.
//   2. Upload link: with a (fake) token the link follows the
//      guest-invite shape /guest/upload/<token>?slot=<id>;
//      without a token the link is null and the copy points at
//      the signed-in portal — no token is ever invented.
//   3. Escalation: gentle (>7 days) -> firmer (<=7 days) ->
//      call-task (<=2 days), with the task mirroring the
//      CaseTodoNotes Todo shape {id, label, due, done}.
//   4. Arrival stops reminders: uploaded / checked / approved
//      slots all decide stop/document_arrived — even inside the
//      call-task window.
//   5. STOP gate: stoppedAll blocks every send, even with a valid
//      channel and a far-off date (hard gate, checked first).
//   6. Preferred channel respected + per-channel opt-out: a
//      WhatsApp-preferring client who opted out of WhatsApp gets
//      email; a stored notification_preference of "email" keeps
//      an SMS-preferring client on email only; in_app -> stop.
//   7. BYO routing: SMS/WhatsApp decisions name the assigned
//      preparer's own BYO route (never a platform shared SMS
//      account); email names the platform SES sender.
//   8. 48h cadence: a reminder sent <48h ago -> stop/not_due_yet.
//   9. Review-decision messages: approved -> "Received" copy;
//      retake -> "need this one again" + the retake reason
//      verbatim + the never-a-new-charge line, in all 3 languages;
//      under_review -> null.
//  10. Opened-state honesty: OPENED_SUPPORTED is false for email,
//      whatsapp and sms, and every panel row carries
//      openedSupported=false for those channels.
//  11. Example panel rows: 4 rows, stages/countdowns computed,
//      the near-date row carries a human call task, the arrived
//      row carries none.
//
// This script is excluded from tsc (see tsconfig.json "exclude").
import assert from "node:assert";

import {
  OPENED_SUPPORTED,
  buildMissingDocRequest,
  buildSlotUploadLink,
  consequenceLine,
  countdownDays,
  decideAutopilotSend,
  escalationStageFor,
  exampleAutopilotRows,
  noChargeLine,
  onReviewDecision,
  panelRowFor,
  resolveAutopilotChannel,
  type AutopilotLanguage,
  type AutopilotSendState,
  type MissingDocSlot,
} from "../src/lib/missingDocAutopilot";

let passed = 0;
function check(name: string, cond: boolean) {
  assert.ok(cond, name);
  passed += 1;
  console.log(`PASS ${name}`);
}

const NOW = new Date("2026-12-10T15:00:00.000Z");
const inDays = (n: number) =>
  new Date(NOW.getTime() + n * 86_400_000).toISOString();

function slot(overrides: Partial<MissingDocSlot> = {}): MissingDocSlot {
  return {
    inboxItemId: "slot-1",
    caseId: "case-1",
    plainName: "Birth certificate",
    formCode: "I-485",
    dueDate: inDays(12),
    status: "missing",
    lastReminderSentAt: null,
    remindersSent: 0,
    ...overrides,
  };
}

function state(overrides: Partial<AutopilotSendState> = {}): AutopilotSendState {
  return {
    slot: slot(),
    client: {
      name: "Fake Client",
      language: "en",
      contact: {
        preferredChannel: "email",
        stoppedAll: false,
        optedOutChannels: [],
        email: "fake@example.com",
        phone: "+15555550000",
      },
    },
    assignedProviderId: "preparer-1",
    founderCase: false,
    uploadToken: null,
    ...overrides,
  };
}

async function main() {
  // --- 1. Trilingual request generation, all required elements. ---
  const langs: { lang: AutopilotLanguage; name: string; tag: string }[] = [
    { lang: "en", name: "Fake Client", tag: "en-US" },
    { lang: "es", name: "Cliente Falso", tag: "es-ES" },
    { lang: "ht", name: "Kliyan Fo", tag: "ht-HT" },
  ];
  for (const { lang, name, tag } of langs) {
    const msg = buildMissingDocRequest({
      slot: slot(),
      clientName: name,
      lang,
      stage: "gentle",
      uploadToken: "fake-token-123",
      now: NOW,
    });
    check(`${lang}: subject names the document`, msg.subject.includes("Birth certificate"));
    check(`${lang}: body names the document in plain terms`, msg.body.includes("Birth certificate"));
    check(`${lang}: why-line present (form named)`, msg.whyLine.includes("I-485") && msg.body.includes(msg.whyLine));
    check(`${lang}: good example present`, msg.examplePair.good.description.length > 20 && msg.body.includes(msg.examplePair.good.description));
    check(`${lang}: bad example present`, msg.examplePair.bad.description.length > 20 && msg.body.includes(msg.examplePair.bad.description));
    check(`${lang}: example badge present`, msg.body.includes(msg.examplePair.exampleBadge));
    check(`${lang}: upload link in body`, msg.uploadLink !== null && msg.body.includes(msg.uploadLink));
    check(`${lang}: due date in body`, msg.body.includes(msg.dueDate.slice(0, 10)));
    check(`${lang}: countdown is 12 days`, msg.countdownDays === 12);
    check(`${lang}: consequence line present + truthful`, msg.body.includes(consequenceLine(lang)));
    check(`${lang}: audio flag + speech tag`, msg.audioAvailable === true && msg.speechLangTag === tag);
    check(`${lang}: no invented USCIS threat`, !/denied|deport|penalt/i.test(msg.body));
  }

  // --- 2. Upload link shape / no-token honesty. ---
  check(
    "link follows guest-invite shape",
    buildSlotUploadLink("fake-token-123", "slot-1") ===
      "https://immigration.niptei.com/guest/upload/fake-token-123?slot=slot-1"
  );
  check("no token -> null link", buildSlotUploadLink(null, "slot-1") === null);
  check("blank token -> null link", buildSlotUploadLink("  ", "slot-1") === null);
  const noTokenMsg = buildMissingDocRequest({
    slot: slot(),
    clientName: "Fake Client",
    lang: "en",
    stage: "gentle",
    uploadToken: null,
    now: NOW,
  });
  check("no token -> message points at portal", noTokenMsg.uploadLink === null && noTokenMsg.body.includes("client portal"));

  // --- 3. Escalation ladder. ---
  check("12 days -> gentle", escalationStageFor(12) === "gentle");
  check("7 days -> firmer", escalationStageFor(7) === "firmer");
  check("3 days -> firmer", escalationStageFor(3) === "firmer");
  check("2 days -> call_task", escalationStageFor(2) === "call_task");
  check("0 days -> call_task", escalationStageFor(0) === "call_task");
  check("countdownDays math", countdownDays(inDays(5), NOW) === 5);

  const gentle = decideAutopilotSend(state(), NOW);
  check("far date decides send/gentle", gentle.action === "send" && gentle.stage === "gentle");
  const firmer = decideAutopilotSend(
    state({ slot: slot({ dueDate: inDays(5) }) }),
    NOW
  );
  check("5 days decides send/firmer", firmer.action === "send" && firmer.stage === "firmer");
  const callDec = decideAutopilotSend(
    state({ slot: slot({ dueDate: inDays(1) }) }),
    NOW
  );
  check("1 day decides call-task", callDec.action === "call-task");
  if (callDec.action === "call-task") {
    const t = callDec.task;
    check(
      "call task mirrors Todo shape {id,label,due,done}",
      typeof t.id === "string" && typeof t.label === "string" && /^\d{4}-\d{2}-\d{2}$/.test(t.due) && t.done === false
    );
    check("call task names client + document", t.label.includes("Fake Client") && t.label.includes("Birth certificate"));
    check("call task assigned to the preparer", t.assignedProviderId === "preparer-1" && t.kind === "human_call");
  }

  // --- 4. Arrival stops reminders. ---
  for (const status of ["uploaded", "checked", "approved"] as const) {
    const d = decideAutopilotSend(
      state({ slot: slot({ status, dueDate: inDays(1) }) }),
      NOW
    );
    check(
      `arrival (${status}) stops reminders even in call window`,
      d.action === "stop" && d.code === "document_arrived"
    );
  }

  // --- 5. STOP hard gate. ---
  const stopped = state();
  stopped.client.contact.stoppedAll = true;
  const stopDec = decideAutopilotSend(stopped, NOW);
  check("STOP blocks the send", stopDec.action === "stop" && stopDec.code === "client_stop");

  // --- 6. Preferred channel + opt-outs + stored preference. ---
  const waOptOut = state();
  waOptOut.client.contact.preferredChannel = "whatsapp";
  waOptOut.client.contact.optedOutChannels = ["whatsapp"];
  check("WhatsApp opted out -> email", resolveAutopilotChannel(waOptOut.client.contact) === "email");
  const waDec = decideAutopilotSend(waOptOut, NOW);
  check("decision channel is email, never WhatsApp", waDec.action === "send" && waDec.channel === "email");

  const smsPrefEmailOnly = state();
  smsPrefEmailOnly.client.contact.preferredChannel = "sms";
  smsPrefEmailOnly.client.contact.notificationPreference = "email";
  check("stored preference email -> email only", resolveAutopilotChannel(smsPrefEmailOnly.client.contact) === "email");

  const inApp = state();
  inApp.client.contact.preferredChannel = "in_app";
  const inAppDec = decideAutopilotSend(inApp, NOW);
  check("in_app preference -> stop", inAppDec.action === "stop" && inAppDec.code === "in_app_only");

  const noContact = state();
  delete noContact.client.contact.email;
  delete noContact.client.contact.phone;
  const noContactDec = decideAutopilotSend(noContact, NOW);
  check("no contact on file -> stop", noContactDec.action === "stop" && noContactDec.code === "missing_contact");

  // --- 7. BYO routing honesty. ---
  const smsState = state();
  smsState.client.contact.preferredChannel = "sms";
  const smsDec = decideAutopilotSend(smsState, NOW);
  check(
    "SMS send routes via the preparer's own BYO provider",
    smsDec.action === "send" &&
      smsDec.sendVia.kind === "byo_preparer" &&
      smsDec.sendVia.senderAccountId === "preparer-1" &&
      smsDec.sendVia.via.includes("sendByoMessage")
  );
  check(
    "email send routes via platform SES",
    gentle.action === "send" && gentle.sendVia.kind === "platform_email"
  );

  // --- 8. 48h cadence. ---
  const recent = decideAutopilotSend(
    state({
      slot: slot({
        remindersSent: 1,
        lastReminderSentAt: new Date(NOW.getTime() - 3600_000).toISOString(),
      }),
    }),
    NOW
  );
  check("reminder <48h ago -> not due yet", recent.action === "stop" && recent.code === "not_due_yet");
  const old = decideAutopilotSend(
    state({
      slot: slot({
        remindersSent: 1,
        lastReminderSentAt: new Date(NOW.getTime() - 49 * 3600_000).toISOString(),
      }),
    }),
    NOW
  );
  check("reminder >48h ago -> sends again", old.action === "send");

  // --- 9. Review-decision follow-ups. ---
  for (const lang of ["en", "es", "ht"] as AutopilotLanguage[]) {
    const ok = onReviewDecision({ plainName: "Birth certificate" }, "accepted", null, lang);
    check(`${lang}: approved message built`, ok !== null && ok.kind === "approved");
    check(`${lang}: approved copy says received`, /Received|Recibido|resevwa/.test(ok!.body));
    const retake = onReviewDecision(
      { plainName: "Birth certificate" },
      "retake_requested",
      "The photo is blurry — the names cannot be read.",
      lang
    );
    check(`${lang}: retake message built`, retake !== null && retake.kind === "retake");
    check(`${lang}: retake carries the reason verbatim`, retake!.body.includes("The photo is blurry — the names cannot be read."));
    check(`${lang}: retake states never a new charge`, retake!.body.includes(noChargeLine(lang)));
    check(`${lang}: retake audio flag set`, retake!.audioAvailable === true);
  }
  check(
    "under_review -> no client message",
    onReviewDecision({ plainName: "Birth certificate" }, "under_review", null, "en") === null
  );

  // --- 10. Opened-state honesty. ---
  check(
    "opened unsupported on email/whatsapp/sms",
    OPENED_SUPPORTED.email === false &&
      OPENED_SUPPORTED.whatsapp === false &&
      OPENED_SUPPORTED.sms === false
  );
  const row = panelRowFor(state(), NOW);
  check("panel row carries openedSupported=false", row.openedSupported === false);
  check("panel row stage gentle at 12 days", row.stage === "gentle" && row.countdownDays === 12 && row.callTask === null);

  // --- 11. Example panel rows. ---
  const rows = exampleAutopilotRows(NOW);
  check("4 example rows", rows.length === 4);
  const callRow = rows.find((r) => r.id === "example-slot-bank-statement");
  check("near-date example row has a call task", callRow !== undefined && callRow.stage === "call_task" && callRow.callTask !== null);
  const arrivedRow = rows.find((r) => r.id === "example-slot-passport-photo");
  check("arrived example row has no call task", arrivedRow !== undefined && arrivedRow.status === "uploaded" && arrivedRow.callTask === null);
  const emailOnlyRow = rows.find((r) => r.id === "example-slot-tax-transcript");
  check(
    "WhatsApp-opted-out example row resolves to email",
    emailOnlyRow !== undefined && emailOnlyRow.channel === "email" && emailOnlyRow.openedSupported === false
  );

  console.log(`\nAll ${passed} checks passed.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
