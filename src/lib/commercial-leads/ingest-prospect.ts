/**
 * Núcleo da ingestão de lead de prospecção (PROSPECCAO.md §3).
 *
 * Usado por dois caminhos, com a MESMA validação e a MESMA deduplicação:
 *  - POST /api/commercial-leads/ingest (fonte externa, x-lokat-webhook-secret);
 *  - POST /api/prospeccao/pedidos/[id]/crm (equipe autenticada, depois de
 *    selecionar empresas na tela de Prospecção).
 *
 * Quem chama decide a autenticação; esta função só recebe o cliente admin.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { normalizeProspectPayload } from "@/lib/commercial-leads/normalize-prospect-payload";
import { PROXIMA_ACAO_PEDIDO } from "@/lib/prospeccao/diagnostico";

export type IngestResult =
  | { ok: true; lead_id: string; duplicate: false }
  | { ok: true; lead_id: string; duplicate: true; matched_by: "phone" | "email" }
  | { ok: false; error: "validation_error" | "server_error"; message: string; status: 400 | 500; debug?: { code?: string } };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AdminClient = SupabaseClient<any, any, any>;

export interface IngestProspectOptions {
  /**
   * Marca o lead novo com "Diagnóstico e abordagem" como próxima ação, visível
   * no pipeline comercial. Não atribui responsável (o time decide quem pega) e
   * nunca contata a empresa — é só uma marcação para quem já usa o CRM.
   * Nunca aplicado a um lead que já existia (não sobrescreve próxima ação real).
   */
  requestDiagnosis?: boolean;
}

export async function ingestProspect(admin: AdminClient, raw: Record<string, unknown>, options: IngestProspectOptions = {}): Promise<IngestResult> {
  const lead = normalizeProspectPayload(raw);

  if (!lead.company_name) {
    return { ok: false, error: "validation_error", status: 400, message: "company_name (ou name/business_name/title) é obrigatório." };
  }
  if (!lead.contact_phone && !lead.contact_email) {
    return { ok: false, error: "validation_error", status: 400, message: "Obrigatório pelo menos um contato: phone ou email." };
  }

  // ── Deduplicação (check-then-act) ──────────────────────────────
  // commercial_leads não tem UNIQUE em contact_phone/contact_email
  // (confirmado via pg_constraint). Protege o caso comum (mesma empresa em
  // buscas diferentes, reenvio do mesmo job), nunca é garantia atômica
  // contra duas inserções simultâneas. Resolver exige índice único parcial,
  // que depende de migration (mesmo bloqueio de 99/100/101/102).
  if (lead.contact_phone) {
    const { data, error } = await admin
      .from("commercial_leads")
      .select("id")
      .eq("contact_phone", lead.contact_phone)
      .maybeSingle();
    if (error) {
      return { ok: false, error: "server_error", status: 500, message: "Erro ao checar duplicidade por telefone.", debug: { code: error.code } };
    }
    if (data) return { ok: true, lead_id: data.id as string, duplicate: true, matched_by: "phone" };
  }
  if (lead.contact_email) {
    const { data, error } = await admin
      .from("commercial_leads")
      .select("id")
      .eq("contact_email", lead.contact_email)
      .maybeSingle();
    if (error) {
      return { ok: false, error: "server_error", status: 500, message: "Erro ao checar duplicidade por e-mail.", debug: { code: error.code } };
    }
    if (data) return { ok: true, lead_id: data.id as string, duplicate: true, matched_by: "email" };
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
      ...(options.requestDiagnosis
        ? { next_action: PROXIMA_ACAO_PEDIDO, next_action_at: new Date().toISOString() }
        : {}),
    })
    .select("id")
    .single();

  if (insertErr || !inserted) {
    return { ok: false, error: "server_error", status: 500, message: "Não foi possível criar o lead agora.", debug: { code: insertErr?.code } };
  }
  return { ok: true, lead_id: inserted.id as string, duplicate: false };
}
