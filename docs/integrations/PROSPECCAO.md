# Prospecção comercial autônoma — contrato de integração

Documento de referência da missão "Integração Comercial Autônoma LOKAT":
integrar LOKAT OS, OpenBot, o scraper de leads e n8n numa operação
comercial que encontra, qualifica e acompanha empresas até virarem
cliente, sem depender de comandos manuais em conversas separadas.

Este documento descreve **o que existe de verdade hoje** (auditado em
2026-12-15, commit `016ae76` do lokat-os) e **o que falta construir**.
Nunca descreve uma capacidade como pronta se ela não foi implementada e
testada.

## 1. Onde cada peça vive

| Peça | Projeto | Estado real |
|---|---|---|
| CRM comercial (`commercial_leads`, pipeline, reuniões, propostas) | LOKAT OS (`~/lokat-os`) | ✅ Real, em produção. `/operacional/comercial/*`. |
| Conversão lead → cliente | LOKAT OS (`src/lib/commercial-leads/convert-to-client.ts`) | ✅ Real, mas com corrida de concorrência documentada e não resolvida (sem UNIQUE em `clients.email/phone`; migration 102 preparada, não aplicada). |
| Ingestão de lead externo (este documento) | LOKAT OS (`POST /api/commercial-leads/ingest`) | ✅ Novo nesta missão, implementado e testado. Ainda não chamado por nada automaticamente. |
| Busca de empresas (scraper) | `~/google-maps-scraper-kit` (Google Maps Scraper Kit, AGPL-3.0) | ✅ Real, 100% local. Auditado e validado com coleta real em 2026-12-15 (seção 9). Não confundir com `~/lkt-scraper`, o fork próprio em Go (MazyOS/gosom, MIT), que ainda não está ligado a este contrato. |
| Adaptador scraper ↔ LOKAT OS | `scripts/prospeccao/` (lokat-os, fora do app e do deploy) | ✅ Novo (seção 9). Recebe pedido assinado, executa no kit, informa progresso, devolve resultado normalizado e, se autorizado, envia ao endpoint da seção 3. |
| Agentes conversacionais / WhatsApp | `~/lokat-openbot-deploy` (deployment próprio do Caio sobre `nightly-labs/openbot`) | ✅ Real em produção (um número de WhatsApp, 9 agentes-setor como personas Claude Code). ❌ Sem fila de tarefas, sem conexão real com Supabase, **sem sistema de consentimento/opt-out para contato ativo**. |
| Automação externa (n8n) | Instância separada, operada por um agente baseado em ChatGPT | ✅ Real, mas deliberadamente reduzida desde 2026-12-08 por conflito de respostas duplicadas com o OpenBot. Acesso via MCP (`n8n-lokat`), credenciais no Keychain — não acessadas nesta sessão. |
| CRM "oficial" do menu (`/admin/leads`) | LOKAT OS | ⚠️ Não é o CRM comercial. É o funil de cadastro da própria LOKAT (`launch_waitlist`) — nunca usar para leads de prospecção. |

## 2. Identificação única do lead

Um lead de prospecção é identificado, nesta ordem de confiança:

1. `contact_phone` normalizado para dígitos puros (`normalizePhoneDigits`,
   `src/lib/commercial-leads/normalize-prospect-payload.ts`) — remove
   formatação, nunca remove DDI/DDD (limitação conhecida: `"5589..."` e
   `"89..."` ainda não são unificados, mesma lacuna já documentada em
   `docs/supabase/102-clients-email-phone-uniqueness-NOT-APPLIED.sql`).
2. `contact_email` normalizado para minúsculas/trim.

**Limitação real, não resolvida**: `commercial_leads` não tem `UNIQUE` em
nenhum dos dois campos. A deduplicação no endpoint de ingestão é
"check-then-act" (consulta, depois insere) — protege contra reenvio do
mesmo job ou a mesma empresa aparecendo em duas buscas, mas não é atômica
contra duas requisições verdadeiramente simultâneas. Resolver isso de
verdade depende de uma migration (mesmo bloqueio de 99/100/101/102,
nenhuma aplicada).

## 3. Endpoint real: ingestão de lead

```
POST /api/commercial-leads/ingest
Headers: x-lokat-webhook-secret: <LOKAT_PROSPECCAO_WEBHOOK_SECRET>
Body (JSON):
{
  "company_name": "Padaria X",        // obrigatório (ou name/business_name/title)
  "phone": "(89) 99421-7181",         // phone OU email é obrigatório
  "email": "contato@padariax.com",
  "category": "padaria",              // vira interest + nota
  "address": "...", "rating": "4.5", "review_count": "80",
  "website": "...", "instagram": "...", "facebook": "...",
  "origin": "google_maps_scraper"     // opcional, default "google_maps_scraper"
}
```

