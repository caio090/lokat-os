/**
 * Executar com:
 * node --experimental-test-module-mocks --import ./.tmp/preload-ts-loader.mjs --test src/lib/prospeccao/__tests__/diagnostico.behavioral.test.ts
 *
 * Diagnóstico de lead pelo OpenBot (PROSPECCAO.md §12), com lead e OpenBot
 * SIMULADOS: sem rede, sem Supabase real, sem mensagem para ninguém.
 * Cobre ida (pedido → ponte), processamento (em análise), retorno (CRM no
 * mesmo lead), falha com motivo, nova tentativa, repetição sem duplicar,
 * retorno atrasado de tentativa antiga, permissões e separação
 * encontrado / a confirmar / sugestão.
 */
import { mock, test, beforeEach } from "node:test";
import assert from "node:assert/strict";

type Lead = { id: string; company_name: string; contact_phone: string | null; contact_email: string | null; origin?: string | null; interest?: string | null; notes?: string | null; pipeline_stage: string; next_action: string | null; next_action_at: string | null };
type Atividade = { id: string; lead_id: string; type: string; description: string; user_id: string | null };

const estado = {
  user: { id: "u-1", email: "caio@lokat.test", user_metadata: {}, app_metadata: {} } as Record<string, unknown> | null,
  role: "comercial",
  leads: [] as Lead[],
  atividades: [] as Atividade[],
  falharAtividade: false,
};

function thenable<T>(valor: T) {
  return { then: (ok: (v: T) => unknown) => Promise.resolve(valor).then(ok) };
}

