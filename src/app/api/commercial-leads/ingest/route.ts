import { NextResponse, type NextRequest } from "next/server";
import {
  createRequiredSupabaseAdminClient,
  hasSupabaseServiceRoleKey,
} from "@/lib/supabase/server";
import { ingestProspect } from "@/lib/commercial-leads/ingest-prospect";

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

  const result = await ingestProspect(createRequiredSupabaseAdminClient(), raw);
  if (!result.ok) {
    const { status, ...body } = result;
    return NextResponse.json(body, { status });
  }
  return NextResponse.json(result);
}
