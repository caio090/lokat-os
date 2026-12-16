#!/usr/bin/env node
// Adaptador de prospecção: liga o Google Maps Scraper Kit (local) ao módulo
// de Prospecção do LOKAT OS. Contrato: docs/integrations/PROSPECCAO.md §9.
// Não faz parte do site: nada aqui é importado pelo app nem vai para o deploy.
//
//   node scripts/prospeccao/adaptador.mjs diagnostico
//   node scripts/prospeccao/adaptador.mjs configurar            # cria o segredo local dos pedidos
//   node scripts/prospeccao/adaptador.mjs assinar pedido.json [--entrada]
//   node scripts/prospeccao/adaptador.mjs verificar envelope.json
//   node scripts/prospeccao/adaptador.mjs executar envelope.json [--enviar]
//   node scripts/prospeccao/adaptador.mjs processar-entrada [--enviar]
//   node scripts/prospeccao/adaptador.mjs status <pedido_id>
//   node scripts/prospeccao/adaptador.mjs configurar-ponte      # cria o segredo da ponte com o site
//   node scripts/prospeccao/adaptador.mjs ponte [--uma-vez]     # busca pedidos criados na tela do site
//   node scripts/prospeccao/adaptador.mjs publicar-resultado <pedido_id>  # leva um resultado local à tela, sem CRM
//   node scripts/prospeccao/adaptador.mjs diagnosticos [--uma-vez]          # leva diagnósticos pedidos na tela ao OpenBot (§12)
//
// Regras: nunca abre porta de rede; fala com o motor só em 127.0.0.1; só
// executa pedido assinado; só envia ao CRM se o pedido pedir E houver
// --enviar; nunca contata nenhuma empresa.

import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { assinar, validarPedido, LIMITES } from "./lib/pedido.mjs";
import { argumentosScrape, desligarMotor, kitInfo, ligarMotor, motorNoAr, rodarScrape } from "./lib/kit.mjs";
import { montarResultado } from "./lib/normalizar.mjs";
import { enviarAoCrm } from "./lib/envio.mjs";
import { chamarPonte, rodadaDaPonte, urlDaPonte } from "./lib/ponte.mjs";
import { PASTA_PADRAO, disparadorOpenBot, rodadaDiagnostico } from "./lib/diagnostico.mjs";
import {
  carregarEnv, gravarStatus, jaProcessado, lerStatus, moverParaProcessados, pastas,
  pedidosNaEntrada, pedidosUltimas24h, registrar, travar,
} from "./lib/estado.mjs";

const SEGREDO_PEDIDO = "LOKAT_PROSPECCAO_PEDIDO_SECRET";
const SEGREDO_CRM = "LOKAT_PROSPECCAO_WEBHOOK_SECRET";
const SEGREDO_PONTE = "LOKAT_PROSPECCAO_PONTE_SECRET";

function lerJson(arq) {
  return JSON.parse(readFileSync(resolve(arq), "utf8"));
}

/**
 * Executa um envelope de pedido. Devolve { ok, estado, ... }. Nunca lança
 * por erro esperado: tudo vira status "recusado" ou "falhou" com motivo.
 */
