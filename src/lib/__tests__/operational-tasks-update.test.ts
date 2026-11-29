/**
 * Executar com:
 * node --experimental-test-module-mocks --import ./.tmp/preload-ts-loader.mjs --test src/lib/__tests__/operational-tasks-update.test.ts
 *
 * PROMPT LKT 20 (seção 5/7): até aquela rodada, nenhuma tarefa/entregável
 * criado pela interface podia ser editado de novo -- confirmado que não
 * havia PATCH nenhum pra operational_tasks fora do drag-and-drop de
 * status do kanban. Prova: isolamento real (nunca edita uma tarefa de
 * outro cliente, mesmo sabendo o id), merge do brief (nunca descarta
 * origin/projectId já salvos ao editar só o material), e reversão de
 * isDeliverable/needsApproval quando desmarcados.
 *
 * PROMPT LKT 21 (seção 6): status passou a ser editável por aqui também
 * -- mas reaproveitando a MESMA regra de canSendToReview() do kanban
 * (nunca uma segunda máquina de estados). Prova: entregável genérico sem
 * formato entra em "revisao_interna" livre (getRequiredAssetsForTask
 * devolve lista vazia); uma tarefa de conteúdo com formato "feed" sem
 * anexo final é bloqueada com o motivo real; com o anexo certo, passa.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { updateOperationalTask } from "../operational-tasks.ts";

function fakeDb(opts: {
  existing?: { id: string; client_id: string; brief: Record<string, unknown> | null; status?: string; format?: string | null; task_type?: string | null; title?: string; due_date?: string | null; client_notes?: string | null; approval_id?: string | null } | null;
  existingError?: unknown;
  updateError?: unknown;
  attachments?: Array<Record<string, unknown>>;
  attachmentsError?: unknown;
  assignee?: { id: string; role: string } | null;
  /** PROMPT LKT 22 (seção 5) -- alvo do vínculo tarefa→entregável, buscado por id. */
  deliverableTarget?: { id: string; client_id: string; brief: Record<string, unknown> | null } | null;
  clientProjectTasksError?: unknown;
  /** PROMPT LKT 23 (seção 7) -- tarefas do cliente, usadas pra checar se um entregável tem filhos antes de convertê-lo. */
  childRows?: Array<{ id: string; brief: Record<string, unknown> | null }>;
  childRowsError?: unknown;
}) {
  const updateCalls: Record<string, unknown>[] = [];
  const clientProjectTasksCalls: Record<string, unknown>[] = [];
  const db = {
    from: (table: string) => {
      if (table === "operational_attachments") {
        return { select: () => ({ eq: () => Promise.resolve({ data: opts.attachments ?? [], error: opts.attachmentsError ?? null }) }) };
      }
      if (table === "profiles") {
        return { select: () => ({ eq: () => ({ is: () => ({ is: () => ({ maybeSingle: () => Promise.resolve({ data: opts.assignee ?? null, error: null }) }) }) }) }) };
      }
      if (table === "client_project_tasks") {
        return {
          update: (payload: Record<string, unknown>) => {
            clientProjectTasksCalls.push(payload);
            return { eq: () => Promise.resolve({ error: opts.clientProjectTasksError ?? null }) };
          },
          upsert: (payload: Record<string, unknown>) => {
            clientProjectTasksCalls.push(payload);
            return Promise.resolve({ error: opts.clientProjectTasksError ?? null });
          },
        };
      }
      assert.equal(table, "operational_tasks");
      return {
        // Dois selects possíveis por "id": a própria tarefa (`taskId`) e,
        // quando há vínculo de entregável, o alvo (`deliverableId`) --
        // distinguidos pelo valor buscado, nunca pela ordem das chamadas.
        select: () => ({
          eq: (col: string, val: string) => {
            // `.eq("client_id", ...)` sem `.maybeSingle()` -- checagem de
            // filhos vinculados (seção 7), devolve uma lista, nunca uma linha.
            if (col === "client_id") {
              return Promise.resolve({ data: opts.childRows ?? [], error: opts.childRowsError ?? null });
            }
            return {
              maybeSingle: () => {
                if (opts.existing && val === opts.existing.id) return Promise.resolve({ data: opts.existing, error: opts.existingError ?? null });
                if (opts.deliverableTarget && val === opts.deliverableTarget.id) return Promise.resolve({ data: opts.deliverableTarget, error: null });
                if (opts.existingError && !opts.existing) return Promise.resolve({ data: null, error: opts.existingError });
                return Promise.resolve({ data: null, error: null });
              },
            };
          },
        }),
        update: (payload: Record<string, unknown>) => {
          updateCalls.push(payload);
          return { eq: () => Promise.resolve({ error: opts.updateError ?? null }) };
        },
      };
    },
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { db: db as any, updateCalls, clientProjectTasksCalls };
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

test("updateOperationalTask: status inválido -- validation_error, nunca busca a tarefa", async () => {
  const { db, updateCalls } = fakeDb({});
  const result = await updateOperationalTask(db, "task-1", "client-1", { status: "status_que_nao_existe" });
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.reason, "validation_error");
  assert.equal(updateCalls.length, 0);
});

test("updateOperationalTask: entregável genérico sem formato entra em revisao_interna livre (seção 6 -- mesma regra do kanban, sem exigir anexo que não faz sentido pra ele)", async () => {
  const { db, updateCalls } = fakeDb({
    existing: { id: "task-1", client_id: "client-1", brief: { isDeliverable: true }, status: "em_producao", format: null, task_type: null },
    attachments: [],
  });
  const result = await updateOperationalTask(db, "task-1", "client-1", { status: "revisao_interna" });
  assert.equal(result.ok, true);
  assert.equal(updateCalls[0].status, "revisao_interna");
});

test("updateOperationalTask: tarefa de conteúdo com formato 'feed' SEM anexo final -- transition_blocked com o motivo real do kanban", async () => {
  const { db, updateCalls } = fakeDb({
    existing: { id: "task-1", client_id: "client-1", brief: null, status: "em_producao", format: "feed", task_type: "arte" },
    attachments: [],
  });
  const result = await updateOperationalTask(db, "task-1", "client-1", { status: "revisao_interna" });
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.reason, "transition_blocked");
    assert.match(result.message ?? "", /Feed/i);
  }
  assert.equal(updateCalls.length, 0);
});

