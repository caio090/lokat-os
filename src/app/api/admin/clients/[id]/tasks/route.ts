import { NextResponse } from "next/server";
import { withMutationProtection } from "@/lib/workspaces/assert-not-preview";
import { authorizeClientWrite } from "@/lib/client-admin-write/authorize";
import { createSupabaseAdminClient, hasSupabaseServiceRoleKey } from "@/lib/supabase/server";
import { createOperationalTask } from "@/lib/operational-tasks";

/**
 * PROMPT LKT 18 (seção 14/15) — "+ Nova tarefa" no kanban aponta pra
 * /admin/operacional/tarefas/nova desde que o botão existe, mas essa
 * página (e qualquer rota de criação de operational_tasks) nunca
 * existiu -- confirmado por busca no código antes de implementar.
 * Mesma estratégia de autorização de /api/admin/clients/[id]/projects
 * (authorizeClientWrite -- Company-scoped, nunca confia só no
 * client_id do corpo da requisição).
 */
export const GET = async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await authorizeClientWrite(id);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const db = hasSupabaseServiceRoleKey() ? createSupabaseAdminClient() : null;
  if (!db) return NextResponse.json({ error: "server_not_configured" }, { status: 503 });

  const { data, error } = await db
    .from("operational_tasks")
    .select("id, title, description, status, priority, department, task_type, due_date, assigned_to, approval_id, client_notes, brief, created_at")
    .eq("client_id", auth.companyId)
    .order("created_at", { ascending: false })
    .limit(200);

  if (error) return NextResponse.json({ error: "Não foi possível listar as tarefas agora." }, { status: 500 });

  // PROMPT LKT 19/22 -- filtros opcionais por projeto e por entregável;
  // brief.projectId/brief.deliverableId nunca são FK reais (ver nota em
  // createOperationalTask/assertValidDeliverableLink), então o filtro é
  // em memória, nunca uma query SQL sobre um campo jsonb como se fosse coluna.
  const url = new URL(req.url);
  const projectId = url.searchParams.get("project");
  const deliverableId = url.searchParams.get("deliverable");
  const rows = (data ?? []) as Array<{ brief: Record<string, unknown> | null }>;
  let filtered = projectId ? rows.filter((r) => r.brief?.projectId === projectId) : rows;
  if (deliverableId) filtered = filtered.filter((r) => r.brief?.deliverableId === deliverableId);

  return NextResponse.json({ ok: true, tasks: filtered });
};

export const POST = withMutationProtection(async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await authorizeClientWrite(id);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }
  if (typeof body.title !== "string" || !body.title.trim()) {
    return NextResponse.json({ error: "title obrigatório" }, { status: 400 });
  }

  const db = hasSupabaseServiceRoleKey() ? createSupabaseAdminClient() : null;
  if (!db) return NextResponse.json({ error: "server_not_configured" }, { status: 503 });

  const result = await createOperationalTask(db, {
    clientId: auth.companyId,
    title: body.title,
    description: typeof body.description === "string" ? body.description : null,
    department: typeof body.department === "string" ? body.department : null,
    taskType: typeof body.taskType === "string" ? body.taskType : null,
    priority: typeof body.priority === "string" ? body.priority : null,
    assignedTo: typeof body.assignedTo === "string" ? body.assignedTo : null,
    dueDate: typeof body.dueDate === "string" ? body.dueDate : null,
    createdBy: auth.userId,
    origin: typeof body.origin === "string" ? body.origin : null,
    projectId: typeof body.projectId === "string" ? body.projectId : null,
    projectTitle: typeof body.projectTitle === "string" ? body.projectTitle : null,
    isDeliverable: body.isDeliverable === true,
    needsApproval: body.needsApproval === true,
    materialUrl: typeof body.materialUrl === "string" ? body.materialUrl : null,
    deliverableId: typeof body.deliverableId === "string" ? body.deliverableId : null,
  });

  if (!result.ok) {
    return NextResponse.json(
      { error: result.message ?? "Não foi possível criar a tarefa agora.", reason: result.reason },
      { status: result.reason === "validation_error" ? 400 : 500 },
    );
  }
  return NextResponse.json({ ok: true, id: result.id });
});