Resposta:
- `{ ok: true, lead_id, duplicate: false }` — lead novo criado.
- `{ ok: true, lead_id, duplicate: true, matched_by: "phone" | "email" }` — já existia, nenhuma linha nova.
- `{ ok: false, error: "validation_error" | "unauthorized" | "server_error", message }`.

**Autenticação**: `LOKAT_PROSPECCAO_WEBHOOK_SECRET` é **obrigatória**
(diferente de `/api/leads/typebot`, que funciona sem segredo em
dev/staging). Sem a variável configurada, a rota responde sempre 401 —
nunca abre por omissão, porque grava direto no pipeline comercial real.
Configurada em 2026-12-15 no Vercel (Production, tipo sensível) e no
`~/.lokat-prospeccao/.env` do Mac do Caio (chmod 600). Rota no ar em
`https://www.lokat.com.br/api/commercial-leads/ingest` desde o deploy do
commit `d06881e` (smoke test: sem segredo 401, segredo errado 401,
segredo certo + corpo vazio 400 `validation_error`, sem gravar nada).

**O que esta rota NÃO faz hoje**: não dispara nenhuma ação (sem
notificação, sem mensagem ao responsável, sem automação subsequente). É
só a porta de entrada do dado. Qualificação, diagnóstico e abordagem
continuam manuais até as seções 5-7 serem implementadas.

## 4. Estados comerciais (reais, de `commercial_leads.pipeline_stage`)

```
novo_lead → pre_qualificacao → contato_feito → reuniao_agendada →
diagnostico_realizado → proposta_enviada → negociacao →
fechado | perdido | onboarding
```

Todo lead criado por este endpoint nasce em `novo_lead`. Nenhum outro
estado é setado automaticamente — avançar o pipeline continua uma ação
manual da equipe até um dispatcher real existir.

## 5. O que falta para a operação ficar autônoma (não implementado)

Em ordem do que a missão pede, com o estado real de cada peça:

1. **Disparo do scraper por critério configurável** (segmento, região,
   meta) — 🟡 parcial desde 2026-12-15: o adaptador (seção 9) executa
   pedidos assinados que cheguem na pasta de entrada local. Falta quem
   gere esses pedidos a partir do LOKAT OS (interface ou rotina) — a
   decisão de critério continua humana. O scraper roda hoje só por comando manual
   (CLI, skill ou sua própria API local em `localhost:8080`); nada em
   LOKAT OS ou n8n o aciona. Caminho mais direto: um workflow n8n (ou um
   cron/job no próprio LOKAT OS) chamando a API local do scraper — exige
   o scraper rodando numa máquina acessível pela automação, o que ele não
   está hoje (roda só localmente, sob demanda).
2. **Fila persistente, histórico, monitoramento, interrupção** — 🟡
   parcial e só local: pasta de entrada (fila), `registro.jsonl`
   (histórico), `status/<id>.json` (monitoramento). Interrupção: matar o
   processo do adaptador; não há cancelamento remoto. Nada disso está no
   Supabase ainda (depende de migration). Não existe fila nenhuma ainda ligando as peças; o único
   "histórico" real e utilizável hoje é a própria tabela
   `commercial_leads` (criado/atualizado em quê, por quem).
3. **Delegação de tarefas aos agentes do OpenBot a partir do CRM** — 🔴
   não implementado e **não recomendado antes de resolver o item 4**. O
   OpenBot não tem hoje nenhuma conexão de leitura/escrita real com o
   Supabase do LOKAT OS (confirmado: uma tentativa anterior via MCP foi
   recusada por permissão) nem um dispatcher de tarefas — delegação hoje
   é só um humano digitando no WhatsApp.
4. **Consentimento e política de descadastramento para contato ativo**
   — 🔴 gap real e sério, achado nesta auditoria. O WhatsApp do OpenBot
   abre contato de saída automaticamente para qualquer número 1:1
   (`LOKAT_OPEN_OUTBOUND`), sem nenhum registro de opt-in/opt-out, sem
   lista de supressão. Existe só um rascunho de política de disparo
   (`shared/Ideias/regras-de-disparo-no-whatsapp.md`, "pesquisado,
   aguardando decisão do Caio" — nada disso está implementado no caminho
   de envio real). **Não construir abordagem automática sobre o OpenBot
   enquanto este item não for resolvido** — contraria diretamente a regra
   da missão de respeitar consentimento e política dos canais.
5. **Diagnóstico e demonstração de site automáticos** — 🔴 não
   implementado nesta missão.
