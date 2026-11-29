/**
 * Executar com:
 * node --experimental-test-module-mocks --import ./.tmp/preload-ts-loader.mjs --test src/lib/__tests__/operational-tasks-approval.test.ts
 *
 * PROMPT LKT 22 (seção 9) — `brief.needsApproval` (LKT19) sempre foi um
 * indicador, nunca uma aprovação registrada. `sendDeliverableForApproval`
 * e `recordClientApprovalDecision` usam a tabela REAL `approvals`
 * (content_id = null pra entregável genérico, confirmado nullable por
 * consulta direta ao schema) e a FK real `operational_tasks.approval_id`
 * (já existia, nunca usada). Prova: isolamento entre clientes, decisão
 * exige comentário quando pede ajuste, e uma aprovação já decidida nunca
 * pode ser decidida de novo por essa mesma rota.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { sendDeliverableForApproval, recordClientApprovalDecision } from "../operational-tasks.ts";

function fakeDb(opts: {
  task?: { id: string; client_id: string; brief: Record<string, unknown> | null; title: string; approval_id?: string | null } | null;
  priorApproval?: { id: string; status: string } | null;
  insertResult?: { data: { id: string } | null; error: unknown };
  updateTaskError?: unknown;
  approval?: { id: string; client_id: string; status: string; content_id: string | null } | null;
  updateApprovalError?: unknown;
  /** Quando ausente, o update condicional (`.eq("status","aguardando")`) não afeta nenhuma linha -- simula a corrida perdida. */
  approvalUpdateAffectsRow?: boolean;
  linkedTask?: { id: string; client_id: string; brief: Record<string, unknown> | null; title: string; due_date: string | null; client_notes: string | null; approval_id?: string | null } | null;
}) {
  const updateCalls: Record<string, { table: string; payload: Record<string, unknown> }>[] = [];
  const insertCalls: Record<string, unknown>[] = [];
  const db = {
    from: (table: string) => {
      if (table === "operational_tasks") {
        return {
          select: () => ({
            eq: (_col: string, val: string) => ({
              maybeSingle: () => {
                if (opts.task && val === opts.task.id) return Promise.resolve({ data: opts.task, error: null });
                if (opts.linkedTask) return Promise.resolve({ data: opts.linkedTask, error: null });
                return Promise.resolve({ data: null, error: null });
              },
            }),
          }),
          update: (payload: Record<string, unknown>) => {
            insertCalls.push({ table: "operational_tasks.update", ...payload });
            return { eq: () => Promise.resolve({ error: opts.updateTaskError ?? null }) };
          },
        };
      }
      if (table === "approvals") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: () => Promise.resolve({
                data: opts.priorApproval ?? opts.approval ?? null,
                error: null,
              }),
            }),
          }),
          insert: (payload: Record<string, unknown>) => {
            insertCalls.push({ table: "approvals.insert", ...payload });
            return { select: () => ({ single: () => Promise.resolve(opts.insertResult ?? { data: { id: "approval-1" }, error: null }) }) };
          },
          update: (payload: Record<string, unknown>) => {
            updateCalls.push({ table: "approvals.update", payload } as unknown as Record<string, { table: string; payload: Record<string, unknown> }>);
            const affected = opts.approvalUpdateAffectsRow !== false;
            return {
              eq: () => ({
                eq: () => ({
                  select: () => Promise.resolve({
                    data: opts.updateApprovalError ? null : (affected ? [{ id: "approval-updated" }] : []),
                    error: opts.updateApprovalError ?? null,
                  }),
                }),
              }),
            };
          },
        };
      }
      if (table === "client_project_tasks") {
        return {
          update: () => ({ eq: () => Promise.resolve({ error: null }) }),
          upsert: () => Promise.resolve({ error: null }),
        };
      }
      if (table === "content_items") {
        return {
          update: (payload: Record<string, unknown>) => {
            insertCalls.push({ table: "content_items.update", ...payload });
            return { eq: () => Promise.resolve({ error: null }) };
          },
        };
      }
      throw new Error(`tabela inesperada: ${table}`);
    },
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { db: db as any, updateCalls, insertCalls };
}

// ── sendDeliverableForApproval ──────────────────────────────────

test("sendDeliverableForApproval: tarefa de outro cliente -- not_found", async () => {
  const { db } = fakeDb({ task: { id: "deliv-1", client_id: "client-outro", brief: { isDeliverable: true }, title: "Site" } });
  const result = await sendDeliverableForApproval(db, "deliv-1", "client-1");
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.reason, "not_found");
});

test("sendDeliverableForApproval: tarefa comum (não entregável) -- validation_error", async () => {
  const { db } = fakeDb({ task: { id: "task-1", client_id: "client-1", brief: null, title: "Tarefa" } });
  const result = await sendDeliverableForApproval(db, "task-1", "client-1");
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.reason, "validation_error");
});

