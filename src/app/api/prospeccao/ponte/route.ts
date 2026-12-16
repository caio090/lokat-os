import { NextResponse, type NextRequest } from "next/server";
import { assinarEnvelope, verificarChamadaPonte } from "@/lib/prospeccao/pedido";
import {
  ESTADOS_FINAIS, expirouNaFila, gravarPedido, lerPedido, listarPedidos, caminhoResultado, type EstadoPedido, type RegistroPedido,
} from "@/lib/prospeccao/registro";
import { calcularResumo, sanearResultado } from "@/lib/prospeccao/resultado";
import { obterStore } from "@/lib/prospeccao/store";

/**
 * POST /api/prospeccao/ponte — única porta entre o site e o adaptador no Mac.
 *
 * O Mac SEMPRE inicia a conexão (HTTPS de saída); nada no Mac fica exposto.
 * Cada chamada vem assinada: HMAC-SHA256(LOKAT_PROSPECCAO_PONTE_SECRET,
 * `${x-lokat-timestamp}.${corpo bruto}`) em x-lokat-assinatura, ±5 min.
 * Sem o segredo configurado a rota responde 401 sempre (fail-closed).
 *
 * Ações:
 *  - proximo   → entrega o pedido mais antigo da fila, como envelope
 *                assinado com LOKAT_PROSPECCAO_PEDIDO_SECRET (o adaptador
 *                confere a assinatura de novo antes de executar).
 *  - status    → progresso informado pelo adaptador.
 *  - resultado → resultado normalizado; o pedido vira "concluido".
 *  - importar  → publica para revisão um resultado já coletado localmente
 *                (pedido feito pelo terminal). Nunca grava no CRM.
 */
export const dynamic = "force-dynamic";

const LIMITE_CORPO = 8 * 1024 * 1024;

function erro(status: number, mensagem: string) {
  return NextResponse.json({ ok: false, error: mensagem }, { status });
}

function texto(v: unknown, max: number): string | null {
  return typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null;
}

export async function POST(req: NextRequest) {
  const bruto = await req.text();
  if (bruto.length > LIMITE_CORPO) return erro(413, "corpo grande demais");

  const auth = verificarChamadaPonte(
    process.env.LOKAT_PROSPECCAO_PONTE_SECRET,
    req.headers.get("x-lokat-timestamp"),
    req.headers.get("x-lokat-assinatura"),
    bruto,
  );
  if (!auth.ok) return erro(401, "não autorizado");

  let corpo: Record<string, unknown>;
  try {
    corpo = JSON.parse(bruto);
    if (!corpo || typeof corpo !== "object" || Array.isArray(corpo)) throw new Error();
  } catch {
    return erro(400, "JSON inválido");
  }

  try {
    switch (corpo.acao) {
      case "proximo": return await proximo();
      case "status": return await status(corpo);
      case "resultado": return await resultado(corpo);
      case "importar": return await importar(corpo);
      default: return erro(400, "ação desconhecida");
    }
  } catch (e) {
    console.error("[prospeccao/ponte] erro", (e as Error).message);
    return erro(500, "erro interno");
  }
}

async function proximo() {
  const segredoPedido = process.env.LOKAT_PROSPECCAO_PEDIDO_SECRET;
  if (!segredoPedido) return erro(503, "segredo dos pedidos não configurado no site");

  const regs = await listarPedidos();
  const agora = Date.now();
  // Pedidos vencidos na fila são encerrados aqui para não ficarem "na fila" para sempre.
  for (const r of regs.filter((x) => expirouNaFila(x, agora))) {
    await gravarPedido({ ...r, estado: "falhou", motivo: "Expirou na fila: o Mac não buscou o pedido em 24 h." });
  }
  const fila = regs
    .filter((r) => r.estado === "na_fila" && !expirouNaFila(r, agora) && r.corpo)
    .sort((a, b) => a.criado_em.localeCompare(b.criado_em));
  const alvo = fila[0];
  if (!alvo) return NextResponse.json({ ok: true, pedido: null });

  const entregue: RegistroPedido = {
    ...alvo,
    estado: "executando",
    entregue_em: new Date().toISOString(),
    progresso: { etapa: "entregue ao Mac", percentual: 0, empresas: 0, detalhe: null, atualizado_em: new Date().toISOString() },
  };
  await gravarPedido(entregue);
  return NextResponse.json({ ok: true, pedido: assinarEnvelope(segredoPedido, alvo.corpo!) });
}

