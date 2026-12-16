// node --test scripts/prospeccao/__tests__/
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { assinar, validarPedido, verificarAssinatura } from "../lib/pedido.mjs";
import { argumentosScrape, lerProgresso } from "../lib/kit.mjs";
import { celularBR, montarResultado, normalizarEmpresa, payloadIngestao } from "../lib/normalizar.mjs";
import { enviarAoCrm } from "../lib/envio.mjs";
import { pastas, lerStatus } from "../lib/estado.mjs";
import { executarPedido } from "../adaptador.mjs";
import { cabecalhosAssinados, rodadaDaPonte, urlDaPonte } from "../lib/ponte.mjs";
import { createHmac } from "node:crypto";

const SEGREDO = "teste-segredo-do-pedido";
const AGORA = 1_800_000_000;

function corpoPedido(extra = {}) {
  return {
    versao: 1,
    pedido_id: "teste-0001",
    origem: "lokat-os",
    autorizado_por: "caio",
    finalidade: "prospeccao_comercial",
    busca: { termos: ["padaria"], local: "Pinheiros, São Paulo, SP", profundidade: 1 },
    destino: { enviar_ao_crm: true },
    ...extra,
  };
}

function envelope(corpo = corpoPedido(), ts = AGORA) {
  return assinar(SEGREDO, JSON.stringify(corpo), ts);
}

// Linha no formato real devolvido pelo kit (amostra de 2026-12-15).
const LINHA_KIT = {
  title: "Padaria Galeria dos Pães",
  phone: "(11) 3064-5900",
  emails: "galeria@galeriadospaes.com.br",
  website: "http://galeriadospaes.com.br/",
  category: "Padaria",
  address: "R. Estados Unidos, 1645 - Jardim America, São Paulo - SP",
  review_rating: "4.4",
  review_count: "21722",
  link: "https://www.google.com/maps/place/x",
  place_id: "ChIJ123",
  latitude: "-23.57",
  longitude: "-46.67",
  instagram: "https://www.instagram.com/galeriadospaes",
  facebook: "", linkedin: "", tiktok: "", youtube: "", x: "",
  fb_pixel: "no", google_ads_tag: "yes", analytics: "yes", bing_ads: "no",
  linkedin_insight: "no", tiktok_pixel: "no", cms: "wordpress", mobile_friendly: "yes",
  intent_score: 40,
};

// ── pedido ──
test("pedido assinado e válido é aceito", () => {
  const v = validarPedido(envelope(), SEGREDO, AGORA + 10);
  assert.equal(v.ok, true, v.motivo);
  assert.equal(v.pedido.busca.analisar_sites, true);
  assert.equal(v.pedido.destino.enviar_ao_crm, true);
});

test("corpo alterado depois de assinado é recusado", () => {
  const e = envelope();
  e.corpo = e.corpo.replace("padaria", "farmacia");
  assert.match(validarPedido(e, SEGREDO, AGORA).motivo, /assinatura não confere/);
});

test("segredo errado, sem segredo e assinatura mal formada são recusados", () => {
  assert.equal(validarPedido(envelope(), "outro", AGORA).ok, false);
  assert.equal(verificarAssinatura("", envelope()).ok, false);
  assert.equal(validarPedido({ ...envelope(), assinatura: "zz" }, SEGREDO, AGORA).ok, false);
});

test("pedido com mais de 24 h ou expirado é recusado", () => {
  assert.match(validarPedido(envelope(), SEGREDO, AGORA + 25 * 3600).motivo, /24 h/);
  const exp = envelope(corpoPedido({ expira_em: new Date((AGORA - 60) * 1000).toISOString() }));
  assert.match(validarPedido(exp, SEGREDO, AGORA).motivo, /expirado/);
});

