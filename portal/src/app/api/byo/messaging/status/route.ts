// GET /api/byo/messaging/status — connection status for the
// SIGNED-IN caller's own BYO messaging providers.
//
// AUTH (Dec 3, 2026 — authorization-defect fix): the caller is
// Bearer-verified with resolveDiyCaller (same pattern as
// /api/dashboard-email and the Google routes) and the account id is
// derived server-side from the verified session. The old route read
// ?accountId= from the query string with no verification, so any
// caller could read anyone else's provider labels, last-4s and
// connection status. No account id is accepted in the query any
// more.
//
// Returns status, test status, display label and last-4 ONLY —
// never a credential, never the encrypted blob. A provider with
// no row is reported as not_connected.
import { NextResponse } from "next/server";
import { resolveDiyCaller } from "@/lib/diy";
import {
  MESSAGING_PROVIDERS,
  getServiceSupabase,
  type MessagingProvider,
} from "@/lib/byoMessaging";

export async function GET(req: Request) {
  // Caller first: no verified session, no status. The account id
  // below comes from this verified caller and nothing else.
  const caller = await resolveDiyCaller(req);
  if (!caller.ok) {
    return NextResponse.json({ error: caller.error }, { status: caller.status });
  }
  const accountId = caller.accountId;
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
