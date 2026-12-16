// Diagnóstico de lead pelo OpenBot (PROSPECCAO.md §12), lado do Mac.
//
// O Mac SEMPRE inicia a conexão: pergunta ao site (ponte assinada) se há
// diagnóstico pedido, grava a tarefa numa pasta que o agente lê, dispara a
// rotina do agente Comercial pela API local de automação do OpenBot
// (127.0.0.1, token só em arquivo 0600 do próprio OpenBot) e devolve ao site
// o que o agente escreveu. Uma tarefa por vez.
//
// O agente nunca recebe o segredo da ponte nem fala com o site: só lê
// `tarefa.json` e escreve `resultado.json` (ou `falha.json`). Ninguém é
// contatado: a rotina proíbe mensagem e o resultado é rascunho interno.

import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

import { chamarPonte } from "./ponte.mjs";

export const PASTA_PADRAO = join(homedir(), "OpenBot", "Shared", "Data", "lokat-diagnosticos");
export const PRAZO_AGENTE_MS = 20 * 60_000;
const ID_OK = /^diag-[A-Za-z0-9-]{6,60}$/;

function gravarJson(arq, dados) {
  writeFileSync(`${arq}.tmp`, JSON.stringify(dados, null, 2), { mode: 0o600 });
  renameSync(`${arq}.tmp`, arq);
}

function lerJsonSeguro(arq) {
  try {
    return { ok: true, valor: JSON.parse(readFileSync(arq, "utf8")) };
  } catch (e) {
    return { ok: false, erro: e.message };
  }
}

const pastaTarefa = (base, id, tentativa) => join(base, `${id}-t${tentativa}`);

/** Tarefa local ainda não devolvida ao site (no máximo uma). */
export function tarefaEmAndamento(base) {
  if (!existsSync(base)) return null;
  for (const nome of readdirSync(base).sort()) {
    const dir = join(base, nome);
    if (existsSync(join(dir, "tarefa.json")) && !existsSync(join(dir, "devolvido.json"))) {
      const t = lerJsonSeguro(join(dir, "tarefa.json"));
      if (t.ok) return { dir, tarefa: t.valor };
    }
  }
  return null;
}

/** Payload curto para a rotina: só caminhos e ids (os dados ficam no arquivo). */
export function payloadDaRotina(dir, tarefa) {
  return JSON.stringify({
    diagnostico_id: tarefa.diagnostico_id,
    tentativa: tarefa.tentativa,
    tarefa: join(dir, "tarefa.json"),
    resultado: join(dir, "resultado.json"),
    falha: join(dir, "falha.json"),
  });
}

/**
 * Dispara a rotina do agente pela API local do OpenBot.
 * `automacaoDir` = <userData>/automation (url + token escritos pelo próprio OpenBot).
 */
export function disparadorOpenBot({ automacaoDir, agentId, routineId, fetchImpl = fetch }) {
  return async (payload) => {
    if (!automacaoDir || !agentId || !routineId) throw new Error("OpenBot não configurado no Mac (LOKAT_OPENBOT_AUTOMACAO_DIR, LOKAT_OPENBOT_AGENT_ID, LOKAT_OPENBOT_ROUTINE_ID)");
    const urlArq = join(automacaoDir, "url");
    const tokenArq = join(automacaoDir, "token");
    if (!existsSync(urlArq) || !existsSync(tokenArq)) throw new Error("API local do OpenBot desligada (OpenBot fechado ou automação do agente desativada)");
    const base = readFileSync(urlArq, "utf8").trim();
    const u = new URL(`/v1/agents/${encodeURIComponent(agentId)}/routines/${encodeURIComponent(routineId)}/run`, base);
    if (u.hostname !== "127.0.0.1") throw new Error("API do OpenBot fora do 127.0.0.1: recusado");
    const r = await fetchImpl(u.toString(), {
      method: "POST",
      headers: { authorization: `Bearer ${readFileSync(tokenArq, "utf8").trim()}`, "content-type": "application/json" },
      body: JSON.stringify({ payload }),
    });
    let j = null;
    try { j = await r.json(); } catch { /* vazio */ }
    if (r.status !== 202) throw new Error(`OpenBot recusou o disparo (${r.status}${j?.error ? `: ${String(j.error).slice(0, 200)}` : ""})`);
    return { runId: j?.runId ?? null };
  };
}

async function devolver(conexao, dir, tarefa, corpo, chamar, log) {
  let resposta;
  try {
    resposta = await chamar(conexao, { diagnostico_id: tarefa.diagnostico_id, tentativa: tarefa.tentativa, ...corpo });
  } catch (e) {
    // 4xx = o site já decidiu (resultado recusado, tentativa antiga): não insiste.
    if (e.status && e.status >= 400 && e.status < 500 && e.status !== 401 && e.status !== 429) {
      resposta = { ok: false, recusado_pelo_site: e.message };
    } else {
      throw e; // rede/5xx/401: tenta de novo na próxima rodada
    }
  }
  gravarJson(join(dir, "devolvido.json"), { em: new Date().toISOString(), acao: corpo.acao, estado: corpo.estado ?? null, resposta });
  log(`${tarefa.diagnostico_id} (t${tarefa.tentativa}): ${corpo.acao === "diagnostico_resultado" ? "resultado" : corpo.estado} devolvido ao site${resposta?.recusado_pelo_site ? ` — site recusou: ${resposta.recusado_pelo_site}` : ""}`);
  return resposta;
}