export async function executarPedido(envelope, opcoes = {}) {
  const p = opcoes.pastas ?? pastas();
  const env = opcoes.env ?? carregarEnv(p);
  const kit = opcoes.kit ?? kitInfo(env.LOKAT_KIT_DIR || undefined);
  const enviar = opcoes.enviar === true;
  const rodar = opcoes.rodarScrape ?? rodarScrape;
  const aoStatus = typeof opcoes.aoStatus === "function" ? opcoes.aoStatus : () => {};

  const v = validarPedido(envelope, env[SEGREDO_PEDIDO], opcoes.agora);
  if (!v.ok) {
    registrar(p, { evento: "recusado", motivo: v.motivo });
    return { ok: false, estado: "recusado", motivo: v.motivo };
  }
  const pedido = v.pedido;
  const id = pedido.pedido_id;

  const recusar = (motivo) => {
    registrar(p, { evento: "recusado", pedido_id: id, motivo });
    gravarStatus(p, id, { estado: "recusado", motivo });
    aoStatus(id, { estado: "recusado", motivo });
    return { ok: false, estado: "recusado", pedido_id: id, motivo };
  };

  if (jaProcessado(p, id)) return recusar("pedido_id já executado (reenvio ignorado)");
  if (!kit.ok) return recusar(kit.motivo);
  const limite = Number(env.LOKAT_PROSPECCAO_PEDIDOS_DIA) || LIMITES.pedidosPorDia;
  if (pedidosUltimas24h(p) >= limite) return recusar(`limite de ${limite} buscas em 24 h atingido`);

  const liberar = travar(p);
  if (!liberar) return recusar("outra busca está em andamento nesta máquina");

  const inicio = new Date().toISOString();
  let liguei = false;
  const status = (s) => {
    gravarStatus(p, id, { autorizado_por: pedido.autorizado_por, origem: pedido.origem, iniciado_em: inicio, ...s });
    aoStatus(id, s);
  };

  try {
    registrar(p, { evento: "iniciado", pedido_id: id, autorizado_por: pedido.autorizado_por, origem: pedido.origem, termos: pedido.busca.termos });
    status({ estado: "executando", etapa: "preparando", percentual: 0, empresas: 0 });

    if (!opcoes.rodarScrape && !(await motorNoAr(kit.porta))) {
      status({ estado: "executando", etapa: "ligando o motor do kit", percentual: 0, empresas: 0 });
      ligarMotor(kit);
      liguei = true;
      if (!(await motorNoAr(kit.porta))) throw new Error(`motor do kit não respondeu na porta ${kit.porta}`);
    }

    const saida = join(p.trabalho, `${id}.kit.json`);
    const args = argumentosScrape(pedido.busca, saida);
    let ultimo = 0;

    const r = await rodar(kit, args, {
      timeoutMs: (pedido.busca.tempo_max_segundos + 900) * 1000 * Math.max(1, pedido.busca.grade ** 2),
      onProgresso: (pr) => {
        const agora = Date.now();
        if (agora - ultimo < 1000 && pr.percentual < 99) return; // no máximo 1 gravação por segundo
        ultimo = agora;
        status({ estado: "executando", ...pr });
      },
    });

    if (r.codigo !== 0 || !existsSync(saida)) {
      const motivo = `scrape.py terminou com código ${r.codigo ?? r.sinal}`;
      registrar(p, { evento: "falhou", pedido_id: id, motivo });
      status({ estado: "falhou", motivo, saida_final: r.saida.slice(-1500) });
      return { ok: false, estado: "falhou", pedido_id: id, motivo };
    }

    const linhas = JSON.parse(readFileSync(saida, "utf8"));
    const resultado = montarResultado({
      pedido,
      linhas: Array.isArray(linhas) ? linhas : [],
      motor: { nome: "google-maps-scraper-kit", commit: kit.commit ?? null },
      inicio,
      fim: new Date().toISOString(),
    });

    if (enviar && pedido.destino.enviar_ao_crm && resultado.crm.payloads.length) {
      status({ estado: "executando", etapa: "enviando ao CRM", percentual: 99, empresas: resultado.resumo.empresas });
      resultado.crm.envio = await enviarAoCrm(resultado.crm.payloads, {
        url: env.LOKAT_OS_URL,
        segredo: env[SEGREDO_CRM],
        fetchImpl: opcoes.fetchImpl,
        pausaMs: opcoes.pausaMs,
      });
    } else {
      resultado.crm.envio = {
        enviado: false,
        motivo: !pedido.destino.enviar_ao_crm ? "pedido não pediu envio ao CRM"
          : !enviar ? "adaptador rodou sem --enviar" : "nenhuma empresa com telefone ou e-mail",
      };
    }

    const arqResultado = join(p.resultados, `${id}.json`);
    writeFileSync(arqResultado, JSON.stringify(resultado, null, 2), { mode: 0o600 });
    registrar(p, { evento: "concluido", pedido_id: id, resumo: resultado.resumo, crm: resultado.crm.envio });
    status({
      estado: "concluido", etapa: "concluído", percentual: 100,
      empresas: resultado.resumo.empresas, resumo: resultado.resumo, crm: resultado.crm.envio, resultado: arqResultado,
    });
    return { ok: true, estado: "concluido", pedido_id: id, resultado: arqResultado, resumo: resultado.resumo, crm: resultado.crm.envio };
  } catch (e) {
    const motivo = String(e?.message ?? e);
    registrar(p, { evento: "falhou", pedido_id: id, motivo });
    status({ estado: "falhou", motivo });
    return { ok: false, estado: "falhou", pedido_id: id, motivo };
  } finally {
    if (liguei) desligarMotor(kit);
    liberar();
  }
}

