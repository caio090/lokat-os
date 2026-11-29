"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Plus, FileCheck2, ListTodo, Link2, Pencil, Loader2, AlertCircle, UserCircle2, Share2, Send, CornerDownRight, X, History, RefreshCw, AlertTriangle } from "lucide-react";
import { STATUS_LABELS, TASK_PRIORITIES, TASK_STATUSES, isTaskOverdue } from "@/lib/operational-tasks";

export type TaskRow = {
  id: string;
  title: string;
  status: string;
  priority: string | null;
  due_date: string | null;
  assigned_to: string | null;
  approval_id?: string | null;
  client_notes?: string | null;
  brief: {
    isDeliverable?: boolean;
    needsApproval?: boolean;
    materialUrl?: string;
    deliverableId?: string;
    sharedWithClient?: boolean;
  } | null;
};

type TeamMember = { id: string; name: string | null; role: string };
type ApprovalInfo = { status: string; client_comment: string | null; approved_by: string | null; approved_at: string | null };
type SyncStatus = { inSync: boolean; mirrorExists: boolean };
type ApprovalHistoryEntry = {
  id: string; status: string; sentAt: string | null; decidedAt: string | null; decidedBy: string | null;
  comment: string | null; materialUrl: string | null; title: string | null; isCurrent: boolean; materialChangedSince: boolean;
};

/**
 * PROMPT LKT 20 (seção 5/7) — até esta rodada, uma tarefa/entregável só
 * podia ser criado, nunca editado de novo fora do kanban (que só move
 * status, não edita título/prazo/material). Este painel chama o PATCH
 * novo (/api/admin/clients/[id]/tasks/[taskId]) e atualiza a lista local
 * sem precisar recarregar a página -- a mudança sobrevive a um reload
 * de verdade porque já foi persistida no servidor antes de atualizar a UI.
 *
 * PROMPT LKT 22 (seção 5/7/9) — agrupa tarefas por entregável
 * (`brief.deliverableId`, nunca uma FK real -- ver nota em
 * assertValidDeliverableLink), permite compartilhar um entregável com o
 * cliente e enviar para aprovação real.
 */
