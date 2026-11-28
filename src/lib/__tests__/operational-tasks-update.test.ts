/**
 * Executar com:
 * node --experimental-test-module-mocks --import ./.tmp/preload-ts-loader.mjs --test src/lib/__tests__/operational-tasks-update.test.ts
 *
 * PROMPT LKT 20 (seção 5/7): até esta rodada, nenhuma tarefa/entregável
 * criado pela interface podia ser editado de novo -- confirmado que não
 * havia PATCH nenhum pra operational_tasks fora do drag-and-drop de
 * status do kanban (esse continua intocado: status não é editável por
 * aqui, de propósito). Prova: isolamento real (nunca edita uma tarefa
 * de outro cliente, mesmo sabendo o id), merge do brief (nunca descarta
 * origin/projectId já salvos ao editar só o material), e reversão de
 * isDeliverable/needsApproval quando desmarcados.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { updateOperationalTask } from "../operational-tasks.ts";

function fakeDb(opts: { existing?: { id: string; client_id: string; brief: Record<string, unknown> | null } | null; existingError?: unknown; updateError?: unknown }) {
  const updateCalls: Record<string, unknown>[] = [];
  const db = {
    from: (table: string) => {
      assert.equal(table, "operational_tasks");
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: () => Promise.resolve({ data: opts.existing ?? null, error: opts.existingError ?? null }),
          }),
        }),
        update: (payload: Record<string, unknown>) => {
          updateCalls.push(payload);
          return { eq: () => Promise.resolve({ error: opts.updateError ?? null }) };
        },
      };
    },
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { db: db as any, updateCalls };
}

test("updateOperationalTask: título vazio -- validation_error, nunca busca nem atualiza", async () => {
  const { db, updateCalls } = fakeDb({});
  const result = await updateOperationalTask(db, "task-1", "client-1", { title: "   " });
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.reason, "validation_error");
  assert.equal(updateCalls.length, 0);
});

test("updateOperationalTask: tarefa pertence a OUTRO cliente -- not_found, nunca atualiza (isolamento real)", async () => {
  const { db, updateCalls } = fakeDb({ existing: { id: "task-1", client_id: "client-outro", brief: null } });
  const result = await updateOperationalTask(db, "task-1", "client-1", { title: "Novo título" });
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.reason, "not_found");
  assert.equal(updateCalls.length, 0);
});

test("updateOperationalTask: tarefa não existe -- not_found", async () => {
  const { db } = fakeDb({ existing: null });
  const result = await updateOperationalTask(db, "task-x", "client-1", { title: "Novo título" });
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.reason, "not_found");
});

test("updateOperationalTask: erro ao buscar a tarefa -- db_error, nunca tratado como not_found disfarçado", async () => {
  const { db } = fakeDb({ existingError: { message: "connection reset" } });
  const result = await updateOperationalTask(db, "task-1", "client-1", { title: "Novo título" });
  assert.equal(result.ok, false);
  if (!result.ok) { assert.equal(result.reason, "db_error"); assert.match(result.message ?? "", /connection reset/); }
});

test("updateOperationalTask: edita material sem apagar origin/projectId já salvos -- merge, nunca substituição", async () => {
  const { db, updateCalls } = fakeDb({
    existing: { id: "task-1", client_id: "client-1", brief: { origin: "empresa", projectId: "proj-1", projectTitle: "Rebranding" } },
  });
  const result = await updateOperationalTask(db, "task-1", "client-1", { materialUrl: "https://drive.example.com/novo" });
  assert.equal(result.ok, true);
  assert.deepEqual(updateCalls[0].brief, {
    origin: "empresa", projectId: "proj-1", projectTitle: "Rebranding", materialUrl: "https://drive.example.com/novo",
  });
});

test("updateOperationalTask: desmarcar isDeliverable/needsApproval remove as chaves do brief (nunca fica 'false' fantasma)", async () => {
  const { db, updateCalls } = fakeDb({
    existing: { id: "task-1", client_id: "client-1", brief: { projectId: "proj-1", isDeliverable: true, needsApproval: true, materialUrl: "https://x" } },
  });
  const result = await updateOperationalTask(db, "task-1", "client-1", { isDeliverable: false, needsApproval: false });
  assert.equal(result.ok, true);
  assert.deepEqual(updateCalls[0].brief, { projectId: "proj-1", materialUrl: "https://x" });
});

test("updateOperationalTask: erro de banco no update -- db_error, nunca finge sucesso", async () => {
  const { db } = fakeDb({ existing: { id: "task-1", client_id: "client-1", brief: null }, updateError: { message: "db down" } });
  const result = await updateOperationalTask(db, "task-1", "client-1", { title: "Novo título" });
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.reason, "db_error");
});

test("updateOperationalTask: nenhum campo informado -- ok sem chamar update (nada a fazer)", async () => {
  const { db, updateCalls } = fakeDb({ existing: { id: "task-1", client_id: "client-1", brief: null } });
  const result = await updateOperationalTask(db, "task-1", "client-1", {});
  assert.equal(result.ok, true);
  assert.equal(updateCalls.length, 0);
});
