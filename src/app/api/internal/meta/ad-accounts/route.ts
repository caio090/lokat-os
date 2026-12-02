import { NextResponse, type NextRequest } from "next/server";
import { evaluateInternalBearer } from "@/lib/internal-api/bearer-auth";
import { listAdAccounts, MetaApiError } from "@/lib/meta/marketing-api";
import { createRequiredSupabaseAdminClient } from "@/lib/supabase/server";

const READ_SCOPES = new Set(["ads_read", "ads_management"]);

function noStoreJson(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

/**
 * Inventário service-to-service das contas de anúncio. `accounts` contém
 * somente vínculos explicitamente elegíveis para /api/internal/meta/campaigns.
 * `authorized_accounts` diagnostica contas que o token já consegue ler, mas
 * não concede acesso a campanhas nem cria vínculos automaticamente.
 * O access_token é usado apenas no servidor e nunca integra a resposta.
 */
export async function GET(request: NextRequest) {
  const auth = evaluateInternalBearer(
    request.headers.get("authorization"),
    process.env.LOKAT_META_READ_API_KEY,
  );
  if (auth === "service_not_configured") {
    return noStoreJson({ ok: false, reason: "service_not_configured" }, 503);
  }
  if (auth === "unauthorized") {
    return noStoreJson({ ok: false, reason: "unauthorized" }, 401);
  }

  let db: ReturnType<typeof createRequiredSupabaseAdminClient>;
  try {
    db = createRequiredSupabaseAdminClient();
  } catch {
    return noStoreJson({ ok: false, reason: "service_not_configured" }, 503);
  }

  const requestedClientId = new URL(request.url).searchParams.get("client_id")?.trim() ?? "";
  let assetsQuery = db
    .from("client_meta_assets")
    .select("client_id, asset_id, asset_name, meta_connection_id, clients(company_name)")
    .eq("asset_type", "ad_account");
  if (requestedClientId) assetsQuery = assetsQuery.eq("client_id", requestedClientId);

  const { data: assets, error: assetsError } = await assetsQuery.order("client_id", { ascending: true });
  if (assetsError) {
    return noStoreJson({ ok: false, reason: "database_unavailable" }, 503);
  }

  const { data: connections, error: connectionsError } = await db
    .from("meta_connections")
    .select("id, access_token, status, token_expires_at, scopes")
    .order("created_at", { ascending: false });
  if (connectionsError) {
    return noStoreJson({ ok: false, reason: "database_unavailable" }, 503);
  }

  const now = Date.now();
  const connectionState = new Map<string, "readable" | "inactive" | "expired" | "missing_ads_read">();
  for (const connection of connections ?? []) {
    const scopes = new Set(String(connection.scopes ?? "").split(",").map((scope) => scope.trim()));
    const state = connection.status !== "active"
      ? "inactive"
      : connection.token_expires_at && new Date(connection.token_expires_at).getTime() <= now
        ? "expired"
        : [...READ_SCOPES].some((scope) => scopes.has(scope))
          ? "readable"
          : "missing_ads_read";
    connectionState.set(connection.id, state);
  }
  const readableConnections = new Set(
    [...connectionState.entries()].filter(([, state]) => state === "readable").map(([id]) => id),
  );

  const accounts = (assets ?? [])
    .filter((asset) => asset.meta_connection_id && readableConnections.has(asset.meta_connection_id))
    .map((asset) => {
      const clients = asset.clients as { company_name?: string | null } | Array<{ company_name?: string | null }> | null;
      const client = Array.isArray(clients) ? clients[0] : clients;
      return {
        client_id: asset.client_id,
        client_name: client?.company_name ?? null,
        ad_account_id: String(asset.asset_id).replace(/^act_/, ""),
        ad_account_label: asset.asset_name ?? null,
      };
    });

  const assetsByConnection = new Map<string, typeof assets>();
  for (const asset of assets ?? []) {
    if (!asset.meta_connection_id) continue;
    const rows = assetsByConnection.get(asset.meta_connection_id) ?? [];
    rows.push(asset);
    assetsByConnection.set(asset.meta_connection_id, rows);
  }

  const authorizedAccounts: Array<{
    connection_id: string;
    ad_account_id: string;
    ad_account_label: string | null;
    currency: string | null;
    timezone_name: string | null;
    account_status: number | null;
    linked_client_ids: string[];
  }> = [];
  const graphErrors: Array<{ connection_id: string; reason: string; code: number | null }> = [];

  await Promise.all((connections ?? []).filter((connection) => readableConnections.has(connection.id)).map(async (connection) => {
    try {
      const discovered = await listAdAccounts(connection.access_token);
      const linkedAssets = assetsByConnection.get(connection.id) ?? [];
      for (const account of discovered) {
        const normalizedId = account.accountId.replace(/^act_/, "");
        authorizedAccounts.push({
          connection_id: connection.id,
          ad_account_id: normalizedId,
          ad_account_label: account.name,
          currency: account.currency,
          timezone_name: account.timezoneName,
          account_status: account.accountStatus,
          linked_client_ids: linkedAssets
            .filter((asset) => String(asset.asset_id).replace(/^act_/, "") === normalizedId)
            .map((asset) => asset.client_id),
        });
      }
    } catch (error) {
      graphErrors.push({
        connection_id: connection.id,
        reason: error instanceof MetaApiError ? error.kind : "fetch_error",
        code: error instanceof MetaApiError ? error.code : null,
      });
    }
  }));

  const exclusionCounts = { inactive: 0, expired: 0, missing_ads_read: 0, unlinked: 0 };
  for (const state of connectionState.values()) {
    if (state !== "readable") exclusionCounts[state]++;
  }
  exclusionCounts.unlinked = authorizedAccounts.filter((account) => account.linked_client_ids.length === 0).length;

  return noStoreJson({
    ok: true,
    accounts,
    total: accounts.length,
    authorized_accounts: authorizedAccounts,
    diagnostics: {
      connections_total: (connections ?? []).length,
      readable_connections: readableConnections.size,
      linked_ad_accounts: (assets ?? []).length,
      authorized_accounts_total: authorizedAccounts.length,
      exclusion_counts: exclusionCounts,
      graph_errors: graphErrors,
    },
  });
}
