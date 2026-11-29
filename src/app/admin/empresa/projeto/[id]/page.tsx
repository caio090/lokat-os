import { redirect } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, AlertTriangle } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/empty-state";
import { CompanyContextRequiredState } from "@/components/company-context-required-state";
import { resolveCompanyContext } from "@/lib/company-context/resolve";
import { createSupabaseAdminClient, hasSupabaseServiceRoleKey } from "@/lib/supabase/server";
import { getClientProjects } from "@/lib/client-projects-admin/adapters";
import { checkDeliverableSyncStatus } from "@/lib/client-project-tasks-sync";
import { ProjectTasksPanel, type TaskRow } from "./_tasks-panel";

const SCOPE_LABEL: Record<string, string> = {
  contratado: "Contratado", bonus: "Bônus", planejamento: "Planejamento (sem execução)",
  fora_do_escopo: "Fora do escopo", orcamento_pendente: "Orçamento pendente", extra_aprovado: "Extra aprovado",
};

/**
 * PROMPT LKT 19 (seção 8/9/10/12) — "Projetos do cliente (escopo)"
 * (client_projects, dentro da Central da Empresa) só tinha cadastro e
 * listagem inline; não existia NENHUMA tela para abrir um projeto e
 * ver seus entregáveis/tarefas. Esta é essa tela -- sem tabela nova:
 * lê client_projects (já existente) e operational_tasks filtradas por
 * brief.projectId (ver PROMPT LKT 18/19, createOperationalTask).
 */
