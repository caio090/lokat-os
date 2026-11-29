/**
 * Central helper for operational task fetching.
 * ALL operacional pages must use these functions — do not duplicate query logic.
 *
 * Key fix: use "profiles!assigned_to(name)" instead of "profiles(name)" to
 * resolve the ambiguous FK (operational_tasks has two FKs to profiles:
 * assigned_to AND created_by — PostgREST errors without the explicit hint).
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { DbOperationalTask } from "@/lib/supabase/types";
import { ROLE_DEPARTMENT_FILTER, formatRoleDisplay } from "@/lib/access-control";
import { canSendToReview, type TaskAttachment } from "@/lib/op-flow-rules";
import { syncDeliverableToClientPortal } from "@/lib/client-project-tasks-sync";

// ── User context ──────────────────────────────────────────────

export interface OpUserCtx {
  userId:      string;
  primaryRole: string;
  extraRoles:  string[];
  allRoles:    string[];
  roleDisplay: string;
}

// ── Status normalization ──────────────────────────────────────

const LEGACY_STATUS_MAP: Record<string, string> = {
  draft:       "briefing",
  pending:     "briefing",
  in_progress: "em_producao",
  review:      "revisao_interna",
  done:        "concluido",
};

export function normalizeStatus(s: string): string {
  return LEGACY_STATUS_MAP[s] ?? s;
}

// ── Status labels (canonical) ─────────────────────────────────

export const STATUS_LABELS: Record<string, string> = {
  backlog:           "Backlog",
  briefing:          "Briefing",
  em_producao:       "Em Produção",
  revisao_interna:   "Revisão Interna",
  ajuste:            "Ajustes",
  aguardando_cliente:"Aguardando Cliente",
  aprovado:          "Aprovado",
  agendado:          "Agendado",
  publicado:         "Publicado",
  concluido:         "Concluído",
  cancelado:         "Cancelado",
};

export const ACTIVE_STATUS_EXCLUDE = '("concluido","cancelado","publicado")';

// ── Fetch user context ────────────────────────────────────────

export async function getOpUserCtx(supabase: SupabaseClient): Promise<OpUserCtx | null> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  const primaryRole = profile?.role ?? "operacional";

  let extraRoles: string[] = [];
  try {
    const { data: rolesData } = await supabase
      .from("profile_roles")
      .select("role")
      .eq("user_id", user.id);
    extraRoles = (rolesData ?? [])
      .map((r: { role: string }) => r.role)
      .filter((r: string) => r !== primaryRole);
  } catch {}

  return {
    userId:      user.id,
    primaryRole,
    extraRoles,
    allRoles:    [primaryRole, ...extraRoles],
    roleDisplay: formatRoleDisplay(primaryRole, extraRoles),
  };
}

// ── Build PostgREST OR filter ─────────────────────────────────

export function buildOpOrFilter(ctx: OpUserCtx): string[] {
  const conds: string[] = [`assigned_to.eq.${ctx.userId}`];
  for (const role of ctx.allRoles) {
    if (role === "admin") break;
    conds.push(`assigned_role.eq.${role}`);
    for (const dept of (ROLE_DEPARTMENT_FILTER[role] ?? [])) {
      conds.push(`department.eq.${dept}`);
    }
  }
  return conds;
}

// ── Main fetch function ───────────────────────────────────────

export async function fetchOpTasks(
  supabase: SupabaseClient,
  ctx: OpUserCtx,
  opts: {
    includeDone?:  boolean;
    statusFilter?: string | null;
    limit?:        number;
    orderBy?:      "due_date" | "created_at";
  } = {},
): Promise<DbOperationalTask[]> {
  const {
    includeDone  = false,
    statusFilter = null,
    limit        = 200,
    orderBy      = "due_date",
  } = opts;

  // IMPORTANT: "profiles!assigned_to" resolves the FK ambiguity.
  // Without this hint PostgREST throws an error and data = null.
  let q = supabase
    .from("operational_tasks")
    .select("*, clients(company_name), profiles!assigned_to(name)")
    .order(orderBy, { ascending: true, nullsFirst: false })
    .limit(limit);

  if (!includeDone)  q = q.not("status", "in", ACTIVE_STATUS_EXCLUDE);
  if (statusFilter)  q = q.eq("status", statusFilter);

  if (ctx.primaryRole !== "admin") {
    q = q.or(buildOpOrFilter(ctx).join(","));
  }

  if (process.env.NODE_ENV === "development") {
    console.log("[op-tasks] userId:", ctx.userId);
    console.log("[op-tasks] roles:", ctx.allRoles.join(" + "));
    console.log("[op-tasks] filter:", ctx.primaryRole === "admin"
      ? "admin → all tasks"
      : buildOpOrFilter(ctx).join(","),
    );
  }

  const { data, error } = await q;

  if (process.env.NODE_ENV === "development") {
    if (error) console.error("[op-tasks] ERROR:", error.code, "-", error.message);
    else       console.log("[op-tasks] tasks returned:", data?.length ?? 0);
  }

  if (error || !data) return [];

  return data.map((t) => ({
    ...t,
    status: normalizeStatus(t.status),
  })) as DbOperationalTask[];
}

// ── Criação (PROMPT LKT 18, seção 14/15) ───────────────────────
//
// "+ Nova tarefa" no kanban (/admin/operacional/kanban) sempre
// apontou para /admin/operacional/tarefas/nova -- rota que nunca
// existiu (404 real, confirmado por `find` no código). Não havia
// NENHUM jeito de criar uma operational_task pela interface; o
// kanban só lê e arrasta status de tarefas já existentes. Esta é a
// primeira função de escrita deste arquivo (até aqui, só leitura).
//
// `brief` carrega o contexto de origem quando a tarefa nasce de uma
// decisão/projeto/campanha (seção 14) -- nunca inventa uma coluna ou
// tabela nova pra isso: company_decisions depende da migration 99,
// ainda não aplicada (confirmado por consulta direta em 2026-11-28),
// então a ligação "decisão -> tarefa" só pode levar o contexto como
// dado solto em brief.origin/brief.projectId/brief.projectTitle --
// nunca finge ser uma FK real.

export const TASK_DEPARTMENTS = ["design", "video", "roteiro", "social_media", "trafego", "atendimento", "estrategia", "financeiro", "geral"] as const;
export const TASK_TYPES = ["arte", "video", "roteiro", "legenda", "planejamento", "trafego", "publicacao", "revisao", "ajuste", "outro"] as const;
export const TASK_PRIORITIES = ["baixa", "media", "alta", "urgente"] as const;

export interface CreateOperationalTaskInput {
  clientId: string;
  title: string;
  description?: string | null;
  department?: string | null;
  taskType?: string | null;
  priority?: string | null;
  assignedTo?: string | null;
  dueDate?: string | null;
  createdBy: string | null;
  /** Contexto de origem (seção 14) -- nunca uma FK real, ver nota acima. */
  origin?: string | null;
  projectId?: string | null;
  projectTitle?: string | null;
  /**
   * PROMPT LKT 19 (seção 10/11): "entregável" não ganhou tabela nova --
   * content_items+approvals já são o entregável real da frente de
   * conteúdo (confirmado lendo o schema); para as demais frentes
   * (site, estratégia, identidade visual etc.) não existe nenhuma
   * entidade equivalente, e content_items é fechado demais (caption,
   * script, canal de agendamento) pra representar qualquer uma delas
   * sem inventar sentido pros campos. Reaproveitar operational_tasks
   * (já tem título, cliente, responsável, prazo, status rico,
   * prioridade -- tudo que a seção 10 pede) marcado com
   * `brief.isDeliverable` é a opção que não cria estrutura paralela
   * nem depende de uma migration nova (recusada do mesmo jeito que
   * 99/100/101/107 já foram). `needsApproval`/`materialUrl` ficam no
   * mesmo `brief` -- aprovação REAL (tabela `approvals`) continua só
   * para content_items (FK fixa em content_id, confirmado no schema).
   */
  isDeliverable?: boolean;
  needsApproval?: boolean;
  materialUrl?: string | null;
  /**
   * PROMPT LKT 22 (seção 5) — vínculo tarefa → entregável. Mesma decisão
   * de LKT19 (sem coluna/FK nova): o id do entregável-pai vai em
   * `brief.deliverableId`, validado no servidor (ver assertValidDeliverableLink).
   * Nunca uma FK real -- a integridade é garantida só pelas validações
   * abaixo, documentada como limitação (ver nota na função).
   */
  deliverableId?: string | null;
}

