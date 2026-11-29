import { NextResponse } from "next/server";
import { withMutationProtection } from "@/lib/workspaces/assert-not-preview";
import { resolveCurrentClient } from "@/lib/client/resolve-client";
import { createSupabaseAdminClient, hasSupabaseServiceRoleKey } from "@/lib/supabase/server";
import { recordClientApprovalDecision } from "@/lib/operational-tasks";

/**
 * PROMPT LKT 22 (seção 9/18) — decisão real do cliente sobre uma
 * aprovação, escrita pelo servidor com o cliente resolvido pela SESSÃO
 * autenticada (`resolveCurrentClient()`), nunca por um `client_id`
 * enviado no corpo/URL. Corrige de passagem um bug real encontrado
 * nesta rodada: o fluxo anterior de /client/aprovacoes escrevia direto
 * em `approvals` pelo cliente anônimo/RLS (`current_client_id()`), que
 * depende de `clients.owner_id` -- confirmado por consulta direta que
 * NENHUM perfil `cliente` real de produção tem esse vínculo (o modelo
 * real usa `profiles.client_id`). Ou seja, a escrita de aprovação pelo
 * cliente estava silenciosamente não-operante em produção; esta rota
 * usa service role + autorização manual, igual ao resto do admin.
 */
export const POST = withMutationProtection(async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id: approvalId } = await params;

  const resolved = await resolveCurrentClient();
  if (!resolved || !resolved.clientId) {
    return NextResponse.json({ error: "Sessão de cliente não encontrada." }, { status: 401 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }
  if (body.decision !== "aprovado" && body.decision !== "alteracao_solicitada") {
    return NextResponse.json({ error: "Decisão inválida." }, { status: 400 });
  }

  const db = hasSupabaseServiceRoleKey() ? createSupabaseAdminClient() : null;
  if (!db) return NextResponse.json({ error: "server_not_configured" }, { status: 503 });

  const decidedByLabel = ((resolved.profile?.name as string | undefined) ?? resolved.userEmail ?? resolved.userId) as string;

  const result = await recordClientApprovalDecision(db, {
    approvalId,
    clientId: resolved.clientId,
    decision: body.decision,
    comment: typeof body.comment === "string" ? body.comment : null,
    decidedByLabel,
  });

  if (!result.ok) {
    const status = (result.reason === "not_found" || result.reason === "not_shared") ? 404
      : result.reason === "validation_error" ? 400
      : result.reason === "already_decided" ? 409
      : 500;
    return NextResponse.json({ error: result.message ?? "Não foi possível registrar a decisão agora.", reason: result.reason }, { status });
  }
  return NextResponse.json({ ok: true });
});
