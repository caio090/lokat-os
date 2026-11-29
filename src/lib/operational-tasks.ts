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

  const brief: Record<string, unknown> = {};
  if (input.origin) brief.origin = input.origin;
  if (input.projectId) brief.projectId = input.projectId;
  if (input.projectTitle) brief.projectTitle = input.projectTitle;
  if (input.isDeliverable) brief.isDeliverable = true;
  if (input.needsApproval) brief.needsApproval = true;
  if (input.materialUrl?.trim()) brief.materialUrl = input.materialUrl.trim();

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
}

export type UpdateOperationalTaskResult =
  | { ok: true }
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
    .select("id, client_id, brief, status, format, task_type")
    .eq("id", taskId)
    .maybeSingle();

  if (fetchError) return { ok: false, reason: "db_error", message: fetchError.message };
  if (!existing || existing.client_id !== expectedClientId) {
    return { ok: false, reason: "not_found", message: "Tarefa não encontrada para este cliente." };
  }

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

  // Nunca descarta origin/projectId/projectTitle já salvos -- merge, não
  // substituição (a mesma tarefa pode ser editada várias vezes).
  if (input.needsApproval !== undefined || input.materialUrl !== undefined || input.isDeliverable !== undefined) {
    const currentBrief = (existing.brief as Record<string, unknown> | null) ?? {};
    const nextBrief = { ...currentBrief };
    if (input.needsApproval !== undefined) {
      if (input.needsApproval) nextBrief.needsApproval = true; else delete nextBrief.needsApproval;
    }
    if (input.materialUrl !== undefined) {
      if (input.materialUrl?.trim()) nextBrief.materialUrl = input.materialUrl.trim(); else delete nextBrief.materialUrl;
    }
    if (input.isDeliverable !== undefined) {
      if (input.isDeliverable) nextBrief.isDeliverable = true; else delete nextBrief.isDeliverable;
    }
    payload.brief = Object.keys(nextBrief).length > 0 ? nextBrief : null;
  }

  if (Object.keys(payload).length === 0) return { ok: true };

  const { error } = await supabase.from("operational_tasks").update(payload).eq("id", taskId);
  if (error) return { ok: false, reason: "db_error", message: error.message };
  return { ok: true };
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
