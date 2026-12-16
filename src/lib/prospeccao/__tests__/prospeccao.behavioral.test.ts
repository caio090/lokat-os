/**
 * Executar com:
 * node --experimental-test-module-mocks --import ./.tmp/preload-ts-loader.mjs --test src/lib/prospeccao/__tests__/prospeccao.behavioral.test.ts
 *
 * Prova o fluxo da Prospecção pela tela, sem rede e sem Supabase real:
 * criação de pedido (área, limites, papel), ponte com o Mac (assinatura,
 * fila, progresso, resultado, importação), leitura com duplicados e
 * inclusão no CRM só do que foi selecionado. Os dados de empresas aqui são
 * fictícios: a lista real nunca entra no Git.
 */
import { mock, test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";

// ── Fakes globais ────────────────────────────────────────────────────────

const estado = {
  user: { id: "u-1", email: "caio@lokat.test", user_metadata: {}, app_metadata: {} } as Record<string, unknown> | null,
  role: "comercial",
  leads: [] as Array<{ id: string; company_name: string; contact_phone: string | null; contact_email: string | null; pipeline_stage: string; notes?: string | null; next_action?: string | null; next_action_at?: string | null }>,
  inserts: 0,
};

function adminFake() {
  return {
    from(tabela: string) {
      if (tabela !== "commercial_leads") throw new Error(`tabela inesperada: ${tabela}`);
      return {
        select: () => ({
          in: (col: "contact_phone" | "contact_email", vals: string[]) =>
            Promise.resolve({ data: estado.leads.filter((l) => vals.includes(l[col] ?? "")), error: null }),
          eq: (col: "contact_phone" | "contact_email", val: string) => ({
            maybeSingle: () => Promise.resolve({ data: estado.leads.find((l) => l[col] === val) ?? null, error: null }),
          }),
        }),
        insert: (row: Record<string, string | null>) => ({
          select: () => ({
            single: () => {
              estado.inserts += 1;
              const lead = { id: `lead-${estado.leads.length + 1}`, company_name: row.company_name!, contact_phone: row.contact_phone, contact_email: row.contact_email, pipeline_stage: row.pipeline_stage!, notes: row.notes, next_action: row.next_action ?? null, next_action_at: row.next_action_at ?? null };
              estado.leads.push(lead);
              return Promise.resolve({ data: { id: lead.id }, error: null });
            },
          }),
        }),
      };
    },
  };
}

mock.module("@/lib/supabase/server", {
  namedExports: {
    hasSupabaseServiceRoleKey: () => true,
    createRequiredSupabaseAdminClient: () => adminFake(),
    createSupabaseAdminClient: () => adminFake(),
    createServerSupabaseClient: async () => ({
      auth: { getUser: async () => ({ data: { user: estado.user } }) },
      from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { role: estado.role } }) }) }) }),
    }),
  },
});
mock.module("@/lib/workspaces/assert-not-preview", {
  namedExports: { withMutationProtection: <T,>(h: T) => h },
});

const { definirStoreParaTeste } = await import("@/lib/prospeccao/store");
const pedidosRoute = await import("@/app/api/prospeccao/pedidos/route");
const detalheRoute = await import("@/app/api/prospeccao/pedidos/[id]/route");
const crmRoute = await import("@/app/api/prospeccao/pedidos/[id]/crm/route");
const ponteRoute = await import("@/app/api/prospeccao/ponte/route");
// Adaptador real do Mac (JS puro): a assinatura do site precisa passar nele.
const { validarPedido } = await import("../../../../scripts/prospeccao/lib/pedido.mjs");
const { cabecalhosAssinados } = await import("../../../../scripts/prospeccao/lib/ponte.mjs");

const SEGREDO_PEDIDO = "segredo-pedido-teste";
const SEGREDO_PONTE = "segredo-ponte-teste";

