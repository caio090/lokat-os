/**
 * Pedido de pesquisa criado pela tela de Prospecção (PROSPECCAO.md §9.2 e §10).
 *
 * O servidor valida a entrada, monta o corpo no formato que o adaptador
 * local (scripts/prospeccao/lib/pedido.mjs) aceita e assina o envelope com
 * LOKAT_PROSPECCAO_PEDIDO_SECRET no momento da entrega ao Mac. O segredo
 * nunca sai do servidor.
 */
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/** Mesmos tetos do adaptador (scripts/prospeccao/lib/pedido.mjs → LIMITES). */
export const LIMITES_PROSPECCAO = Object.freeze({
  termos: 5,
  profundidade: 5,
  tempoMinSegundos: 60,
  tempoMaxSegundos: 1800,
  validadeHoras: 24,
  pedidosPorDia: 10,
});

/**
 * Áreas autorizadas. Só Floriano (PI) por decisão do Caio: nenhuma cidade
 * vizinha e nenhuma grade que amplie a área. Para incluir outra área, é
 * preciso autorização explícita e uma nova entrada aqui.
 */
export const LOCAIS_PERMITIDOS = Object.freeze([
  { id: "floriano-pi", rotulo: "Floriano, PI", local: "Floriano, Piauí, Brasil" },
] as const);

export type LocalId = (typeof LOCAIS_PERMITIDOS)[number]["id"];

export interface BuscaPedido {
  termos: string[];
  local: string;
  profundidade: number;
  grade: 0;
  tempo_max_segundos: number;
  idioma: "pt";
  pais: "br";
  analisar_sites: boolean;
  detectar_pixel: boolean;
}

export type ValidacaoEntrada =
  | { ok: true; localId: LocalId; busca: BuscaPedido }
  | { ok: false; erro: string };

function inteiroEntre(v: unknown, padrao: number, min: number, max: number): number | null {
  if (v === undefined || v === null || v === "") return padrao;
  const n = typeof v === "string" ? Number(v) : v;
  if (typeof n !== "number" || !Number.isInteger(n) || n < min || n > max) return null;
  return n;
}

export function validarEntradaPedido(input: unknown): ValidacaoEntrada {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { ok: false, erro: "Corpo inválido." };
  const b = input as Record<string, unknown>;

  const local = LOCAIS_PERMITIDOS.find((l) => l.id === b.local_id);
  if (!local) return { ok: false, erro: "Área não autorizada. Hoje só Floriano, PI está liberada." };

  if (!Array.isArray(b.termos)) return { ok: false, erro: "Informe de 1 a 5 termos de busca." };
  const termos: string[] = [];
  for (const t of b.termos) {
    if (typeof t !== "string") return { ok: false, erro: "Cada termo precisa ser texto." };
    const limpo = t.replace(/\s+/g, " ").trim();
    if (!limpo) continue;
    if (limpo.length > 120 || /[\u0000-\u001f]/.test(limpo)) return { ok: false, erro: "Cada termo pode ter até 120 caracteres." };
    if (!termos.some((x) => x.toLowerCase() === limpo.toLowerCase())) termos.push(limpo);
  }
  if (termos.length < 1 || termos.length > LIMITES_PROSPECCAO.termos) {
    return { ok: false, erro: `Informe de 1 a ${LIMITES_PROSPECCAO.termos} termos de busca.` };
  }

  const profundidade = inteiroEntre(b.profundidade, 1, 1, LIMITES_PROSPECCAO.profundidade);
  if (profundidade === null) return { ok: false, erro: `Profundidade precisa ser de 1 a ${LIMITES_PROSPECCAO.profundidade}.` };

  const tempo = inteiroEntre(b.tempo_max_segundos, 600, LIMITES_PROSPECCAO.tempoMinSegundos, LIMITES_PROSPECCAO.tempoMaxSegundos);
  if (tempo === null) return { ok: false, erro: "Tempo máximo precisa ser de 1 a 30 minutos." };

  // A grade divide a área da cidade em N x N buscas: fica sempre em 0 para
  // não ampliar a área sem autorização (pedido do Caio, 2026-12-16).
  if (b.grade !== undefined && b.grade !== 0 && b.grade !== "0") {
    return { ok: false, erro: "Grade de área não está liberada." };
  }

  return {
    ok: true,
    localId: local.id,
    busca: {
      termos,
      local: local.local,
      profundidade,
      grade: 0,
      tempo_max_segundos: tempo,
      idioma: "pt",
      pais: "br",
      analisar_sites: b.analisar_sites !== false,
      detectar_pixel: b.detectar_pixel !== false,
    },
  };
}

