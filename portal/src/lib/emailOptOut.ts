// Email opt-outs — the suppression law behind /unsubscribe
// (Dec 12, 2026).
//
// THE RULE THIS MODULE ENFORCES: an address on the opt-out list
// (public.email_opt_outs, migration 0063) NEVER receives a nurture
// draft, and if the opt-out check itself cannot run — table not
// created yet, database unreachable — drafting FAILS CLOSED: no
// drafts are built. "We could not check" is never treated as "not
// opted out." That is what lets the Marketing panel lift its
// pre-send blocker from a real probe instead of a promise.
//
// SHAPE: the store sits behind a small table interface so the
// logic (record / already-recorded / unavailable, suppression,
// fail-closed partitioning) is testable without a database
// (smoke-unsubscribe.ts drives it with a fake table). Production
// uses the Supabase adapter below with the service-role client —
// the table has RLS enabled with no policies, so the service role
// is the only door, exactly as the migration states.
//
// HONEST DEGRADATION: when storage is unavailable, record()
// reports "storage_unavailable" — it NEVER pretends an opt-out was
// saved. The /unsubscribe page shows that state plainly and gives
// the phone/email route instead of a fake success.
import type { SupabaseClient } from "@supabase/supabase-js";
import { isMissingSchemaError } from "./apiErrors";
import { UNSUBSCRIBE_URL } from "./seo";
import {
  buildLeadNurtureSequence,
  NURTURE_BOUNDARY,
  type NurtureLead,
  type NurtureSequence,
} from "./leadNurture";

export { UNSUBSCRIBE_URL };

/** Where an opt-out arrived from — mirrors the CHECK in 0063. */
export const OPT_OUT_SOURCES = [
  "unsubscribe_page",
  "nurture_email_link",
  "reply_stop",
  "phone_request",
  "email_request",
] as const;
export type OptOutSource = (typeof OPT_OUT_SOURCES)[number];

export function isOptOutSource(value: unknown): value is OptOutSource {
  return (
    typeof value === "string" &&
    (OPT_OUT_SOURCES as readonly string[]).includes(value)
  );
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Trim + lowercase an address, or null when it cannot be one.
 *  Storage and comparison always use this normalized form (the
 *  column is citext as a second line of defence). */
export function normalizeEmail(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const email = raw.trim().toLowerCase();
  if (email.length === 0 || email.length > 254) return null;
  return EMAIL_RE.test(email) ? email : null;
}

/** The minimal table surface the store needs. The Supabase adapter
 *  implements it against email_opt_outs; smokes implement it in
 *  memory. Methods throw on database failure — the store turns a
 *  throw into an honest "unavailable", never a success. */
export interface OptOutTable {
  findByEmail(email: string): Promise<{ id: string } | null>;
  insert(email: string, source: OptOutSource): Promise<{ id: string }>;
  probe(): Promise<void>;
}

export type RecordOptOutResult =
  | { status: "recorded"; id: string }
  | { status: "already_recorded"; id: string }
  | { status: "storage_unavailable" };

export type OptOutLookup =
  | { ok: true; optedOut: ReadonlySet<string> }
  | { ok: false };

export interface OptOutStore {
  record(email: string, source: OptOutSource): Promise<RecordOptOutResult>;
  lookup(emails: readonly string[]): Promise<OptOutLookup>;
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "23505"
  );
}

export function createOptOutStore(table: OptOutTable): OptOutStore {
  return {
    async record(rawEmail, source) {
      // The store normalizes itself, not just the route: no caller
      // can ever write a case-variant twin of an existing opt-out.
      const email = normalizeEmail(rawEmail);
      if (email === null) {
        throw new Error("record() requires a valid email address");
      }
      try {
        const existing = await table.findByEmail(email);
        if (existing) return { status: "already_recorded", id: existing.id };
        const row = await table.insert(email, source);
        return { status: "recorded", id: row.id };
      } catch (error) {
        // A concurrent double-submit can race the find: the UNIQUE
        // constraint answers 23505, which means the opt-out EXISTS
        // — report it as already recorded, with its real row id.
        if (isUniqueViolation(error)) {
          try {
            const existing = await table.findByEmail(email);
            if (existing) {
              return { status: "already_recorded", id: existing.id };
            }
          } catch {
            /* fall through to unavailable */
          }
        }
        return { status: "storage_unavailable" };
      }
    },
    async lookup(emails) {
      const wanted = Array.from(
        new Set(
          emails
            .map((e) => normalizeEmail(e))
            .filter((e): e is string => e !== null),
        ),
      );
      if (wanted.length === 0) return { ok: true, optedOut: new Set() };
      try {
        const optedOut = new Set<string>();
        for (const email of wanted) {
          const row = await table.findByEmail(email);
          if (row) optedOut.add(email);
        }
        return { ok: true, optedOut };
      } catch {
        return { ok: false };
      }
    },
  };
}