function adminFake() {
  return {
    from(tabela: string) {
      if (tabela === "commercial_activities") {
        return {
          insert: (row: Omit<Atividade, "id">) => ({
            select: () => ({
              single: async () => {
                if (estado.falharAtividade) return { data: null, error: { code: "57014" } };
                const a = { ...row, id: `atv-${estado.atividades.length + 1}` };
                estado.atividades.push(a);
                return { data: { id: a.id }, error: null };
              },
            }),
          }),
        };
      }
      if (tabela !== "commercial_leads") throw new Error(`tabela inesperada: ${tabela}`);
      return {
        select: () => ({
          in: (col: keyof Lead, vals: string[]) => Promise.resolve({ data: estado.leads.filter((l) => vals.includes(String(l[col] ?? ""))), error: null }),
          eq: (col: keyof Lead, val: string) => ({
            maybeSingle: async () => ({ data: estado.leads.find((l) => l[col] === val) ?? null, error: null }),
          }),
        }),
        insert: (row: Partial<Lead>) => ({
          select: () => ({
            single: async () => {
              const lead: Lead = {
                id: `00000000-0000-4000-8000-${String(estado.leads.length + 1).padStart(12, "0")}`,
                company_name: row.company_name!, contact_phone: row.contact_phone ?? null, contact_email: row.contact_email ?? null,
                pipeline_stage: row.pipeline_stage!, notes: row.notes ?? null, next_action: row.next_action ?? null, next_action_at: row.next_action_at ?? null,
              };
              estado.leads.push(lead);
              return { data: { id: lead.id }, error: null };
            },
          }),
        }),
        update: (mud: Partial<Lead>) => ({
          eq: (c1: keyof Lead, v1: string) => ({
            eq: (c2: keyof Lead, v2: string) => {
              for (const l of estado.leads) if (l[c1] === v1 && l[c2] === v2) Object.assign(l, mud);
              return thenable({ error: null });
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
const diagRoute = await import("@/app/api/prospeccao/diagnosticos/route");
const ponteRoute = await import("@/app/api/prospeccao/ponte/route");
const crmRoute = await import("@/app/api/prospeccao/pedidos/[id]/crm/route");
const { PROXIMA_ACAO_PEDIDO, PROXIMA_ACAO_REVISAR, sanearResultadoDiagnostico } = await import("@/lib/prospeccao/diagnostico");
const { cabecalhosAssinados } = await import("../../../../scripts/prospeccao/lib/ponte.mjs");

const SEGREDO_PONTE = "segredo-ponte-teste";
let arquivos: Map<string, string>;
let seq = 0;

beforeEach(() => {
  arquivos = new Map();
  definirStoreParaTeste({
    ler: async (c) => (arquivos.has(c) ? JSON.parse(arquivos.get(c)!) : null),
    gravar: async (c, d) => { arquivos.set(c, JSON.stringify(d)); },
    listar: async (pasta) => [...arquivos.keys()].filter((k) => k.startsWith(`${pasta}/`)).map((k) => k.slice(pasta.length + 1)),
  });
  seq += 1;
  estado.user = { id: `u-${seq}-${Date.now()}`, email: `pessoa${seq}@lokat.test`, user_metadata: {}, app_metadata: {} };
  estado.role = "comercial";
  estado.atividades = [];
  estado.falharAtividade = false;
  estado.leads = [{
    id: "11111111-1111-4111-8111-111111111111", company_name: "Academia Simulada", contact_phone: "89999000001", contact_email: null,
    origin: "google_maps_scraper", interest: null, notes: "Site: https://academia-simulada.test", pipeline_stage: "novo_lead",
    next_action: PROXIMA_ACAO_PEDIDO, next_action_at: "2026-12-16T10:00:00Z",
  }];
  process.env.LOKAT_PROSPECCAO_PONTE_SECRET = SEGREDO_PONTE;
  process.env.LOKAT_PROSPECCAO_PEDIDO_SECRET = "segredo-pedido-teste";
});

const LEAD = "11111111-1111-4111-8111-111111111111";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const chamar = (f: any, ...a: unknown[]) => f(...a) as Promise<Response>;
const reqTela = (corpo: unknown) => new Request("http://x/api/prospeccao/diagnosticos", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(corpo) });
function reqPonte(corpo: unknown, segredo = SEGREDO_PONTE) {
  const bruto = JSON.stringify(corpo);
  return new Request("http://x/api/prospeccao/ponte", { method: "POST", headers: cabecalhosAssinados(segredo, bruto), body: bruto });
}
const ponte = async (corpo: unknown, segredo?: string) => chamar(ponteRoute.POST, reqPonte(corpo, segredo));
const listar = async () => (await (await chamar(diagRoute.GET)).json()).diagnosticos as Array<Record<string, any>>; // eslint-disable-line @typescript-eslint/no-explicit-any

/** "OpenBot simulado": o que o agente Comercial devolve. */
function resultadoOpenBot(extra: Record<string, unknown> = {}) {
  return {
    encontrado: [
      { fato: "Tem site próprio com página de planos", fonte: "https://academia-simulada.test" },
      { fato: "Telefone celular cadastrado", fonte: "dados do CRM" },
      { fato: "Posta 3 vezes por semana no Instagram", fonte: "" }, // sem fonte → vai para "a confirmar"
    ],
    a_confirmar: ["Se o número atende WhatsApp"],
    sugestao: { diagnostico: "Presença digital básica, sem anúncio detectado.", abordagem: "Começar pelo diagnóstico gratuito de anúncios." },
    agente: "Comercial", modelo: "simulado", gerado_em: "2026-12-16T12:00:00Z",
    ...extra,
  };
}

test("tela: sem sessão 401, papel sem permissão 403, lead inexistente 404; nada é criado", async () => {
  estado.user = null;
  assert.equal((await chamar(diagRoute.POST, reqTela({ lead_id: LEAD, acao: "pedir" }))).status, 401);
  assert.equal((await chamar(diagRoute.GET)).status, 401);
  estado.user = { id: "u-design", email: "d@lokat.test", user_metadata: {}, app_metadata: {} };
  estado.role = "designer";
  assert.equal((await chamar(diagRoute.POST, reqTela({ lead_id: LEAD, acao: "pedir" }))).status, 403);
  estado.role = "comercial";
  assert.equal((await chamar(diagRoute.POST, reqTela({ lead_id: "22222222-2222-4222-8222-222222222222", acao: "pedir" }))).status, 404);
  assert.equal((await chamar(diagRoute.POST, reqTela({ lead_id: "../../etc", acao: "pedir" }))).status, 400);
  assert.equal(arquivos.size, 0);
});

test("fluxo completo: pedir → ponte entrega → em análise → resultado → CRM no mesmo lead → concluído", async () => {
  const r = await chamar(diagRoute.POST, reqTela({ lead_id: LEAD, acao: "pedir" }));
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.criado, true);
  assert.equal(j.diagnostico.estado, "aguardando");

  // Repetir o pedido não cria outra tarefa.
  const r2 = await (await chamar(diagRoute.POST, reqTela({ lead_id: LEAD, acao: "pedir" }))).json();
  assert.equal(r2.criado, false);
  assert.equal([...arquivos.keys()].filter((k) => k.startsWith("diagnosticos/")).length, 1);

  // Ida: o Mac recebe o lead com o identificador e os dados disponíveis.
  const prox = await (await ponte({ acao: "diagnostico_proximo" })).json();
  assert.equal(prox.diagnostico.lead_id, LEAD);
  assert.equal(prox.diagnostico.tentativa, 1);
  assert.equal(prox.diagnostico.lead.empresa, "Academia Simulada");
  assert.equal(prox.diagnostico.lead.notas, "Site: https://academia-simulada.test");
  assert.equal((await listar())[0].estado, "em_analise");
  // Não entrega o mesmo pedido duas vezes.
  assert.equal((await (await ponte({ acao: "diagnostico_proximo" })).json()).diagnostico, null);

  // Processamento.
  assert.equal((await ponte({ acao: "diagnostico_status", diagnostico_id: prox.diagnostico.diagnostico_id, tentativa: 1, estado: "em_analise", etapa: "OpenBot analisando" })).status, 200);
  assert.equal((await listar())[0].etapa, "OpenBot analisando");

  // Retorno.
  const res = await ponte({ acao: "diagnostico_resultado", diagnostico_id: prox.diagnostico.diagnostico_id, tentativa: 1, resultado: resultadoOpenBot() });
  assert.equal(res.status, 200);
  const d = (await listar())[0];
  assert.equal(d.estado, "concluido");
  assert.equal(d.resultado.encontrado.length, 2);
  assert.ok(d.resultado.a_confirmar.some((x: string) => x.includes("Instagram") && x.includes("sem fonte")));
  assert.equal(estado.atividades.length, 1);
  assert.equal(estado.atividades[0].lead_id, LEAD);
  assert.equal(estado.atividades[0].type, "nota");
  assert.match(estado.atividades[0].description, /ENCONTRADO[\s\S]*PRECISA CONFIRMAR[\s\S]*SUGESTÃO DO AGENTE \(não é fato\)/);
  assert.match(estado.atividades[0].description, /nenhuma mensagem foi enviada/);
  assert.equal(estado.leads[0].next_action, PROXIMA_ACAO_REVISAR);
  assert.equal(estado.leads.length, 1, "nenhum lead novo");

  // Resultado repetido: ignorado, sem segunda atividade.
  const rep = await (await ponte({ acao: "diagnostico_resultado", diagnostico_id: prox.diagnostico.diagnostico_id, tentativa: 1, resultado: resultadoOpenBot() })).json();
  assert.equal(rep.ignorado, "resultado já recebido");
  assert.equal(estado.atividades.length, 1);

  // Concluído não aceita nova tentativa.
  assert.equal((await chamar(diagRoute.POST, reqTela({ lead_id: LEAD, acao: "tentar_novamente" }))).status, 409);
});

test("próxima ação definida pelo time nunca é sobrescrita", async () => {
  estado.leads[0].next_action = "Ligar na segunda (Gabriel)";
  await chamar(diagRoute.POST, reqTela({ lead_id: LEAD, acao: "pedir" }));
  const prox = await (await ponte({ acao: "diagnostico_proximo" })).json();
  await ponte({ acao: "diagnostico_resultado", diagnostico_id: prox.diagnostico.diagnostico_id, tentativa: 1, resultado: resultadoOpenBot() });
  assert.equal(estado.leads[0].next_action, "Ligar na segunda (Gabriel)");
  assert.equal(estado.atividades.length, 1);
});

test("falha do OpenBot: motivo visível, nova tentativa volta para a fila e retorno da tentativa antiga é recusado", async () => {
  await chamar(diagRoute.POST, reqTela({ lead_id: LEAD, acao: "pedir" }));
  const p1 = await (await ponte({ acao: "diagnostico_proximo" })).json();
  const id = p1.diagnostico.diagnostico_id;
  await ponte({ acao: "diagnostico_status", diagnostico_id: id, tentativa: 1, estado: "falhou", motivo: "OpenBot não respondeu em 20 min" });
  let d = (await listar())[0];
  assert.equal(d.estado, "falhou");
  assert.equal(d.motivo, "OpenBot não respondeu em 20 min");

  // Pedir de novo (sem ser "tentar") não muda nada.
  assert.equal((await (await chamar(diagRoute.POST, reqTela({ lead_id: LEAD, acao: "pedir" }))).json()).diagnostico.estado, "falhou");

  const t = await (await chamar(diagRoute.POST, reqTela({ lead_id: LEAD, acao: "tentar_novamente" }))).json();
  assert.equal(t.diagnostico.estado, "aguardando");
  assert.equal(t.diagnostico.tentativa, 2);

  // O resultado atrasado da tentativa 1 não vale.
  const atrasado = await ponte({ acao: "diagnostico_resultado", diagnostico_id: id, tentativa: 1, resultado: resultadoOpenBot() });
  assert.equal(atrasado.status, 409);
  assert.equal(estado.atividades.length, 0);

  const p2 = await (await ponte({ acao: "diagnostico_proximo" })).json();
  assert.equal(p2.diagnostico.tentativa, 2);
  assert.equal((await ponte({ acao: "diagnostico_resultado", diagnostico_id: id, tentativa: 2, resultado: resultadoOpenBot() })).status, 200);
  d = (await listar())[0];
  assert.equal(d.estado, "concluido");
  assert.equal(estado.atividades.length, 1);
  assert.equal(arquivos.size, 1, "um registro só para o lead");
});

test("resultado inválido não finge sucesso: falhou com motivo e nada no CRM", async () => {
  await chamar(diagRoute.POST, reqTela({ lead_id: LEAD, acao: "pedir" }));
  const p = await (await ponte({ acao: "diagnostico_proximo" })).json();
  const r = await ponte({ acao: "diagnostico_resultado", diagnostico_id: p.diagnostico.diagnostico_id, tentativa: 1, resultado: { encontrado: [], a_confirmar: [], sugestao: { diagnostico: "x" } } });
  assert.equal(r.status, 400);
  const d = (await listar())[0];
  assert.equal(d.estado, "falhou");
  assert.match(d.motivo, /recusado/);
  assert.equal(estado.atividades.length, 0);
});

test("CRM fora do ar: análise guardada, falhou com motivo; nova tentativa grava sem chamar o OpenBot de novo", async () => {
  await chamar(diagRoute.POST, reqTela({ lead_id: LEAD, acao: "pedir" }));
  const p = await (await ponte({ acao: "diagnostico_proximo" })).json();
  estado.falharAtividade = true;
  const r = await ponte({ acao: "diagnostico_resultado", diagnostico_id: p.diagnostico.diagnostico_id, tentativa: 1, resultado: resultadoOpenBot() });
  assert.equal(r.status, 502);
  let d = (await listar())[0];
  assert.equal(d.estado, "falhou");
  assert.match(d.motivo, /não gravado no CRM/);
  assert.ok(d.resultado);

  estado.falharAtividade = false;
  const t = await (await chamar(diagRoute.POST, reqTela({ lead_id: LEAD, acao: "tentar_novamente" }))).json();
  assert.equal(t.diagnostico.estado, "concluido");
  assert.equal(t.diagnostico.tentativa, 1, "não refez a análise");
  assert.equal((await (await ponte({ acao: "diagnostico_proximo" })).json()).diagnostico, null);
  d = (await listar())[0];
  assert.equal(d.crm.atividade_id, "atv-1");
  assert.equal(estado.atividades.length, 1);
});

test("prazos: aguardando 24 h ou em análise 60 min sem notícia vira falha com motivo", async () => {
  await chamar(diagRoute.POST, reqTela({ lead_id: LEAD, acao: "pedir" }));
  const chave = [...arquivos.keys()][0];
  const reg = JSON.parse(arquivos.get(chave)!);
  arquivos.set(chave, JSON.stringify({ ...reg, estado: "em_analise", atualizado_em: new Date(Date.now() - 61 * 60_000).toISOString() }));
  let d = (await listar())[0];
  assert.equal(d.estado, "falhou");
  assert.match(d.motivo, /60 min/);
  // A ponte grava a falha e não entrega nada.
  assert.equal((await (await ponte({ acao: "diagnostico_proximo" })).json()).diagnostico, null);
  assert.equal(JSON.parse(arquivos.get(chave)!).estado, "falhou");

  arquivos.set(chave, JSON.stringify({ ...reg, estado: "aguardando", atualizado_em: new Date(Date.now() - 25 * 3600_000).toISOString() }));
  d = (await listar())[0];
  assert.equal(d.estado, "falhou");
  assert.match(d.motivo, /24 h/);
});

test("ponte de diagnóstico exige a mesma assinatura HMAC", async () => {
  assert.equal((await ponte({ acao: "diagnostico_proximo" }, "segredo-errado")).status, 401);
  delete process.env.LOKAT_PROSPECCAO_PONTE_SECRET;
  assert.equal((await ponte({ acao: "diagnostico_proximo" })).status, 401);
});

test("inclusão no CRM com pedir_diagnostico enfileira só os leads novos, uma vez cada", async () => {
  // Resultado de busca publicado pelo Mac (importar), com uma empresa nova e uma já no CRM.
  const empresa = (i: number, tel: string) => ({
    nome: `Empresa Simulada ${i}`, categoria: "Academia", telefone: tel, telefone_digitos: tel.replace(/\D/g, ""), whatsapp: null,
    email: null, emails: [], site: "https://empresa-simulada.test", endereco: "Rua Teste, Floriano - PI", nota_google: 4.6, avaliacoes: 12,
    redes: { instagram: "https://instagram.com/empresa_simulada" }, sinais: null, google_maps: `https://www.google.com/maps/place/?q=place_id:p${i}`, place_id: `p${i}`,
  });
  const resultado = {
    versao: 1, pedido_id: "lokat-floriano-pi-diag-0001", autorizado_por: "teste", origem: "lokat-os", busca: { termos: ["academia"], local: "Floriano, Piauí, Brasil" },
    motor: { nome: "google-maps-scraper-kit" }, iniciado_em: "2026-12-16T10:00:00Z", concluido_em: "2026-12-16T10:01:00Z",
    resumo: { empresas: 2 }, empresas: [empresa(1, "(89) 9 9900-0099"), empresa(2, "(89) 9 9900-0001")], crm: { payloads: [], envio: { enviado: false } },
  };
  assert.equal((await ponte({ acao: "importar", resultado })).status, 200);
  const det = JSON.parse(arquivos.get("resultados/lokat-floriano-pi-diag-0001.json")!);
  const chaves = det.empresas.map((e: { chave: string }) => e.chave);

  const corpo = { chaves, confirmar: true, pedir_diagnostico: true };
  const r = await (await chamar(crmRoute.POST, new Request("http://x", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(corpo) }), { params: Promise.resolve({ id: "lokat-floriano-pi-diag-0001" }) })).json();
  assert.equal(r.resumo.criados, 1);
  assert.equal(r.resumo.duplicados, 1);
  assert.equal(r.diagnosticos.pedidos, 1);
  const diags = await listar();
  assert.equal(diags.length, 1);
  assert.equal(diags[0].lead.site, "https://empresa-simulada.test/");
  assert.equal(diags[0].lead.instagram, "https://instagram.com/empresa_simulada");

  // Repetir a mesma inclusão não cria lead nem tarefa.
  const r2 = await (await chamar(crmRoute.POST, new Request("http://x", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(corpo) }), { params: Promise.resolve({ id: "lokat-floriano-pi-diag-0001" }) })).json();
  assert.equal(r2.resumo.criados, 0);
  assert.equal(r2.diagnosticos.pedidos, 0);
  assert.equal((await listar()).length, 1);
  assert.equal(estado.leads.length, 2);
});

test("saneamento: link perigoso como fonte não conta como encontrado", () => {
  const v = sanearResultadoDiagnostico(resultadoOpenBot({ encontrado: [{ fato: "x", fonte: "javascript:alert(1)" }] }));
  assert.ok(v.ok);
  if (v.ok) {
    assert.equal(v.resultado.encontrado.length, 0);
    assert.ok(v.resultado.a_confirmar.includes("x (sem fonte verificável)"));
  }
});
