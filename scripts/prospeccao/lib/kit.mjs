// Ponte com o Google Maps Scraper Kit (~/google-maps-scraper-kit).
//
// O kit é usado como está: o adaptador chama o `scripts/scrape.py` oficial
// como processo separado e fala com o motor só pela API local dele
// (127.0.0.1). Nenhum código do kit é importado ou copiado (licença AGPL-3.0
// do kit; o adaptador é outro programa que só o executa).

import { spawn, execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export const KIT_DIR_PADRAO = join(homedir(), "google-maps-scraper-kit");

// Colunas pedidas ao kit; redes e pixel ele acrescenta sozinho depois.
export const CAMPOS_KIT = [
  "title", "phone", "emails", "website", "category", "address",
  "review_rating", "review_count", "link", "place_id", "latitude", "longitude",
];

export function kitInfo(kitDir = KIT_DIR_PADRAO) {
  const scrape = join(kitDir, "scripts", "scrape.py");
  const engine = join(kitDir, "scripts", "engine.py");
  if (!existsSync(scrape) || !existsSync(engine)) {
    return { ok: false, motivo: `kit não encontrado em ${kitDir}` };
  }
  let commit = null;
  try {
    commit = execFileSync("git", ["-C", kitDir, "rev-parse", "--short", "HEAD"], { encoding: "utf8" }).trim();
  } catch {
    commit = null;
  }
  return { ok: true, dir: kitDir, scrape, engine, commit, porta: portaDoKit(kitDir) };
}

/** Porta do motor: SCRAPER_PORT do .env do kit, senão 8080 (padrão do kit). */
export function portaDoKit(kitDir = KIT_DIR_PADRAO) {
  const env = join(kitDir, ".env");
  if (existsSync(env)) {
    const m = readFileSync(env, "utf8").match(/^\s*SCRAPER_PORT\s*=\s*"?(\d{2,5})"?\s*$/m);
    if (m) return Number(m[1]);
  }
  return 8080;
}

/** O motor responde? Só fala com 127.0.0.1: nunca com outro host. */
export async function motorNoAr(porta, fetchImpl = fetch) {
  try {
    const r = await fetchImpl(`http://127.0.0.1:${porta}/api/v1/jobs`, {
      headers: { Host: `localhost:${porta}` },
      signal: AbortSignal.timeout(3000),
    });
    return r.status === 200 || r.status === 401; // 401: no ar, com chave de API
  } catch {
    return false;
  }
}

export function python() {
  return process.platform === "win32" ? "py" : "python3";
}

/** Liga o motor pelo script oficial do kit. */
export function ligarMotor(info) {
  execFileSync(python(), [info.engine, "start"], { cwd: info.dir, stdio: "ignore", timeout: 180_000 });
}

export function desligarMotor(info) {
  try {
    execFileSync(python(), [info.engine, "stop"], { cwd: info.dir, stdio: "ignore", timeout: 60_000 });
  } catch {
    // já desligado
  }
}

/** Argumentos do scrape.py para um pedido validado. */
export function argumentosScrape(busca, saida) {
  const [primeiro, ...outros] = busca.termos;
  const args = [primeiro];

  if (busca.lat !== null && busca.lon !== null) {
    args.push(String(busca.lat), String(busca.lon));
  }
  for (const t of outros) args.push("--keyword", t);
  if (busca.local) args.push("--city", busca.local);
  if (busca.grade > 0) args.push("--grid", String(busca.grade));

  args.push(
    "--depth", String(busca.profundidade),
    "--lang", busca.idioma,
    "--country", busca.pais,
    "--max-time", String(busca.tempo_max_segundos),
    "--fields", CAMPOS_KIT.join(","),
    "--json",
    "--out", saida,
  );

  if (!busca.analisar_sites) args.push("--no-email", "--no-socials");
  if (busca.analisar_sites && busca.detectar_pixel) args.push("--tech");

  return args;
}

// ── Progresso ───────────────────────────────────────────────────────────
// O scrape.py escreve o progresso em linhas separadas por \r ou \n:
//   status: working    (attempt 3, keyword 1/2, 20 places, 50%)
//   emails: 4/15 checked   socials: 2/15 checked   tech: 9/15 checked
//   saved → /caminho/arquivo.json
// A coleta no Maps vale 0-70% do total; e-mail, redes e pixel 70-100%.

const ETAPAS_SITE = { emails: [70, 80, "e-mails"], socials: [80, 90, "redes sociais"], tech: [90, 99, "pixel e anúncios"] };

export function lerProgresso(linha, atual = {}) {
  const t = linha.trim();
  if (!t) return null;

  let m = t.match(/status:\s*(\w+)\s*\((?:attempt \d+,\s*)?keyword (\d+)\/(\d+),\s*(\d+) places,\s*(\d+)%\)/);
  if (m) {
    const [, , kAtual, kTotal, lugares, pct] = m.map((x, i) => (i >= 2 ? Number(x) : x));
    const feitos = (kAtual - 1 + pct / 100) / kTotal;
    return {
      etapa: "coletando no Google Maps",
      percentual: Math.min(70, Math.round(feitos * 70)),
      empresas: lugares,
      detalhe: `termo ${kAtual} de ${kTotal}`,
    };
  }

  m = t.match(/status:\s*working\s*\(.*checking websites,\s*(\d+) places/);
  if (m) return { etapa: "conferindo sites", percentual: 70, empresas: Number(m[1]) };

  m = t.match(/^(emails|socials|tech):\s*(\d+)\/(\d+) checked/);
  if (m) {
    const [ini, fim, nome] = ETAPAS_SITE[m[1]];
    const n = Number(m[2]);
    const total = Number(m[3]) || 1;
    return { etapa: `analisando sites: ${nome}`, percentual: Math.round(ini + (fim - ini) * (n / total)), detalhe: `${n} de ${total}` };
  }

  m = t.match(/^✓ Done — (\d+) businesses/);
  if (m) return { etapa: "coleta concluída", percentual: 70, empresas: Number(m[1]) };

  if (/^saved →/.test(t)) return { etapa: "salvando resultado", percentual: 99, empresas: atual.empresas };

  return null;
}

/**
 * Roda o scrape.py e chama onProgresso a cada mudança. Resolve com
 * { codigo, saida } (saída = últimas linhas, para diagnóstico).
 */
export function rodarScrape(info, args, { onProgresso = () => {}, timeoutMs } = {}) {
  return new Promise((resolve, reject) => {
    const filho = spawn(python(), ["-u", info.scrape, ...args], {
      cwd: info.dir,
      env: { ...process.env, PYTHONUNBUFFERED: "1", PYTHONIOENCODING: "utf-8" },
      stdio: ["ignore", "pipe", "pipe"],
    });

    let resto = "";
    const ultimas = [];
    let estado = {};

    const consumir = (buf) => {
      resto += buf.toString("utf8");
      const partes = resto.split(/[\r\n]+/);
      resto = partes.pop() ?? "";
      for (const linha of partes) {
        if (linha.trim()) {
          ultimas.push(linha.trim());
          if (ultimas.length > 40) ultimas.shift();
        }
        const p = lerProgresso(linha, estado);
        if (p) {
          estado = { ...estado, ...p };
          onProgresso(estado);
        }
      }
    };

    filho.stdout.on("data", consumir);
    filho.stderr.on("data", consumir);

    let timer = null;
    if (timeoutMs) {
      timer = setTimeout(() => {
        filho.kill("SIGTERM");
      }, timeoutMs);
    }

    filho.on("error", reject);
    filho.on("close", (codigo, sinal) => {
      if (timer) clearTimeout(timer);
      if (resto.trim()) ultimas.push(resto.trim());
      resolve({ codigo, sinal, saida: ultimas.join("\n") });
    });
  });
}
