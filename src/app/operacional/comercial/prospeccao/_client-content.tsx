"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle, Bot, CheckCircle2, ChevronDown, ExternalLink, Flag, Loader2, MapPinned, Plus, RefreshCw, RotateCcw, Search,
  SlidersHorizontal, UserPlus, X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { ComercialSubNav } from "../_comercial-subnav";

// ── Tipos (espelham as rotas /api/prospeccao/*) ─────────────────────────

type Estado = "na_fila" | "executando" | "concluido" | "falhou" | "recusado";

interface Resumo {
  empresas: number; com_telefone: number; com_whatsapp: number; com_email: number;
  sem_site: number; anunciam: number; prontas_para_crm: number;
}

interface Pedido {
  pedido_id: string;
  estado: Estado;
  origem: "lokat-os" | "manual";
  criado_em: string;
  criado_por: { id: string | null; email: string | null; nome: string | null };
  busca: { termos?: string[]; local?: string | null; profundidade?: number };
  entregue_em: string | null;
  concluido_em: string | null;
  progresso: { etapa: string | null; percentual: number | null; empresas: number | null; detalhe: string | null; atualizado_em: string } | null;
  motivo: string | null;
  resumo: Resumo | null;
  inclusoes: { resultado: string }[];
}

interface Sinais {
  meta_pixel: boolean | null; google_ads: boolean | null; google_analytics: boolean | null;
  tiktok_pixel: boolean | null; linkedin_insight: boolean | null; bing_ads: boolean | null;
  site_responsivo: boolean | null; plataforma_site: string | null;
}

interface Empresa {
  chave: string; nome: string; categoria: string | null; telefone: string | null; whatsapp: string | null;
  email: string | null; site: string | null; endereco: string | null; nota_google: number | null;
  avaliacoes: number | null; redes: Record<string, string>; sinais: Sinais | null; google_maps: string | null;
  pendencias: string[];
  no_crm: { lead_id: string; pipeline_stage: string | null; por: "phone" | "email" } | null;
  incluida: { resultado: string; lead_id?: string } | null;
}

interface Detalhe {
  pedido: Pedido;
  resultado: null | {
    resumo: Resumo;
    resumo_adaptador: Partial<Resumo> | null;
    envio_adaptador: { criados?: number; enviado?: boolean; motivo?: string } | null;
    duplicados_verificados: boolean;
    empresas: Empresa[];
  };
}

interface Lista {
  pedidos: Pedido[];
  limite: { usadas_24h: number; maximo: number };
  locais: { id: string; rotulo: string }[];
  ponte_configurada: boolean;
}

type EstadoDiag = "aguardando" | "em_analise" | "concluido" | "falhou";

interface Diagnostico {
  diagnostico_id: string;
  lead_id: string;
  estado: EstadoDiag;
  tentativa: number;
  criado_em: string;
  criado_por: string;
  atualizado_em: string;
  concluido_em: string | null;
  etapa: string | null;
  motivo: string | null;
  lead: { empresa: string; telefone: string | null; categoria: string | null };
  resultado: null | {
    encontrado: { fato: string; fonte: string }[];
    a_confirmar: string[];
    sugestao: { diagnostico: string; abordagem: string };
    agente: string | null;
    modelo: string | null;
    gerado_em: string;
  };
  crm: { atividade_id: string | null; gravado_em: string | null; erro: string | null } | null;
}

interface AcoesDiagnostico {
  porLead: Map<string, Diagnostico>;
  agir: (leadId: string, acao: "pedir" | "tentar_novamente") => Promise<void>;
  ocupado: string | null;
}

// ── Utilidades ──────────────────────────────────────────────────────────

const inputCls = "w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm text-gray-900 placeholder:text-gray-400 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/30 transition-colors bg-white";

const ESTADO_ROTULO: Record<Estado, string> = {
  na_fila: "Na fila", executando: "Executando", concluido: "Concluída", falhou: "Falhou", recusado: "Recusada",
};
const ESTADO_COR: Record<Estado, string> = {
  na_fila: "bg-gray-100 text-gray-700",
  executando: "bg-blue-500/15 text-blue-300",
  concluido: "bg-emerald-500/15 text-emerald-300",
  falhou: "bg-red-500/15 text-red-300",
  recusado: "bg-amber-500/15 text-amber-300",
};
const ETAPA_PIPELINE: Record<string, string> = {
  novo_lead: "Novo lead", pre_qualificacao: "Pré-qualificação", contato_feito: "Contato feito",
  reuniao_agendada: "Reunião agendada", diagnostico_realizado: "Diagnóstico realizado",
  proposta_enviada: "Proposta enviada", negociacao: "Negociação", fechado: "Fechado", perdido: "Perdido", onboarding: "Onboarding",
};

function dataHora(iso: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

function anuncia(e: Empresa) {
  return Boolean(e.sinais && (e.sinais.meta_pixel || e.sinais.google_ads));
}

/** Botão primário num azul claro e visível no fundo escuro — não o azul abafado do modo claro. */
const btnPrimarioCls = "bg-blue-500 text-white hover:bg-blue-400";

function sinaisTexto(s: Sinais | null): string {
  if (!s) return "site não verificado";
  const lista = [
    s.meta_pixel && "Pixel Meta", s.google_ads && "Google Ads", s.tiktok_pixel && "TikTok",
    s.linkedin_insight && "LinkedIn", s.bing_ads && "Bing", s.google_analytics && "Analytics",
  ].filter(Boolean);
  return lista.length ? lista.join(", ") : "nenhum sinal encontrado";
}

function dominio(url: string) {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return url; }
}

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { ...init, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) }, cache: "no-store" });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.ok === false) throw new Error(j.error ?? `Erro ${r.status}`);
  return j as T;
}

const chaveRevisao = (id: string) => `lokat-prospeccao-revisao:${id}`;

// ── Nova busca ──────────────────────────────────────────────────────────

