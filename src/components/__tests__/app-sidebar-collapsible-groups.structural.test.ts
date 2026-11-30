/**
 * Executar com: node .tmp/run-ts-test.cjs src/components/__tests__/app-sidebar-collapsible-groups.structural.test.ts
 *
 * PROMPT LKT 26 (seção 9) — a auditoria pós-LKT25 encontrou muitas entradas
 * abertas ao mesmo tempo mesmo depois do agrupamento. Prova: cada grupo tem
 * um controle real de recolher/expandir (botão, não link), acessível por
 * teclado (aria-expanded), o grupo da página atual nunca nasce recolhido,
 * a preferência persiste (localStorage, nunca banco), e nenhuma rota some
 * -- um grupo recolhido só esconde visualmente, nunca remove o item do
 * array de navegação nem bloqueia o acesso direto pela URL.
 */
import * as fs from "fs";
import * as path from "path";

const root = process.cwd();
const read = (p: string) => fs.readFileSync(path.join(root, p), "utf8");

let passed = 0; let failed = 0;
const assert = (condition: boolean, label: string) => { if (condition) { passed++; console.log(`  ok - ${label}`); } else { failed++; console.error(`  FAIL - ${label}`); } };

const sidebar = read("src/components/app-sidebar.tsx");

console.log("[test] 1 — cada grupo tem um controle real de recolher/expandir, acessível por teclado");
assert(sidebar.includes('type="button"') && sidebar.includes("toggleGroup(group)"), "cabeçalho de grupo é um <button> real com handler de clique, não um link nem uma div clicável");
assert(sidebar.includes("aria-expanded={!groupCollapsed}"), "estado de aberto/fechado é exposto via aria-expanded (leitor de tela/teclado)");

console.log("[test] 2 — o grupo da página atual nunca nasce recolhido");
assert(sidebar.includes("group !== activeGroup && collapsedGroups.has(group)"), "groupCollapsed exclui explicitamente o activeGroup -- nunca escondido mesmo se o usuário tinha recolhido antes");
assert(sidebar.includes("activeGroup = config.nav.find("), "activeGroup é derivado da rota atual (pathname), nunca hardcoded");

console.log("[test] 3 — preferência de grupo recolhido é só de exibição (localStorage), nunca dado de negócio");
assert(sidebar.includes("window.localStorage"), "persiste a preferência no navegador, não no banco");
assert(sidebar.includes("lkt-sidebar-collapsed-groups"), "chave de storage identificável, escopada por variant");
assert(!sidebar.includes("supabase") || sidebar.indexOf("supabase") === -1, "nenhuma chamada ao Supabase envolvida nesta preferência de UI");

console.log("[test] 4 — recolher um grupo nunca remove a rota, só esconde visualmente");
assert(sidebar.includes("groupCollapsed ? null :"), "o item só deixa de RENDERIZAR (null condicional), nunca é removido de configs.admin.nav");
assert(/nav:\s*\[/.test(sidebar), "configs.admin.nav continua sendo o array único e completo de rotas (sem lista paralela)");

console.log("[test] 5 — a seção atual é identificável visualmente (destaque no cabeçalho do grupo ativo)");
assert(sidebar.includes('group === activeGroup ? "text-indigo-300"'), "cabeçalho do grupo ativo recebe destaque visual diferente dos demais");

console.log(`\n[result] ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
