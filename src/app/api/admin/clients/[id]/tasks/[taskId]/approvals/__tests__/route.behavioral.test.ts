/**
 * Executar com:
 * node --experimental-test-module-mocks --import ./.tmp/preload-ts-loader.mjs "src/app/api/admin/clients/[id]/tasks/[taskId]/approvals/__tests__/route.behavioral.test.ts"
 *
 * PROMPT LKT 24 (seção 5) — prova o handler real de GET
 * /api/admin/clients/[id]/tasks/[taskId]/approvals: nunca confia em
 * client_id da URL/corpo (authorizeClientWrite), e devolve 404 pra um
 * entregável que não existe/não pertence à Company resolvida.
 */
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";

async function loadRouteWith(t: TestContext, opts: {
  auth: { ok: true; companyId: string; userId: string | null } | { ok: false; status: 401 | 403; error: string };
  task?: { id: string; client_id: string; brief: Record<string, unknown> | null; approval_id: string | null } | null;
  rows?: Array<Record<string, unknown>>;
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
        from: (table: string) => {
          if (table === "operational_tasks") {
            return { select: () => ({ eq: () => ({ maybeSingle: () => Promise.resolve({ data: opts.task ?? null, error: null }) }) }) };
          }
          if (table === "approvals") {
            return { select: () => ({ eq: () => ({ eq: () => ({ order: () => Promise.resolve({ data: opts.rows ?? [], error: null }) }) }) }) };
          }
          throw new Error(`tabela inesperada: ${table}`);
        },
      }),
    },
  });
  const mod = await import(`../route.ts?t=${Date.now()}-${Math.random()}`);
  return { GET: mod.GET };
}

test("approvals history GET: authorizeClientWrite nega -- 403, nunca lê nada", async (t) => {
  const { GET } = await loadRouteWith(t, { auth: { ok: false, status: 403, error: "Sem permissão para esta Company." } });
  const res = await GET(new Request("http://x"), { params: Promise.resolve({ id: "client-x", taskId: "deliv-1" }) });
  assert.equal(res.status, 403);
});

test("approvals history GET: entregável de OUTRO cliente -- 404", async (t) => {
  const { GET } = await loadRouteWith(t, {
    auth: { ok: true, companyId: "client-real", userId: "user-1" },
    task: { id: "deliv-1", client_id: "client-outro", brief: { isDeliverable: true }, approval_id: null },
  });
  const res = await GET(new Request("http://x"), { params: Promise.resolve({ id: "client-real", taskId: "deliv-1" }) });
  assert.equal(res.status, 404);
});

test("approvals history GET: sucesso -- devolve o histórico", async (t) => {
  const { GET } = await loadRouteWith(t, {
    auth: { ok: true, companyId: "client-real", userId: "user-1" },
    task: { id: "deliv-1", client_id: "client-real", brief: { isDeliverable: true, materialUrl: "https://x" }, approval_id: "a1" },
    rows: [{ id: "a1", status: "aguardando", approval_sent_at: "2026-11-20T00:00:00Z", approved_at: null, approved_by: null, client_comment: null, metadata: { materialUrl: "https://x" } }],
  });
  const res = await GET(new Request("http://x"), { params: Promise.resolve({ id: "client-real", taskId: "deliv-1" }) });
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.ok, true);
  assert.equal(body.history.length, 1);
  assert.equal(body.history[0].isCurrent, true);
});