function NovaBusca({ lista, onCriada, onFechar }: { lista: Lista; onCriada: (id: string) => void; onFechar: () => void }) {
  const [avancado, setAvancado] = useState(false);
  const [localId, setLocalId] = useState(lista.locais[0]?.id ?? "");
  const [termos, setTermos] = useState(["", "", "", "", ""]);
  const [profundidade, setProfundidade] = useState(1);
  const [analisarSites, setAnalisarSites] = useState(true);
  const [detectarPixel, setDetectarPixel] = useState(true);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");

  const ativo = lista.pedidos.some((p) => p.estado === "na_fila" || p.estado === "executando");
  const esgotado = lista.limite.usadas_24h >= lista.limite.maximo;
  const bloqueio = !lista.ponte_configurada ? "A ponte com o Mac não está configurada neste ambiente."
    : esgotado ? `Limite de ${lista.limite.maximo} buscas em 24 h atingido.`
    : ativo ? "Já existe uma busca na fila ou em execução." : "";

  async function criar(ev: React.FormEvent) {
    ev.preventDefault();
    const lista5 = termos.map((t) => t.trim()).filter(Boolean);
    if (!lista5.length) { setErro("Informe pelo menos um termo."); return; }
    setEnviando(true); setErro("");
    try {
      const r = await api<{ pedido: Pedido }>("/api/prospeccao/pedidos", {
        method: "POST",
        body: JSON.stringify({ local_id: localId, termos: lista5, profundidade, analisar_sites: analisarSites, detectar_pixel: detectarPixel }),
      });
      setTermos(["", "", "", "", ""]);
      onCriada(r.pedido.pedido_id);
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form onSubmit={criar} className="bg-white border border-gray-200 rounded-2xl p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-black text-gray-900">Nova busca</h2>
          <p className="text-sm text-gray-600 mt-0.5">A coleta roda no Mac da Lokat. O resultado volta aqui para revisão; nada entra no CRM sem você escolher.</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-gray-600 whitespace-nowrap bg-gray-100 px-2.5 py-1 rounded-full">{lista.limite.usadas_24h} de {lista.limite.maximo} buscas em 24 h</span>
          <button type="button" onClick={onFechar} className="p-1.5 rounded-xl text-gray-500 hover:bg-white/10" aria-label="Fechar nova busca"><X className="w-4 h-4" /></button>
        </div>
      </div>

      <div className="grid sm:grid-cols-[minmax(0,16rem)_1fr] gap-4">
        <div>
          <label className="block text-sm font-bold text-gray-800 mb-1.5">Área</label>
          <select value={localId} onChange={(e) => setLocalId(e.target.value)} className={inputCls}>
            {lista.locais.map((l) => <option key={l.id} value={l.id}>{l.rotulo}</option>)}
          </select>
          <p className="text-xs text-gray-500 mt-1">Outras cidades só com autorização.</p>
        </div>
        <div>
          <label className="block text-sm font-bold text-gray-800 mb-1.5">Termos de busca (1 a 5)</label>
          <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-5 gap-2">
            {termos.map((t, i) => (
              <input
                key={i}
                value={t}
                maxLength={120}
                onChange={(e) => setTermos((xs) => xs.map((x, j) => (j === i ? e.target.value : x)))}
                placeholder={["Ex.: clínica", "academia", "restaurante", "", ""][i]}
                aria-label={`Termo ${i + 1}`}
                className={inputCls}
              />
            ))}
          </div>
        </div>
      </div>

      <div>
        <button type="button" onClick={() => setAvancado((v) => !v)} aria-expanded={avancado} className="flex items-center gap-1.5 text-sm font-bold text-gray-700 hover:text-gray-900">
          <SlidersHorizontal className="w-4 h-4" /> Opções avançadas
          <span className="text-xs font-medium text-gray-500">({profundidade} {profundidade === 1 ? "página" : "páginas"}{analisarSites ? ", lê sites" : ""}{detectarPixel ? ", sinais de anúncio" : ""})</span>
          <ChevronDown className={cn("w-4 h-4 transition-transform", avancado && "rotate-180")} />
        </button>
        {avancado && (
          <div className="grid sm:grid-cols-2 gap-4 mt-3 pt-3 border-t border-gray-100">
            <div>
              <label className="block text-sm font-bold text-gray-800 mb-1.5">Profundidade</label>
              <select value={profundidade} onChange={(e) => setProfundidade(Number(e.target.value))} className={inputCls}>
                {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n} {n === 1 ? "página" : "páginas"} (~{n * 20} por termo)</option>)}
              </select>
            </div>
            <div className="space-y-2.5 sm:pt-7">
              <label className="flex items-center gap-2 text-sm text-gray-800">
                <input type="checkbox" checked={analisarSites} onChange={(e) => setAnalisarSites(e.target.checked)} className="w-4 h-4" /> Ler sites (e-mail e redes)
              </label>
              <label className="flex items-center gap-2 text-sm text-gray-800">
                <input type="checkbox" checked={detectarPixel} onChange={(e) => setDetectarPixel(e.target.checked)} className="w-4 h-4" /> Detectar sinais de anúncio
              </label>
            </div>
          </div>
        )}
      </div>

      {(erro || bloqueio) && (
        <p className={cn("text-sm font-medium", erro ? "text-red-400" : "text-amber-400")}>{erro || bloqueio}</p>
      )}

      <button
        type="submit"
        disabled={enviando || Boolean(bloqueio)}
        className={cn("flex items-center justify-center gap-2 text-sm font-bold px-5 py-3 rounded-xl disabled:opacity-50", btnPrimarioCls)}
      >
        {enviando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
        Criar busca
      </button>
    </form>
  );
}

// ── Resultado ───────────────────────────────────────────────────────────

type Aba = "todas" | "revisao" | "no_crm";
type Tri = "todos" | "com" | "sem";

function estaNoCrm(e: Empresa) {
  return Boolean(e.no_crm || e.incluida);
}