export type CreateOperationalTaskResult =
  | { ok: true; id: string }
  | { ok: false; reason: "validation_error" | "db_error"; message?: string };

/**
 * PROMPT LKT 21 (seção 7) — "assigned_to já era aceito pelo backend" não
 * é a mesma coisa que "qualquer id enviado é um responsável válido".
 * Confere que o id corresponde a um perfil real, não-cliente, não
 * arquivado/excluído -- a mesma regra de elegibilidade que
 * /api/admin/clients/[id]/team usa pra listar quem PODE aparecer.
 */
async function assertEligibleAssignee(
  supabase: SupabaseClient,
  assignedTo: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const { data, error } = await supabase
    .from("profiles")
    .select("id, role")
    .eq("id", assignedTo)
    .is("deleted_at", null)
    .is("archived_at", null)
    .maybeSingle();
  if (error) return { ok: false, message: error.message };
  if (!data || data.role === "cliente") {
    return { ok: false, message: "Responsável inválido ou sem permissão para executar tarefas." };
  }
  return { ok: true };
}

/**
 * PROMPT LKT 22 (seção 5/6) — valida o vínculo tarefa → entregável antes
 * de gravar em `brief.deliverableId`. Nunca uma FK real (brief é jsonb):
 * a integridade fica inteiramente a cargo destas checagens, repetidas em
 * toda escrita (create/update) -- não há constraint de banco cobrindo
 * isso, limitação documentada no relatório.
 *
 * Garante: o entregável existe, pertence ao MESMO cliente, pertence ao
 * MESMO projeto (quando a tarefa já tem um) e é de fato um entregável
 * (`brief.isDeliverable === true`). Ciclo é impedido estruturalmente: só
 * uma tarefa SEM `isDeliverable` pode receber `deliverableId` (checado
 * pelo chamador antes de chegar aqui) -- um entregável nunca aponta pra
 * outro, então a cadeia tem no máximo 2 níveis e nunca fecha em ciclo.
 */
