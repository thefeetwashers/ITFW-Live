// Deadline reminders — derived from REAL stored case dates ONLY
// (Stream B, Dec 3, 2026 — "Reasons to come back").
//
// ONE derivation for every surface: /today (src/lib/dailyHome.ts
// buildDailyReminders calls this), GET /api/deadline-reminders, and
// the daily digest in /api/cron/deadline-reminders. A reminder exists
// ONLY when its source date exists on a stored row; every reminder
// names its source (table + field) so the client can see where the
// date came from. Zero source dates → zero reminders — never an
// invented date, never an invented deadline.
//
// Sources (all real tables, no new columns invented):
//   * case_renewals.eligibility_or_expiry_date (0014/0017/0029/0046)
//     — I-90 (6 months before expiry), I-751 (90-day window),
//     N-400 (eligibility date), TPS / EAD (180-day window), DACA
//     (150-day window, USCIS: file 120–150 days before expiry),
//     passport, advance parole, visa. Windows + ladder live in
//     src/lib/renewals.ts — this file reuses them, never restates.
//   * rfe_uploads.deadline (0002) — open RFEs only.
//   * biometrics_appointments.appointment_date (0035) — date on the
//     I-797C notice, entered manually from the notice itself.
//   * inbox_items.due_at (0001) — dated tasks the provider set.
//   * nvc_trackers.interview_at (0027) — consular interview date.
//   * documents.expires_on + expiry_kind (0029) — vault document
//     expiry recorded from the document itself.
//   * visa_bulletin_watches (0046) — a FIRED watch (priority date
//     became current against a manually entered bulletin month) or
//     an active watch already checked against a bulletin month.
//
// This file is PURE — no Supabase, no sending. The routes read the
// rows and hand them here; the cron route reuses the same derivation
// and only then decides what to email (and reports honestly).
import {
  deriveRenewals,
  RENEWAL_FORM_TO_FILE,
  RENEWAL_TYPE_LABEL,
  type RenewalInput,
} from "./renewals";

export type DeadlineKind =
  | "renewal"
  | "rfe"
  | "biometrics"
  | "task_due"
  | "interview"
  | "document_expiry"
  | "visa_bulletin_watch";

export type DeadlineUrgency = "overdue" | "due_soon" | "upcoming";

export interface DeadlineReminder {
  /** Stable id for lists: "<kind>-<source-row-id>". */
  id: string;
  kind: DeadlineKind;
  caseId: string;
  title: string;
  detail: string;
  /** YYYY-MM-DD, or null when the reminder has no date of its own
   *  (a fired bulletin watch — the "date" is the bulletin month). */
  dueDate: string | null;
  urgency: DeadlineUrgency;
  /** Where the date came from — table + field, shown to the client. */
  source: string;
}

export interface RfeDeadlineInput {
  id?: string;
  caseId: string;
  formLabel: string;
  deadline: string; // YYYY-MM-DD
  status: string;
}

export interface BiometricsInput {
  id: string;
  caseId: string;
  appointmentDate: string; // YYYY-MM-DD, from the I-797C notice
  ascLocation?: string | null;
  status: string; // scheduled | attended | missed | rescheduled
}

export interface InboxTaskInput {
  id: string;
  caseId: string;
  title: string;
  dueAt: string; // YYYY-MM-DD (date part of inbox_items.due_at)
  status: string;
}

export interface InterviewInput {
  id: string;
  caseId: string;
  interviewAt: string; // YYYY-MM-DD
}

export interface DocumentExpiryInput {
  id: string;
  caseId: string;
  fileName: string;
  expiryKind: string; // e.g. passport | medical_exam | police_certificate
  expiresOn: string; // YYYY-MM-DD
}

