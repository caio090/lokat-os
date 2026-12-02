import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { makeMockSupabaseClient, OK } from "../../../../../../lib/supabase/__tests__/test-helpers/mock-supabase.ts";

const API_KEY = "internal-meta-read-key-with-32-plus-characters";

function request(token = API_KEY): Request {
  return new Request("http://localhost/api/internal/meta/ad-accounts", {
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });
}

async function loadRoute(t: TestContext) {
  const previousKey = process.env.LOKAT_META_READ_API_KEY;
  process.env.LOKAT_META_READ_API_KEY = API_KEY;
  t.after(() => {
    if (previousKey === undefined) delete process.env.LOKAT_META_READ_API_KEY;
    else process.env.LOKAT_META_READ_API_KEY = previousKey;
  });

  const db = makeMockSupabaseClient({
    fromResults: {
      client_meta_assets: { select: OK([
        {
          client_id: "client-a", asset_id: "act_123", asset_name: "Conta A",
          meta_connection_id: "connection-readable", clients: { company_name: "Cliente A" },
        },
        {
          client_id: "client-b", asset_id: "456", asset_name: "Conta B",
          meta_connection_id: "connection-expired", clients: { company_name: "Cliente B" },
        },
      ]) },
      meta_connections: { select: OK([
        { id: "connection-readable", status: "active", token_expires_at: null, scopes: "ads_read" },
        { id: "connection-expired", status: "active", token_expires_at: "2020-01-01T00:00:00Z", scopes: "ads_read" },
      ]) },
    },
  });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (t.mock.module as any)("@/lib/supabase/server", {
    exports: { createRequiredSupabaseAdminClient: () => db.client },
  });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (t.mock.module as any)("@/lib/meta/marketing-api", {
    exports: {
      MetaApiError: class MetaApiError extends Error {},
      listAdAccounts: async () => [{
        accountId: "123", name: "Conta A", currency: "BRL",
        timezoneName: "America/Fortaleza", accountStatus: 1,
      }],
    },
  });
  const route = await import(`../route.ts?test=${Date.now()}-${Math.random()}`);
  return { GET: route.GET, db };
}

test("internal ad accounts: bearer inválido é rejeitado antes de consultar o banco", async (t) => {
  const { GET, db } = await loadRoute(t);
  const response = await GET(request("incorreta"));
  assert.equal(response.status, 401);
  assert.equal((await response.json()).reason, "unauthorized");
  assert.equal(db.fromCalls.length, 0);
});

test("internal ad accounts: lista somente vínculos ativos com escopo de leitura e nunca tokens", async (t) => {
  const { GET, db } = await loadRoute(t);
  const response = await GET(request());
  const body = await response.json();
  const raw = JSON.stringify(body);
  assert.equal(response.status, 200);
  assert.equal(body.total, 1);
  assert.deepEqual(body.accounts[0], {
    client_id: "client-a",
    client_name: "Cliente A",
    ad_account_id: "123",
    ad_account_label: "Conta A",
  });
  assert.equal(raw.includes("access_token"), false);
  assert.equal(body.authorized_accounts.length, 1);
  assert.deepEqual(body.authorized_accounts[0].linked_client_ids, ["client-a"]);
  assert.equal(body.diagnostics.exclusion_counts.expired, 1);
  assert.equal(db.fromCalls.some((call) => call.table === "meta_connections"), true);
});
