/**
 * Executar com:
 * node --experimental-test-module-mocks --import ./.tmp/preload-ts-loader.mjs --test src/app/api/commercial-leads/ingest/__tests__/route.behavioral.test.ts
 *
 * MISSÃO: INTEGRAÇÃO COMERCIAL AUTÔNOMA LOKAT — prova o primeiro contrato
 * real entre uma fonte externa (scraper/OpenBot) e o CRM comercial real
 * (`commercial_leads`). Isolamento: secret obrigatório (nunca aberto por
 * omissão, diferente do webhook do Typebot); validação mínima; dedup por
 * telefone e por e-mail (nunca cria duas linhas pra mesma empresa já
 * conhecida); nunca mistura com launch_waitlist.
 */
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";

const SECRET = "test-secret-123";

function req(body: unknown, headers: Record<string, string> = { "x-lokat-webhook-secret": SECRET }): Request {
  return new Request("http://x/api/commercial-leads/ingest", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

async function loadRouteWith(t: TestContext, opts: {
  secretEnv?: string | undefined;
  byPhone?: { id: string } | null;
  byPhoneError?: unknown;
  byEmail?: { id: string } | null;
  insertResult?: { data: { id: string } | null; error: unknown };
}) {
  const insertCalls: Record<string, unknown>[] = [];
  const selectCalls: Array<{ col: string; val: string }> = [];
  process.env.LOKAT_PROSPECCAO_WEBHOOK_SECRET = opts.secretEnv;
  t.after(() => { delete process.env.LOKAT_PROSPECCAO_WEBHOOK_SECRET; });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (t.mock.module as any)("@/lib/supabase/server", {
    exports: {
      hasSupabaseServiceRoleKey: () => true,
      createRequiredSupabaseAdminClient: () => ({
        from: (table: string) => {
          if (table !== "commercial_leads") throw new Error(`tabela inesperada: ${table}`);
          return {
            select: () => ({
              eq: (col: string, val: string) => {
                selectCalls.push({ col, val });
                return {
                  maybeSingle: () => {
                    if (col === "contact_phone") return Promise.resolve({ data: opts.byPhone ?? null, error: opts.byPhoneError ?? null });
                    if (col === "contact_email") return Promise.resolve({ data: opts.byEmail ?? null, error: null });
                    return Promise.resolve({ data: null, error: null });
                  },
                };
              },
            }),
            insert: (payload: Record<string, unknown>) => {
              insertCalls.push(payload);
              return { select: () => ({ single: () => Promise.resolve(opts.insertResult ?? { data: { id: "lead-1" }, error: null }) }) };
            },
          };
        },
      }),
    },
  });
  const mod = await import(`../route.ts?t=${Date.now()}-${Math.random()}`);
  return { POST: mod.POST, insertCalls, selectCalls };
}

test("ingest: sem LOKAT_PROSPECCAO_WEBHOOK_SECRET configurado -- rota fechada (401), nunca aberta por omissão", async (t) => {
  const { POST, insertCalls } = await loadRouteWith(t, { secretEnv: undefined });
  const res = await POST(req({ company_name: "Padaria X", phone: "11999999999" }));
  assert.equal(res.status, 401);
  assert.equal(insertCalls.length, 0);
});

test("ingest: secret errado -- 401, nunca cria lead", async (t) => {
  const { POST, insertCalls } = await loadRouteWith(t, { secretEnv: SECRET });
  const res = await POST(req({ company_name: "Padaria X", phone: "11999999999" }, { "x-lokat-webhook-secret": "errado" }));
  assert.equal(res.status, 401);
  assert.equal(insertCalls.length, 0);
});

test("ingest: sem company_name -- 400 validation_error", async (t) => {
  const { POST } = await loadRouteWith(t, { secretEnv: SECRET });
  const res = await POST(req({ phone: "11999999999" }));
  const body = await res.json();
  assert.equal(res.status, 400);
  assert.equal(body.error, "validation_error");
});

test("ingest: sem phone nem email -- 400 validation_error, nunca cria lead sem contato", async (t) => {
  const { POST, insertCalls } = await loadRouteWith(t, { secretEnv: SECRET });
  const res = await POST(req({ company_name: "Padaria X" }));
  assert.equal(res.status, 400);
  assert.equal(insertCalls.length, 0);
});

test("ingest: telefone já existe em commercial_leads -- duplicate:true, nunca cria uma segunda linha", async (t) => {
  const { POST, insertCalls } = await loadRouteWith(t, { secretEnv: SECRET, byPhone: { id: "lead-existente" } });
  const res = await POST(req({ company_name: "Padaria X", phone: "(11) 99999-9999" }));
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.duplicate, true);
  assert.equal(body.lead_id, "lead-existente");
  assert.equal(insertCalls.length, 0);
});

test("ingest: telefone com formatação diferente da já salva -- ainda assim dedup (dígitos puros)", async (t) => {
  const { POST, selectCalls } = await loadRouteWith(t, { secretEnv: SECRET, byPhone: { id: "lead-existente" } });
  const res = await POST(req({ company_name: "Padaria X", phone: "(11) 99999-9999" }));
  const body = await res.json();
  assert.equal(body.duplicate, true);
  assert.equal(selectCalls.find((c) => c.col === "contact_phone")?.val, "11999999999");
});

test("ingest: erro de banco na checagem de duplicidade -- 500, nunca segue como se não houvesse duplicata", async (t) => {
  const { POST, insertCalls } = await loadRouteWith(t, { secretEnv: SECRET, byPhoneError: { code: "XX000", message: "db down" } });
  const res = await POST(req({ company_name: "Padaria X", phone: "11999999999" }));
  assert.equal(res.status, 500);
  assert.equal(insertCalls.length, 0);
});

test("ingest: sucesso -- cria em commercial_leads com pipeline_stage=novo_lead e origin default google_maps_scraper", async (t) => {
  const { POST, insertCalls } = await loadRouteWith(t, { secretEnv: SECRET });
  const res = await POST(req({
    company_name: "Padaria X", phone: "11999999999", category: "padaria",
    address: "Rua A, 123", rating: "4.5", instagram: "@padariax",
  }));
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.ok, true);
  assert.equal(body.duplicate, false);
  const insert = insertCalls[0];
  assert.equal(insert.company_name, "Padaria X");
  assert.equal(insert.contact_phone, "11999999999");
  assert.equal(insert.origin, "google_maps_scraper");
  assert.equal(insert.pipeline_stage, "novo_lead");
  assert.match(insert.notes as string, /padaria/i);
  assert.match(insert.notes as string, /padariax/i);
});

test("ingest: origin explícito no payload sobrescreve o default (ex.: lead vindo do OpenBot, não do scraper)", async (t) => {
  const { POST, insertCalls } = await loadRouteWith(t, { secretEnv: SECRET });
  await POST(req({ company_name: "Padaria X", email: "contato@padariax.com", origin: "openbot_prospeccao" }));
  assert.equal(insertCalls[0].origin, "openbot_prospeccao");
});

test("ingest: erro ao inserir -- 500, nunca finge sucesso", async (t) => {
  const { POST } = await loadRouteWith(t, { secretEnv: SECRET, insertResult: { data: null, error: { code: "XX000", message: "db down" } } });
  const res = await POST(req({ company_name: "Padaria X", phone: "11999999999" }));
  const body = await res.json();
  assert.equal(res.status, 500);
  assert.equal(body.ok, false);
});
