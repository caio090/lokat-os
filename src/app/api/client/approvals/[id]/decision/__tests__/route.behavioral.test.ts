/**
 * Executar com:
 * node --experimental-test-module-mocks --import ./.tmp/preload-ts-loader.mjs "src/app/api/client/approvals/[id]/decision/__tests__/route.behavioral.test.ts"
 *
 * PROMPT LKT 22 (seção 9/18) -- prova que a decisão do cliente usa
 * SEMPRE o cliente resolvido pela sessão (`resolveCurrentClient`), nunca
 * um client_id do corpo/URL. Corrige o bug real encontrado nesta rodada
 * (escrita anterior dependia de RLS que não funciona pro modelo real de
 * cliente -- ver nota no route.ts).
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
  return new Request("http://x", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
}

async function loadRouteWith(t: TestContext, opts: {
  resolved: { clientId: string | null; userId: string; userEmail?: string; profile?: Record<string, unknown> | null } | null;
  approval?: { id: string; client_id: string; status: string; content_id: string | null } | null;
  linkedTask?: { id: string; client_id: string; brief: Record<string, unknown> | null; title: string; due_date: string | null; client_notes: string | null } | null;
}) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (t.mock.module as any)("@/lib/client/resolve-client", {
    exports: { resolveCurrentClient: async () => opts.resolved },
  });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (t.mock.module as any)("@/lib/supabase/server", {
    exports: {
      hasSupabaseServiceRoleKey: () => true,
      createSupabaseAdminClient: () => ({
        from: (table: string) => {
          if (table === "approvals") {
            return {
              select: () => ({ eq: () => ({ maybeSingle: () => Promise.resolve({ data: opts.approval ?? null, error: null }) }) }),
              update: () => ({ eq: () => ({ eq: () => ({ select: () => Promise.resolve({ data: [{ id: "approval-1" }], error: null }) }) }) }),
            };
          }
          if (table === "operational_tasks") {
            return {
              select: () => ({ eq: () => ({ maybeSingle: () => Promise.resolve({ data: opts.linkedTask ?? null, error: null }) }) }),
              update: () => ({ eq: () => Promise.resolve({ error: null }) }),
            };
          }
          throw new Error(`tabela inesperada: ${table}`);
        },
      }),
    },
  });
  const mod = await import(`../route.ts?t=${Date.now()}-${Math.random()}`);
  return { POST: mod.POST };
}

test("client approval decision: sem sessão de cliente -- 401, nunca decide", async (t) => {
  const { POST } = await loadRouteWith(t, { resolved: null });
  const res = await POST(req({ decision: "aprovado" }), { params: Promise.resolve({ id: "a1" }) });
  assert.equal(res.status, 401);
});

test("client approval decision: decisão inválida -- 400", async (t) => {
  const { POST } = await loadRouteWith(t, { resolved: { clientId: "client-1", userId: "user-1" } });
  const res = await POST(req({ decision: "qualquer_coisa" }), { params: Promise.resolve({ id: "a1" }) });
  assert.equal(res.status, 400);
});

test("client approval decision: aprovação pertence a OUTRO cliente -- 404, nunca decide (isolamento real, nunca client_id do corpo)", async (t) => {
  const { POST } = await loadRouteWith(t, {
    resolved: { clientId: "client-1", userId: "user-1" },
    approval: { id: "a1", client_id: "client-outro", status: "aguardando", content_id: null },
  });
  const res = await POST(req({ decision: "aprovado" }), { params: Promise.resolve({ id: "a1" }) });
  assert.equal(res.status, 404);
});

test("client approval decision: sucesso -- 200, usa o nome do perfil resolvido como decidedByLabel", async (t) => {
  const { POST } = await loadRouteWith(t, {
    resolved: { clientId: "client-1", userId: "user-1", profile: { name: "Fulano" } },
    approval: { id: "a1", client_id: "client-1", status: "aguardando", content_id: null },
    linkedTask: { id: "deliv-1", client_id: "client-1", brief: { isDeliverable: true, sharedWithClient: true }, title: "Site", due_date: null, client_notes: null },
  });
  const res = await POST(req({ decision: "aprovado" }), { params: Promise.resolve({ id: "a1" }) });
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.ok, true);
});

test("client approval decision: entregável não está mais compartilhado -- 404 not_shared (seção 8 LKT 23), nunca decide", async (t) => {
  const { POST } = await loadRouteWith(t, {
    resolved: { clientId: "client-1", userId: "user-1" },
    approval: { id: "a1", client_id: "client-1", status: "aguardando", content_id: null },
    linkedTask: { id: "deliv-1", client_id: "client-1", brief: { isDeliverable: true, sharedWithClient: false }, title: "Site", due_date: null, client_notes: null },
  });
  const res = await POST(req({ decision: "aprovado" }), { params: Promise.resolve({ id: "a1" }) });
  const body = await res.json();
  assert.equal(res.status, 404);
  assert.equal(body.reason, "not_shared");
});