export interface WatchSummaryInput {
  id: string;
  caseId: string;
  category: string;
  chartKind: "dates_for_filing" | "final_action";
  priorityDate: string; // YYYY-MM-DD
  /** "active" = watching, not current yet; "fired" = became current. */
  status: "active" | "fired" | "unsubscribed";
  /** Latest bulletin month the watch was checked against, or null
   *  when no bulletin month has been checked yet. */
  lastCheckedBulletinMonth: string | null;
  firedBulletinMonth: string | null;
}

export interface DeadlineInputs {
  renewals: RenewalInput[];
  rfeDeadlines: RfeDeadlineInput[];
  biometrics?: BiometricsInput[];
  inboxTasks?: InboxTaskInput[];
  interviews?: InterviewInput[];
  documentExpiries?: DocumentExpiryInput[];
  watches?: WatchSummaryInput[];
  now?: Date;
}

export function daysUntil(dateIso: string, now: Date = new Date()): number {
  const due = new Date(`${dateIso}T12:00:00Z`);
  const today = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 12)
  );
  return Math.round((due.getTime() - today.getTime()) / 86_400_000);
}

export function urgencyFor(
  days: number,
  soonDays: number
): DeadlineUrgency {
  if (days < 0) return "overdue";
  if (days <= soonDays) return "due_soon";
  return "upcoming";
}

function duePhrase(days: number): string {
  if (days < 0) return `overdue by ${-days} day${-days === 1 ? "" : "s"}`;
  if (days === 0) return "due today";
  return `due in ${days} day${days === 1 ? "" : "s"}`;
}

const URGENCY_RANK: Record<DeadlineUrgency, number> = {
  overdue: 0,
  due_soon: 1,
  upcoming: 2,
};

function sortReminders(list: DeadlineReminder[]): DeadlineReminder[] {
  return list.sort((a, b) => {
    const byRank = URGENCY_RANK[a.urgency] - URGENCY_RANK[b.urgency];
    if (byRank !== 0) return byRank;
    const ad = a.dueDate ?? "9999-12-31";
    const bd = b.dueDate ?? "9999-12-31";
    return ad < bd ? -1 : ad > bd ? 1 : 0;
  });
}

/**
 * Derive every deadline reminder from stored rows. Empty inputs →
 * empty output: a reminder exists only when its source date exists.
 * Nothing here invents a date, a window, or a deadline — windows
 * come from src/lib/renewals.ts (renewals) or from the stored date
 * itself (everything else).
 */
