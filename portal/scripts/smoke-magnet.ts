// Smoke — Magnet Engine (Dec 12, 2026): client + attorney
// acquisition that runs without the founder.
//
// Guards:
//   * Instant first response (B.2): the acknowledgment is
//     composed in the lead's language (EN/ES/HT composed; any
//     other language is language_pending, never English-as-if-
//     translated); the email leg rides SES + suppression exactly
//     like the verdict delivery — SES off → not_configured and
//     the sender is never invoked; opted out → suppressed; the
//     opt-out check failing → check_failed (fail closed); every
//     outcome is recorded in the audit log with no PII keys.
//   * Nurture switch (B.3): armed ONLY when SES is configured
//     AND the opt-out storage probe says "ready" — each gate
//     false leaves no send path reachable (the dispatcher
//     returns before touching any data). Armed dispatch: due
//     steps send once and are deduped by their audit records;
//     converted / lost / subscribed records stop; opted-out
//     addresses are suppressed; non-English client steps are
//     HELD for human translation, never machine-sent.
//   * Attorney landing (B.1): /for-attorneys exists with the
//     locked model only — Desk fee read from lib/filingDesk,
//     G-28 language, no rebate copy, no percentage claims; it is
//     linked from the join door, the portal footer, the
//     directory, and the static homepage (with ES/HT dictionary
//     entries), and it is in the sitemap + page meta.
//   * Scoreboard (B.4): /api/owner-panels serves registrations,
//     first-response, and the live gate state; the Marketing
//     panel renders them.

import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { SupabaseClient } from "@supabase/supabase-js";

import {
  composeLeadAcknowledgment,
  deliverLeadFirstResponse,
  formCodeFromSourcePage,
} from "../src/lib/leadFirstResponse";
import {
  buildProfessionalNurtureStep,
  evaluateNurtureSendingGate,
  leadNurtureOptedIn,
  runNurtureDispatch,
  type ClientLeadRow,
  type NurtureData,
  type ProTargetRow,
} from "../src/lib/leadNurtureSending";
import {
  createOptOutStore,
  type OptOutTable,
} from "../src/lib/emailOptOut";
import type { EmailSendResult, SendEmailArgs } from "../src/lib/email";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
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

const dummyAdmin = {} as SupabaseClient;

// --- Fakes -----------------------------------------------------------------
function fakeTable(known: Set<string>, fail = false): OptOutTable {
  return {
    async findByEmail(email) {
      if (fail) throw new Error("db down");
      return known.has(email) ? { id: "row-1" } : null;
    },
    async insert(email) {
      if (fail) throw new Error("db down");
      known.add(email);
      return { id: "row-1" };
    },
    async probe() {
      if (fail) throw new Error("db down");
    },
  };
}
function fakeSender(mode: "ok" | "fail") {
  const calls: SendEmailArgs[] = [];
  const send = async (args: SendEmailArgs): Promise<EmailSendResult> => {
    calls.push(args);
    return mode === "ok"
      ? { ok: true, messageId: "fake-ses-1" }
      : { ok: false, code: "ses_rejected", error: "SES refused (fake)." };
  };
  return { calls, send };
}
function fakeRecord() {
  const rows: { status: string; language: string }[] = [];
  const record = async (input: { status: string; language: string }) => {
    rows.push({ status: input.status, language: input.language });
    return true;
  };
  return { rows, record };
}

const BASE_LEAD = {
  leadId: "lead-1",
  preparerId: "prep-1",
  fullName: "Ana Perez",
  email: "ana@example.com",
  preferredLanguage: "en",
  serviceRequested: "I-485" as const,
  formCode: "I-485",
};