async function assertValidDeliverableLink(
  supabase: SupabaseClient,
  opts: { deliverableId: string; clientId: string; projectId: string | null; selfTaskId?: string },
): Promise<{ ok: true } | { ok: false; message: string }> {
  if (opts.selfTaskId && opts.deliverableId === opts.selfTaskId) {
    return { ok: false, message: "Uma tarefa não pode estar vinculada a ela mesma." };
  }
  const { data, error } = await supabase
    .from("operational_tasks")
    .select("id, client_id, brief")
    .eq("id", opts.deliverableId)
    .maybeSingle();
  if (error) return { ok: false, message: error.message };
  if (!data || data.client_id !== opts.clientId) {
    return { ok: false, message: "Entregável não encontrado para este cliente." };
  }
  const targetBrief = (data.brief as Record<string, unknown> | null) ?? null;
  if (targetBrief?.isDeliverable !== true) {
    return { ok: false, message: "O item escolhido não é um entregável." };
  }
  if (opts.projectId && targetBrief?.projectId !== opts.projectId) {
    return { ok: false, message: "O entregável pertence a outro projeto." };
  }
  return { ok: true };
}

export async function createOperationalTask(
  supabase: SupabaseClient,
  input: CreateOperationalTaskInput,
): Promise<CreateOperationalTaskResult> {
  if (!input.title.trim()) return { ok: false, reason: "validation_error", message: "Título é obrigatório." };
  if (input.department && !(TASK_DEPARTMENTS as readonly string[]).includes(input.department)) {
    return { ok: false, reason: "validation_error", message: "Departamento inválido." };
  }
  if (input.taskType && !(TASK_TYPES as readonly string[]).includes(input.taskType)) {
    return { ok: false, reason: "validation_error", message: "Tipo de tarefa inválido." };
  }
  if (input.priority && !(TASK_PRIORITIES as readonly string[]).includes(input.priority)) {
    return { ok: false, reason: "validation_error", message: "Prioridade inválida." };
  }
  if (input.assignedTo) {
    const check = await assertEligibleAssignee(supabase, input.assignedTo);
    if (!check.ok) return { ok: false, reason: "validation_error", message: check.message };
  }
  if (input.deliverableId) {
    if (input.isDeliverable) {
      return { ok: false, reason: "validation_error", message: "Um entregável não pode estar vinculado a outro entregável." };
    }
    const check = await assertValidDeliverableLink(supabase, {
      deliverableId: input.deliverableId,
      clientId: input.clientId,
      projectId: input.projectId ?? null,
    });
    if (!check.ok) return { ok: false, reason: "validation_error", message: check.message };
  }

  const brief: Record<string, unknown> = {};
  if (input.origin) brief.origin = input.origin;
  if (input.projectId) brief.projectId = input.projectId;
  if (input.projectTitle) brief.projectTitle = input.projectTitle;
  if (input.isDeliverable) brief.isDeliverable = true;
  if (input.needsApproval) brief.needsApproval = true;
  if (input.materialUrl?.trim()) brief.materialUrl = input.materialUrl.trim();
  if (input.deliverableId) brief.deliverableId = input.deliverableId;

  const { data, error } = await supabase
    .from("operational_tasks")
    .insert({
      client_id: input.clientId,
      title: input.title.trim(),
      description: input.description?.trim() || null,
      department: input.department ?? null,
      task_type: input.taskType ?? null,
      priority: input.priority ?? "media",
      assigned_to: input.assignedTo ?? null,
      due_date: input.dueDate ?? null,
      created_by: input.createdBy,
      status: "backlog",
      brief: Object.keys(brief).length > 0 ? brief : null,
    })
    .select("id")
    .single();

  if (error || !data) {
    return { ok: false, reason: "db_error", message: error?.message ?? "Não foi possível criar a tarefa agora." };
  }
  return { ok: true, id: data.id as string };
}

// ── Edição (PROMPT LKT 20, seção 5/7) ──────────────────────────
//
// Até aqui só dava pra criar uma tarefa/entregável, nunca editar depois
// (confirmado lendo o kanban inteiro: só existe drag-and-drop de status
// e checklist local -- nenhum PATCH de título/descrição/prazo/material).
// Mudança de `status` fica de fora de propósito: o kanban já tem uma
// máquina de estado própria para isso (STATUS_ORDER + canSendToReview em
// src/lib/op-flow-rules.ts), fechada no formato/variante de conteúdo
// (feed/stories/reels/carrossel) -- forçar um entregável genérico (ex.:
// "Identidade visual") por essa mesma porta exigiria campos que não
// fazem sentido pra ele. Editar aqui NUNCA sobrescreve esse fluxo: quem
// quiser mudar o status continua indo pro kanban.

