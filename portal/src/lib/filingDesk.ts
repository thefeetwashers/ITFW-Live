// Filing Desk — the paid service TO attorneys and DOJ-accredited
// representatives (Part 7, founder clarification Dec 11, 2026
// ~4:26 PM EST: the three Register doors must each land on a
// complete dashboard; the Attorney/DOJ door promises "your
// dashboard, verified badge, and the Filing Desk").
//
// The locked model (attorney-filing-desk agreement, Dec 10, 2026
// + the /join door line): the Desk completes forms CLERICALLY at
// $250 PER FORM, flat, under the attorney's direction. The fee is
// the ATTORNEY's — no client money ever passes through the Desk
// (Two-House Law: the attorney's clients remain the attorney's;
// the Desk case carries the attorney's own client REFERENCE, never
// the client's platform account, and only the documents the
// attorney sends with it).
//
// Status flow (the brief's): Received → In preparation → Ready /
// Returned to attorney. "Returned" is reachable from any active
// state and is terminal.
//
// Storage: public.filing_desk_cases (migration 0062). This lib is
// the pure core — fee math, validation, transitions, badge state —
// shared by the API route, both dashboards, and the smokes, so the
// numbers can never drift between screens.

/** Flat Desk fee per form, in cents — the locked $250. */
export const FILING_DESK_FEE_PER_FORM_CENTS = 25000;

export const DESK_STATUSES = [
  "received",
  "in_preparation",
  "ready",
  "returned",
] as const;
export type DeskStatus = (typeof DESK_STATUSES)[number];

export const DESK_STATUS_LABELS: Record<DeskStatus, string> = {
  received: "Received",
  in_preparation: "In preparation",
  ready: "Ready",
  returned: "Returned to attorney",
};

const TRANSITIONS: Record<DeskStatus, DeskStatus[]> = {
  received: ["in_preparation", "returned"],
  in_preparation: ["ready", "returned"],
  ready: ["returned"],
  returned: [],
};

export function isDeskStatus(value: unknown): value is DeskStatus {
  return (
    typeof value === "string" &&
    (DESK_STATUSES as readonly string[]).includes(value)
  );
}

/** The statuses a Desk case may move to from `status` — the flow
 *  above, enforced identically by the API and the queue UI. */
export function nextDeskStatuses(status: DeskStatus): DeskStatus[] {
  return TRANSITIONS[status] ?? [];
}

export function canTransitionDeskCase(
  from: DeskStatus,
  to: DeskStatus,
): boolean {
  return nextDeskStatuses(from).includes(to);
}

/** The Desk fee for a case: $250 × the number of forms, computed
 *  here and ONLY here — the API recomputes it from the submitted
 *  form codes; a browser-supplied fee is never read. */
export function deskFeeCents(forms: readonly string[]): number {
  return forms.length * FILING_DESK_FEE_PER_FORM_CENTS;
}

export function validateDeskForms(
  forms: unknown,
): { ok: true; forms: string[] } | { ok: false; error: string } {
  if (!Array.isArray(forms)) {
    return { ok: false, error: "forms must list the form codes for the Desk." };
  }
  const cleaned = forms
    .filter((f): f is string => typeof f === "string")
    .map((f) => f.trim())
    .filter((f) => f.length > 0);
  if (cleaned.length === 0) {
    return { ok: false, error: "Name at least one form for the Desk to prepare." };
  }
  if (cleaned.length > 20) {
    return { ok: false, error: "A Desk case carries at most 20 forms." };
  }
  if (new Set(cleaned).size !== cleaned.length) {
    return { ok: false, error: "Each form may be listed only once per Desk case." };
  }
  return { ok: true, forms: cleaned };
}

// ---------------------------------------------------------------------------
// Verified badge — HONEST states only. The badge renders from the
// account's real verification_status (the same field /api/me
// returns and the admin Verification Queue decides):
//   "verified" → the badge shows.
//   "pending"  → "Verification pending" — never the badge.
//   anything else → no badge claim at all.
// ---------------------------------------------------------------------------

export type BadgeState = "verified" | "pending" | "none";

export function badgeStateFor(verificationStatus: string | null | undefined): BadgeState {
  if (verificationStatus === "verified") return "verified";
  if (verificationStatus === "pending") return "pending";
  return "none";
}

export function badgeLabel(state: BadgeState, role: string | null | undefined): string {
  if (state === "verified") {
    return role === "nonprofit"
      ? "Verified — DOJ-accredited representative"
      : "Verified — licensed attorney";
  }
  if (state === "pending") return "Verification pending";
  return "Not verified yet";
}
