"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Plus, FileCheck2, ListTodo, Link2, Pencil, Loader2, AlertCircle, UserCircle2 } from "lucide-react";
import { STATUS_LABELS, TASK_PRIORITIES, TASK_STATUSES, isTaskOverdue } from "@/lib/operational-tasks";

export type TaskRow = {
  id: string;
  title: string;
  status: string;
  priority: string | null;
  due_date: string | null;
  assigned_to: string | null;
  brief: { isDeliverable?: boolean; needsApproval?: boolean; materialUrl?: string } | null;
};

type TeamMember = { id: string; name: string | null; role: string };

/**
 * PROMPT LKT 20 (seção 5/7) — até esta rodada, uma tarefa/entregável só
 * podia ser criado, nunca editado de novo fora do kanban (que só move
 * status, não edita título/prazo/material). Este painel chama o PATCH
 * novo (/api/admin/clients/[id]/tasks/[taskId]) e atualiza a lista local
 * sem precisar recarregar a página -- a mudança sobrevive a um reload
 * de verdade porque já foi persistida no servidor antes de atualizar a UI.
 */
export function ProjectTasksPanel({
  companyId, projectId, initialDeliverables, initialTasks,
}: {
  companyId: string;
  projectId: string;
  initialDeliverables: TaskRow[];
  initialTasks: TaskRow[];
}) {
  const [deliverables, setDeliverables] = useState(initialDeliverables);
  const [tasks, setTasks] = useState(initialTasks);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [members, setMembers] = useState<TeamMember[]>([]);

  // PROMPT LKT 21 (seção 7) -- lista real de responsáveis elegíveis
  // (nunca cliente, nunca arquivado/excluído). Carregada uma vez pro
  // projeto inteiro, não por card, pra não repetir a mesma consulta.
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

  const newHref = (isDeliverable: boolean) =>
    `/admin/operacional/tarefas/nova?client=${companyId}&project=${projectId}&origin=projeto${isDeliverable ? "&isDeliverable=1" : ""}`;

  return (
    <>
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
          <div className="space-y-2">
            {deliverables.map((d) => (
              <TaskCard key={d.id} task={d} companyId={companyId} members={members} editing={editingId === d.id}
                onEdit={() => setEditingId(d.id)} onCancel={() => setEditingId(null)} onSaved={applyUpdate} isDeliverableSection />
            ))}
          </div>
        )}
      </section>

      <section className="bg-white rounded-2xl border border-gray-100 p-4">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-xs font-black uppercase tracking-wide text-gray-500 flex items-center gap-1.5">
            <ListTodo className="w-3.5 h-3.5" /> Tarefas
          </h2>
          <Link href={newHref(false)} className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-600">
            <Plus className="w-3 h-3" /> Nova tarefa
          </Link>
        </div>
        {tasks.length === 0 ? (
          <p className="text-xs text-gray-400 py-4 text-center">Nenhuma tarefa ligada a este projeto ainda.</p>
        ) : (
          <div className="space-y-1.5">
            {tasks.map((t) => (
              <TaskCard key={t.id} task={t} companyId={companyId} members={members} editing={editingId === t.id}
                onEdit={() => setEditingId(t.id)} onCancel={() => setEditingId(null)} onSaved={applyUpdate} isDeliverableSection={false} />
            ))}
          </div>
        )}
      </section>
    </>
  );
}

function TaskCard({
  task, companyId, members, editing, onEdit, onCancel, onSaved, isDeliverableSection,
}: {
  task: TaskRow; companyId: string; members: TeamMember[]; editing: boolean;
  onEdit: () => void; onCancel: () => void; onSaved: (t: TaskRow) => void; isDeliverableSection: boolean;
}) {
  const [title, setTitle] = useState(task.title);
  const [status, setStatus] = useState(task.status);
  const [priority, setPriority] = useState(task.priority ?? "media");
  const [dueDate, setDueDate] = useState(task.due_date ?? "");
  const [assignedTo, setAssignedTo] = useState(task.assigned_to ?? "");
  const [needsApproval, setNeedsApproval] = useState(task.brief?.needsApproval === true);
  const [materialUrl, setMaterialUrl] = useState(task.brief?.materialUrl ?? "");
  const [isDeliverable, setIsDeliverable] = useState(isDeliverableSection);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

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
        }),
      });
      const data = await res.json() as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) { setError(data.error ?? "Não foi possível salvar agora."); return; }
      onSaved({
        ...task, title: title.trim(), status, priority, due_date: dueDate || null, assigned_to: assignedTo || null,
        brief: { ...task.brief, isDeliverable, needsApproval: isDeliverable ? needsApproval : undefined, materialUrl: materialUrl.trim() || undefined },
      });
    } catch {
      setError("Erro de rede. Tente novamente.");
    } finally {
      setSaving(false);
    }
  }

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
        {isDeliverable && (
          <>
            <label className="flex items-center gap-2 text-xs text-gray-700">
              <input type="checkbox" checked={needsApproval} onChange={(e) => setNeedsApproval(e.target.checked)} />
              Precisa de aprovação do cliente
            </label>
            <input value={materialUrl} onChange={(e) => setMaterialUrl(e.target.value)} placeholder="Link do material" className="w-full text-xs border border-gray-200 rounded-lg px-2.5 py-1.5" />
          </>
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

  return (
    <div className="border border-gray-100 rounded-xl p-3 text-xs">
      <div className="flex items-center justify-between gap-2">
        <p className="font-medium text-gray-800">{task.title}</p>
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
      </div>
    </div>
  );
}
