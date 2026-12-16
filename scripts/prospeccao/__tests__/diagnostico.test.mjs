// node --test scripts/prospeccao/__tests__/
// Lado do Mac do diagnóstico (PROSPECCAO.md §12) com site e OpenBot simulados.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, existsSync, readFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { disparadorOpenBot, rodadaDiagnostico, tarefaEmAndamento } from "../lib/diagnostico.mjs";

const conexao = { url: "https://site.test/api/prospeccao/ponte", segredo: "x" };

function siteFalso(fila = []) {
  const chamadas = [];
  const chamar = async (_c, dados) => {
    chamadas.push(dados);
    if (dados.acao === "diagnostico_proximo") return { ok: true, diagnostico: fila.shift() ?? null };
    return { ok: true };
  };
  return { chamadas, chamar };
}

const pedido = (tentativa = 1) => ({
  diagnostico_id: "diag-11111111-1111-4111-8111-111111111111", tentativa, lead_id: "11111111-1111-4111-8111-111111111111",
  lead: { empresa: "Academia Simulada", telefone: "89999000001", site: "https://academia-simulada.test/" },
});

test("fila vazia: não dispara nada", async () => {
  const pasta = mkdtempSync(join(tmpdir(), "diag-"));
  const site = siteFalso();
  let disparos = 0;
  const r = await rodadaDiagnostico({ conexao, pasta, chamar: site.chamar, disparar: async () => { disparos += 1; } });
  assert.equal(r.feito, "nada");
  assert.equal(disparos, 0);
});

test("ida → OpenBot simulado escreve resultado → volta ao site, uma vez só", async () => {
  const pasta = mkdtempSync(join(tmpdir(), "diag-"));
  const site = siteFalso([pedido()]);
  const payloads = [];
  let r = await rodadaDiagnostico({ conexao, pasta, chamar: site.chamar, disparar: async (p) => { payloads.push(JSON.parse(p)); return { runId: "run-1" }; } });
  assert.equal(r.feito, "disparado");
  const p = payloads[0];
  const tarefa = JSON.parse(readFileSync(p.tarefa, "utf8"));
  assert.equal(tarefa.lead_id, "11111111-1111-4111-8111-111111111111");
  assert.equal(tarefa.lead.empresa, "Academia Simulada");
  assert.ok(site.chamadas.some((c) => c.acao === "diagnostico_status" && c.estado === "em_analise"));

  // Enquanto o agente trabalha: sinal de vida, sem pedir outro.
  r = await rodadaDiagnostico({ conexao, pasta, chamar: site.chamar, disparar: async () => assert.fail("não deveria disparar") });
  assert.equal(r.feito, "aguardando_agente");
  assert.equal(site.chamadas.filter((c) => c.acao === "diagnostico_proximo").length, 1);

  // OpenBot simulado devolve.
  writeFileSync(p.resultado, JSON.stringify({ encontrado: [{ fato: "tem site", fonte: "https://academia-simulada.test/" }], a_confirmar: [], sugestao: { diagnostico: "d", abordagem: "a" } }));
  r = await rodadaDiagnostico({ conexao, pasta, chamar: site.chamar, disparar: async () => assert.fail("não deveria disparar") });
  assert.equal(r.feito, "devolvido");
  const envio = site.chamadas.find((c) => c.acao === "diagnostico_resultado");
  assert.equal(envio.tentativa, 1);
  assert.equal(envio.resultado.encontrado[0].fato, "tem site");
  assert.equal(tarefaEmAndamento(pasta), null);

  // Próxima rodada não reenvia.
  await rodadaDiagnostico({ conexao, pasta, chamar: site.chamar, disparar: async () => {} });
  assert.equal(site.chamadas.filter((c) => c.acao === "diagnostico_resultado").length, 1);
});

test("falha do agente (falha.json) chega ao site com motivo", async () => {
  const pasta = mkdtempSync(join(tmpdir(), "diag-"));
  const site = siteFalso([pedido()]);
  let payload;
  await rodadaDiagnostico({ conexao, pasta, chamar: site.chamar, disparar: async (p) => { payload = JSON.parse(p); } });
  writeFileSync(payload.falha, JSON.stringify({ motivo: "site da empresa não abriu" }));
  await rodadaDiagnostico({ conexao, pasta, chamar: site.chamar, disparar: async () => {} });
  const f = site.chamadas.find((c) => c.estado === "falhou");
  assert.match(f.motivo, /site da empresa não abriu/);
});

