/**
 * Executar com:
 * node --test src/app/api/commercial-leads/ingest/__tests__/proxy.structural.test.ts
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const proxySource = readFileSync("src/proxy.ts", "utf8");

test("proxy: libera só o caminho exato da ingestão de prospecção (o segredo é conferido na rota)", () => {
  const prefixBlock = proxySource.slice(
    proxySource.indexOf("const PUBLIC_PATH_PREFIXES"),
    proxySource.indexOf("];", proxySource.indexOf("const PUBLIC_PATH_PREFIXES")) + 2,
  );
  assert.match(proxySource, /PUBLIC_EXACT_PATHS[\s\S]*"\/api\/commercial-leads\/ingest"/);
  assert.equal(
    prefixBlock.includes("/api/commercial-leads"),
    false,
    "o CRM comercial não pode virar prefixo público: só a ingestão, por caminho exato",
  );
});

test("rota de ingestão: fechada quando o segredo não está configurado", () => {
  const route = readFileSync("src/app/api/commercial-leads/ingest/route.ts", "utf8");
  assert.match(route, /if \(!secret\) return false;/);
});
