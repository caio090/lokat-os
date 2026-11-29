import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createSupabaseAdminClient, hasSupabaseServiceRoleKey } from "@/lib/supabase/server";
import { resolveCurrentClient } from "@/lib/client/resolve-client";
import { dbApprovalStatusToUi } from "@/lib/supabase/types";
import type { DbApprovalWithContent } from "@/lib/supabase/types";
import { ClientAprovacoesContent } from "./_client-content";
import type { UiApproval } from "./_client-content";
import { getApprovalsByClient } from "@/data/mock-data";

/**
 * PROMPT LKT 22 (seção 9/18) — corrige um bug real encontrado nesta
 * rodada: esta página buscava o cliente por `clients.owner_id =
 * auth.uid()`, mas NENHUM perfil `cliente` real de produção tem esse
 * vínculo (confirmado por consulta direta -- o modelo real é
 * `profiles.client_id`, resolvido por `resolveCurrentClient()`). Na
 * prática, todo cliente real sempre caía no modo demonstração aqui,
 * mesmo tendo aprovações reais. Agora usa o mesmo resolvedor canônico
 * das demais páginas do portal.
 *
 * Também inclui aprovações de entregável genérico (`content_id = null`,
 * PROMPT LKT 22 seção 9) -- lidas pelo `metadata` guardado em
 * `sendDeliverableForApproval`, nunca um join em content_items que não existe pra elas.
 */
function dbToUiApproval(a: Omit<DbApprovalWithContent, "content_id"> & { content_id: string | null }): UiApproval {
  const c        = a.content_items;
  const meta      = (a.metadata as { title?: string; materialUrl?: string } | null) ?? null;
  const uiStatus  = dbApprovalStatusToUi(a.status);
  const raw       = c?.scheduled_date ?? null;
  const deadline  = raw
    ? (() => { const d = new Date(raw); return isNaN(d.getTime()) ? "Sem data definida" : d.toLocaleDateString("pt-BR"); })()
    : "Sem data definida";

  return {
    id:           a.id,
    contentId:    a.content_id ?? undefined,
    contentTitle: c?.title ?? meta?.title ?? "Entregável",
    platform:     c ? (c.channel?.split(",")[0]?.trim() ?? "Instagram") : "Entregável",
    preview:      c?.caption ?? (meta?.materialUrl ? `Material: ${meta.materialUrl}` : ""),
    deadline,
    status: uiStatus as "pending" | "approved" | "rejected" | "change_requested",
    token:  a.public_token,
  };
}

export type PortalState = "ok" | "error" | "no_client" | "demo";

export default async function ClientAprovacoesPage() {
  let approvals: UiApproval[] = [];
  // PROMPT LKT 24 (seção 9/15) — "demo" (fictício) só pode significar
  // "não há como tentar uma leitura real aqui" (Supabase não configurado
  // no ambiente). Uma falha de leitura real ou um usuário autenticado
  // sem cliente resolvido NUNCA podem cair nesse mesmo estado -- antes
  // caíam todos juntos em `isDemo=true`, escondendo uma falha real
  // atrás de dados fictícios como se fosse só "ainda sem aprovações".
  let state: PortalState = "demo";

  if (isSupabaseConfigured && hasSupabaseServiceRoleKey()) {
    try {
      const resolved = await resolveCurrentClient();
      if (!resolved?.clientId) {
        state = "no_client";
      } else {
        const db = createSupabaseAdminClient();
        const { data, error } = await db
          .from("approvals")
          .select("*, content_items(id, title, type, channel, caption, status, scheduled_date)")
          .eq("client_id", resolved.clientId)
          .order("created_at", { ascending: false });
        if (error) {
          console.error("[client/aprovacoes] query error:", error.message);
          state = "error";
        } else {
          const rows = data as (Omit<DbApprovalWithContent, "content_id"> & { content_id: string | null; metadata: Record<string, unknown> | null })[];

          // PROMPT LKT 23 (seção 8/9) — uma aprovação genérica
          // (content_id null) PENDENTE só pode continuar visível pro
          // cliente se o entregável que a originou ainda estiver
          // compartilhado e ainda apontar pra ela (`approval_id` igual).
          // Retirar o compartilhamento (ou trocar o material) desvincula
          // isso em updateOperationalTask -- aqui é onde essa
          // desvinculação de fato impede o cliente de VER o item, não só
          // de decidir sobre ele. Histórico (já decidido) nunca é
          // filtrado -- a decisão já aconteceu, escondê-la mentiria sobre
          // o que já foi feito.
          const pendingGenericTaskIds = rows
            .filter((r) => !r.content_id && r.status === "aguardando")
            .map((r) => (r.metadata as { operationalTaskId?: string } | null)?.operationalTaskId)
            .filter((id): id is string => !!id);

          let stillActionable = new Set<string>();
          if (pendingGenericTaskIds.length > 0) {
            const { data: taskRows } = await db
              .from("operational_tasks")
              .select("id, approval_id, brief")
              .in("id", pendingGenericTaskIds);
            stillActionable = new Set(
              (taskRows ?? [])
                .filter((t) => (t.brief as Record<string, unknown> | null)?.sharedWithClient === true)
                .map((t) => t.approval_id as string),
            );
          }

          const visibleRows = rows.filter((r) => {
            if (r.content_id || r.status !== "aguardando") return true;
            return stillActionable.has(r.id);
          });

          approvals = visibleRows.map(dbToUiApproval);
          state = "ok";
        }
      }
    } catch (e) {
      console.error("[client/aprovacoes] fetch error:", e);
      state = "error";
    }
  }

  let finalApprovals = approvals;
  if (state === "demo") {
    const demoRaw = getApprovalsByClient("client-1");
    finalApprovals = demoRaw.map((a) => ({
      id:           a.id,
      contentTitle: a.contentTitle,
      platform:     a.platform,
      preview:      (a as { preview?: string }).preview ?? "",
      deadline:     (a as { deadline?: string }).deadline ?? "Sem data definida",
      status:       a.status as "pending" | "approved" | "rejected",
    }));
  }

  return (
    <ClientAprovacoesContent
      initialApprovals={finalApprovals}
      state={state}
    />
  );
}