6. **Resposta e retorno ao CRM pelos agentes** — 🔴 não implementado
   (depende dos itens 2 e 3).

## 6. Responsabilidade de cada projeto (quando os itens acima existirem)

- **LOKAT OS**: fonte da verdade do CRM (`commercial_leads` e tabelas
  relacionadas), dono do endpoint de ingestão, dono das regras de
  qualificação/segmento/meta quando configuráveis pela interface.
- **Scraper**: só produz lista de empresas encontradas; nunca decide
  quem contatar nem envia mensagem nenhuma.
- **OpenBot**: só executa conversa/contato quando autorizado — por um
  selo explícito do Caio (sistema já real, "Selos do Caio") e, quando
  implementado, por consentimento real do contato.
- **n8n**: orquestração entre sistemas quando fizer sentido reaproveitar
  um workflow existente; não deve duplicar envio de WhatsApp que o
  OpenBot já faz (motivo do conflito já registrado e já mitigado).

## 7. Tratamento de falhas (do que já existe)

- Falha de validação (`validation_error`) e autorização (`unauthorized`)
  nunca chegam a tocar o banco — confirmado por teste.
- Falha de leitura na deduplicação (`server_error`) nunca segue como se
  não houvesse duplicata — confirmado por teste.
- Falha de inserção nunca é reportada como sucesso — confirmado por
  teste.
- Nenhum tratamento de falha de automação cross-sistema existe ainda
  (não há automação cross-sistema real para falhar).

## 8. Próxima ação concreta

Antes de qualquer execução real contra empresas de verdade:

1. ~~Configurar `LOKAT_PROSPECCAO_WEBHOOK_SECRET` (Vercel Production + uso
   local)~~ — feito em 2026-12-15 (ver seção 3).
2. Decidir e implementar a política de consentimento/opt-out do OpenBot
   (item 5.4) — bloqueador real para qualquer contato automático.
3. Só então conectar o scraper a este endpoint (manual primeiro, depois
   agendado), e só então desenhar a fila/dispatcher do item 5.2-5.3.
   O adaptador para isso já existe e foi validado em teste (seção 9); o
   primeiro envio real depende do item 1 desta lista.

## 9. Adaptador do scraper (`scripts/prospeccao/`)

Implementado e testado em 2026-12-15. Liga o Google Maps Scraper Kit
(local) a este contrato sem alterar o kit e sem abrir porta nenhuma.

### 9.1 Auditoria do kit (2026-12-15, commit `afd698e`)

| Item | Achado |
|---|---|
| Instalação | `~/google-maps-scraper-kit`, clone git limpo (sem mudanças locais). Testes próprios: 129 OK. |
| Motor | `engine/serve.py`, Python puro, porta 8080 (ou `SCRAPER_PORT` no `.env` do kit). Responde **só** a `Host: localhost`/`127.0.0.1` (proteção contra DNS rebinding), recusa `Origin` de outro site e aceita `X-API-Key` opcional (`SCRAPER_API_KEY`). Um job por vez. |
| Endpoints | `POST /api/v1/jobs` (cria), `GET /api/v1/jobs` e `/{id}` (status + `Progress{keywords_done, keywords_total, places, percent, stage}`), `GET /{id}/download?format=csv|leads|json`, `DELETE /{id}` (cancela), `GET /api/openapi.json`. |
| Enriquecimento | E-mail, redes (6) e pixel/tags (`--tech`) são feitos pelo **`scripts/scrape.py`**, não pelo motor. Por isso o adaptador chama o `scrape.py` oficial. |
| Saída | Lista JSON, todos os valores como texto; pixel `yes`/`no`; telefone como o Google mostra (sem DDI). Progresso no terminal separado por `\r`. |
| Dependências | Python 3.9+ e Chrome (ou Chrome for Testing baixado com SHA-256 fixado). Playwright opcional. Nenhuma dependência nova no lokat-os (adaptador usa só Node 24 nativo). |
| Rede | Além do Google Maps e dos sites das empresas: GitHub (aviso de versão, lista de patrocinadores, categorias) e `dns.google` (checagem de MX). Nenhum envio de dados coletados para terceiros. |
| Licença | AGPL-3.0 desde a v2.3.3 (até v2.3.2, MIT). Uso interno e para listas de clientes é livre. O adaptador é outro programa: executa o kit como processo e fala com a API local; não importa nem copia código do kit. Oferecer o kit modificado a terceiros pela rede exigiria publicar o código dele. |
| Termos das fontes | Coletar do Google Maps de forma automatizada contraria os termos do Google; o risco prático é captcha/bloqueio de IP. Mitigação: limites do 9.3. LGPD: dado de empresa publicado no Google; a abordagem continua sujeita à LGPD (seção 5.4). |