let arquivos: Map<string, string>;
beforeEach(() => {
  arquivos = new Map();
  definirStoreParaTeste({
    ler: async (c) => (arquivos.has(c) ? JSON.parse(arquivos.get(c)!) : null),
    gravar: async (c, d) => { arquivos.set(c, JSON.stringify(d)); },
    listar: async (pasta) => [...arquivos.keys()].filter((k) => k.startsWith(`${pasta}/`)).map((k) => k.slice(pasta.length + 1)),
  });
  estado.user = { id: "u-1", email: "caio@lokat.test", user_metadata: {}, app_metadata: {} };
  estado.role = "comercial";
  estado.leads = [];
  estado.inserts = 0;
  process.env.LOKAT_PROSPECCAO_PEDIDO_SECRET = SEGREDO_PEDIDO;
  process.env.LOKAT_PROSPECCAO_PONTE_SECRET = SEGREDO_PONTE;
});

// O rate limit em memória é por usuário: cada teste usa um id novo.
let seq = 0;
function novoUsuario() {
  seq += 1;
  estado.user = { id: `u-${seq}-${Date.now()}`, email: `pessoa${seq}@lokat.test`, user_metadata: {}, app_metadata: {} };
}

function reqJson(url: string, corpo: unknown, metodo = "POST") {
  return new Request(url, { method: metodo, headers: { "content-type": "application/json" }, body: JSON.stringify(corpo) });
}

function reqPonte(corpo: unknown, segredo = SEGREDO_PONTE) {
  const bruto = JSON.stringify(corpo);
  return new Request("http://x/api/prospeccao/ponte", { method: "POST", headers: cabecalhosAssinados(segredo, bruto), body: bruto });
}

const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const chamar = (f: any, ...a: unknown[]) => f(...a) as Promise<Response>;

function empresaFicticia(i: number, extra: Record<string, unknown> = {}) {
  return {
    nome: `Empresa Teste ${i}`, categoria: i % 2 ? "Academia" : "Clínica", telefone: `(89) 9 9900-00${String(i).padStart(2, "0")}`,
    telefone_digitos: `899990000${String(i).padStart(2, "0")}`, whatsapp: `https://wa.me/55899990000${String(i).padStart(2, "0")}`,
    email: null, emails: [], site: null, endereco: `Rua Teste ${i}, Floriano - PI`, nota_google: 4.5, avaliacoes: 10,
    redes: {}, sinais: null, pontuacao_intencao: 10, google_maps: `https://www.google.com/maps/place/?q=place_id:p${i}`,
    place_id: `p${i}`, latitude: -6.77, longitude: -43.02, ...extra,
  };
}

function resultadoFicticio(pedidoId: string, empresas = [empresaFicticia(1), empresaFicticia(2)]) {
  return {
    versao: 1, pedido_id: pedidoId, autorizado_por: "caio", origem: "lokat-os",
    busca: { termos: ["academia"], local: "Floriano, Piauí, Brasil" }, motor: { nome: "google-maps-scraper-kit", commit: "afd698e" },
    iniciado_em: "2026-12-16T10:00:00Z", concluido_em: "2026-12-16T10:02:00Z",
    resumo: { empresas: empresas.length }, empresas, crm: { payloads: [], envio: { enviado: false, motivo: "pedido não pediu envio ao CRM" } },
  };
}

// ── Criação de pedido ────────────────────────────────────────────────────

test("pedido: sem sessão 401; papel fora do comercial 403; nada é gravado", async () => {
  estado.user = null;
  let r = await chamar(pedidosRoute.POST, reqJson("http://x/api/prospeccao/pedidos", { local_id: "floriano-pi", termos: ["academia"] }));
  assert.equal(r.status, 401);
  novoUsuario();
  estado.role = "designer";
  r = await chamar(pedidosRoute.POST, reqJson("http://x/api/prospeccao/pedidos", { local_id: "floriano-pi", termos: ["academia"] }));
  assert.equal(r.status, 403);
  assert.equal(arquivos.size, 0);
});

test("pedido: só Floriano; cidade vizinha, grade e 6 termos são recusados", async () => {
  novoUsuario();
  for (const corpo of [
    { local_id: "teresina-pi", termos: ["academia"] },
    { local_id: "floriano-pi", termos: ["academia"], grade: 2 },
    { local_id: "floriano-pi", termos: ["a", "b", "c", "d", "e", "f"] },
    { local_id: "floriano-pi", termos: ["  "] },
    { local_id: "floriano-pi", termos: ["academia"], profundidade: 9 },
  ]) {
    const r = await chamar(pedidosRoute.POST, reqJson("http://x/api/prospeccao/pedidos", corpo));
    assert.equal(r.status, 400, JSON.stringify(corpo));
  }
  assert.equal(arquivos.size, 0);
});

