// Resultado normalizado da busca (contrato: docs/integrations/PROSPECCAO.md §9).
//
// Converte a linha do kit (todos os valores em texto, "yes"/"no" nos pixels)
// num formato estável, que não depende do motor. Se o motor mudar (ex.: LKT
// Scraper), só este arquivo muda; o LOKAT OS e o OpenBot continuam lendo o
// mesmo formato.

export const VERSAO_RESULTADO = 1;
export const ORIGEM_CRM = "google_maps_scraper";

const REDES = ["instagram", "facebook", "linkedin", "tiktok", "youtube", "x"];

function texto(v) {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s ? s : null;
}

function numero(v) {
  const s = texto(v);
  if (s === null) return null;
  const n = Number(s.replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

function simNao(v) {
  const s = texto(v)?.toLowerCase();
  if (s === "yes" || s === "sim" || s === "true") return true;
  if (s === "no" || s === "não" || s === "nao" || s === "false") return false;
  return null; // site não analisado
}

export function digitos(telefone) {
  const d = (telefone ?? "").replace(/\D/g, "");
  return d.length >= 8 ? d : null;
}

/** Celular brasileiro (DDD + 9 dígitos começando com 9) em 55DDDNNNNNNNNN. */
export function celularBR(telefone) {
  let d = (telefone ?? "").replace(/\D/g, "");
  if (d.startsWith("55") && d.length === 13) d = d.slice(2);
  if (d.length === 11 && d[2] === "9") return `55${d}`;
  return null;
}

function emails(v) {
  const s = texto(v);
  if (!s) return [];
  const vistos = new Set();
  for (const e of s.split(/[;,\s]+/)) {
    const x = e.trim().toLowerCase();
    if (/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/.test(x)) vistos.add(x);
  }
  return [...vistos];
}

/** O kit protege CSV contra fórmula com um apóstrofo inicial; tira se vier. */
function semProtecaoCsv(v) {
  const s = texto(v);
  return s && /^'[=+\-@]/.test(s) ? s.slice(1) : s;
}

export function normalizarEmpresa(linha) {
  const nome = semProtecaoCsv(linha.title);
  if (!nome) return null;

  const telefone = texto(linha.phone);
  const listaEmails = emails(linha.emails);
  const redes = {};
  for (const r of REDES) {
    const v = texto(linha[r]);
    if (v) redes[r] = v;
  }

  const sinais = {
    meta_pixel: simNao(linha.fb_pixel),
    google_ads: simNao(linha.google_ads_tag),
    google_analytics: simNao(linha.analytics),
    tiktok_pixel: simNao(linha.tiktok_pixel),
    linkedin_insight: simNao(linha.linkedin_insight),
    bing_ads: simNao(linha.bing_ads),
    site_responsivo: simNao(linha.mobile_friendly),
    plataforma_site: texto(linha.cms),
  };
  const analisado = Object.values(sinais).some((v) => v !== null);
  const wa = celularBR(telefone);

  return {
    nome,
    categoria: texto(linha.category),
    telefone,
    telefone_digitos: digitos(telefone),
    whatsapp: wa ? `https://wa.me/${wa}` : null,
    email: listaEmails[0] ?? null,
    emails: listaEmails,
    site: texto(linha.website),
    endereco: semProtecaoCsv(linha.address),
    nota_google: numero(linha.review_rating),
    avaliacoes: numero(linha.review_count),
    redes,
    sinais: analisado ? sinais : null,
    pontuacao_intencao: numero(linha.intent_score),
    google_maps: texto(linha.link),
    place_id: texto(linha.place_id),
    latitude: numero(linha.latitude),
    longitude: numero(linha.longitude),
  };
}

/**
 * Payload do POST /api/commercial-leads/ingest (contrato §3). Só chaves que
 * a rota conhece; o restante fica no resultado local. Empresa sem telefone e
 * sem e-mail não vira payload (a rota recusaria: validation_error).
 */
export function payloadIngestao(empresa) {
  if (!empresa || (!empresa.telefone && !empresa.email)) return null;
  const p = {
    company_name: empresa.nome,
    origin: ORIGEM_CRM,
  };
  const opcionais = {
    phone: empresa.telefone,
    email: empresa.email,
    category: empresa.categoria,
    address: empresa.endereco,
    rating: empresa.nota_google === null ? null : String(empresa.nota_google),
    review_count: empresa.avaliacoes === null ? null : String(empresa.avaliacoes),
    website: empresa.site,
    instagram: empresa.redes.instagram ?? null,
    facebook: empresa.redes.facebook ?? null,
    // chaves estendidas (§9.4): a rota grava em notes quando conhece
    google_maps: empresa.google_maps,
    whatsapp: empresa.whatsapp,
    linkedin: empresa.redes.linkedin ?? null,
    tiktok: empresa.redes.tiktok ?? null,
    meta_pixel: empresa.sinais ? simNaoTexto(empresa.sinais.meta_pixel) : null,
    google_ads: empresa.sinais ? simNaoTexto(empresa.sinais.google_ads) : null,
    site_platform: empresa.sinais?.plataforma_site ?? null,
  };
  for (const [k, v] of Object.entries(opcionais)) {
    if (v !== null && v !== undefined && v !== "") p[k] = v;
  }
  return p;
}

function simNaoTexto(v) {
  if (v === true) return "sim";
  if (v === false) return "não";
  return null;
}

/** Remove repetidas (mesmo place_id, ou mesmo telefone, ou mesmo nome+endereço). */
export function semRepetidas(empresas) {
  const vistos = new Set();
  const saida = [];
  for (const e of empresas) {
    const chaves = [
      e.place_id && `p:${e.place_id}`,
      e.telefone_digitos && `t:${e.telefone_digitos}`,
      `n:${e.nome.toLowerCase()}|${(e.endereco ?? "").toLowerCase()}`,
    ].filter(Boolean);
    if (chaves.some((c) => vistos.has(c))) continue;
    chaves.forEach((c) => vistos.add(c));
    saida.push(e);
  }
  return saida;
}

export function montarResultado({ pedido, linhas, motor, inicio, fim }) {
  const empresas = semRepetidas(linhas.map(normalizarEmpresa).filter(Boolean));
  const payloads = empresas.map(payloadIngestao).filter(Boolean);
  return {
    versao: VERSAO_RESULTADO,
    pedido_id: pedido.pedido_id,
    autorizado_por: pedido.autorizado_por,
    origem: pedido.origem,
    busca: pedido.busca,
    motor,
    iniciado_em: inicio,
    concluido_em: fim,
    resumo: {
      empresas: empresas.length,
      com_telefone: empresas.filter((e) => e.telefone).length,
      com_whatsapp: empresas.filter((e) => e.whatsapp).length,
      com_email: empresas.filter((e) => e.email).length,
      sem_site: empresas.filter((e) => !e.site).length,
      anunciam: empresas.filter((e) => e.sinais && (e.sinais.meta_pixel || e.sinais.google_ads)).length,
      prontas_para_crm: payloads.length,
    },
    empresas,
    crm: { payloads },
  };
}