test("agente sem resposta no prazo: falhou com motivo", async () => {
  const pasta = mkdtempSync(join(tmpdir(), "diag-"));
  const site = siteFalso([pedido()]);
  let t = Date.parse("2026-12-16T12:00:00Z");
  await rodadaDiagnostico({ conexao, pasta, chamar: site.chamar, disparar: async () => ({}), agora: () => t });
  t += 21 * 60_000;
  const r = await rodadaDiagnostico({ conexao, pasta, chamar: site.chamar, disparar: async () => ({}), agora: () => t });
  assert.equal(r.feito, "devolvido");
  assert.match(site.chamadas.find((c) => c.estado === "falhou").motivo, /20 min/);
});

test("OpenBot fechado (sem API local): falha visível no site, sem fingir análise", async () => {
  const pasta = mkdtempSync(join(tmpdir(), "diag-"));
  const site = siteFalso([pedido()]);
  const vazio = mkdtempSync(join(tmpdir(), "auto-"));
  const r = await rodadaDiagnostico({ conexao, pasta, chamar: site.chamar, disparar: disparadorOpenBot({ automacaoDir: vazio, agentId: "a", routineId: "r" }) });
  assert.equal(r.feito, "falha_disparo");
  const f = site.chamadas.find((c) => c.estado === "falhou");
  assert.match(f.motivo, /API local do OpenBot desligada/);
  assert.equal(site.chamadas.some((c) => c.estado === "em_analise"), false);
});

test("disparador: só 127.0.0.1, token no cabeçalho e 202 obrigatório", async () => {
  const dir = mkdtempSync(join(tmpdir(), "auto-"));
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "url"), "http://127.0.0.1:5555");
  writeFileSync(join(dir, "token"), "tok-teste");
  let visto;
  const ok = disparadorOpenBot({ automacaoDir: dir, agentId: "agente", routineId: "rotina", fetchImpl: async (url, init) => { visto = { url, init }; return { status: 202, json: async () => ({ runId: "r1" }) }; } });
  assert.deepEqual(await ok("{}"), { runId: "r1" });
  assert.equal(visto.url, "http://127.0.0.1:5555/v1/agents/agente/routines/rotina/run");
  assert.equal(visto.init.headers.authorization, "Bearer tok-teste");

  const recusa = disparadorOpenBot({ automacaoDir: dir, agentId: "a", routineId: "r", fetchImpl: async () => ({ status: 429, json: async () => ({ error: "limite" }) }) });
  await assert.rejects(recusa("{}"), /429: limite/);

  writeFileSync(join(dir, "url"), "http://10.0.0.5:5555");
  await assert.rejects(ok("{}"), /fora do 127.0.0.1/);
  assert.ok(existsSync(join(dir, "token")));
});

test("site recusa o resultado (4xx): registra e não fica reenviando", async () => {
  const pasta = mkdtempSync(join(tmpdir(), "diag-"));
  const fila = [pedido()];
  const chamadas = [];
  const chamar = async (_c, d) => {
    chamadas.push(d);
    if (d.acao === "diagnostico_proximo") return { ok: true, diagnostico: fila.shift() ?? null };
    if (d.acao === "diagnostico_resultado") { const e = new Error("ponte respondeu 409: tentativa antiga"); e.status = 409; throw e; }
    return { ok: true };
  };
  let payload;
  await rodadaDiagnostico({ conexao, pasta, chamar, disparar: async (p) => { payload = JSON.parse(p); } });
  writeFileSync(payload.resultado, "{}");
  await rodadaDiagnostico({ conexao, pasta, chamar, disparar: async () => {} });
  await rodadaDiagnostico({ conexao, pasta, chamar, disparar: async () => {} });
  assert.equal(chamadas.filter((c) => c.acao === "diagnostico_resultado").length, 1);
});
