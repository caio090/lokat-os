import { NextResponse } from "next/server";
import { withMutationProtection } from "@/lib/workspaces/assert-not-preview";
import { authorizeClientWrite } from "@/lib/client-admin-write/authorize";
import { createSupabaseAdminClient, hasSupabaseServiceRoleKey } from "@/lib/supabase/server";
import { sendDeliverableForApproval } from "@/lib/operational-tasks";

/**
 * PROMPT LKT 22 (seção 9) — ação da equipe pra abrir uma aprovação real
 * (tabela `approvals`, nunca o indicador `brief.needsApproval`) sobre um
 * entregável já compartilhado com o cliente. Mesma autorização
 * Company-scoped das rotas irmãs -- nunca confia em client_id do corpo.
 */
export const POST = withMutationProtection(async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string; taskId: string }> },
) {
  const { id, taskId } = await params;
  const auth = await authorizeClientWrite(id);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const db = hasSupabaseServiceRoleKey() ? createSupabaseAdminClient() : null;
  if (!db) return NextResponse.json({ error: "server_not_configured" }, { status: 503 });

  const result = await sendDeliverableForApproval(db, taskId, auth.companyId);
  if (!result.ok) {
    const status = result.reason === "not_found" ? 404 : result.reason === "validation_error" ? 400 : 500;
    return NextResponse.json({ error: result.message ?? "Não foi possível enviar para aprovação agora.", reason: result.reason }, { status });
  }
  return NextResponse.json({ ok: true, approvalId: result.approvalId });
});
