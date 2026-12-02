/**
 * Executar com:
 * node --experimental-test-module-mocks --import ./.tmp/preload-ts-loader.mjs --test src/app/api/internal/meta/campaigns/__tests__/route.behavioral.test.ts
 */
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";

const API_KEY = "internal-meta-read-key-with-32-plus-characters";
const PARAMS = {
  client_id: "client-a",
  ad_account_id: "act_123456",
  since: "2026-11-01",
  until: "2026-11-07",
};

type RowResult = { data: unknown; error: unknown };

function makeRequest(params: Record<string, string> = PARAMS, token = API_KEY): Request {
  return new Request(`http://localhost/api/internal/meta/campaigns?${new URLSearchParams(params)}`, {
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });
}

function makeDb(results: Record<string, RowResult>) {
  const filters: Array<{ table: string; column: string; value: unknown }> = [];
  const selects: Array<{ table: string; columns: string }> = [];
  return {
    filters,
    selects,
    client: {
      from(table: string) {
        return {
          select(columns: string) {
            selects.push({ table, columns });
            const query = {
              eq(column: string, value: unknown) {
                filters.push({ table, column, value });
                return query;
              },
              async maybeSingle() {
                return results[table] ?? { data: null, error: null };
              },
            };
            return query;
          },
        };
      },
    },
  };
}

async function loadRoute(t: TestContext, options?: {
  dbResults?: Record<string, RowResult>;
  configuredKey?: string;
  campaigns?: Array<Record<string, unknown>>;
  metrics?: Array<Record<string, unknown>>;
}) {
  const previousKey = process.env.LOKAT_META_READ_API_KEY;
  process.env.LOKAT_META_READ_API_KEY = options?.configuredKey ?? API_KEY;
  t.after(() => {
    if (previousKey === undefined) delete process.env.LOKAT_META_READ_API_KEY;
    else process.env.LOKAT_META_READ_API_KEY = previousKey;
  });

  const db = makeDb(options?.dbResults ?? {});
  let adminClientCalls = 0;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (t.mock.module as any)("@/lib/supabase/server", {
    exports: {
      createRequiredSupabaseAdminClient: () => {
        adminClientCalls += 1;
        return db.client;
      },
    },
  });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (t.mock.module as any)("@/lib/meta/marketing-api", {
    exports: {
      MetaApiError: class MetaApiError extends Error {},
      getAdAccountMeta: async () => ({
        accountId: "123456", name: "Conta A", currency: "BRL",
        timezoneName: "America/Fortaleza", accountStatus: 1,
      }),
      listCampaigns: async () => options?.campaigns ?? [],
      fetchCampaignPeriodMetrics: async () => options?.metrics ?? [],
    },
  });

  const route = await import(`../route.ts?test=${Date.now()}-${Math.random()}`);
  return { GET: route.GET, db, getAdminClientCalls: () => adminClientCalls };
}

test("internal meta: falha fechado sem credencial configurada e não toca no banco", async (t) => {
  const { GET, getAdminClientCalls } = await loadRoute(t, { configuredKey: "curta" });
  const response = await GET(makeRequest());
  assert.equal(response.status, 503);
  assert.equal((await response.json()).reason, "service_not_configured");
  assert.equal(getAdminClientCalls(), 0);
});

test("internal meta: rejeita bearer inválido antes de validar parâmetros ou consultar banco", async (t) => {
  const { GET, getAdminClientCalls } = await loadRoute(t);
  const response = await GET(makeRequest(PARAMS, "credencial-incorreta"));
  assert.equal(response.status, 401);
  assert.equal((await response.json()).reason, "unauthorized");
  assert.equal(getAdminClientCalls(), 0);
});

test("internal meta: exige todos os parâmetros de escopo e período", async (t) => {
  const { GET, getAdminClientCalls } = await loadRoute(t);
  const response = await GET(makeRequest({
    client_id: "client-a", ad_account_id: "123456", since: "2026-11-01",
  }));
  assert.equal(response.status, 400);
  assert.equal((await response.json()).reason, "missing_params");
  assert.equal(getAdminClientCalls(), 0);
});

test("internal meta: isola a leitura pelo par client_id + ad_account_id vinculado", async (t) => {
  const { GET, db } = await loadRoute(t, {
    dbResults: { client_meta_assets: { data: null, error: null } },
  });
  const response = await GET(makeRequest());
  assert.equal(response.status, 404);
  assert.equal((await response.json()).reason, "scope_not_found");
  assert.deepEqual(
    db.filters.filter((item) => item.table === "client_meta_assets"),
    [
      { table: "client_meta_assets", column: "client_id", value: "client-a" },
      { table: "client_meta_assets", column: "asset_type", value: "ad_account" },
      { table: "client_meta_assets", column: "asset_id", value: "123456" },
    ],
  );
});

test("internal meta: retorna somente dados de leitura e nunca expõe access_token", async (t) => {
  const secretMetaToken = "meta-access-token-never-returned";
  const { GET } = await loadRoute(t, {
    dbResults: {
      client_meta_assets: {
        data: { meta_connection_id: "connection-a", asset_name: "Conta vinculada" },
        error: null,
      },
      meta_connections: {
        data: {
          access_token: secretMetaToken,
          status: "active",
          token_expires_at: null,
          scopes: "ads_read",
        },
        error: null,
      },
    },
    campaigns: [{
      id: "campaign-1", name: "Campanha 1", status: "ACTIVE",
      effectiveStatus: "ACTIVE", objective: "OUTCOME_LEADS",
    }],
    metrics: [{
      campaignId: "campaign-1", spend: 42.5, impressions: 900, reach: 700,
      clicks: 30, linkClicks: 20, ctr: 3.33, currency: "BRL",
      actions: [], costPerActionType: [], dateStart: "2026-11-01",
      dateStop: "2026-11-07", attributionSetting: "unificada_por_conjunto",
    }],
  });

  const response = await GET(makeRequest());
  const body = await response.json();
  const raw = JSON.stringify(body);
  assert.equal(response.status, 200);
  assert.equal(body.ok, true);
  assert.equal(body.client_id, "client-a");
  assert.equal(body.ad_account_id, "123456");
  assert.equal(body.campaigns[0].metrics.spend, 42.5);
  assert.equal(raw.includes(secretMetaToken), false);
  assert.equal(raw.includes("access_token"), false);
});
