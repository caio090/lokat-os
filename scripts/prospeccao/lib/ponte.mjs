// Ponte site ↔ Mac (PROSPECCAO.md §10). O Mac SEMPRE inicia a conexão:
// pergunta ao site se há pedido (POST /api/prospeccao/ponte), executa no kit
// local e devolve progresso e resultado. Nenhuma porta é aberta no Mac.
//
// Cada chamada vai assinada: HMAC-SHA256(LOKAT_PROSPECCAO_PONTE_SECRET,
// `${timestamp}.${corpo}`) nos cabeçalhos x-lokat-timestamp/x-lokat-assinatura.
// A ponte nunca grava no CRM: a inclusão é feita na tela, empresa por empresa.

import { createHmac } from "node:crypto";

export const CAMINHO_PONTE = "/api/prospeccao/ponte";

export function cabecalhosAssinados(segredo, corpo, timestamp = Math.floor(Date.now() / 1000)) {
  if (!segredo) throw new Error("LOKAT_PROSPECCAO_PONTE_SECRET não configurado");
  const ts = String(timestamp);
  return {
    "content-type": "application/json",
    "x-lokat-timestamp": ts,
    "x-lokat-assinatura": createHmac("sha256", segredo).update(`${ts}.${corpo}`).digest("hex"),
  };
}

export function urlDaPonte(base) {
  if (!base) throw new Error("LOKAT_OS_URL não configurado");
  const u = new URL(CAMINHO_PONTE, base);
  const local = u.hostname === "127.0.0.1" || u.hostname === "localhost";
  if (u.protocol !== "https:" && !local) throw new Error("LOKAT_OS_URL precisa ser https (ou localhost em teste)");
  return u.toString();
}

export async function chamarPonte({ url, segredo, fetchImpl = fetch }, dados) {
  const corpo = JSON.stringify(dados);
  const r = await fetchImpl(url, { method: "POST", headers: cabecalhosAssinados(segredo, corpo), body: corpo });
  let j = null;
  try { j = await r.json(); } catch { /* corpo vazio */ }
  if (!r.ok || !j || j.ok === false) {
    const e = new Error(`ponte respondeu ${r.status}: ${j?.error ?? "sem detalhe"}`);
    e.status = r.status;
    throw e;
  }
  return j;
}

/**
 * Uma rodada: pede o próximo pedido; se houver, executa e devolve tudo.
 * `executar(envelope, { aoStatus })` é o executarPedido do adaptador.
 */
export async function rodadaDaPonte({ conexao, executar, lerResultado, log = () => {}, intervaloStatusMs = 3000 }) {
  const { pedido } = await chamarPonte(conexao, { acao: "proximo" });
  if (!pedido) return { pedido: null };

  let pedidoId = null;
  try { pedidoId = JSON.parse(pedido.corpo).pedido_id; } catch { /* o adaptador recusa abaixo */ }
  log(`pedido recebido: ${pedidoId ?? "(ilegível)"}`);

  let fila = Promise.resolve();
  let ultimo = 0;
  const enviarStatus = (id, s, forcar = false) => {
    const agora = Date.now();
    if (!forcar && agora - ultimo < intervaloStatusMs) return;
    ultimo = agora;
    const status = { estado: s.estado, etapa: s.etapa ?? null, percentual: s.percentual ?? null, empresas: s.empresas ?? null, detalhe: s.detalhe ?? null, motivo: s.motivo ?? null };
    fila = fila.then(() => chamarPonte(conexao, { acao: "status", pedido_id: id, status })).catch((e) => log(`status não enviado: ${e.message}`));
  };

  const r = await executar(pedido, {
    enviar: false, // a ponte nunca grava no CRM
    aoStatus: (id, s) => enviarStatus(id, s, s.estado !== "executando"),
  });
  await fila;

  const id = r.pedido_id ?? pedidoId;
  if (r.ok && r.estado === "concluido") {
    const resultado = lerResultado(r.resultado);
    await chamarPonte(conexao, { acao: "resultado", pedido_id: id, resultado });
    log(`${id}: concluído e enviado ao site (${resultado.empresas?.length ?? 0} empresas)`);
  } else if (id) {
    // Recusas antes da trava (assinatura, reenvio, limite) também chegam ao site.
    await chamarPonte(conexao, { acao: "status", pedido_id: id, status: { estado: r.estado === "recusado" ? "recusado" : "falhou", motivo: r.motivo ?? null } })
      .catch((e) => log(`status final não enviado: ${e.message}`));
    log(`${id}: ${r.estado} (${r.motivo ?? "sem motivo"})`);
  }
  return { pedido: id, resultado: r };
}