test("updateOperationalTask: tarefa de conteúdo com formato 'feed' COM anexo final -- passa pra revisao_interna", async () => {
  const { db, updateCalls } = fakeDb({
    existing: { id: "task-1", client_id: "client-1", brief: null, status: "em_producao", format: "feed", task_type: "arte" },
    attachments: [{ task_id: "task-1", attachment_url: "https://drive.example.com/arte.png", is_final_file: true, asset_variant: "feed", page_number: null }],
  });
  const result = await updateOperationalTask(db, "task-1", "client-1", { status: "revisao_interna" });
  assert.equal(result.ok, true);
  assert.equal(updateCalls[0].status, "revisao_interna");
});

test("updateOperationalTask: erro ao buscar anexos na transição pra revisao_interna -- db_error, nunca ignora o erro", async () => {
  const { db } = fakeDb({
    existing: { id: "task-1", client_id: "client-1", brief: null, status: "em_producao", format: "feed", task_type: "arte" },
    attachmentsError: { message: "connection reset" },
  });
  const result = await updateOperationalTask(db, "task-1", "client-1", { status: "revisao_interna" });
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.reason, "db_error");
});

test("updateOperationalTask: responsável inválido (seção 7 LKT 21) -- validation_error, nunca busca/atualiza a tarefa", async () => {
  const { db, updateCalls } = fakeDb({ assignee: null });
  const result = await updateOperationalTask(db, "task-1", "client-1", { assignedTo: "id-que-nao-existe" });
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.reason, "validation_error");
  assert.equal(updateCalls.length, 0);
});

