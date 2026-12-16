import { NextResponse, type NextRequest } from "next/server";
import { dentroDoLimite, exigirUsuarioProspeccao } from "@/lib/prospeccao/acesso";
import { gerarPedidoId, LIMITES_PROSPECCAO, LOCAIS_PERMITIDOS, montarCorpo, validarEntradaPedido } from "@/lib/prospeccao/pedido";
import {
  buscasUltimas24h, expirouNaFila, gravarPedido, listarPedidos, paraTela, type RegistroPedido,
} from "@/lib/prospeccao/registro";
import { withMutationProtection } from "@/lib/workspaces/assert-not-preview";

/**
 * GET  /api/prospeccao/pedidos  → pedidos recentes, limite diário e se a ponte está pronta.
 * POST /api/prospeccao/pedidos  → cria um pedido na fila (o Mac busca pela ponte).
 *
 * A busca não cria lead nenhum: o resultado volta para revisão na tela.
 */
export const dynamic = "force-dynamic";

function ponteConfigurada() {
  return Boolean(process.env.LOKAT_PROSPECCAO_PEDIDO_SECRET && process.env.LOKAT_PROSPECCAO_PONTE_SECRET);
}

export async function GET() {
  const auth = await exigirUsuarioProspeccao();
  if ("resposta" in auth) return auth.resposta;
  try {
    const regs = await listarPedidos();
    const agora = Date.now();
    return NextResponse.json({
      ok: true,
      pedidos: regs.slice(0, 50).map((r) => paraTela(expirouNaFila(r, agora) ? { ...r, estado: "falhou", motivo: "Expirou na fila: o Mac não buscou o pedido em 24 h." } : r)),
      limite: { usadas_24h: buscasUltimas24h(regs, agora), maximo: LIMITES_PROSPECCAO.pedidosPorDia },
      locais: LOCAIS_PERMITIDOS,
      ponte_configurada: ponteConfigurada(),
    });
  } catch (e) {
    console.error("[prospeccao] erro ao listar pedidos", (e as Error).message);
    return NextResponse.json({ ok: false, error: "Não foi possível carregar as buscas agora." }, { status: 500 });
  }
}

export const POST = withMutationProtection(async (req: NextRequest) => {
  const auth = await exigirUsuarioProspeccao();
  if ("resposta" in auth) return auth.resposta;
  const { usuario } = auth;

  if (!ponteConfigurada()) {
    return NextResponse.json({ ok: false, error: "A ponte com o Mac ainda não está configurada neste ambiente." }, { status: 503 });
  }
  if (!dentroDoLimite(`criar:${usuario.id}`, 5, 60_000)) {
    return NextResponse.json({ ok: false, error: "Muitas tentativas. Espere um minuto." }, { status: 429 });
  }

  let corpo: unknown;
  try {
    corpo = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "JSON inválido." }, { status: 400 });
  }
  const v = validarEntradaPedido(corpo);
  if (!v.ok) return NextResponse.json({ ok: false, error: v.erro }, { status: 400 });

  try {
    const regs = await listarPedidos();
    const agora = Date.now();
    if (buscasUltimas24h(regs, agora) >= LIMITES_PROSPECCAO.pedidosPorDia) {
      return NextResponse.json({ ok: false, error: `Limite de ${LIMITES_PROSPECCAO.pedidosPorDia} buscas em 24 h atingido.` }, { status: 429 });
    }
    const ativo = regs.find((r) => (r.estado === "na_fila" && !expirouNaFila(r, agora)) || r.estado === "executando");
    if (ativo) {
      return NextResponse.json({ ok: false, error: "Já existe uma busca na fila ou em execução. Espere ela terminar." }, { status: 409 });
    }

    const pedidoId = gerarPedidoId(v.localId);
    const autorizadoPor = usuario.email ?? usuario.id;
    const corpoPedido = montarCorpo({ pedidoId, autorizadoPor, busca: v.busca });
    const reg: RegistroPedido = {
      versao: 1,
      pedido_id: pedidoId,
      estado: "na_fila",
      origem: "lokat-os",
      criado_em: corpoPedido.criado_em,
      criado_por: { id: usuario.id, email: usuario.email, nome: null },
      local_id: v.localId,
      busca: v.busca,
      corpo: JSON.stringify(corpoPedido),
      entregue_em: null,
      concluido_em: null,
      progresso: null,
      motivo: null,
      resumo: null,
      resumo_adaptador: null,
      envio_adaptador: null,
      inclusoes: [],
    };
    await gravarPedido(reg);
    return NextResponse.json({ ok: true, pedido: paraTela(reg) }, { status: 201 });
  } catch (e) {
    console.error("[prospeccao] erro ao criar pedido", (e as Error).message);
    return NextResponse.json({ ok: false, error: "Não foi possível criar a busca agora." }, { status: 500 });
  }
});
