import { NextResponse } from "next/server";
import { withMutationProtection } from "@/lib/workspaces/assert-not-preview";
import { authorizeClientWrite } from "@/lib/client-admin-write/authorize";
import { createSupabaseAdminClient, hasSupabaseServiceRoleKey } from "@/lib/supabase/server";
import { syncDeliverableToClientPortal } from "@/lib/client-project-tasks-sync";

/**
 * PROMPT LKT 24 (seção 8) — reparo de sincronização pedido pela equipe.
 * Usa o estado ATUAL de `operational_tasks` (fonte real) como
 * referência -- nunca um valor enviado pelo corpo da requisição.
 * Idempotente por construção: `syncDeliverableToClientPortal` upserta
 * pelo MESMO id (nunca insere linha nova), então repetir esta chamada
 * nunca duplica o espelho.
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

  const { data: task, error: fetchError } = await db
    .from("operational_tasks")
    .select("id, client_id, title, due_date, status, client_notes, brief")
    .eq("id", taskId)
    .maybeSingle();
  if (fetchError) return NextResponse.json({ error: fetchError.message }, { status: 500 });
  if (!task || task.client_id !== auth.companyId) {
    return NextResponse.json({ error: "Entregável não encontrado para este cliente." }, { status: 404 });
  }
  const brief = (task.brief as Record<string, unknown> | null) ?? null;
  if (brief?.isDeliverable !== true) {
    return NextResponse.json({ error: "Só um entregável pode ser sincronizado com o portal." }, { status: 400 });
  }

  const result = await syncDeliverableToClientPortal(db, {
    id: task.id as string,
    client_id: task.client_id as string,
    title: task.title as string,
    due_date: task.due_date as string | null,
    status: task.status as string,
    client_notes: task.client_notes as string | null,
    brief,
  });

  if (!result.ok) {
    return NextResponse.json({ ok: false, error: result.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
});
