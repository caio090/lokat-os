import { NextResponse, type NextRequest } from "next/server";
import { createRequiredSupabaseAdminClient, hasSupabaseServiceRoleKey } from "@/lib/supabase/server";
import { ingestProspect } from "@/lib/commercial-leads/ingest-prospect";
import { dentroDoLimite, exigirUsuarioProspeccao } from "@/lib/prospeccao/acesso";
import { gravarPedido, lerPedido, lerResultado, type Inclusao } from "@/lib/prospeccao/registro";
import { payloadCrm } from "@/lib/prospeccao/resultado";
import { dadosDaEmpresa, pedirDiagnostico } from "@/lib/prospeccao/diagnostico";
import { withMutationProtection } from "@/lib/workspaces/assert-not-preview";

/**
 * POST /api/prospeccao/pedidos/[id]/crm  { chaves: string[], confirmar: true }
 *
 * Inclui no CRM comercial SÓ as empresas selecionadas na tela, pelo mesmo
 * núcleo da rota de ingestão (validação + deduplicação por telefone/e-mail).
 * Leads nascem em novo_lead. Nenhuma mensagem é enviada a ninguém.
 */
export const dynamic = "force-dynamic";
const MAX_POR_VEZ = 100;

export const POST = withMutationProtection(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const auth = await exigirUsuarioProspeccao();
  if ("resposta" in auth) return auth.resposta;
  const { usuario } = auth;
  const { id } = await ctx.params;

  if (!hasSupabaseServiceRoleKey()) {
    return NextResponse.json({ ok: false, error: "Configuração de banco ausente." }, { status: 503 });
  }
  if (!dentroDoLimite(`crm:${usuario.id}`, 10, 60_000)) {
    return NextResponse.json({ ok: false, error: "Muitas tentativas. Espere um minuto." }, { status: 429 });
  }

  let corpo: { chaves?: unknown; confirmar?: unknown; pedir_diagnostico?: unknown };
  try {
    corpo = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "JSON inválido." }, { status: 400 });
  }
  if (corpo.confirmar !== true) {
    return NextResponse.json({ ok: false, error: "Confirmação explícita necessária." }, { status: 400 });
  }
  const querDiagnostico = corpo.pedir_diagnostico === true;
  if (!Array.isArray(corpo.chaves) || corpo.chaves.length === 0 || corpo.chaves.some((c) => typeof c !== "string")) {
    return NextResponse.json({ ok: false, error: "Selecione ao menos uma empresa." }, { status: 400 });
  }
  const chaves = [...new Set(corpo.chaves as string[])];
  if (chaves.length > MAX_POR_VEZ) {
    return NextResponse.json({ ok: false, error: `Inclua no máximo ${MAX_POR_VEZ} empresas por vez.` }, { status: 400 });
  }

  const reg = await lerPedido(id);
  if (!reg || reg.estado !== "concluido") {
    return NextResponse.json({ ok: false, error: "Busca não encontrada ou ainda não concluída." }, { status: 404 });
  }
  const resultado = await lerResultado(id);
  if (!resultado) return NextResponse.json({ ok: false, error: "Resultado não disponível." }, { status: 404 });

  const porChave = new Map(resultado.empresas.map((e) => [e.chave, e]));
  const admin = createRequiredSupabaseAdminClient();
  const por = usuario.email ?? usuario.id;
  const itens: Inclusao[] = [];

  for (const chave of chaves) {
    const e = porChave.get(chave);
    const em = new Date().toISOString();
    if (!e) {
      itens.push({ em, por, chave, nome: "(desconhecida)", resultado: "recusado", erro: "empresa não pertence a esta busca" });
      continue;
    }
    const payload = payloadCrm(e);
    if (!payload) {
      itens.push({ em, por, chave, nome: e.nome, resultado: "recusado", erro: "sem telefone e sem e-mail" });
      continue;
    }
    const r = await ingestProspect(admin, payload, { requestDiagnosis: querDiagnostico });
    if (!r.ok) itens.push({ em, por, chave, nome: e.nome, resultado: "falhou", erro: r.message });
    else if (r.duplicate) itens.push({ em, por, chave, nome: e.nome, resultado: "duplicado", lead_id: r.lead_id, matched_by: r.matched_by });
    else itens.push({ em, por, chave, nome: e.nome, resultado: "criado", lead_id: r.lead_id });
  }

  // Pedido de diagnóstico ao OpenBot só para os leads criados agora (o duplicado
  // pode ser pedido à parte, pela tela). Um registro por lead: repetir não duplica.
  let diagnosticosPedidos = 0;
  const diagnosticosFalhas: string[] = [];
  if (querDiagnostico) {
    for (const item of itens.filter((i) => i.resultado === "criado" && i.lead_id)) {
      const e = porChave.get(item.chave);
      if (!e) continue;
      try {
        const r = await pedirDiagnostico(item.lead_id!, dadosDaEmpresa(e), por);
        if (r.criado) diagnosticosPedidos += 1;
      } catch (err) {
        diagnosticosFalhas.push(item.nome);
        console.error("[prospeccao] diagnóstico não enfileirado", (err as Error).message);
      }
    }
  }

  // Registro de quem incluiu o quê. Se falhar, os leads já existem: avisa sem mentir.
  let registroSalvo = true;
  try {
    const atual = (await lerPedido(id)) ?? reg;
    await gravarPedido({ ...atual, inclusoes: [...atual.inclusoes, ...itens].slice(-5000) });
  } catch (e) {
    registroSalvo = false;
    console.error("[prospeccao] erro ao registrar inclusões", (e as Error).message);
  }

  const conta = (k: Inclusao["resultado"]) => itens.filter((i) => i.resultado === k).length;
  return NextResponse.json({
    ok: true,
    resumo: { criados: conta("criado"), duplicados: conta("duplicado"), falhas: conta("falhou"), recusados: conta("recusado") },
    itens,
    registro_salvo: registroSalvo,
    diagnosticos: { pedidos: diagnosticosPedidos, falhas: diagnosticosFalhas },
  });
});
