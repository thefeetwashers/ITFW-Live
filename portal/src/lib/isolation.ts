// Role isolation — pure, testable enforcement used by every dashboard.
// This is the UI / app-layer mirror of the database rules in migration
// 0001 is_case_participant() (client OR assigned provider) + 0011
// is_assigned_student(). The database (RLS) is the real enforcement;
// these helpers make the UI hide what the database already refuses,
// so a user never sees a button for something they cannot do.
//
// TWO-HOUSE LAW — DECIDED Dec 10, 2026 (founder), SUPERSEDING §7a.
// §7a (Dec 3, 2026) granted Founder/Admin FULL visibility of all cases
// (canViewCase returned true for founder_admin, matching migration
// 0003's blanket select_founder_admin_* SELECT policies). That
// decision is RETIRED. The rule now is:
//
//   (a) Two houses: main-platform clients belong to the founder; each
//       storefront preparer's clients belong to that preparer.
//   (b) Strict tenant isolation: a professional sees ONLY their own
//       clients / cases — unchanged for every non-admin role below.
//   (c) Founder/Admin sees a storefront's FRAME only — that a case
//       exists, its status, counts, the storefront's public page,
//       order counts, rent status and complaint flags — but NOT case
//       CONTENTS (documents, messages, case-file internals).
//   (d) The ONE exception is complaint / support access: it must be
//       audit-logged (and visible to the preparer) BEFORE the content
//       is opened. Admin content access with no logged grant FAILS —
//       canViewCaseContents() returns false, never a default-true.
//   (e) Main-house exception: a case assigned to the founder's OWN
//       preparer account is the founder's own case (she is its
//       assigned provider), so its contents are hers like any
//       assigned provider's — no grant needed. See isMainHouseCase().
//
// The database mirror of this law is DRAFT migration
// 0057_itfw_two_house_admin_frame.sql (0056 was already taken by
// 0056_itfw_listed_profile_addons_rpc.sql) — NOT APPLIED, founder-
// gated. Until it applies, migration 0003 §7a still grants the old
// blanket read at the RLS layer; this module is the app-layer rule
// and must not be cited as proof the database already enforces it.
// docs/permissions-matrix.md §4 still records §7a and needs the same
// update when the founder approves the migration.
export type IsolationRole =
  | "client"
  | "preparer"
  | "attorney"
  | "doj_standard"
  | "doj_full"
  | "law_student"
  | "teacher"
  | "family"
  | "staff"
  | "founder_admin";

export interface CaseRef {
  id: string;
  clientId: string;
  assignedProviderId: string | null;
  /** Account ids of law students explicitly assigned by the supervisor. */
  studentIds?: string[];
}

export interface Viewer {
  accountId: string;
  role: IsolationRole;
  /** Cases this student was explicitly assigned to (supervisor-assigned). */
  assignedCaseIds?: string[];
  /** Family invite: the ONE case this family member was invited to. */
  familyCaseId?: string | null;
  canViewInvoices?: boolean;
  canViewMessages?: boolean;
  /**
   * TWO-HOUSE LAW (Dec 10, 2026): for a founder_admin viewer ONLY —
   * the founder's own PREPARER account id (src/lib/founder.ts
   * FOUNDER_ACCOUNT_ID). The admin account and the founder's
   * preparer account are two separate accounts (admin signs in as
   * nipteiapp@gmail.com; the founder serves clients as
   * thefeetwashers@gmail.com), so "is this one of the founder's own
   * cases?" cannot be answered from the admin viewer's accountId
   * alone. Callers building a founder_admin Viewer set this from
   * FOUNDER_ACCOUNT_ID; a case whose assignedProviderId equals it is
   * a MAIN-HOUSE case. Left unset, no case is main-house for this
   * viewer and every storefront case needs a logged grant for
   * content access — the fail-closed default.
   */
  founderPreparerAccountId?: string | null;
  /**
   * STAFF SEAT (Dec 12, 2026, src/lib/staffSeat.ts): for a staff
   * viewer ONLY — the account id of the shop OWNER whose accepted
   * seat the staff member holds. A staff viewer participates in
   * exactly the cases whose assignedProviderId equals this id.
   * Left unset, a staff viewer participates in NO case — the
   * fail-closed default (staff accounts hold no cases of their
   * own; their own accountId must never match a case's provider).
   */
  staffShopOwnerAccountId?: string | null;
}

