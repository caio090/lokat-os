#!/usr/bin/env node
// Leitura das campanhas da Meta Ads (grátis, pela API da própria Meta) e
// diagnóstico de furos. Não faz parte do site. Só LÊ: não pausa, não edita,
// não cria nada na conta de anúncios.
//
// Configurar (uma vez a cada ~60 dias):
// 1. developers.facebook.com/tools/explorer → app deste projeto (META_APP_ID)
//    → "Gerar token de acesso" com a permissão: ads_read
//    (o Caio é admin do app, então não precisa de App Review).
// 2. Cole no .env.local:   META_ADS_USER_TOKEN=<token>
// 3. Rode:  node scripts/meta/campanhas.mjs --configurar          (lista as contas)
//           node scripts/meta/campanhas.mjs --configurar --conta act_123   (grava)
//    Grava META_ADS_TOKEN (longa duração) e META_AD_ACCOUNT_ID; apaga o token curto.
//
// Usar:
//   node scripts/meta/campanhas.mjs                 últimos 7 dias × 7 anteriores
//   node scripts/meta/campanhas.mjs --dias 14
//   node scripts/meta/campanhas.mjs --conta act_456 (conta de cliente, se tiver acesso)
//   node scripts/meta/campanhas.mjs --cpa 15        custo por resultado alvo (R$)
//   node scripts/meta/campanhas.mjs --saida <pasta> onde gravar o relatório .md
//
// Padrão da saída: ~/OpenBot/Shared/Data/trafego/<conta>-<data>.md (fora do repositório:
// dado de campanha é interno). Nunca imprime tokens.

import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const ENV = join(RAIZ, ".env.local");

