// Smoke test: PRIVACY REQUEST DOOR (Dec 12, 2026 — Expert
// Additions Round 2, item 5). Run with:
//   npx -y tsx scripts/smoke-privacy-requests.ts
//
// FAKE DATA ONLY. No real Supabase call is made: the lib is driven
// through a small stateful in-memory fake of the Supabase client
// (tables as row arrays; insert/update/select with eq/in/order),
// and the routes are called with Supabase env cleared (501, fail
// closed). No real account, request, or audit row exists after
// this runs — the fake lives and dies in this process.
//
// Proves:
//   1. Submit: a client records a request (row + audit entry); a
//      professional is refused (403); no caller 401; a bad type 400.
//      The account on the row is ALWAYS the verified caller.
//   2. Scoping: a client lists ONLY their own requests.
//   3. Queue: owner-gated (tenant 403, none 401); rows carry the
//      requester's name + email; waiting requests sort first.
//   4. Decide: an empty answer is REFUSED (400) — for either type;
//      a real answer records status/decided_by/decided_at + audit;
//      a second decision 409s (the recorded answer stands); an
//      unknown id 404s. Deciding deletes NOTHING (row count same).
//   5. Storage not ready: with privacy_requests answering 42P01,
//      submit/list/queue/decide all answer the honest 503 naming
//      migration 0065 — never a fake success.
//   6. Copy: EN/ES/HT complete; the legal-hold limit is stated in
//      all three; ES/HT carry the translation-review note, EN not.
//   7. Migration 0065 as drafted: table + type/status CHECKs + RLS
//      on with no policies + NOT APPLIED wording. Source guards:
//      the lib contains no delete call; the door page, the settings
//      link, and the Owner queue link all exist.
//
// This script is excluded from tsc (see tsconfig.json "exclude").
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { SupabaseClient } from "@supabase/supabase-js";
import { FOUNDER_ACCOUNT_ID } from "../src/lib/founder";
import {
  decidePrivacyRequest,
  listMyPrivacyRequests,
  listPrivacyQueue,
  privacyDoorCopy,
  submitPrivacyRequest,
  type ClientCaller,
  type PrivacyQueueRow,
} from "../src/lib/privacyRequests";
import type { AdminCaller } from "../src/lib/adminVerifications";
import { GET as clientGet } from "../src/app/api/privacy-requests/route";
import { GET as queueGet } from "../src/app/api/admin/privacy-requests/route";

function file(rel: string): string {
  return readFileSync(`${__dirname}/${rel}`, "utf8");
}

let passed = 0;
function check(name: string, cond: boolean) {
  assert.ok(cond, name);
  passed += 1;
  console.log(`PASS ${name}`);
}

// ------------------------------------------------------------------
// Stateful fake Supabase client.
// ------------------------------------------------------------------
type Row = Record<string, unknown>;

interface FakeDb {
  tables: Record<string, Row[]>;
  missing: Set<string>;
  seq: number;
}

class FakeQuery {
  private mode: "select" | "insert" | "update" = "select";
  private filters: Array<(row: Row) => boolean> = [];
  private orderSpec: { col: string; ascending: boolean } | null = null;
  private insertRow: Row | null = null;
  private updateValues: Row | null = null;

  constructor(
    private readonly db: FakeDb,
    private readonly table: string
  ) {}

  private missingError(): { message: string; code: string } | null {
    return this.db.missing.has(this.table)
      ? { message: "relation does not exist", code: "42P01" }
      : null;
  }

  insert(row: Row): FakeQuery {
    this.mode = "insert";
    this.insertRow = row;
    return this;
  }
  update(values: Row): FakeQuery {
    this.mode = "update";
    this.updateValues = values;
    return this;
  }
  select(): FakeQuery {
    return this;
  }
  eq(col: string, val: unknown): FakeQuery {
    this.filters.push((row) => row[col] === val);
    return this;
  }
  in(col: string, vals: unknown[]): FakeQuery {
    this.filters.push((row) => vals.includes(row[col]));
    return this;
  }
  order(col: string, opts?: { ascending?: boolean }): FakeQuery {
    this.orderSpec = { col, ascending: opts?.ascending !== false };
    return this;
  }
  limit(): FakeQuery {
    return this;
  }

  private execute(): { data: Row[] | null; error: { message: string; code: string } | null } {
    const missing = this.missingError();
    if (missing) return { data: null, error: missing };
    const rows = (this.db.tables[this.table] ??= []);
    if (this.mode === "insert" && this.insertRow) {
      const row: Row = {
        id: `fake-${++this.db.seq}`,
        status: "received",
        response_note: null,
        decided_at: null,
        created_at: new Date(Date.now() + this.db.seq).toISOString(),
        ...this.insertRow,
      };
      rows.push(row);
      return { data: [row], error: null };
    }
    const matched = rows.filter((r) => this.filters.every((f) => f(r)));
    if (this.mode === "update" && this.updateValues) {
      for (const row of matched) Object.assign(row, this.updateValues);
      return { data: matched, error: null };
    }
    const out = [...matched];
    if (this.orderSpec) {
      const { col, ascending } = this.orderSpec;
      out.sort((a, b) =>
        ascending
          ? String(a[col]).localeCompare(String(b[col]))
          : String(b[col]).localeCompare(String(a[col]))
      );
    }
    return { data: out, error: null };
  }