async function main() {
  console.log("smoke-magnet (Magnet Engine, Dec 12, 2026)");

  // --- B.2 composition ------------------------------------------------------
  await check("ack composes in English with the form link and no-fee line", () => {
    const ack = composeLeadAcknowledgment(BASE_LEAD);
    assert.equal(ack.language, "en");
    assert.equal(ack.composed, true);
    assert.ok(ack.body.includes("/app/forms/I-485"));
    assert.ok(ack.body.includes("no fee is due"));
    assert.ok(ack.body.includes("never ask for your USCIS password"));
  });
  await check("ack composes genuinely in Spanish and Kreyòl", () => {
    const es = composeLeadAcknowledgment({ ...BASE_LEAD, preferredLanguage: "es" });
    assert.equal(es.composed, true);
    assert.ok(es.subject.includes("Recibimos su consulta"));
    assert.ok(es.body.includes("Hablar con una persona es gratis"));
    const ht = composeLeadAcknowledgment({ ...BASE_LEAD, preferredLanguage: "ht" });
    assert.equal(ht.composed, true);
    assert.ok(ht.subject.includes("Nou resevwa demann ou an"));
    assert.ok(ht.body.includes("Pale ak yon moun gratis"));
  });
  await check("a language with no composed copy is never faked", () => {
    const fr = composeLeadAcknowledgment({ ...BASE_LEAD, preferredLanguage: "fr" });
    assert.equal(fr.composed, false);
    assert.equal(fr.language, "en");
  });
  await check("form code parses from the source page only", () => {
    assert.equal(formCodeFromSourcePage("/forms/I-130"), "I-130");
    assert.equal(formCodeFromSourcePage("/bundles/family-adjustment"), null);
    assert.equal(formCodeFromSourcePage(null), null);
  });

  // --- B.2 delivery ---------------------------------------------------------
  await check("SES off → not_configured, sender never invoked, record written", async () => {
    const sender = fakeSender("ok");
    const rec = fakeRecord();
    const out = await deliverLeadFirstResponse(dummyAdmin, BASE_LEAD, {
      sendEmail: sender.send,
      isEmailConfigured: () => false,
      optOutStore: createOptOutStore(fakeTable(new Set())),
      record: rec.record as never,
    });
    assert.equal(out.status, "not_configured");
    assert.equal(sender.calls.length, 0);
    assert.equal(out.recorded, true);
    assert.equal(rec.rows[0].status, "not_configured");
  });
  await check("opted-out address → suppressed, nothing sends", async () => {
    const sender = fakeSender("ok");
    const rec = fakeRecord();
    const out = await deliverLeadFirstResponse(dummyAdmin, BASE_LEAD, {
      sendEmail: sender.send,
      isEmailConfigured: () => true,
      optOutStore: createOptOutStore(fakeTable(new Set(["ana@example.com"]))),
      record: rec.record as never,
    });
    assert.equal(out.status, "suppressed");
    assert.equal(sender.calls.length, 0);
  });
  await check("opt-out check failing → check_failed (fail closed), nothing sends", async () => {
    const sender = fakeSender("ok");
    const rec = fakeRecord();
    const out = await deliverLeadFirstResponse(dummyAdmin, BASE_LEAD, {
      sendEmail: sender.send,
      isEmailConfigured: () => true,
      optOutStore: createOptOutStore(fakeTable(new Set(), true)),
      record: rec.record as never,
    });
    assert.equal(out.status, "check_failed");
    assert.equal(sender.calls.length, 0);
  });
  await check("SES on + clear suppression → sent once, to the lead, recorded sent", async () => {
    const sender = fakeSender("ok");
    const rec = fakeRecord();
    const out = await deliverLeadFirstResponse(dummyAdmin, BASE_LEAD, {
      sendEmail: sender.send,
      isEmailConfigured: () => true,
      optOutStore: createOptOutStore(fakeTable(new Set())),
      record: rec.record as never,
    });
    assert.equal(out.status, "sent");
    assert.equal(sender.calls.length, 1);
    assert.equal(sender.calls[0].to, "ana@example.com");
    assert.equal(rec.rows[0].status, "sent");
  });
  await check("SES failure → failed, honestly; no address → no_address; fr → language_pending", async () => {
    const failSender = fakeSender("fail");
    const rec = fakeRecord();
    const failed = await deliverLeadFirstResponse(dummyAdmin, BASE_LEAD, {
      sendEmail: failSender.send,
      isEmailConfigured: () => true,
      optOutStore: createOptOutStore(fakeTable(new Set())),
      record: rec.record as never,
    });
    assert.equal(failed.status, "failed");
    const noAddr = await deliverLeadFirstResponse(
      dummyAdmin,
      { ...BASE_LEAD, email: null },
      {
        sendEmail: failSender.send,
        isEmailConfigured: () => true,
        optOutStore: createOptOutStore(fakeTable(new Set())),
        record: rec.record as never,
      },
    );
    assert.equal(noAddr.status, "no_address");
    const okSender = fakeSender("ok");
    const pending = await deliverLeadFirstResponse(
      dummyAdmin,
      { ...BASE_LEAD, preferredLanguage: "fr" },
      {
        sendEmail: okSender.send,
        isEmailConfigured: () => true,
        optOutStore: createOptOutStore(fakeTable(new Set())),
        record: rec.record as never,
      },
    );
    assert.equal(pending.status, "language_pending");
    assert.equal(okSender.calls.length, 0);
  });
  await check("the leads route answers a saved lead with its first response", () => {
    const route = read("src/app/api/leads/route.ts");
    assert.ok(route.includes("deliverLeadFirstResponse"));
    assert.ok(route.includes("firstResponse"));
    assert.ok(route.includes("skipped_duplicate"));
  });

  // --- B.3 the switch ---------------------------------------------------------
  await check("the gate is armed ONLY when SES is on AND storage is ready", async () => {
    const mk = (ses: boolean, probe: "ready" | "missing" | "error") => ({
      isEmailConfigured: () => ses,
      probeOptOutStorage: async () => probe,
    });
    assert.equal((await evaluateNurtureSendingGate(mk(true, "ready"))).armed, true);
    assert.equal((await evaluateNurtureSendingGate(mk(false, "ready"))).armed, false);
    assert.equal((await evaluateNurtureSendingGate(mk(true, "missing"))).armed, false);
    assert.equal((await evaluateNurtureSendingGate(mk(true, "error"))).armed, false);
    assert.equal((await evaluateNurtureSendingGate(mk(false, "missing"))).armed, false);
    const off = await evaluateNurtureSendingGate(mk(false, "missing"));
    assert.ok(off.reasons.some((r) => r.includes("Sitting C")));
    assert.ok(off.reasons.some((r) => r.includes("0063")));
  });

  // --- B.3 dispatch -----------------------------------------------------------
  const NOW = new Date("2026-12-12T15:00:00Z");
  const daysAgo = (d: number) =>
    new Date(NOW.getTime() - d * 86_400_000).toISOString();
  function fakeData(leads: ClientLeadRow[], pros: ProTargetRow[]) {
    const sent = new Map<string, Set<number>>();
    const data: NurtureData = {
      listClientLeads: async () => leads,
      listProfessionalTargets: async () => pros,
      sentSteps: async (ids) => {
        const out = new Map<string, Set<number>>();
        for (const id of ids) if (sent.has(id)) out.set(id, new Set(sent.get(id)));
        return out;
      },
      recordStep: async (input) => {
        const set = sent.get(input.entityId) ?? new Set<number>();
        set.add(input.step);
        sent.set(input.entityId, set);
        return true;
      },
    };
    return { data, sent };
  }
  const optedInNotes =
    "Source page: /forms/I-485. Nurture emails: OPTED IN (drafts only — sending stays behind approval).";
  const mkLead = (over: Partial<ClientLeadRow>): ClientLeadRow => ({
    id: "L",
    fullName: "Ana Perez",
    email: "ana@example.com",
    preferredLanguage: "en",
    serviceRequested: "I-485",
    pipelineStage: "new_lead",
    notes: optedInNotes,
    createdAt: daysAgo(10),
    ...over,
  });

  await check("switch OFF → the dispatcher touches no data and sends nothing", async () => {
    let dataTouched = false;
    const data: NurtureData = {
      listClientLeads: async () => {
        dataTouched = true;
        return [];
      },
      listProfessionalTargets: async () => [],
      sentSteps: async () => new Map(),
      recordStep: async () => true,
    };
    const sender = fakeSender("ok");
    const out = await runNurtureDispatch(
      dummyAdmin,
      {
        sendEmail: sender.send,
        gateDeps: {
          isEmailConfigured: () => false,
          probeOptOutStorage: async () => "missing",
        },
        optOutStore: createOptOutStore(fakeTable(new Set())),
        data,
      },
      NOW,
    );
    assert.equal(out.armed, false);
    assert.equal(out.sent, 0);
    assert.equal(dataTouched, false);
    assert.equal(sender.calls.length, 0);
    assert.ok(out.gateReasons.length >= 2);
  });

  await check("armed dispatch: due steps send once, dedupe holds, stops + suppression + holds respected", async () => {
    const leads: ClientLeadRow[] = [
      mkLead({ id: "L-due", email: "due@example.com" }),
      mkLead({ id: "L-es", email: "es@example.com", preferredLanguage: "es" }),
      mkLead({ id: "L-converted", email: "conv@example.com", pipelineStage: "converted" }),
      mkLead({ id: "L-nooptin", email: "noopt@example.com", notes: "Source page: /forms/I-485." }),
      mkLead({ id: "L-optedout", email: "out@example.com" }),
      mkLead({ id: "L-fresh", email: "fresh@example.com", createdAt: daysAgo(0) }),
    ];
    const pros: ProTargetRow[] = [
      {
        profileId: "P-due",
        accountId: "A-due",
        role: "attorney",
        email: "firm@example.com",
        subscriptionStatus: "none",
        createdAt: daysAgo(12),
      },
      {
        profileId: "P-active",
        accountId: "A-active",
        role: "preparer",
        email: "active@example.com",
        subscriptionStatus: "active",
        createdAt: daysAgo(12),
      },
    ];
    const { data } = fakeData(leads, pros);
    const sender = fakeSender("ok");
    const deps = {
      sendEmail: sender.send,
      gateDeps: {
        isEmailConfigured: () => true,
        probeOptOutStorage: async () => "ready" as const,
      },
      optOutStore: createOptOutStore(fakeTable(new Set(["out@example.com"]))),
      data,
    };
    const first = await runNurtureDispatch(dummyAdmin, deps, NOW);
    assert.equal(first.armed, true);
    const to = (addr: string) => sender.calls.filter((c) => c.to === addr).length;
    assert.ok(to("due@example.com") >= 2, "due lead got its due steps");
    assert.equal(to("es@example.com"), 0, "Spanish steps are held, never machine-sent");
    assert.ok(first.heldTranslation >= 1);
    assert.equal(to("conv@example.com"), 0, "converted lead stopped");
    assert.equal(to("noopt@example.com"), 0, "no opt-in, no nurture");
    assert.equal(to("out@example.com"), 0, "opted-out address suppressed");
    assert.ok(first.suppressed >= 1);
    assert.equal(to("fresh@example.com"), 0, "day-0 lead: checklist not due until day 1");
    assert.equal(to("firm@example.com"), 3, "professional got all three due steps");
    assert.equal(to("active@example.com"), 0, "subscribed professional stopped");
    const sentFirst = first.sent;
    assert.ok(sentFirst >= 5);
    const second = await runNurtureDispatch(dummyAdmin, deps, NOW);
    assert.equal(second.sent, 0, "second run resends nothing — audit dedupe holds");
  });

  await check("professional copy names locked prices only, read from the map", () => {
    const attorney2 = buildProfessionalNurtureStep("attorney", 2);
    assert.ok(attorney2);
    assert.ok(attorney2.body.includes("$99.00/mo"));
    assert.ok(attorney2.body.includes("$250.00 a form"));
    assert.ok(attorney2.body.includes("G-28 stays yours"));
    const preparer2 = buildProfessionalNurtureStep("preparer", 2);
    assert.ok(preparer2);
    assert.ok(preparer2.body.includes("$49.00/mo"));
    assert.equal(buildProfessionalNurtureStep("attorney", 4), null);
    assert.equal(leadNurtureOptedIn(optedInNotes), true);
    assert.equal(leadNurtureOptedIn("Source page: /forms/I-485."), false);
  });

  await check("the cron route + the daily piggyback are wired", () => {
    assert.ok(existsSync(join(root, "src/app/api/cron/nurture/route.ts")));
    const cron = read("src/app/api/cron/nurture/route.ts");
    assert.ok(cron.includes("checkCronAuth"));
    assert.ok(cron.includes("runNurtureDispatch"));
    const trial = read("src/app/api/cron/trial-reminders/route.ts");
    assert.ok(trial.includes("runNurtureDispatch"));
  });

  // --- B.1 attorney landing ---------------------------------------------------
  await check("/for-attorneys carries the locked model — and nothing else", () => {
    assert.ok(existsSync(join(root, "src/app/for-attorneys/page.tsx")));
    const page = read("src/app/for-attorneys/page.tsx");
    assert.ok(page.includes("FILING_DESK_FEE_PER_FORM_CENTS"), "Desk fee read from the locked lib");
    assert.ok(page.includes("subscription_attorney"), "rent read from the locked map");
    assert.ok(page.includes("G-28 stays yours"));
    assert.ok(page.includes("you review, sign, and file") || page.includes("You review, sign, and file"));
    assert.ok(!/rebate/i.test(page), "no rebate copy — that item is undecided and not replicated");
    assert.ok(!page.includes("1%"), "no percentage-of-rent claims");
    assert.ok(page.includes("0062"), "the Desk's honest not-ready state is on the page");
    assert.ok(page.includes("/register?role=attorney"));
  });
  await check("the landing is linked from join, footer, directory, and the static homepage", () => {
    assert.ok(read("src/app/join/page.tsx").includes("/for-attorneys"));
    assert.ok(read("src/components/layout/SiteFooter.tsx").includes("/for-attorneys"));
    assert.ok(read("src/app/professionals/page.tsx").includes("/for-attorneys"));
    const seo = read("src/lib/seo.ts");
    assert.ok(seo.includes('"/for-attorneys"'));
    const home = readFileSync(join(root, "../static-site/index.html"), "utf8");
    assert.ok(home.includes("/app/for-attorneys"));
    // Dec 12, 2026 (artifact-fidelity build): the Magnet paragraph
    // (data-mh-html mhx536) lived in a homepage block the
    // founder-approved frontend swap removed. The link's home on the
    // rebuilt homepage is the footer's Three Doors column, per the
    // founder's Dec 12 footer manifest ("For Attorneys — the Filing
    // Desk"), carried once — the no-duplicate rule.
    assert.ok(
      home.includes(
        'href="https://immigration.niptei.com/app/for-attorneys">For Attorneys — the Filing Desk'
      ),
      "static homepage footer links the Filing Desk landing"
    );
    // Coexistence guards on the shared static file (the Dec 12 rules):
    assert.ok(home.includes("$750.00"), "asylum $850/$750-era figure intact");
    assert.ok(!home.includes("7198"), "the corrected typo stays corrected");
    assert.ok(home.includes("mhx518"), "cart-statics keys intact");
    assert.ok(!home.includes("More bundles"), "no duplicate bundle widget");
  });

  // --- B.4 scoreboard ---------------------------------------------------------
  await check("owner-panels serves the scoreboard; the panel renders it", () => {
    const route = read("src/app/api/owner-panels/route.ts");
    assert.ok(route.includes("registrations"));
    assert.ok(route.includes("lead_first_response"));
    assert.ok(route.includes("nurture_step_sent"));
    assert.ok(route.includes("evaluateNurtureSendingGate"));
    const panel = read("src/components/preparer/MarketingEnginePanel.tsx");
    assert.ok(panel.includes("Magnet scoreboard"));
    assert.ok(panel.includes("firstResponse"));
    assert.ok(panel.includes("armed"));
    const types = read("src/components/preparer/ownerPanels.ts");
    assert.ok(types.includes("registrations"));
    assert.ok(types.includes("gateReasons"));
  });

  console.log(`\nsmoke-magnet: ${passed} checks passed`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
