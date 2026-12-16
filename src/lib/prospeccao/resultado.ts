/**
 * Resultado de uma busca (formato do adaptador, PROSPECCAO.md §9.4):
 * saneamento do que chega do Mac, payload de CRM, pendências de revisão e
 * checagem de duplicados contra commercial_leads.
 *
 * Regra: nada aqui completa ou "adivinha" dado. Campo ausente fica nulo e
 * aparece como pendente de revisão.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { normalizeEmailLower, normalizePhoneDigits } from "@/lib/commercial-leads/normalize-prospect-payload";

export interface Sinais {
  meta_pixel: boolean | null;
  google_ads: boolean | null;
  google_analytics: boolean | null;
  tiktok_pixel: boolean | null;
  linkedin_insight: boolean | null;
  bing_ads: boolean | null;
  site_responsivo: boolean | null;
  plataforma_site: string | null;
}

export interface Empresa {
  chave: string;
  nome: string;
  categoria: string | null;
  telefone: string | null;
  telefone_digitos: string | null;
  /** Link wa.me montado a partir de celular BR. NÃO confirma que o número usa WhatsApp. */
  whatsapp: string | null;
  email: string | null;
  site: string | null;
  endereco: string | null;
  nota_google: number | null;
  avaliacoes: number | null;
  redes: Record<string, string>;
  /** null = site não analisado (sem site, ou o site não abriu). */
  sinais: Sinais | null;
  google_maps: string | null;
  place_id: string | null;
}

export interface Resumo {
  empresas: number;
  com_telefone: number;
  com_whatsapp: number;
  com_email: number;
  sem_site: number;
  anunciam: number;
  prontas_para_crm: number;
}

export interface Resultado {
  versao: 1;
  pedido_id: string;
  autorizado_por: string | null;
  origem: string | null;
  busca: Record<string, unknown> | null;
  motor: { nome: string | null; commit: string | null } | null;
  iniciado_em: string | null;
  concluido_em: string | null;
  /** Resumo como o adaptador informou. */
  resumo_adaptador: Partial<Resumo> | null;
  /** Envio ao CRM feito pelo adaptador nesta execução (normalmente nenhum). */
  envio_adaptador: { criados?: number; duplicados?: number; falhas?: number; enviado?: boolean; motivo?: string } | null;
  empresas: Empresa[];
}

const MAX_EMPRESAS = 3000;

function texto(v: unknown, max = 500): string | null {
  if (typeof v !== "string") return null;
  const t = v.replace(/[\u0000-\u001f\u007f]/g, " ").trim();
  return t ? t.slice(0, max) : null;
}

function numero(v: unknown): number | null {
  const n = typeof v === "string" && v.trim() ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
}

function booleano(v: unknown): boolean | null {
  return typeof v === "boolean" ? v : null;
}