/**
 * PROMPT LKT 21 (seção 6): os mesmos 10 status reais de operational_tasks
 * (STATUS_LABELS acima) -- nenhum nome novo inventado. A única regra de
 * negócio replicada aqui é a que já existe em canSendToReview() (seção
 * 6, item 4): entrar em "revisao_interna" exige os anexos obrigatórios
 * do formato/task_type, quando ele tiver um definido. Para um entregável
 * genérico sem formato (ex.: "Identidade visual"), getRequiredAssetsForTask
 * devolve lista vazia e a transição passa livre -- mesma regra, mesmo
 * comportamento do kanban, nunca uma segunda máquina de estados.
 */
export const TASK_STATUSES = Object.keys(STATUS_LABELS);

export interface UpdateOperationalTaskInput {
  title?: string;
  description?: string | null;
  priority?: string | null;
  dueDate?: string | null;
  assignedTo?: string | null;
  needsApproval?: boolean;
  materialUrl?: string | null;
  isDeliverable?: boolean;
  status?: string;
  /** PROMPT LKT 22 (seção 5) — null desvincula sem apagar a tarefa. */
  deliverableId?: string | null;
  /**
   * PROMPT LKT 22 (seção 7) — só um entregável (`isDeliverable === true`,
   * já salvo ou sendo setado nesta mesma chamada) pode ser compartilhado.
   * Confirmado por padrão conservador (seção 7): nasce `false`/ausente.
   */
  sharedWithClient?: boolean;
  /**
   * Texto visível ao cliente -- coluna REAL `client_notes` (já existia
   * no schema, nunca usada pelo código até aqui; confirmado por consulta
   * direta ao banco). Nunca confundir com `description`/`internal_notes`,
   * que são só da equipe.
   */
  clientNotes?: string | null;
}

export type UpdateOperationalTaskResult =
  | { ok: true; syncWarning?: string; approvalDetached?: boolean }
  | { ok: false; reason: "validation_error" | "not_found" | "db_error" | "transition_blocked"; message?: string };

/**
 * `expectedClientId` é obrigatório -- nunca um update "achando" a tarefa
 * só pelo id. Isolamento real (seção 17): a tarefa só é alterada se já
 * pertencer ao client_id resolvido pela autorização, nunca a um id vindo
 * cru do corpo/URL da requisição.
 */