function FiltroSelect({ rotulo, valor, onChange, opcoes }: { rotulo: string; valor: string; onChange: (v: string) => void; opcoes: [string, string][] }) {
  return (
    <label className="text-xs text-gray-700">
      <span className="block font-bold mb-1">{rotulo}</span>
      <select value={valor} onChange={(e) => onChange(e.target.value)} className={cn(inputCls, "py-2 text-xs")}>
        {opcoes.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
      </select>
    </label>
  );
}

/** Botões lado a lado (igual às abas principais) em vez de combobox: mais fácil de ver e clicar. */
function FiltroSegmentado({ rotulo, valor, onChange, opcoes }: { rotulo: string; valor: string; onChange: (v: string) => void; opcoes: [string, string][] }) {
  return (
    <div className="text-xs text-gray-700">
      <span className="block font-bold mb-1.5">{rotulo}</span>
      <div className="flex gap-1 bg-gray-100 rounded-lg p-1" role="tablist" aria-label={rotulo}>
        {opcoes.map(([v, t]) => (
          <button
            key={v}
            type="button"
            role="tab"
            aria-selected={valor === v}
            onClick={() => onChange(v)}
            className={cn(
              "flex-1 px-2 py-1.5 rounded-md text-xs font-bold whitespace-nowrap transition-colors",
              valor === v ? "bg-blue-600 text-white" : "text-gray-600 hover:text-gray-900",
            )}
          >
            {t}
          </button>
        ))}
      </div>
    </div>
  );
}

const TRI_OPCOES: [string, string][] = [["todos", "Todos"], ["com", "Com"], ["sem", "Sem"]];

const DIAG_ROTULO: Record<EstadoDiag, string> = {
  aguardando: "Diagnóstico aguardando",
  em_analise: "Em análise pelo OpenBot",
  concluido: "Diagnóstico concluído",
  falhou: "Diagnóstico falhou",
};
const DIAG_COR: Record<EstadoDiag, string> = {
  aguardando: "bg-gray-100 text-gray-700",
  em_analise: "bg-blue-500/15 text-blue-300",
  concluido: "bg-emerald-500/15 text-emerald-300",
  falhou: "bg-red-500/15 text-red-300",
};

function SeloDiagnostico({ d }: { d: Diagnostico }) {
  return (
    <span className={cn("text-[11px] font-bold px-2 py-0.5 rounded-full inline-flex items-center gap-1", DIAG_COR[d.estado])}>
      {d.estado === "em_analise" && <Loader2 className="w-3 h-3 animate-spin" />}
      {DIAG_ROTULO[d.estado]}{d.tentativa > 1 ? ` · tentativa ${d.tentativa}` : ""}
    </span>
  );
}

function LinhaDiagnostico({ leadId, acoes }: { leadId: string; acoes: AcoesDiagnostico }) {
  const d = acoes.porLead.get(leadId);
  const ocupado = acoes.ocupado === leadId;
  return (
    <div className="pl-7 flex flex-wrap items-center gap-2 text-xs">
      {d ? <SeloDiagnostico d={d} /> : <span className="text-gray-500">Sem diagnóstico do OpenBot</span>}
      {d?.estado === "falhou" && d.motivo && <span className="text-red-400 font-medium">{d.motivo}</span>}
      {!d && (
        <button type="button" disabled={ocupado} onClick={() => void acoes.agir(leadId, "pedir")} className="inline-flex items-center gap-1 font-bold text-blue-400 hover:underline disabled:opacity-50">
          {ocupado ? <Loader2 className="w-3 h-3 animate-spin" /> : <Bot className="w-3.5 h-3.5" />} Pedir diagnóstico
        </button>
      )}
      {d?.estado === "falhou" && (
        <button type="button" disabled={ocupado} onClick={() => void acoes.agir(leadId, "tentar_novamente")} className="inline-flex items-center gap-1 font-bold text-blue-400 hover:underline disabled:opacity-50">
          {ocupado ? <Loader2 className="w-3 h-3 animate-spin" /> : <RotateCcw className="w-3.5 h-3.5" />} Tentar de novo
        </button>
      )}
    </div>
  );
}

type GrupoDiag = "revisar" | "andamento" | "falhou";

function grupoDiag(d: Diagnostico): GrupoDiag {
  return d.estado === "concluido" ? "revisar" : d.estado === "falhou" ? "falhou" : "andamento";
}

function PainelDiagnosticos({ lista, erro, acoes }: { lista: Diagnostico[] | null; erro: string; acoes: AcoesDiagnostico }) {
  const [aberto, setAberto] = useState<string | null>(null);
  const [grupoEscolhido, setGrupoEscolhido] = useState<GrupoDiag | null>(null);
  const contagem = useMemo(() => {
    const c: Record<GrupoDiag, number> = { revisar: 0, andamento: 0, falhou: 0 };
    for (const d of lista ?? []) c[grupoDiag(d)] += 1;
    return c;
  }, [lista]);
  if (!lista && !erro) return null;
  // Sem escolha do usuário, abre no que mais precisa de atenção: falha > revisão > andamento.
  const grupo: GrupoDiag = grupoEscolhido ?? (contagem.falhou ? "falhou" : contagem.revisar ? "revisar" : "andamento");
  const doGrupo = (lista ?? []).filter((d) => grupoDiag(d) === grupo);
  const abas: [GrupoDiag, string, string][] = [
    ["revisar", "Para revisar", "bg-emerald-400"],
    ["andamento", "Em andamento", "bg-blue-400"],
    ["falhou", "Falharam", "bg-red-400"],
  ];
  return (
    <section className="bg-white border border-gray-200 rounded-2xl overflow-hidden" aria-label="Diagnósticos do OpenBot">
      <div className="px-4 pt-3 pb-2 border-b border-gray-100 space-y-2.5">
        <div>
          <h2 className="text-sm font-black text-gray-900 flex items-center gap-1.5"><Bot className="w-4 h-4 text-blue-400" /> Diagnósticos do OpenBot</h2>
          <p className="text-xs text-gray-600 mt-0.5">O agente Comercial analisa a empresa e grava um rascunho no lead do CRM. Nenhuma mensagem é enviada à empresa.</p>
        </div>
        <div className="grid grid-cols-3 gap-1" role="tablist" aria-label="Situação dos diagnósticos">
          {abas.map(([g, rotulo, ponto]) => (
            <button
              key={g}
              type="button"
              role="tab"
              aria-selected={grupo === g}
              onClick={() => setGrupoEscolhido(g)}
              className={cn(
                "flex flex-col items-center gap-0.5 px-1 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-colors",
                grupo === g ? "bg-blue-600 text-white" : "text-gray-600 hover:text-gray-900 hover:bg-white/5",
              )}
            >
              <span className="flex items-center gap-1"><span className={cn("w-2 h-2 rounded-full", ponto)} aria-hidden />{rotulo}</span>
              <span className={cn("text-base font-black leading-none", grupo === g ? "text-white" : "text-gray-900")}>{contagem[g]}</span>
            </button>
          ))}
        </div>
      </div>
      {erro && <p className="p-4 text-sm text-red-400 font-medium">{erro}</p>}
      {lista && lista.length === 0 && <p className="p-4 text-sm text-gray-600">Nenhum diagnóstico pedido ainda. Marque &quot;Já pedir diagnóstico&quot; ao adicionar ao CRM ou use &quot;Pedir diagnóstico&quot; numa empresa que já está no CRM.</p>}
      {lista && lista.length > 0 && doGrupo.length === 0 && (
        <p className="p-4 text-sm text-gray-600">
          {grupo === "revisar" ? "Nenhum diagnóstico esperando revisão." : grupo === "falhou" ? "Nenhuma falha." : "Nada em andamento agora."}
        </p>
      )}
      <ul className="divide-y divide-gray-100 max-h-[32rem] overflow-y-auto">
        {doGrupo.map((d) => (
          <li key={d.diagnostico_id} className="px-4 py-3 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <SeloDiagnostico d={d} />
              <span className="text-sm font-bold text-gray-900">{d.lead.empresa}</span>
              <span className="text-xs text-gray-600 ml-auto">pedido {dataHora(d.criado_em)} · {d.criado_por}</span>
            </div>
            {d.estado === "aguardando" && <p className="text-xs text-gray-600">Esperando o Mac buscar o pedido. A ponte de diagnósticos precisa estar ligada.</p>}
            {d.estado === "em_analise" && <p className="text-xs text-gray-600">{d.etapa ?? "em análise"} · atualizado {dataHora(d.atualizado_em)}</p>}
            {d.estado === "falhou" && (
              <div className="flex flex-wrap items-center gap-3">
                <p className="text-sm text-red-400 font-medium">{d.motivo ?? "Sem motivo informado."}</p>
                <button type="button" disabled={acoes.ocupado === d.lead_id} onClick={() => void acoes.agir(d.lead_id, "tentar_novamente")} className="inline-flex items-center gap-1 text-sm font-bold text-blue-400 hover:underline disabled:opacity-50">
                  <RotateCcw className="w-3.5 h-3.5" /> Tentar de novo
                </button>
              </div>
            )}
            {d.estado === "concluido" && d.resultado && (
              <>
                <button type="button" onClick={() => setAberto(aberto === d.diagnostico_id ? null : d.diagnostico_id)} className="text-sm font-bold text-blue-400 hover:underline inline-flex items-center gap-1">
                  <ChevronDown className={cn("w-4 h-4 transition-transform", aberto === d.diagnostico_id && "rotate-180")} />
                  {aberto === d.diagnostico_id ? "Esconder diagnóstico" : "Ver diagnóstico"}
                </button>
                {aberto === d.diagnostico_id && (
                  <div className="grid gap-3 text-sm">
                    <div className="border border-emerald-500/40 rounded-xl p-3 space-y-1.5">
                      <p className="text-xs font-black uppercase tracking-wide text-emerald-400">Encontrado</p>
                      {d.resultado.encontrado.length === 0 && <p className="text-gray-500 text-xs">Nada verificado.</p>}
                      {d.resultado.encontrado.map((x, i) => (
                        <p key={i} className="text-gray-800">
                          {x.fato}{" "}
                          {/^https?:/.test(x.fonte)
                            ? <a href={x.fonte} target="_blank" rel="noopener noreferrer" className="text-blue-400 hover:underline text-xs">fonte</a>
                            : <span className="text-gray-500 text-xs">({x.fonte})</span>}
                        </p>
                      ))}
                    </div>
                    <div className="border border-amber-500/40 rounded-xl p-3 space-y-1.5">
                      <p className="text-xs font-black uppercase tracking-wide text-amber-400">Precisa confirmar</p>
                      {d.resultado.a_confirmar.length === 0 && <p className="text-gray-500 text-xs">Nada pendente.</p>}
                      {d.resultado.a_confirmar.map((x, i) => <p key={i} className="text-gray-800">{x}</p>)}
                    </div>
                    <div className="border border-blue-500/40 rounded-xl p-3 space-y-1.5">
                      <p className="text-xs font-black uppercase tracking-wide text-blue-400">Sugestão do agente</p>
                      <p className="text-gray-800"><span className="font-bold">Diagnóstico:</span> {d.resultado.sugestao.diagnostico}</p>
                      <p className="text-gray-800"><span className="font-bold">Abordagem:</span> {d.resultado.sugestao.abordagem}</p>
                    </div>
                    <p className="text-xs text-gray-500">
                      Gravado no lead do CRM em {dataHora(d.crm?.gravado_em ?? null)}{d.resultado.agente ? ` · ${d.resultado.agente}` : ""}{d.resultado.modelo ? ` (${d.resultado.modelo})` : ""}. Sugestão é rascunho: ninguém foi contatado.
                    </p>
                  </div>
                )}
              </>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function CartaoEmpresa({
  e, selecionavel, selecionada, onSelecionar, revisao, onAlternarRevisao, acoes,
}: {
  e: Empresa; selecionavel: boolean; selecionada: boolean; onSelecionar: () => void;
  revisao: boolean; onAlternarRevisao: () => void; acoes: AcoesDiagnostico;
}) {
  const leadId = e.incluida?.lead_id ?? e.no_crm?.lead_id ?? null;
  return (
    <div className={cn(
      "border rounded-2xl p-4 space-y-3 transition-colors",
      selecionada ? "border-blue-500 bg-blue-500/10 ring-1 ring-blue-500/60" : "border-gray-200 bg-white",
    )}>
      <div className="flex items-start gap-3">
        <input
          type="checkbox"
          aria-label={`Selecionar ${e.nome}`}
          disabled={!selecionavel}
          checked={selecionada}
          onChange={onSelecionar}
          className="mt-1 w-4 h-4 shrink-0"
        />
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-black text-gray-900 text-sm">{e.nome}</p>
            {e.incluida ? (
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300">
                {e.incluida.resultado === "criado" ? "Incluída no CRM" : "Já estava no CRM"}
              </span>
            ) : e.no_crm ? (
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-gray-100 text-gray-700">
                Já no CRM · {ETAPA_PIPELINE[e.no_crm.pipeline_stage ?? ""] ?? e.no_crm.pipeline_stage ?? "—"}
              </span>
            ) : (
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-300">Fora do CRM</span>
            )}
          </div>
          <p className="text-xs text-gray-600 mt-0.5">
            {e.categoria ?? <span className="text-amber-400 font-medium">categoria pendente</span>}
            {" · "}
            {e.endereco ?? <span className="text-amber-400 font-medium">endereço pendente</span>}
          </p>
        </div>
        <button
          type="button"
          onClick={onAlternarRevisao}
          aria-label={revisao ? `Desmarcar ${e.nome}` : `Marcar ${e.nome} para olhar depois`}
          title="Marcar para olhar depois (só você vê esta marca)"
          className={cn("p-1.5 rounded-xl shrink-0", revisao ? "text-amber-400 bg-amber-500/15" : "text-gray-300 hover:text-gray-500 hover:bg-white/5")}
        >
          <Flag className="w-4 h-4" />
        </button>
      </div>

      <div className="grid sm:grid-cols-2 gap-3 pl-7 text-sm">
        <div className="space-y-1">
          <p className="text-gray-800">{e.telefone ?? <span className="text-amber-400 font-medium">telefone pendente</span>}</p>
          {e.whatsapp && (
            <a href={e.whatsapp} target="_blank" rel="noopener noreferrer" className="text-xs text-emerald-400 hover:underline block" title="Abre o WhatsApp; nada é enviado automaticamente">
              celular · WhatsApp não confirmado
            </a>
          )}
          {e.email ? <p className="text-xs text-gray-700 break-all">{e.email}</p> : <p className="text-xs text-gray-400">sem e-mail</p>}
        </div>
        <div className="space-y-1">
          {e.site
            ? <a href={e.site} target="_blank" rel="noopener noreferrer" className="text-blue-400 hover:underline inline-flex items-center gap-1 text-sm">{dominio(e.site)} <ExternalLink className="w-3.5 h-3.5" /></a>
            : <span className="text-gray-500 text-sm">site não encontrado</span>}
          {e.redes.instagram
            ? <a href={e.redes.instagram} target="_blank" rel="noopener noreferrer" className="text-blue-400 hover:underline inline-flex items-center gap-1 text-xs">Instagram <ExternalLink className="w-3 h-3" /></a>
            : <p className="text-xs text-gray-500">Instagram não encontrado</p>}
          <p className={cn("text-xs", anuncia(e) ? "text-violet-400 font-bold" : e.sinais ? "text-gray-500" : "text-amber-400")}>
            {sinaisTexto(e.sinais)}
          </p>
          <p className="text-xs text-gray-500">
            {e.nota_google !== null ? `★ ${e.nota_google.toLocaleString("pt-BR")}` : "sem nota no Google"}{e.avaliacoes !== null ? ` · ${e.avaliacoes} avaliações` : ""}
            {e.google_maps && (
              <> · <a href={e.google_maps} target="_blank" rel="noopener noreferrer" className="text-blue-400 hover:underline inline-flex items-center gap-0.5">Google Maps <ExternalLink className="w-3 h-3" /></a></>
            )}
          </p>
        </div>
      </div>

      {e.pendencias.length > 0 && (
        <ul className="text-xs text-amber-400 pl-7 space-y-0.5">
          {e.pendencias.map((p) => <li key={p}>• {p}</li>)}
        </ul>
      )}
      {leadId && <LinhaDiagnostico leadId={leadId} acoes={acoes} />}
    </div>
  );
}

function Resultado({ detalhe, onAtualizar, acoes }: { detalhe: Detalhe; onAtualizar: () => void; acoes: AcoesDiagnostico }) {
  const res = detalhe.resultado!;
  const id = detalhe.pedido.pedido_id;
  const [texto, setTexto] = useState("");
  const [aba, setAba] = useState<Aba>("todas");
  const [maisFiltros, setMaisFiltros] = useState(false);
  const [categoria, setCategoria] = useState("todas");
  const [fTel, setFTel] = useState<Tri>("todos");
  const [fWa, setFWa] = useState<Tri>("todos");
  const [fEmail, setFEmail] = useState<Tri>("todos");
  const [fSite, setFSite] = useState<Tri>("todos");
  const [fInsta, setFInsta] = useState<Tri>("todos");
  const [fAds, setFAds] = useState("todos");
  // Marcação de revisão é pessoal e fica só neste navegador (não é uma lista compartilhada com o time).
  const [revisao, setRevisao] = useState<Set<string>>(() => {
    if (typeof window === "undefined") return new Set();
    try {
      const salvo = JSON.parse(localStorage.getItem(chaveRevisao(id)) ?? "[]");
      return new Set(Array.isArray(salvo) ? salvo.filter((x) => typeof x === "string") : []);
    } catch { return new Set(); }
  });
  const [selecao, setSelecao] = useState<Set<string>>(new Set());
  const [confirmando, setConfirmando] = useState(false);
  const [pedirDiagnostico, setPedirDiagnostico] = useState(false);
  const [gravando, setGravando] = useState(false);
  const [retorno, setRetorno] = useState<null | { resumo: { criados: number; duplicados: number; falhas: number; recusados: number }; itens: { nome: string; resultado: string; erro?: string }[]; diagnosticos?: { pedidos: number; falhas: string[] } }>(null);
  const [erro, setErro] = useState("");

  const alternarRevisao = (chave: string) => setRevisao((atual) => {
    const novo = new Set(atual);
    if (novo.has(chave)) novo.delete(chave); else novo.add(chave);
    localStorage.setItem(chaveRevisao(id), JSON.stringify([...novo]));
    return novo;
  });

  const categorias = useMemo(
    () => [...new Set(res.empresas.map((e) => e.categoria).filter((c): c is string => Boolean(c)))].sort((a, b) => a.localeCompare(b, "pt-BR")),
    [res.empresas],
  );

  const tri = (f: Tri, tem: boolean) => f === "todos" || (f === "com" ? tem : !tem);

  // Filtros "Mais filtros" contados à parte da aba, para mostrar quantos estão ativos.
  const filtrosDetalhadosAtivos = [categoria !== "todas", fTel !== "todos", fWa !== "todos", fEmail !== "todos", fSite !== "todos", fInsta !== "todos", fAds !== "todos"].filter(Boolean).length;
  const totalFiltrosAtivos = filtrosDetalhadosAtivos + (texto.trim() ? 1 : 0) + (aba !== "todas" ? 1 : 0);

  const limparFiltros = () => {
    setTexto(""); setAba("todas"); setCategoria("todas");
    setFTel("todos"); setFWa("todos"); setFEmail("todos"); setFSite("todos"); setFInsta("todos"); setFAds("todos");
  };

  const visiveis = useMemo(() => res.empresas.filter((e) => {
    const t = texto.trim().toLowerCase();
    if (t && !`${e.nome} ${e.endereco ?? ""} ${e.categoria ?? ""}`.toLowerCase().includes(t)) return false;
    if (aba === "revisao" && !revisao.has(e.chave)) return false;
    if (aba === "no_crm" && !estaNoCrm(e)) return false;
    if (categoria === "sem" ? e.categoria : categoria !== "todas" && e.categoria !== categoria) return false;
    if (!tri(fTel, Boolean(e.telefone)) || !tri(fWa, Boolean(e.whatsapp)) || !tri(fEmail, Boolean(e.email)) || !tri(fSite, Boolean(e.site)) || !tri(fInsta, Boolean(e.redes.instagram))) return false;
    if (fAds === "com" && !anuncia(e)) return false;
    if (fAds === "sem" && (!e.sinais || anuncia(e))) return false;
    if (fAds === "nao_verificado" && e.sinais) return false;
    return true;
  }), [res.empresas, texto, aba, revisao, categoria, fTel, fWa, fEmail, fSite, fInsta, fAds]);

  const selecionavel = (e: Empresa) => Boolean((e.telefone || e.email) && !estaNoCrm(e));
  const alternarSelecao = (chave: string) => setSelecao((s) => {
    const n = new Set(s);
    if (n.has(chave)) n.delete(chave); else n.add(chave);
    return n;
  });
  const visiveisSelecionaveis = visiveis.filter(selecionavel);
  const todasVisiveisMarcadas = visiveisSelecionaveis.length > 0 && visiveisSelecionaveis.every((e) => selecao.has(e.chave));
  const selecionadas = res.empresas.filter((e) => selecao.has(e.chave));

  async function incluir() {
    setGravando(true); setErro("");
    try {
      const r = await api<NonNullable<typeof retorno>>(`/api/prospeccao/pedidos/${id}/crm`, {
        method: "POST",
        body: JSON.stringify({ chaves: [...selecao], confirmar: true, pedir_diagnostico: pedirDiagnostico }),
      });
      setRetorno(r);
      setSelecao(new Set());
      setConfirmando(false);
      setPedirDiagnostico(false);
      onAtualizar();
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setGravando(false);
    }
  }

  const ra = res.resumo_adaptador;
  const divergente = ra && (Object.keys(res.resumo) as (keyof Resumo)[]).some((k) => ra[k] !== undefined && ra[k] !== res.resumo[k]);
  const cards: [string, number][] = [
    ["Empresas encontradas", res.resumo.empresas],
    ["Com telefone", res.resumo.com_telefone],
    ["Com WhatsApp*", res.resumo.com_whatsapp],
    ["Com e-mail", res.resumo.com_email],
    ["Site não encontrado", res.resumo.sem_site],
    ["Com sinal de anúncio", res.resumo.anunciam],
  ];
  const noCrmCount = res.empresas.filter(estaNoCrm).length;
  const revisaoCount = res.empresas.filter((e) => revisao.has(e.chave)).length;

  return (
    <div className="space-y-5">
      {/* Resumo numérico */}
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2.5">
        {cards.map(([rotulo, n]) => (
          <div key={rotulo} className="bg-white border border-gray-200 rounded-2xl p-3.5">
            <p className="text-xl font-black text-gray-900">{n}</p>
            <p className="text-xs text-gray-600 leading-snug mt-0.5">{rotulo}</p>
          </div>
        ))}
      </div>
      <p className="text-xs text-gray-500">
        * WhatsApp = número de celular encontrado. Não confirma que a empresa atende por WhatsApp.
        {" "}Sinal de anúncio = Pixel Meta ou Google Ads encontrado no site.
        {divergente && <span className="text-amber-400"> O resumo informado pelo adaptador difere da contagem desta tela; vale a contagem da tela.</span>}
        {!res.duplicados_verificados && <span className="text-amber-400"> Não foi possível checar duplicados no CRM agora.</span>}
      </p>

      {retorno && (
        <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-2xl p-4 text-sm text-emerald-300 space-y-1">
          <p className="font-bold flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4" /> Inclusão no CRM concluída</p>
          <p>{retorno.resumo.criados} criadas em Novo lead · {retorno.resumo.duplicados} já estavam no CRM · {retorno.resumo.falhas} falharam · {retorno.resumo.recusados} recusadas</p>
          {retorno.diagnosticos && retorno.diagnosticos.pedidos > 0 && <p>{retorno.diagnosticos.pedidos} {retorno.diagnosticos.pedidos === 1 ? "diagnóstico pedido" : "diagnósticos pedidos"} ao OpenBot. Acompanhe em &quot;Diagnósticos do OpenBot&quot;.</p>}
          {retorno.diagnosticos && retorno.diagnosticos.falhas.length > 0 && <p className="text-red-400">Diagnóstico não pedido para: {retorno.diagnosticos.falhas.join(", ")}. Use &quot;Pedir diagnóstico&quot; no cartão.</p>}
          {retorno.itens.filter((i) => i.resultado === "falhou" || i.resultado === "recusado").map((i) => (
            <p key={i.nome} className="text-red-400">{i.nome}: {i.erro}</p>
          ))}
        </div>
      )}

      {/* Controles principais: busca por nome + 3 abas bem visíveis */}
      <div className="bg-white border border-gray-200 rounded-2xl p-4 space-y-4">
        <div className="flex flex-col sm:flex-row gap-3">
          <span className="relative flex-1 block">
            <Search className="w-4 h-4 absolute left-3 top-3 text-gray-400" />
            <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Buscar por nome, endereço ou categoria…" className={cn(inputCls, "pl-10")} aria-label="Buscar empresa" />
          </span>
          <div className="flex gap-1.5 bg-gray-100 rounded-xl p-1 shrink-0" role="tablist" aria-label="Filtrar empresas">
            {([["todas", `Todas (${res.empresas.length})`], ["revisao", `Marcadas (${revisaoCount})`], ["no_crm", `Já no CRM (${noCrmCount})`]] as [Aba, string][]).map(([v, rotulo]) => (
              <button
                key={v}
                type="button"
                role="tab"
                aria-selected={aba === v}
                onClick={() => setAba(v)}
                className={cn(
                  "px-3 py-2 rounded-lg text-sm font-bold whitespace-nowrap transition-colors",
                  aba === v ? "bg-blue-600 text-white shadow-sm" : "text-gray-600 hover:text-gray-900",
                )}
              >
                {rotulo}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setMaisFiltros((v) => !v)}
              className="flex items-center gap-1.5 text-sm font-bold text-gray-700 hover:text-gray-900"
              aria-expanded={maisFiltros}
            >
              <SlidersHorizontal className="w-4 h-4" /> Mais filtros
              {filtrosDetalhadosAtivos > 0 && <span className="text-[11px] font-bold bg-blue-500/15 text-blue-300 rounded-full px-1.5 py-0.5">{filtrosDetalhadosAtivos}</span>}
              <ChevronDown className={cn("w-4 h-4 transition-transform", maisFiltros && "rotate-180")} />
            </button>
            {totalFiltrosAtivos > 0 && (
              <button type="button" onClick={limparFiltros} className="flex items-center gap-1 text-sm font-bold text-blue-400 hover:underline">
                <X className="w-3.5 h-3.5" /> Limpar filtros ({totalFiltrosAtivos})
              </button>
            )}
          </div>
          <span className="text-sm font-semibold text-gray-600" data-testid="contagem-visiveis">{visiveis.length} de {res.empresas.length} empresas aparecendo</span>
        </div>

        {maisFiltros && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1 border-t border-gray-100">
            <FiltroSelect rotulo="Categoria" valor={categoria} onChange={setCategoria} opcoes={[["todas", "Todas"], ["sem", "Sem categoria"], ...categorias.map((c) => [c, c] as [string, string])]} />
            <FiltroSegmentado rotulo="Telefone" valor={fTel} onChange={(v) => setFTel(v as Tri)} opcoes={TRI_OPCOES} />
            <FiltroSegmentado rotulo="WhatsApp" valor={fWa} onChange={(v) => setFWa(v as Tri)} opcoes={TRI_OPCOES} />
            <FiltroSegmentado rotulo="E-mail" valor={fEmail} onChange={(v) => setFEmail(v as Tri)} opcoes={TRI_OPCOES} />
            <FiltroSegmentado rotulo="Site" valor={fSite} onChange={(v) => setFSite(v as Tri)} opcoes={TRI_OPCOES} />
            <FiltroSegmentado rotulo="Instagram" valor={fInsta} onChange={(v) => setFInsta(v as Tri)} opcoes={TRI_OPCOES} />
            <FiltroSegmentado rotulo="Anúncios" valor={fAds} onChange={setFAds} opcoes={[["todos", "Todos"], ["com", "Com sinal"], ["sem", "Sem sinal"], ["nao_verificado", "Não verif."]]} />
          </div>
        )}

        <p className="text-xs text-gray-500 border-t border-gray-100 pt-3">
          <b className="text-gray-700">Marcadas</b> (bandeira no cartão) guarda as empresas que você quer olhar de novo (fica só no seu navegador, não é uma lista compartilhada com o time).{" "}
          <b className="text-gray-700">Adicionar ao CRM</b> cadastra o lead no pipeline comercial.{" "}
          Nenhuma dessas ações envia mensagem a ninguém.
        </p>
      </div>

      {/* Lista de empresas */}
      {visiveisSelecionaveis.length > 0 && (
        <label className="flex items-center gap-2 text-sm font-semibold text-gray-700 px-1">
          <input
            type="checkbox"
            checked={todasVisiveisMarcadas}
            onChange={() => setSelecao((s) => {
              const n = new Set(s);
              for (const e of visiveisSelecionaveis) { if (todasVisiveisMarcadas) n.delete(e.chave); else n.add(e.chave); }
              return n;
            })}
            className="w-4 h-4"
          />
          Selecionar todas as {visiveisSelecionaveis.length} que podem ir ao CRM (nesta lista filtrada)
        </label>
      )}

      <div className="space-y-3">
        {visiveis.map((e) => (
          <CartaoEmpresa
            key={e.chave}
            e={e}
            acoes={acoes}
            selecionavel={selecionavel(e)}
            selecionada={selecao.has(e.chave)}
            onSelecionar={() => alternarSelecao(e.chave)}
            revisao={revisao.has(e.chave)}
            onAlternarRevisao={() => alternarRevisao(e.chave)}
          />
        ))}
        {visiveis.length === 0 && (
          <div className="bg-white border border-dashed border-gray-300 rounded-2xl p-8 text-center text-sm text-gray-500">
            Nenhuma empresa com esses filtros.{" "}
            {totalFiltrosAtivos > 0 && <button type="button" onClick={limparFiltros} className="text-blue-400 font-bold hover:underline">Limpar filtros</button>}
          </div>
        )}
      </div>

      {selecao.size > 0 && (
        <div className="sticky bottom-3 z-10 bg-gray-900 text-white rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 shadow-xl">
          <span className="text-sm font-semibold">{selecao.size} {selecao.size === 1 ? "empresa selecionada" : "empresas selecionadas"}</span>
          <div className="flex gap-2">
            <button type="button" onClick={() => setSelecao(new Set())} className="text-sm font-bold px-3 py-2.5 rounded-xl hover:bg-white/10">Limpar</button>
            <button type="button" onClick={() => setConfirmando(true)} className={cn("flex items-center gap-1.5 text-sm font-bold px-4 py-2.5 rounded-xl", btnPrimarioCls)}>
              <UserPlus className="w-4 h-4" /> Adicionar ao CRM
            </button>
          </div>
        </div>
      )}

      {confirmando && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4" onClick={() => !gravando && setConfirmando(false)}>
          <div role="dialog" aria-modal="true" className="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl shadow-2xl max-h-[85vh] overflow-y-auto" onClick={(ev) => ev.stopPropagation()}>
            <div className="flex items-center justify-between px-5 pt-5 pb-3 border-b border-gray-100">
              <h2 className="text-base font-black text-gray-900">Adicionar {selecionadas.length} ao CRM?</h2>
              <button onClick={() => setConfirmando(false)} disabled={gravando} className="p-1.5 rounded-xl hover:bg-white/10"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-5 space-y-3 text-sm text-gray-700">
              <p>Cada empresa entra em <b>Novo lead</b> no pipeline comercial. Se o telefone ou o e-mail já estiver no CRM, nada é duplicado.</p>
              <p className="font-semibold text-gray-900">Nenhuma mensagem é enviada agora. O contato continua manual, pelo pipeline.</p>
              <ul className="max-h-40 overflow-y-auto border border-gray-100 rounded-xl divide-y divide-gray-100 text-xs">
                {selecionadas.map((e) => <li key={e.chave} className="px-3 py-2">{e.nome} <span className="text-gray-400">· {e.telefone ?? e.email}</span></li>)}
              </ul>
              <label className="flex items-start gap-2 text-sm bg-gray-50 rounded-xl p-3">
                <input type="checkbox" checked={pedirDiagnostico} onChange={(e) => setPedirDiagnostico(e.target.checked)} className="mt-0.5 w-4 h-4" />
                <span>
                  Já pedir diagnóstico ao OpenBot para as empresas novas (o agente Comercial analisa e o resultado volta para o lead no CRM).{" "}
                  <span className="text-gray-500">Ninguém é contatado: o OpenBot só prepara um diagnóstico e uma sugestão de abordagem para o time revisar.</span>
                </span>
              </label>
              {erro && <p className="text-red-400 font-medium">{erro}</p>}
              <div className="flex gap-2 pt-1">
                <button type="button" onClick={() => setConfirmando(false)} disabled={gravando} className="flex-1 text-sm font-bold py-2.5 border border-gray-200 rounded-xl text-gray-700 hover:bg-white/5">Cancelar</button>
                <button type="button" onClick={incluir} disabled={gravando} className={cn("flex-1 flex items-center justify-center gap-1.5 text-sm font-bold py-2.5 rounded-xl disabled:opacity-60", btnPrimarioCls)}>
                  {gravando ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserPlus className="w-4 h-4" />} Confirmar inclusão
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Página ──────────────────────────────────────────────────────────────

export function ProspeccaoContent() {
  const [lista, setLista] = useState<Lista | null>(null);
  const [erroLista, setErroLista] = useState("");
  const [selecionado, setSelecionado] = useState<string | null>(null);
  const [detalhe, setDetalhe] = useState<Detalhe | null>(null);
  const [carregandoDetalhe, setCarregandoDetalhe] = useState(false);
  const [erroDetalhe, setErroDetalhe] = useState("");
  const [diagnosticos, setDiagnosticos] = useState<Diagnostico[] | null>(null);
  const [erroDiag, setErroDiag] = useState("");
  const [ocupadoDiag, setOcupadoDiag] = useState<string | null>(null);
  // null = automático (aberto só quando ainda não há nenhuma busca).
  const [novaAberta, setNovaAberta] = useState<boolean | null>(null);

  const carregarDiagnosticos = useCallback(async () => {
    try {
      const r = await api<{ diagnosticos: Diagnostico[] }>("/api/prospeccao/diagnosticos");
      setDiagnosticos(r.diagnosticos);
      setErroDiag("");
    } catch (e) {
      setErroDiag((e as Error).message);
    }
  }, []);

  const agirDiagnostico = useCallback(async (leadId: string, acao: "pedir" | "tentar_novamente") => {
    setOcupadoDiag(leadId);
    try {
      await api("/api/prospeccao/diagnosticos", { method: "POST", body: JSON.stringify({ lead_id: leadId, acao }) });
      setErroDiag("");
    } catch (e) {
      setErroDiag((e as Error).message);
    } finally {
      setOcupadoDiag(null);
      void carregarDiagnosticos();
    }
  }, [carregarDiagnosticos]);

  const acoesDiag = useMemo<AcoesDiagnostico>(() => ({
    porLead: new Map((diagnosticos ?? []).map((d) => [d.lead_id, d])),
    agir: agirDiagnostico,
    ocupado: ocupadoDiag,
  }), [diagnosticos, agirDiagnostico, ocupadoDiag]);

  const carregarLista = useCallback(async () => {
    try {
      const l = await api<Lista>("/api/prospeccao/pedidos");
      setLista(l);
      setErroLista("");
      setSelecionado((s) => s ?? l.pedidos[0]?.pedido_id ?? null);
    } catch (e) {
      setErroLista((e as Error).message);
    }
  }, []);

  const carregarDetalhe = useCallback(async (id: string) => {
    setCarregandoDetalhe(true);
    try {
      setDetalhe(await api<Detalhe>(`/api/prospeccao/pedidos/${id}`));
      setErroDetalhe("");
    } catch (e) {
      setErroDetalhe((e as Error).message);
    } finally {
      setCarregandoDetalhe(false);
    }
  }, []);

  // Carga inicial vinda das rotas da API (sistema externo ao React).
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void carregarLista(); void carregarDiagnosticos(); }, [carregarLista, carregarDiagnosticos]);

  // Acompanha os diagnósticos enquanto houver algum aguardando ou em análise.
  const haDiagAtivo = Boolean(diagnosticos?.some((d) => d.estado === "aguardando" || d.estado === "em_analise"));
  useEffect(() => {
    if (!haDiagAtivo) return;
    const t = setInterval(() => void carregarDiagnosticos(), 10_000);
    return () => clearInterval(t);
  }, [haDiagAtivo, carregarDiagnosticos]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { if (selecionado) void carregarDetalhe(selecionado); }, [selecionado, carregarDetalhe]);

  // Acompanha o andamento enquanto houver busca ativa.
  const haAtivo = Boolean(lista?.pedidos.some((p) => p.estado === "na_fila" || p.estado === "executando"));
  useEffect(() => {
    if (!haAtivo) return;
    const t = setInterval(() => {
      void carregarLista();
      if (selecionado) void carregarDetalhe(selecionado);
    }, 5000);
    return () => clearInterval(t);
  }, [haAtivo, selecionado, carregarLista, carregarDetalhe]);

  const p = detalhe?.pedido;
  const mostrarNova = novaAberta ?? (lista ? lista.pedidos.length === 0 : false);
  const diagEm = (estados: EstadoDiag[]) => (diagnosticos ?? []).filter((d) => estados.includes(d.estado)).length;
  const ultimaConcluida = lista?.pedidos.find((x) => x.estado === "concluido" && x.resumo);
  const numeros: { rotulo: string; valor: number | string; destaque?: string; dica: string }[] = lista ? [
    { rotulo: "Buscas em andamento", valor: lista.pedidos.filter((x) => x.estado === "na_fila" || x.estado === "executando").length, dica: "na fila ou rodando no Mac" },
    { rotulo: "Empresas na última busca", valor: ultimaConcluida?.resumo?.empresas ?? "—", dica: ultimaConcluida ? `${ultimaConcluida.resumo?.prontas_para_crm ?? 0} com telefone ou e-mail` : "nenhuma concluída" },
    { rotulo: "Diagnósticos em andamento", valor: diagEm(["aguardando", "em_analise"]), destaque: "text-blue-300", dica: "o OpenBot está analisando" },
    { rotulo: "Para revisar", valor: diagEm(["concluido"]), destaque: "text-emerald-300", dica: "diagnóstico pronto no lead" },
    { rotulo: "Falharam", valor: diagEm(["falhou"]), destaque: "text-red-300", dica: "precisam de nova tentativa" },
  ] : [];

  return (
    <div className="space-y-5 max-w-7xl text-gray-900">
      <ComercialSubNav />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-black text-gray-900 flex items-center gap-2"><MapPinned className="w-5 h-5 text-blue-400" /> Prospecção</h1>
          <p className="text-sm text-gray-600 mt-0.5">Encontre empresas por cidade e termo, revise e escolha quem entra no pipeline comercial.</p>
        </div>
        <div className="flex items-center gap-2">
          {lista && !mostrarNova && (
            <button type="button" onClick={() => setNovaAberta(true)} className={cn("flex items-center gap-1.5 text-sm font-bold px-4 py-2.5 rounded-xl", btnPrimarioCls)}>
              <Plus className="w-4 h-4" /> Nova busca
            </button>
          )}
          <button type="button" onClick={() => { void carregarLista(); void carregarDiagnosticos(); if (selecionado) void carregarDetalhe(selecionado); }} className="p-2.5 rounded-xl hover:bg-white/10 text-gray-500" aria-label="Atualizar">
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {erroLista && <p className="text-sm text-red-400 font-medium flex items-center gap-1.5"><AlertTriangle className="w-4 h-4" /> {erroLista}</p>}
      {!lista && !erroLista && <p className="text-sm text-gray-500 flex items-center gap-1.5"><Loader2 className="w-4 h-4 animate-spin" /> Carregando…</p>}

      {lista && mostrarNova && (
        <NovaBusca lista={lista} onFechar={() => setNovaAberta(false)} onCriada={(id) => { setSelecionado(id); setNovaAberta(false); void carregarLista(); }} />
      )}

      {lista && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5" aria-label="Resumo da prospecção">
          {numeros.map((n) => (
            <div key={n.rotulo} className="bg-white border border-gray-200 rounded-2xl px-3.5 py-3">
              <p className="text-xs font-bold text-gray-600">{n.rotulo}</p>
              <p className={cn("text-2xl font-black text-gray-900 mt-0.5", n.destaque)}>{n.valor}</p>
              <p className="hidden sm:block text-[11px] text-gray-600 leading-snug">{n.dica}</p>
            </div>
          ))}
        </div>
      )}

      {lista && (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] items-start">
          <aside className="space-y-5 min-w-0">
            <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden">
              <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between">
                <h2 className="text-sm font-black text-gray-900">Buscas</h2>
                <span className="text-xs text-gray-500">{lista.pedidos.length}</span>
              </div>
              {lista.pedidos.length === 0 && <p className="p-4 text-sm text-gray-600">Nenhuma busca ainda.</p>}
              <ul className="divide-y divide-gray-100 max-h-80 overflow-y-auto">
                {lista.pedidos.map((x) => (
                  <li key={x.pedido_id}>
                    <button
                      type="button"
                      onClick={() => setSelecionado(x.pedido_id)}
                      aria-current={selecionado === x.pedido_id ? "true" : undefined}
                      className={cn(
                        "w-full text-left px-4 py-3 space-y-1 hover:bg-white/5 border-l-2 border-transparent",
                        selecionado === x.pedido_id && "bg-blue-500/15 border-blue-400",
                      )}
                    >
                      <span className="flex items-center gap-2">
                        <span className={cn("text-[11px] font-bold px-2 py-0.5 rounded-full shrink-0", ESTADO_COR[x.estado])}>
                          {ESTADO_ROTULO[x.estado]}{x.estado === "executando" && x.progresso?.percentual != null ? ` ${x.progresso.percentual}%` : ""}
                        </span>
                        <span className="text-xs text-gray-600 ml-auto whitespace-nowrap">{dataHora(x.criado_em)}</span>
                      </span>
                      <span className="block text-sm font-bold text-gray-900 truncate">{(x.busca.termos ?? []).join(", ") || x.pedido_id}</span>
                      <span className="block text-xs text-gray-600 truncate">
                        {x.busca.local ?? ""}{x.resumo ? ` · ${x.resumo.empresas} empresas` : ""}
                        {" · "}{x.origem === "manual" ? `terminal (${x.criado_por.nome ?? "?"})` : x.criado_por.email ?? "—"}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
            <PainelDiagnosticos lista={diagnosticos} erro={erroDiag} acoes={acoesDiag} />
          </aside>

          <div className="min-w-0 space-y-4">
            {erroDetalhe && <p className="text-sm text-red-400 font-medium">{erroDetalhe}</p>}
            {!p && !erroDetalhe && lista.pedidos.length > 0 && (
              <p className="text-sm text-gray-600 flex items-center gap-1.5"><Loader2 className="w-4 h-4 animate-spin" /> Abrindo a busca…</p>
            )}
            {p && (
              <section className="space-y-4" aria-label="Busca selecionada">
                <div className="bg-white border border-gray-200 rounded-2xl p-4 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={cn("text-xs font-bold px-2 py-0.5 rounded-full", ESTADO_COR[p.estado])}>{ESTADO_ROTULO[p.estado]}</span>
                    <h2 className="text-base font-black text-gray-900">{(p.busca.termos ?? []).join(", ")}</h2>
                    {carregandoDetalhe && <Loader2 className="w-4 h-4 animate-spin text-gray-400" />}
                  </div>
                  <p className="text-xs text-gray-600">
                    {p.busca.local} · profundidade {p.busca.profundidade ?? "—"} · criada {dataHora(p.criado_em)}
                    {p.concluido_em ? ` · concluída ${dataHora(p.concluido_em)}` : ""}
                    <span className="font-mono"> · {p.pedido_id}</span>
                  </p>
                  {(p.estado === "na_fila" || p.estado === "executando") && (
                    <div className="space-y-1.5">
                      <div className="h-2.5 bg-gray-100 rounded-full overflow-hidden">
                        <div className="h-full bg-blue-500 transition-all" style={{ width: `${p.progresso?.percentual ?? 0}%` }} />
                      </div>
                      <p className="text-xs text-gray-600">
                        {p.estado === "na_fila"
                          ? "Esperando o Mac buscar o pedido. Ele precisa estar ligado com a ponte rodando."
                          : `${p.progresso?.etapa ?? "executando"}${p.progresso?.detalhe ? ` (${p.progresso.detalhe})` : ""} · ${p.progresso?.empresas ?? 0} empresas · atualizado ${dataHora(p.progresso?.atualizado_em ?? null)}`}
                      </p>
                    </div>
                  )}
                  {(p.estado === "falhou" || p.estado === "recusado") && <p className="text-sm text-red-400 font-medium">{p.motivo ?? "Sem motivo informado."}</p>}
                </div>

                {p.estado === "concluido" && detalhe?.resultado && <Resultado key={p.pedido_id} detalhe={detalhe} acoes={acoesDiag} onAtualizar={() => { if (selecionado) void carregarDetalhe(selecionado); void carregarDiagnosticos(); }} />}
                {p.estado === "concluido" && !detalhe?.resultado && !carregandoDetalhe && <p className="text-sm text-amber-400 font-medium">Busca concluída, mas o resultado ainda não está disponível.</p>}
              </section>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
