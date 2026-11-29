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

export default async function ClientAprovacoesPage() {
  let approvals: UiApproval[] | null = null;
  let isDemo = true;

  if (isSupabaseConfigured && hasSupabaseServiceRoleKey()) {
    try {
      const resolved = await resolveCurrentClient();
      if (resolved?.clientId) {
        const db = createSupabaseAdminClient();
        const { data } = await db
          .from("approvals")
          .select("*, content_items(id, title, type, channel, caption, status, scheduled_date)")
          .eq("client_id", resolved.clientId)
          .order("created_at", { ascending: false });
        if (data) {
          approvals = (data as (Omit<DbApprovalWithContent, "content_id"> & { content_id: string | null })[]).map(dbToUiApproval);
          isDemo = false;
        }
      }
    } catch (e) {
      console.error("[client/aprovacoes] fetch error:", e);
    }
  }

  const demoRaw = getApprovalsByClient("client-1");
  const demoApprovals: UiApproval[] = demoRaw.map((a) => ({
    id:           a.id,
    contentTitle: a.contentTitle,
    platform:     a.platform,
    preview:      (a as { preview?: string }).preview ?? "",
    deadline:     (a as { deadline?: string }).deadline ?? "Sem data definida",
    status:       a.status as "pending" | "approved" | "rejected",
  }));

  return (
    <ClientAprovacoesContent
      initialApprovals={approvals ?? demoApprovals}
      isDemo={isDemo}
    />
  );
}
