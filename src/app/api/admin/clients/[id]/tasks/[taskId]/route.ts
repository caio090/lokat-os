import { NextResponse } from "next/server";
import { withMutationProtection } from "@/lib/workspaces/assert-not-preview";
import { authorizeClientWrite } from "@/lib/client-admin-write/authorize";
import { createSupabaseAdminClient, hasSupabaseServiceRoleKey } from "@/lib/supabase/server";
import { updateOperationalTask } from "@/lib/operational-tasks";

/**
 * PROMPT LKT 20 (seção 5/7) — até esta rota existir, uma tarefa ou
 * entregável criado pela interface (/admin/operacional/tarefas/nova,
 * PROMPT LKT 18/19) nunca podia ser editado de novo -- confirmado que
 * não havia PATCH nenhum pra operational_tasks fora do drag-and-drop de
 * status do kanban. Mesma autorização Company-scoped das rotas irmãs
 * (.../projects, .../tasks) -- nunca confia em client_id vindo do corpo.
 */
export const PATCH = withMutationProtection(async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string; taskId: string }> },
) {
  const { id, taskId } = await params;
  const auth = await authorizeClientWrite(id);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const db = hasSupabaseServiceRoleKey() ? createSupabaseAdminClient() : null;
  if (!db) return NextResponse.json({ error: "server_not_configured" }, { status: 503 });

  const result = await updateOperationalTask(db, taskId, auth.companyId, {
    title: typeof body.title === "string" ? body.title : undefined,
    description: typeof body.description === "string" ? body.description : (body.description === null ? null : undefined),
    priority: typeof body.priority === "string" ? body.priority : undefined,
    dueDate: typeof body.dueDate === "string" ? body.dueDate : (body.dueDate === null ? null : undefined),
    assignedTo: typeof body.assignedTo === "string" ? body.assignedTo : (body.assignedTo === null ? null : undefined),
    needsApproval: typeof body.needsApproval === "boolean" ? body.needsApproval : undefined,
    materialUrl: typeof body.materialUrl === "string" ? body.materialUrl : (body.materialUrl === null ? null : undefined),
    isDeliverable: typeof body.isDeliverable === "boolean" ? body.isDeliverable : undefined,
    status: typeof body.status === "string" ? body.status : undefined,
    deliverableId: typeof body.deliverableId === "string" ? body.deliverableId : (body.deliverableId === null ? null : undefined),
    sharedWithClient: typeof body.sharedWithClient === "boolean" ? body.sharedWithClient : undefined,
    clientNotes: typeof body.clientNotes === "string" ? body.clientNotes : (body.clientNotes === null ? null : undefined),
  });

  if (!result.ok) {
    const status = result.reason === "not_found" ? 404
      : (result.reason === "validation_error" || result.reason === "transition_blocked") ? 400
      : 500;
    return NextResponse.json({ error: result.message ?? "Não foi possível atualizar a tarefa agora.", reason: result.reason }, { status });
  }
  return NextResponse.json({ ok: true, syncWarning: result.syncWarning ?? null });
});
