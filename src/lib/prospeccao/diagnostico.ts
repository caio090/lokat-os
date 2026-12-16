/**
 * Diagnóstico inicial de um lead feito pelo OpenBot (PROSPECCAO.md §12).
 *
 * Um registro por lead em `diagnosticos/diag-<lead_id>.json` (mesmo bucket
 * privado da fila de buscas). O id derivado do lead é o que garante que
 * pedir de novo nunca cria uma segunda tarefa para o mesmo lead.
 *
 * Estados: aguardando → em_analise → concluido | falhou.
 *  - a tela (sessão + papel) cria e pede nova tentativa;
 *  - só o Mac, pela ponte assinada, move para em_analise, concluido ou falhou;
 *  - concluido só entra com um resultado válido E gravado no CRM.
 *
 * O resultado separa sempre três coisas: o que foi encontrado (com fonte),
 * o que precisa ser confirmado e o que é sugestão do agente.
 */
import type { Empresa } from "@/lib/prospeccao/resultado";
import { obterStore, type ProspeccaoStore } from "@/lib/prospeccao/store";

export type EstadoDiagnostico = "aguardando" | "em_analise" | "concluido" | "falhou";

/** Aguardando por mais que isso: o Mac não está buscando. */
export const DIAG_VALIDADE_FILA_H = 24;
/** Em análise sem notícia por mais que isso: o OpenBot não respondeu. */
export const DIAG_SEM_RETORNO_MIN = 60;
export const DIAG_MAX_TENTATIVAS = 5;

/** Texto da próxima ação que a Prospecção grava no lead novo (ingest-prospect.ts). */
export const PROXIMA_ACAO_PEDIDO = "Diagnóstico e abordagem (pedido pela Prospecção)";
export const PROXIMA_ACAO_REVISAR = "Revisar diagnóstico do OpenBot (Prospecção)";

export interface DadosLead {
  empresa: string;
  telefone: string | null;
  email: string | null;
  origem: string | null;
  interesse: string | null;
  notas: string | null;
  categoria: string | null;
  endereco: string | null;
  site: string | null;
  instagram: string | null;
  facebook: string | null;
  google_maps: string | null;
  nota_google: number | null;
  avaliacoes: number | null;
  /** "sim" | "não" | null (não verificado) */
  pixel_meta: string | null;
  google_ads: string | null;
}

export interface Encontrado {
  fato: string;
  /** Link (http/https) ou "dados do CRM" / "dados da busca". */
  fonte: string;
}

export interface ResultadoDiagnostico {
  encontrado: Encontrado[];
  a_confirmar: string[];
  sugestao: { diagnostico: string; abordagem: string };
  agente: string | null;
  modelo: string | null;
  gerado_em: string;
}

export interface EventoDiagnostico {
  em: string;
  evento: string;
  detalhe: string | null;
}