export async function updateOperationalTask(
  supabase: SupabaseClient,
  taskId: string,
  expectedClientId: string,
  input: UpdateOperationalTaskInput,
): Promise<UpdateOperationalTaskResult> {
  if (input.title !== undefined && !input.title.trim()) {
    return { ok: false, reason: "validation_error", message: "Título não pode ficar vazio." };
  }
  if (input.priority && !(TASK_PRIORITIES as readonly string[]).includes(input.priority)) {
    return { ok: false, reason: "validation_error", message: "Prioridade inválida." };
  }
  if (input.status !== undefined && !TASK_STATUSES.includes(input.status)) {
    return { ok: false, reason: "validation_error", message: "Status inválido." };
  }
  if (input.assignedTo) {
    const check = await assertEligibleAssignee(supabase, input.assignedTo);
    if (!check.ok) return { ok: false, reason: "validation_error", message: check.message };
  }

  const { data: existing, error: fetchError } = await supabase
    .from("operational_tasks")
    .select("id, client_id, brief, status, format, task_type, title, due_date, client_notes, approval_id")
    .eq("id", taskId)
    .maybeSingle();

  if (fetchError) return { ok: false, reason: "db_error", message: fetchError.message };
  if (!existing || existing.client_id !== expectedClientId) {
    return { ok: false, reason: "not_found", message: "Tarefa não encontrada para este cliente." };
  }

  const existingBrief = (existing.brief as Record<string, unknown> | null) ?? {};
  const effectiveIsDeliverable = input.isDeliverable !== undefined ? input.isDeliverable : existingBrief.isDeliverable === true;

  // PROMPT LKT 23 (seção 7) — converter um entregável em tarefa comum
  // (isDeliverable: true -> false/ausente) enquanto ele ainda tem
  // tarefas vinculadas (brief.deliverableId apontando pra ele) deixava
  // essas tarefas "órfãs": nunca apareciam nem em "tarefas
  // independentes" nem em entregável nenhum na tela do projeto
  // (confirmado lendo _tasks-panel.tsx -- o agrupamento só renderiza
  // filhos de IDs presentes em `deliverables`). Bloqueado aqui, nunca
  // silenciosamente escondido.
  if (existingBrief.isDeliverable === true && input.isDeliverable === false) {
    const { data: childRows, error: childError } = await supabase
      .from("operational_tasks")
      .select("id, brief")
      .eq("client_id", expectedClientId);
    if (childError) return { ok: false, reason: "db_error", message: childError.message };
    const hasChildren = (childRows ?? []).some((r) => (r.brief as Record<string, unknown> | null)?.deliverableId === taskId);
    if (hasChildren) {
      return { ok: false, reason: "validation_error", message: "Este entregável tem tarefas vinculadas -- desvincule-as antes de convertê-lo em tarefa comum." };
    }
  }

  if (input.deliverableId) {
    if (effectiveIsDeliverable) {
      return { ok: false, reason: "validation_error", message: "Um entregável não pode estar vinculado a outro entregável." };
    }
    const check = await assertValidDeliverableLink(supabase, {
      deliverableId: input.deliverableId,
      clientId: expectedClientId,
      projectId: (existingBrief.projectId as string | undefined) ?? null,
      selfTaskId: taskId,
    });
    if (!check.ok) return { ok: false, reason: "validation_error", message: check.message };
  }
  if (input.sharedWithClient !== undefined) {
    if (input.sharedWithClient && !effectiveIsDeliverable) {
      return { ok: false, reason: "validation_error", message: "Só um entregável pode ser compartilhado com o cliente." };
    }
    if (input.sharedWithClient && !existingBrief.projectId) {
      return { ok: false, reason: "validation_error", message: "Entregável precisa estar vinculado a um projeto para ser compartilhado." };
    }
  }

  // PROMPT LKT 23 (seção 9/10) — uma aprovação já decidida (ou ainda
  // pendente) nunca pode continuar valendo pra uma versão diferente do
  // material, nem continuar acessível ao cliente depois que a equipe
  // retira o compartilhamento. `approvals` não tem um estado de
  // "cancelada" (CHECK só permite aguardando/aprovado/
  // alteracao_solicitada/reprovado -- nunca forçamos um desses valores
  // pra simular cancelamento, isso mentiria sobre quem decidiu). A
  // correção possível sem migration: desvincular o approval_id da
  // tarefa (a linha em `approvals` continua existindo -- histórico
  // nunca é apagado) e, nas rotas client-facing, nunca aceitar decisão
  // nem listar uma aprovação cujo vínculo de volta não bate mais (ver
  // recordClientApprovalDecision / /client/aprovacoes).
  const materialChanged = input.materialUrl !== undefined
    && (input.materialUrl?.trim() || undefined) !== (existingBrief.materialUrl as string | undefined);
  const unshared = input.sharedWithClient === false && existingBrief.sharedWithClient === true;
  const shouldDetachApproval = existing.approval_id && (materialChanged || unshared);

  // Única regra de transição replicada do kanban (seção 6) -- ver nota
  // em TASK_STATUSES acima. Nunca bloqueia outras transições: o kanban
  // em si também não valida goBack() nem a entrada em qualquer outro status.
  if (input.status === "revisao_interna" && existing.status !== "revisao_interna") {
    const { data: attachmentRows, error: attachError } = await supabase
      .from("operational_attachments")
      .select("task_id, attachment_url, is_final_file, asset_variant, page_number")
      .eq("task_id", taskId);
    if (attachError) return { ok: false, reason: "db_error", message: attachError.message };
    const check = canSendToReview(
      { ...existing, id: taskId, status: existing.status } as unknown as Parameters<typeof canSendToReview>[0],
      (attachmentRows ?? []) as TaskAttachment[],
    );
    if (!check.ok) {
      return { ok: false, reason: "transition_blocked", message: check.reason ?? "Transição não permitida." };
    }
  }

  const payload: Record<string, unknown> = {};
  if (input.title !== undefined) payload.title = input.title.trim();
  if (input.description !== undefined) payload.description = input.description?.trim() || null;
  if (input.priority !== undefined) payload.priority = input.priority;
  if (input.dueDate !== undefined) payload.due_date = input.dueDate;
  if (input.assignedTo !== undefined) payload.assigned_to = input.assignedTo;
  if (input.status !== undefined) payload.status = input.status;
  if (input.clientNotes !== undefined) payload.client_notes = input.clientNotes?.trim() || null;
  if (shouldDetachApproval) payload.approval_id = null;

  // Nunca descarta origin/projectId/projectTitle já salvos -- merge, não
  // substituição (a mesma tarefa pode ser editada várias vezes).
  let nextBrief = existingBrief;
  if (
    input.needsApproval !== undefined || input.materialUrl !== undefined || input.isDeliverable !== undefined ||
    input.deliverableId !== undefined || input.sharedWithClient !== undefined
  ) {
    nextBrief = { ...existingBrief };
    if (input.needsApproval !== undefined) {
      if (input.needsApproval) nextBrief.needsApproval = true; else delete nextBrief.needsApproval;
    }
    if (input.materialUrl !== undefined) {
      if (input.materialUrl?.trim()) nextBrief.materialUrl = input.materialUrl.trim(); else delete nextBrief.materialUrl;
    }
    if (input.isDeliverable !== undefined) {
      if (input.isDeliverable) nextBrief.isDeliverable = true; else delete nextBrief.isDeliverable;
    }
    if (input.deliverableId !== undefined) {
      if (input.deliverableId) nextBrief.deliverableId = input.deliverableId; else delete nextBrief.deliverableId;
    }
    if (input.sharedWithClient !== undefined) {
      if (input.sharedWithClient) nextBrief.sharedWithClient = true; else delete nextBrief.sharedWithClient;
    }
    payload.brief = Object.keys(nextBrief).length > 0 ? nextBrief : null;
  }

  if (Object.keys(payload).length === 0) return { ok: true };

  const { error } = await supabase.from("operational_tasks").update(payload).eq("id", taskId);
  if (error) return { ok: false, reason: "db_error", message: error.message };

  // PROMPT LKT 22 (seção 7/8) — espelha pro portal do cliente quando o
  // entregável está (ou deixou de estar) compartilhado. Só roda pra
  // entregáveis (nunca pra tarefa comum -- evita um update supérfluo em
  // client_project_tasks em toda edição de tarefa interna). Best-effort:
  // uma falha aqui nunca desfaz o update principal (já persistido) --
  // fica registrada em `syncWarning`, nunca escondida nem finge sucesso
  // total. Ver nota em syncDeliverableToClientPortal sobre a limitação
  // de consistência eventual (dois `update`s, não uma transação).
  const wasOrIsDeliverable = existingBrief.isDeliverable === true || nextBrief.isDeliverable === true;
  if (wasOrIsDeliverable) {
    const syncResult = await syncDeliverableToClientPortal(supabase, {
      id: taskId,
      client_id: expectedClientId,
      title: (payload.title as string | undefined) ?? existing.title,
      due_date: input.dueDate !== undefined ? input.dueDate : existing.due_date,
      status: (payload.status as string | undefined) ?? existing.status,
      client_notes: input.clientNotes !== undefined ? (payload.client_notes as string | null) : existing.client_notes,
      brief: nextBrief,
    });
    if (!syncResult.ok) return { ok: true, syncWarning: syncResult.message, approvalDetached: !!shouldDetachApproval };
  }
  return { ok: true, approvalDetached: !!shouldDetachApproval };
}