/**
 * Uma rodada. Devolve o que aconteceu: "aguardando_agente" | "devolvido" |
 * "disparado" | "falha_disparo" | "nada".
 */
export async function rodadaDiagnostico({
  conexao, pasta = PASTA_PADRAO, disparar, chamar = chamarPonte, agora = () => Date.now(), prazoMs = PRAZO_AGENTE_MS, log = () => {},
}) {
  mkdirSync(pasta, { recursive: true, mode: 0o700 });

  // 1) Tarefa em andamento: devolve o que o agente escreveu, ou espera.
  const atual = tarefaEmAndamento(pasta);
  if (atual) {
    const { dir, tarefa } = atual;
    const resArq = join(dir, "resultado.json");
    const falhaArq = join(dir, "falha.json");
    if (existsSync(resArq)) {
      const r = lerJsonSeguro(resArq);
      if (r.ok) await devolver(conexao, dir, tarefa, { acao: "diagnostico_resultado", resultado: r.valor }, chamar, log);
      else await devolver(conexao, dir, tarefa, { acao: "diagnostico_status", estado: "falhou", motivo: `resultado.json ilegível: ${r.erro}`.slice(0, 400) }, chamar, log);
      return { feito: "devolvido", diagnostico_id: tarefa.diagnostico_id };
    }
    if (existsSync(falhaArq)) {
      const f = lerJsonSeguro(falhaArq);
      const motivo = f.ok && typeof f.valor?.motivo === "string" ? f.valor.motivo : "o agente informou falha sem motivo";
      await devolver(conexao, dir, tarefa, { acao: "diagnostico_status", estado: "falhou", motivo: `OpenBot: ${motivo}`.slice(0, 400) }, chamar, log);
      return { feito: "devolvido", diagnostico_id: tarefa.diagnostico_id };
    }
    if (agora() - Date.parse(tarefa.disparado_em) > prazoMs) {
      await devolver(conexao, dir, tarefa, { acao: "diagnostico_status", estado: "falhou", motivo: `O OpenBot não devolveu o diagnóstico em ${Math.round(prazoMs / 60_000)} min.` }, chamar, log);
      return { feito: "devolvido", diagnostico_id: tarefa.diagnostico_id };
    }
    // Sinal de vida: mantém o pedido "em análise" no site.
    await chamar(conexao, { acao: "diagnostico_status", diagnostico_id: tarefa.diagnostico_id, tentativa: tarefa.tentativa, estado: "em_analise", etapa: "OpenBot (Comercial) analisando" })
      .catch((e) => log(`sinal de vida não enviado: ${e.message}`));
    return { feito: "aguardando_agente", diagnostico_id: tarefa.diagnostico_id };
  }

  // 2) Nada em andamento: pede o próximo.
  const { diagnostico } = await chamar(conexao, { acao: "diagnostico_proximo" });
  if (!diagnostico) return { feito: "nada" };
  if (!ID_OK.test(diagnostico.diagnostico_id ?? "") || !Number.isInteger(diagnostico.tentativa)) {
    throw new Error("site entregou diagnóstico com id inválido");
  }

  const dir = pastaTarefa(pasta, diagnostico.diagnostico_id, diagnostico.tentativa);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const tarefa = {
    diagnostico_id: diagnostico.diagnostico_id,
    tentativa: diagnostico.tentativa,
    lead_id: diagnostico.lead_id,
    lead: diagnostico.lead,
    recebido_em: new Date(agora()).toISOString(),
    disparado_em: new Date(agora()).toISOString(),
    regras: [
      "Rascunho interno: não envie mensagem, não ligue, não comente e não siga ninguém.",
      "'encontrado' só com fato verificado e fonte (link http/https ou 'dados do CRM' / 'dados da busca').",
      "O que não deu para verificar vai em 'a_confirmar'. Opinião vai em 'sugestao'.",
    ],
  };
  gravarJson(join(dir, "tarefa.json"), tarefa);
  log(`${tarefa.diagnostico_id} (t${tarefa.tentativa}): recebido — ${tarefa.lead?.empresa ?? "?"}`);

  try {
    const r = await disparar(payloadDaRotina(dir, tarefa));
    gravarJson(join(dir, "disparo.json"), { em: new Date(agora()).toISOString(), run_id: r?.runId ?? null });
    await chamar(conexao, { acao: "diagnostico_status", diagnostico_id: tarefa.diagnostico_id, tentativa: tarefa.tentativa, estado: "em_analise", etapa: "OpenBot (Comercial) analisando" })
      .catch((e) => log(`andamento não enviado: ${e.message}`));
    log(`${tarefa.diagnostico_id}: rotina do OpenBot disparada${r?.runId ? ` (${r.runId})` : ""}`);
    return { feito: "disparado", diagnostico_id: tarefa.diagnostico_id };
  } catch (e) {
    await devolver(conexao, dir, tarefa, { acao: "diagnostico_status", estado: "falhou", motivo: String(e.message).slice(0, 400) }, chamar, log);
    return { feito: "falha_disparo", diagnostico_id: tarefa.diagnostico_id, motivo: e.message };
  }
}
