/**
 * Executar com:
 * node --experimental-test-module-mocks --import ./.tmp/preload-ts-loader.mjs --test src/app/api/meta/insights/status/__tests__/route.behavioral.test.ts
 *
 * PROMPT LKT 25 (seção 18) — mesma correção de /api/meta/insights: faltava
 * can_access_client antes de ler client_meta_assets por client_id.
 */
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { makeMockSupabaseClient, OK } from "../../../../../../lib/supabase/__tests__/test-helpers/mock-supabase.ts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function req(params: Record<string, string>): any {
  const qs = new URLSearchParams(params).toString();
  return new Request(`http://x/api/meta/insights/status?${qs}`, { method: "GET" });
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

test("insights/status: sem sessão -- 401", async (t) => {
  const { GET } = await loadRouteWith(t, { user: null });
  const res = await GET(req({ client_id: "client-1" }));
  assert.equal(res.status, 401);
});

test("insights/status: can_access_client nega -- 403 forbidden, nunca lê client_meta_assets (isolamento real, seção 18)", async (t) => {
  const { GET, admin } = await loadRouteWith(t, {
    user: ADMIN, profileRole: "team",
    rpcResults: { can_access_client: OK(false) },
  });
  const res = await GET(req({ client_id: "client-outro" }));
  const body = await res.json();
  assert.equal(res.status, 403);
  assert.equal(body.reason, "forbidden");
  assert.equal(admin.fromCalls.filter((c) => c.table === "client_meta_assets").length, 0);
});

test("insights/status: can_access_client permite e cliente sem ativo -- hasLinkedAsset:false", async (t) => {
  const { GET } = await loadRouteWith(t, {
    user: ADMIN, profileRole: "super_admin",
    rpcResults: { can_access_client: OK(true) },
    fromResults: { client_meta_assets: { select: OK([]) } },
  });
  const res = await GET(req({ client_id: "client-1" }));
  const body = await res.json();
  assert.equal(body.hasLinkedAsset, false);
});
