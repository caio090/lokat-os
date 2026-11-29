import Link from "next/link";
import { Building2, FolderKanban, ArrowUpRight } from "lucide-react";

/**
 * Sprint MVP Dogfood Spine V0.1 (Bloco B, Fase 10) — indicador discreto de
 * contexto. Mostra nome, nunca ID técnico. Reaproveitado em Projetos,
 * Detalhe de Projeto, Meu Escritório e Company Central para nunca perder o
 * contexto ao navegar entre módulos (Fase 40).
 *
 * PROMPT LKT 25 (seção 11) — link opcional pra Central da Empresa: a
 * auditoria apontou que Empresa/Escritório/Projetos precisavam "conversar"
 * de verdade, não só compartilhar o resolvedor de contexto. Reaproveitado
 * em todo lugar que já mostra este componente (Escritório, Projetos,
 * Detalhe de Projeto) em vez de criar um link novo em cada página.
 */
export function CompanyContextHeader({
  companyName, projectTitle, companyId,
}: {
  companyName: string | null;
  projectTitle?: string | null;
  companyId?: string;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2 mb-4" data-testid="company-context-header">
      <span className="inline-flex items-center gap-1.5 rounded-full bg-purple-50 border border-purple-100 px-3 py-1 text-xs font-bold text-purple-700">
        <Building2 className="w-3.5 h-3.5" />
        {companyName ?? "Empresa"}
      </span>
      {projectTitle && (
        <>
          <span className="text-gray-300 text-xs">/</span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-gray-50 border border-gray-100 px-3 py-1 text-xs font-bold text-gray-600">
            <FolderKanban className="w-3.5 h-3.5" />
            {projectTitle}
          </span>
        </>
      )}
      {companyId && (
        <Link
          href={`/admin/empresa?client=${companyId}`}
          className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-600 hover:text-indigo-700"
        >
          Central da Empresa <ArrowUpRight className="w-3 h-3" />
        </Link>
      )}
    </div>
  );
}
