import { NextResponse, type NextRequest } from "next/server";
import { evaluateInternalBearer } from "@/lib/internal-api/bearer-auth";
import {
  fetchCampaignPeriodMetrics,
  getAdAccountMeta,
  listCampaigns,
  MetaApiError,
} from "@/lib/meta/marketing-api";
import { resolveMetaApiVersion } from "@/lib/meta/graph-version";
import { createRequiredSupabaseAdminClient } from "@/lib/supabase/server";

const AD_READ_SCOPES = new Set(["ads_read", "ads_management"]);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const AD_ACCOUNT_RE = /^\d{1,32}$/;
const MAX_PERIOD_DAYS = 93;

function normalizeAdAccountId(value: string): string {
  return value.trim().replace(/^act_/, "");
}

function parseUtcDate(value: string): Date | null {
  if (!DATE_RE.test(value)) return null;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value
    ? null
    : parsed;
}

function validatePeriod(since: string, until: string): boolean {
  const start = parseUtcDate(since);
  const end = parseUtcDate(until);
  if (!start || !end || start > end) return false;
  return (end.getTime() - start.getTime()) / 86_400_000 < MAX_PERIOD_DAYS;
}

function noStoreJson(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

/**
 * GET /api/internal/meta/campaigns
 *
 * Canal service-to-service somente leitura para automações. A autorização é
 * independente da sessão/cookies do navegador. O service role só lê as duas
 * tabelas necessárias e cada consulta é limitada pelo par client_id +
 * ad_account_id já vinculado; o access_token da Meta nunca sai do servidor.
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

  const { searchParams } = new URL(request.url);
  const clientId = searchParams.get("client_id")?.trim() ?? "";
  const adAccountId = normalizeAdAccountId(searchParams.get("ad_account_id") ?? "");
  const since = searchParams.get("since")?.trim() ?? "";
  const until = searchParams.get("until")?.trim() ?? "";

  if (!clientId || !adAccountId || !since || !until) {
    return noStoreJson({ ok: false, reason: "missing_params" }, 400);
  }
  if (clientId.length > 128 || !AD_ACCOUNT_RE.test(adAccountId)) {
    return noStoreJson({ ok: false, reason: "invalid_scope" }, 400);
  }
  if (!validatePeriod(since, until)) {
    return noStoreJson({ ok: false, reason: "invalid_period" }, 400);
  }

  let db: ReturnType<typeof createRequiredSupabaseAdminClient>;
  try {
    db = createRequiredSupabaseAdminClient();
  } catch {
    return noStoreJson({ ok: false, reason: "service_not_configured" }, 503);
  }

  const { data: linkRow, error: linkError } = await db
    .from("client_meta_assets")
    .select("meta_connection_id, asset_name")
    .eq("client_id", clientId)
    .eq("asset_type", "ad_account")
    .eq("asset_id", adAccountId)
    .maybeSingle();

  if (linkError) {
    return noStoreJson({ ok: false, reason: "database_unavailable" }, 503);
  }
  if (!linkRow?.meta_connection_id) {
    // Não revela se o cliente, a conta ou somente o vínculo inexiste.
    return noStoreJson({ ok: false, reason: "scope_not_found" }, 404);
  }

  const { data: connection, error: connectionError } = await db
    .from("meta_connections")
    .select("access_token, status, token_expires_at, scopes")
    .eq("id", linkRow.meta_connection_id)
    .maybeSingle();

  if (connectionError) {
    return noStoreJson({ ok: false, reason: "database_unavailable" }, 503);
  }
  if (!connection || connection.status !== "active") {
    return noStoreJson({ ok: false, reason: "connection_unavailable" }, 409);
  }
  if (connection.token_expires_at && new Date(connection.token_expires_at) <= new Date()) {
    return noStoreJson({ ok: false, reason: "connection_expired" }, 409);
  }

  const grantedScopes = new Set(
    String(connection.scopes ?? "")
      .split(",")
      .map((scope) => scope.trim())
      .filter(Boolean),
  );
  if (![...AD_READ_SCOPES].some((scope) => grantedScopes.has(scope))) {
    return noStoreJson({ ok: false, reason: "read_scope_not_granted" }, 403);
  }

  const accessToken = String(connection.access_token ?? "");
  if (!accessToken) {
    return noStoreJson({ ok: false, reason: "connection_unavailable" }, 409);
  }

  try {
    const [account, campaigns, metrics] = await Promise.all([
      getAdAccountMeta(adAccountId, accessToken),
      listCampaigns(adAccountId, accessToken),
      fetchCampaignPeriodMetrics(adAccountId, since, until, accessToken),
    ]);
    const metricsByCampaign = new Map(metrics.map((row) => [row.campaignId, row]));
    const rows = campaigns.map((campaign) => {
      const metric = metricsByCampaign.get(campaign.id);
      return {
        id: campaign.id,
        name: campaign.name,
        status: campaign.status,
        effectiveStatus: campaign.effectiveStatus,
        objective: campaign.objective,
        hasData: Boolean(metric),
        metrics: metric ? {
          spend: metric.spend,
          impressions: metric.impressions,
          reach: metric.reach,
          clicks: metric.clicks,
          linkClicks: metric.linkClicks,
          ctr: metric.ctr,
          currency: metric.currency ?? account.currency,
          actions: metric.actions,
          costPerActionType: metric.costPerActionType,
        } : null,
      };
    });

    return noStoreJson({
      ok: true,
      client_id: clientId,
      ad_account_id: adAccountId,
      ad_account_label: linkRow.asset_name ?? account.name,
      account: {
        name: account.name,
        currency: account.currency,
        timezoneName: account.timezoneName,
      },
      period: { since, until },
      source: `graph_api_${resolveMetaApiVersion()}`,
      queriedAt: new Date().toISOString(),
      campaigns: rows,
      total: rows.length,
    });
  } catch (error) {
    if (error instanceof MetaApiError) {
      const status = error.kind === "token_invalido" ? 401
        : error.kind === "sem_permissao" ? 403
        : error.kind === "limite" ? 429
        : error.kind === "parametro_invalido" ? 400
        : 502;
      return noStoreJson({
        ok: false,
        reason: error.kind,
        graphErrorCode: error.code,
      }, status);
    }
    return noStoreJson({ ok: false, reason: "provider_unavailable" }, 502);
  }
}