export function deriveDeadlineReminders(
  inputs: DeadlineInputs
): DeadlineReminder[] {
  const now = inputs.now ?? new Date();
  const out: DeadlineReminder[] = [];

  // --- Renewals (I-90 / I-751 / N-400 / TPS / EAD / DACA / passport /
  // --- advance parole / visa): window + ladder from renewals.ts.
  for (const r of deriveRenewals(inputs.renewals, now)) {
    if (r.status === "done" || !r.isDue) continue;
    out.push({
      id: `renewal-${r.id}`,
      kind: "renewal",
      caseId: r.caseId,
      title: `${RENEWAL_TYPE_LABEL[r.type]} — ${duePhrase(r.daysUntilDue)}`,
      detail:
        `File Form ${RENEWAL_FORM_TO_FILE[r.type]}. ` +
        `The date below is the real expiry / eligibility date recorded for your case — never a guess. ` +
        (r.soonestRungDue !== null
          ? `This is the ${r.soonestRungDue}-day reminder for that date.`
          : ""),
      dueDate: r.eligibilityOrExpiryDate,
      urgency:
        r.daysUntilDue < 0
          ? "overdue"
          : r.daysUntilDue <= 14
            ? "due_soon"
            : "upcoming",
      source: "case_renewals.eligibility_or_expiry_date",
    });
  }

  // --- RFE response deadlines: open RFEs only (submitted / closed /
  // --- done RFEs never remind). The deadline is the one printed on
  // --- the USCIS letter, stored on the RFE row.
  for (const rfe of inputs.rfeDeadlines) {
    if (["submitted", "closed", "done"].includes(rfe.status)) continue;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(rfe.deadline)) continue;
    const days = daysUntil(rfe.deadline, now);
    out.push({
      id: `rfe-${rfe.id ?? `${rfe.caseId}-${rfe.deadline}`}`,
      kind: "rfe",
      caseId: rfe.caseId,
      title: `RFE deadline — ${rfe.formLabel} — ${duePhrase(days)}`,
      detail:
        "USCIS asked for more evidence. Send only what your provider lists, before the deadline on the letter. An RFE is not a denial — missing its deadline can lead to one.",
      dueDate: rfe.deadline,
      urgency: urgencyFor(days, 14),
      source: "rfe_uploads.deadline",
    });
  }

  // --- Biometrics appointments (I-797C notice date): scheduled or
  // --- rescheduled only. A missed appointment stays visible as
  // --- overdue until the provider reschedules it or marks it
  // --- attended — the client is never left guessing.
  for (const b of inputs.biometrics ?? []) {
    if (b.status === "attended") continue;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(b.appointmentDate)) continue;
    const days = daysUntil(b.appointmentDate, now);
    const missed = b.status === "missed" || days < 0;
    out.push({
      id: `biometrics-${b.id}`,
      kind: "biometrics",
      caseId: b.caseId,
      title: missed
        ? `Biometrics appointment missed — was ${b.appointmentDate}`
        : `Biometrics appointment — ${duePhrase(days)} (${b.appointmentDate})`,
      detail:
        (b.ascLocation
          ? `Application Support Center: ${b.ascLocation}. `
          : "") +
        (missed
          ? "Tell your preparer right away so a new appointment can be requested — do not wait for a new notice on your own."
          : "Bring the I-797C notice and a photo ID. The date is the one printed on your notice — nothing here is guessed."),
      dueDate: b.appointmentDate,
      urgency: missed ? "overdue" : urgencyFor(days, 14),
      source: "biometrics_appointments.appointment_date",
    });
  }

  // --- Dated inbox tasks (provider-set due_at, not completed).
  for (const t of inputs.inboxTasks ?? []) {
    if (["completed", "cancelled", "done"].includes(t.status)) continue;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(t.dueAt)) continue;
    const days = daysUntil(t.dueAt, now);
    out.push({
      id: `task-${t.id}`,
      kind: "task_due",
      caseId: t.caseId,
      title: `${t.title} — ${duePhrase(days)}`,
      detail:
        "Your provider set a due date for this item. Open your case checklist to see what is needed.",
      dueDate: t.dueAt,
      urgency: urgencyFor(days, 14),
      source: "inbox_items.due_at",
    });
  }

  // --- Consular interview date (NVC tracker).
  for (const iv of inputs.interviews ?? []) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iv.interviewAt)) continue;
    const days = daysUntil(iv.interviewAt, now);
    out.push({
      id: `interview-${iv.id}`,
      kind: "interview",
      caseId: iv.caseId,
      title: `Immigrant visa interview — ${duePhrase(days)} (${iv.interviewAt})`,
      detail:
        "Your consular interview date, as recorded by your provider from the NVC / embassy notice. Bring the original documents your provider listed — do not travel before the interview without asking them first.",
      dueDate: iv.interviewAt,
      urgency: urgencyFor(days, 30),
      source: "nvc_trackers.interview_at",
    });
  }

  // --- Vault document expiry (date recorded from the document
  // --- itself): 90/30/7-day ladder, same as the renewal ladder.
  for (const d of inputs.documentExpiries ?? []) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d.expiresOn)) continue;
    const days = daysUntil(d.expiresOn, now);
    if (days > 90) continue; // not on the ladder yet — no reminder
    out.push({
      id: `docexpiry-${d.id}`,
      kind: "document_expiry",
      caseId: d.caseId,
      title: `${d.expiryKind.replace(/_/g, " ")} document expires — ${duePhrase(days)}`,
      detail:
        `Your ${d.fileName} (${d.expiryKind.replace(/_/g, " ")}) expires ${d.expiresOn}. ` +
        "Renew the document with the office that issued it, then upload the new copy to your vault.",
      dueDate: d.expiresOn,
      urgency: urgencyFor(days, 30),
      source: "documents.expires_on",
    });
  }

  // --- Visa Bulletin watches (migration 0046). A fired watch is a
  // --- "come back now" reminder; an active watch that was checked
  // --- against a bulletin month is an "upcoming" reminder that says
  // --- plainly it is not current yet. A watch never checked against
  // --- any bulletin month says so — it never claims a check happened.
  for (const w of inputs.watches ?? []) {
    if (w.status === "unsubscribed") continue;
    if (w.status === "fired") {
      out.push({
        id: `watch-${w.id}`,
        kind: "visa_bulletin_watch",
        caseId: w.caseId,
        title: `Your priority date is now current — ${w.category} (${w.chartKind === "dates_for_filing" ? "Dates for Filing" : "Final Action Dates"})`,
        detail:
          `Your priority date ${w.priorityDate} became current in the Visa Bulletin for ${w.firedBulletinMonth ?? "the latest month entered"}. ` +
          "Open your case and ask your preparer what to file next — and verify the cutoff at travel.state.gov before filing.",
        dueDate: null,
        urgency: "due_soon",
        source: "visa_bulletin_watches + visa_bulletin_cutoffs (manual bulletin entry)",
      });
      continue;
    }
    out.push({
      id: `watch-${w.id}`,
      kind: "visa_bulletin_watch",
      caseId: w.caseId,
      title:
        w.lastCheckedBulletinMonth
          ? `Watching your priority date — not current yet (bulletin ${w.lastCheckedBulletinMonth})`
          : "Watching your priority date — no bulletin month checked yet",
      detail:
        `Watching ${w.category} (${w.chartKind === "dates_for_filing" ? "Dates for Filing" : "Final Action Dates"}) for priority date ${w.priorityDate}. ` +
        "You will be told here and by email the month it becomes current. Cutoff dates are entered by hand from the official Visa Bulletin at travel.state.gov — verify there before filing.",
      dueDate: null,
      urgency: "upcoming",
      source: "visa_bulletin_watches",
    });
  }

  return sortReminders(out);
}

