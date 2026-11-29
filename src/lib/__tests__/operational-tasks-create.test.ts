/**
 * Executar com:
 * node --experimental-test-module-mocks --import ./.tmp/preload-ts-loader.mjs --test src/lib/__tests__/operational-tasks-create.test.ts
 *
 * PROMPT LKT 18 (seção 14/15): createOperationalTask é a primeira função
 * de escrita de src/lib/operational-tasks.ts (até aqui, só leitura) --
 * criada porque "+ Nova tarefa" no kanban apontava pra uma rota que
 * nunca existiu. Prova: validação de título/departamento/tipo/prioridade,
 * erro de banco nunca escondido, e o contexto de origem (seção 14 --
 * "estratégia/decisão -> tarefa") só entra em `brief` quando informado,
 * nunca inventado.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createOperationalTask } from "../operational-tasks.ts";

function fakeDb(opts: { insertResult?: { data: unknown; error: unknown }; assignee?: { id: string; role: string } | null; assigneeError?: unknown }) {
  const insertCalls: Record<string, unknown>[] = [];
  const db = {
    from: (table: string) => {
      if (table === "profiles") {
        return {
          select: () => ({
            eq: () => ({
              is: () => ({
                is: () => ({
                  maybeSingle: () => Promise.resolve({ data: opts.assignee ?? null, error: opts.assigneeError ?? null }),
                }),
              }),
            }),
          }),
        };
      }
      assert.equal(table, "operational_tasks");
      return {
        insert: (payload: Record<string, unknown>) => {
          insertCalls.push(payload);
          return {
            select: () => ({
              single: () => Promise.resolve(opts.insertResult ?? { data: { id: "task-1" }, error: null }),
            }),
          };
        },
      };
    },
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { db: db as any, insertCalls };
}

test("createOperationalTask: título vazio -- validation_error, nunca chega a inserir", async () => {
  const { db, insertCalls } = fakeDb({});
  const result = await createOperationalTask(db, { clientId: "client-1", title: "   ", createdBy: null });
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.reason, "validation_error");
  assert.equal(insertCalls.length, 0);
});

test("createOperationalTask: departamento inválido -- validation_error", async () => {
  const { db } = fakeDb({});
  const result = await createOperationalTask(db, { clientId: "client-1", title: "Fazer algo", department: "marketing_geral_invalido", createdBy: null });
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.reason, "validation_error");
});

test("createOperationalTask: erro de banco no insert -- db_error, nunca escondido", async () => {
  const { db } = fakeDb({ insertResult: { data: null, error: { message: "connection reset" } } });
  const result = await createOperationalTask(db, { clientId: "client-1", title: "Fazer algo", createdBy: "user-1" });
  assert.equal(result.ok, false);
  if (!result.ok) { assert.equal(result.reason, "db_error"); assert.match(result.message ?? "", /connection reset/); }
});

test("createOperationalTask: sucesso sem contexto de origem -- brief fica null (nunca inventa origem/projeto)", async () => {
  const { db, insertCalls } = fakeDb({});
  const result = await createOperationalTask(db, { clientId: "client-1", title: "Fazer algo", createdBy: "user-1" });
  assert.equal(result.ok, true);
  if (result.ok) assert.equal(result.id, "task-1");
  assert.equal(insertCalls[0].brief, null);
  assert.equal(insertCalls[0].status, "backlog");
  assert.equal(insertCalls[0].priority, "media");
});

test("createOperationalTask: sucesso com contexto de projeto/origem (seção 14) -- vai pra brief, nunca pra uma coluna/FK inexistente", async () => {
  const { db, insertCalls } = fakeDb({});
  const result = await createOperationalTask(db, {
    clientId: "client-1", title: "Executar decisão estratégica", createdBy: "user-1",
    origin: "empresa", projectId: "proj-1", projectTitle: "Campanha de lançamento",
  });
  assert.equal(result.ok, true);
  assert.deepEqual(insertCalls[0].brief, { origin: "empresa", projectId: "proj-1", projectTitle: "Campanha de lançamento" });
  assert.equal(insertCalls[0].client_id, "client-1");
});

test("createOperationalTask: entregável (seção 10/11 LKT 19) -- isDeliverable/needsApproval/materialUrl vão pro brief, nunca pra uma tabela nova", async () => {
  const { db, insertCalls } = fakeDb({});
  const result = await createOperationalTask(db, {
    clientId: "client-1", title: "Identidade visual", createdBy: "user-1",
    projectId: "proj-1", projectTitle: "Rebranding",
    isDeliverable: true, needsApproval: true, materialUrl: "https://drive.example.com/pasta",
  });
  assert.equal(result.ok, true);
  assert.deepEqual(insertCalls[0].brief, {
    projectId: "proj-1", projectTitle: "Rebranding",
    isDeliverable: true, needsApproval: true, materialUrl: "https://drive.example.com/pasta",
  });
});

test("createOperationalTask: isDeliverable false/ausente -- nunca aparece no brief (nunca inventa um estado de entregável)", async () => {
  const { db, insertCalls } = fakeDb({});
  const result = await createOperationalTask(db, { clientId: "client-1", title: "Só uma tarefa interna", createdBy: "user-1", needsApproval: true });
  assert.equal(result.ok, true);
  // needsApproval sem isDeliverable não deveria nem ter sentido na UI, mas
  // a função não impõe essa regra de negócio -- só garante que nada vira
  // true por acidente quando o campo não foi marcado.
  assert.equal(insertCalls[0].brief && (insertCalls[0].brief as Record<string, unknown>).isDeliverable, undefined);
});

test("createOperationalTask: responsável (seção 7 LKT 21) -- id que não corresponde a nenhum perfil elegível é recusado, nunca aceito às cegas", async () => {
  const { db, insertCalls } = fakeDb({ assignee: null });
  const result = await createOperationalTask(db, { clientId: "client-1", title: "Fazer algo", createdBy: "user-1", assignedTo: "id-que-nao-existe" });
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.reason, "validation_error");
  assert.equal(insertCalls.length, 0);
});

test("createOperationalTask: responsável com role 'cliente' é recusado (nunca atribui tarefa interna a um cliente)", async () => {
  const { db, insertCalls } = fakeDb({ assignee: { id: "profile-1", role: "cliente" } });
  const result = await createOperationalTask(db, { clientId: "client-1", title: "Fazer algo", createdBy: "user-1", assignedTo: "profile-1" });
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.reason, "validation_error");
  assert.equal(insertCalls.length, 0);
});

test("createOperationalTask: responsável elegível é aceito e persistido", async () => {
  const { db, insertCalls } = fakeDb({ assignee: { id: "profile-1", role: "super_admin" } });
  const result = await createOperationalTask(db, { clientId: "client-1", title: "Fazer algo", createdBy: "user-1", assignedTo: "profile-1" });
  assert.equal(result.ok, true);
  assert.equal(insertCalls[0].assigned_to, "profile-1");
});