### 9.2 Pedido de pesquisa autorizado

O pedido é um envelope assinado, no mesmo esquema da ponte de eventos
(`docs/integrations/events-webhook.md`):

```json
{
  "timestamp": "1765830000",
  "assinatura": "hex(HMAC_SHA256(LOKAT_PROSPECCAO_PEDIDO_SECRET, timestamp + '.' + corpo))",
  "corpo": "{\"versao\":1, ... }"
}
```

`corpo` é a string JSON exatamente como foi assinada:

```jsonc
{
  "versao": 1,
  "pedido_id": "prosp-2026-12-15-padarias-pinheiros", // 6-80 [A-Za-z0-9._-], idempotente
  "origem": "lokat-os" | "openbot" | "manual",
  "autorizado_por": "caio",                // pessoa que autorizou
  "finalidade": "prospeccao_comercial",
  "criado_em": "2026-12-15T18:00:00Z",     // opcional
  "expira_em": "2026-12-16T18:00:00Z",     // opcional; o envelope vale no máx. 24 h
  "busca": {
    "termos": ["padaria"],                 // 1 a 5
    "local": "Pinheiros, São Paulo, SP",   // local OU lat/lon
    "lat": -23.5617, "lon": -46.6820,
    "profundidade": 1,                     // 1-5 páginas de ~20 por termo
    "grade": 0,                            // 0-3 (N x N); exige local
    "tempo_max_segundos": 600,             // 60-1800
    "idioma": "pt", "pais": "br",
    "analisar_sites": true,                // e-mail + redes
    "detectar_pixel": true                 // Pixel Meta, Google Ads, etc.
  },
  "destino": { "enviar_ao_crm": false }    // true só cria lead se o adaptador rodar com --enviar
}
```

Recusado sem executar nada: assinatura inválida, envelope com mais de
24 h ou no futuro, `pedido_id` já executado, limites estourados, outra
busca em andamento, limite diário atingido.

### 9.3 Limites de uso (respeito às fontes)

5 termos por pedido, profundidade até 5, grade até 3x3, 30 min por busca,
**10 buscas em 24 h** (`LOKAT_PROSPECCAO_PEDIDOS_DIA` para mudar), uma
busca por vez na máquina. Valores fora do limite fazem o pedido ser
recusado, nunca ajustado em silêncio.

### 9.4 Resultado normalizado

`~/.lokat-prospeccao/resultados/<pedido_id>.json`:

```jsonc
{
  "versao": 1, "pedido_id": "...", "autorizado_por": "caio", "origem": "manual",
  "busca": { ... }, "motor": { "nome": "google-maps-scraper-kit", "commit": "afd698e" },
  "iniciado_em": "...", "concluido_em": "...",
  "resumo": { "empresas": 20, "com_telefone": 18, "com_whatsapp": 3, "com_email": 5,
              "sem_site": 6, "anunciam": 1, "prontas_para_crm": 18 },
  "empresas": [{
    "nome": "...", "categoria": "...", "telefone": "(11) 3064-5900", "telefone_digitos": "1130645900",
    "whatsapp": "https://wa.me/55119..." | null,   // só celular BR
    "email": "..." | null, "emails": [], "site": "..." | null, "endereco": "...",
    "nota_google": 4.4, "avaliacoes": 21722,
    "redes": { "instagram": "...", "facebook": "...", "linkedin": "...", "tiktok": "...", "youtube": "...", "x": "..." },
    "sinais": { "meta_pixel": false, "google_ads": true, "google_analytics": true, "tiktok_pixel": false,
                "linkedin_insight": false, "bing_ads": false, "site_responsivo": true, "plataforma_site": "wordpress" } | null,
    "pontuacao_intencao": 40, "google_maps": "...", "place_id": "...", "latitude": -23.57, "longitude": -46.67
  }],
  "crm": { "payloads": [ /* formato da seção 3 */ ], "envio": { "criados": 0, "duplicados": 0, "falhas": 0 } }
}
```

`sinais: null` = site não analisado (sem site, ou site que não abriu).
Empresas repetidas (mesmo `place_id`, telefone ou nome+endereço) saem uma
vez só. Empresa sem telefone e sem e-mail fica no resultado, mas não vira
payload de CRM (a rota recusaria).

**Chaves estendidas no payload da seção 3** (aceitas desde 2026-12-15 por
`normalize-prospect-payload.ts`, gravadas em `notes`, sem coluna nova):
`google_maps`, `whatsapp`, `linkedin`, `tiktok`, `meta_pixel`,
`google_ads`, `site_platform`. A rota segue funcionando sem elas.