// ── comandos ──────────────────────────────────────────────────────────────

async function diagnostico() {
  const p = pastas();
  const env = carregarEnv(p);
  const kit = kitInfo(env.LOKAT_KIT_DIR || undefined);
  const linhas = [
    ["Kit", kit.ok ? `${kit.dir} (commit ${kit.commit ?? "?"})` : kit.motivo],
    ["Motor", kit.ok ? `porta ${kit.porta}, ${(await motorNoAr(kit.porta)) ? "no ar" : "desligado (o adaptador liga quando precisar)"}` : "-"],
    ["Pasta de trabalho", p.base],
    ["Segredo dos pedidos", env[SEGREDO_PEDIDO] ? "configurado" : "FALTA (rode: configurar)"],
    ["Segredo do CRM", env[SEGREDO_CRM] ? "configurado" : "não configurado (envio ao CRM desligado)"],
    ["LOKAT OS", env.LOKAT_OS_URL || "não configurado"],
    ["Segredo da ponte", env[SEGREDO_PONTE] ? "configurado" : "não configurado (rode: configurar-ponte)"],
    ["Buscas nas últimas 24 h", `${pedidosUltimas24h(p)} de ${Number(env.LOKAT_PROSPECCAO_PEDIDOS_DIA) || LIMITES.pedidosPorDia}`],
    ["Pedidos na entrada", String(pedidosNaEntrada(p).length)],
    ["OpenBot (diagnósticos)", env.LOKAT_OPENBOT_AGENT_ID && env.LOKAT_OPENBOT_ROUTINE_ID && env.LOKAT_OPENBOT_AUTOMACAO_DIR
      ? (existsSync(join(env.LOKAT_OPENBOT_AUTOMACAO_DIR, "url")) ? "configurado, API local no ar" : "configurado, API local DESLIGADA (OpenBot fechado?)")
      : "não configurado"],
  ];
  for (const [k, v] of linhas) console.log(`${k.padEnd(24)} ${v}`);
}

function configurar() {
  const p = pastas();
  const env = carregarEnv(p);
  if (env[SEGREDO_PEDIDO]) {
    console.log(`Segredo dos pedidos já existe em ${p.env}. Nada mudou.`);
    return;
  }
  const atual = existsSync(p.env) ? readFileSync(p.env, "utf8") : "";
  const linha = `${SEGREDO_PEDIDO}=${randomBytes(32).toString("hex")}\n`;
  writeFileSync(p.env, (atual && !atual.endsWith("\n") ? `${atual}\n` : atual) + linha, { mode: 0o600 });
  console.log(`Segredo dos pedidos criado em ${p.env} (só leitura do seu usuário).`);
  console.log("Quem pode criar pedidos (LOKAT OS, OpenBot) precisa do mesmo valor. O valor não foi exibido.");
}

function cmdAssinar(arq, args) {
  const p = pastas();
  const env = carregarEnv(p);
  if (!env[SEGREDO_PEDIDO]) throw new Error("segredo dos pedidos não configurado: rode configurar");
  const corpo = JSON.stringify(lerJson(arq));
  const envelope = assinar(env[SEGREDO_PEDIDO], corpo);
  const v = validarPedido(envelope, env[SEGREDO_PEDIDO]);
  if (!v.ok) throw new Error(`pedido inválido: ${v.motivo}`);
  if (args.includes("--entrada")) {
    const destino = join(p.entrada, `${v.pedido.pedido_id}.json`);
    writeFileSync(destino, JSON.stringify(envelope, null, 2), { mode: 0o600 });
    console.log(`Pedido ${v.pedido.pedido_id} assinado e colocado em ${destino}`);
  } else {
    console.log(JSON.stringify(envelope, null, 2));
  }
}