test("updateOperationalTask: mudar pra um status que não é revisao_interna nunca exige anexo (só essa transição é guardada)", async () => {
  const { db, updateCalls } = fakeDb({
    existing: { id: "task-1", client_id: "client-1", brief: null, status: "backlog", format: "feed", task_type: "arte" },
  });
  const result = await updateOperationalTask(db, "task-1", "client-1", { status: "briefing" });
  assert.equal(result.ok, true);
  assert.equal(updateCalls[0].status, "briefing");
});

// ── PROMPT LKT 22 (seção 5/6) -- vínculo tarefa → entregável ───

test("updateOperationalTask: vincula tarefa a entregável real do mesmo cliente/projeto", async () => {
  const { db, updateCalls } = fakeDb({
    existing: { id: "task-1", client_id: "client-1", brief: { projectId: "proj-1" }, status: "backlog" },
    deliverableTarget: { id: "deliv-1", client_id: "client-1", brief: { isDeliverable: true, projectId: "proj-1" } },
  });
  const result = await updateOperationalTask(db, "task-1", "client-1", { deliverableId: "deliv-1" });
  assert.equal(result.ok, true);
  assert.deepEqual(updateCalls[0].brief, { projectId: "proj-1", deliverableId: "deliv-1" });
});

test("updateOperationalTask: recusa vínculo com entregável de OUTRO cliente -- validation_error, nunca atualiza", async () => {
  const { db, updateCalls } = fakeDb({
    existing: { id: "task-1", client_id: "client-1", brief: { projectId: "proj-1" } },
    deliverableTarget: { id: "deliv-1", client_id: "client-outro", brief: { isDeliverable: true, projectId: "proj-1" } },
  });
  const result = await updateOperationalTask(db, "task-1", "client-1", { deliverableId: "deliv-1" });
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.reason, "validation_error");
  assert.equal(updateCalls.length, 0);
});

test("updateOperationalTask: recusa vínculo com entregável de OUTRO projeto -- validation_error", async () => {
  const { db, updateCalls } = fakeDb({
    existing: { id: "task-1", client_id: "client-1", brief: { projectId: "proj-1" } },
    deliverableTarget: { id: "deliv-1", client_id: "client-1", brief: { isDeliverable: true, projectId: "proj-OUTRO" } },
  });
  const result = await updateOperationalTask(db, "task-1", "client-1", { deliverableId: "deliv-1" });
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.reason, "validation_error");
  assert.equal(updateCalls.length, 0);
});

test("updateOperationalTask: recusa vínculo com item que NÃO é entregável -- validation_error", async () => {
  const { db, updateCalls } = fakeDb({
    existing: { id: "task-1", client_id: "client-1", brief: { projectId: "proj-1" } },
    deliverableTarget: { id: "task-2", client_id: "client-1", brief: { projectId: "proj-1" } },
  });
  const result = await updateOperationalTask(db, "task-1", "client-1", { deliverableId: "task-2" });
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.reason, "validation_error");
  assert.equal(updateCalls.length, 0);
});

test("updateOperationalTask: recusa autorreferência (tarefa vinculada a ela mesma) -- validation_error", async () => {
  const { db, updateCalls } = fakeDb({
    existing: { id: "task-1", client_id: "client-1", brief: { projectId: "proj-1" } },
  });
  const result = await updateOperationalTask(db, "task-1", "client-1", { deliverableId: "task-1" });
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.reason, "validation_error");
  assert.equal(updateCalls.length, 0);
});

test("updateOperationalTask: um entregável nunca pode ser vinculado a outro entregável (impede ciclo/cadeia) -- validation_error", async () => {
  const { db, updateCalls } = fakeDb({
    existing: { id: "deliv-A", client_id: "client-1", brief: { isDeliverable: true, projectId: "proj-1" } },
  });
  const result = await updateOperationalTask(db, "deliv-A", "client-1", { deliverableId: "deliv-B" });
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.reason, "validation_error");
  assert.equal(updateCalls.length, 0);
});

