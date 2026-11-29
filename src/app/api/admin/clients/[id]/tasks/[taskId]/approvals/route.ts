import { NextResponse } from "next/server";
import { authorizeClientWrite } from "@/lib/client-admin-write/authorize";
import { createSupabaseAdminClient, hasSupabaseServiceRoleKey } from "@/lib/supabase/server";
import { getApprovalHistoryForDeliverable } from "@/lib/operational-tasks";

/**
 * PROMPT LKT 24 (seção 5) — leitura (nunca mutação) do histórico real de
 * solicitações de aprovação de um entregável. Mesma autorização
 * Company-scoped das rotas irmãs (authorizeClientWrite) -- nunca confia
 * em client_id vindo da URL/corpo.
 */
export const GET = async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string; taskId: string }> },
) {
  const { id, taskId } = await params;
  const auth = await authorizeClientWrite(id);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const db = hasSupabaseServiceRoleKey() ? createSupabaseAdminClient() : null;
  if (!db) return NextResponse.json({ error: "server_not_configured" }, { status: 503 });

  const result = await getApprovalHistoryForDeliverable(db, taskId, auth.companyId);
  if (!result.ok) {
    return NextResponse.json(
      { error: result.message ?? "Não foi possível carregar o histórico agora.", reason: result.reason },
      { status: result.reason === "not_found" ? 404 : 500 },
    );
  }
  return NextResponse.json({ ok: true, history: result.history });
};