export default async function ProjetoClienteDetailPage({
  params, searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ client?: string }>;
}) {
  const { id: projectId } = await params;
  const { client: clientId } = await searchParams;
  const nextPath = `/admin/empresa/projeto/${encodeURIComponent(projectId)}${clientId ? `?client=${clientId}` : ""}`;

  const resolution = await resolveCompanyContext(clientId ?? null);
  if (!resolution.valid) {
    if (resolution.reason === "not_authenticated") redirect("/login");
    if (resolution.reason === "role_not_supported") redirect("/admin/dashboard");
    return (
      <>
        <PageHeader title="Projeto" />
        <CompanyContextRequiredState reason={resolution.reason ?? "company_required"} nextPath={nextPath} />
      </>
    );
  }
  const context = resolution.context!;

  if (!hasSupabaseServiceRoleKey()) {
    return (
      <>
        <PageHeader title="Projeto" />
        <div className="bg-amber-50 border border-amber-100 rounded-2xl p-4 text-xs text-amber-700 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
          Este recurso está temporariamente indisponível. Sua sessão continua ativa.
        </div>
      </>
    );
  }

  const adminDb = createSupabaseAdminClient();
  const projectsResult = await getClientProjects(adminDb, context.companyId);
  const project = projectsResult.status === "available"
    ? projectsResult.data.find((p) => p.id === projectId) ?? null
    : null;

  if (!project) {
    return (
      <>
        <PageHeader title="Projeto" />
        <EmptyState
          icon={AlertTriangle}
          title="Projeto não encontrado."
          description="Este projeto não existe, não pertence a esta empresa, ou a leitura de client_projects está indisponível agora."
        />
        <Link href={`/admin/empresa?client=${context.companyId}`} className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-600 mt-4">
          <ArrowLeft className="w-3.5 h-3.5" /> Voltar para a Central
        </Link>
      </>
    );
  }

  // brief.projectId nunca é uma FK real -- filtro em memória, nunca uma
  // query SQL tratando um campo jsonb como coluna (mesma nota do GET da rota).
  const { data: taskRows, error: tasksError } = await adminDb
    .from("operational_tasks")
    .select("id, title, status, priority, due_date, assigned_to, approval_id, client_notes, brief")
    .eq("client_id", context.companyId)
    .order("created_at", { ascending: false })
    .limit(300);
  // PROMPT LKT 20 (seção 6): erro de leitura nunca pode parecer "lista
  // vazia" -- allTasks só fica [] quando a query de fato não falhou.
  const allTasks = tasksError ? null : ((taskRows ?? []) as TaskRow[]);
  const projectTasks = allTasks?.filter((t) => t.brief?.isDeliverable !== true && (t.brief as Record<string, unknown> | null)?.projectId === project.id) ?? [];
  const deliverables = allTasks?.filter((t) => t.brief?.isDeliverable === true && (t.brief as Record<string, unknown> | null)?.projectId === project.id) ?? [];

  // PROMPT LKT 22 (seção 9) -- status real da aprovação de cada
  // entregável, lido direto de `approvals` (nunca o indicador
  // brief.needsApproval). Só busca os ids que existem, nunca uma query
  // sem filtro.
  const approvalIds = deliverables.map((d) => d.approval_id).filter((x): x is string => !!x);
  let approvalsByTaskApprovalId: Record<string, { status: string; client_comment: string | null; approved_by: string | null; approved_at: string | null }> = {};
  if (approvalIds.length > 0) {
    const { data: approvalRows } = await adminDb
      .from("approvals")
      .select("id, status, client_comment, approved_by, approved_at")
      .in("id", approvalIds);
    approvalsByTaskApprovalId = Object.fromEntries(
      (approvalRows ?? []).map((a) => [a.id as string, a as { status: string; client_comment: string | null; approved_by: string | null; approved_at: string | null }]),
    );
  }

  // PROMPT LKT 24 (seção 8) -- o aviso de falha de sincronização (LKT22)
  // só existia na resposta do PATCH que o originou; recomputado aqui a
  // cada carregamento da página, pra equipe saber que o espelho
  // continua desatualizado mesmo depois de um reload.
  let syncStatusByTaskId: Record<string, { inSync: boolean; mirrorExists: boolean }> = {};
  if (!tasksError) {
    const sharedDeliverables = deliverables.filter((d) => (d.brief as Record<string, unknown> | null)?.sharedWithClient === true);
    const checks = await Promise.all(
      sharedDeliverables.map(async (d) => {
        const r = await checkDeliverableSyncStatus(adminDb, {
          id: d.id,
          client_id: context.companyId,
          title: d.title,
          due_date: d.due_date,
          status: d.status,
          client_notes: d.client_notes ?? null,
          brief: d.brief as Record<string, unknown> | null,
        });
        return [d.id, r] as const;
      }),
    );
    syncStatusByTaskId = Object.fromEntries(
      checks.filter(([, r]) => r.ok).map(([id, r]) => [id, { inSync: (r as { inSync: boolean }).inSync, mirrorExists: (r as { mirrorExists: boolean }).mirrorExists }]),
    );
  }

  return (
    <>
      <PageHeader title={project.title} description={project.description ?? "Projeto sem objetivo registrado ainda."} />

      <Link href={`/admin/empresa?client=${context.companyId}`} className="inline-flex items-center gap-1.5 text-xs font-bold text-gray-500 hover:text-gray-800 mb-4">
        <ArrowLeft className="w-3.5 h-3.5" /> Voltar para a Central de {context.companyName}
      </Link>

      <div className="grid gap-3 sm:grid-cols-4 mb-4">
        <InfoCard label="Status" value={project.status} />
        <InfoCard label="Progresso" value={`${project.progress}%`} />
        <InfoCard label="Prazo" value={project.dueDate ? new Date(project.dueDate).toLocaleDateString("pt-BR") : "Sem data definida"} />
        <InfoCard
          label="Categoria de escopo"
          value={project.scopeCategory ? (SCOPE_LABEL[project.scopeCategory] ?? project.scopeCategory) : "Não disponível"}
          note={project.scopeCategory === null ? "Depende da migration SQL 99, ainda pendente." : undefined}
        />
      </div>

      {(project.nextAction || project.blockedReason || project.clientDependency) && (
        <div className="bg-white rounded-2xl border border-gray-100 p-4 mb-4 space-y-1 text-xs">
          {project.nextAction && <p className="text-indigo-600">Próxima ação: {project.nextAction}</p>}
          {project.blockedReason && <p className="text-red-600">Bloqueio: {project.blockedReason}</p>}
          {project.clientDependency && <p className="text-amber-600">Depende do cliente: {project.clientDependency}</p>}
        </div>
      )}

      {tasksError ? (
        <div className="bg-red-50 border border-red-100 rounded-2xl p-4 text-xs text-red-700 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
          Não foi possível carregar entregáveis e tarefas agora (erro de leitura, não lista vazia). Atualize a página para tentar de novo.
        </div>
      ) : (
        <ProjectTasksPanel
          companyId={context.companyId}
          projectId={project.id}
          initialDeliverables={deliverables}
          initialTasks={projectTasks}
          approvalsByTaskApprovalId={approvalsByTaskApprovalId}
          syncStatusByTaskId={syncStatusByTaskId}
        />
      )}
    </>
  );
}

function InfoCard({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="bg-white rounded-2xl border border-gray-100 p-4">
      <p className="text-[11px] font-bold text-gray-400 uppercase mb-1">{label}</p>
      <p className="text-sm font-bold text-gray-900">{value}</p>
      {note && <p className="text-[10px] text-amber-600 mt-1">{note}</p>}
    </div>
  );
}
