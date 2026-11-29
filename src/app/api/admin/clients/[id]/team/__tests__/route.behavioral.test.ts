/**
 * Executar com:
 * node --experimental-test-module-mocks --import ./.tmp/preload-ts-loader.mjs "src/app/api/admin/clients/[id]/team/__tests__/route.behavioral.test.ts"
 *
 * PROMPT LKT 21 (seção 7): assigned_to já era aceito pelo backend desde
 * o PROMPT LKT 18, mas não existia NENHUM jeito de listar quem pode ser
 * responsável -- confirmado que não havia /api/admin/team nem
 * equivalente. Prova: autorização Company-scoped (nunca pra quem não
 * tem acesso de escrita a algum cliente), e a resposta nunca inclui
 * e-mail/telefone -- só id/name/role.
 */
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";

async function loadRouteWith(t: TestContext, opts: {
  auth: { ok: true; companyId: string; userId: string | null } | { ok: false; status: 401 | 403; error: string };
  members?: Array<Record<string, unknown>>;
  error?: unknown;
}) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (t.mock.module as any)("@/lib/client-admin-write/authorize", {
    exports: { authorizeClientWrite: async () => opts.auth },
  });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (t.mock.module as any)("@/lib/supabase/server", {
    exports: {
      hasSupabaseServiceRoleKey: () => true,
      createSupabaseAdminClient: () => ({
        from: () => ({
          select: () => ({
            neq: () => ({
              is: () => ({
                is: () => ({
                  order: () => Promise.resolve({ data: opts.members ?? [], error: opts.error ?? null }),
                }),
              }),
            }),
          }),
        }),
      }),
    },
  });
  const mod = await import(`../route.ts?t=${Date.now()}-${Math.random()}`);
  return { GET: mod.GET };
}

test("team GET: authorizeClientWrite nega -- 403, nunca lista nada", async (t) => {
  const { GET } = await loadRouteWith(t, { auth: { ok: false, status: 403, error: "Sem permissão para esta Company." } });
  const res = await GET(new Request("http://x"), { params: Promise.resolve({ id: "client-x" }) });
  assert.equal(res.status, 403);
});

test("team GET: sucesso -- devolve só id/name/role, nunca e-mail ou telefone", async (t) => {
  const { GET } = await loadRouteWith(t, {
    auth: { ok: true, companyId: "client-real", userId: "user-1" },
    members: [{ id: "profile-1", name: "Fulano", role: "super_admin" }],
  });
  const res = await GET(new Request("http://x"), { params: Promise.resolve({ id: "client-real" }) });
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.ok, true);
  assert.deepEqual(body.members, [{ id: "profile-1", name: "Fulano", role: "super_admin" }]);
  assert.equal(JSON.stringify(body).includes("email"), false);
});

test("team GET: erro de banco -- 500, nunca lista vazia disfarçada de sucesso", async (t) => {
  const { GET } = await loadRouteWith(t, {
    auth: { ok: true, companyId: "client-real", userId: "user-1" },
    error: { message: "connection reset" },
  });
  const res = await GET(new Request("http://x"), { params: Promise.resolve({ id: "client-real" }) });
  assert.equal(res.status, 500);
});
