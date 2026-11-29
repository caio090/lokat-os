/**
 * Executar com:
 * node --experimental-test-module-mocks --import ./.tmp/preload-ts-loader.mjs --test src/app/api/admin/clients/[id]/tasks/__tests__/route.behavioral.test.ts
 *
 * PROMPT LKT 18: prova o handler real de POST/GET
 * /api/admin/clients/[id]/tasks -- a rota que fecha o gap "+ Nova
 * tarefa aponta pra uma página que nunca existiu". Mocka
 * authorizeClientWrite diretamente (já testado em company-context) pra
 * isolar o comportamento desta rota: nunca confia no client_id do
 * corpo/URL quando a autorização resolve outra Company (isolamento
 * entre clientes), e nunca finge sucesso quando o insert falha.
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
  return new Request("http://x/api/admin/clients/any/tasks", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
}

function getReq(qs = ""): Request {
  return new Request(`http://x/api/admin/clients/any/tasks${qs}`);
}

async function loadRouteWith(t: TestContext, opts: {
  auth: { ok: true; companyId: string; userId: string | null } | { ok: false; status: 401 | 403; error: string };
  insertResult?: { data: unknown; error: unknown };
  listRows?: Array<Record<string, unknown>>;
  /** PROMPT LKT 23 (seção 6) -- alvo do vínculo tarefa→entregável buscado por id, usado por createOperationalTask -> assertValidDeliverableLink. */
  deliverableTarget?: { id: string; client_id: string; brief: Record<string, unknown> | null } | null;
}) {
  const insertCalls: Record<string, unknown>[] = [];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (t.mock.module as any)("@/lib/client-admin-write/authorize", {
    exports: { authorizeClientWrite: async () => opts.auth },
  });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (t.mock.module as any)("@/lib/supabase/server", {
    exports: {
      hasSupabaseServiceRoleKey: () => true,
      createSupabaseAdminClient: () => ({
        from: (table: string) => ({
          insert: (payload: Record<string, unknown>) => {
            insertCalls.push({ table, ...payload });
            return { select: () => ({ single: () => Promise.resolve(opts.insertResult ?? { data: { id: "task-1" }, error: null }) }) };
          },
          select: () => ({
            eq: (col: string, val: string) => ({
              order: () => ({ limit: () => Promise.resolve({ data: opts.listRows ?? [], error: null }) }),
              maybeSingle: () => {
                if (opts.deliverableTarget && col === "id" && val === opts.deliverableTarget.id) {
                  return Promise.resolve({ data: opts.deliverableTarget, error: null });
                }
                return Promise.resolve({ data: null, error: null });
              },
            }),
          }),
        }),
      }),
    },
  });
  const mod = await import(`../route.ts?t=${Date.now()}-${Math.random()}`);
  return { GET: mod.GET, POST: mod.POST, insertCalls };
}

test("tasks POST: authorizeClientWrite nega (401) -- nunca tenta inserir", async (t) => {
  const { POST, insertCalls } = await loadRouteWith(t, { auth: { ok: false, status: 401, error: "Sessão necessária." } });
  const res = await POST(req({ title: "Fazer algo" }), { params: Promise.resolve({ id: "client-x" }) });
  const body = await res.json();
  assert.equal(res.status, 401);
  assert.equal(body.error, "Sessão necessária.");
  assert.equal(insertCalls.length, 0);
});

test("tasks POST: authorizeClientWrite nega (403, sem acesso à Company) -- nunca tenta inserir", async (t) => {
  const { POST, insertCalls } = await loadRouteWith(t, { auth: { ok: false, status: 403, error: "Sem permissão para esta Company." } });
  const res = await POST(req({ title: "Fazer algo" }), { params: Promise.resolve({ id: "client-x" }) });
  assert.equal(res.status, 403);
  assert.equal(insertCalls.length, 0);
});

test("tasks POST: título ausente -- 400, nunca tenta inserir", async (t) => {
  const { POST, insertCalls } = await loadRouteWith(t, { auth: { ok: true, companyId: "client-real", userId: "user-1" } });
  const res = await POST(req({}), { params: Promise.resolve({ id: "client-real" }) });
  assert.equal(res.status, 400);
  assert.equal(insertCalls.length, 0);
});

test("tasks POST: isolamento -- usa auth.companyId, NUNCA um client_id diferente vindo da URL/corpo", async (t) => {
  // authorizeClientWrite resolveu "client-real" mesmo que a URL tenha outro id --
  // a rota nunca deve confiar em nada que não seja o resultado da autorização.
  const { POST, insertCalls } = await loadRouteWith(t, { auth: { ok: true, companyId: "client-real", userId: "user-1" } });
  const res = await POST(req({ title: "Fazer algo", clientId: "client-outro-cliente-tentando-forjar" }), { params: Promise.resolve({ id: "client-outro-cliente-tentando-forjar" }) });
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.ok, true);
  assert.equal(insertCalls[0].client_id, "client-real");
});

