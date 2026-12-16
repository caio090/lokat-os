/**
 * Registro de cada pedido (a "linha da fila"), em `pedidos/<id>.json`, e
 * resultado em `resultados/<id>.json`. Ver store.ts.
 *
 * Estados: na_fila → executando → concluido | falhou | recusado.
 * Só o Mac (pela ponte) move de executando para o fim; só a tela cria.
 */
import type { BuscaPedido } from "@/lib/prospeccao/pedido";
import { LIMITES_PROSPECCAO } from "@/lib/prospeccao/pedido";
import type { Resultado, Resumo } from "@/lib/prospeccao/resultado";
import { obterStore, type ProspeccaoStore } from "@/lib/prospeccao/store";

export type EstadoPedido = "na_fila" | "executando" | "concluido" | "falhou" | "recusado";
export const ESTADOS_FINAIS: ReadonlySet<EstadoPedido> = new Set(["concluido", "falhou", "recusado"]);

export interface Progresso {
  etapa: string | null;
  percentual: number | null;
  empresas: number | null;
  detalhe: string | null;
  atualizado_em: string;
}

export interface Inclusao {
  em: string;
  por: string;
  chave: string;
  nome: string;
  resultado: "criado" | "duplicado" | "falhou" | "recusado";
  lead_id?: string;
  matched_by?: "phone" | "email";
  erro?: string;
}

export interface RegistroPedido {
  versao: 1;
  pedido_id: string;
  estado: EstadoPedido;
  origem: "lokat-os" | "manual";
  criado_em: string;
  criado_por: { id: string | null; email: string | null; nome: string | null };
  local_id: string | null;
  busca: BuscaPedido | Record<string, unknown>;
  /** Corpo JSON exato que será assinado na entrega ao Mac (só pedidos da tela). */
  corpo: string | null;
  entregue_em: string | null;
  concluido_em: string | null;
  progresso: Progresso | null;
  motivo: string | null;
  resumo: Resumo | null;
  resumo_adaptador: Partial<Resumo> | null;
  envio_adaptador: Resultado["envio_adaptador"];
  inclusoes: Inclusao[];
}

export const caminhoPedido = (id: string) => `pedidos/${id}.json`;
export const caminhoResultado = (id: string) => `resultados/${id}.json`;

export async function lerPedido(id: string, store: ProspeccaoStore = obterStore()) {
  if (!/^[A-Za-z0-9._-]{6,80}$/.test(id)) return null;
  return store.ler<RegistroPedido>(caminhoPedido(id));
}

export async function gravarPedido(reg: RegistroPedido, store: ProspeccaoStore = obterStore()) {
  await store.gravar(caminhoPedido(reg.pedido_id), reg);
}

export async function lerResultado(id: string, store: ProspeccaoStore = obterStore()) {
  if (!/^[A-Za-z0-9._-]{6,80}$/.test(id)) return null;
  return store.ler<Resultado>(caminhoResultado(id));
}

export async function listarPedidos(store: ProspeccaoStore = obterStore()): Promise<RegistroPedido[]> {
  const nomes = await store.listar("pedidos");
  const regs = await Promise.all(nomes.slice(0, 200).map((n) => store.ler<RegistroPedido>(`pedidos/${n}`)));
  return regs
    .filter((r): r is RegistroPedido => Boolean(r))
    .sort((a, b) => b.criado_em.localeCompare(a.criado_em));
}

/** Buscas criadas pela tela nas últimas 24 h (limite do contrato: 10). */
export function buscasUltimas24h(regs: RegistroPedido[], agora = Date.now()): number {
  return regs.filter((r) => r.origem === "lokat-os" && agora - Date.parse(r.criado_em) < 24 * 3600_000).length;
}

/** Pedido na fila há mais tempo que a validade do envelope: nunca será aceito pelo Mac. */
export function expirouNaFila(r: RegistroPedido, agora = Date.now()): boolean {
  return r.estado === "na_fila" && agora - Date.parse(r.criado_em) > LIMITES_PROSPECCAO.validadeHoras * 3600_000;
}

/** Visão segura para a tela: nunca devolve o corpo a ser assinado. */
export function paraTela(r: RegistroPedido) {
  const { corpo: _corpo, ...resto } = r;
  void _corpo;
  return resto;
}