test("pedido: criado na fila, sem enviar ao CRM, e a tela nunca recebe o corpo a assinar", async () => {
  novoUsuario();
  const r = await chamar(pedidosRoute.POST, reqJson("http://x/api/prospeccao/pedidos", { local_id: "floriano-pi", termos: ["academia", "Academia", "clínica"], profundidade: 2 }));
  assert.equal(r.status, 201);
  const j = await r.json();
  assert.equal(j.pedido.estado, "na_fila");
  assert.deepEqual(j.pedido.busca.termos, ["academia", "clínica"]);
  assert.equal(j.pedido.busca.local, "Floriano, Piauí, Brasil");
  assert.equal(j.pedido.busca.grade, 0);
  assert.equal("corpo" in j.pedido, false);
  const salvo = JSON.parse(arquivos.get(`pedidos/${j.pedido.pedido_id}.json`)!);
  assert.equal(JSON.parse(salvo.corpo).destino.enviar_ao_crm, false);

  // Segunda busca enquanto a primeira está na fila: 409.
  novoUsuario();
  const r2 = await chamar(pedidosRoute.POST, reqJson("http://x/api/prospeccao/pedidos", { local_id: "floriano-pi", termos: ["restaurante"] }));
  assert.equal(r2.status, 409);
});

test("pedido: limite de 10 buscas em 24 h", async () => {
  const agora = Date.now();
  for (let i = 0; i < 10; i++) {
    const id = `lokat-floriano-pi-teste-${i}`;
    arquivos.set(`pedidos/${id}.json`, JSON.stringify({
      versao: 1, pedido_id: id, estado: "concluido", origem: "lokat-os", criado_em: new Date(agora - i * 60_000).toISOString(),
      criado_por: { id: "x", email: null, nome: null }, busca: {}, corpo: null, inclusoes: [],
    }));
  }
  novoUsuario();
  const r = await chamar(pedidosRoute.POST, reqJson("http://x/api/prospeccao/pedidos", { local_id: "floriano-pi", termos: ["academia"] }));
  assert.equal(r.status, 429);
  const lista = await (await chamar(pedidosRoute.GET)).json();
  assert.deepEqual(lista.limite, { usadas_24h: 10, maximo: 10 });
});

test("pedido: sem segredos da ponte no ambiente, a criação fica bloqueada (503)", async () => {
  delete process.env.LOKAT_PROSPECCAO_PONTE_SECRET;
  novoUsuario();
  const r = await chamar(pedidosRoute.POST, reqJson("http://x/api/prospeccao/pedidos", { local_id: "floriano-pi", termos: ["academia"] }));
  assert.equal(r.status, 503);
});

// ── Ponte ────────────────────────────────────────────────────────────────

test("ponte: sem segredo no site, assinatura errada ou relógio velho → 401", async () => {
  let r = await chamar(ponteRoute.POST, reqPonte({ acao: "proximo" }, "segredo-errado"));
  assert.equal(r.status, 401);

  const bruto = JSON.stringify({ acao: "proximo" });
  const velho = cabecalhosAssinados(SEGREDO_PONTE, bruto, Math.floor(Date.now() / 1000) - 900);
  r = await chamar(ponteRoute.POST, new Request("http://x/api/prospeccao/ponte", { method: "POST", headers: velho, body: bruto }));
  assert.equal(r.status, 401);

  delete process.env.LOKAT_PROSPECCAO_PONTE_SECRET;
  r = await chamar(ponteRoute.POST, reqPonte({ acao: "proximo" }));
  assert.equal(r.status, 401);
});