test("limites de uso: termos, profundidade, grade sem local, finalidade", () => {
  const casos = [
    [{ busca: { termos: ["a", "b", "c", "d", "e", "f"], local: "X" } }, /termos/],
    [{ busca: { termos: ["a"], local: "X", profundidade: 6 } }, /profundidade/],
    [{ busca: { termos: ["a"], lat: -23.5, lon: -46.6, grade: 2 } }, /grade exige/],
    [{ busca: { termos: ["a"] } }, /local/],
    [{ finalidade: "marketing" }, /finalidade/],
    [{ autorizado_por: "" }, /autorizado_por/],
  ];
  for (const [extra, motivo] of casos) {
    assert.match(validarPedido(envelope(corpoPedido(extra)), SEGREDO, AGORA).motivo, motivo);
  }
});

// ── kit ──
test("argumentos do scrape.py seguem o pedido", () => {
  const { pedido } = validarPedido(envelope(corpoPedido({
    busca: { termos: ["padaria", "confeitaria"], local: "Recife, PE", grade: 2, profundidade: 3 },
  })), SEGREDO, AGORA);
  const a = argumentosScrape(pedido.busca, "/tmp/x.json");
  assert.equal(a[0], "padaria");
  assert.deepEqual(a.slice(a.indexOf("--keyword"), a.indexOf("--keyword") + 2), ["--keyword", "confeitaria"]);
  assert.ok(a.includes("--tech"));
  assert.equal(a[a.indexOf("--grid") + 1], "2");
  assert.equal(a[a.indexOf("--city") + 1], "Recife, PE");
  assert.equal(a[a.indexOf("--out") + 1], "/tmp/x.json");
});

test("sem analisar sites não pede e-mail, redes nem pixel", () => {
  const { pedido } = validarPedido(envelope(corpoPedido({
    busca: { termos: ["padaria"], lat: -23.5, lon: -46.6, analisar_sites: false },
  })), SEGREDO, AGORA);
  const a = argumentosScrape(pedido.busca, "/tmp/x.json");
  assert.ok(a.includes("--no-email") && a.includes("--no-socials") && !a.includes("--tech"));
  assert.deepEqual(a.slice(0, 3), ["padaria", "-23.5", "-46.6"]);
});

test("progresso real do scrape.py vira etapa e percentual", () => {
  assert.deepEqual(lerProgresso("  status: working    (attempt 2, keyword 1/1, 0 places, 0%)"),
    { etapa: "coletando no Google Maps", percentual: 0, empresas: 0, detalhe: "termo 1 de 1" });
  assert.equal(lerProgresso("status: working    (attempt 42, keyword 2/2, 20 places, 50%)").percentual, 53);
  assert.equal(lerProgresso("  emails: 15/15 checked").percentual, 80);
  assert.equal(lerProgresso("tech: 7/14 checked").percentual, 95);
  assert.equal(lerProgresso("✓ Done — 20 businesses (fields: title)").empresas, 20);
  assert.equal(lerProgresso("texto qualquer"), null);
});

// ── normalização ──
test("linha do kit vira empresa normalizada", () => {
  const e = normalizarEmpresa(LINHA_KIT);
  assert.equal(e.nome, "Padaria Galeria dos Pães");
  assert.equal(e.telefone_digitos, "1130645900");
  assert.equal(e.whatsapp, null); // fixo
  assert.equal(e.nota_google, 4.4);
  assert.equal(e.avaliacoes, 21722);
  assert.deepEqual(e.redes, { instagram: "https://www.instagram.com/galeriadospaes" });
  assert.equal(e.sinais.google_ads, true);
  assert.equal(e.sinais.meta_pixel, false);
  assert.equal(e.place_id, "ChIJ123");
});

test("celular BR gera WhatsApp; fixo e estrangeiro não", () => {
  assert.equal(celularBR("(11) 99492-6112"), "5511994926112");
  assert.equal(celularBR("+55 81 98765-4321"), "5581987654321");
  assert.equal(celularBR("(11) 3154-5207"), null);
  assert.equal(celularBR("+1 512-555-0101"), null);
});

test("payload de ingestão usa as chaves do contrato e exige contato", () => {
  const p = payloadIngestao(normalizarEmpresa(LINHA_KIT));
  assert.equal(p.company_name, "Padaria Galeria dos Pães");
  assert.equal(p.phone, "(11) 3064-5900");
  assert.equal(p.email, "galeria@galeriadospaes.com.br");
  assert.equal(p.rating, "4.4");
  assert.equal(p.origin, "google_maps_scraper");
  assert.equal(p.google_ads, "sim");
  assert.equal(payloadIngestao(normalizarEmpresa({ title: "Sem Contato" })), null);
});