export function gerarPedidoId(localId: string, agora = new Date()): string {
  const d = agora.toISOString().slice(0, 10).replace(/-/g, "");
  return `lokat-${localId}-${d}-${randomBytes(3).toString("hex")}`;
}

export interface CorpoPedido {
  versao: 1;
  pedido_id: string;
  origem: "lokat-os";
  autorizado_por: string;
  finalidade: "prospeccao_comercial";
  criado_em: string;
  expira_em: string;
  busca: BuscaPedido;
  /** A tela nunca pede gravação automática: o CRM só recebe o que a equipe selecionar. */
  destino: { enviar_ao_crm: false };
}

export function montarCorpo(args: { pedidoId: string; autorizadoPor: string; busca: BuscaPedido; agora?: Date }): CorpoPedido {
  const agora = args.agora ?? new Date();
  return {
    versao: 1,
    pedido_id: args.pedidoId,
    origem: "lokat-os",
    autorizado_por: args.autorizadoPor,
    finalidade: "prospeccao_comercial",
    criado_em: agora.toISOString(),
    expira_em: new Date(agora.getTime() + LIMITES_PROSPECCAO.validadeHoras * 3600_000).toISOString(),
    busca: args.busca,
    destino: { enviar_ao_crm: false },
  };
}

export interface Envelope {
  timestamp: string;
  assinatura: string;
  corpo: string;
}

/** HMAC-SHA256(segredo, `${timestamp}.${corpo}`): mesmo esquema do adaptador. */
export function assinarEnvelope(segredo: string, corpo: string, timestamp = Math.floor(Date.now() / 1000)): Envelope {
  if (!segredo) throw new Error("segredo ausente");
  const ts = String(timestamp);
  return { timestamp: ts, assinatura: createHmac("sha256", segredo).update(`${ts}.${corpo}`).digest("hex"), corpo };
}

/**
 * Confere a assinatura de uma chamada do Mac à ponte:
 * HMAC-SHA256(LOKAT_PROSPECCAO_PONTE_SECRET, `${timestamp}.${corpoBruto}`),
 * com no máximo 5 minutos de diferença de relógio.
 */
export function verificarChamadaPonte(
  segredo: string | undefined,
  timestamp: string | null,
  assinatura: string | null,
  corpoBruto: string,
  agora = Math.floor(Date.now() / 1000),
): { ok: true } | { ok: false; motivo: string } {
  if (!segredo) return { ok: false, motivo: "ponte não configurada" };
  if (!timestamp || !assinatura || !/^\d{9,12}$/.test(timestamp) || !/^[0-9a-f]{64}$/.test(assinatura)) {
    return { ok: false, motivo: "assinatura ausente ou mal formada" };
  }
  if (Math.abs(agora - Number(timestamp)) > 300) return { ok: false, motivo: "relógio fora da janela de 5 minutos" };
  const esperado = createHmac("sha256", segredo).update(`${timestamp}.${corpoBruto}`).digest();
  const recebido = Buffer.from(assinatura, "hex");
  if (recebido.length !== esperado.length || !timingSafeEqual(recebido, esperado)) {
    return { ok: false, motivo: "assinatura não confere" };
  }
  return { ok: true };
}
