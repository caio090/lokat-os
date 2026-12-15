// Pedido de pesquisa autorizado (contrato: docs/integrations/PROSPECCAO.md §9).
//
// O pedido chega como um envelope assinado, no mesmo esquema da ponte de
// eventos do LOKAT OS: HMAC-SHA256(segredo, `${timestamp}.${corpo}`), onde
// `corpo` é a string JSON exatamente como foi assinada. Sem assinatura válida
// nada é executado.

import { createHmac, timingSafeEqual } from "node:crypto";

export const VERSAO_PEDIDO = 1;

// Limites de uso: protegem a conta/IP e respeitam o uso moderado que os
// termos do Google pedem. Valores fora disso fazem o pedido ser recusado,
// nunca "ajustado" em silêncio.
export const LIMITES = Object.freeze({
  termos: 5, // termos por pedido
  profundidade: 5, // páginas de ~20 resultados por termo
  grade: 3, // grade N x N (exige "local")
  tempoMaxSegundos: 1800,
  validadeMaxHoras: 24, // pedido assinado vale no máximo 24 h
  pedidosPorDia: 10,
});

const ORIGENS = new Set(["lokat-os", "openbot", "manual"]);
const FINALIDADES = new Set(["prospeccao_comercial"]);

export function assinar(segredo, corpo, timestamp = Math.floor(Date.now() / 1000)) {
  if (!segredo) throw new Error("segredo ausente");
  const ts = String(timestamp);
  const assinatura = createHmac("sha256", segredo).update(`${ts}.${corpo}`).digest("hex");
  return { timestamp: ts, assinatura, corpo };
}

export function verificarAssinatura(segredo, envelope) {
  if (!segredo) return { ok: false, motivo: "segredo do pedido não configurado no adaptador" };
  if (!envelope || typeof envelope !== "object") return { ok: false, motivo: "envelope inválido" };
  const { timestamp, assinatura, corpo } = envelope;
  if (typeof timestamp !== "string" || typeof assinatura !== "string" || typeof corpo !== "string") {
    return { ok: false, motivo: "envelope precisa de timestamp, assinatura e corpo (texto)" };
  }
  if (!/^[0-9a-f]{64}$/.test(assinatura)) return { ok: false, motivo: "assinatura mal formada" };

  const esperado = createHmac("sha256", segredo).update(`${timestamp}.${corpo}`).digest();
  const recebido = Buffer.from(assinatura, "hex");
  if (recebido.length !== esperado.length || !timingSafeEqual(recebido, esperado)) {
    return { ok: false, motivo: "assinatura não confere" };
  }
  return { ok: true };
}

function erro(motivo) {
  return { ok: false, motivo };
}

function inteiro(v, padrao, min, max, nome) {
  if (v === undefined || v === null) return { v: padrao };
  if (!Number.isInteger(v) || v < min || v > max) return { erro: `${nome} precisa ser inteiro entre ${min} e ${max}` };
  return { v };
}

/**
 * Valida o envelope inteiro (assinatura, validade, conteúdo) e devolve o
 * pedido normalizado. `agora` em segundos (testes).
 */
export function validarPedido(envelope, segredo, agora = Math.floor(Date.now() / 1000)) {
  const sig = verificarAssinatura(segredo, envelope);
  if (!sig.ok) return sig;

  const ts = Number(envelope.timestamp);
  if (!Number.isFinite(ts)) return erro("timestamp inválido");
  if (ts > agora + 300) return erro("timestamp no futuro");
  if (agora - ts > LIMITES.validadeMaxHoras * 3600) return erro("pedido assinado há mais de 24 h");

  let p;
  try {
    p = JSON.parse(envelope.corpo);
  } catch {
    return erro("corpo não é JSON válido");
  }
  if (!p || typeof p !== "object" || Array.isArray(p)) return erro("corpo precisa ser um objeto");

  if (p.versao !== VERSAO_PEDIDO) return erro(`versao precisa ser ${VERSAO_PEDIDO}`);
  if (typeof p.pedido_id !== "string" || !/^[A-Za-z0-9._-]{6,80}$/.test(p.pedido_id)) {
    return erro("pedido_id precisa ter 6 a 80 caracteres [A-Za-z0-9._-]");
  }
  if (!ORIGENS.has(p.origem)) return erro(`origem precisa ser uma de: ${[...ORIGENS].join(", ")}`);
  if (typeof p.autorizado_por !== "string" || !p.autorizado_por.trim()) return erro("autorizado_por é obrigatório");
  if (!FINALIDADES.has(p.finalidade)) return erro("finalidade precisa ser prospeccao_comercial");

  if (p.expira_em !== undefined) {
    const exp = Date.parse(p.expira_em);
    if (!Number.isFinite(exp)) return erro("expira_em inválido");
    if (exp / 1000 < agora) return erro("pedido expirado");
  }

  const b = p.busca;
  if (!b || typeof b !== "object") return erro("busca é obrigatória");

  if (!Array.isArray(b.termos) || b.termos.length === 0 || b.termos.length > LIMITES.termos) {
    return erro(`busca.termos precisa ter de 1 a ${LIMITES.termos} termos`);
  }
  const termos = b.termos.map((t) => (typeof t === "string" ? t.trim() : ""));
  if (termos.some((t) => !t || t.length > 120 || /[\u0000-\u001f]/.test(t))) {
    return erro("cada termo precisa ser texto de 1 a 120 caracteres");
  }

  const local = typeof b.local === "string" && b.local.trim() ? b.local.trim() : null;
  const temCoord = b.lat !== undefined || b.lon !== undefined;
  let lat = null;
  let lon = null;
  if (temCoord) {
    lat = Number(b.lat);
    lon = Number(b.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
      return erro("busca.lat/lon inválidos");
    }
  }
  if (!local && !temCoord) return erro("busca precisa de local (cidade/bairro) ou de lat/lon");

  const prof = inteiro(b.profundidade, 1, 1, LIMITES.profundidade, "busca.profundidade");
  if (prof.erro) return erro(prof.erro);
  const grade = inteiro(b.grade, 0, 0, LIMITES.grade, "busca.grade");
  if (grade.erro) return erro(grade.erro);
  if (grade.v > 0 && !local) return erro("busca.grade exige busca.local (a grade divide a área da cidade)");
  const tempo = inteiro(b.tempo_max_segundos, 600, 60, LIMITES.tempoMaxSegundos, "busca.tempo_max_segundos");
  if (tempo.erro) return erro(tempo.erro);

  const idioma = b.idioma ?? "pt";
  const pais = b.pais ?? "br";
  if (!/^[a-z]{2}$/.test(idioma) || !/^[a-z]{2}$/.test(pais)) return erro("idioma e pais são códigos de 2 letras");

  const enviarAoCrm = p.destino?.enviar_ao_crm === true;

  return {
    ok: true,
    pedido: {
      versao: p.versao,
      pedido_id: p.pedido_id,
      origem: p.origem,
      autorizado_por: p.autorizado_por.trim(),
      finalidade: p.finalidade,
      criado_em: typeof p.criado_em === "string" ? p.criado_em : null,
      expira_em: p.expira_em ?? null,
      busca: {
        termos,
        local,
        lat,
        lon,
        profundidade: prof.v,
        grade: grade.v,
        tempo_max_segundos: tempo.v,
        idioma,
        pais,
        analisar_sites: b.analisar_sites !== false,
        detectar_pixel: b.detectar_pixel !== false,
      },
      destino: { enviar_ao_crm: enviarAoCrm },
    },
  };
}
