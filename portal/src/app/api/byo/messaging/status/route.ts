// GET /api/byo/messaging/status?accountId=<uuid> — connection
// status for one account's BYO messaging providers.
//
// Returns status, test status, display label and last-4 ONLY —
// never a credential, never the encrypted blob. A provider with
// no row is reported as not_connected.
import { NextResponse } from "next/server";
import {
  MESSAGING_PROVIDERS,
  getServiceSupabase,
  type MessagingProvider,
} from "@/lib/byoMessaging";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(req: Request) {
  const accountId = new URL(req.url).searchParams.get("accountId") ?? "";
  if (!accountId || !UUID_RE.test(accountId)) {
    return NextResponse.json({ error: "accountId must be an accounts.id UUID." }, { status: 400 });
  }
  const supabase = getServiceSupabase();
  if (!supabase) {
    return NextResponse.json(
      {
        error: "Messaging not configured — Supabase is not connected, so connection status cannot be read.",
        connections: MESSAGING_PROVIDERS.map((provider) => ({
          provider,
          status: "not_connected",
          testStatus: "not_configured",
          label: null,
          keyLast4: null,
          connectedAt: null,
          lastVerifiedAt: null,
          lastTestedAt: null,
        })),
      },
      { status: 501 }
    );
  }
  const { data, error } = await supabase
    .from("messaging_provider_connections")
    .select("provider, label, key_last4, status, test_status, connected_at, last_verified_at, last_tested_at")
    .eq("account_id", accountId);
  if (error) {
    return NextResponse.json(
      { error: `Connection status could not be read: ${error.message}` },
      { status: 502 }
    );
  }
  const byProvider = new Map(
    ((data ?? []) as { provider: MessagingProvider }[]).map((r) => [r.provider, r])
  );
  return NextResponse.json(
    {
      ok: true,
      accountId,
      connections: MESSAGING_PROVIDERS.map((provider) => {
        const row = byProvider.get(provider) as
          | {
              label: string | null;
              key_last4: string | null;
              status: string;
              test_status: string;
              connected_at: string | null;
              last_verified_at: string | null;
              last_tested_at: string | null;
            }
          | undefined;
        return {
          provider,
          status: row?.status ?? "not_connected",
          testStatus: row?.test_status ?? "not_tested",
          label: row?.label ?? null,
          keyLast4: row?.key_last4 ? `••••${row.key_last4}` : null,
          connectedAt: row?.connected_at ?? null,
          lastVerifiedAt: row?.last_verified_at ?? null,
          lastTestedAt: row?.last_tested_at ?? null,
        };
      }),
    },
    { status: 200 }
  );
}
