// Estado local do adaptador, fora do repositório (dados de empresas reais):
//
//   ~/.lokat-prospeccao/
//     entrada/        pedidos assinados esperando execução (*.json)
//     status/<id>.json  progresso legível pelo OpenBot / pela equipe
//     resultados/<id>.json  resultado normalizado
//     processados/    pedidos já tratados (executados ou recusados)
//     registro.jsonl  histórico: um evento por linha
//     .env            segredos (chmod 600)

import {
  appendFileSync, chmodSync, closeSync, existsSync, mkdirSync, openSync, readFileSync,
  readdirSync, renameSync, rmSync, statSync, writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export function pastas(base = process.env.LOKAT_PROSPECCAO_DIR || join(homedir(), ".lokat-prospeccao")) {
  const p = {
    base,
    entrada: join(base, "entrada"),
    status: join(base, "status"),
    resultados: join(base, "resultados"),
    processados: join(base, "processados"),
    trabalho: join(base, "trabalho"),
    registro: join(base, "registro.jsonl"),
    trava: join(base, ".trava"),
    env: join(base, ".env"),
  };
  for (const d of [p.base, p.entrada, p.status, p.resultados, p.processados, p.trabalho]) {
    mkdirSync(d, { recursive: true, mode: 0o700 });
  }
  return p;
}

/** Lê ~/.lokat-prospeccao/.env sem sobrescrever o que já veio do ambiente. */
export function carregarEnv(p) {
  const env = {};
  if (existsSync(p.env)) {
    const modo = statSync(p.env).mode & 0o777;
    if (modo & 0o077) chmodSync(p.env, 0o600); // segredo nunca legível por outros usuários
    for (const linha of readFileSync(p.env, "utf8").split(/\r?\n/)) {
      const m = linha.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
  }
  return { ...env, ...Object.fromEntries(Object.entries(process.env).filter(([k]) => k.startsWith("LOKAT_"))) };
}

export function registrar(p, evento) {
  appendFileSync(p.registro, `${JSON.stringify({ em: new Date().toISOString(), ...evento })}\n`, { mode: 0o600 });
}

export function gravarStatus(p, pedidoId, status) {
  const arq = join(p.status, `${pedidoId}.json`);
  const tmp = `${arq}.tmp`;
  writeFileSync(tmp, JSON.stringify({ pedido_id: pedidoId, atualizado_em: new Date().toISOString(), ...status }, null, 2), { mode: 0o600 });
  renameSync(tmp, arq); // troca atômica: quem lê nunca pega arquivo pela metade
}

export function lerStatus(p, pedidoId) {
  const arq = join(p.status, `${pedidoId}.json`);
  return existsSync(arq) ? JSON.parse(readFileSync(arq, "utf8")) : null;
}

/** Pedido já executado ou recusado antes? (proteção contra reenvio) */
export function jaProcessado(p, pedidoId) {
  if (!existsSync(p.registro)) return false;
  return readFileSync(p.registro, "utf8").split("\n").some((l) => {
    if (!l) return false;
    try {
      const e = JSON.parse(l);
      return e.pedido_id === pedidoId && (e.evento === "iniciado" || e.evento === "concluido");
    } catch {
      return false;
    }
  });
}

/** Quantos pedidos foram iniciados nas últimas 24 h. */
export function pedidosUltimas24h(p, agora = Date.now()) {
  if (!existsSync(p.registro)) return 0;
  return readFileSync(p.registro, "utf8").split("\n").filter((l) => {
    if (!l) return false;
    try {
      const e = JSON.parse(l);
      return e.evento === "iniciado" && agora - Date.parse(e.em) < 24 * 3600 * 1000;
    } catch {
      return false;
    }
  }).length;
}

/** Uma busca por vez nesta máquina. Devolve função de liberar, ou null se ocupado. */
export function travar(p) {
  try {
    const fd = openSync(p.trava, "wx", 0o600);
    writeFileSync(fd, String(process.pid));
    closeSync(fd);
  } catch {
    // trava antiga de um processo que morreu?
    try {
      const pid = Number(readFileSync(p.trava, "utf8"));
      process.kill(pid, 0);
      return null; // processo vivo: ocupado
    } catch {
      rmSync(p.trava, { force: true });
      return travar(p);
    }
  }
  return () => rmSync(p.trava, { force: true });
}

export function pedidosNaEntrada(p) {
  return readdirSync(p.entrada).filter((f) => f.endsWith(".json")).sort().map((f) => join(p.entrada, f));
}

export function moverParaProcessados(p, arquivo, sufixo) {
  const nome = arquivo.split(/[\\/]/).pop().replace(/\.json$/, "");
  renameSync(arquivo, join(p.processados, `${nome}.${sufixo}.json`));
}