test("resultado remove repetidas e resume", () => {
  const { pedido } = validarPedido(envelope(), SEGREDO, AGORA);
  const r = montarResultado({
    pedido,
    linhas: [LINHA_KIT, { ...LINHA_KIT }, { title: "Outra", phone: "(11) 99999-0000" }, { title: "" }],
    motor: { nome: "kit" }, inicio: "a", fim: "b",
  });
  assert.equal(r.resumo.empresas, 2);
  assert.equal(r.resumo.com_whatsapp, 1);
  assert.equal(r.resumo.anunciam, 1);
  assert.equal(r.crm.payloads.length, 2);
});

// ── envio ──
test("envio exige https fora de localhost e para no 401", async () => {
  await assert.rejects(enviarAoCrm([], { url: "http://lokat.com.br", segredo: "x" }), /https/);
  let chamadas = 0;
  const r = await enviarAoCrm([{ company_name: "A" }, { company_name: "B" }], {
    url: "http://localhost:3000", segredo: "x", pausaMs: 0,
    fetchImpl: async () => { chamadas += 1; return new Response(JSON.stringify({ ok: false, error: "unauthorized" }), { status: 401 }); },
  });
  assert.equal(chamadas, 1);
  assert.match(r.interrompido, /401/);
  assert.equal(r.criados, 0);
});

// ── fluxo completo (kit e CRM simulados) ──
function ambiente() {
  const base = mkdtempSync(join(tmpdir(), "lkt-prosp-"));
  const p = pastas(base);
  const env = {
    LOKAT_PROSPECCAO_PEDIDO_SECRET: SEGREDO,
    LOKAT_PROSPECCAO_WEBHOOK_SECRET: "segredo-crm",
    LOKAT_OS_URL: "http://localhost:3000",
  };
  const kit = { ok: true, dir: base, scrape: "scrape.py", engine: "engine.py", commit: "teste", porta: 1 };
  const progresso = [];
  const rodarScrape = async (_kit, args, { onProgresso }) => {
    onProgresso({ etapa: "coletando no Google Maps", percentual: 35, empresas: 1 });
    progresso.push(lerStatus(p, "teste-0001"));
    writeFileSync(args[args.indexOf("--out") + 1], JSON.stringify([LINHA_KIT]));
    return { codigo: 0, saida: "" };
  };
  // CRM simulado: mesmo comportamento do contrato §3 (dedup por telefone)
  const crm = new Map();
  const fetchImpl = async (url, init) => {
    assert.equal(new URL(url).pathname, "/api/commercial-leads/ingest");
    if (init.headers["x-lokat-webhook-secret"] !== "segredo-crm") {
      return new Response(JSON.stringify({ ok: false, error: "unauthorized" }), { status: 401 });
    }
    const corpo = JSON.parse(init.body);
    const tel = corpo.phone.replace(/\D/g, "");
    if (crm.has(tel)) return Response.json({ ok: true, lead_id: crm.get(tel), duplicate: true, matched_by: "phone" });
    crm.set(tel, `lead-${crm.size + 1}`);
    return Response.json({ ok: true, lead_id: crm.get(tel), duplicate: false });
  };
  return { p, env, kit, rodarScrape, fetchImpl, crm, progresso };
}

test("pedido executa, grava progresso e resultado, e só envia com --enviar", async () => {
  const a = ambiente();
  const r = await executarPedido(envelope(corpoPedido(), Math.floor(Date.now() / 1000)), {
    pastas: a.p, env: a.env, kit: a.kit, rodarScrape: a.rodarScrape, fetchImpl: a.fetchImpl, pausaMs: 0, enviar: false,
  });
  assert.equal(r.ok, true, r.motivo);
  assert.equal(r.crm.enviado, false);
  assert.match(r.crm.motivo, /--enviar/);
  assert.equal(a.crm.size, 0);
  assert.equal(a.progresso[0].estado, "executando");
  assert.equal(a.progresso[0].percentual, 35);
  const final = lerStatus(a.p, "teste-0001");
  assert.equal(final.estado, "concluido");
  assert.equal(final.percentual, 100);
  assert.ok(existsSync(r.resultado));
  assert.equal(JSON.parse(readFileSync(r.resultado, "utf8")).empresas[0].nome, "Padaria Galeria dos Pães");
});

