/**
 * Executar com:
 * node --experimental-test-module-mocks --import ./.tmp/preload-ts-loader.mjs --test src/lib/__tests__/operational-tasks-history.test.ts
 *
 * PROMPT LKT 24 (seção 5) — `getApprovalHistoryForDeliverable` é a
 * primeira forma de a EQUIPE consultar a cadeia de solicitações de
 * aprovação de um entregável (até aqui só o cliente via
 * /client/aprovacoes conseguia ver aprovações decididas, e mesmo assim
 * sem noção de "atual" vs "anterior"). A busca é por
 * `metadata->>operationalTaskId` (nunca `previousApprovalId` em cadeia,
 * que quebraria no primeiro registro sem metadata) -- prova: histórico
 * vazio, cadeia com mais de uma solicitação, marcação de atual/anterior,
 * e detecção de material alterado depois da decisão.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { getApprovalHistoryForDeliverable } from "../operational-tasks.ts";

function fakeDb(opts: {
  task?: { id: string; client_id: string; brief: Record<string, unknown> | null; approval_id: string | null } | null;
  rows?: Array<{ id: string; status: string; approval_sent_at: string | null; approved_at: string | null; approved_by: string | null; client_comment: string | null; metadata: Record<string, unknown> | null }>;
  rowsError?: unknown;
}) {
  const db = {
    from: (table: string) => {
      if (table === "operational_tasks") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: () => Promise.resolve({ data: opts.task ?? null, error: null }),
            }),
          }),
        };
      }
      if (table === "approvals") {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                order: () => Promise.resolve({ data: opts.rowsError ? null : (opts.rows ?? []), error: opts.rowsError ?? null }),
              }),
            }),
          }),
        };
      }
      throw new Error(`tabela inesperada: ${table}`);
    },
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return db as any;
}

test("getApprovalHistoryForDeliverable: tarefa de outro cliente -- not_found", async () => {
  const db = fakeDb({ task: { id: "deliv-1", client_id: "client-outro", brief: null, approval_id: null } });
  const result = await getApprovalHistoryForDeliverable(db, "deliv-1", "client-1");
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.reason, "not_found");
});

test("getApprovalHistoryForDeliverable: entregável nunca enviado para aprovação -- histórico vazio, nunca erro", async () => {
  const db = fakeDb({ task: { id: "deliv-1", client_id: "client-1", brief: { isDeliverable: true }, approval_id: null }, rows: [] });
  const result = await getApprovalHistoryForDeliverable(db, "deliv-1", "client-1");
  assert.equal(result.ok, true);
  if (result.ok) assert.deepEqual(result.history, []);
});

test("getApprovalHistoryForDeliverable: erro de leitura -- db_error, nunca histórico vazio disfarçado", async () => {
  const db = fakeDb({ task: { id: "deliv-1", client_id: "client-1", brief: { isDeliverable: true }, approval_id: null }, rowsError: { message: "db down" } });
  const result = await getApprovalHistoryForDeliverable(db, "deliv-1", "client-1");
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.reason, "db_error");
});

test("getApprovalHistoryForDeliverable: cadeia com reenvio -- marca a mais recente como atual, a anterior como anterior", async () => {
  const db = fakeDb({
    task: { id: "deliv-1", client_id: "client-1", brief: { isDeliverable: true, materialUrl: "https://x/v2" }, approval_id: "approval-2" },
    rows: [
      { id: "approval-2", status: "aguardando", approval_sent_at: "2026-11-20T00:00:00Z", approved_at: null, approved_by: null, client_comment: null, metadata: { title: "Site", materialUrl: "https://x/v2", previousApprovalId: "approval-1" } },
      { id: "approval-1", status: "alteracao_solicitada", approval_sent_at: "2026-11-10T00:00:00Z", approved_at: "2026-11-11T00:00:00Z", approved_by: "Cliente X", client_comment: "Trocar a cor", metadata: { title: "Site", materialUrl: "https://x/v1", previousApprovalId: null } },
    ],
  });
  const result = await getApprovalHistoryForDeliverable(db, "deliv-1", "client-1");
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.history.length, 2);
  assert.equal(result.history[0].isCurrent, true);
  assert.equal(result.history[1].isCurrent, false);
  assert.equal(result.history[1].comment, "Trocar a cor");
  assert.equal(result.history[1].decidedBy, "Cliente X");
});

test("getApprovalHistoryForDeliverable: material do entregável mudou depois da decisão -- materialChangedSince=true só na linha decidida com material diferente do atual", async () => {
  const db = fakeDb({
    task: { id: "deliv-1", client_id: "client-1", brief: { isDeliverable: true, materialUrl: "https://x/v2" }, approval_id: null },
    rows: [
      { id: "approval-1", status: "aprovado", approval_sent_at: "2026-11-10T00:00:00Z", approved_at: "2026-11-11T00:00:00Z", approved_by: "Cliente X", client_comment: null, metadata: { title: "Site", materialUrl: "https://x/v1" } },
    ],
  });
  const result = await getApprovalHistoryForDeliverable(db, "deliv-1", "client-1");
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.history[0].materialChangedSince, true);
});

test("getApprovalHistoryForDeliverable: aprovação ainda pendente com o mesmo material -- materialChangedSince=false (decisão ainda não aconteceu)", async () => {
  const db = fakeDb({
    task: { id: "deliv-1", client_id: "client-1", brief: { isDeliverable: true, materialUrl: "https://x/v1" }, approval_id: "approval-1" },
    rows: [
      { id: "approval-1", status: "aguardando", approval_sent_at: "2026-11-10T00:00:00Z", approved_at: null, approved_by: null, client_comment: null, metadata: { title: "Site", materialUrl: "https://x/v1" } },
    ],
  });
  const result = await getApprovalHistoryForDeliverable(db, "deliv-1", "client-1");
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.history[0].materialChangedSince, false);
});