test("updateOperationalTask: desvincular (deliverableId: null) remove a chave sem apagar a tarefa", async () => {
  const { db, updateCalls } = fakeDb({
    existing: { id: "task-1", client_id: "client-1", brief: { projectId: "proj-1", deliverableId: "deliv-1" } },
  });
  const result = await updateOperationalTask(db, "task-1", "client-1", { deliverableId: null });
  assert.equal(result.ok, true);
  assert.deepEqual(updateCalls[0].brief, { projectId: "proj-1" });
});

// ── PROMPT LKT 22 (seção 7) -- compartilhamento interno/cliente ──

test("updateOperationalTask: só um entregável pode ser compartilhado -- tarefa comum recusada", async () => {
  const { db, updateCalls } = fakeDb({
    existing: { id: "task-1", client_id: "client-1", brief: null },
  });
  const result = await updateOperationalTask(db, "task-1", "client-1", { sharedWithClient: true });
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.reason, "validation_error");
  assert.equal(updateCalls.length, 0);
});

test("updateOperationalTask: entregável sem projeto não pode ser compartilhado -- validation_error (seção 7)", async () => {
  const { db, updateCalls } = fakeDb({
    existing: { id: "deliv-1", client_id: "client-1", brief: { isDeliverable: true } },
  });
  const result = await updateOperationalTask(db, "deliv-1", "client-1", { sharedWithClient: true });
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.reason, "validation_error");
  assert.equal(updateCalls.length, 0);
});

test("updateOperationalTask: compartilhar entregável válido grava brief E espelha em client_project_tasks (visible_to_client)", async () => {
  const { db, updateCalls, clientProjectTasksCalls } = fakeDb({
    existing: { id: "deliv-1", client_id: "client-1", title: "Site institucional", due_date: "2026-12-01", client_notes: null, brief: { isDeliverable: true, projectId: "proj-1", materialUrl: "https://x.com/site" } },
  });
  const result = await updateOperationalTask(db, "deliv-1", "client-1", { sharedWithClient: true });
  assert.equal(result.ok, true);
  assert.equal((updateCalls[0].brief as Record<string, unknown>).sharedWithClient, true);
  assert.equal(clientProjectTasksCalls.length, 1);
  assert.equal(clientProjectTasksCalls[0].project_id, "proj-1");
  assert.equal(clientProjectTasksCalls[0].visible_to_client, true);
});

test("updateOperationalTask: retirar compartilhamento esconde o espelho (visible_to_client: false), nunca apaga a linha", async () => {
  const { db, clientProjectTasksCalls } = fakeDb({
    existing: { id: "deliv-1", client_id: "client-1", title: "Site", due_date: null, client_notes: null, brief: { isDeliverable: true, projectId: "proj-1", sharedWithClient: true } },
  });
  const result = await updateOperationalTask(db, "deliv-1", "client-1", { sharedWithClient: false });
  assert.equal(result.ok, true);
  assert.equal(clientProjectTasksCalls[0].visible_to_client, false);
});

test("updateOperationalTask: falha ao espelhar no portal nunca desfaz o update principal -- ok:true com syncWarning", async () => {
  const { db, updateCalls } = fakeDb({
    existing: { id: "deliv-1", client_id: "client-1", title: "Site", due_date: null, client_notes: null, brief: { isDeliverable: true, projectId: "proj-1", sharedWithClient: true } },
    clientProjectTasksError: { message: "connection reset" },
  });
  const result = await updateOperationalTask(db, "deliv-1", "client-1", { status: "em_producao" });
  assert.equal(result.ok, true);
  assert.equal(updateCalls.length, 1); // o update principal ACONTECEU
  if (result.ok) assert.match(result.syncWarning ?? "", /connection reset/);
});

test("updateOperationalTask: notas pro cliente vão pra client_notes (coluna real), nunca pro brief/description interno", async () => {
  const { db, updateCalls } = fakeDb({
    existing: { id: "task-1", client_id: "client-1", brief: null },
  });
  const result = await updateOperationalTask(db, "task-1", "client-1", { clientNotes: "Já enviamos a primeira versão." });
  assert.equal(result.ok, true);
  assert.equal(updateCalls[0].client_notes, "Já enviamos a primeira versão.");
  assert.equal("brief" in updateCalls[0], false);
});