test("com --enviar e pedido autorizando, cria o lead; reenvio do mesmo pedido é recusado", async () => {
  const a = ambiente();
  const opts = { pastas: a.p, env: a.env, kit: a.kit, rodarScrape: a.rodarScrape, fetchImpl: a.fetchImpl, pausaMs: 0, enviar: true };
  const env1 = envelope(corpoPedido(), Math.floor(Date.now() / 1000));
  const r = await executarPedido(env1, opts);
  assert.equal(r.ok, true, r.motivo);
  assert.equal(r.crm.criados, 1);
  assert.equal(a.crm.size, 1);

  const de_novo = await executarPedido(env1, opts);
  assert.equal(de_novo.estado, "recusado");
  assert.match(de_novo.motivo, /já executado/);
  assert.equal(a.crm.size, 1);
});

test("pedido que não autoriza CRM nunca envia, mesmo com --enviar", async () => {
  const a = ambiente();
  const r = await executarPedido(envelope(corpoPedido({ destino: { enviar_ao_crm: false } }), Math.floor(Date.now() / 1000)), {
    pastas: a.p, env: a.env, kit: a.kit, rodarScrape: a.rodarScrape, fetchImpl: a.fetchImpl, pausaMs: 0, enviar: true,
  });
  assert.equal(r.ok, true);
  assert.equal(a.crm.size, 0);
  assert.match(r.crm.motivo, /não pediu/);
});

test("falha do scrape.py vira estado falhou, nunca sucesso", async () => {
  const a = ambiente();
  const r = await executarPedido(envelope(corpoPedido(), Math.floor(Date.now() / 1000)), {
    pastas: a.p, env: a.env, kit: a.kit, enviar: true,
    rodarScrape: async () => ({ codigo: 1, saida: "Engine not running" }),
  });
  assert.equal(r.estado, "falhou");
  assert.equal(lerStatus(a.p, "teste-0001").estado, "falhou");
});

test("limite diário recusa novos pedidos", async () => {
  const a = ambiente();
  a.env.LOKAT_PROSPECCAO_PEDIDOS_DIA = "1";
  const opts = { pastas: a.p, env: a.env, kit: a.kit, rodarScrape: a.rodarScrape, enviar: false };
  const agora = Math.floor(Date.now() / 1000);
  assert.equal((await executarPedido(envelope(corpoPedido(), agora), opts)).ok, true);
  const r2 = await executarPedido(envelope(corpoPedido({ pedido_id: "teste-0002" }), agora), opts);
  assert.match(r2.motivo, /limite de 1/);
});

test("pedido sem assinatura válida não toca no kit", async () => {
  const a = ambiente();
  let rodou = false;
  const r = await executarPedido({ ...envelope(), assinatura: "0".repeat(64) }, {
    pastas: a.p, env: a.env, kit: a.kit, rodarScrape: async () => { rodou = true; return { codigo: 0 }; },
  });
  assert.equal(r.estado, "recusado");
  assert.equal(rodou, false);
});

// ── ponte com o site (PROSPECCAO.md §10) ──
function siteFalso(fila) {
  const chamadas = [];
  const fetchImpl = async (url, init) => {
    assert.equal(new URL(url).pathname, "/api/prospeccao/ponte");
    const ts = init.headers["x-lokat-timestamp"];
    const esperada = createHmac("sha256", "segredo-ponte").update(`${ts}.${init.body}`).digest("hex");
    if (init.headers["x-lokat-assinatura"] !== esperada) return new Response(JSON.stringify({ ok: false, error: "não autorizado" }), { status: 401 });
    const corpo = JSON.parse(init.body);
    chamadas.push(corpo);
    if (corpo.acao === "proximo") return Response.json({ ok: true, pedido: fila.shift() ?? null });
    return Response.json({ ok: true });
  };
  return { fetchImpl, chamadas };
}