/** Só http(s): link vindo de fora nunca vira javascript:/data: na tela. */
export function urlSegura(v: unknown): string | null {
  const t = texto(v, 2000);
  if (!t) return null;
  try {
    const u = new URL(t);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}

function sanearSinais(v: unknown): Sinais | null {
  if (!v || typeof v !== "object") return null;
  const s = v as Record<string, unknown>;
  return {
    meta_pixel: booleano(s.meta_pixel),
    google_ads: booleano(s.google_ads),
    google_analytics: booleano(s.google_analytics),
    tiktok_pixel: booleano(s.tiktok_pixel),
    linkedin_insight: booleano(s.linkedin_insight),
    bing_ads: booleano(s.bing_ads),
    site_responsivo: booleano(s.site_responsivo),
    plataforma_site: texto(s.plataforma_site, 60),
  };
}

export function chaveEmpresa(e: Pick<Empresa, "place_id" | "telefone_digitos" | "nome" | "endereco">, i: number): string {
  const base = e.place_id || (e.telefone_digitos ? `tel-${e.telefone_digitos}` : `${e.nome}|${e.endereco ?? ""}|${i}`);
  return base.replace(/[^A-Za-z0-9:_|.-]/g, "_").slice(0, 160);
}

export function sanearEmpresa(v: unknown, i: number): Empresa | null {
  if (!v || typeof v !== "object") return null;
  const e = v as Record<string, unknown>;
  const nome = texto(e.nome, 200);
  if (!nome) return null;
  const telefone = texto(e.telefone, 40);
  const redesBrutas = e.redes && typeof e.redes === "object" ? (e.redes as Record<string, unknown>) : {};
  const redes: Record<string, string> = {};
  for (const k of ["instagram", "facebook", "linkedin", "tiktok", "youtube", "x"]) {
    const u = urlSegura(redesBrutas[k]);
    if (u) redes[k] = u;
  }
  const whatsapp = urlSegura(e.whatsapp);
  const parcial = {
    nome,
    categoria: texto(e.categoria, 120),
    telefone,
    telefone_digitos: normalizePhoneDigits(telefone),
    whatsapp: whatsapp && /^https:\/\/wa\.me\/\d+$/.test(whatsapp) ? whatsapp : null,
    email: normalizeEmailLower(texto(e.email, 200)),
    site: urlSegura(e.site),
    endereco: texto(e.endereco, 300),
    nota_google: numero(e.nota_google),
    avaliacoes: numero(e.avaliacoes),
    redes,
    sinais: sanearSinais(e.sinais),
    google_maps: urlSegura(e.google_maps),
    place_id: texto(e.place_id, 120),
  };
  return { chave: chaveEmpresa(parcial, i), ...parcial };
}

/** Saneia o JSON do adaptador. Devolve erro em vez de aceitar formato desconhecido. */
export function sanearResultado(v: unknown): { ok: true; resultado: Resultado } | { ok: false; erro: string } {
  if (!v || typeof v !== "object" || Array.isArray(v)) return { ok: false, erro: "resultado precisa ser um objeto" };
  const r = v as Record<string, unknown>;
  if (r.versao !== 1) return { ok: false, erro: "versao do resultado precisa ser 1" };
  const pedidoId = texto(r.pedido_id, 80);
  if (!pedidoId || !/^[A-Za-z0-9._-]{6,80}$/.test(pedidoId)) return { ok: false, erro: "pedido_id inválido" };
  if (!Array.isArray(r.empresas)) return { ok: false, erro: "empresas precisa ser uma lista" };
  if (r.empresas.length > MAX_EMPRESAS) return { ok: false, erro: `mais de ${MAX_EMPRESAS} empresas` };

  const empresas: Empresa[] = [];
  const vistas = new Set<string>();
  r.empresas.forEach((bruta, i) => {
    const e = sanearEmpresa(bruta, i);
    if (!e) return;
    let chave = e.chave;
    for (let n = 2; vistas.has(chave); n++) chave = `${e.chave}~${n}`;
    vistas.add(chave);
    empresas.push({ ...e, chave });
  });

  const resumoBruto = r.resumo && typeof r.resumo === "object" ? (r.resumo as Record<string, unknown>) : null;
  const resumo_adaptador: Partial<Resumo> | null = resumoBruto
    ? Object.fromEntries(
        (["empresas", "com_telefone", "com_whatsapp", "com_email", "sem_site", "anunciam", "prontas_para_crm"] as const)
          .map((k) => [k, numero(resumoBruto[k])])
          .filter(([, n]) => n !== null),
      )
    : null;

  const crm = r.crm && typeof r.crm === "object" ? (r.crm as Record<string, unknown>) : null;
  const envioBruto = crm?.envio && typeof crm.envio === "object" ? (crm.envio as Record<string, unknown>) : null;
  const envio_adaptador = envioBruto
    ? {
        ...(numero(envioBruto.criados) !== null ? { criados: numero(envioBruto.criados)! } : {}),
        ...(numero(envioBruto.duplicados) !== null ? { duplicados: numero(envioBruto.duplicados)! } : {}),
        ...(numero(envioBruto.falhas) !== null ? { falhas: numero(envioBruto.falhas)! } : {}),
        ...(typeof envioBruto.enviado === "boolean" ? { enviado: envioBruto.enviado } : {}),
        ...(texto(envioBruto.motivo, 200) ? { motivo: texto(envioBruto.motivo, 200)! } : {}),
      }
    : null;

  const motor = r.motor && typeof r.motor === "object" ? (r.motor as Record<string, unknown>) : null;

  return {
    ok: true,
    resultado: {
      versao: 1,
      pedido_id: pedidoId,
      autorizado_por: texto(r.autorizado_por, 80),
      origem: texto(r.origem, 40),
      busca: r.busca && typeof r.busca === "object" ? (JSON.parse(JSON.stringify(r.busca)) as Record<string, unknown>) : null,
      motor: motor ? { nome: texto(motor.nome, 80), commit: texto(motor.commit, 40) } : null,
      iniciado_em: texto(r.iniciado_em, 40),
      concluido_em: texto(r.concluido_em, 40),
      resumo_adaptador,
      envio_adaptador,
      empresas,
    },
  };
}

export function anuncia(e: Empresa): boolean {
  return Boolean(e.sinais && (e.sinais.meta_pixel || e.sinais.google_ads));
}

/** Mesmas regras do resumo do adaptador (scripts/prospeccao/lib/normalizar.mjs). */
export function calcularResumo(empresas: Empresa[]): Resumo {
  return {
    empresas: empresas.length,
    com_telefone: empresas.filter((e) => e.telefone).length,
    com_whatsapp: empresas.filter((e) => e.whatsapp).length,
    com_email: empresas.filter((e) => e.email).length,
    sem_site: empresas.filter((e) => !e.site).length,
    anunciam: empresas.filter(anuncia).length,
    prontas_para_crm: empresas.filter((e) => e.telefone || e.email).length,
  };
}

/** O que falta confirmar antes de tratar a empresa como lead. */
export function pendencias(e: Empresa): string[] {
  const p: string[] = [];
  if (!e.telefone && !e.email) p.push("sem telefone e sem e-mail (não pode ir ao CRM)");
  else if (!e.telefone) p.push("sem telefone");
  if (e.whatsapp) p.push("WhatsApp não confirmado (é celular)");
  if (!e.categoria) p.push("sem categoria");
  if (!e.endereco) p.push("sem endereço");
  if (e.site && !e.sinais) p.push("site não analisado (anúncios não verificados)");
  return p;
}

/** Payload da rota de ingestão (§3), igual ao do adaptador (payloadIngestao). */
export function payloadCrm(e: Empresa): Record<string, unknown> | null {
  if (!e.telefone && !e.email) return null;
  const simNao = (v: boolean | null | undefined) => (v === true ? "sim" : v === false ? "não" : null);
  const campos: Record<string, unknown> = {
    company_name: e.nome,
    origin: "google_maps_scraper",
    phone: e.telefone,
    email: e.email,
    category: e.categoria,
    address: e.endereco,
    rating: e.nota_google === null ? null : String(e.nota_google),
    review_count: e.avaliacoes === null ? null : String(e.avaliacoes),
    website: e.site,
    instagram: e.redes.instagram ?? null,
    facebook: e.redes.facebook ?? null,
    google_maps: e.google_maps,
    whatsapp: e.whatsapp,
    linkedin: e.redes.linkedin ?? null,
    tiktok: e.redes.tiktok ?? null,
    meta_pixel: e.sinais ? simNao(e.sinais.meta_pixel) : null,
    google_ads: e.sinais ? simNao(e.sinais.google_ads) : null,
    site_platform: e.sinais?.plataforma_site ?? null,
  };
  return Object.fromEntries(Object.entries(campos).filter(([, v]) => v !== null && v !== undefined && v !== ""));
}

export interface Duplicado {
  lead_id: string;
  pipeline_stage: string | null;
  por: "phone" | "email";
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AdminClient = SupabaseClient<any, any, any>;

/**
 * Confere, só lendo, quais empresas já estão em commercial_leads pela mesma
 * chave da ingestão (telefone em dígitos, depois e-mail em minúsculas).
 */
export async function buscarDuplicados(admin: AdminClient, empresas: Empresa[]): Promise<Record<string, Duplicado>> {
  const fones = [...new Set(empresas.map((e) => e.telefone_digitos).filter((x): x is string => Boolean(x)))];
  const emails = [...new Set(empresas.map((e) => e.email).filter((x): x is string => Boolean(x)))];
  const porFone = new Map<string, Duplicado>();
  const porEmail = new Map<string, Duplicado>();

  const lote = <T,>(xs: T[], n: number) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));

  for (const parte of lote(fones, 150)) {
    const { data, error } = await admin.from("commercial_leads").select("id, contact_phone, pipeline_stage").in("contact_phone", parte);
    if (error) throw new Error(`erro ao checar duplicados por telefone: ${error.code ?? error.message}`);
    for (const l of data ?? []) {
      if (l.contact_phone && !porFone.has(l.contact_phone)) porFone.set(l.contact_phone, { lead_id: l.id, pipeline_stage: l.pipeline_stage ?? null, por: "phone" });
    }
  }
  for (const parte of lote(emails, 150)) {
    const { data, error } = await admin.from("commercial_leads").select("id, contact_email, pipeline_stage").in("contact_email", parte);
    if (error) throw new Error(`erro ao checar duplicados por e-mail: ${error.code ?? error.message}`);
    for (const l of data ?? []) {
      if (l.contact_email && !porEmail.has(l.contact_email)) porEmail.set(l.contact_email, { lead_id: l.id, pipeline_stage: l.pipeline_stage ?? null, por: "email" });
    }
  }

  const saida: Record<string, Duplicado> = {};
  for (const e of empresas) {
    const d = (e.telefone_digitos && porFone.get(e.telefone_digitos)) || (e.email && porEmail.get(e.email)) || null;
    if (d) saida[e.chave] = d;
  }
  return saida;
}