### 9.5 Progresso

`~/.lokat-prospeccao/status/<pedido_id>.json`, regravado de forma atômica
no máximo 1 vez por segundo:

```json
{ "pedido_id": "...", "estado": "executando", "etapa": "analisando sites: e-mails",
  "percentual": 76, "empresas": 20, "detalhe": "9 de 15", "atualizado_em": "..." }
```

Estados: `executando` → `concluido` | `falhou` | `recusado`. A coleta no
Maps vai de 0 a 70%; e-mail, redes e pixel, de 70 a 99%. Histórico
completo em `registro.jsonl`.

**Limitação**: o progresso fica na máquina local. Levar o progresso ao
LOKAT OS depende da ponte de eventos (`/api/integrations/events`), cuja
migration 100 não foi aplicada.

### 9.6 Como cada sistema usa

| Quem | Como |
|---|---|
| Caio / equipe | `node scripts/prospeccao/adaptador.mjs assinar pedido.json --entrada` e depois `processar-entrada` (ou `executar envelope.json`). |
| OpenBot | Roda na mesma máquina: grava o envelope assinado em `~/.lokat-prospeccao/entrada/` e lê `status/<id>.json`. Só cria pedido com selo do Caio (`autorizado_por`). Nunca usa o resultado para contato ativo enquanto a seção 5.4 estiver aberta. |
| LOKAT OS | Hoje recebe só o resultado, pela seção 3. Gerar pedidos pela interface depende de tabela de pedidos (migration). |
| Agendamento | `processar-entrada` é idempotente e seguro de rodar por launchd/cron; pedido em andamento fica na entrada para a próxima rodada. |

Segredos, em `~/.lokat-prospeccao/.env` (chmod 600, fora do Git):
`LOKAT_PROSPECCAO_PEDIDO_SECRET` (criado por `configurar`),
`LOKAT_PROSPECCAO_WEBHOOK_SECRET` e `LOKAT_OS_URL` (só para `--enviar`).

### 9.7 Garantias e testes

- Nunca abre porta de rede; fala com o motor só em `127.0.0.1`.
- Envio ao CRM exige duas chaves: `destino.enviar_ao_crm: true` no pedido
  assinado **e** `--enviar` no comando. `LOKAT_OS_URL` precisa ser https
  (ou localhost em teste). 401 interrompe o envio na hora.
- Nunca contata empresa nenhuma; só produz lista e cria `novo_lead`.
- `node --test scripts/prospeccao/__tests__/adaptador.test.mjs` (19
  testes: assinatura, validade, limites, argumentos do kit, progresso
  real, normalização, envio, fluxo completo, reenvio, limite diário,
  falha do kit).
- Validação de ponta a ponta (2026-12-15): coleta real no kit + envio a
  um CRM de teste local que implementa a seção 3 (ver 9.8). **Não houve
  envio ao CRM de produção.**

### 9.8 Validação de 2026-12-15 (ambiente de teste)

Coleta real no kit (`padaria`, Pinheiros/SP, profundidade 1, sites
analisados) e envio por HTTP a um CRM de teste em `127.0.0.1` que
implementa a seção 3 (segredo obrigatório, dedup por telefone/e-mail).

| Teste | Resultado |
|---|---|
| Pedido assinado na entrada → `processar-entrada --enviar` | `concluido` em ~30 s; status passou por coleta (0-70%), e-mails, redes, envio (99%), concluído (100%). |
| Resultado | 19 empresas (1 repetida removida), 18 com telefone, 8 com WhatsApp, 5 com e-mail, 5 sem site, 0 com pixel. |
| Envio | 18 criadas, 0 duplicadas, 0 falhas. Payload com chaves da seção 3 + estendidas (9.4). |
| Reenvio do mesmo envelope | Recusado ("pedido_id já executado"); o kit não rodou. |
| Novo pedido, mesma área | 19 empresas; envio: 0 criadas, 18 duplicadas, 0 falhas. |
| CRM de teste sem segredo | 401. |

Testes automatizados: 19/19 do adaptador; 9/9 do normalizador (2 novos
para as chaves estendidas); 10/10 da rota de ingestão (inalterada).

**Produção (2026-12-15, commit `d06881e`)**: rota publicada em
www.lokat.com.br e segredo configurado; smoke test sem gravação (401 /
401 / 400). O proxy libera só o caminho exato da ingestão.

**O que ainda não foi feito**: nenhum lead real gravado em produção pelo
adaptador; nenhum agendamento (launchd/cron) instalado; nada alterado no
OpenBot.

