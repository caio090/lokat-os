import { redirect } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { CompanyContextHeader } from "@/components/company-context-header";
import { CompanyContextRequiredState } from "@/components/company-context-required-state";
import { resolveCompanyContext } from "@/lib/company-context/resolve";
import { hasSupabaseServiceRoleKey } from "@/lib/supabase/server";
import { MetaWorkspaceClient } from "./_meta-workspace-client";
import { AlertTriangle } from "lucide-react";

/**
 * PROMPT LKT 25 (seção 14) — área de trabalho Meta de uso diário, dentro do
 * agrupamento "Marketing" da navegação. Não duplica nada: reaproveita as
 * MESMAS rotas reais já implementadas (/api/meta/client-assets,
 * /api/meta/campaigns, /api/meta/insights) que já existiam dentro de
 * /admin/conexoes (Central de Conexões) -- lá continua sendo onde se
 * CONFIGURA a conexão/vínculo; aqui é onde se TRABALHA com o que já está
 * vinculado, no contexto da empresa selecionada (mesmo resolveCompanyContext
 * usado em Empresa/Escritório/Projetos).
 *
 * Nunca escolhe uma conta por nome parecido: a conta de anúncio usada aqui é
 * sempre a que já está EXPLICITAMENTE vinculada a este client_id em
 * client_meta_assets (auditoria encontrou duas contas com nome parecido a
 * "Duh" na listagem geral da Meta -- esta tela nunca lista a listagem geral,
 * só o vínculo já confirmado para esta empresa).
 */
export default async function AdminMarketingMetaPage({
  searchParams,
}: {
  searchParams: Promise<{ client?: string }>;
}) {
  const params = await searchParams;
  const clientId = params.client ?? null;
  const nextPath = clientId ? `/admin/marketing/meta?client=${clientId}` : "/admin/marketing/meta";

  const resolution = await resolveCompanyContext(clientId);
  if (!resolution.valid) {
    if (resolution.reason === "not_authenticated") redirect("/login");
    if (resolution.reason === "role_not_supported") redirect("/admin/dashboard");
    return (
      <>
        <PageHeader title="Meta" description="Ativos, campanhas e resultados da Meta por empresa." />
        <CompanyContextRequiredState reason={resolution.reason ?? "company_required"} nextPath={nextPath} />
      </>
    );
  }
  const context = resolution.context!;

  if (!hasSupabaseServiceRoleKey()) {
    return (
      <>
        <PageHeader title="Meta" description="Ativos, campanhas e resultados da Meta por empresa." />
        <CompanyContextHeader companyName={context.companyName} companyId={context.companyId} />
        <div className="bg-amber-50 border border-amber-100 rounded-2xl p-4 text-xs text-amber-700 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
          Este recurso está temporariamente indisponível. Sua sessão continua ativa.
        </div>
      </>
    );
  }

  return (
    <>
      <PageHeader title="Meta" description={`Ativos, campanhas e resultados da Meta para ${context.companyName}.`} />
      <CompanyContextHeader companyName={context.companyName} companyId={context.companyId} />
      <MetaWorkspaceClient companyId={context.companyId} />
    </>
  );
}