test("sendDeliverableForApproval: entregável não compartilhado -- validation_error (precisa compartilhar antes)", async () => {
  const { db } = fakeDb({ task: { id: "deliv-1", client_id: "client-1", brief: { isDeliverable: true, materialUrl: "https://x" }, title: "Site" } });
  const result = await sendDeliverableForApproval(db, "deliv-1", "client-1");
  assert.equal(result.ok, false);
  if (!result.ok) { assert.equal(result.reason, "validation_error"); assert.match(result.message ?? "", /Compartilhe/); }
});

test("sendDeliverableForApproval: entregável compartilhado SEM material -- validation_error", async () => {
  const { db } = fakeDb({ task: { id: "deliv-1", client_id: "client-1", brief: { isDeliverable: true, sharedWithClient: true }, title: "Site" } });
  const result = await sendDeliverableForApproval(db, "deliv-1", "client-1");
  assert.equal(result.ok, false);
  if (!result.ok) { assert.equal(result.reason, "validation_error"); assert.match(result.message ?? "", /material/); }
});

test("sendDeliverableForApproval: já existe aprovação pendente -- validation_error, nunca duplica", async () => {
  const { db, insertCalls } = fakeDb({
    task: { id: "deliv-1", client_id: "client-1", brief: { isDeliverable: true, sharedWithClient: true, materialUrl: "https://x" }, title: "Site", approval_id: "approval-0" },
    priorApproval: { id: "approval-0", status: "aguardando" },
  });
  const result = await sendDeliverableForApproval(db, "deliv-1", "client-1");
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.reason, "validation_error");
  assert.equal(insertCalls.filter((c) => (c as unknown as { table: string }).table === "approvals.insert").length, 0);
});

test("sendDeliverableForApproval: reenvio depois de decidida -- cria NOVA aprovação referenciando a anterior em metadata.previousApprovalId (histórico, seção 9)", async () => {
  const { db, insertCalls } = fakeDb({
    task: { id: "deliv-1", client_id: "client-1", brief: { isDeliverable: true, sharedWithClient: true, materialUrl: "https://x/v2" }, title: "Site", approval_id: "approval-0" },
    priorApproval: { id: "approval-0", status: "alteracao_solicitada" },
  });
  const result = await sendDeliverableForApproval(db, "deliv-1", "client-1");
  assert.equal(result.ok, true);
  const insertCall = insertCalls.find((c) => (c as unknown as { table: string }).table === "approvals.insert") as unknown as { metadata: { previousApprovalId: string | null } };
  assert.equal(insertCall.metadata.previousApprovalId, "approval-0");
});

test("sendDeliverableForApproval: sucesso -- cria approvals(content_id=null) e seta approval_id + status aguardando_cliente", async () => {
  const { db, insertCalls } = fakeDb({
    task: { id: "deliv-1", client_id: "client-1", brief: { isDeliverable: true, sharedWithClient: true, materialUrl: "https://x" }, title: "Site" },
  });
  const result = await sendDeliverableForApproval(db, "deliv-1", "client-1");
  assert.equal(result.ok, true);
  if (result.ok) assert.equal(result.approvalId, "approval-1");
  const insertCall = insertCalls.find((c) => (c as unknown as { table: string }).table === "approvals.insert") as unknown as { content_id: null; client_id: string; status: string };
  assert.equal(insertCall.content_id, null);
  assert.equal(insertCall.status, "aguardando");
  const taskUpdate = insertCalls.find((c) => (c as unknown as { table: string }).table === "operational_tasks.update") as unknown as { approval_id: string; status: string };
  assert.equal(taskUpdate.approval_id, "approval-1");
  assert.equal(taskUpdate.status, "aguardando_cliente");
});

// ── recordClientApprovalDecision ────────────────────────────────

test("recordClientApprovalDecision: ajuste solicitado sem comentário -- validation_error", async () => {
  const { db } = fakeDb({});
  const result = await recordClientApprovalDecision(db, { approvalId: "a1", clientId: "client-1", decision: "alteracao_solicitada", comment: "", decidedByLabel: "Fulano" });
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.reason, "validation_error");
});

test("recordClientApprovalDecision: aprovação de OUTRO cliente -- not_found, nunca decide (isolamento real)", async () => {
  const { db, updateCalls } = fakeDb({ approval: { id: "a1", client_id: "client-outro", status: "aguardando", content_id: null } });
  const result = await recordClientApprovalDecision(db, { approvalId: "a1", clientId: "client-1", decision: "aprovado", decidedByLabel: "Fulano" });
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.reason, "not_found");
  assert.equal(updateCalls.length, 0);
});

test("recordClientApprovalDecision: aprovação já decidida -- already_decided, nunca redecide por essa rota", async () => {
  const { db, updateCalls } = fakeDb({ approval: { id: "a1", client_id: "client-1", status: "aprovado", content_id: null } });
  const result = await recordClientApprovalDecision(db, { approvalId: "a1", clientId: "client-1", decision: "alteracao_solicitada", comment: "oi", decidedByLabel: "Fulano" });
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.reason, "already_decided");
  assert.equal(updateCalls.length, 0);
});