export function ProjectTasksPanel({
  companyId, projectId, initialDeliverables, initialTasks, approvalsByTaskApprovalId, syncStatusByTaskId,
}: {
  companyId: string;
  projectId: string;
  initialDeliverables: TaskRow[];
  initialTasks: TaskRow[];
  approvalsByTaskApprovalId: Record<string, ApprovalInfo>;
  syncStatusByTaskId?: Record<string, SyncStatus>;
}) {
  const [deliverables, setDeliverables] = useState(initialDeliverables);
  const [tasks, setTasks] = useState(initialTasks);
  const [approvals, setApprovals] = useState(approvalsByTaskApprovalId);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [syncStatus, setSyncStatus] = useState<Record<string, SyncStatus>>(syncStatusByTaskId ?? {});

  useEffect(() => {
    fetch(`/api/admin/clients/${encodeURIComponent(companyId)}/team`)
      .then((r) => r.json())
      .then((d: { ok?: boolean; members?: TeamMember[] }) => { if (d.ok) setMembers(d.members ?? []); })
      .catch(() => undefined);
  }, [companyId]);

  function applyUpdate(updated: TaskRow) {
    const isDeliverable = updated.brief?.isDeliverable === true;
    setDeliverables((prev) => {
      const without = prev.filter((t) => t.id !== updated.id);
      return isDeliverable ? [updated, ...without] : without;
    });
    setTasks((prev) => {
      const without = prev.filter((t) => t.id !== updated.id);
      return !isDeliverable ? [updated, ...without] : without;
    });
    setEditingId(null);
  }

  function applyApproval(taskId: string, approvalId: string) {
    setDeliverables((prev) => prev.map((d) => d.id === taskId ? { ...d, approval_id: approvalId, status: "aguardando_cliente" } : d));
    setApprovals((prev) => ({ ...prev, [approvalId]: { status: "aguardando", client_comment: null, approved_by: null, approved_at: null } }));
  }

  // PROMPT LKT 23 (seção 6) — fecha o passo a mais que o LKT 22 deixou:
  // criar a tarefa já vinculada ao entregável, sem passar por "criar
  // solta -> editar -> selecionar o entregável". O vínculo nunca fica só
  // no estado local: `deliverableId` vai pro POST e é validado no
  // servidor (mesma `assertValidDeliverableLink` de sempre) antes de
  // aparecer aqui -- a lista só reflete o que o servidor já aceitou.
  function applyCreated(task: TaskRow) {
    setTasks((prev) => [task, ...prev]);
  }

  const newHref = (isDeliverable: boolean) =>
    `/admin/operacional/tarefas/nova?client=${companyId}&project=${projectId}&origin=projeto${isDeliverable ? "&isDeliverable=1" : ""}`;

  // Independentes: tarefas do projeto sem entregável-pai.
  const independentTasks = tasks.filter((t) => !t.brief?.deliverableId);
  const tasksByDeliverable = new Map<string, TaskRow[]>();
  for (const t of tasks) {
    const dId = t.brief?.deliverableId;
    if (!dId) continue;
    tasksByDeliverable.set(dId, [...(tasksByDeliverable.get(dId) ?? []), t]);
  }

  return (
    <>
      {notice && (
        <div className="mb-4 flex items-start gap-2 p-3 bg-amber-50 border border-amber-100 rounded-xl text-xs text-amber-700">
          <AlertCircle className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />
          <span className="flex-1">{notice}</span>
          <button onClick={() => setNotice(null)} className="text-amber-500 hover:text-amber-700"><X className="w-3.5 h-3.5" /></button>
        </div>
      )}
      <section className="bg-white rounded-2xl border border-gray-100 p-4 mb-4">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-xs font-black uppercase tracking-wide text-gray-500 flex items-center gap-1.5">
            <FileCheck2 className="w-3.5 h-3.5" /> Entregáveis
          </h2>
          <Link href={newHref(true)} className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-600">
            <Plus className="w-3 h-3" /> Novo entregável
          </Link>
        </div>
        {deliverables.length === 0 ? (
          <p className="text-xs text-gray-400 py-4 text-center">Nenhum entregável registrado para este projeto ainda.</p>
        ) : (
          <div className="space-y-3">
            {deliverables.map((d) => (
              <div key={d.id}>
                <TaskCard
                  task={d} companyId={companyId} members={members} editing={editingId === d.id}
                  onEdit={() => setEditingId(d.id)} onCancel={() => setEditingId(null)} onSaved={applyUpdate}
                  isDeliverableSection approval={d.approval_id ? approvals[d.approval_id] : undefined}
                  onSentForApproval={(approvalId) => applyApproval(d.id, approvalId)} onWarning={setNotice}
                  syncStatus={syncStatus[d.id]}
                  onResynced={() => setSyncStatus((prev) => ({ ...prev, [d.id]: { inSync: true, mirrorExists: true } }))}
                />
                {(tasksByDeliverable.get(d.id) ?? []).length > 0 && (
                  <div className="ml-5 mt-1.5 space-y-1.5 border-l-2 border-gray-100 pl-3">
                    {(tasksByDeliverable.get(d.id) ?? []).map((t) => (
                      <TaskCard
                        key={t.id} task={t} companyId={companyId} members={members} editing={editingId === t.id}
                        onEdit={() => setEditingId(t.id)} onCancel={() => setEditingId(null)} onSaved={applyUpdate}
                        isDeliverableSection={false} deliverables={deliverables} compact onWarning={setNotice}
                      />
                    ))}
                  </div>
                )}
                <div className="ml-5 mt-1.5">
                  <AddTaskInline companyId={companyId} projectId={projectId} deliverableId={d.id} members={members} onCreated={applyCreated} />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="bg-white rounded-2xl border border-gray-100 p-4">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-xs font-black uppercase tracking-wide text-gray-500 flex items-center gap-1.5">
            <ListTodo className="w-3.5 h-3.5" /> Tarefas independentes
          </h2>
          <Link href={newHref(false)} className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-600">
            <Plus className="w-3 h-3" /> Nova tarefa
          </Link>
        </div>
        {independentTasks.length === 0 ? (
          <p className="text-xs text-gray-400 py-4 text-center">Nenhuma tarefa independente ligada a este projeto ainda.</p>
        ) : (
          <div className="space-y-1.5">
            {independentTasks.map((t) => (
              <TaskCard key={t.id} task={t} companyId={companyId} members={members} editing={editingId === t.id}
                onEdit={() => setEditingId(t.id)} onCancel={() => setEditingId(null)} onSaved={applyUpdate}
                isDeliverableSection={false} deliverables={deliverables} onWarning={setNotice} />
            ))}
          </div>
        )}
      </section>
    </>
  );
}

function AddTaskInline({
  companyId, projectId, deliverableId, members, onCreated,
}: {
  companyId: string; projectId: string; deliverableId: string; members: TeamMember[]; onCreated: (t: TaskRow) => void;
}) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [priority, setPriority] = useState("media");
  const [dueDate, setDueDate] = useState("");
  const [assignedTo, setAssignedTo] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function create() {
    if (!title.trim()) { setError("Título é obrigatório."); return; }
    setSaving(true);
    setError("");
    try {
      const res = await fetch(`/api/admin/clients/${encodeURIComponent(companyId)}/tasks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(), priority, dueDate: dueDate || undefined, assignedTo: assignedTo || undefined,
          projectId, deliverableId,
        }),
      });
      const data = await res.json() as { ok?: boolean; error?: string; id?: string };
      if (!res.ok || !data.ok || !data.id) { setError(data.error ?? "Não foi possível criar a tarefa agora."); return; }
      onCreated({
        id: data.id, title: title.trim(), status: "backlog", priority, due_date: dueDate || null, assigned_to: assignedTo || null,
        brief: { deliverableId },
      });
      setTitle(""); setPriority("media"); setDueDate(""); setAssignedTo(""); setOpen(false);
    } catch {
      setError("Erro de rede. Tente novamente.");
    } finally {
      setSaving(false);
    }
  }

  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-600">
        <Plus className="w-3 h-3" /> Adicionar tarefa
      </button>
    );
  }

  return (
    <div className="border border-indigo-200 rounded-xl p-2.5 text-xs space-y-2 bg-indigo-50/30">
      {error && <p className="flex items-center gap-1.5 text-red-600"><AlertCircle className="w-3 h-3" /> {error}</p>}
      <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="O que precisa ser feito" className="w-full text-sm border border-gray-200 rounded-lg px-2.5 py-1.5 outline-none focus:border-indigo-400" />
      <div className="flex flex-wrap gap-2">
        <select value={priority} onChange={(e) => setPriority(e.target.value)} className="text-xs border border-gray-200 rounded-lg px-2 py-1.5 bg-white">
          {(TASK_PRIORITIES as readonly string[]).map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
        <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="text-xs border border-gray-200 rounded-lg px-2 py-1.5" />
        <select value={assignedTo} onChange={(e) => setAssignedTo(e.target.value)} className="text-xs border border-gray-200 rounded-lg px-2 py-1.5 bg-white">
          <option value="">Sem responsável</option>
          {members.map((m) => <option key={m.id} value={m.id}>{m.name ?? m.id}</option>)}
        </select>
      </div>
      <div className="flex gap-2 pt-1">
        <button onClick={() => void create()} disabled={saving} className="px-3 py-1.5 bg-indigo-600 text-white rounded-lg font-bold flex items-center gap-1.5 disabled:opacity-50">
          {saving && <Loader2 className="w-3 h-3 animate-spin" />} Adicionar
        </button>
        <button onClick={() => { setOpen(false); setError(""); }} className="px-2 py-1.5 text-gray-500 flex items-center gap-1">
          <X className="w-3 h-3" /> Cancelar
        </button>
      </div>
    </div>
  );
}

function TaskCard({
  task, companyId, members, editing, onEdit, onCancel, onSaved, isDeliverableSection, deliverables, compact, approval, onSentForApproval, onWarning,
  syncStatus, onResynced,
}: {
  task: TaskRow; companyId: string; members: TeamMember[]; editing: boolean;
  onEdit: () => void; onCancel: () => void; onSaved: (t: TaskRow) => void; isDeliverableSection: boolean;
  deliverables?: TaskRow[]; compact?: boolean; approval?: ApprovalInfo;
  onSentForApproval?: (approvalId: string) => void;
  onWarning?: (message: string) => void;
  syncStatus?: SyncStatus;
  onResynced?: () => void;
}) {
  const [title, setTitle] = useState(task.title);
  const [status, setStatus] = useState(task.status);
  const [priority, setPriority] = useState(task.priority ?? "media");
  const [dueDate, setDueDate] = useState(task.due_date ?? "");
  const [assignedTo, setAssignedTo] = useState(task.assigned_to ?? "");
  const [needsApproval, setNeedsApproval] = useState(task.brief?.needsApproval === true);
  const [materialUrl, setMaterialUrl] = useState(task.brief?.materialUrl ?? "");
  const [isDeliverable, setIsDeliverable] = useState(isDeliverableSection);
  const [deliverableId, setDeliverableId] = useState(task.brief?.deliverableId ?? "");
  const [sharedWithClient, setSharedWithClient] = useState(task.brief?.sharedWithClient === true);
  const [clientNotes, setClientNotes] = useState(task.client_notes ?? "");
  const [saving, setSaving] = useState(false);
  const [sendingApproval, setSendingApproval] = useState(false);
  const [error, setError] = useState("");
  const [resyncing, setResyncing] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const [history, setHistory] = useState<ApprovalHistoryEntry[] | null>(null);

  async function resync() {
    setResyncing(true);
    try {
      const res = await fetch(`/api/admin/clients/${encodeURIComponent(companyId)}/tasks/${encodeURIComponent(task.id)}/resync`, { method: "POST" });
      const data = await res.json() as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) { onWarning?.(data.error ?? "Não foi possível sincronizar agora."); return; }
      onResynced?.();
    } catch {
      onWarning?.("Erro de rede ao sincronizar. Tente novamente.");
    } finally {
      setResyncing(false);
    }
  }

  async function toggleHistory() {
    const next = !historyOpen;
    setHistoryOpen(next);
    if (next && history === null) {
      setHistoryLoading(true);
      setHistoryError("");
      try {
        const res = await fetch(`/api/admin/clients/${encodeURIComponent(companyId)}/tasks/${encodeURIComponent(task.id)}/approvals`);
        const data = await res.json() as { ok?: boolean; history?: ApprovalHistoryEntry[]; error?: string };
        if (!res.ok || !data.ok) { setHistoryError(data.error ?? "Não foi possível carregar o histórico."); return; }
        setHistory(data.history ?? []);
      } catch {
        setHistoryError("Erro de rede ao carregar o histórico.");
      } finally {
        setHistoryLoading(false);
      }
    }
  }

  async function save() {
    if (!title.trim()) { setError("Título não pode ficar vazio."); return; }
    setSaving(true);
    setError("");
    try {
      const res = await fetch(`/api/admin/clients/${encodeURIComponent(companyId)}/tasks/${encodeURIComponent(task.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          status,
          priority,
          dueDate: dueDate || null,
          assignedTo: assignedTo || null,
          needsApproval: isDeliverable ? needsApproval : false,
          materialUrl: materialUrl.trim() || null,
          isDeliverable,
          deliverableId: isDeliverable ? null : (deliverableId || null),
          sharedWithClient: isDeliverable ? sharedWithClient : false,
          clientNotes: clientNotes.trim() || null,
        }),
      });
      const data = await res.json() as { ok?: boolean; error?: string; syncWarning?: string | null; approvalDetached?: boolean };
      if (!res.ok || !data.ok) { setError(data.error ?? "Não foi possível salvar agora."); return; }
      // PROMPT LKT 23 (seção 8) — o update principal pode ter sido salvo
      // mesmo que o espelho pro portal tenha falhado (duas escritas, sem
      // transação real -- ver nota em syncDeliverableToClientPortal).
      // Nunca mostramos isso como sucesso silencioso.
      if (data.syncWarning) {
        onWarning?.(`Tarefa salva, mas o portal do cliente pode estar desatualizado: ${data.syncWarning}`);
      } else if (data.approvalDetached) {
        onWarning?.("O material/compartilhamento mudou -- a aprovação anterior deste entregável foi desvinculada. Envie novamente para o cliente decidir sobre a versão atual.");
      }
      onSaved({
        ...task, title: title.trim(), status, priority, due_date: dueDate || null, assigned_to: assignedTo || null,
        client_notes: clientNotes.trim() || null,
        approval_id: data.approvalDetached ? null : task.approval_id,
        brief: {
          ...task.brief, isDeliverable, needsApproval: isDeliverable ? needsApproval : undefined,
          materialUrl: materialUrl.trim() || undefined,
          deliverableId: isDeliverable ? undefined : (deliverableId || undefined),
          sharedWithClient: isDeliverable ? (sharedWithClient || undefined) : undefined,
        },
      });
    } catch {
      setError("Erro de rede. Tente novamente.");
    } finally {
      setSaving(false);
    }
  }

  async function sendForApproval() {
    setSendingApproval(true);
    setError("");
    try {
      const res = await fetch(`/api/admin/clients/${encodeURIComponent(companyId)}/tasks/${encodeURIComponent(task.id)}/send-approval`, {
        method: "POST",
      });
      const data = await res.json() as { ok?: boolean; error?: string; approvalId?: string };
      if (!res.ok || !data.ok || !data.approvalId) { setError(data.error ?? "Não foi possível enviar agora."); return; }
      onSentForApproval?.(data.approvalId);
    } catch {
      setError("Erro de rede. Tente novamente.");
    } finally {
      setSendingApproval(false);
    }
  }

  const otherDeliverables = (deliverables ?? []).filter((d) => d.id !== task.id);

  if (editing) {
    return (
      <div className="border border-indigo-200 rounded-xl p-3 text-xs space-y-2 bg-indigo-50/30">
        {error && <p className="flex items-center gap-1.5 text-red-600"><AlertCircle className="w-3 h-3" /> {error}</p>}
        <input value={title} onChange={(e) => setTitle(e.target.value)} className="w-full text-sm border border-gray-200 rounded-lg px-2.5 py-1.5 outline-none focus:border-indigo-400" />
        <div className="flex flex-wrap gap-2">
          <select value={status} onChange={(e) => setStatus(e.target.value)} className="text-xs border border-gray-200 rounded-lg px-2 py-1.5 bg-white">
            {TASK_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABELS[s] ?? s}</option>)}
          </select>
          <select value={priority} onChange={(e) => setPriority(e.target.value)} className="text-xs border border-gray-200 rounded-lg px-2 py-1.5 bg-white">
            {(TASK_PRIORITIES as readonly string[]).map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
          <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="text-xs border border-gray-200 rounded-lg px-2 py-1.5" />
        </div>
        <select value={assignedTo} onChange={(e) => setAssignedTo(e.target.value)} className="w-full text-xs border border-gray-200 rounded-lg px-2 py-1.5 bg-white">
          <option value="">Sem responsável definido</option>
          {members.map((m) => <option key={m.id} value={m.id}>{m.name ?? m.id}</option>)}
        </select>
        <label className="flex items-center gap-2 text-xs text-gray-700">
          <input type="checkbox" checked={isDeliverable} onChange={(e) => setIsDeliverable(e.target.checked)} />
          É um entregável do projeto contratado
        </label>
        {isDeliverable ? (
          <>
            <label className="flex items-center gap-2 text-xs text-gray-700">
              <input type="checkbox" checked={needsApproval} onChange={(e) => setNeedsApproval(e.target.checked)} />
              Precisa de aprovação do cliente
            </label>
            <input value={materialUrl} onChange={(e) => setMaterialUrl(e.target.value)} placeholder="Link do material" className="w-full text-xs border border-gray-200 rounded-lg px-2.5 py-1.5" />
            <label className="flex items-center gap-2 text-xs text-gray-700">
              <input type="checkbox" checked={sharedWithClient} onChange={(e) => setSharedWithClient(e.target.checked)} />
              Compartilhar com o cliente (aparece no portal)
            </label>
            <textarea
              value={clientNotes} onChange={(e) => setClientNotes(e.target.value)} rows={2}
              placeholder="Notas visíveis ao cliente (nunca inclua informação interna)"
              className="w-full text-xs border border-gray-200 rounded-lg px-2.5 py-1.5"
            />
          </>
        ) : (
          <select value={deliverableId} onChange={(e) => setDeliverableId(e.target.value)} className="w-full text-xs border border-gray-200 rounded-lg px-2 py-1.5 bg-white">
            <option value="">Tarefa independente (sem entregável-pai)</option>
            {otherDeliverables.map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}
          </select>
        )}
        <div className="flex gap-2 pt-1">
          <button onClick={() => void save()} disabled={saving} className="px-3 py-1.5 bg-indigo-600 text-white rounded-lg font-bold flex items-center gap-1.5 disabled:opacity-50">
            {saving && <Loader2 className="w-3 h-3 animate-spin" />} Salvar
          </button>
          <button onClick={onCancel} className="px-3 py-1.5 text-gray-500">Cancelar</button>
        </div>
      </div>
    );
  }

  const canSendForApproval = isDeliverableSection && task.brief?.sharedWithClient === true && !!task.brief?.materialUrl && approval?.status !== "aguardando";

  return (
    <div className={`border border-gray-100 rounded-xl p-3 text-xs ${compact ? "bg-gray-50/60" : ""}`}>
      <div className="flex items-center justify-between gap-2">
        <p className="font-medium text-gray-800 flex items-center gap-1">
          {compact && <CornerDownRight className="w-3 h-3 text-gray-300" />}
          {task.title}
        </p>
        <div className="flex items-center gap-2 flex-shrink-0">
          <span className="text-[10px] font-bold text-gray-500">{STATUS_LABELS[task.status] ?? task.status}</span>
          <button onClick={onEdit} className="text-gray-400 hover:text-indigo-600" title="Editar">
            <Pencil className="w-3 h-3" />
          </button>
        </div>
      </div>
      <div className="flex flex-wrap gap-x-3 gap-y-1 mt-1 text-[11px] text-gray-500">
        <span className="flex items-center gap-1">
          <UserCircle2 className="w-3 h-3" />
          {task.assigned_to ? (members.find((m) => m.id === task.assigned_to)?.name ?? "Responsável sem nome cadastrado") : "Sem responsável definido"}
        </span>
        {task.due_date && (
          <span className={isTaskOverdue(task.due_date) && task.status !== "concluido" ? "text-red-600 font-semibold" : undefined}>
            Prazo: {new Date(task.due_date).toLocaleDateString("pt-BR")}
            {isTaskOverdue(task.due_date) && task.status !== "concluido" ? " · Atrasado" : ""}
          </span>
        )}
        {task.brief?.needsApproval && <span className="text-amber-600">Precisa de aprovação do cliente</span>}
        {task.brief?.materialUrl && (
          <a href={task.brief.materialUrl} target="_blank" rel="noreferrer" className="text-indigo-600 flex items-center gap-1 hover:underline">
            <Link2 className="w-3 h-3" /> Material
          </a>
        )}
        {isDeliverableSection && (
          <span className={`flex items-center gap-1 ${task.brief?.sharedWithClient ? "text-emerald-600" : "text-gray-400"}`}>
            <Share2 className="w-3 h-3" /> {task.brief?.sharedWithClient ? "Compartilhado com o cliente" : "Interno (não visível ao cliente)"}
          </span>
        )}
      </div>
      {isDeliverableSection && approval && (
        <div className={`mt-2 text-[11px] rounded-lg px-2.5 py-1.5 ${
          approval.status === "aguardando" ? "bg-amber-50 text-amber-700" :
          approval.status === "aprovado" ? "bg-emerald-50 text-emerald-700" :
          "bg-red-50 text-red-700"
        }`}>
          {approval.status === "aguardando" && "Aguardando decisão do cliente."}
          {approval.status === "aprovado" && `Aprovado pelo cliente${approval.approved_by ? ` (${approval.approved_by})` : ""}.`}
          {approval.status === "alteracao_solicitada" && `Ajuste solicitado pelo cliente${approval.client_comment ? `: "${approval.client_comment}"` : "."}`}
          {approval.status === "reprovado" && "Reprovado pelo cliente."}
        </div>
      )}
      {isDeliverableSection && canSendForApproval && (
        <button onClick={() => void sendForApproval()} disabled={sendingApproval}
          className="mt-2 inline-flex items-center gap-1.5 text-[11px] font-bold text-indigo-600 disabled:opacity-50">
          {sendingApproval ? <Loader2 className="w-3 h-3 animate-spin" /> : <Send className="w-3 h-3" />}
          Enviar para aprovação do cliente
        </button>
      )}
      {isDeliverableSection && syncStatus && !syncStatus.inSync && (
        <div className="mt-2 flex items-center gap-2 text-[11px] bg-red-50 text-red-700 rounded-lg px-2.5 py-1.5">
          <AlertTriangle className="w-3 h-3 flex-shrink-0" />
          <span className="flex-1">
            {syncStatus.mirrorExists
              ? "O portal do cliente pode estar mostrando uma versão desatualizada deste entregável."
              : "Este entregável ainda não apareceu no portal do cliente."}
          </span>
          <button onClick={() => void resync()} disabled={resyncing} className="font-bold flex items-center gap-1 flex-shrink-0 disabled:opacity-50">
            {resyncing ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw className="w-3 h-3" />} Sincronizar agora
          </button>
        </div>
      )}
      {isDeliverableSection && (
        <div className="mt-2">
          <button onClick={() => void toggleHistory()} className="inline-flex items-center gap-1.5 text-[11px] font-bold text-gray-500 hover:text-gray-800">
            <History className="w-3 h-3" /> {historyOpen ? "Ocultar histórico de aprovação" : "Ver histórico de aprovação"}
          </button>
          {historyOpen && (
            <div className="mt-1.5 border border-gray-100 rounded-lg p-2.5 bg-gray-50/60 space-y-2">
              {historyLoading && <p className="text-[11px] text-gray-400 flex items-center gap-1.5"><Loader2 className="w-3 h-3 animate-spin" /> Carregando histórico...</p>}
              {!historyLoading && historyError && (
                <p className="text-[11px] text-red-600 flex items-center gap-1.5"><AlertCircle className="w-3 h-3" /> {historyError}</p>
              )}
              {!historyLoading && !historyError && history !== null && history.length === 0 && (
                <p className="text-[11px] text-gray-400">Nenhuma solicitação de aprovação foi enviada ainda para este entregável.</p>
              )}
              {!historyLoading && !historyError && history !== null && history.map((h) => (
                <div key={h.id} className="text-[11px] border-l-2 border-gray-200 pl-2">
                  <p className="font-bold text-gray-700 flex items-center gap-1.5 flex-wrap">
                    {HISTORY_STATUS_LABEL[h.status] ?? h.status}
                    {h.isCurrent && <span className="text-[9px] font-bold text-indigo-600 bg-indigo-50 rounded-full px-1.5 py-0.5">Atual</span>}
                    {!h.isCurrent && <span className="text-[9px] font-bold text-gray-500 bg-gray-100 rounded-full px-1.5 py-0.5">Solicitação anterior</span>}
                  </p>
                  <p className="text-gray-500">
                    Enviado {h.sentAt ? new Date(h.sentAt).toLocaleString("pt-BR") : "em data não registrada"}
                    {h.decidedAt && ` · decidido ${new Date(h.decidedAt).toLocaleString("pt-BR")}${h.decidedBy ? ` por ${h.decidedBy}` : ""}`}
                  </p>
                  {h.comment && <p className="text-gray-600 mt-0.5">Comentário: &ldquo;{h.comment}&rdquo;</p>}
                  {h.materialChangedSince && (
                    <p className="text-amber-600 mt-0.5 flex items-center gap-1"><AlertTriangle className="w-3 h-3" /> Material alterado depois desta decisão.</p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      {error && <p className="flex items-center gap-1.5 text-red-600 mt-1.5"><AlertCircle className="w-3 h-3" /> {error}</p>}
    </div>
  );
}

const HISTORY_STATUS_LABEL: Record<string, string> = {
  aguardando: "Aguardando avaliação",
  aprovado: "Aprovado",
  alteracao_solicitada: "Ajustes solicitados",
  reprovado: "Reprovado",
};