test("ponte: fluxo completo fila → executando → progresso → resultado → leitura com duplicados → inclusão seletiva", async () => {
  novoUsuario();
  const criado = await (await chamar(pedidosRoute.POST, reqJson("http://x/api/prospeccao/pedidos", { local_id: "floriano-pi", termos: ["academia"] }))).json();
  const id = criado.pedido.pedido_id as string;

  // Mac pede o próximo: recebe envelope que o adaptador real aceita.
  const prox = await (await chamar(ponteRoute.POST, reqPonte({ acao: "proximo" }))).json();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const v = validarPedido(prox.pedido, SEGREDO_PEDIDO) as { ok: boolean; motivo?: string; pedido?: any };
  assert.equal(v.ok, true, v.motivo);
  assert.equal(v.pedido.pedido_id, id);
  assert.equal(v.pedido.destino.enviar_ao_crm, false);
  assert.equal(v.pedido.busca.local, "Floriano, Piauí, Brasil");
  // Envelope não confere com outro segredo (o Mac recusaria).
  assert.equal(validarPedido(prox.pedido, "outro").ok, false);

  // Fila vazia agora (o pedido está executando).
  assert.equal((await (await chamar(ponteRoute.POST, reqPonte({ acao: "proximo" }))).json()).pedido, null);

  // Progresso.
  await chamar(ponteRoute.POST, reqPonte({ acao: "status", pedido_id: id, status: { estado: "executando", etapa: "coletando no Google Maps", percentual: 42, empresas: 7 } }));
  let det = await (await chamar(detalheRoute.GET, new Request(`http://x/api/prospeccao/pedidos/${id}`), ctx(id))).json();
  assert.equal(det.pedido.estado, "executando");
  assert.equal(det.pedido.progresso.percentual, 42);
  assert.equal(det.resultado, null);

  // "concluido" por status não encerra: só o resultado encerra.
  await chamar(ponteRoute.POST, reqPonte({ acao: "status", pedido_id: id, status: { estado: "concluido", percentual: 100 } }));
  det = await (await chamar(detalheRoute.GET, new Request("http://x"), ctx(id))).json();
  assert.equal(det.pedido.estado, "executando");

  // Uma das empresas já está no CRM (pelo telefone em dígitos).
  estado.leads.push({ id: "lead-existente", company_name: "Já cliente", contact_phone: "89999000002", contact_email: null, pipeline_stage: "contato_feito" });
  const empresas = [
    empresaFicticia(1),
    empresaFicticia(2),
    empresaFicticia(3, { telefone: null, telefone_digitos: null, whatsapp: null, email: null }), // sem contato
    empresaFicticia(4, { site: "javascript:alert(1)", google_maps: "data:text/html,x", sinais: { meta_pixel: true, google_ads: false } }),
  ];
  const res = await (await chamar(ponteRoute.POST, reqPonte({ acao: "resultado", pedido_id: id, resultado: resultadoFicticio(id, empresas) }))).json();
  assert.equal(res.ok, true);
  assert.equal(estado.inserts, 0, "receber resultado nunca grava no CRM");

  det = await (await chamar(detalheRoute.GET, new Request("http://x"), ctx(id))).json();
  assert.equal(det.pedido.estado, "concluido");
  const r = det.resultado;
  assert.deepEqual(r.resumo, { empresas: 4, com_telefone: 3, com_whatsapp: 3, com_email: 0, sem_site: 4, anunciam: 1, prontas_para_crm: 3 });
  const porNome = Object.fromEntries(r.empresas.map((e: { nome: string }) => [e.nome, e]));
  assert.equal(porNome["Empresa Teste 2"].no_crm.lead_id, "lead-existente");
  assert.equal(porNome["Empresa Teste 2"].no_crm.pipeline_stage, "contato_feito");
  assert.equal(porNome["Empresa Teste 1"].no_crm, null);
  assert.equal(porNome["Empresa Teste 4"].site, null, "link javascript: nunca chega à tela");
  assert.equal(porNome["Empresa Teste 4"].google_maps, null);
  assert.ok(porNome["Empresa Teste 3"].pendencias.some((p: string) => p.includes("sem telefone e sem e-mail")));
  assert.ok(porNome["Empresa Teste 1"].pendencias.includes("WhatsApp não confirmado (é celular)"));

  // Inclusão exige confirmação explícita.
  const semConfirmar = await chamar(crmRoute.POST, reqJson("http://x", { chaves: [porNome["Empresa Teste 1"].chave] }), ctx(id));
  assert.equal(semConfirmar.status, 400);
  assert.equal(estado.inserts, 0);

  // Seleciona 1 (nova), 2 (duplicada), 3 (sem contato) e uma chave estranha.
  const inc = await (await chamar(crmRoute.POST, reqJson("http://x", {
    confirmar: true,
    chaves: [porNome["Empresa Teste 1"].chave, porNome["Empresa Teste 2"].chave, porNome["Empresa Teste 3"].chave, "nao-existe"],
  }), ctx(id))).json();
  assert.deepEqual(inc.resumo, { criados: 1, duplicados: 1, falhas: 0, recusados: 2 });
  assert.equal(estado.inserts, 1, "só a empresa nova e selecionada vira lead");
  const novo = estado.leads.find((l) => l.company_name === "Empresa Teste 1")!;
  assert.equal(novo.pipeline_stage, "novo_lead");
  assert.equal(novo.contact_phone, "89999000001");
  assert.match(novo.notes ?? "", /Google Maps: https:\/\/www\.google\.com\/maps/);
  assert.equal(estado.leads.some((l) => l.company_name === "Empresa Teste 4"), false, "não selecionada, não entra");

  // Repetir a mesma inclusão não duplica.
  const de_novo = await (await chamar(crmRoute.POST, reqJson("http://x", { confirmar: true, chaves: [porNome["Empresa Teste 1"].chave] }), ctx(id))).json();
  assert.deepEqual(de_novo.resumo, { criados: 0, duplicados: 1, falhas: 0, recusados: 0 });
  assert.equal(estado.inserts, 1);

  det = await (await chamar(detalheRoute.GET, new Request("http://x"), ctx(id))).json();
  const e1 = det.resultado.empresas.find((e: { nome: string }) => e.nome === "Empresa Teste 1");
  assert.equal(e1.incluida.resultado, "criado");

  // Resultado repetido é ignorado.
  const rep = await (await chamar(ponteRoute.POST, reqPonte({ acao: "resultado", pedido_id: id, resultado: resultadoFicticio(id, []) }))).json();
  assert.equal(rep.ignorado, "resultado já recebido");
});

