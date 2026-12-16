import { NextResponse, type NextRequest } from "next/server";
import { createRequiredSupabaseAdminClient, hasSupabaseServiceRoleKey } from "@/lib/supabase/server";
import { exigirUsuarioProspeccao } from "@/lib/prospeccao/acesso";
import { expirouNaFila, lerPedido, lerResultado, paraTela } from "@/lib/prospeccao/registro";
import { buscarDuplicados, calcularResumo, pendencias, type Duplicado } from "@/lib/prospeccao/resultado";

/**
 * GET /api/prospeccao/pedidos/[id] → estado do pedido e, se concluído, as
 * empresas com pendências de revisão e quem já está no CRM (só leitura).
 */
export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await exigirUsuarioProspeccao();
  if ("resposta" in auth) return auth.resposta;
  const { id } = await params;

  try {
    const reg = await lerPedido(id);
    if (!reg) return NextResponse.json({ ok: false, error: "Busca não encontrada." }, { status: 404 });
    const pedido = paraTela(expirouNaFila(reg) ? { ...reg, estado: "falhou", motivo: "Expirou na fila: o Mac não buscou o pedido em 24 h." } : reg);

    if (reg.estado !== "concluido") return NextResponse.json({ ok: true, pedido, resultado: null });

    const resultado = await lerResultado(id);
    if (!resultado) return NextResponse.json({ ok: true, pedido, resultado: null, aviso: "Resultado ainda não disponível." });

    let duplicados: Record<string, Duplicado> = {};
    let duplicadosVerificados = false;
    if (hasSupabaseServiceRoleKey()) {
      try {
        duplicados = await buscarDuplicados(createRequiredSupabaseAdminClient(), resultado.empresas);
        duplicadosVerificados = true;
      } catch (e) {
        console.error("[prospeccao] erro ao checar duplicados", (e as Error).message);
      }
    }

    return NextResponse.json({
      ok: true,
      pedido,
      resultado: {
        pedido_id: resultado.pedido_id,
        busca: resultado.busca,
        motor: resultado.motor,
        iniciado_em: resultado.iniciado_em,
        concluido_em: resultado.concluido_em,
        resumo: calcularResumo(resultado.empresas),
        resumo_adaptador: resultado.resumo_adaptador,
        envio_adaptador: resultado.envio_adaptador,
        duplicados_verificados: duplicadosVerificados,
        empresas: resultado.empresas.map((e) => ({
          ...e,
          pendencias: pendencias(e),
          no_crm: duplicados[e.chave] ?? null,
          incluida: reg.inclusoes.find((i) => i.chave === e.chave && (i.resultado === "criado" || i.resultado === "duplicado")) ?? null,
        })),
      },
    });
  } catch (e) {
    console.error("[prospeccao] erro ao ler pedido", (e as Error).message);
    return NextResponse.json({ ok: false, error: "Não foi possível carregar a busca agora." }, { status: 500 });
  }
}