/** Split recipients into allowed / suppressed. FAIL CLOSED: when
 *  the lookup fails, `allowed` is empty and `checkFailed` is true —
 *  a caller must treat that as "send nothing", never as "all
 *  allowed". */
export async function partitionRecipientsByOptOut(
  store: OptOutStore,
  emails: readonly string[],
): Promise<{
  allowed: string[];
  suppressed: string[];
  checkFailed: boolean;
}> {
  const result = await store.lookup(emails);
  if (!result.ok) return { allowed: [], suppressed: [], checkFailed: true };
  const allowed: string[] = [];
  const suppressed: string[] = [];
  for (const raw of emails) {
    const email = normalizeEmail(raw);
    if (email !== null && result.optedOut.has(email)) suppressed.push(raw);
    else allowed.push(raw);
  }
  return { allowed, suppressed, checkFailed: false };
}

/** The nurture drafting path with suppression wired in (the send
 *  path calls THIS, not the bare builder): the lead's address is
 *  checked against the opt-out list first. Opted out → no drafts.
 *  Check failed → no drafts (fail closed). A lead with no usable
 *  email address cannot be emailed at all, so there is nothing to
 *  suppress and the bare builder's opt-in rule still governs. */
export async function buildSuppressedLeadNurtureSequence(
  lead: NurtureLead,
  store: OptOutStore,
): Promise<NurtureSequence> {
  const email = normalizeEmail(lead.email);
  if (email === null) return buildLeadNurtureSequence(lead);
  const result = await store.lookup([email]);
  if (!result.ok) {
    return {
      optedIn: lead.nurtureOptIn,
      emails: [],
      suppressed: true,
      suppressionReason: "check_failed",
      boundary: NURTURE_BOUNDARY,
    };
  }
  if (result.optedOut.has(email)) {
    return buildLeadNurtureSequence({ ...lead, optedOut: true });
  }
  return buildLeadNurtureSequence(lead);
}

// ---------------------------------------------------------------------------
// Supabase adapter + probe (production)
// ---------------------------------------------------------------------------

export function createSupabaseOptOutTable(
  client: SupabaseClient,
): OptOutTable {
  return {
    async findByEmail(email) {
      const { data, error } = await client
        .from("email_opt_outs")
        .select("id")
        .eq("email", email)
        .maybeSingle();
      if (error) throw error;
      return data ? { id: String(data.id) } : null;
    },
    async insert(email, source) {
      const { data, error } = await client
        .from("email_opt_outs")
        .insert({ email, source })
        .select("id")
        .single();
      if (error) throw error;
      return { id: String(data.id) };
    },
    async probe() {
      const { error } = await client
        .from("email_opt_outs")
        .select("id")
        .limit(1);
      if (error) throw error;
    },
  };
}

export function createSupabaseOptOutStore(
  client: SupabaseClient,
): OptOutStore {
  return createOptOutStore(createSupabaseOptOutTable(client));
}

export type OptOutStorageProbe = "ready" | "missing" | "error";

/** The Marketing panel's real check: "ready" only when the
 *  email_opt_outs table actually answers. "missing" = migration
 *  0063 has not run yet; "error" = the database could not be
 *  checked at all. Both keep the sending blocker up. */
export async function probeEmailOptOutStorage(
  client: SupabaseClient,
): Promise<OptOutStorageProbe> {
  try {
    await createSupabaseOptOutTable(client).probe();
    return "ready";
  } catch (error) {
    return isMissingSchemaError(error) ? "missing" : "error";
  }
}