// ── Aprovação real do entregável (PROMPT LKT 22, seção 9) ──────
//
// `brief.needsApproval` (LKT19) sempre foi um indicador, nunca uma
// aprovação registrada -- confirmado relendo o próprio comentário que o
// introduziu. A tabela `approvals` já existe e já tem `content_id`
// NULLABLE (confirmado por consulta direta ao schema -- não é uma FK
// obrigatória, mesmo todo o código de content_items sempre preenchê-la).
// `operational_tasks.approval_id` também já existe como FK real pra
// `approvals.id` (confirmado da mesma forma) e nunca era usado pelo
// código até aqui. Decisão: entregável genérico usa a MESMA tabela
// `approvals`, com `content_id = null` e o vínculo de volta pelo FK
// real `operational_tasks.approval_id` -- nenhuma tabela nova.

export type SendForApprovalResult =
  | { ok: true; approvalId: string }
  | { ok: false; reason: "validation_error" | "not_found" | "db_error"; message?: string };

export async function sendDeliverableForApproval(
  supabase: SupabaseClient,
  taskId: string,
  expectedClientId: string,
): Promise<SendForApprovalResult> {
  const { data: existing, error: fetchError } = await supabase
    .from("operational_tasks")
    .select("id, client_id, brief, title, approval_id")
    .eq("id", taskId)
    .maybeSingle();
  if (fetchError) return { ok: false, reason: "db_error", message: fetchError.message };
  if (!existing || existing.client_id !== expectedClientId) {
    return { ok: false, reason: "not_found", message: "Entregável não encontrado para este cliente." };
  }
  const brief = (existing.brief as Record<string, unknown> | null) ?? {};
  if (brief.isDeliverable !== true) {
    return { ok: false, reason: "validation_error", message: "Só um entregável pode ser enviado para aprovação." };
  }
  if (brief.sharedWithClient !== true) {
    return { ok: false, reason: "validation_error", message: "Compartilhe o entregável com o cliente antes de enviar para aprovação." };
  }
  const materialUrl = (brief.materialUrl as string | undefined)?.trim();
  if (!materialUrl) {
    return { ok: false, reason: "validation_error", message: "Defina o link do material antes de enviar para aprovação." };
  }

  if (existing.approval_id) {
    const { data: priorApproval, error: priorError } = await supabase
      .from("approvals")
      .select("id, status")
      .eq("id", existing.approval_id)
      .maybeSingle();
    if (priorError) return { ok: false, reason: "db_error", message: priorError.message };
    if (priorApproval?.status === "aguardando") {
      return { ok: false, reason: "validation_error", message: "Já existe uma aprovação pendente para este entregável." };
    }
  }

  // PROMPT LKT 23 (seção 9) — reenvio depois de ajuste: a aprovação
  // anterior (decidida ou não) nunca é apagada -- `previousApprovalId`
  // no metadata preserva a cadeia, mesmo sem uma tela de histórico
  // ainda. `operational_tasks.approval_id` passa a apontar só pra mais
  // recente (a única que pode ser decidida agora).
  const { data: approval, error: insertError } = await supabase
    .from("approvals")
    .insert({
      content_id: null,
      client_id: expectedClientId,
      status: "aguardando",
      approval_sent_at: new Date().toISOString(),
      metadata: { operationalTaskId: taskId, title: existing.title, materialUrl, previousApprovalId: existing.approval_id ?? null },
    })
    .select("id")
    .single();
  if (insertError || !approval) {
    return { ok: false, reason: "db_error", message: insertError?.message ?? "Não foi possível criar a aprovação agora." };
  }

  const { error: updateError } = await supabase
    .from("operational_tasks")
    .update({ approval_id: approval.id, status: "aguardando_cliente" })
    .eq("id", taskId);
  if (updateError) return { ok: false, reason: "db_error", message: updateError.message };

  await syncDeliverableToClientPortal(supabase, {
    id: taskId,
    client_id: expectedClientId,
    title: existing.title,
    due_date: null,
    status: "aguardando_cliente",
    client_notes: null,
    brief,
  });

  return { ok: true, approvalId: approval.id as string };
}

