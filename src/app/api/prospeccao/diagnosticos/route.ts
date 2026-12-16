import { NextResponse, type NextRequest } from "next/server";
import { dentroDoLimite, exigirUsuarioProspeccao } from "@/lib/prospeccao/acesso";
import {
  DIAG_MAX_TENTATIVAS, dadosDoLeadCrm, evento, gravarDiagnostico, gravarNoCrm, idDiagnostico, leadIdValido,
  lerDiagnostico, listarDiagnosticos, pedirDiagnostico, situacao,
} from "@/lib/prospeccao/diagnostico";
import { createRequiredSupabaseAdminClient, hasSupabaseServiceRoleKey } from "@/lib/supabase/server";
import { withMutationProtection } from "@/lib/workspaces/assert-not-preview";

/**
 * GET  /api/prospeccao/diagnosticos
 *      → diagnósticos pedidos ao OpenBot, com o estado calculado
 *        (aguardando | em_analise | concluido | falhou) e o resultado.
 * POST /api/prospeccao/diagnosticos { lead_id, acao: "pedir" | "tentar_novamente" }
 *      → pedir: cria o pedido do lead se ainda não existir (nunca duplica);
 *        tentar_novamente: só para falhou. Se o diagnóstico já estava pronto
 *        e só a gravação no CRM falhou, grava de novo sem refazer a análise.
 *
 * Nada aqui envia mensagem a ninguém. O OpenBot só lê e analisa.
 */
export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await exigirUsuarioProspeccao();
  if ("resposta" in auth) return auth.resposta;
  try {
    const agora = Date.now();
    const regs = await listarDiagnosticos();
    return NextResponse.json({ ok: true, diagnosticos: regs.map((r) => situacao(r, agora)) });
  } catch (e) {
    console.error("[prospeccao/diagnosticos] erro ao listar", (e as Error).message);
    return NextResponse.json({ ok: false, error: "Não foi possível carregar os diagnósticos agora." }, { status: 500 });
  }
}

export const POST = withMutationProtection(async (req: NextRequest) => {
  const auth = await exigirUsuarioProspeccao();
  if ("resposta" in auth) return auth.resposta;
  const { usuario } = auth;
  if (!dentroDoLimite(`diag:${usuario.id}`, 20, 60_000)) {
    return NextResponse.json({ ok: false, error: "Muitas tentativas. Espere um minuto." }, { status: 429 });
  }
  if (!hasSupabaseServiceRoleKey()) {
    return NextResponse.json({ ok: false, error: "Configuração de banco ausente." }, { status: 503 });
  }

  let corpo: { lead_id?: unknown; acao?: unknown };
  try {
    corpo = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "JSON inválido." }, { status: 400 });
  }
  if (!leadIdValido(corpo.lead_id)) return NextResponse.json({ ok: false, error: "lead_id inválido." }, { status: 400 });
  const leadId = corpo.lead_id;
  const por = usuario.email ?? usuario.id;
  const admin = createRequiredSupabaseAdminClient();

  try {
    if (corpo.acao === "pedir") {
      const existente = await lerDiagnostico(idDiagnostico(leadId));
      if (existente) return NextResponse.json({ ok: true, criado: false, diagnostico: situacao(existente) });
      const { data: lead, error } = await admin
        .from("commercial_leads")
        .select("id, company_name, contact_phone, contact_email, origin, interest, notes")
        .eq("id", leadId)
        .maybeSingle();
      if (error) return NextResponse.json({ ok: false, error: "Não foi possível ler o lead." }, { status: 500 });
      if (!lead) return NextResponse.json({ ok: false, error: "Lead não encontrado no CRM." }, { status: 404 });
      const r = await pedirDiagnostico(leadId, dadosDoLeadCrm(lead as Record<string, unknown>), por);
      return NextResponse.json({ ok: true, criado: r.criado, diagnostico: r.registro });
    }

    if (corpo.acao === "tentar_novamente") {
      const bruto = await lerDiagnostico(idDiagnostico(leadId));
      if (!bruto) return NextResponse.json({ ok: false, error: "Diagnóstico não encontrado." }, { status: 404 });
      const reg = situacao(bruto);
      if (reg.estado !== "falhou") {
        return NextResponse.json({ ok: false, error: `Só dá para tentar de novo um diagnóstico que falhou (está ${reg.estado}).`, diagnostico: reg }, { status: 409 });
      }

      // Análise pronta, só a gravação no CRM falhou: grava de novo, sem chamar o OpenBot.
      if (reg.resultado && !reg.crm?.atividade_id) {
        const crm = await gravarNoCrm(admin, leadId, reg.resultado);
        const agora = new Date().toISOString();
        const novo = crm.ok
          ? evento({ ...reg, estado: "concluido", motivo: null, concluido_em: agora, crm: { atividade_id: crm.atividade_id, gravado_em: agora, erro: null } }, "concluido", `gravado no CRM (nova tentativa por ${por})`)
          : evento({ ...reg, motivo: `Diagnóstico pronto, mas não gravado no CRM: ${crm.erro}`, crm: { atividade_id: null, gravado_em: null, erro: crm.erro } }, "falhou", crm.erro);
        await gravarDiagnostico(novo);
        return NextResponse.json({ ok: crm.ok, diagnostico: novo, ...(crm.ok ? {} : { error: novo.motivo }) }, { status: crm.ok ? 200 : 502 });
      }

      if (reg.tentativa >= DIAG_MAX_TENTATIVAS) {
        return NextResponse.json({ ok: false, error: `Limite de ${DIAG_MAX_TENTATIVAS} tentativas atingido. Verifique o OpenBot antes.`, diagnostico: reg }, { status: 409 });
      }
      const novo = evento({
        ...reg, estado: "aguardando", tentativa: reg.tentativa + 1, motivo: null, etapa: null, entregue_em: null, resultado: null, crm: null,
      }, "nova tentativa", `tentativa ${reg.tentativa + 1}, por ${por}`);
      await gravarDiagnostico(novo);
      return NextResponse.json({ ok: true, diagnostico: novo });
    }

    return NextResponse.json({ ok: false, error: "acao deve ser pedir ou tentar_novamente." }, { status: 400 });
  } catch (e) {
    console.error("[prospeccao/diagnosticos] erro", (e as Error).message);
    return NextResponse.json({ ok: false, error: "Erro interno." }, { status: 500 });
  }
});