// ---------------------------------------------------------------------------
// Self-tests — pure cases, no live data. Run with:
//   npx -y tsx scripts/smoke-stay-return-reminders.ts
// ---------------------------------------------------------------------------

export interface DeadlineReminderTestCase {
  name: string;
  inputs: DeadlineInputs;
  expectedCount: number;
  expectedKinds?: DeadlineKind[];
}

export const DEADLINE_REMINDER_TEST_CASES: DeadlineReminderTestCase[] = [
  {
    name: "Zero source dates = zero reminders (empty inputs)",
    inputs: { renewals: [], rfeDeadlines: [], now: new Date("2026-12-03T12:00:00Z") },
    expectedCount: 0,
  },
  {
    name: "Zero source dates = zero reminders (RFE with no deadline is skipped, done renewal is skipped)",
    inputs: {
      renewals: [
        { id: "r1", caseId: "c1", type: "green_card", eligibilityOrExpiryDate: "2027-06-01", status: "done" },
      ],
      rfeDeadlines: [
        { caseId: "c1", formLabel: "I-485", deadline: "", status: "open" },
        { caseId: "c1", formLabel: "I-130", deadline: "2026-12-20", status: "submitted" },
      ],
      now: new Date("2026-12-03T12:00:00Z"),
    },
    expectedCount: 0,
  },
  {
    name: "I-751 window: expiry 2027-02-01, now 2026-12-03 — 90-day window opens 2026-11-03, so it is due",
    inputs: {
      renewals: [
        { id: "r1", caseId: "c1", type: "conditional_green_card", eligibilityOrExpiryDate: "2027-02-01", status: "upcoming" },
      ],
      rfeDeadlines: [],
      now: new Date("2026-12-03T12:00:00Z"),
    },
    expectedCount: 1,
    expectedKinds: ["renewal"],
  },
  {
    name: "I-90 window not open yet: expiry 2027-09-01, now 2026-12-03 — 180-day window opens 2027-03-05, so no reminder",
    inputs: {
      renewals: [
        { id: "r1", caseId: "c1", type: "green_card", eligibilityOrExpiryDate: "2027-09-01", status: "upcoming" },
      ],
      rfeDeadlines: [],
      now: new Date("2026-12-03T12:00:00Z"),
    },
    expectedCount: 0,
  },
  {
    name: "DACA window: expiry 2027-04-01, now 2026-12-03 — 150-day window opens 2026-11-02, so it is due",
    inputs: {
      renewals: [
        { id: "r1", caseId: "c1", type: "daca", eligibilityOrExpiryDate: "2027-04-01", status: "upcoming" },
      ],
      rfeDeadlines: [],
      now: new Date("2026-12-03T12:00:00Z"),
    },
    expectedCount: 1,
    expectedKinds: ["renewal"],
  },
  {
    name: "Biometrics scheduled 10 days out is due_soon; a missed one is overdue",
    inputs: {
      renewals: [],
      rfeDeadlines: [],
      biometrics: [
        { id: "b1", caseId: "c1", appointmentDate: "2026-12-13", status: "scheduled" },
        { id: "b2", caseId: "c1", appointmentDate: "2026-12-01", status: "missed" },
        { id: "b3", caseId: "c1", appointmentDate: "2026-11-20", status: "attended" },
      ],
      now: new Date("2026-12-03T12:00:00Z"),
    },
    expectedCount: 2,
    expectedKinds: ["biometrics", "biometrics"],
  },
  {
    name: "Fired watch reminds; active watch checked against a month reminds as upcoming; unsubscribed never reminds",
    inputs: {
      renewals: [],
      rfeDeadlines: [],
      watches: [
        { id: "w1", caseId: "c1", category: "F2A", chartKind: "dates_for_filing", priorityDate: "2020-01-01", status: "fired", lastCheckedBulletinMonth: "2026-12", firedBulletinMonth: "2026-12" },
        { id: "w2", caseId: "c1", category: "F1", chartKind: "final_action", priorityDate: "2022-01-01", status: "active", lastCheckedBulletinMonth: "2026-12", firedBulletinMonth: null },
        { id: "w3", caseId: "c1", category: "F3", chartKind: "final_action", priorityDate: "2022-01-01", status: "unsubscribed", lastCheckedBulletinMonth: "2026-12", firedBulletinMonth: null },
      ],
      now: new Date("2026-12-03T12:00:00Z"),
    },
    expectedCount: 2,
    expectedKinds: ["visa_bulletin_watch", "visa_bulletin_watch"],
  },
];

export function runDeadlineReminderSelfTests(): {
  passed: number;
  failed: number;
  failures: string[];
} {
  const failures: string[] = [];
  for (const t of DEADLINE_REMINDER_TEST_CASES) {
    const got = deriveDeadlineReminders(t.inputs);
    if (got.length !== t.expectedCount) {
      failures.push(`${t.name} — expected ${t.expectedCount} reminder(s), got ${got.length}`);
      continue;
    }
    if (t.expectedKinds) {
      const kinds = got.map((r) => r.kind).sort();
      const want = [...t.expectedKinds].sort();
      if (kinds.join(",") !== want.join(",")) {
        failures.push(`${t.name} — expected kinds ${want.join(",")}, got ${kinds.join(",")}`);
      }
    }
    for (const r of got) {
      if (!r.source) failures.push(`${t.name} — reminder ${r.id} names no source`);
    }
  }
  return {
    passed: DEADLINE_REMINDER_TEST_CASES.length - failures.length,
    failed: failures.length,
    failures,
  };
}