function cmdVerificar(arq) {
  const p = pastas();
  const v = validarPedido(lerJson(arq), carregarEnv(p)[SEGREDO_PEDIDO]);
  console.log(v.ok ? `OK: ${JSON.stringify(v.pedido.busca)}` : `RECUSADO: ${v.motivo}`);
  process.exitCode = v.ok ? 0 : 2;
}

async function cmdExecutar(arq, args) {
  const r = await executarPedido(lerJson(arq), { enviar: args.includes("--enviar") });
  console.log(JSON.stringify(r, null, 2));
  process.exitCode = r.ok ? 0 : 2;
}

async function cmdProcessarEntrada(args) {
  const p = pastas();
  const arquivos = pedidosNaEntrada(p);
  if (!arquivos.length) {
    console.log("Nenhum pedido na entrada.");
    return;
  }
  for (const arq of arquivos) {
    let envelope;
    try {
      envelope = lerJson(arq);
    } catch {
      registrar(p, { evento: "recusado", motivo: `arquivo ilegível: ${arq}` });
      moverParaProcessados(p, arq, "ilegivel");
      continue;
    }
    const r = await executarPedido(envelope, { pastas: p, enviar: args.includes("--enviar") });
    if (r.motivo === "outra busca está em andamento nesta máquina") {
      console.log("Outra busca em andamento; o pedido fica na entrada para a próxima rodada.");
      return;
    }
    moverParaProcessados(p, arq, r.estado);
    console.log(`${r.pedido_id ?? arq}: ${r.estado}${r.motivo ? ` (${r.motivo})` : ""}`);
  }
}

function configurarPonte() {
  const p = pastas();
  const env = carregarEnv(p);
  if (env[SEGREDO_PONTE]) {
    console.log(`Segredo da ponte já existe em ${p.env}. Nada mudou.`);
    return;
  }
  const atual = existsSync(p.env) ? readFileSync(p.env, "utf8") : "";
  const linha = `${SEGREDO_PONTE}=${randomBytes(32).toString("hex")}\n`;
  writeFileSync(p.env, (atual && !atual.endsWith("\n") ? `${atual}\n` : atual) + linha, { mode: 0o600 });
  console.log(`Segredo da ponte criado em ${p.env}. O site precisa do mesmo valor em ${SEGREDO_PONTE}. O valor não foi exibido.`);
}

function conexaoDaPonte(env) {
  return { url: urlDaPonte(env.LOKAT_OS_URL), segredo: env[SEGREDO_PONTE] };
}

async function cmdPonte(args) {
  const p = pastas();
  const umaVez = args.includes("--uma-vez");
  const intervaloMs = Math.max(15, Number(carregarEnv(p).LOKAT_PROSPECCAO_PONTE_INTERVALO) || 30) * 1000;
  const log = (m) => console.log(`[${new Date().toISOString()}] ${m}`);
  let parar = false;
  process.on("SIGINT", () => { parar = true; log("encerrando depois da rodada atual…"); });
  process.on("SIGTERM", () => { parar = true; });
  log(`ponte ligada${umaVez ? " (uma rodada)" : `, consultando a cada ${intervaloMs / 1000} s`}`);
  // Sinal de vida no log do serviço: a primeira consulta e depois uma linha por hora.
  let consultas = 0;
  let ultimoSinal = 0;
  do {
    const env = carregarEnv(p);
    try {
      const r = await rodadaDaPonte({
        conexao: conexaoDaPonte(env),
        executar: (envelope, o) => executarPedido(envelope, { pastas: p, ...o }),
        lerResultado: (arq) => lerJson(arq),
        log,
      });
      consultas += 1;
      if (!r.pedido && umaVez) log("nenhum pedido na fila");
      else if (!r.pedido && (consultas === 1 || Date.now() - ultimoSinal >= 3_600_000)) {
        log(consultas === 1 ? "primeira consulta à fila: nenhum pedido" : `ponte ativa: ${consultas} consultas, nenhum pedido na fila agora`);
        ultimoSinal = Date.now();
      }
      if (r.pedido) continue; // pode haver outro na fila: consulta de novo já
    } catch (e) {
      log(`erro: ${e.message}`);
      if (e.status === 401) {
        process.exitCode = 1;
        log("site recusou a assinatura: confira LOKAT_PROSPECCAO_PONTE_SECRET aqui e no site");
        return;
      }
    }
    if (umaVez || parar) break;
    await new Promise((ok) => setTimeout(ok, intervaloMs));
  } while (!parar);
}