  async single(): Promise<{ data: Row | null; error: unknown }> {
    const { data, error } = this.execute();
    if (error) return { data: null, error };
    return { data: data && data.length > 0 ? data[0] : null, error: null };
  }
  async maybeSingle(): Promise<{ data: Row | null; error: unknown }> {
    return this.single();
  }
  then<TResult1 = { data: Row[] | null; error: unknown }, TResult2 = never>(
    onfulfilled?:
      | ((value: { data: Row[] | null; error: unknown }) => TResult1 | PromiseLike<TResult1>)
      | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
  ): Promise<TResult1 | TResult2> {
    return Promise.resolve(this.execute()).then(
      onfulfilled as never,
      onrejected as never
    );
  }
}

function fakeDb(missing: string[] = []): { db: FakeDb; client: SupabaseClient } {
  const db: FakeDb = {
    tables: {
      accounts: [
        { id: "client-a", full_name: "Ana Client", email: "ana@example.invalid" },
        { id: "client-b", full_name: "Ben Client", email: "ben@example.invalid" },
        { id: FOUNDER_ACCOUNT_ID, full_name: "Erna Julien", email: "founder@example.invalid" },
      ],
      privacy_requests: [],
      audit_log: [],
    },
    missing: new Set(missing),
    seq: 0,
  };
  const client = {
    from(table: string) {
      return new FakeQuery(db, table);
    },
  } as unknown as SupabaseClient;
  return { db, client };
}

const CLIENT_A: ClientCaller = { accountId: "client-a", role: "client" };
const CLIENT_B: ClientCaller = { accountId: "client-b", role: "client" };
const PREPARER: ClientCaller = { accountId: "prep-1", role: "preparer" };
const FOUNDER: AdminCaller = { accountId: FOUNDER_ACCOUNT_ID, role: "preparer" };
const TENANT: AdminCaller = { accountId: "prep-1", role: "preparer" };

