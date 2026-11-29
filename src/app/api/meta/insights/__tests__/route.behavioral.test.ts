/**
 * Executar com:
 * node --experimental-test-module-mocks --import ./.tmp/preload-ts-loader.mjs --test src/app/api/meta/insights/__tests__/route.behavioral.test.ts
 *
 * PROMPT LKT 25 (seção 18) — esta rota não tinha a MESMA checagem de
 * isolamento por cliente que /api/meta/campaigns já tinha (can_access_client):
 * qualquer usuário com um dos ALLOWED_ROLES conseguia pedir insights de
 * QUALQUER client_id pela query string. Prova: can_access_client=false ->
 * forbidden, nunca lê client_meta_assets; can_access_client=true -> segue
 * o fluxo normal.
 */
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { makeMockSupabaseClient, OK } from "../../../../../lib/supabase/__tests__/test-helpers/mock-supabase.ts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function req(params: Record<string, string>): any {
  const qs = new URLSearchParams(params).toString();
  return new Request(`http://x/api/meta/insights?${qs}`, { method: "GET" });
}

const ADMIN = { id: "admin-1", email: "admin@example.com" };

async function loadRouteWith(t: TestContext, opts: Parameters<typeof makeMockSupabaseClient>[0]) {
  const mocked = makeMockSupabaseClient(opts);
  const adminMocked = makeMockSupabaseClient(opts);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (t.mock.module as any)("@/lib/supabase/server", {
    exports: {
      createServerSupabaseClient: async () => mocked.client,
      createSupabaseAdminClient: () => adminMocked.client,
      hasSupabaseServiceRoleKey: () => true,
    },
  });
  const mod = await import(`../route.ts?t=${Date.now()}-${Math.random()}`);
  return { GET: mod.GET, session: mocked, admin: adminMocked };
}

test("insights: sem sessão -- 401, nenhuma query tentada", async (t) => {
  const { GET, admin } = await loadRouteWith(t, { user: null });
  const res = await GET(req({ client_id: "client-1" }));
  const body = await res.json();
  assert.equal(res.status, 401);
  assert.equal(body.reason, "unauthenticated");
  assert.equal(admin.fromCalls.length, 0);
});

test("insights: client_id ausente -- 400, nunca tenta autorizar", async (t) => {
  const { GET } = await loadRouteWith(t, { user: ADMIN, profileRole: "super_admin" });
  const res = await GET(req({}));
  assert.equal(res.status, 400);
});

test("insights: can_access_client nega -- 403 forbidden, nunca lê client_meta_assets (isolamento real, seção 18)", async (t) => {
  const { GET, admin } = await loadRouteWith(t, {
    user: ADMIN, profileRole: "operacional",
    rpcResults: { can_access_client: OK(false) },
  });
  const res = await GET(req({ client_id: "client-outro" }));
  const body = await res.json();
  assert.equal(res.status, 403);
  assert.equal(body.reason, "forbidden");
  assert.equal(admin.fromCalls.filter((c) => c.table === "client_meta_assets").length, 0);
});

test("insights: can_access_client dá erro de banco -- 500 db_error, nunca segue como se fosse permitido", async (t) => {
  const { GET, admin } = await loadRouteWith(t, {
    user: ADMIN, profileRole: "operacional",
    rpcResults: { can_access_client: { data: null, error: { message: "db down" } } },
  });
  const res = await GET(req({ client_id: "client-1" }));
  const body = await res.json();
  assert.equal(res.status, 500);
  assert.equal(body.reason, "db_error");
  assert.equal(admin.fromCalls.filter((c) => c.table === "client_meta_assets").length, 0);
});

test("insights: can_access_client permite e cliente sem ativo vinculado -- no_linked_asset, nunca inventa dado", async (t) => {
  const { GET } = await loadRouteWith(t, {
    user: ADMIN, profileRole: "super_admin",
    rpcResults: { can_access_client: OK(true) },
    fromResults: { client_meta_assets: { select: OK([]) } },
  });
  const res = await GET(req({ client_id: "client-1" }));
  const body = await res.json();
  assert.equal(body.ok, false);
  assert.equal(body.reason, "no_linked_asset");
});
