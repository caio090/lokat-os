import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { NovaTarefaClientContent } from "./_client-content";

/**
 * PROMPT LKT 18 (seção 14/15) — o botão "+ Nova tarefa" do kanban
 * (/admin/operacional/kanban) sempre apontou pra esta rota, mas ela
 * nunca existiu: era um 404 real, confirmado antes de implementar
 * (find/grep no código não achavam nenhum arquivo neste caminho).
 * Não havia NENHUM jeito de criar uma operational_task pela interface.
 */
export default function NovaTarefaPage() {
  return (
    <>
      <PageHeader title="Nova tarefa" description="Crie uma tarefa para a equipe, ligada ao cliente (e ao projeto, quando houver)." />
      <Suspense fallback={null}>
        <NovaTarefaClientContent />
      </Suspense>
    </>
  );
}