test("ponte: URL exige https fora de localhost", () => {
  assert.throws(() => urlDaPonte("http://www.lokat.com.br"), /https/);
  assert.equal(urlDaPonte("https://www.lokat.com.br"), "https://www.lokat.com.br/api/prospeccao/ponte");
  assert.equal(urlDaPonte("http://127.0.0.1:3000"), "http://127.0.0.1:3000/api/prospeccao/ponte");
  assert.throws(() => cabecalhosAssinados("", "{}"), /PONTE_SECRET/);
});

test("ponte: rodada executa o pedido do site, manda progresso e resultado, e nunca grava no CRM", async () => {
  const a = ambiente();
  const site = siteFalso([envelope(corpoPedido(), Math.floor(Date.now() / 1000))]);
  const r = await rodadaDaPonte({
    conexao: { url: "http://127.0.0.1:3000/api/prospeccao/ponte", segredo: "segredo-ponte", fetchImpl: site.fetchImpl },
    executar: (env, o) => executarPedido(env, { pastas: a.p, env: a.env, kit: a.kit, rodarScrape: a.rodarScrape, fetchImpl: a.fetchImpl, pausaMs: 0, ...o }),
    lerResultado: (arq) => JSON.parse(readFileSync(arq, "utf8")),
    intervaloStatusMs: 0,
  });
  assert.equal(r.pedido, "teste-0001");
  assert.equal(r.resultado.ok, true, r.resultado.motivo);
  assert.equal(a.crm.size, 0, "mesmo com enviar_ao_crm no pedido, a ponte não grava no CRM");
  const acoes = site.chamadas.map((c) => c.acao);
  assert.equal(acoes[0], "proximo");
  assert.ok(acoes.includes("status"));
  assert.equal(acoes.at(-1), "resultado");
  const status = site.chamadas.filter((c) => c.acao === "status").map((c) => c.status.percentual);
  assert.ok(status.includes(35), "progresso do kit chega ao site");
  const res = site.chamadas.at(-1);
  assert.equal(res.pedido_id, "teste-0001");
  assert.equal(res.resultado.empresas[0].nome, "Padaria Galeria dos Pães");
});

test("ponte: fila vazia não executa nada; pedido com assinatura errada vira recusado no site", async () => {
  const a = ambiente();
  let rodou = false;
  const executar = (env, o) => executarPedido(env, { pastas: a.p, env: a.env, kit: a.kit, rodarScrape: async () => { rodou = true; return { codigo: 0 }; }, ...o });
  const vazio = siteFalso([]);
  const r0 = await rodadaDaPonte({ conexao: { url: "http://127.0.0.1:3000/api/prospeccao/ponte", segredo: "segredo-ponte", fetchImpl: vazio.fetchImpl }, executar, lerResultado: () => null });
  assert.equal(r0.pedido, null);

  const falso = assinar("outro-segredo", JSON.stringify(corpoPedido({ pedido_id: "teste-forjado" })), Math.floor(Date.now() / 1000));
  const site = siteFalso([falso]);
  const r = await rodadaDaPonte({ conexao: { url: "http://127.0.0.1:3000/api/prospeccao/ponte", segredo: "segredo-ponte", fetchImpl: site.fetchImpl }, executar, lerResultado: () => null });
  assert.equal(rodou, false);
  assert.equal(r.resultado.estado, "recusado");
  const fim = site.chamadas.at(-1);
  assert.equal(fim.acao, "status");
  assert.equal(fim.pedido_id, "teste-forjado");
  assert.equal(fim.status.estado, "recusado");
});

test("ponte: segredo errado no Mac para com 401", async () => {
  const site = siteFalso([]);
  await assert.rejects(
    rodadaDaPonte({ conexao: { url: "http://127.0.0.1:3000/api/prospeccao/ponte", segredo: "errado", fetchImpl: site.fetchImpl }, executar: async () => ({}), lerResultado: () => null }),
    (e) => e.status === 401,
  );
});