test("inclusão: pedir_diagnostico marca next_action no lead novo, mas não em duplicado nem sem confirmação explícita", async () => {
  novoUsuario();
  const criado = await (await chamar(pedidosRoute.POST, reqJson("http://x/api/prospeccao/pedidos", { local_id: "floriano-pi", termos: ["clínica"] }))).json();
  const id = criado.pedido.pedido_id as string;
  await chamar(ponteRoute.POST, reqPonte({ acao: "proximo" }));
  estado.leads.push({ id: "lead-existente", company_name: "Já cliente", contact_phone: "89999000002", contact_email: null, pipeline_stage: "contato_feito" });
  const empresas = [empresaFicticia(1), empresaFicticia(2)];
  await chamar(ponteRoute.POST, reqPonte({ acao: "resultado", pedido_id: id, resultado: resultadoFicticio(id, empresas) }));
  const det = await (await chamar(detalheRoute.GET, new Request("http://x"), ctx(id))).json();
  const porNome = Object.fromEntries(det.resultado.empresas.map((e: { nome: string }) => [e.nome, e]));

  const inc = await (await chamar(crmRoute.POST, reqJson("http://x", {
    confirmar: true, pedir_diagnostico: true,
    chaves: [porNome["Empresa Teste 1"].chave, porNome["Empresa Teste 2"].chave],
  }), ctx(id))).json();
  assert.deepEqual(inc.resumo, { criados: 1, duplicados: 1, falhas: 0, recusados: 0 });

  const novo = estado.leads.find((l) => l.company_name === "Empresa Teste 1")!;
  assert.equal(novo.next_action, "Diagnóstico e abordagem (pedido pela Prospecção)");
  assert.ok(novo.next_action_at, "next_action_at precisa estar preenchido");

  const existente = estado.leads.find((l) => l.id === "lead-existente")!;
  assert.equal(existente.next_action, undefined, "duplicado não é tocado: next_action real não é sobrescrita");
});