async function cmdDiagnosticos(args) {
  const p = pastas();
  const umaVez = args.includes("--uma-vez");
  const intervaloMs = Math.max(15, Number(carregarEnv(p).LOKAT_DIAGNOSTICO_INTERVALO) || 30) * 1000;
  const log = (m) => console.log(`[${new Date().toISOString()}] ${m}`);
  let parar = false;
  process.on("SIGINT", () => { parar = true; log("encerrando depois da rodada atual…"); });
  process.on("SIGTERM", () => { parar = true; });
  log(`diagnósticos ligados${umaVez ? " (uma rodada)" : `, consultando a cada ${intervaloMs / 1000} s`}`);
  do {
    const env = carregarEnv(p);
    try {
      const r = await rodadaDiagnostico({
        conexao: conexaoDaPonte(env),
        pasta: env.LOKAT_DIAGNOSTICO_DIR || PASTA_PADRAO,
        disparar: disparadorOpenBot({
          automacaoDir: env.LOKAT_OPENBOT_AUTOMACAO_DIR,
          agentId: env.LOKAT_OPENBOT_AGENT_ID,
          routineId: env.LOKAT_OPENBOT_ROUTINE_ID,
        }),
        log,
      });
      if (r.feito === "nada" && umaVez) log("nenhum diagnóstico na fila");
      if (r.feito === "devolvido" && !umaVez) continue; // pode haver outro na fila
    } catch (e) {
      log(`erro: ${e.message}`);
      if (e.status === 401) {
        process.exitCode = 1;
        log("site recusou a assinatura: confira LOKAT_PROSPECCAO_PONTE_SECRET aqui e no site");
        return;
      }
    }
    if (umaVez || parar) break;
    await new Promise((ok) => setTimeout(ok, intervaloMs));
  } while (!parar);
}

async function cmdPublicarResultado(id) {
  if (!id || !/^[A-Za-z0-9._-]{6,80}$/.test(id)) throw new Error("informe o pedido_id");
  const p = pastas();
  const arq = join(p.resultados, `${id}.json`);
  if (!existsSync(arq)) throw new Error(`sem resultado local em ${arq}`);
  const resultado = lerJson(arq);
  const r = await chamarPonte(conexaoDaPonte(carregarEnv(p)), { acao: "importar", resultado });
  registrar(p, { evento: "publicado_no_site", pedido_id: id, resumo: r.resumo });
  console.log(`Resultado ${id} publicado para revisão na tela (nada foi gravado no CRM): ${JSON.stringify(r.resumo)}`);
}

function cmdStatus(id) {
  const s = lerStatus(pastas(), id);
  console.log(s ? JSON.stringify(s, null, 2) : `Sem status para ${id}.`);
}

async function main() {
  const [cmd, alvo, ...resto] = process.argv.slice(2);
  const args = [alvo, ...resto].filter(Boolean);
  switch (cmd) {
    case "diagnostico": return diagnostico();
    case "configurar": return configurar();
    case "assinar": return cmdAssinar(alvo, args);
    case "verificar": return cmdVerificar(alvo);
    case "executar": return cmdExecutar(alvo, args);
    case "processar-entrada": return cmdProcessarEntrada(args);
    case "status": return cmdStatus(alvo);
    case "configurar-ponte": return configurarPonte();
    case "ponte": return cmdPonte(args);
    case "publicar-resultado": return cmdPublicarResultado(alvo);
    case "diagnosticos": return cmdDiagnosticos(args);
    default:
      console.log("Comandos: diagnostico | configurar | assinar <pedido.json> [--entrada] | verificar <envelope.json> | executar <envelope.json> [--enviar] | processar-entrada [--enviar] | status <pedido_id> | configurar-ponte | ponte [--uma-vez] | publicar-resultado <pedido_id> | diagnosticos [--uma-vez]");
      process.exitCode = cmd ? 1 : 0;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((e) => {
    console.error(`Erro: ${e.message}`);
    process.exitCode = 1;
  });
}