// ── PROMPT LKT 23 (seção 7) -- integridade na conversão de entregável ──

test("updateOperationalTask: converter entregável com tarefas vinculadas em tarefa comum -- validation_error, nunca deixa filho órfão", async () => {
  const { db, updateCalls } = fakeDb({
    existing: { id: "deliv-1", client_id: "client-1", brief: { isDeliverable: true, projectId: "proj-1" } },
    childRows: [{ id: "task-A", brief: { deliverableId: "deliv-1", projectId: "proj-1" } }],
  });
  const result = await updateOperationalTask(db, "deliv-1", "client-1", { isDeliverable: false });
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.reason, "validation_error");
  assert.equal(updateCalls.length, 0);
});

test("updateOperationalTask: converter entregável SEM tarefas vinculadas em tarefa comum -- permitido", async () => {
  const { db, updateCalls } = fakeDb({
    existing: { id: "deliv-1", client_id: "client-1", brief: { isDeliverable: true, projectId: "proj-1" } },
    childRows: [{ id: "task-B", brief: { deliverableId: "outro-entregavel" } }],
  });
  const result = await updateOperationalTask(db, "deliv-1", "client-1", { isDeliverable: false });
  assert.equal(result.ok, true);
  // isDeliverable sai, mas projectId (já salvo) nunca é descartado -- merge, não substituição.
  assert.deepEqual(updateCalls[0].brief, { projectId: "proj-1" });
});

test("updateOperationalTask: erro ao checar filhos na conversão -- db_error, nunca ignora e converte mesmo assim", async () => {
  const { db, updateCalls } = fakeDb({
    existing: { id: "deliv-1", client_id: "client-1", brief: { isDeliverable: true, projectId: "proj-1" } },
    childRowsError: { message: "connection reset" },
  });
  const result = await updateOperationalTask(db, "deliv-1", "client-1", { isDeliverable: false });
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.reason, "db_error");
  assert.equal(updateCalls.length, 0);
});

// ── PROMPT LKT 23 (seção 9/10) -- aprovação nunca sobrevive à troca de material/compartilhamento ──

test("updateOperationalTask: trocar o material de um entregável com aprovação ativa desvincula approval_id (nunca reaproveita a decisão antiga pra versão nova)", async () => {
  const { db, updateCalls } = fakeDb({
    existing: { id: "deliv-1", client_id: "client-1", brief: { isDeliverable: true, projectId: "proj-1", materialUrl: "https://x/v1", sharedWithClient: true }, approval_id: "approval-1" },
  });
  const result = await updateOperationalTask(db, "deliv-1", "client-1", { materialUrl: "https://x/v2" });
  assert.equal(result.ok, true);
  if (result.ok) assert.equal(result.approvalDetached, true);
  assert.equal(updateCalls[0].approval_id, null);
});

test("updateOperationalTask: salvar o MESMO material de novo não desvincula a aprovação (nada realmente mudou)", async () => {
  const { db, updateCalls } = fakeDb({
    existing: { id: "deliv-1", client_id: "client-1", brief: { isDeliverable: true, projectId: "proj-1", materialUrl: "https://x/v1" }, approval_id: "approval-1" },
  });
  const result = await updateOperationalTask(db, "deliv-1", "client-1", { materialUrl: "https://x/v1", title: "Site institucional" });
  assert.equal(result.ok, true);
  if (result.ok) assert.equal(result.approvalDetached, false);
  assert.equal("approval_id" in updateCalls[0], false);
});

test("updateOperationalTask: retirar compartilhamento com aprovação ativa também desvincula approval_id (seção 8)", async () => {
  const { db, updateCalls } = fakeDb({
    existing: { id: "deliv-1", client_id: "client-1", brief: { isDeliverable: true, projectId: "proj-1", sharedWithClient: true }, approval_id: "approval-1" },
  });
  const result = await updateOperationalTask(db, "deliv-1", "client-1", { sharedWithClient: false });
  assert.equal(result.ok, true);
  assert.equal(updateCalls[0].approval_id, null);
});