test("inclusão: sem pedir_diagnostico, lead novo não ganha next_action nenhum", async () => {
  novoUsuario();
  const criado = await (await chamar(pedidosRoute.POST, reqJson("http://x/api/prospeccao/pedidos", { local_id: "floriano-pi", termos: ["clínica"] }))).json();
  const id = criado.pedido.pedido_id as string;
  await chamar(ponteRoute.POST, reqPonte({ acao: "proximo" }));
  await chamar(ponteRoute.POST, reqPonte({ acao: "resultado", pedido_id: id, resultado: resultadoFicticio(id, [empresaFicticia(1)]) }));
  const det = await (await chamar(detalheRoute.GET, new Request("http://x"), ctx(id))).json();
  const chave = det.resultado.empresas[0].chave;

  await chamar(crmRoute.POST, reqJson("http://x", { confirmar: true, chaves: [chave] }), ctx(id));
  const novo = estado.leads.find((l) => l.company_name === "Empresa Teste 1")!;
  assert.equal(novo.next_action, null);
});

test("ponte: falha informada pelo Mac encerra o pedido com motivo", async () => {
  novoUsuario();
  const criado = await (await chamar(pedidosRoute.POST, reqJson("http://x/api/prospeccao/pedidos", { local_id: "floriano-pi", termos: ["academia"] }))).json();
  const id = criado.pedido.pedido_id;
  await chamar(ponteRoute.POST, reqPonte({ acao: "proximo" }));
  await chamar(ponteRoute.POST, reqPonte({ acao: "status", pedido_id: id, status: { estado: "recusado", motivo: "limite de 10 buscas em 24 h atingido" } }));
  const det = await (await chamar(detalheRoute.GET, new Request("http://x"), ctx(id))).json();
  assert.equal(det.pedido.estado, "recusado");
  assert.equal(det.pedido.motivo, "limite de 10 buscas em 24 h atingido");
});

test("ponte: pedido vencido na fila (24 h) é encerrado e não é entregue", async () => {
  const id = "lokat-floriano-pi-velho-1";
  arquivos.set(`pedidos/${id}.json`, JSON.stringify({
    versao: 1, pedido_id: id, estado: "na_fila", origem: "lokat-os", criado_em: new Date(Date.now() - 25 * 3600_000).toISOString(),
    criado_por: { id: "x", email: null, nome: null }, busca: {}, corpo: "{}", inclusoes: [],
  }));
  const prox = await (await chamar(ponteRoute.POST, reqPonte({ acao: "proximo" }))).json();
  assert.equal(prox.pedido, null);
  assert.equal(JSON.parse(arquivos.get(`pedidos/${id}.json`)!).estado, "falhou");
});

test("ponte: importar resultado local publica para revisão sem gravar no CRM e sem duplicar", async () => {
  const id = "floriano-pi-sites-teste-01";
  const r = await (await chamar(ponteRoute.POST, reqPonte({ acao: "importar", resultado: { ...resultadoFicticio(id), origem: "manual" } }))).json();
  assert.equal(r.ok, true);
  assert.equal(r.resumo.empresas, 2);
  assert.equal(estado.inserts, 0);
  const reg = JSON.parse(arquivos.get(`pedidos/${id}.json`)!);
  assert.equal(reg.origem, "manual");
  assert.equal(reg.estado, "concluido");
  assert.equal(reg.corpo, null);
  const de_novo = await chamar(ponteRoute.POST, reqPonte({ acao: "importar", resultado: resultadoFicticio(id) }));
  assert.equal(de_novo.status, 409);

  // Importado não conta no limite diário de buscas da tela.
  novoUsuario();
  const lista = await (await chamar(pedidosRoute.GET)).json();
  assert.equal(lista.limite.usadas_24h, 0);
});

test("assinatura do site = assinatura do adaptador (mesmo HMAC)", async () => {
  const { assinarEnvelope } = await import("@/lib/prospeccao/pedido");
  const corpo = JSON.stringify({ a: 1 });
  const e = assinarEnvelope("s", corpo, 1765900000);
  assert.equal(e.assinatura, createHmac("sha256", "s").update(`1765900000.${corpo}`).digest("hex"));
});