test("recordClientApprovalDecision: aprova entregável genérico -- grava decisão E atualiza status da tarefa vinculada pra 'aprovado'", async () => {
  const { db, updateCalls, insertCalls } = fakeDb({
    approval: { id: "a1", client_id: "client-1", status: "aguardando", content_id: null },
    linkedTask: { id: "deliv-1", client_id: "client-1", brief: { isDeliverable: true, sharedWithClient: true }, title: "Site", due_date: null, client_notes: null, approval_id: "a1" },
  });
  const result = await recordClientApprovalDecision(db, { approvalId: "a1", clientId: "client-1", decision: "aprovado", decidedByLabel: "Fulano" });
  assert.equal(result.ok, true);
  const approvalUpdate = updateCalls[0] as unknown as { payload: Record<string, unknown> };
  assert.equal(approvalUpdate.payload.status, "aprovado");
  assert.equal(approvalUpdate.payload.approved_by, "Fulano");
  const taskUpdate = insertCalls.find((c) => (c as unknown as { table: string }).table === "operational_tasks.update") as unknown as { status: string };
  assert.equal(taskUpdate.status, "aprovado");
});

test("recordClientApprovalDecision: pede ajuste -- grava client_comment E move a tarefa pra 'ajuste'", async () => {
  const { db, updateCalls, insertCalls } = fakeDb({
    approval: { id: "a1", client_id: "client-1", status: "aguardando", content_id: null },
    linkedTask: { id: "deliv-1", client_id: "client-1", brief: { isDeliverable: true, sharedWithClient: true }, title: "Site", due_date: null, client_notes: null, approval_id: "a1" },
  });
  const result = await recordClientApprovalDecision(db, { approvalId: "a1", clientId: "client-1", decision: "alteracao_solicitada", comment: "Trocar a cor do botão", decidedByLabel: "Fulano" });
  assert.equal(result.ok, true);
  const approvalUpdate = updateCalls[0] as unknown as { payload: Record<string, unknown> };
  assert.equal(approvalUpdate.payload.client_comment, "Trocar a cor do botão");
  const taskUpdate = insertCalls.find((c) => (c as unknown as { table: string }).table === "operational_tasks.update") as unknown as { status: string };
  assert.equal(taskUpdate.status, "ajuste");
});

test("recordClientApprovalDecision: aprovação de content_items (fluxo antigo) atualiza content_items.status, nunca operational_tasks", async () => {
  const { db, insertCalls } = fakeDb({
    approval: { id: "a1", client_id: "client-1", status: "aguardando", content_id: "content-1" },
  });
  const result = await recordClientApprovalDecision(db, { approvalId: "a1", clientId: "client-1", decision: "aprovado", decidedByLabel: "Fulano" });
  assert.equal(result.ok, true);
  assert.equal(insertCalls.filter((c) => (c as unknown as { table: string }).table === "operational_tasks.update").length, 0);
});

// ── PROMPT LKT 23 (seção 8/9) -- retirada de compartilhamento e corrida ──

test("recordClientApprovalDecision: entregável desvinculado/sem compartilhamento -- not_shared, nunca decide (seção 8)", async () => {
  const { db, updateCalls } = fakeDb({
    approval: { id: "a1", client_id: "client-1", status: "aguardando", content_id: null },
    linkedTask: { id: "deliv-1", client_id: "client-1", brief: { isDeliverable: true, sharedWithClient: false }, title: "Site", due_date: null, client_notes: null, approval_id: "a1" },
  });
  const result = await recordClientApprovalDecision(db, { approvalId: "a1", clientId: "client-1", decision: "aprovado", decidedByLabel: "Fulano" });
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.reason, "not_shared");
  assert.equal(updateCalls.length, 0);
});

test("recordClientApprovalDecision: nenhuma tarefa aponta mais pra essa aprovação (desvinculada) -- not_shared", async () => {
  const { db } = fakeDb({
    approval: { id: "a1", client_id: "client-1", status: "aguardando", content_id: null },
    linkedTask: null,
  });
  const result = await recordClientApprovalDecision(db, { approvalId: "a1", clientId: "client-1", decision: "aprovado", decidedByLabel: "Fulano" });
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.reason, "not_shared");
});

test("recordClientApprovalDecision: corrida -- update condicional não afeta nenhuma linha (segunda requisição) -- already_decided, nunca atualiza a tarefa (seção 9)", async () => {
  const { db, insertCalls } = fakeDb({
    approval: { id: "a1", client_id: "client-1", status: "aguardando", content_id: null },
    linkedTask: { id: "deliv-1", client_id: "client-1", brief: { isDeliverable: true, sharedWithClient: true }, title: "Site", due_date: null, client_notes: null, approval_id: "a1" },
    approvalUpdateAffectsRow: false,
  });
  const result = await recordClientApprovalDecision(db, { approvalId: "a1", clientId: "client-1", decision: "aprovado", decidedByLabel: "Fulano" });
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.reason, "already_decided");
  assert.equal(insertCalls.filter((c) => (c as unknown as { table: string }).table === "operational_tasks.update").length, 0);
});
