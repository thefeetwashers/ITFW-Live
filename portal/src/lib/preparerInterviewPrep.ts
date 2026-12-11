// Preparer Back Office — Interview Prep aggregation helpers
// (Dec 11, 2026, Interview School Part 4).
//
// PURE helpers only: no DB, no network, no clock reads beyond the
// timestamps handed in. They aggregate REAL practice rows written
// under the practice-data contract:
//
//   POST /api/interview-simulator inserts into audit_log:
//     actor_id    = the client's account id
//     entity_type = "interview_practice"
//     entity_id   = case id when the run was case-linked, else the
//                   client's account id
//     action      = "interview_practice_scored"
//     detail      = { caseId: string|null, bankId: string,
//                     trackId: string|null, totalQuestions: number,
//                     correctCount: number, passed: boolean,
//                     mode: string }
//
// Rows that do not match that shape are SKIPPED silently — never
// repaired, never guessed. With no valid rows the honest answer is
// zero sessions and "none recorded yet"; nothing here ever invents
// a session, a score, or a date.

export type PracticeBankSummary = {
  bankId: string;
  sessions: number;
  totalQuestions: number;
  totalCorrect: number;
};

export type PracticeSummary = {
  sessions: number;
  lastPracticedAt: string | null;
  totalQuestions: number;
  totalCorrect: number;
  byBank: PracticeBankSummary[];
};

export const EMPTY_PRACTICE_SUMMARY: PracticeSummary = {
  sessions: 0,
  lastPracticedAt: null,
  totalQuestions: 0,
  totalCorrect: 0,
  byBank: [],
};

type PracticeDetail = {
  bankId: string;
  totalQuestions: number;
  correctCount: number;
};

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function isNonNegativeInt(v: unknown): v is number {
  return typeof v === "number" && Number.isInteger(v) && v >= 0;
}

// Validate one audit_log detail payload against the contract.
// Returns null for anything malformed (wrong types, negative or
// non-integer counts, more correct than asked) — the caller skips it.
function practiceDetailFrom(detail: unknown): PracticeDetail | null {
  if (!isRecord(detail)) return null;
  const bankId = detail.bankId;
  const totalQuestions = detail.totalQuestions;
  const correctCount = detail.correctCount;
  if (typeof bankId !== "string" || !bankId) return null;
  if (!isNonNegativeInt(totalQuestions)) return null;
  if (!isNonNegativeInt(correctCount)) return null;
  if (correctCount > totalQuestions) return null;
  return { bankId, totalQuestions, correctCount };
}

/**
 * Aggregate audit_log rows ({ created_at, detail }) into a practice
 * summary. Malformed rows are skipped silently. The latest valid
 * row's created_at wins for lastPracticedAt; a row with an
 * unparseable created_at still counts as a session but never sets
 * the date.
 */
export function summarizePractice(detailRows: unknown[]): PracticeSummary {
  const byBankMap = new Map<string, PracticeBankSummary>();
  let sessions = 0;
  let totalQuestions = 0;
  let totalCorrect = 0;
  let lastPracticedAt: string | null = null;
  let lastPracticedMs = -Infinity;

  if (!Array.isArray(detailRows)) return { ...EMPTY_PRACTICE_SUMMARY, byBank: [] };

  for (const row of detailRows) {
    if (!isRecord(row)) continue;
    const parsed = practiceDetailFrom(row.detail);
    if (!parsed) continue;
    sessions += 1;
    totalQuestions += parsed.totalQuestions;
    totalCorrect += parsed.correctCount;
    const bank = byBankMap.get(parsed.bankId) ?? {
      bankId: parsed.bankId,
      sessions: 0,
      totalQuestions: 0,
      totalCorrect: 0,
    };
    bank.sessions += 1;
    bank.totalQuestions += parsed.totalQuestions;
    bank.totalCorrect += parsed.correctCount;
    byBankMap.set(parsed.bankId, bank);

    const createdAt = row.created_at;
    if (typeof createdAt === "string" && createdAt) {
      const ms = Date.parse(createdAt);
      if (!Number.isNaN(ms) && ms > lastPracticedMs) {
        lastPracticedMs = ms;
        lastPracticedAt = createdAt;
      }
    }
  }

  return {
    sessions,
    lastPracticedAt,
    totalQuestions,
    totalCorrect,
    byBank: Array.from(byBankMap.values()).sort((a, b) =>
      a.bankId.localeCompare(b.bankId)
    ),
  };
}

