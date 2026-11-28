import { redirect } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Plus, FileCheck2, ListTodo, AlertTriangle, Link2 } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/empty-state";
import { CompanyContextRequiredState } from "@/components/company-context-required-state";
import { resolveCompanyContext } from "@/lib/company-context/resolve";
import { createSupabaseAdminClient, hasSupabaseServiceRoleKey } from "@/lib/supabase/server";
import { getClientProjects } from "@/lib/client-projects-admin/adapters";
import { STATUS_LABELS } from "@/lib/operational-tasks";

const SCOPE_LABEL: Record<string, string> = {
  contratado: "Contratado", bonus: "Bônus", planejamento: "Planejamento (sem execução)",
  fora_do_escopo: "Fora do escopo", orcamento_pendente: "Orçamento pendente", extra_aprovado: "Extra aprovado",
};

type TaskRow = {
  id: string; title: string; status: string; priority: string | null; due_date: string | null;
  brief: { isDeliverable?: boolean; needsApproval?: boolean; materialUrl?: string } | null;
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
  const { data: taskRows } = await adminDb
    .from("operational_tasks")
    .select("id, title, status, priority, due_date, brief")
    .eq("client_id", context.companyId)
    .order("created_at", { ascending: false })
    .limit(300);
  const allTasks = (taskRows ?? []) as TaskRow[];
  const projectTasks = allTasks.filter((t) => t.brief?.isDeliverable !== true && (t.brief as Record<string, unknown> | null)?.projectId === project.id);
  const deliverables = allTasks.filter((t) => t.brief?.isDeliverable === true && (t.brief as Record<string, unknown> | null)?.projectId === project.id);

  const newTaskHref = (isDeliverable: boolean) =>
    `/admin/operacional/tarefas/nova?client=${context.companyId}&project=${project.id}&origin=projeto${isDeliverable ? "&isDeliverable=1" : ""}`;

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

      {/* Entregáveis */}
      <section className="bg-white rounded-2xl border border-gray-100 p-4 mb-4">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-xs font-black uppercase tracking-wide text-gray-500 flex items-center gap-1.5">
            <FileCheck2 className="w-3.5 h-3.5" /> Entregáveis
          </h2>
          <Link href={newTaskHref(true)} className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-600">
            <Plus className="w-3 h-3" /> Novo entregável
          </Link>
        </div>
        {deliverables.length === 0 ? (
          <EmptyState icon={FileCheck2} title="Nenhum entregável registrado para este projeto ainda." />
        ) : (
          <div className="space-y-2">
            {deliverables.map((d) => (
              <div key={d.id} className="border border-gray-100 rounded-xl p-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-medium text-gray-800">{d.title}</p>
                  <span className="text-[10px] font-bold text-gray-500">{STATUS_LABELS[d.status] ?? d.status}</span>
                </div>
                <div className="flex flex-wrap gap-x-3 gap-y-1 mt-1 text-[11px] text-gray-500">
                  {d.due_date && <span>Prazo: {new Date(d.due_date).toLocaleDateString("pt-BR")}</span>}
                  {d.brief?.needsApproval && <span className="text-amber-600">Precisa de aprovação do cliente</span>}
                  {d.brief?.materialUrl && (
                    <a href={d.brief.materialUrl} target="_blank" rel="noreferrer" className="text-indigo-600 flex items-center gap-1 hover:underline">
                      <Link2 className="w-3 h-3" /> Material
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Tarefas */}
      <section className="bg-white rounded-2xl border border-gray-100 p-4">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-xs font-black uppercase tracking-wide text-gray-500 flex items-center gap-1.5">
            <ListTodo className="w-3.5 h-3.5" /> Tarefas
          </h2>
          <Link href={newTaskHref(false)} className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-600">
            <Plus className="w-3 h-3" /> Nova tarefa
          </Link>
        </div>
        {projectTasks.length === 0 ? (
          <EmptyState icon={ListTodo} title="Nenhuma tarefa ligada a este projeto ainda." />
        ) : (
          <div className="space-y-1.5">
            {projectTasks.map((t) => (
              <div key={t.id} className="flex items-center justify-between gap-2 border border-gray-100 rounded-lg px-3 py-2 text-xs">
                <span className="text-gray-700">{t.title}</span>
                <span className="text-[10px] font-bold text-gray-400 flex-shrink-0">{STATUS_LABELS[t.status] ?? t.status}</span>
              </div>
            ))}
          </div>
        )}
      </section>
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