export interface RegistroDiagnostico {
  versao: 1;
  diagnostico_id: string;
  lead_id: string;
  estado: EstadoDiagnostico;
  /** Número da tentativa atual (1, 2, ...). A ponte só aceita retorno da tentativa atual. */
  tentativa: number;
  criado_em: string;
  criado_por: string;
  atualizado_em: string;
  entregue_em: string | null;
  concluido_em: string | null;
  etapa: string | null;
  motivo: string | null;
  lead: DadosLead;
  resultado: ResultadoDiagnostico | null;
  crm: { atividade_id: string | null; gravado_em: string | null; erro: string | null } | null;
  historico: EventoDiagnostico[];
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ID_LEAD_OK = /^[A-Za-z0-9-]{6,60}$/;

export function leadIdValido(v: unknown): v is string {
  return typeof v === "string" && (UUID.test(v) || (process.env.NODE_ENV !== "production" && ID_LEAD_OK.test(v)));
}

export const idDiagnostico = (leadId: string) => `diag-${leadId}`;
export const caminhoDiagnostico = (id: string) => `diagnosticos/${id}.json`;

export async function lerDiagnostico(id: string, store: ProspeccaoStore = obterStore()) {
  if (!/^diag-[A-Za-z0-9-]{6,60}$/.test(id)) return null;
  return store.ler<RegistroDiagnostico>(caminhoDiagnostico(id));
}

export async function gravarDiagnostico(reg: RegistroDiagnostico, store: ProspeccaoStore = obterStore()) {
  await store.gravar(caminhoDiagnostico(reg.diagnostico_id), { ...reg, historico: reg.historico.slice(-50) });
}

export async function listarDiagnosticos(store: ProspeccaoStore = obterStore()): Promise<RegistroDiagnostico[]> {
  const nomes = await store.listar("diagnosticos");
  const regs = await Promise.all(nomes.slice(0, 300).map((n) => store.ler<RegistroDiagnostico>(`diagnosticos/${n}`)));
  return regs
    .filter((r): r is RegistroDiagnostico => Boolean(r))
    .sort((a, b) => b.criado_em.localeCompare(a.criado_em));
}

export function evento(reg: RegistroDiagnostico, nome: string, detalhe: string | null = null): RegistroDiagnostico {
  const em = new Date().toISOString();
  return { ...reg, atualizado_em: em, historico: [...reg.historico, { em, evento: nome, detalhe }] };
}

// ── Dados do lead ────────────────────────────────────────────────────────

function t(v: unknown, max = 300): string | null {
  return typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null;
}

function linkSeguro(v: unknown): string | null {
  const s = t(v, 500);
  if (!s) return null;
  try {
    const u = new URL(s);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}

export function dadosDaEmpresa(e: Empresa): DadosLead {
  const simNao = (v: boolean | null | undefined) => (v === true ? "sim" : v === false ? "não" : null);
  return {
    empresa: e.nome.slice(0, 200),
    telefone: e.telefone,
    email: e.email,
    origem: "google_maps_scraper",
    interesse: null,
    notas: null,
    categoria: e.categoria,
    endereco: e.endereco,
    site: linkSeguro(e.site),
    instagram: linkSeguro(e.redes.instagram),
    facebook: linkSeguro(e.redes.facebook),
    google_maps: linkSeguro(e.google_maps),
    nota_google: e.nota_google,
    avaliacoes: e.avaliacoes,
    pixel_meta: e.sinais ? simNao(e.sinais.meta_pixel) : null,
    google_ads: e.sinais ? simNao(e.sinais.google_ads) : null,
  };
}

export function dadosDoLeadCrm(row: Record<string, unknown>): DadosLead {
  return {
    empresa: t(row.company_name, 200) ?? "(sem nome)",
    telefone: t(row.contact_phone, 40),
    email: t(row.contact_email, 200),
    origem: t(row.origin, 80),
    interesse: t(row.interest, 300),
    notas: t(row.notes, 2000),
    categoria: null,
    endereco: null,
    site: null,
    instagram: null,
    facebook: null,
    google_maps: null,
    nota_google: null,
    avaliacoes: null,
    pixel_meta: null,
    google_ads: null,
  };
}

export function novoDiagnostico(leadId: string, lead: DadosLead, por: string, agora = new Date().toISOString()): RegistroDiagnostico {
  return {
    versao: 1,
    diagnostico_id: idDiagnostico(leadId),
    lead_id: leadId,
    estado: "aguardando",
    tentativa: 1,
    criado_em: agora,
    criado_por: por,
    atualizado_em: agora,
    entregue_em: null,
    concluido_em: null,
    etapa: null,
    motivo: null,
    lead,
    resultado: null,
    crm: null,
    historico: [{ em: agora, evento: "pedido", detalhe: `por ${por}` }],
  };
}

/**
 * Cria o pedido de diagnóstico do lead, se ainda não existir.
 * Pedir de novo devolve o registro atual sem mudar nada (nunca duplica).
 */
export async function pedirDiagnostico(
  leadId: string,
  lead: DadosLead,
  por: string,
  store: ProspeccaoStore = obterStore(),
): Promise<{ registro: RegistroDiagnostico; criado: boolean }> {
  const atual = await lerDiagnostico(idDiagnostico(leadId), store);
  if (atual) return { registro: atual, criado: false };
  const reg = novoDiagnostico(leadId, lead, por);
  await gravarDiagnostico(reg, store);
  return { registro: reg, criado: true };
}

/** Situação calculada (prazo vencido vira falha com motivo). Não grava. */
export function situacao(reg: RegistroDiagnostico, agora = Date.now()): RegistroDiagnostico {
  if (reg.estado === "aguardando" && agora - Date.parse(reg.atualizado_em) > DIAG_VALIDADE_FILA_H * 3600_000) {
    return { ...reg, estado: "falhou", motivo: `O Mac não buscou o pedido em ${DIAG_VALIDADE_FILA_H} h (ponte de diagnósticos desligada?).` };
  }
  if (reg.estado === "em_analise" && agora - Date.parse(reg.atualizado_em) > DIAG_SEM_RETORNO_MIN * 60_000) {
    return { ...reg, estado: "falhou", motivo: `O OpenBot não deu retorno em ${DIAG_SEM_RETORNO_MIN} min.` };
  }
  return reg;
}

// ── Resultado vindo do OpenBot ───────────────────────────────────────────

const FONTES_INTERNAS = new Set(["dados do crm", "dados da busca"]);

export function sanearResultadoDiagnostico(v: unknown): { ok: true; resultado: ResultadoDiagnostico } | { ok: false; erro: string } {
  if (!v || typeof v !== "object" || Array.isArray(v)) return { ok: false, erro: "resultado precisa ser um objeto" };
  const r = v as Record<string, unknown>;

  if (!Array.isArray(r.encontrado)) return { ok: false, erro: "encontrado precisa ser uma lista" };
  const encontrado: Encontrado[] = [];
  for (const item of r.encontrado.slice(0, 30)) {
    if (!item || typeof item !== "object") continue;
    const fato = t((item as Record<string, unknown>).fato, 400);
    const fonteBruta = t((item as Record<string, unknown>).fonte, 500);
    if (!fato || !fonteBruta) continue;
    const fonte = FONTES_INTERNAS.has(fonteBruta.toLowerCase()) ? fonteBruta.toLowerCase() : linkSeguro(fonteBruta);
    // Fato sem fonte verificável não é "encontrado": vai para "a confirmar".
    if (!fonte) continue;
    encontrado.push({ fato, fonte });
  }
  const semFonte = r.encontrado
    .slice(0, 30)
    .filter((i) => i && typeof i === "object")
    .map((i) => ({ fato: t((i as Record<string, unknown>).fato, 400), fonte: t((i as Record<string, unknown>).fonte, 500) }))
    .filter((i) => i.fato && !encontrado.some((e) => e.fato === i.fato))
    .map((i) => `${i.fato} (sem fonte verificável)`);

  if (!Array.isArray(r.a_confirmar)) return { ok: false, erro: "a_confirmar precisa ser uma lista" };
  const a_confirmar = [...r.a_confirmar.map((x) => t(x, 400)).filter((x): x is string => Boolean(x)), ...semFonte].slice(0, 30);

  const s = r.sugestao && typeof r.sugestao === "object" ? (r.sugestao as Record<string, unknown>) : null;
  const diagnostico = t(s?.diagnostico, 3000);
  const abordagem = t(s?.abordagem, 3000);
  if (!diagnostico || !abordagem) return { ok: false, erro: "sugestao.diagnostico e sugestao.abordagem são obrigatórios" };
  if (encontrado.length === 0 && a_confirmar.length === 0) return { ok: false, erro: "nenhum fato encontrado nem item a confirmar" };

  return {
    ok: true,
    resultado: {
      encontrado,
      a_confirmar,
      sugestao: { diagnostico, abordagem },
      agente: t(r.agente, 80),
      modelo: t(r.modelo, 80),
      gerado_em: t(r.gerado_em, 40) ?? new Date().toISOString(),
    },
  };
}

/** Texto gravado como atividade no lead do CRM. */
export function textoParaCrm(r: ResultadoDiagnostico): string {
  const linhas = [
    "Diagnóstico inicial do OpenBot (Prospecção). Rascunho interno: nenhuma mensagem foi enviada.",
    "",
    "ENCONTRADO (com fonte):",
    ...(r.encontrado.length ? r.encontrado.map((e) => `- ${e.fato} [${e.fonte}]`) : ["- nada verificado"]),
    "",
    "PRECISA CONFIRMAR:",
    ...(r.a_confirmar.length ? r.a_confirmar.map((x) => `- ${x}`) : ["- nada"]),
    "",
    "SUGESTÃO DO AGENTE (não é fato):",
    `Diagnóstico: ${r.sugestao.diagnostico}`,
    `Abordagem: ${r.sugestao.abordagem}`,
    "",
    `Gerado em ${r.gerado_em}${r.agente ? ` por ${r.agente}` : ""}${r.modelo ? ` (${r.modelo})` : ""}.`,
  ];
  return linhas.join("\n").slice(0, 9000);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AdminLike = { from: (tabela: string) => any };

/**
 * Grava o resultado no lead: uma atividade "nota" e, se a próxima ação ainda
 * for a marcação da Prospecção, troca por "revisar diagnóstico". Nunca
 * sobrescreve uma próxima ação definida por alguém do time.
 */
export async function gravarNoCrm(admin: AdminLike, leadId: string, r: ResultadoDiagnostico): Promise<{ ok: true; atividade_id: string } | { ok: false; erro: string }> {
  const { data: lead, error: erroLead } = await admin.from("commercial_leads").select("id, next_action").eq("id", leadId).maybeSingle();
  if (erroLead) return { ok: false, erro: `não foi possível ler o lead (${erroLead.code ?? "erro"})` };
  if (!lead) return { ok: false, erro: "o lead não existe mais no CRM" };

  const { data: atv, error: erroAtv } = await admin
    .from("commercial_activities")
    .insert({ lead_id: leadId, type: "nota", description: textoParaCrm(r), user_id: null })
    .select("id")
    .single();
  if (erroAtv || !atv) return { ok: false, erro: `não foi possível gravar a atividade (${erroAtv?.code ?? "erro"})` };

  if ((lead as { next_action?: string | null }).next_action === PROXIMA_ACAO_PEDIDO) {
    const { error } = await admin
      .from("commercial_leads")
      .update({ next_action: PROXIMA_ACAO_REVISAR, next_action_at: new Date().toISOString() })
      .eq("id", leadId)
      .eq("next_action", PROXIMA_ACAO_PEDIDO);
    if (error) console.error("[prospeccao/diagnostico] próxima ação não atualizada", error.code);
  }
  return { ok: true, atividade_id: (atv as { id: string }).id };
}
