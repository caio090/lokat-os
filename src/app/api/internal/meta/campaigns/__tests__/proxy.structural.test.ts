import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const proxySource = readFileSync("src/proxy.ts", "utf8");

test("proxy: libera somente os endpoints internos exatos para o Bearer das próprias rotas", () => {
  const prefixBlock = proxySource.slice(
    proxySource.indexOf("const PUBLIC_PATH_PREFIXES"),
    proxySource.indexOf("];", proxySource.indexOf("const PUBLIC_PATH_PREFIXES")) + 2,
  );
  assert.match(proxySource, /PUBLIC_EXACT_PATHS[\s\S]*"\/api\/internal\/meta\/campaigns"/);
  assert.match(proxySource, /PUBLIC_EXACT_PATHS[\s\S]*"\/api\/internal\/meta\/ad-accounts"/);
  assert.match(proxySource, /PUBLIC_EXACT_PATHS\.has\(pathname\)/);
  assert.equal(
    prefixBlock.includes('"/api/internal/meta/campaigns"'),
    false,
    "o endpoint interno não pode virar prefixo público para subrotas vizinhas",
  );
  assert.equal(
    prefixBlock.includes('"/api/internal/meta/ad-accounts"'),
    false,
    "o inventário interno não pode virar prefixo público para subrotas vizinhas",
  );
});
