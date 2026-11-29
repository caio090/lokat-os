/**
 * Executar com:
 * node --experimental-test-module-mocks --import ./.tmp/preload-ts-loader.mjs "src/app/api/admin/clients/[id]/tasks/[taskId]/resync/__tests__/route.behavioral.test.ts"
 *
 * PROMPT LKT 24 (seção 8) — prova o handler real de POST
 * /api/admin/clients/[id]/tasks/[taskId]/resync: usa o estado ATUAL de
 * operational_tasks (fonte real) como referência, nunca um valor do
 * corpo da requisição; nunca sincroniza uma tarefa comum (só entregável);
 * nunca confia em client_id vindo da URL/corpo.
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
  task?: { id: string; client_id: string; title: string; due_date: string | null; status: string; client_notes: string | null; brief: Record<string, unknown> | null } | null;
  mirror?: { id: string; title: string; description: string | null; status: string; due_date: string | null; project_id: string | null; visible_to_client: boolean } | null;
  upsertError?: unknown;
}) {
  const upsertCalls: Record<string, unknown>[] = [];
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
          if (table === "client_project_tasks") {
            return {
              update: () => ({ eq: () => Promise.resolve({ error: null }) }),
              upsert: (payload: Record<string, unknown>) => { upsertCalls.push(payload); return Promise.resolve({ error: opts.upsertError ?? null }); },
            };
          }
          throw new Error(`tabela inesperada: ${table}`);
        },
      }),
    },
  });
  const mod = await import(`../route.ts?t=${Date.now()}-${Math.random()}`);
  return { POST: mod.POST, upsertCalls };
}

test("resync POST: authorizeClientWrite nega -- 403, nunca sincroniza", async (t) => {
  const { POST, upsertCalls } = await loadRouteWith(t, { auth: { ok: false, status: 403, error: "Sem permissão para esta Company." } });
  const res = await POST(new Request("http://x", { method: "POST" }), { params: Promise.resolve({ id: "client-x", taskId: "deliv-1" }) });
  assert.equal(res.status, 403);
  assert.equal(upsertCalls.length, 0);
});

test("resync POST: entregável de OUTRO cliente -- 404, nunca sincroniza", async (t) => {
  const { POST, upsertCalls } = await loadRouteWith(t, {
    auth: { ok: true, companyId: "client-real", userId: "user-1" },
    task: { id: "deliv-1", client_id: "client-outro", title: "Site", due_date: null, status: "em_producao", client_notes: null, brief: { isDeliverable: true } },
  });
  const res = await POST(new Request("http://x", { method: "POST" }), { params: Promise.resolve({ id: "client-real", taskId: "deliv-1" }) });
  assert.equal(res.status, 404);
  assert.equal(upsertCalls.length, 0);
});

test("resync POST: tarefa comum (não entregável) -- 400, nunca sincroniza", async (t) => {
  const { POST, upsertCalls } = await loadRouteWith(t, {
    auth: { ok: true, companyId: "client-real", userId: "user-1" },
    task: { id: "task-1", client_id: "client-real", title: "Tarefa", due_date: null, status: "backlog", client_notes: null, brief: null },
  });
  const res = await POST(new Request("http://x", { method: "POST" }), { params: Promise.resolve({ id: "client-real", taskId: "task-1" }) });
  assert.equal(res.status, 400);
  assert.equal(upsertCalls.length, 0);
});

test("resync POST: sucesso -- usa o título/status ATUAIS da tarefa (fonte real), nunca o corpo da requisição", async (t) => {
  const { POST, upsertCalls } = await loadRouteWith(t, {
    auth: { ok: true, companyId: "client-real", userId: "user-1" },
    task: { id: "deliv-1", client_id: "client-real", title: "Site novo", due_date: "2026-12-01", status: "em_producao", client_notes: "Ótimo", brief: { isDeliverable: true, sharedWithClient: true, projectId: "proj-1" } },
  });
  const res = await POST(new Request("http://x", { method: "POST", body: JSON.stringify({ title: "Título forjado pelo corpo" }) }), { params: Promise.resolve({ id: "client-real", taskId: "deliv-1" }) });
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.ok, true);
  assert.equal(upsertCalls.length, 1);
  assert.equal((upsertCalls[0] as { title: string }).title, "Site novo");
});

test("resync POST: falha ao gravar o espelho -- 500, nunca finge sucesso", async (t) => {
  const { POST } = await loadRouteWith(t, {
    auth: { ok: true, companyId: "client-real", userId: "user-1" },
    task: { id: "deliv-1", client_id: "client-real", title: "Site novo", due_date: null, status: "em_producao", client_notes: null, brief: { isDeliverable: true, sharedWithClient: true, projectId: "proj-1" } },
    upsertError: { message: "db down" },
  });
  const res = await POST(new Request("http://x", { method: "POST" }), { params: Promise.resolve({ id: "client-real", taskId: "deliv-1" }) });
  const body = await res.json();
  assert.equal(res.status, 500);
  assert.equal(body.ok, false);
});