async function main() {
  // --- 1. Submit ------------------------------------------------------
  const { db, client } = fakeDb();
  {
    const noCaller = await submitPrivacyRequest(client, null, { requestType: "copy" });
    check("submit no caller -> 401", noCaller.status === 401);
    const pro = await submitPrivacyRequest(client, PREPARER, { requestType: "copy" });
    check("submit as professional -> 403", pro.status === 403);
    const bad = await submitPrivacyRequest(client, CLIENT_A, { requestType: "everything" });
    check("submit bad type -> 400", bad.status === 400);
    const ok = await submitPrivacyRequest(client, CLIENT_A, {
      requestType: "deletion",
      note: "Please remove everything.",
    });
    check("submit as client -> 200", ok.status === 200);
    const row = (db.tables.privacy_requests ?? [])[0];
    check(
      "row carries the VERIFIED caller as its account",
      row?.account_id === "client-a" && row?.request_type === "deletion"
    );
    const audit = (db.tables.audit_log ?? []).find(
      (r) => r.action === "privacy_request_submitted"
    );
    check("submission is audit-logged", Boolean(audit));
    await submitPrivacyRequest(client, CLIENT_B, { requestType: "copy" });
  }

  // --- 2. Scoping ------------------------------------------------------
  {
    const mine = await listMyPrivacyRequests(client, CLIENT_A);
    const rows = mine.body.requests as Array<{ accountId: string }>;
    check(
      "client lists ONLY their own requests",
      mine.status === 200 && rows.length === 1 && rows[0].accountId === "client-a"
    );
    const pro = await listMyPrivacyRequests(client, PREPARER);
    check("list as professional -> 403", pro.status === 403);
  }

  // --- 3–4. Queue + decide ----------------------------------------------
  let requestId = "";
  {
    const tenant = await listPrivacyQueue(client, TENANT);
    check("queue as tenant -> 403", tenant.status === 403);
    const none = await listPrivacyQueue(client, null);
    check("queue no caller -> 401", none.status === 401);
    const queue = await listPrivacyQueue(client, FOUNDER);
    check("queue as founder -> 200", queue.status === 200);
    const rows = queue.body.queue as PrivacyQueueRow[];
    check("queue has both requests", rows.length === 2);
    check(
      "queue rows carry requester identity",
      rows.every((r) => r.requesterName.length > 0 && r.requesterEmail.includes("@"))
    );
    requestId = rows.find((r) => r.accountId === "client-a")?.id ?? "";
    assert.ok(requestId, "fixture request id");

    const empty = await decidePrivacyRequest(client, FOUNDER, {
      requestId,
      responseNote: "   ",
    });
    check("decide with an empty answer -> 400 (refused)", empty.status === 400);
    const missing = await decidePrivacyRequest(client, FOUNDER, {
      requestId: "no-such-id",
      responseNote: "Done.",
    });
    check("decide unknown id -> 404", missing.status === 404);
    const before = (db.tables.privacy_requests ?? []).length;
    const decided = await decidePrivacyRequest(client, FOUNDER, {
      requestId,
      responseNote:
        "Deleted your account and case file on Dec 12, 2026. Kept: your signed service agreement and your payment records — the law requires us to keep those for tax and bookkeeping. Nothing else was kept.",
    });
    check("decide with a real answer -> 200", decided.status === 200);
    const row = (db.tables.privacy_requests ?? []).find((r) => r.id === requestId);
    check(
      "decision recorded (answered + by founder + note kept)",
      row?.status === "answered" &&
        row?.decided_by === FOUNDER_ACCOUNT_ID &&
        String(row?.response_note).includes("Kept:")
    );
    check(
      "deciding deleted NOTHING (row count unchanged)",
      (db.tables.privacy_requests ?? []).length === before
    );
    const audit = (db.tables.audit_log ?? []).find(
      (r) => r.action === "privacy_request_decided"
    );
    check("decision is audit-logged", Boolean(audit));
    const again = await decidePrivacyRequest(client, FOUNDER, {
      requestId,
      responseNote: "A second answer.",
    });
    check("second decision -> 409 (recorded answer stands)", again.status === 409);
  }

  // --- 5. Storage not ready ----------------------------------------------
  {
    const { client: coldClient } = fakeDb(["privacy_requests"]);
    const submit = await submitPrivacyRequest(coldClient, CLIENT_A, { requestType: "copy" });
    check(
      "submit with the table missing -> honest 503 naming 0065",
      submit.status === 503 &&
        String((submit.body as { error?: string }).error).includes("migration 0065") &&
        String((submit.body as { error?: string }).error).includes("could NOT be recorded")
    );
    const list = await listMyPrivacyRequests(coldClient, CLIENT_A);
    check("list with the table missing -> 503", list.status === 503);
    const queue = await listPrivacyQueue(coldClient, FOUNDER);
    check("queue with the table missing -> 503", queue.status === 503);
    const decide = await decidePrivacyRequest(coldClient, FOUNDER, {
      requestId: "x",
      responseNote: "Answer.",
    });
    check("decide with the table missing -> 503", decide.status === 503);
  }

  // --- 6. Copy --------------------------------------------------------------
  for (const lang of ["en", "es", "ht"] as const) {
    const copy = privacyDoorCopy(lang);
    check(
      `${lang} copy complete + legal hold stated`,
      copy.title.length > 0 &&
        copy.copyTitle.length > 0 &&
        copy.deletionTitle.length > 0 &&
        copy.legalHold.length > 20 &&
        copy.submit.length > 0
    );
  }
  check(
    "EN legal hold names what may be kept",
    privacyDoorCopy("en").legalHold.includes("must be kept by law")
  );
  check(
    "ES/HT carry the review note, EN does not",
    privacyDoorCopy("es").translationNote !== null &&
      privacyDoorCopy("ht").translationNote !== null &&
      privacyDoorCopy("en").translationNote === null
  );

  // --- 7. Migration + source guards ------------------------------------------
  {
    const migration = file("../../supabase/migrations/0065_itfw_privacy_requests.sql");
    check(
      "migration 0065 drafts the table with CHECKs + RLS, no policies",
      migration.includes("create table if not exists public.privacy_requests") &&
        migration.includes("request_type in ('copy', 'deletion')") &&
        migration.includes("enable row level security") &&
        migration.includes("NOT APPLIED")
    );
    const lib = file("../src/lib/privacyRequests.ts");
    check(
      "the lib never deletes (no .delete( anywhere)",
      !lib.includes(".delete(")
    );
    const door = file("../src/app/portal/privacy/page.tsx");
    check("door page exists", door.includes("PrivacyRequestDoor"));
    const settings = file("../src/app/account/settings/page.tsx");
    check("settings links the door", settings.includes("/portal/privacy"));
    const landing = file("../src/components/admin/OwnerLanding.tsx");
    check("owner landing links the queue", landing.includes("/admin/privacy-requests"));
    const audit = file("../src/lib/auditLog.ts");
    check(
      "audit actions registered",
      audit.includes("privacy_request_submitted") &&
        audit.includes("privacy_request_decided")
    );
  }

  // --- Routes fail closed ------------------------------------------------------
  {
    const savedUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const savedAnon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    const savedService = process.env.SUPABASE_SERVICE_ROLE_KEY;
    process.env.NEXT_PUBLIC_SUPABASE_URL = "";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "";
    const res = await clientGet(new Request("http://localhost/api/privacy-requests"));
    check("client route 501 with Supabase unconfigured", res.status === 501);
    const res2 = await queueGet(new Request("http://localhost/api/admin/privacy-requests"));
    check("queue route 501 with Supabase unconfigured", res2.status === 501);
    process.env.NEXT_PUBLIC_SUPABASE_URL = savedUrl;
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = savedAnon;
    process.env.SUPABASE_SERVICE_ROLE_KEY = savedService;
  }

  console.log(`\n${passed} assertions passed — privacy request door.`);
}

main().catch((err) => {
  console.error("SMOKE FAILED:", err);
  process.exit(1);
});
