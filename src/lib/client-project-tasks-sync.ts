/**
 * PROMPT LKT 22 (seção 7/8) — ponte entre o que a equipe faz em
 * `operational_tasks` (entregáveis/tarefas internas, LKT18-21) e o que o
 * cliente já conseguia ver em `/client/projeto` (que lê `client_projects`
 * + `client_project_tasks` com `visible_to_client`, confirmado existente
 * e funcional por leitura direta do schema -- NUNCA criado nesta rodada,
 * só agora alimentado pelo lado admin).
 *
 * Decisão: nenhuma tabela nova. `client_project_tasks` já tem exatamente
 * os campos certos (title, description, status, due_date, position,
 * visible_to_client). O id da linha espelho é o MESMO id da
 * operational_task (upsert por id) -- não existe FK entre as duas
 * tabelas, então essa igualdade de id é a única ligação; documentado
 * como limitação, nunca chamado de chave estrangeira.
 *
 * LIMITAÇÃO REAL: isto é um segundo `update`, não uma transação com o
 * update principal de operational_tasks. Se este passo falhar, o
 * entregável fica salvo mas o espelho no portal pode ficar desatualizado
 * até a próxima edição bem-sucedida -- o chamador deve reportar
 * `syncWarning`, nunca esconder a falha.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

const STATUS_TO_CLIENT: Record<string, string> = {
  backlog: "todo",
  briefing: "todo",
  em_producao: "in_progress",
  ajuste: "in_progress",
  revisao_interna: "in_progress",
  aguardando_cliente: "review",
  aprovado: "done",
  agendado: "done",
  publicado: "done",
  concluido: "done",
  cancelado: "archived",
};

function mapStatusForClient(status: string): string {
  return STATUS_TO_CLIENT[status] ?? "todo";
}

function buildClientDescription(clientNotes: string | null, materialUrl: unknown): string | null {
  const parts: string[] = [];
  if (clientNotes?.trim()) parts.push(clientNotes.trim());
  if (typeof materialUrl === "string" && materialUrl.trim()) parts.push(`Material: ${materialUrl.trim()}`);
  return parts.length > 0 ? parts.join("\n\n") : null;
}

export interface DeliverableForSync {
  id: string;
  client_id: string;
  title: string;
  due_date: string | null;
  status: string;
  client_notes: string | null;
  brief: Record<string, unknown> | null;
}

/**
 * PROMPT LKT 24 (seção 8) — `syncWarning` (LKT22) só existe na resposta
 * HTTP do PATCH que o originou; depois de um reload a equipe não tinha
 * nenhuma forma de saber que o espelho ainda estava desatualizado. Esta
 * função recomputa, a partir do estado ATUAL de `operational_tasks`
 * (fonte real), se o espelho em `client_project_tasks` já reflete esse
 * estado -- comparando os MESMOS campos que `syncDeliverableToClientPortal`
 * grava, nunca inventando um critério novo. Chamada a qualquer momento
 * (inclusive depois de reload), nunca só na resposta do PATCH original.
 */
export interface SyncStatusResult {
  ok: true;
  inSync: boolean;
  mirrorExists: boolean;
}

export async function checkDeliverableSyncStatus(
  supabase: SupabaseClient,
  task: DeliverableForSync,
): Promise<SyncStatusResult | { ok: false; message: string }> {
  const brief = task.brief ?? {};
  const isDeliverable = brief.isDeliverable === true;
  const shouldBeShared = isDeliverable && brief.sharedWithClient === true;

  const { data: mirror, error } = await supabase
    .from("client_project_tasks")
    .select("id, title, description, status, due_date, project_id, visible_to_client")
    .eq("id", task.id)
    .maybeSingle();
  if (error && error.code !== "PGRST116") return { ok: false, message: error.message };

  if (!shouldBeShared) {
    // Nunca inserido só para marcar oculto -- ou não existe, ou existe
    // e precisa estar com visible_to_client=false.
    if (!mirror) return { ok: true, inSync: true, mirrorExists: false };
    return { ok: true, inSync: mirror.visible_to_client === false, mirrorExists: true };
  }

  if (!mirror) return { ok: true, inSync: false, mirrorExists: false };

  const expected = {
    title: task.title,
    description: buildClientDescription(task.client_notes, brief.materialUrl),
    status: mapStatusForClient(task.status),
    due_date: task.due_date,
    project_id: (brief.projectId as string | undefined) ?? null,
    visible_to_client: true,
  };
  const inSync = mirror.title === expected.title
    && mirror.description === expected.description
    && mirror.status === expected.status
    && mirror.due_date === expected.due_date
    && mirror.project_id === expected.project_id
    && mirror.visible_to_client === expected.visible_to_client;

  return { ok: true, inSync, mirrorExists: true };
}

export async function syncDeliverableToClientPortal(
  supabase: SupabaseClient,
  task: DeliverableForSync,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const brief = task.brief ?? {};
  const isDeliverable = brief.isDeliverable === true;
  const shared = isDeliverable && brief.sharedWithClient === true;
  const projectId = brief.projectId as string | undefined;

  if (!shared) {
    // Nunca insere uma linha nova só para marcá-la como oculta -- só
    // esconde um espelho que já existia (entregável desmarcado depois
    // de ter sido compartilhado).
    const { error } = await supabase
      .from("client_project_tasks")
      .update({ visible_to_client: false })
      .eq("id", task.id);
    if (error && error.code !== "PGRST116") return { ok: false, message: error.message };
    return { ok: true };
  }

  if (!projectId) {
    return { ok: false, message: "Entregável compartilhado sem projeto vinculado -- não foi possível atualizar o portal." };
  }

  const { error } = await supabase.from("client_project_tasks").upsert(
    {
      id: task.id,
      project_id: projectId,
      client_id: task.client_id,
      title: task.title,
      description: buildClientDescription(task.client_notes, brief.materialUrl),
      status: mapStatusForClient(task.status),
      due_date: task.due_date,
      position: 0,
      visible_to_client: true,
    },
    { onConflict: "id" },
  );
  if (error) return { ok: false, message: error.message };
  return { ok: true };
}
