/**
 * Executar com: node .tmp/run-ts-test.cjs src/components/integrations/__tests__/meta-ad-account-disambiguation.structural.test.ts
 *
 * PROMPT LKT 26 (seção 15) — a auditoria encontrou mais de uma conta de
 * anúncio com nome parecido com "Duh"; nome sozinho não identifica com
 * segurança qual vincular ao cliente. Prova que o seletor real de
 * vínculo mostra nome + ID + moeda + status (quando disponível), nunca só
 * o nome, e que o status é traduzido só quando o código é conhecido com
 * certeza -- nunca inventa um significado pra um código desconhecido.
 */
import * as fs from "fs";
import * as path from "path";

const root = process.cwd();
const read = (p: string) => fs.readFileSync(path.join(root, p), "utf8");

let passed = 0; let failed = 0;
const assert = (condition: boolean, label: string) => { if (condition) { passed++; console.log(`  ok - ${label}`); } else { failed++; console.error(`  FAIL - ${label}`); } };

const modal = read("src/components/integrations/meta-client-assets-modal.tsx");

console.log("[test] 1 — o seletor de conta de anúncio mostra nome + ID + moeda, nunca só o nome");
assert(modal.includes("ID {a.accountId}"), "mostra o identificador real da conta, não só o nome (duas contas 'Duh' ficam distinguíveis)");
assert(modal.includes('a.currency ?? "moeda não informada"'), "mostra a moeda, ou diz explicitamente que não foi informada (nunca omite)");

console.log("[test] 2 — status só é traduzido quando o código é conhecido com certeza");
assert(modal.includes("AD_ACCOUNT_STATUS_LABEL") && modal.includes("1: \"Ativa\"") && modal.includes("2: \"Desativada\""), "traduz só os 2 códigos documentados (1=ativa, 2=desativada)");
assert(modal.includes("`status ${status}`"), "qualquer outro código aparece como o número cru, nunca um rótulo inventado");

console.log(`\n[result] ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
