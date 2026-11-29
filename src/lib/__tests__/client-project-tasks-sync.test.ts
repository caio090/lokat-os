/**
 * Executar com:
 * node --experimental-test-module-mocks --import ./.tmp/preload-ts-loader.mjs --test src/lib/__tests__/client-project-tasks-sync.test.ts
 *
 * PROMPT LKT 24 (seção 8) — `checkDeliverableSyncStatus` recomputa, a
 * qualquer momento (inclusive depois de reload), se o espelho em
 * `client_project_tasks` ainda reflete o estado ATUAL de
 * `operational_tasks` -- sem isso, o aviso de falha de sincronização
 * (LKT22) só existia na resposta HTTP do PATCH que o originou. Também
 * prova que `syncDeliverableToClientPortal` repetido nunca duplica o
 * espelho (upsert pelo mesmo id).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkDeliverableSyncStatus, syncDeliverableToClientPortal, type DeliverableForSync } from "../client-project-tasks-sync.ts";

function fakeDb(opts: {
  mirror?: { id: string; title: string; description: string | null; status: string; due_date: string | null; project_id: string | null; visible_to_client: boolean } | null;
  mirrorError?: unknown;
  upsertError?: unknown;
}) {
  const upsertCalls: Record<string, unknown>[] = [];
  const db = {
    from: (table: string) => {
      if (table !== "client_project_tasks") throw new Error(`tabela inesperada: ${table}`);
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: () => Promise.resolve({ data: opts.mirror ?? null, error: opts.mirrorError ?? null }),
          }),
        }),
        upsert: (payload: Record<string, unknown>) => {
          upsertCalls.push(payload);
          return Promise.resolve({ error: opts.upsertError ?? null });
        },
      };
    },
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { db: db as any, upsertCalls };
}

const sharedDeliverable: DeliverableForSync = {
  id: "deliv-1",
  client_id: "client-1",
  title: "Site novo",
  due_date: "2026-12-01",
  status: "em_producao",
  client_notes: "Ficando ótimo",
  brief: { isDeliverable: true, sharedWithClient: true, projectId: "proj-1" },
};

test("checkDeliverableSyncStatus: entregável compartilhado sem espelho ainda -- inSync=false, mirrorExists=false", async () => {
  const { db } = fakeDb({ mirror: null });
  const result = await checkDeliverableSyncStatus(db, sharedDeliverable);
  assert.equal(result.ok, true);
  if (result.ok) { assert.equal(result.inSync, false); assert.equal(result.mirrorExists, false); }
});

test("checkDeliverableSyncStatus: espelho reflete exatamente o estado atual -- inSync=true", async () => {
  const { db } = fakeDb({
    mirror: {
      id: "deliv-1", title: "Site novo", description: "Ficando ótimo",
      status: "in_progress", due_date: "2026-12-01", project_id: "proj-1", visible_to_client: true,
    },
  });
  const result = await checkDeliverableSyncStatus(db, sharedDeliverable);
  assert.equal(result.ok, true);
  if (result.ok) assert.equal(result.inSync, true);
});

test("checkDeliverableSyncStatus: espelho com status desatualizado -- inSync=false (detecta mesmo depois de reload)", async () => {
  const { db } = fakeDb({
    mirror: {
      id: "deliv-1", title: "Site novo", description: "Ficando ótimo",
      status: "todo", due_date: "2026-12-01", project_id: "proj-1", visible_to_client: true,
    },
  });
  const result = await checkDeliverableSyncStatus(db, sharedDeliverable);
  assert.equal(result.ok, true);
  if (result.ok) assert.equal(result.inSync, false);
});

test("checkDeliverableSyncStatus: compartilhamento retirado mas espelho ainda visível -- inSync=false (retirar compartilhamento falhou em esconder)", async () => {
  const unshared: DeliverableForSync = { ...sharedDeliverable, brief: { isDeliverable: true, sharedWithClient: false } };
  const { db } = fakeDb({
    mirror: { id: "deliv-1", title: "Site novo", description: null, status: "in_progress", due_date: null, project_id: "proj-1", visible_to_client: true },
  });
  const result = await checkDeliverableSyncStatus(db, unshared);
  assert.equal(result.ok, true);
  if (result.ok) assert.equal(result.inSync, false);
});

test("checkDeliverableSyncStatus: compartilhamento retirado e sem espelho nenhum -- inSync=true (nunca insere só pra esconder)", async () => {
  const unshared: DeliverableForSync = { ...sharedDeliverable, brief: { isDeliverable: true, sharedWithClient: false } };
  const { db } = fakeDb({ mirror: null });
  const result = await checkDeliverableSyncStatus(db, unshared);
  assert.equal(result.ok, true);
  if (result.ok) { assert.equal(result.inSync, true); assert.equal(result.mirrorExists, false); }
});

test("checkDeliverableSyncStatus: erro de leitura do espelho -- db_error, nunca 'sincronizado' disfarçado", async () => {
  const { db } = fakeDb({ mirrorError: { code: "500", message: "db down" } });
  const result = await checkDeliverableSyncStatus(db, sharedDeliverable);
  assert.equal(result.ok, false);
});

test("syncDeliverableToClientPortal: chamado duas vezes seguidas -- sempre upsert pelo MESMO id, nunca duplica o espelho", async () => {
  const { db, upsertCalls } = fakeDb({});
  await syncDeliverableToClientPortal(db, sharedDeliverable);
  await syncDeliverableToClientPortal(db, sharedDeliverable);
  assert.equal(upsertCalls.length, 2);
  assert.equal((upsertCalls[0] as { id: string }).id, "deliv-1");
  assert.equal((upsertCalls[1] as { id: string }).id, "deliv-1");
});