/**
 * A logged complaint / support access grant — the ONLY way a
 * founder_admin viewer may open the CONTENTS of a storefront
 * (not-main-house) case under the Two-House Law.
 *
 * A grant is a claim that an audit-log row was written FIRST (the
 * database row lives in admin_case_access_log, draft migration
 * 0057). This pure module cannot write or read that log; callers
 * must construct a grant ONLY from a persisted log row, never from
 * request input alone. `grantedBy` is the account id that recorded
 * the access (normally the admin themself); the log row is visible
 * to the case's assigned preparer, per the law.
 */
export interface AdminCaseAccessGrant {
  /** Why the content is being opened. No other reason is valid. */
  reason: "complaint" | "support";
  /** The ONE case this grant covers. A grant never spans cases. */
  caseId: string;
  /** ISO timestamp the access was written to the audit log. */
  loggedAt: string;
  /** Account id that recorded the logged access. */
  grantedBy: string;
}

/** Is a grant present AND well-formed for exactly this case? A grant
 *  for another case, an unlogged grant (no/blank/unparseable
 *  loggedAt), a grant with no recorder, or any reason other than
 *  complaint/support is NOT a grant — content access fails. */
export function isValidAdminCaseAccessGrant(
  grant: AdminCaseAccessGrant | null | undefined,
  caseId: string
): boolean {
  if (!grant) return false;
  if (grant.reason !== "complaint" && grant.reason !== "support") return false;
  if (grant.caseId !== caseId) return false;
  if (typeof grant.grantedBy !== "string" || grant.grantedBy.trim() === "") {
    return false;
  }
  if (typeof grant.loggedAt !== "string" || grant.loggedAt.trim() === "") {
    return false;
  }
  return !Number.isNaN(Date.parse(grant.loggedAt));
}

/**
 * Is this case one of the founder's OWN (main-house) cases — i.e.
 * assigned to the founder's own preparer account? Only meaningful
 * for founder_admin viewers; always false for every other role and
 * when founderPreparerAccountId was not supplied (fail closed).
 */
export function isMainHouseCase(viewer: Viewer, c: CaseRef): boolean {
  if (viewer.role !== "founder_admin") return false;
  if (c.assignedProviderId == null) return false;
  return (
    c.assignedProviderId === viewer.accountId ||
    (viewer.founderPreparerAccountId != null &&
      c.assignedProviderId === viewer.founderPreparerAccountId)
  );
}

/** The participation rule every non-admin role has always had:
 *  client — own cases only; family — the invited case only;
 *  law_student — supervisor-assigned cases only; preparer /
 *  attorney / doj_standard / doj_full — assigned-provider cases
 *  only; teacher — no cases. Unchanged by the Two-House Law. */
function isCaseParticipant(viewer: Viewer, c: CaseRef): boolean {
  if (viewer.role === "teacher") return false; // teaching only — no cases
  if (viewer.role === "client") return c.clientId === viewer.accountId;
  if (viewer.role === "family") {
    return viewer.familyCaseId != null && c.id === viewer.familyCaseId;
  }
  if (viewer.role === "law_student") {
    return (viewer.assignedCaseIds ?? []).includes(c.id);
  }
  if (viewer.role === "staff") {
    // Staff seat: the shop's cases only — cases assigned to the
    // shop OWNER's account, never the staff member's own id.
    return (
      viewer.staffShopOwnerAccountId != null &&
      c.assignedProviderId === viewer.staffShopOwnerAccountId
    );
  }
  // preparer / attorney / doj_standard / doj_full: assigned provider only.
  return c.assignedProviderId === viewer.accountId;
}

