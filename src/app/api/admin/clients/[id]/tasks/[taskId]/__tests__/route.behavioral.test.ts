/**
 * Executar com:
 * node --experimental-test-module-mocks --import ./.tmp/preload-ts-loader.mjs "src/app/api/admin/clients/[id]/tasks/[taskId]/__tests__/route.behavioral.test.ts"
 *
 * PROMPT LKT 20: prova o handler PATCH real de
 * /api/admin/clients/[id]/tasks/[taskId] -- a rota que fecha o gap
 * "criado, mas nunca editável de novo". Mocka authorizeClientWrite
 * diretamente (já testado em company-context): nunca confia no
 * client_id resolvido por qualquer coisa que não seja a autorização.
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

function req(body: unknown): Request {
  return new Request("http://x/api/admin/clients/any/tasks/any", {
    method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
}

async function loadRouteWith(t: TestContext, opts: {
  auth: { ok: true; companyId: string; userId: string | null } | { ok: false; status: 401 | 403; error: string };
  existing?: { id: string; client_id: string; brief: Record<string, unknown> | null; status?: string; format?: string | null; task_type?: string | null } | null;
  updateError?: unknown;
  attachments?: Array<Record<string, unknown>>;
}) {
  const updateCalls: Record<string, unknown>[] = [];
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
          if (table === "operational_attachments") {
            return { select: () => ({ eq: () => Promise.resolve({ data: opts.attachments ?? [], error: null }) }) };
          }
          if (table === "client_project_tasks") {
            return {
              update: () => ({ eq: () => Promise.resolve({ error: null }) }),
              upsert: (payload: Record<string, unknown>) => { updateCalls.push({ __table: "client_project_tasks", ...payload }); return Promise.resolve({ error: null }); },
            };
          }
          return {
            select: () => ({ eq: () => ({ maybeSingle: () => Promise.resolve({ data: opts.existing ?? null, error: null }) }) }),
            update: (payload: Record<string, unknown>) => {
              updateCalls.push(payload);
              return { eq: () => Promise.resolve({ error: opts.updateError ?? null }) };
            },
          };
        },
      }),
    },
  });
  const mod = await import(`../route.ts?t=${Date.now()}-${Math.random()}`);
  return { PATCH: mod.PATCH, updateCalls };
}

test("tasks/[taskId] PATCH: authorizeClientWrite nega (401) -- nunca tenta atualizar", async (t) => {
  const { PATCH, updateCalls } = await loadRouteWith(t, { auth: { ok: false, status: 401, error: "Sessão necessária." } });
  const res = await PATCH(req({ title: "Novo" }), { params: Promise.resolve({ id: "client-x", taskId: "task-1" }) });
  assert.equal(res.status, 401);
  assert.equal(updateCalls.length, 0);
});

test("tasks/[taskId] PATCH: tarefa de OUTRO cliente -- 404 not_found, isolamento real", async (t) => {
  const { PATCH, updateCalls } = await loadRouteWith(t, {
    auth: { ok: true, companyId: "client-real", userId: "user-1" },
    existing: { id: "task-1", client_id: "client-outro", brief: null },
  });
  const res = await PATCH(req({ title: "Novo título" }), { params: Promise.resolve({ id: "client-real", taskId: "task-1" }) });
  const body = await res.json();
  assert.equal(res.status, 404);
  assert.equal(body.reason, "not_found");
  assert.equal(updateCalls.length, 0);
});

test("tasks/[taskId] PATCH: sucesso -- edita material/aprovação preservando contexto de projeto já salvo", async (t) => {
  const { PATCH, updateCalls } = await loadRouteWith(t, {
    auth: { ok: true, companyId: "client-real", userId: "user-1" },
    existing: { id: "task-1", client_id: "client-real", brief: { projectId: "proj-1", isDeliverable: true } },
  });
  const res = await PATCH(req({ needsApproval: true, materialUrl: "https://drive.example.com/x" }), { params: Promise.resolve({ id: "client-real", taskId: "task-1" }) });
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.ok, true);
  assert.deepEqual(updateCalls[0].brief, { projectId: "proj-1", isDeliverable: true, needsApproval: true, materialUrl: "https://drive.example.com/x" });
});

test("tasks/[taskId] PATCH: erro de banco no update -- 500, nunca finge sucesso", async (t) => {
  const { PATCH } = await loadRouteWith(t, {
    auth: { ok: true, companyId: "client-real", userId: "user-1" },
    existing: { id: "task-1", client_id: "client-real", brief: null },
    updateError: { message: "db down" },
  });
  const res = await PATCH(req({ title: "Novo título" }), { params: Promise.resolve({ id: "client-real", taskId: "task-1" }) });
  assert.equal(res.status, 500);
});

test("tasks/[taskId] PATCH: status (seção 6 LKT 21) -- entregável genérico entra em revisao_interna direto pela tela do projeto", async (t) => {
  const { PATCH, updateCalls } = await loadRouteWith(t, {
    auth: { ok: true, companyId: "client-real", userId: "user-1" },
    existing: { id: "task-1", client_id: "client-real", brief: { isDeliverable: true }, status: "em_producao", format: null, task_type: null },
    attachments: [],
  });
  const res = await PATCH(req({ status: "revisao_interna" }), { params: Promise.resolve({ id: "client-real", taskId: "task-1" }) });
  assert.equal(res.status, 200);
  assert.equal(updateCalls[0].status, "revisao_interna");
});

test("tasks/[taskId] PATCH: compartilhar entregável com o cliente e salvar notas do cliente (seção 7 LKT 22)", async (t) => {
  const { PATCH, updateCalls } = await loadRouteWith(t, {
    auth: { ok: true, companyId: "client-real", userId: "user-1" },
    existing: { id: "deliv-1", client_id: "client-real", brief: { isDeliverable: true, projectId: "proj-1", materialUrl: "https://x" } },
  });
  const res = await PATCH(req({ sharedWithClient: true, clientNotes: "Primeira versão enviada." }), { params: Promise.resolve({ id: "client-real", taskId: "deliv-1" }) });
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.ok, true);
  assert.equal(updateCalls[0].client_notes, "Primeira versão enviada.");
  assert.equal((updateCalls[0].brief as Record<string, unknown>).sharedWithClient, true);
  const mirrorCall = updateCalls.find((c) => (c as Record<string, unknown>).__table === "client_project_tasks");
  assert.ok(mirrorCall, "deveria ter espelhado em client_project_tasks");
  assert.equal(mirrorCall!.visible_to_client, true);
});

test("tasks/[taskId] PATCH: vincular tarefa a um entregável de outro projeto -- 400, nunca atualiza", async (t) => {
  const { PATCH, updateCalls } = await loadRouteWith(t, {
    auth: { ok: true, companyId: "client-real", userId: "user-1" },
    existing: { id: "task-1", client_id: "client-real", brief: { projectId: "proj-1" } },
  });
  const res = await PATCH(req({ deliverableId: "deliv-outro-projeto" }), { params: Promise.resolve({ id: "client-real", taskId: "task-1" }) });
  // Sem `deliverableTarget` no mock, a busca do alvo devolve o mesmo
  // `opts.existing` genérico (não é entregável) -- prova que a validação
  // de "é entregável" roda antes de qualquer update.
  assert.equal(res.status, 400);
  assert.equal(updateCalls.length, 0);
});

test("tasks/[taskId] PATCH: transição bloqueada (tarefa de conteúdo sem anexo) -- 400 transition_blocked, nunca 500 genérico", async (t) => {
  const { PATCH, updateCalls } = await loadRouteWith(t, {
    auth: { ok: true, companyId: "client-real", userId: "user-1" },
    existing: { id: "task-1", client_id: "client-real", brief: null, status: "em_producao", format: "feed", task_type: "arte" },
    attachments: [],
  });
  const res = await PATCH(req({ status: "revisao_interna" }), { params: Promise.resolve({ id: "client-real", taskId: "task-1" }) });
  const body = await res.json();
  assert.equal(res.status, 400);
  assert.equal(body.reason, "transition_blocked");
  assert.equal(updateCalls.length, 0);
});
