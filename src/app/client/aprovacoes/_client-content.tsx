"use client";
import { useState, useCallback } from "react";
import { ApprovalCard } from "@/components/approval-card";
import { PageHeader } from "@/components/page-header";
import { CheckCircle, FileCheck, AlertTriangle, Link2Off } from "lucide-react";
import type { PortalState } from "./page";

export interface UiApproval {
  id: string;
  contentId?: string;
  contentTitle: string;
  platform: string;
  preview: string;
  deadline: string;
  status: "pending" | "approved" | "rejected" | "change_requested";
  token?: string;
}

interface Props {
  initialApprovals: UiApproval[];
  state: PortalState;
}

export function ClientAprovacoesContent({ initialApprovals, state }: Props) {
  const [approvals, setApprovals] = useState<UiApproval[]>(initialApprovals);
  const [toast, setToast]         = useState<string | null>(null);

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  }

  /**
   * PROMPT LKT 22 (seção 9/18) — corrige um segundo bug real encontrado
   * nesta rodada: a escrita de decisão acontecia direto do browser contra
   * `approvals`/`content_items` via RLS (`current_client_id()`), função
   * que depende de `clients.owner_id` -- confirmado por consulta direta
   * que nenhum cliente real tem esse vínculo. A UPDATE "funcionava" sem
   * erro (RLS silenciosamente afeta 0 linhas), então o toast de sucesso
   * mentia: nada era de fato gravado. Agora a decisão passa por uma rota
   * do servidor que resolve o cliente pela sessão real (nunca por
   * client_id do browser) e grava com service role.
   */
  const postDecision = useCallback(async (
    approvalId: string,
    decision: "aprovado" | "alteracao_solicitada",
    comment?: string,
  ): Promise<boolean> => {
    if (state === "demo") return true; // modo demonstração -- nada pra persistir
    try {
      const res = await fetch(`/api/client/approvals/${encodeURIComponent(approvalId)}/decision`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision, comment }),
      });
      return res.ok;
    } catch {
      return false;
    }
  }, [state]);

  const handleAction = useCallback(async (
    approvalId: string,
    _contentId: string | undefined,
    action: "approved" | "rejected"
  ) => {
    setApprovals((prev) => prev.map((a) => a.id === approvalId ? { ...a, status: action } : a));
    const ok = await postDecision(approvalId, action === "approved" ? "aprovado" : "alteracao_solicitada");
    if (ok) {
      showToast("Resposta enviada para a equipe.");
    } else {
      setApprovals((prev) => prev.map((a) => a.id === approvalId ? { ...a, status: "pending" } : a));
      showToast("Erro ao enviar. Tente novamente.");
    }
  }, [postDecision]);

  const handleRequestChanges = useCallback(async (approvalId: string, comment: string) => {
    setApprovals((prev) => prev.map((a) => a.id === approvalId ? { ...a, status: "change_requested" } : a));
    const ok = await postDecision(approvalId, "alteracao_solicitada", comment);
    if (ok) {
      showToast("Ajuste enviado para a equipe.");
    } else {
      setApprovals((prev) => prev.map((a) => a.id === approvalId ? { ...a, status: "pending" } : a));
      showToast("Erro ao enviar. Tente novamente.");
    }
  }, [postDecision]);

  const pending = approvals.filter((a) => a.status === "pending");
  const done    = approvals.filter((a) => a.status !== "pending");

  return (
    <div>
      <PageHeader title="Aprovações" description="Revise e aprove os conteúdos criados para você" />

      {state === "demo" && (
        <div className="mb-4 flex items-center gap-2 text-xs text-gray-400 bg-gray-50 px-3 py-2 rounded-xl border border-gray-100 w-fit">
          <span className="w-1.5 h-1.5 rounded-full bg-gray-300" />
          Modo demonstração — dados fictícios
        </div>
      )}

      {/* PROMPT LKT 24 (seção 9/15) — erro de leitura e "sem cliente
          vinculado" nunca podem ser mostrados como "nenhuma aprovação
          ainda": são estados diferentes, com causas e ações diferentes. */}
      {state === "error" && (
        <div className="text-center py-16 bg-white rounded-2xl border border-red-100">
          <AlertTriangle className="w-10 h-10 mx-auto mb-3 text-red-300" />
          <p className="text-sm font-medium text-red-600">Não foi possível carregar suas aprovações agora.</p>
          <p className="text-xs text-gray-400 mt-1">Atualize a página para tentar de novo. Se o problema continuar, avise a equipe.</p>
        </div>
      )}

      {state === "no_client" && (
        <div className="text-center py-16 bg-white rounded-2xl border border-gray-100">
          <Link2Off className="w-10 h-10 mx-auto mb-3 text-gray-200" />
          <p className="text-sm font-medium text-gray-500">Sua conta ainda não está vinculada a um cliente.</p>
          <p className="text-xs text-gray-400 mt-1">Fale com a equipe Lokat para liberar o acesso.</p>
        </div>
      )}

      {toast && (
        <div className="mb-4 flex items-center gap-2 text-sm bg-emerald-50 border border-emerald-200 text-emerald-700 px-4 py-3 rounded-xl">
          <CheckCircle className="w-4 h-4 flex-shrink-0" />
          {toast}
        </div>
      )}

      {(state === "ok" || state === "demo") && pending.length === 0 && done.length === 0 && (
        <div className="text-center py-16 bg-white rounded-2xl border border-gray-100">
          <FileCheck className="w-10 h-10 mx-auto mb-3 text-gray-200" />
          <p className="text-sm font-medium text-gray-500">Nenhuma aprovação no momento.</p>
          <p className="text-xs text-gray-400 mt-1">
            Novos conteúdos aparecerão aqui quando forem enviados pela equipe.
          </p>
        </div>
      )}

      {pending.length > 0 && (
        <div className="mb-6">
          <h2 className="text-sm font-bold text-gray-800 mb-3 flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-amber-400 flex-shrink-0" />
            Aguardando sua aprovação ({pending.length})
          </h2>
          <div className="grid sm:grid-cols-2 gap-3">
            {pending.map((a) => (
              <ApprovalCard
                key={a.id}
                {...a}
                onApprove={() => handleAction(a.id, a.contentId, "approved")}
                onRequestChanges={(comment) => handleRequestChanges(a.id, comment)}
              />
            ))}
          </div>
        </div>
      )}

      {done.length > 0 && (
        <div>
          <h2 className="text-sm font-bold text-gray-700 mb-3">Histórico</h2>
          <div className="grid sm:grid-cols-2 gap-3">
            {done.map((a) => <ApprovalCard key={a.id} {...a} />)}
          </div>
        </div>
      )}
    </div>
  );
}
