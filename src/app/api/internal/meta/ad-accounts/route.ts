import { NextResponse, type NextRequest } from "next/server";
import { evaluateInternalBearer } from "@/lib/internal-api/bearer-auth";
import { createRequiredSupabaseAdminClient } from "@/lib/supabase/server";

const READ_SCOPES = new Set(["ads_read", "ads_management"]);

function noStoreJson(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

/**
 * Inventário service-to-service das contas de anúncio explicitamente
 * vinculadas. Retorna somente identificadores e rótulos necessários para o
 * n8n chamar /api/internal/meta/campaigns; nunca seleciona access_token.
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

  const connectionIds = [...new Set(
    (assets ?? [])
      .map((row) => row.meta_connection_id)
      .filter((id): id is string => Boolean(id)),
  )];
  if (connectionIds.length === 0) {
    return noStoreJson({ ok: true, accounts: [], total: 0 });
  }

  // Deliberadamente não seleciona access_token.
  const { data: connections, error: connectionsError } = await db
    .from("meta_connections")
    .select("id, status, token_expires_at, scopes")
    .in("id", connectionIds);
  if (connectionsError) {
    return noStoreJson({ ok: false, reason: "database_unavailable" }, 503);
  }

  const now = Date.now();
  const readableConnections = new Set(
    (connections ?? [])
      .filter((connection) => {
        if (connection.status !== "active") return false;
        if (connection.token_expires_at && new Date(connection.token_expires_at).getTime() <= now) return false;
        const scopes = new Set(String(connection.scopes ?? "").split(",").map((scope) => scope.trim()));
        return [...READ_SCOPES].some((scope) => scopes.has(scope));
      })
      .map((connection) => connection.id),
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

  return noStoreJson({ ok: true, accounts, total: accounts.length });
}
