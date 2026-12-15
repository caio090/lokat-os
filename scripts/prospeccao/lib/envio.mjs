// Envio dos leads ao CRM do LOKAT OS pelo endpoint real de ingestão
// (POST /api/commercial-leads/ingest, contrato §3). Só roda quando o pedido
// pede (destino.enviar_ao_crm) E o adaptador recebe --enviar.

export async function enviarAoCrm(payloads, { url, segredo, fetchImpl = fetch, pausaMs = 150 } = {}) {
  if (!url) throw new Error("LOKAT_OS_URL não configurada");
  if (!segredo) throw new Error("LOKAT_PROSPECCAO_WEBHOOK_SECRET não configurada");

  const alvo = new URL("/api/commercial-leads/ingest", url);
  if (alvo.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(alvo.hostname)) {
    throw new Error("LOKAT_OS_URL precisa ser https (ou localhost em teste)");
  }

  const resumo = { criados: 0, duplicados: 0, falhas: 0, itens: [] };

  for (const payload of payloads) {
    let status = 0;
    let corpo = null;
    try {
      const r = await fetchImpl(alvo, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-lokat-webhook-secret": segredo },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(15_000),
      });
      status = r.status;
      corpo = await r.json().catch(() => null);
    } catch (e) {
      corpo = { ok: false, error: "rede", message: String(e?.message ?? e) };
    }

    if (status === 401) {
      // segredo errado: parar tudo, não insistir empresa por empresa
      resumo.falhas += payloads.length - resumo.itens.length;
      resumo.itens.push({ empresa: payload.company_name, ok: false, erro: "unauthorized" });
      resumo.interrompido = "segredo recusado pelo LOKAT OS (401)";
      return resumo;
    }

    if (corpo?.ok === true) {
      if (corpo.duplicate) resumo.duplicados += 1;
      else resumo.criados += 1;
      resumo.itens.push({ empresa: payload.company_name, ok: true, lead_id: corpo.lead_id, duplicado: !!corpo.duplicate });
    } else {
      resumo.falhas += 1;
      resumo.itens.push({ empresa: payload.company_name, ok: false, status, erro: corpo?.error ?? "resposta_invalida" });
    }

    if (pausaMs) await new Promise((r) => setTimeout(r, pausaMs));
  }

  return resumo;
}
