/**
 * Executar com: node .tmp/run-ts-test.cjs src/app/admin/marketing/meta/__tests__/meta-workspace.structural.test.ts
 *
 * PROMPT LKT 25 (seção 14/20) — a área de trabalho Meta nova precisa
 * compor as rotas reais já existentes (nunca inventar dado), nunca
 * escolher um ativo "parecido" por nome, e distinguir os motivos reais de
 * falha (sem conta vinculada, token expirado, permissão ausente) em vez
 * de mostrar zero como se fosse resultado.
 */
import * as fs from "fs";
import * as path from "path";

const root = process.cwd();
const read = (p: string) => fs.readFileSync(path.join(root, p), "utf8");

let passed = 0; let failed = 0;
const assert = (condition: boolean, label: string) => { if (condition) { passed++; console.log(`  ok - ${label}`); } else { failed++; console.error(`  FAIL - ${label}`); } };

const page = read("src/app/admin/marketing/meta/page.tsx");
const client = read("src/app/admin/marketing/meta/_meta-workspace-client.tsx");

console.log("[test] 1 — rota existe e usa o mesmo resolvedor de Company das demais páginas (Empresa/Escritório/Projetos)");
assert(page.includes("resolveCompanyContext"), "usa resolveCompanyContext, nunca um resolvedor paralelo");
assert(page.includes("CompanyContextRequiredState"), "mostra estado real de 'selecione uma empresa' quando não há client_id");

console.log("[test] 2 — composição das rotas Meta reais, nunca uma rota nova de dado");
assert(client.includes("/api/meta/client-assets"), "lê ativos vinculados pela rota real");
assert(client.includes("/api/meta/campaigns"), "lê campanhas pela rota real");
assert(client.includes("/api/meta/insights"), "lê insights pela rota real");
assert(!/\/api\/meta\/(?!client-assets|campaigns|insights)[a-z-]+/.test(client), "nunca chama uma rota Meta nova/inventada");

console.log("[test] 3 — nunca escolhe ativo por nome parecido (sempre pelo vínculo já confirmado em client_meta_assets)");
assert(!client.includes(".find(") || !/\.find\([^)]*name/i.test(client), "nenhum .find por nome de ativo");
assert(!/includes\(["']Duh["']\)/.test(client), "nunca filtra/escolhe por um nome de cliente hardcoded");

console.log("[test] 4 — distingue motivos reais de falha, nunca mostra zero como resultado");
for (const reason of ["no_linked_asset", "ad_account_not_linked", "token_expired", "ads_scope_not_granted", "forbidden"]) {
  assert(client.includes(reason), `trata o motivo real '${reason}' (não um erro genérico)`);
}
assert(client.includes("network_error"), "distingue falha de rede das demais causas");

console.log("[test] 5 — interpretação é determinística (regras), nunca apresentada como IA/LLM");
assert(client.includes("generateInterpretation"), "reaproveita o interpretador determinístico existente (src/lib/meta/interpretation.ts), não um novo");
assert(client.includes("não é IA") || client.includes("sem LLM") || client.includes("regras"), "rotula a leitura automática como regra/cálculo, nunca como IA real");

console.log("[test] 6 — isolamento: o workspace só mostra o que já está vinculado a ESTE client_id (via companyId prop), nunca um fetch sem client_id");
assert(client.includes("client_id=${encodeURIComponent(companyId)}") || client.includes("client_id=${encodeURIComponent(companyId)"), "toda chamada Meta leva o companyId resolvido pelo servidor");

console.log(`\n[result] ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