/**
 * Chamada pela rota client-facing (nunca pelo admin) -- `clientId` vem
 * SEMPRE de `resolveCurrentClient()` (contexto autenticado real), nunca
 * do corpo da requisição. Isolamento: só decide uma aprovação cujo
 * `client_id` já é o do próprio cliente autenticado.
 */
export type RecordApprovalDecisionResult =
  | { ok: true }
  | { ok: false; reason: "validation_error" | "not_found" | "already_decided" | "not_shared" | "db_error"; message?: string };

export async function recordClientApprovalDecision(
  supabase: SupabaseClient,
  opts: { approvalId: string; clientId: string; decision: "aprovado" | "alteracao_solicitada"; comment?: string | null; decidedByLabel: string },
): Promise<RecordApprovalDecisionResult> {
  if (opts.decision === "alteracao_solicitada" && !opts.comment?.trim()) {
    return { ok: false, reason: "validation_error", message: "Descreva o ajuste solicitado." };
  }

  const { data: approval, error: fetchError } = await supabase
    .from("approvals")
    .select("id, client_id, status, content_id")
    .eq("id", opts.approvalId)
    .maybeSingle();
  if (fetchError) return { ok: false, reason: "db_error", message: fetchError.message };
  if (!approval || approval.client_id !== opts.clientId) {
    return { ok: false, reason: "not_found", message: "Aprovação não encontrada." };
  }
  if (approval.status !== "aguardando") {
    return { ok: false, reason: "already_decided", message: `Esta aprovação já foi decidida (status atual: ${approval.status}).` };
  }

  // PROMPT LKT 23 (seção 8/9) — a retirada de compartilhamento (ou uma
  // troca de material) desvincula `operational_tasks.approval_id` (ver
  // updateOperationalTask), mas a LINHA em `approvals` continua
  // existindo (histórico nunca é apagado) e sua RLS/leitura client-facing
  // é por `client_id`, não pelo vínculo de volta -- sem esta checagem, o
  // cliente ainda conseguiria decidir uma aprovação cujo entregável já
  // não está mais compartilhado. Só se aplica a entregável genérico
  // (content_id null); o fluxo de content_items nunca passa por aqui.
  let linkedTask: { id: string; client_id: string; brief: Record<string, unknown> | null; title: string; due_date: string | null; client_notes: string | null; approval_id: string | null } | null = null;
  if (!approval.content_id) {
    const { data: candidate, error: linkedError } = await supabase
      .from("operational_tasks")
      .select("id, client_id, brief, title, due_date, client_notes, approval_id")
      .eq("approval_id", opts.approvalId)
      .maybeSingle();
    if (linkedError) return { ok: false, reason: "db_error", message: linkedError.message };
    linkedTask = candidate ?? null;
    const brief = (linkedTask?.brief as Record<string, unknown> | null) ?? null;
    if (!linkedTask || brief?.sharedWithClient !== true) {
      return { ok: false, reason: "not_shared", message: "Este entregável não está mais compartilhado com você -- fale com a equipe." };
    }
  }

  // PROMPT LKT 23 (seção 9) — condição de corrida entre duas decisões
  // simultâneas pra mesma aprovação: sem transação real entre tabelas,
  // mas o `.eq("status","aguardando")` aqui faz a escrita em `approvals`
  // ser condicional -- só a PRIMEIRA requisição a chegar realmente
  // altera a linha (a segunda recebe 0 linhas afetadas e é tratada como
  // already_decided, nunca sobrescreve silenciosamente nem chega a
  // tocar em operational_tasks). Risco residual documentado: isto ainda
  // não é uma transação real entre `approvals` e `operational_tasks` --
  // ver nota em syncDeliverableToClientPortal.
  const { data: updatedRows, error: updateError } = await supabase
    .from("approvals")
    .update({
      status: opts.decision,
      client_comment: opts.comment?.trim() || null,
      approved_by: opts.decidedByLabel,
      approved_at: new Date().toISOString(),
    })
    .eq("id", opts.approvalId)
    .eq("status", "aguardando")
    .select("id");
  if (updateError) return { ok: false, reason: "db_error", message: updateError.message };
  if (!updatedRows || updatedRows.length === 0) {
    return { ok: false, reason: "already_decided", message: "Esta aprovação acabou de ser decidida por outra requisição." };
  }

  if (approval.content_id) {
    await supabase.from("content_items").update({ status: opts.decision }).eq("id", approval.content_id);
    return { ok: true };
  }

  if (linkedTask) {
    const newStatus = opts.decision === "aprovado" ? "aprovado" : "ajuste";
    await supabase.from("operational_tasks").update({ status: newStatus }).eq("id", linkedTask.id);
    await syncDeliverableToClientPortal(supabase, {
      id: linkedTask.id,
      client_id: linkedTask.client_id,
      title: linkedTask.title,
      due_date: linkedTask.due_date,
      status: newStatus,
      client_notes: linkedTask.client_notes,
      brief: (linkedTask.brief as Record<string, unknown> | null) ?? {},
    });
  }
  return { ok: true };
}

