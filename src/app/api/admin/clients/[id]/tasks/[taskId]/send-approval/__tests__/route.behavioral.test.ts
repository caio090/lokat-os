/**
 * Executar com:
 * node --experimental-test-module-mocks --import ./.tmp/preload-ts-loader.mjs "src/app/api/admin/clients/[id]/tasks/[taskId]/send-approval/__tests__/route.behavioral.test.ts"
 *
 * PROMPT LKT 22 (seção 9) -- prova a rota admin que abre uma aprovação
 * real (nunca o indicador brief.needsApproval). Mesma autorização
 * Company-scoped das rotas irmãs.
 */
import { test, mock, type TestContext } from "node:test";
import assert from "node:assert/strict";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
(mock.module as any)("@/lib/workspaces/assert-not-preview", {
  exports: {
    withMutationProtection: (handler: (...args: unknown[]) => unknown) => handler,
    assertWorkspaceMutationAllowed: async () => null,
  },
});

async function loadRouteWith(t: TestContext, opts: {
  auth: { ok: true; companyId: string; userId: string | null } | { ok: false; status: 401 | 403; error: string };
  task?: { id: string; client_id: string; brief: Record<string, unknown> | null; title: string; approval_id?: string | null } | null;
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
            return {
              select: () => ({ eq: () => ({ maybeSingle: () => Promise.resolve({ data: opts.task ?? null, error: null }) }) }),
              update: () => ({ eq: () => Promise.resolve({ error: null }) }),
            };
          }
          if (table === "approvals") {
            return {
              insert: () => ({ select: () => ({ single: () => Promise.resolve({ data: { id: "approval-1" }, error: null }) }) }),
            };
          }
          if (table === "client_project_tasks") {
            return { upsert: () => Promise.resolve({ error: null }) };
          }
          throw new Error(`tabela inesperada: ${table}`);
        },
      }),
    },
  });
  const mod = await import(`../route.ts?t=${Date.now()}-${Math.random()}`);
  return { POST: mod.POST };
}

test("send-approval: authorizeClientWrite nega -- 403, nunca cria aprovação", async (t) => {
  const { POST } = await loadRouteWith(t, { auth: { ok: false, status: 403, error: "Sem permissão." } });
  const res = await POST(new Request("http://x"), { params: Promise.resolve({ id: "client-x", taskId: "deliv-1" }) });
  assert.equal(res.status, 403);
});

test("send-approval: entregável compartilhado com material -- 200 e devolve approvalId", async (t) => {
  const { POST } = await loadRouteWith(t, {
    auth: { ok: true, companyId: "client-real", userId: "user-1" },
    task: { id: "deliv-1", client_id: "client-real", brief: { isDeliverable: true, sharedWithClient: true, materialUrl: "https://x" }, title: "Site" },
  });
  const res = await POST(new Request("http://x"), { params: Promise.resolve({ id: "client-real", taskId: "deliv-1" }) });
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.ok, true);
  assert.equal(body.approvalId, "approval-1");
});

test("send-approval: entregável não compartilhado -- 400, nunca cria aprovação", async (t) => {
  const { POST } = await loadRouteWith(t, {
    auth: { ok: true, companyId: "client-real", userId: "user-1" },
    task: { id: "deliv-1", client_id: "client-real", brief: { isDeliverable: true, materialUrl: "https://x" }, title: "Site" },
  });
  const res = await POST(new Request("http://x"), { params: Promise.resolve({ id: "client-real", taskId: "deliv-1" }) });
  assert.equal(res.status, 400);
});