/**
 * FRAME access: may this viewer see that this case EXISTS — its
 * existence, status, counts and other frame metadata (never
 * documents, messages or case-file internals)?
 *
 * founder_admin: TRUE for every case (Two-House Law (c) — the admin
 * oversees every storefront's frame). Every other role: exactly the
 * participation rule — if you are not on the case, you cannot even
 * see that it exists.
 */
export function canViewCaseFrame(viewer: Viewer, c: CaseRef): boolean {
  if (viewer.role === "founder_admin") return true;
  return isCaseParticipant(viewer, c);
}

/**
 * CONTENT access: may this viewer open this case's CONTENTS —
 * documents, messages, invoices and case-file internals?
 *
 * founder_admin (Two-House Law (c)+(d)+(e)):
 *   - main-house case (assigned to the founder's own preparer
 *     account): TRUE — it is her own case.
 *   - any other (storefront) case: TRUE only with a valid logged
 *     complaint/support grant for THIS case; FALSE otherwise.
 *     Admin content access without a logged reason FAILS.
 * Every other role: exactly the participation rule, unchanged —
 * plus, for family viewers, the per-section gates below
 * (familyCanViewMessages / familyCanViewInvoices) still apply on
 * top of this: passing canViewCaseContents never by itself gives a
 * family viewer the thread or the invoices.
 */
export function canViewCaseContents(
  viewer: Viewer,
  c: CaseRef,
  accessGrant?: AdminCaseAccessGrant | null
): boolean {
  if (viewer.role === "founder_admin") {
    if (isMainHouseCase(viewer, c)) return true;
    return isValidAdminCaseAccessGrant(accessGrant, c.id);
  }
  return isCaseParticipant(viewer, c);
}

/**
 * @deprecated FRAME semantics only — this is the legacy name kept so
 * existing callers keep compiling. It answers "may this viewer see
 * that this case exists" (canViewCaseFrame), NOT "may they open its
 * contents". The Dec 3, 2026 §7a blanket rule (founder_admin sees
 * everything, contents included) is RETIRED by the Dec 10, 2026
 * Two-House Law. NEVER gate documents, messages, invoices or case
 * detail on this function for a founder_admin viewer — use
 * canViewCaseContents(viewer, c, accessGrant) instead.
 */
export function canViewCase(viewer: Viewer, c: CaseRef): boolean {
  return canViewCaseFrame(viewer, c);
}

/** Family members see ONLY their invited case, ONLY the slots they were
 *  given: never messages, never invoices unless allowed, never other cases. */
export function familyCanViewMessages(viewer: Viewer): boolean {
  return viewer.role === "family" && viewer.canViewMessages === true;
}
export function familyCanViewInvoices(viewer: Viewer): boolean {
  return viewer.role === "family" && viewer.canViewInvoices === true;
}

/** Filter a case list to exactly what this viewer may see the FRAME
 *  of. This is the function the two-professional isolation test
 *  exercises (see report): two professionals with different
 *  accountIds, each assigned different cases, must each receive only
 *  their own cases — never the other's, never unassigned cases.
 *  For founder_admin the frame list is every case (Two-House Law
 *  (c)); use filterCaseContentsForViewer for anything that will
 *  render case contents. */
export function filterCasesForViewer<T extends CaseRef>(
  viewer: Viewer,
  cases: T[]
): T[] {
  return cases.filter((c) => canViewCaseFrame(viewer, c));
}

/** Filter a case list to the cases whose CONTENTS this viewer may
 *  open. For founder_admin that is main-house cases plus, per case,
 *  a case covered by `accessGrant` (one grant covers one case).
 *  Every other role: identical to filterCasesForViewer. */
export function filterCaseContentsForViewer<T extends CaseRef>(
  viewer: Viewer,
  cases: T[],
  accessGrant?: AdminCaseAccessGrant | null
): T[] {
  return cases.filter((c) => canViewCaseContents(viewer, c, accessGrant));
}

/** A professional sends from INSIDE their own dashboard, never from a
 *  personal phone/email. A client replies from INSIDE their portal (or
 *  by SMS/WhatsApp/email reply, which lands back in the same thread). */
export const SEND_FROM_RULE =
  "Send only from inside your dashboard / portal, through your own connected provider account. Never from a personal phone or personal email.";