// ── Histórico de aprovações do entregável (PROMPT LKT 24, seção 5) ──
//
// `operational_tasks.approval_id` só aponta pra aprovação ATUAL -- uma
// troca de material ou um reenvio desvincula a anterior (ver
// `shouldDetachApproval`/`sendDeliverableForApproval` acima), mas a
// LINHA em `approvals` nunca é apagada. Sem uma FK de volta estável
// (não existe `approvals.operational_task_id`), a única forma de
// recuperar TODA a cadeia -- incluindo linhas já desvinculadas -- é
// filtrar por `metadata->>operationalTaskId`, gravado em toda inserção
// desde PROMPT LKT 22 (seção 9). Isto é uma busca por conteúdo de um
// campo jsonb, nunca uma FK real -- documentado como limitação: uma
// aprovação cujo metadata não tenha esse campo (nenhuma tem, pois o
// generic-deliverable-approval nasceu nesta mesma função) ficaria fora
// da cadeia; o código nunca inventa uma ligação pra cobrir esse caso.
export interface ApprovalHistoryEntry {
  id: string;
  status: string;
  sentAt: string | null;
  decidedAt: string | null;
  decidedBy: string | null;
  comment: string | null;
  materialUrl: string | null;
  title: string | null;
  isCurrent: boolean;
  materialChangedSince: boolean;
}

export type ApprovalHistoryResult =
  | { ok: true; history: ApprovalHistoryEntry[] }
  | { ok: false; reason: "not_found" | "db_error"; message?: string };

export async function getApprovalHistoryForDeliverable(
  supabase: SupabaseClient,
  taskId: string,
  expectedClientId: string,
): Promise<ApprovalHistoryResult> {
  const { data: task, error: taskError } = await supabase
    .from("operational_tasks")
    .select("id, client_id, brief, approval_id")
    .eq("id", taskId)
    .maybeSingle();
  if (taskError) return { ok: false, reason: "db_error", message: taskError.message };
  if (!task || task.client_id !== expectedClientId) {
    return { ok: false, reason: "not_found", message: "Entregável não encontrado para este cliente." };
  }

  const { data: rows, error } = await supabase
    .from("approvals")
    .select("id, status, approval_sent_at, approved_at, approved_by, client_comment, metadata")
    .eq("client_id", expectedClientId)
    .eq("metadata->>operationalTaskId", taskId)
    .order("approval_sent_at", { ascending: false });
  if (error) return { ok: false, reason: "db_error", message: error.message };

  const currentMaterialUrl = ((task.brief as Record<string, unknown> | null)?.materialUrl as string | undefined) ?? null;

  const history: ApprovalHistoryEntry[] = (rows ?? []).map((r) => {
    const meta = (r.metadata as { title?: string; materialUrl?: string } | null) ?? null;
    const rowMaterialUrl = meta?.materialUrl ?? null;
    const decided = r.status !== "aguardando";
    return {
      id: r.id as string,
      status: r.status as string,
      sentAt: (r.approval_sent_at as string | null) ?? null,
      decidedAt: (r.approved_at as string | null) ?? null,
      decidedBy: (r.approved_by as string | null) ?? null,
      comment: (r.client_comment as string | null) ?? null,
      materialUrl: rowMaterialUrl,
      title: meta?.title ?? null,
      isCurrent: r.id === task.approval_id,
      materialChangedSince: decided && rowMaterialUrl !== null && rowMaterialUrl !== currentMaterialUrl,
    };
  });

  return { ok: true, history };
}

// ── Utility helpers ───────────────────────────────────────────

export function isTaskOverdue(due: string | null): boolean {
  if (!due) return false;
  const d = new Date(due + "T00:00:00");
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return d < today;
}

export function fmtTaskDate(d: string | null): string {
  if (!d) return "—";
  const dt = new Date(d + "T00:00:00");
  if (isNaN(dt.getTime())) return "—";
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diff = Math.round((dt.getTime() - today.getTime()) / 86400000);
  if (diff < 0)   return `${Math.abs(diff)}d em atraso`;
  if (diff === 0) return "Hoje";
  if (diff === 1) return "Amanhã";
  return dt.toLocaleDateString("pt-BR", { day: "2-digit", month: "short" });
}