const ESTADOS_ADAPTADOR = new Set(["executando", "concluido", "falhou", "recusado"]);

async function status(corpo: Record<string, unknown>) {
  const id = texto(corpo.pedido_id, 80);
  const s = corpo.status && typeof corpo.status === "object" ? (corpo.status as Record<string, unknown>) : null;
  if (!id || !s) return erro(400, "pedido_id e status são obrigatórios");
  const reg = await lerPedido(id);
  if (!reg) return erro(404, "pedido desconhecido");
  if (ESTADOS_FINAIS.has(reg.estado)) return NextResponse.json({ ok: true, ignorado: "pedido já encerrado" });

  const estado = typeof s.estado === "string" && ESTADOS_ADAPTADOR.has(s.estado) ? (s.estado as EstadoPedido) : "executando";
  // "concluido" só entra com o resultado (ação resultado), nunca por status.
  const novoEstado: EstadoPedido = estado === "concluido" ? "executando" : estado;
  const pct = typeof s.percentual === "number" && Number.isFinite(s.percentual) ? Math.max(0, Math.min(100, Math.round(s.percentual))) : null;
  const emp = typeof s.empresas === "number" && Number.isFinite(s.empresas) ? Math.max(0, Math.round(s.empresas)) : null;

  await gravarPedido({
    ...reg,
    estado: novoEstado,
    motivo: novoEstado === "falhou" || novoEstado === "recusado" ? texto(s.motivo, 500) ?? "sem motivo informado" : reg.motivo,
    concluido_em: ESTADOS_FINAIS.has(novoEstado) ? new Date().toISOString() : reg.concluido_em,
    progresso: {
      etapa: texto(s.etapa, 120),
      percentual: pct,
      empresas: emp,
      detalhe: texto(s.detalhe, 200),
      atualizado_em: new Date().toISOString(),
    },
  });
  return NextResponse.json({ ok: true });
}

async function resultado(corpo: Record<string, unknown>) {
  const id = texto(corpo.pedido_id, 80);
  if (!id) return erro(400, "pedido_id é obrigatório");
  const reg = await lerPedido(id);
  if (!reg) return erro(404, "pedido desconhecido");
  if (reg.estado === "concluido") return NextResponse.json({ ok: true, ignorado: "resultado já recebido" });

  const v = sanearResultado(corpo.resultado);
  if (!v.ok) return erro(400, `resultado inválido: ${v.erro}`);
  if (v.resultado.pedido_id !== id) return erro(400, "pedido_id do resultado não confere");

  await obterStore().gravar(caminhoResultado(id), v.resultado);
  const resumo = calcularResumo(v.resultado.empresas);
  await gravarPedido({
    ...reg,
    estado: "concluido",
    motivo: null,
    concluido_em: v.resultado.concluido_em ?? new Date().toISOString(),
    resumo,
    resumo_adaptador: v.resultado.resumo_adaptador,
    envio_adaptador: v.resultado.envio_adaptador,
    progresso: { etapa: "concluído", percentual: 100, empresas: resumo.empresas, detalhe: null, atualizado_em: new Date().toISOString() },
  });
  return NextResponse.json({ ok: true, resumo });
}

async function importar(corpo: Record<string, unknown>) {
  const v = sanearResultado(corpo.resultado);
  if (!v.ok) return erro(400, `resultado inválido: ${v.erro}`);
  const r = v.resultado;
  if (await lerPedido(r.pedido_id)) return erro(409, "já existe uma busca com este pedido_id no site");

  await obterStore().gravar(caminhoResultado(r.pedido_id), r);
  const resumo = calcularResumo(r.empresas);
  const agora = new Date().toISOString();
  await gravarPedido({
    versao: 1,
    pedido_id: r.pedido_id,
    estado: "concluido",
    origem: "manual",
    criado_em: r.iniciado_em ?? agora,
    criado_por: { id: null, email: null, nome: r.autorizado_por },
    local_id: null,
    busca: r.busca ?? {},
    corpo: null,
    entregue_em: null,
    concluido_em: r.concluido_em ?? agora,
    progresso: { etapa: "importado do Mac", percentual: 100, empresas: resumo.empresas, detalhe: null, atualizado_em: agora },
    motivo: null,
    resumo,
    resumo_adaptador: r.resumo_adaptador,
    envio_adaptador: r.envio_adaptador,
    inclusoes: [],
  });
  return NextResponse.json({ ok: true, resumo });
}