function lerEnv() {
  if (!existsSync(ENV)) throw new Error(".env.local não encontrado na raiz do projeto.");
  const env = {};
  for (const linha of readFileSync(ENV, "utf8").split(/\r?\n/)) {
    const m = linha.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  return env;
}

function gravarEnv(valores, remover = []) {
  let linhas = readFileSync(ENV, "utf8").split(/\r?\n/);
  linhas = linhas.filter((l) => !remover.some((k) => l.startsWith(`${k}=`)));
  for (const [k, v] of Object.entries(valores)) {
    const i = linhas.findIndex((l) => l.startsWith(`${k}=`));
    if (i >= 0) linhas[i] = `${k}=${v}`;
    else linhas.push(`${k}=${v}`);
  }
  writeFileSync(ENV, linhas.join("\n").replace(/\n*$/, "\n"));
}

const arg = (nome) => {
  const i = process.argv.indexOf(nome);
  return i >= 0 ? process.argv[i + 1] : undefined;
};

const env = lerEnv();
const VERSAO = env.META_API_VERSION || "v21.0";

async function graph(caminho, params = {}, token) {
  const url = new URL(caminho.startsWith("http") ? caminho : `https://graph.facebook.com/${VERSAO}/${caminho}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, typeof v === "string" ? v : JSON.stringify(v));
  if (token) url.searchParams.set("access_token", token);
  const r = await fetch(url);
  const j = await r.json();
  if (j.error) throw new Error(`Meta: ${j.error.message}`);
  return j;
}

async function todas(caminho, params, token) {
  const itens = [];
  let pagina = await graph(caminho, params, token);
  itens.push(...(pagina.data ?? []));
  while (pagina.paging?.next) {
    pagina = await graph(pagina.paging.next);
    itens.push(...(pagina.data ?? []));
  }
  return itens;
}

// ───────────────────────── configurar ─────────────────────────
async function configurar() {
  let token = env.META_ADS_TOKEN;
  const temApp = Boolean(env.META_APP_ID && env.META_APP_SECRET);
  if (env.META_ADS_USER_TOKEN && !temApp) {
    token = env.META_ADS_USER_TOKEN;
    gravarEnv({ META_ADS_TOKEN: token }, ["META_ADS_USER_TOKEN"]);
    console.log("⚠️ Sem META_APP_ID/META_APP_SECRET no .env.local: usando o token como veio (dura ~1–2 h). Para durar ~60 dias, preencha os dois e gere outro token.");
  } else if (env.META_ADS_USER_TOKEN) {
    const longo = await graph("oauth/access_token", {
      grant_type: "fb_exchange_token",
      client_id: env.META_APP_ID,
      client_secret: env.META_APP_SECRET,
      fb_exchange_token: env.META_ADS_USER_TOKEN,
    });
    token = longo.access_token;
    gravarEnv({ META_ADS_TOKEN: token }, ["META_ADS_USER_TOKEN"]);
    console.log("✅ Token de longa duração gravado (META_ADS_TOKEN). Vale ~60 dias.");
  }
  if (!token) throw new Error("Cole META_ADS_USER_TOKEN=<token com ads_read> no .env.local e rode de novo.");
  const contas = await todas("me/adaccounts", { fields: "id,name,account_status,currency,amount_spent", limit: "100" }, token);
  const escolhida = arg("--conta");
  if (escolhida) {
    const c = contas.find((x) => x.id === escolhida || x.id === `act_${escolhida}`);
    if (!c) throw new Error(`Conta ${escolhida} não está entre as contas que este token enxerga.`);
    gravarEnv({ META_AD_ACCOUNT_ID: c.id });
    console.log(`✅ Conta padrão gravada: ${c.name} (${c.id})`);
    return;
  }
  console.log("Contas de anúncio que o token enxerga:");
  for (const c of contas) console.log(`  ${c.id}  ${c.name}  (${c.currency}, status ${c.account_status})`);
  console.log("\nGrave a conta padrão com: node scripts/meta/campanhas.mjs --configurar --conta <id>");
}

// ───────────────────────── relatório ─────────────────────────
const RESULTADOS = [
  ["offsite_conversion.fb_pixel_purchase", "compra"],
  ["purchase", "compra"],
  ["offsite_conversion.fb_pixel_lead", "lead"],
  ["lead", "lead"],
  ["onsite_conversion.lead_grouped", "lead"],
  ["onsite_conversion.messaging_conversation_started_7d", "conversa"],
  ["offsite_conversion.fb_pixel_initiate_checkout", "checkout"],
  ["landing_page_view", "visita à página"],
  ["link_click", "clique"],
];

function resultado(linha) {
  const acoes = linha.actions ?? [];
  for (const [tipo, nome] of RESULTADOS) {
    const a = acoes.find((x) => x.action_type === tipo);
    if (a && Number(a.value) > 0) return { tipo, nome, qtd: Number(a.value) };
  }
  return { tipo: null, nome: "nenhum", qtd: 0 };
}

function receita(linha) {
  const v = (linha.action_values ?? []).find((x) => /purchase/.test(x.action_type));
  return v ? Number(v.value) : 0;
}

const n = (v) => Number(v ?? 0);
const brl = (v) => `R$ ${n(v).toFixed(2).replace(".", ",")}`;
const pct = (v) => `${n(v).toFixed(2).replace(".", ",")}%`;
const variacao = (atual, antes) => (antes > 0 ? ((atual - antes) / antes) * 100 : null);

function iso(d) {
  return d.toISOString().slice(0, 10);
}

async function relatorio() {
  const token = env.META_ADS_TOKEN;
  if (!token) throw new Error("Rode antes: node scripts/meta/campanhas.mjs --configurar (ver instruções no topo).");
  const conta = arg("--conta") || env.META_AD_ACCOUNT_ID;
  if (!conta) throw new Error("Sem conta: use --conta act_<id> ou grave uma padrão com --configurar --conta.");
  const dias = Number(arg("--dias") || 7);
  const cpaAlvo = arg("--cpa") ? Number(arg("--cpa")) : null;

  const hoje = new Date();
  const fim = new Date(hoje.getTime() - 24 * 3600e3);
  const ini = new Date(fim.getTime() - (dias - 1) * 24 * 3600e3);
  const fimAnt = new Date(ini.getTime() - 24 * 3600e3);
  const iniAnt = new Date(fimAnt.getTime() - (dias - 1) * 24 * 3600e3);

  const CAMPOS =
    "campaign_id,campaign_name,adset_id,adset_name,ad_id,ad_name,objective,spend,impressions,reach,frequency,inline_link_clicks,inline_link_click_ctr,cost_per_inline_link_click,cpm,actions,action_values";
  const ler = (since, until) =>
    todas(`${conta}/insights`, { level: "ad", fields: CAMPOS, time_range: { since, until }, limit: "500" }, token);

  const [info, atual, anterior, anuncios, conjuntos] = await Promise.all([
    graph(conta, { fields: "name,currency,account_status,disable_reason" }, token),
    ler(iso(ini), iso(fim)),
    ler(iso(iniAnt), iso(fimAnt)),
    todas(`${conta}/ads`, { fields: "id,name,effective_status,adset_id,campaign_id,ad_review_feedback", limit: "500" }, token),
    todas(`${conta}/adsets`, { fields: "id,name,effective_status,daily_budget,lifetime_budget,learning_stage_info,optimization_goal,promoted_object", limit: "500" }, token),
  ]);

  const antesPorAd = new Map(anterior.map((l) => [l.ad_id, l]));
  const conjuntoPorId = new Map(conjuntos.map((c) => [c.id, c]));
  const furos = [];
  const linhas = [];
  let totalGasto = 0;
  let totalReceita = 0;
  const totalPorResultado = {};

  for (const l of atual) {
    const r = resultado(l);
    const gasto = n(l.spend);
    const rec = receita(l);
    totalGasto += gasto;
    totalReceita += rec;
    totalPorResultado[r.nome] = (totalPorResultado[r.nome] ?? 0) + r.qtd;
    const antes = antesPorAd.get(l.ad_id);
    const cpr = r.qtd > 0 ? gasto / r.qtd : null;
    const dCpm = antes ? variacao(n(l.cpm), n(antes.cpm)) : null;
    const dCtr = antes ? variacao(n(l.inline_link_click_ctr), n(antes.inline_link_click_ctr)) : null;
    linhas.push({ l, r, gasto, rec, cpr, dCpm, dCtr });

    const nome = `*${l.campaign_name}* › ${l.adset_name} › ${l.ad_name}`;
    const conj = conjuntoPorId.get(l.adset_id);
    if (gasto > 0 && (r.nome === "nenhum" || r.nome === "clique") && (cpaAlvo ? gasto >= 2 * cpaAlvo : gasto >= 20)) {
      furos.push({ p: 1, t: `🔴 ${nome}: gastou ${brl(gasto)} sem nenhum resultado de conversão. Ação: pausar ou trocar o criativo/oferta; conferir se o evento de conversão está chegando (Gerenciador de Eventos).` });
    }
    if (cpaAlvo && cpr && cpr > 1.5 * cpaAlvo) {
      furos.push({ p: 1, t: `🔴 ${nome}: custo por ${r.nome} ${brl(cpr)}, acima de 1,5× o alvo (${brl(cpaAlvo)}). Ação: tirar verba deste anúncio e passar para o melhor do conjunto.` });
    }
    const lpv = n((l.actions ?? []).find((a) => a.action_type === "landing_page_view")?.value);
    if (n(l.inline_link_clicks) >= 50 && lpv / n(l.inline_link_clicks) < 0.3) {
      furos.push({ p: 1, t: `🔴 ${nome}: ${n(l.inline_link_clicks)} cliques e só ${lpv} visitas à página registradas. Ou o clique é sem querer (ver posicionamento), ou a página está sem pixel/lenta.` });
    }
    if (n(l.frequency) > 3) {
      furos.push({ p: 2, t: `🟡 ${nome}: frequência ${n(l.frequency).toFixed(1)} em ${dias} dias, o público já viu demais. Ação: criativo novo ou público maior.` });
    }
    if (n(l.impressions) > 1000 && n(l.inline_link_click_ctr) < 0.8) {
      furos.push({ p: 2, t: `🟡 ${nome}: CTR de link ${pct(l.inline_link_click_ctr)} (abaixo de 0,8%). O gancho dos 3 primeiros segundos/da imagem não está segurando. Ação: testar nova abertura ou nova imagem.` });
    }
    if (dCpm !== null && dCpm > 30) {
      furos.push({ p: 3, t: `🟡 ${nome}: CPM subiu ${dCpm.toFixed(0)}% contra o período anterior. Ação: ver se o público está pequeno ou saturado; abrir segmentação.` });
    }
    if (dCtr !== null && dCtr < -30) {
      furos.push({ p: 3, t: `🟡 ${nome}: CTR caiu ${Math.abs(dCtr).toFixed(0)}% contra o período anterior. Sinal de criativo cansado.` });
    }
    const orc = conj?.daily_budget ? n(conj.daily_budget) / 100 : null;
    if (orc && conj?.effective_status === "ACTIVE" && gasto / dias < 0.5 * orc) {
      furos.push({ p: 3, t: `🟡 *${l.adset_name}*: gastando ${brl(gasto / dias)}/dia de ${brl(orc)} de orçamento. Entrega travada: público pequeno, lance limitado ou anúncio fraco.` });
    }
  }

  for (const c of conjuntos) {
    if (c.effective_status === "ACTIVE" && c.learning_stage_info?.status === "FAIL") {
      furos.push({ p: 2, t: `🟡 *${c.name}*: aprendizado limitado (não junta ~50 resultados/semana). Ação: juntar conjuntos, subir verba ou otimizar para um evento mais frequente.` });
    }
  }
  for (const a of anuncios) {
    if (["DISAPPROVED", "WITH_ISSUES"].includes(a.effective_status)) {
      furos.push({ p: 1, t: `🔴 Anúncio *${a.name}* ${a.effective_status === "DISAPPROVED" ? "reprovado" : "com problema"}. Ação: abrir no Gerenciador e corrigir/recorrer.` });
    }
  }
  if (n(info.account_status) !== 1) {
    furos.unshift({ p: 0, t: `🔴 Conta de anúncios com status ${info.account_status} (não ativa). Motivo: ${info.disable_reason ?? "ver no Gerenciador"}.` });
  }
  const temConversaoDeSite = atual.some((l) => (l.actions ?? []).some((a) => /fb_pixel/.test(a.action_type)));
  const otimizaParaSite = conjuntos.some((c) => c.effective_status === "ACTIVE" && c.optimization_goal === "OFFSITE_CONVERSIONS");
  if (otimizaParaSite) {
    for (const c of conjuntos.filter((x) => x.effective_status === "ACTIVE" && x.optimization_goal === "OFFSITE_CONVERSIONS")) {
      const evento = c.promoted_object?.custom_event_type;
      const ads = atual.filter((l) => l.adset_id === c.id);
      const tipo = evento === "PURCHASE" ? /purchase/ : evento === "LEAD" ? /lead/ : null;
      const qtd = tipo ? ads.reduce((t, l) => t + (l.actions ?? []).filter((a) => /fb_pixel/.test(a.action_type) && tipo.test(a.action_type)).reduce((x, a) => x + n(a.value), 0), 0) : null;
      if (qtd === 0 && ads.reduce((t, l) => t + n(l.spend), 0) > 0) {
        furos.push({ p: 1, t: `🔴 *${c.name}* otimiza para ${evento} e teve 0 no período: a Meta não tem com o que aprender. Ação: otimizar para Iniciar checkout até juntar compras, ou conferir se o pixel dispara a compra.` });
      }
    }
  }
  // Para onde foi a verba (posicionamento): Audience Network costuma gerar clique sem querer.
  const porLugar = await todas(`${conta}/insights`, { level: "account", fields: "spend,inline_link_clicks", breakdowns: "publisher_platform", time_range: { since: iso(ini), until: iso(fim) } }, token);
  const cliquesTotal = porLugar.reduce((t, x) => t + n(x.inline_link_clicks), 0);
  const an = porLugar.find((x) => x.publisher_platform === "audience_network");
  if (an && cliquesTotal > 20 && n(an.inline_link_clicks) / cliquesTotal > 0.4) {
    furos.push({ p: 1, t: `🔴 ${Math.round((n(an.inline_link_clicks) / cliquesTotal) * 100)}% dos cliques vieram do Audience Network (anúncio dentro de apps; ${brl(an.spend)} gastos). Clique sem querer infla o CTR e não vira visita. Ação: no conjunto, posicionamento manual, desmarcar Audience Network.` });
  }
  if (otimizaParaSite && atual.length && !temConversaoDeSite) {
    furos.push({ p: 1, t: "🔴 Nenhum evento do pixel (lead/checkout/compra) chegou nos anúncios do período. Campanha para site está otimizando às cegas. Ação: configurar pixel e API de Conversões (site e Cakto)." });
  }

  linhas.sort((a, b) => b.gasto - a.gasto);
  furos.sort((a, b) => a.p - b.p);
  const roas = totalGasto > 0 && totalReceita > 0 ? (totalReceita / totalGasto).toFixed(2) : null;

  const md = [];
  md.push(`# 📊 Tráfego · ${info.name}`);
  md.push(`Período: ${iso(ini)} a ${iso(fim)} (${dias} dias), comparado com ${iso(iniAnt)} a ${iso(fimAnt)}. Gerado em ${iso(hoje)}.`);
  md.push("");
  md.push("## Resumo");
  md.push(`- *Investimento:* ${brl(totalGasto)}`);
  for (const [nome, qtd] of Object.entries(totalPorResultado)) if (qtd > 0) md.push(`- *${nome}:* ${qtd} (custo médio ${brl(totalGasto / qtd)})`);
  if (roas) md.push(`- *Receita atribuída pela Meta:* ${brl(totalReceita)} · ROAS ${roas.replace(".", ",")} (atribuição da Meta; conferir com as vendas da Cakto)`);
  md.push("");
  md.push(`## Furos e ações (${furos.length})`);
  if (!furos.length) md.push("- Nenhum furo pelas regras atuais. ✅");
  for (const f of furos) md.push(`- ${f.t}`);
  md.push("");
  md.push("## Anúncios (maior gasto primeiro)");
  md.push("| Campanha › Conjunto › Anúncio | Gasto | Resultado | Custo/result. | CTR link | CPM | Freq. | Δ CPM | Δ CTR |");
  md.push("|---|---|---|---|---|---|---|---|---|");
  for (const { l, r, gasto, cpr, dCpm, dCtr } of linhas) {
    md.push(
      `| ${l.campaign_name} › ${l.adset_name} › ${l.ad_name} | ${brl(gasto)} | ${r.qtd} ${r.nome} | ${cpr ? brl(cpr) : "—"} | ${pct(l.inline_link_click_ctr)} | ${brl(l.cpm)} | ${n(l.frequency).toFixed(1)} | ${dCpm === null ? "—" : `${dCpm.toFixed(0)}%`} | ${dCtr === null ? "—" : `${dCtr.toFixed(0)}%`} |`,
    );
  }
  md.push("");
  md.push("Regras dos furos: `~/OpenBot/Shared/RASTREAMENTO-E-CAMPANHAS.md`. Este relatório só lê a conta; nenhuma mudança foi feita.");

  const pasta = arg("--saida") || join(homedir(), "OpenBot", "Shared", "Data", "trafego");
  mkdirSync(pasta, { recursive: true });
  const arquivo = join(pasta, `${conta}-${iso(hoje)}.md`);
  writeFileSync(arquivo, md.join("\n") + "\n");
  console.log(md.slice(0, 12 + Math.min(furos.length, 15)).join("\n"));
  console.log(`\n📄 Relatório completo: ${arquivo}`);
}

try {
  if (process.argv.includes("--configurar")) await configurar();
  else await relatorio();
} catch (e) {
  console.error(`❌ ${e.message}`);
  process.exit(1);
}