// ---------------------------------------------------------------------------
// Interview tracks
// ---------------------------------------------------------------------------

export type InterviewTrackId =
  | "green-card"
  | "n400"
  | "consular"
  | "k1"
  | "asylum";

const TRACK_LABELS: Record<InterviewTrackId, string> = {
  "green-card": "Green card interview",
  n400: "Naturalization (N-400) interview",
  consular: "Consular interview",
  k1: "K-1 fiancé(e) interview",
  asylum: "Asylum interview",
};

export function trackLabelFor(trackId: string | null | undefined): string {
  if (trackId && trackId in TRACK_LABELS) {
    return TRACK_LABELS[trackId as InterviewTrackId];
  }
  return "Interview track not set yet";
}

/**
 * Derive the interview track from a case's form list. Priority is
 * the order the forms decide the interview type: an asylum case
 * (I-589) is an asylum interview even if other forms ride along,
 * then N-400, then I-129F (K-1), then I-485 (green card), then
 * DS-260 (consular). No matching form → null (track not set).
 * (Local copy of the interviewSchool mapping — that lib does not
 * exist in this tree yet; keep the two in sync when it lands.)
 */
export function trackIdForForms(
  forms: readonly string[] | null | undefined
): InterviewTrackId | null {
  if (!Array.isArray(forms)) return null;
  const normalized = new Set(
    forms
      .filter((f): f is string => typeof f === "string")
      .map((f) => f.trim().toUpperCase())
  );
  if (normalized.has("I-589")) return "asylum";
  if (normalized.has("N-400")) return "n400";
  if (normalized.has("I-129F")) return "k1";
  if (normalized.has("I-485")) return "green-card";
  if (normalized.has("DS-260")) return "consular";
  return null;
}

// ---------------------------------------------------------------------------
// Readiness line
// ---------------------------------------------------------------------------

function formatPracticeDate(iso: string): string | null {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return null;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(ms));
}

/**
 * One plain line joining documents status + interview stage + prep
 * status, e.g.:
 *   "Documents 80% ready (1 blocking) · Interview stage: Interview
 *    scheduled · Practice: 3 sessions, last Dec 9 — 24 of 30 correct."
 * With zero sessions the practice segment reads
 * "Practice: none recorded yet." A null documentsReadyPct means the
 * packet has not been audited — said plainly, never shown as 0%.
 */
export function readinessLineFor(args: {
  documentsReadyPct: number | null;
  blockingCount: number;
  interviewStageLabel: string;
  practice: PracticeSummary;
}): string {
  const { documentsReadyPct, blockingCount, interviewStageLabel, practice } =
    args;

  let documentsSegment: string;
  if (documentsReadyPct === null) {
    documentsSegment = "Documents not audited yet";
  } else {
    const pct = Math.round(documentsReadyPct);
    documentsSegment = `Documents ${pct}% ready`;
    if (blockingCount > 0) {
      documentsSegment += ` (${blockingCount} blocking)`;
    }
  }

  let practiceSegment: string;
  if (!practice || practice.sessions <= 0) {
    practiceSegment = "Practice: none recorded yet.";
  } else {
    const sessionWord = practice.sessions === 1 ? "session" : "sessions";
    const last = practice.lastPracticedAt
      ? formatPracticeDate(practice.lastPracticedAt)
      : null;
    practiceSegment =
      `Practice: ${practice.sessions} ${sessionWord}` +
      (last ? `, last ${last}` : "") +
      ` — ${practice.totalCorrect} of ${practice.totalQuestions} correct.`;
  }

  const stage = interviewStageLabel?.trim()
    ? interviewStageLabel.trim()
    : "Not set";
  return `${documentsSegment} · Interview stage: ${stage} · ${practiceSegment}`;
}
