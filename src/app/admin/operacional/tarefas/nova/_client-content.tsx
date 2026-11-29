"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2, AlertCircle, CheckCircle2 } from "lucide-react";

type ClientOption = { id: string; company_name: string };
type ProjectOption = { id: string; title: string; status: string };
type TeamMember = { id: string; name: string | null; role: string };

const DEPARTMENTS = [
  { value: "", label: "Sem departamento" },
  { value: "estrategia", label: "Estratégia" },
  { value: "social_media", label: "Social media" },
  { value: "design", label: "Design" },
  { value: "video", label: "Vídeo" },
  { value: "roteiro", label: "Roteiro" },
  { value: "trafego", label: "Tráfego" },
  { value: "atendimento", label: "Atendimento" },
  { value: "financeiro", label: "Financeiro" },
  { value: "geral", label: "Geral" },
];

const PRIORITIES = [
  { value: "baixa", label: "Baixa" },
  { value: "media", label: "Média" },
  { value: "alta", label: "Alta" },
  { value: "urgente", label: "Urgente" },
];

export function NovaTarefaClientContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const preselectedClient = searchParams.get("client") ?? "";
  const preselectedProject = searchParams.get("project") ?? "";
  const origin = searchParams.get("origin") ?? null;
  const preselectedIsDeliverable = searchParams.get("isDeliverable") === "1";

  const [clients, setClients] = useState<ClientOption[]>([]);
  const [clientId, setClientId] = useState(preselectedClient);
  const [projects, setProjects] = useState<ProjectOption[]>([]);
  const [projectId, setProjectId] = useState(preselectedProject);
  const [loadingProjects, setLoadingProjects] = useState(!!preselectedClient);
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [assignedTo, setAssignedTo] = useState("");

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [department, setDepartment] = useState("");
  const [priority, setPriority] = useState("media");
  const [dueDate, setDueDate] = useState("");
  const [isDeliverable, setIsDeliverable] = useState(preselectedIsDeliverable);
  const [needsApproval, setNeedsApproval] = useState(false);
  const [materialUrl, setMaterialUrl] = useState("");

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    fetch("/api/admin/clients")
      .then((r) => r.json())
      .then((d: { clients?: ClientOption[] }) => setClients(d.clients ?? []))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!clientId) return;
    let active = true;
    fetch(`/api/admin/clients/${encodeURIComponent(clientId)}/projects`)
      .then((r) => r.json())
      .then((d: { ok: boolean; projects?: ProjectOption[] }) => { if (active) setProjects(d.ok ? (d.projects ?? []) : []); })
      .catch(() => { if (active) setProjects([]); })
      .finally(() => { if (active) setLoadingProjects(false); });
    return () => { active = false; };
  }, [clientId]);

  useEffect(() => {
    if (!clientId) return;
    let active = true;
    fetch(`/api/admin/clients/${encodeURIComponent(clientId)}/team`)
      .then((r) => r.json())
      .then((d: { ok?: boolean; members?: TeamMember[] }) => { if (active && d.ok) setMembers(d.members ?? []); })
      .catch(() => undefined);
    return () => { active = false; };
  }, [clientId]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!clientId || !title.trim()) { setError("Selecione o cliente e informe o título."); return; }
    setSaving(true);
    setError("");
    try {
      const project = projects.find((p) => p.id === projectId);
      const res = await fetch(`/api/admin/clients/${encodeURIComponent(clientId)}/tasks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim() || undefined,
          department: department || undefined,
          priority,
          dueDate: dueDate || undefined,
          assignedTo: assignedTo || undefined,
          origin: origin ?? undefined,
          projectId: projectId || undefined,
          projectTitle: project?.title ?? undefined,
          isDeliverable: isDeliverable || undefined,
          needsApproval: (isDeliverable && needsApproval) || undefined,
          materialUrl: materialUrl.trim() || undefined,
        }),
      });
      const data = await res.json() as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setError(data.error ?? "Não foi possível criar a tarefa agora.");
        return;
      }
      setSuccess(true);
    } catch {
      setError("Erro de rede. Tente novamente.");
    } finally {
      setSaving(false);
    }
  }

  if (success) {
    return (
      <div className="max-w-md mx-auto py-16 text-center space-y-3">
        <div className="w-12 h-12 bg-emerald-100 rounded-full flex items-center justify-center mx-auto">
          <CheckCircle2 className="w-6 h-6 text-emerald-600" />
        </div>
        <p className="text-sm font-bold text-gray-900">Tarefa criada.</p>
        <div className="flex items-center justify-center gap-3 pt-2">
          <button onClick={() => router.push("/admin/operacional/kanban")} className="px-4 py-2 rounded-xl text-sm font-bold bg-indigo-600 text-white hover:bg-indigo-700">
            Ver no kanban
          </button>
          {clientId && (
            <button onClick={() => router.push(`/admin/empresa?client=${clientId}`)} className="px-4 py-2 rounded-xl text-sm font-medium text-gray-600 hover:bg-gray-100">
              Voltar para a Central
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="max-w-lg space-y-4">
      {error && (
        <div className="flex items-start gap-2 p-3 bg-red-50 border border-red-100 rounded-xl text-xs text-red-700">
          <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <div>
        <label className="text-xs font-bold text-gray-500 uppercase tracking-wide">Cliente</label>
        <select value={clientId} onChange={(e) => { setClientId(e.target.value); setProjectId(""); setProjects([]); setLoadingProjects(!!e.target.value); }} className="mt-1 w-full text-sm border border-gray-200 rounded-xl px-3 py-2 bg-white outline-none focus:border-indigo-400">
          <option value="">Selecione o cliente…</option>
          {clients.map((c) => <option key={c.id} value={c.id}>{c.company_name}</option>)}
        </select>
      </div>

      <div>
        <label className="text-xs font-bold text-gray-500 uppercase tracking-wide">Projeto (opcional)</label>
        <select
          value={projectId}
          onChange={(e) => setProjectId(e.target.value)}
          disabled={!clientId || loadingProjects}
          className="mt-1 w-full text-sm border border-gray-200 rounded-xl px-3 py-2 bg-white outline-none focus:border-indigo-400 disabled:opacity-50"
        >
          <option value="">{loadingProjects ? "Carregando…" : "Sem projeto específico"}</option>
          {projects.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
        </select>
        {clientId && !loadingProjects && projects.length === 0 && (
          <p className="text-[11px] text-gray-400 mt-1">Este cliente ainda não tem projeto cadastrado.</p>
        )}
      </div>

      <div>
        <label className="text-xs font-bold text-gray-500 uppercase tracking-wide">Título</label>
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="O que precisa ser feito" className="mt-1 w-full text-sm border border-gray-200 rounded-xl px-3 py-2 outline-none focus:border-indigo-400" />
      </div>

      <div>
        <label className="text-xs font-bold text-gray-500 uppercase tracking-wide">Descrição / resultado esperado</label>
        <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} className="mt-1 w-full text-sm border border-gray-200 rounded-xl px-3 py-2 outline-none focus:border-indigo-400" />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="text-xs font-bold text-gray-500 uppercase tracking-wide">Departamento</label>
          <select value={department} onChange={(e) => setDepartment(e.target.value)} className="mt-1 w-full text-sm border border-gray-200 rounded-xl px-3 py-2 bg-white outline-none focus:border-indigo-400">
            {DEPARTMENTS.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
          </select>
        </div>
        <div>
          <label className="text-xs font-bold text-gray-500 uppercase tracking-wide">Prioridade</label>
          <select value={priority} onChange={(e) => setPriority(e.target.value)} className="mt-1 w-full text-sm border border-gray-200 rounded-xl px-3 py-2 bg-white outline-none focus:border-indigo-400">
            {PRIORITIES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
          </select>
        </div>
      </div>

      <div>
        <label className="text-xs font-bold text-gray-500 uppercase tracking-wide">Prazo (opcional)</label>
        <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="mt-1 w-full text-sm border border-gray-200 rounded-xl px-3 py-2 outline-none focus:border-indigo-400" />
      </div>

      <div>
        <label className="text-xs font-bold text-gray-500 uppercase tracking-wide">Responsável (opcional)</label>
        <select value={assignedTo} onChange={(e) => setAssignedTo(e.target.value)} disabled={!clientId} className="mt-1 w-full text-sm border border-gray-200 rounded-xl px-3 py-2 bg-white outline-none focus:border-indigo-400 disabled:opacity-50">
          <option value="">Sem responsável definido</option>
          {members.map((m) => <option key={m.id} value={m.id}>{m.name ?? m.id}</option>)}
        </select>
      </div>

      {/* PROMPT LKT 19 (seção 10/11): marca a tarefa como entregável do
          projeto contratado -- vai pra brief.isDeliverable, nunca uma
          tabela nova (ver nota em createOperationalTask). */}
      <div className="border border-gray-100 rounded-xl p-3 space-y-2 bg-gray-50">
        <label className="flex items-center gap-2 text-sm text-gray-700">
          <input type="checkbox" checked={isDeliverable} onChange={(e) => setIsDeliverable(e.target.checked)} className="rounded border-gray-300" />
          Este é um entregável do projeto contratado (não só uma tarefa interna)
        </label>
        {isDeliverable && (
          <div className="pl-6 space-y-2">
            <label className="flex items-center gap-2 text-sm text-gray-700">
              <input type="checkbox" checked={needsApproval} onChange={(e) => setNeedsApproval(e.target.checked)} className="rounded border-gray-300" />
              Precisa de aprovação do cliente
            </label>
            <input
              value={materialUrl}
              onChange={(e) => setMaterialUrl(e.target.value)}
              placeholder="Link do material (opcional)"
              className="w-full text-sm border border-gray-200 rounded-xl px-3 py-2 outline-none focus:border-indigo-400"
            />
          </div>
        )}
      </div>

      <div className="flex items-center gap-3 pt-2">
        <button type="submit" disabled={saving || !clientId || !title.trim()} className="px-5 py-2 rounded-xl text-sm font-bold bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-40 flex items-center gap-2">
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
          Criar tarefa
        </button>
        <button type="button" onClick={() => router.back()} className="px-4 py-2 rounded-xl text-sm font-medium text-gray-500 hover:bg-gray-100">
          Cancelar
        </button>
      </div>
    </form>
  );
}
