import { NextResponse, type NextRequest } from "next/server";
import {
  createRequiredSupabaseAdminClient,
  hasSupabaseServiceRoleKey,
} from "@/lib/supabase/server";
import { normalizeProspectPayload } from "@/lib/commercial-leads/normalize-prospect-payload";

/**
 * MISSÃO: INTEGRAÇÃO COMERCIAL AUTÔNOMA LOKAT — primeiro ponto de contrato
 * real entre uma fonte externa de prospecção (hoje: Google Maps Scraper
 * Kit; depois: qualquer tarefa devolvida pelo OpenBot) e o CRM comercial
 * real do LOKAT OS (`commercial_leads`). Até esta rota, não existia NENHUM
 * jeito de uma fonte externa criar um lead comercial -- só havia
 * `/api/leads/typebot`, que grava em `launch_waitlist` (funil de
 * cadastro da PRÓPRIA Lokat, tabela e significado diferentes -- nunca
 * confundir os dois "leads").
 *
 * Diferente do webhook do Typebot (secret opcional, pensado pra formulário
 * público): aqui o secret é OBRIGATÓRIO sempre que o service role existir.
 * Esta rota grava diretamente no pipeline comercial real -- sem segredo
 * configurado, qualquer um na internet poderia injetar empresa fictícia
 * no CRM. É uma decisão deliberada, diferente do padrão do Typebot.
 */
function validateSecret(req: NextRequest): boolean {
  const secret = process.env.LOKAT_PROSPECCAO_WEBHOOK_SECRET;
  if (!secret) return false; // sem variável configurada = rota fechada, nunca aberta por omissão
  const header = req.headers.get("x-lokat-webhook-secret");
  return header === secret;
}

export async function POST(req: NextRequest) {
  if (!hasSupabaseServiceRoleKey()) {
    return NextResponse.json(
      { ok: false, error: "server_error", message: "Configuração de banco ausente." },
      { status: 503 },
    );
  }

  if (!validateSecret(req)) {
    return NextResponse.json(
      { ok: false, error: "unauthorized", message: "Webhook secret ausente ou inválido." },
      { status: 401 },
    );
  }

  let raw: Record<string, unknown>;
  try {
    raw = await req.json() as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { ok: false, error: "validation_error", message: "JSON inválido." },
      { status: 400 },
    );
  }

  const lead = normalizeProspectPayload(raw);

  if (!lead.company_name) {
    return NextResponse.json(
      { ok: false, error: "validation_error", message: "company_name (ou name/business_name/title) é obrigatório." },
      { status: 400 },
    );
  }
  if (!lead.contact_phone && !lead.contact_email) {
    return NextResponse.json(
      { ok: false, error: "validation_error", message: "Obrigatório pelo menos um contato: phone ou email." },
      { status: 400 },
    );
  }

  const admin = createRequiredSupabaseAdminClient();

  // ── Deduplicação (check-then-act) ──────────────────────────────
  // MESMA limitação documentada em convert-to-client.ts: commercial_leads
  // não tem UNIQUE em contact_phone/contact_email hoje (confirmado via
  // pg_constraint). Isto protege o caso comum (o scraper encontrando a
  // mesma empresa em buscas diferentes, reenvio do mesmo job) -- nunca é
  // uma garantia atômica contra duas inserções verdadeiramente
  // simultâneas. Resolver isso de verdade exige um índice único parcial,
  // que depende de migration (mesmo bloqueio de 99/100/101/102).
  if (lead.contact_phone) {
    const { data: byPhone, error: byPhoneErr } = await admin
      .from("commercial_leads")
      .select("id")
      .eq("contact_phone", lead.contact_phone)
      .maybeSingle();
    if (byPhoneErr) {
      return NextResponse.json(
        { ok: false, error: "server_error", message: "Erro ao checar duplicidade por telefone.", debug: { code: byPhoneErr.code } },
        { status: 500 },
      );
    }
    if (byPhone) {
      return NextResponse.json({ ok: true, lead_id: byPhone.id, duplicate: true, matched_by: "phone" });
    }
  }
  if (lead.contact_email) {
    const { data: byEmail, error: byEmailErr } = await admin
      .from("commercial_leads")
      .select("id")
      .eq("contact_email", lead.contact_email)
      .maybeSingle();
    if (byEmailErr) {
      return NextResponse.json(
        { ok: false, error: "server_error", message: "Erro ao checar duplicidade por e-mail.", debug: { code: byEmailErr.code } },
        { status: 500 },
      );
    }
    if (byEmail) {
      return NextResponse.json({ ok: true, lead_id: byEmail.id, duplicate: true, matched_by: "email" });
    }
  }

  const { data: inserted, error: insertErr } = await admin
    .from("commercial_leads")
    .insert({
      company_name:   lead.company_name,
      contact_phone:  lead.contact_phone,
      contact_email:  lead.contact_email,
      origin:         lead.origin,
      interest:       lead.interest,
      notes:          lead.notes,
      pipeline_stage: "novo_lead",
    })
    .select("id")
    .single();

  if (insertErr || !inserted) {
    return NextResponse.json(
      { ok: false, error: "server_error", message: "Não foi possível criar o lead agora.", debug: { code: insertErr?.code } },
      { status: 500 },
    );
  }

  return NextResponse.json({ ok: true, lead_id: inserted.id, duplicate: false });
}