test("tasks POST: erro de banco no insert -- 500, nunca finge sucesso", async (t) => {
  const { POST } = await loadRouteWith(t, {
    auth: { ok: true, companyId: "client-real", userId: "user-1" },
    insertResult: { data: null, error: { message: "db down" } },
  });
  const res = await POST(req({ title: "Fazer algo" }), { params: Promise.resolve({ id: "client-real" }) });
  const body = await res.json();
  assert.equal(res.status, 500);
  assert.equal(body.ok, undefined);
});

test("tasks POST: contexto de projeto/origem vai pro brief (seção 14 -- estratégia -> tarefa)", async (t) => {
  const { POST, insertCalls } = await loadRouteWith(t, { auth: { ok: true, companyId: "client-real", userId: "user-1" } });
  const res = await POST(req({ title: "Executar decisão", origin: "empresa", projectId: "proj-1", projectTitle: "Lançamento" }), { params: Promise.resolve({ id: "client-real" }) });
  assert.equal(res.status, 200);
  assert.deepEqual(insertCalls[0].brief, { origin: "empresa", projectId: "proj-1", projectTitle: "Lançamento" });
});

test("tasks GET: authorizeClientWrite nega -- 403, nunca lista nada", async (t) => {
  const { GET } = await loadRouteWith(t, { auth: { ok: false, status: 403, error: "Sem permissão para esta Company." } });
  const res = await GET(new Request("http://x"), { params: Promise.resolve({ id: "client-x" }) });
  assert.equal(res.status, 403);
});

test("tasks POST: entregável (seção 10/11 LKT 19) -- isDeliverable/needsApproval/materialUrl vão pro brief", async (t) => {
  const { POST, insertCalls } = await loadRouteWith(t, { auth: { ok: true, companyId: "client-real", userId: "user-1" } });
  const res = await POST(req({
    title: "Identidade visual", projectId: "proj-1", projectTitle: "Rebranding",
    isDeliverable: true, needsApproval: true, materialUrl: "https://drive.example.com/x",
  }), { params: Promise.resolve({ id: "client-real" }) });
  assert.equal(res.status, 200);
  assert.deepEqual(insertCalls[0].brief, {
    projectId: "proj-1", projectTitle: "Rebranding",
    isDeliverable: true, needsApproval: true, materialUrl: "https://drive.example.com/x",
  });
});

test("tasks POST: criar já vinculada a um entregável real (seção 6 LKT 23) -- deliverableId validado no servidor, vai pro brief", async (t) => {
  const { POST, insertCalls } = await loadRouteWith(t, {
    auth: { ok: true, companyId: "client-real", userId: "user-1" },
    deliverableTarget: { id: "deliv-1", client_id: "client-real", brief: { isDeliverable: true, projectId: "proj-1" } },
  });
  const res = await POST(req({ title: "Escrever textos", projectId: "proj-1", deliverableId: "deliv-1" }), { params: Promise.resolve({ id: "client-real" }) });
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.ok, true);
  assert.deepEqual(insertCalls[0].brief, { projectId: "proj-1", deliverableId: "deliv-1" });
});

test("tasks POST: deliverableId de um entregável de OUTRO cliente -- 400, nunca cria a tarefa (seção 7 LKT 23)", async (t) => {
  const { POST, insertCalls } = await loadRouteWith(t, {
    auth: { ok: true, companyId: "client-real", userId: "user-1" },
    deliverableTarget: { id: "deliv-1", client_id: "client-outro", brief: { isDeliverable: true, projectId: "proj-1" } },
  });
  const res = await POST(req({ title: "Escrever textos", projectId: "proj-1", deliverableId: "deliv-1" }), { params: Promise.resolve({ id: "client-real" }) });
  assert.equal(res.status, 400);
  assert.equal(insertCalls.length, 0);
});

test("tasks GET: ?project= filtra em memória por brief.projectId -- nunca mistura tarefas de outro projeto do mesmo cliente (seção 12)", async (t) => {
  const { GET } = await loadRouteWith(t, {
    auth: { ok: true, companyId: "client-real", userId: "user-1" },
    listRows: [
      { id: "t1", brief: { projectId: "proj-A" } },
      { id: "t2", brief: { projectId: "proj-B" } },
      { id: "t3", brief: null },
    ],
  });
  const res = await GET(getReq("?project=proj-A"), { params: Promise.resolve({ id: "client-real" }) });
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.tasks.length, 1);
  assert.equal(body.tasks[0].id, "t1");
});

test("tasks GET: ?deliverable= filtra por brief.deliverableId (seção 6 LKT 23) -- só as tarefas vinculadas àquele entregável", async (t) => {
  const { GET } = await loadRouteWith(t, {
    auth: { ok: true, companyId: "client-real", userId: "user-1" },
    listRows: [
      { id: "t1", brief: { deliverableId: "deliv-1" } },
      { id: "t2", brief: { deliverableId: "deliv-2" } },
      { id: "t3", brief: null },
    ],
  });
  const res = await GET(getReq("?deliverable=deliv-1"), { params: Promise.resolve({ id: "client-real" }) });
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.tasks.length, 1);
  assert.equal(body.tasks[0].id, "t1");
});
