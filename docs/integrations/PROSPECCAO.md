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
| Adaptador scraper ↔ LOKAT OS | `scripts/prospeccao/` (lokat-os, fora do app e do deploy) | ✅ Novo (seção 9). Recebe pedido assinado, executa no kit, informa progresso, devolve resultado normalizado e, se autorizado, envia ao endpoint da seção 3. Desde 2026-12-16 também busca pedidos da tela pela ponte (seção 10). |
| Tela de Prospecção | LOKAT OS (`/operacional/comercial/prospeccao`) | 🟡 Implementada e testada localmente em 2026-12-16 (seção 10). Estado em produção: ver 10.8. |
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
   meta) — 🟡 parcial: desde 2026-12-16 a equipe cria a busca na tela de
   Prospecção (seção 10) e o Mac a executa pela ponte. A decisão de
   critério continua humana; não há rotina automática. O scraper roda hoje só por comando manual
   (CLI, skill ou sua própria API local em `localhost:8080`); nada em
   LOKAT OS ou n8n o aciona. Caminho mais direto: um workflow n8n (ou um
   cron/job no próprio LOKAT OS) chamando a API local do scraper — exige
   o scraper rodando numa máquina acessível pela automação, o que ele não
   está hoje (roda só localmente, sob demanda).
2. **Fila persistente, histórico, monitoramento, interrupção** — 🟡
   parcial: desde 2026-12-16 a fila, o estado e o resultado de cada busca
   da tela ficam num bucket privado do Supabase Storage (seção 10); não há
   cancelamento remoto. Antes disso, só local: pasta de entrada (fila), `registro.jsonl`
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

**Progresso no site**: pedidos criados pela tela têm o progresso enviado
pela ponte da seção 10 (no máximo 1 envio a cada 3 s). Pedidos feitos pelo
terminal continuam com o progresso só na máquina local.

### 9.6 Como cada sistema usa

| Quem | Como |
|---|---|
| Caio / equipe | `node scripts/prospeccao/adaptador.mjs assinar pedido.json --entrada` e depois `processar-entrada` (ou `executar envelope.json`). |
| OpenBot | Roda na mesma máquina: grava o envelope assinado em `~/.lokat-prospeccao/entrada/` e lê `status/<id>.json`. Só cria pedido com selo do Caio (`autorizado_por`). Nunca usa o resultado para contato ativo enquanto a seção 5.4 estiver aberta. |
| LOKAT OS | Cria pedidos pela tela de Prospecção e recebe progresso e resultado pela ponte (seção 10). A inclusão no CRM é manual, empresa por empresa. |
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


## 10. Tela de Prospecção e ponte com o Mac (2026-12-16)

A equipe cria a busca no site, acompanha o andamento, revisa o resultado e
escolhe quem entra no CRM. A coleta continua no Mac, pelo adaptador e pelo
kit da seção 9. Nenhum scraper novo, nenhum CRM novo.

### 10.1 Arquitetura

```
Navegador (sessão + papel)          Site (Vercel)                               Mac da Lokat
/operacional/comercial/prospeccao → /api/prospeccao/pedidos      ┐
                                    /api/prospeccao/pedidos/[id]  ├ bucket privado
                                    /api/prospeccao/pedidos/[id]/crm → ingestProspect → commercial_leads
                                    /api/prospeccao/ponte  ◀── HTTPS de saída, assinado ── adaptador.mjs ponte
```

- O site nunca chama o Mac. O Mac pergunta ao site (`acao: proximo`) a
  cada 30 s (`LOKAT_PROSPECCAO_PONTE_INTERVALO`, mínimo 15 s). Nenhuma
  porta é aberta no Mac.
- **Armazenamento**: bucket privado `lkt-prospeccao` do Supabase Storage
  (`LOKAT_PROSPECCAO_BUCKET` para mudar), criado pelo próprio servidor na
  primeira escrita. Sem políticas, o RLS de `storage.objects` nega tudo a
  anon/authenticated: só o servidor (service role) lê e grava, e só depois
  de conferir sessão e papel. Um arquivo por pedido (`pedidos/<id>.json`) e
  um por resultado (`resultados/<id>.json`). Motivo de não ser tabela:
  tabela nova exige migration, e migration só com aprovação explícita
  (`docs/DECISIONS.md`). O formato já é o de uma linha por pedido.
- **Papéis**: `admin`, `super_admin`, `comercial`, `sdr`, `closer`
  (`src/lib/prospeccao/acesso.ts`). O proxy deixa papel desconhecido
  passar, então cada rota confere de novo.

### 10.2 Segredos (três, todos diferentes)

| Variável | Onde | Para quê |
|---|---|---|
| `LOKAT_PROSPECCAO_PEDIDO_SECRET` | Vercel + `~/.lokat-prospeccao/.env` | O site assina o envelope do pedido (§9.2) na entrega; o adaptador confere antes de executar. |
| `LOKAT_PROSPECCAO_PONTE_SECRET` | Vercel + `~/.lokat-prospeccao/.env` (criado por `configurar-ponte`) | Assina cada chamada do Mac à ponte: `HMAC-SHA256(segredo, timestamp + "." + corpo)` em `x-lokat-assinatura`, `x-lokat-timestamp`, janela de 5 min. |
| `LOKAT_PROSPECCAO_WEBHOOK_SECRET` | Vercel (+ Mac só para `--enviar`) | Rota pública de ingestão (§3). A tela não usa: chama o mesmo núcleo dentro do servidor. |

Sem `PEDIDO` e `PONTE` no ambiente, a tela não cria busca (503) e a ponte
responde 401 sempre. Nenhum segredo vai ao navegador.

### 10.3 Regras da busca pela tela

- Área: **só Floriano, PI** (`LOCAIS_PERMITIDOS` em
  `src/lib/prospeccao/pedido.ts`). Grade fixa em 0, para não ampliar a
  área. Outra cidade exige autorização e uma entrada nova na lista.
- 1 a 5 termos (repetidos são removidos), profundidade 1 a 5, tempo máximo
  de 1 a 30 min.
- **10 buscas em 24 h** contadas no site (só as criadas pela tela) e,
  de novo, no Mac (todas as executadas na máquina). Uma busca ativa por vez
  (409 enquanto houver uma na fila ou em execução).
- Pedido que fica mais de 24 h na fila é encerrado como `falhou`.
- O pedido da tela sempre vai com `destino.enviar_ao_crm: false`, e a ponte
  roda o adaptador sem `--enviar`. **A busca nunca cria lead.**
- Rate limit em memória por usuário: 5 criações e 10 inclusões por minuto.

### 10.4 Ponte (`POST /api/prospeccao/ponte`)

| `acao` | Corpo | Efeito |
|---|---|---|
| `proximo` | — | Entrega o pedido mais antigo da fila como envelope assinado e o marca `executando`. `{pedido: null}` se não houver. |
| `status` | `pedido_id`, `status{estado, etapa, percentual, empresas, detalhe, motivo}` | Atualiza o progresso. `falhou`/`recusado` encerram. `concluido` por status é ignorado: só o resultado encerra. |
| `resultado` | `pedido_id`, `resultado` (§9.4) | Saneia (só links http/https, tipos conferidos, até 3 000 empresas), grava e encerra como `concluido`. Repetido é ignorado. |
| `importar` | `resultado` | Publica para revisão um resultado já coletado pelo terminal (`origem: manual`). 409 se o `pedido_id` já existe. Não conta no limite da tela. Nunca grava no CRM. |

Lado do Mac:

```
node scripts/prospeccao/adaptador.mjs configurar-ponte          # uma vez
node scripts/prospeccao/adaptador.mjs ponte                     # fica consultando
node scripts/prospeccao/adaptador.mjs ponte --uma-vez           # uma rodada
node scripts/prospeccao/adaptador.mjs publicar-resultado <id>   # leva resultado local à tela
```

`LOKAT_OS_URL` precisa ser https (ou localhost em teste). 401 da ponte
encerra o processo com aviso.

### 10.5 Revisão e inclusão no CRM

- Resumo recalculado no servidor com as mesmas regras do adaptador; se
  divergir do que o adaptador informou, a tela avisa e vale a contagem do
  servidor.
- "WhatsApp" = número de celular (link `wa.me`). A tela diz "WhatsApp não
  confirmado". "Sinal de anúncio" = Pixel Meta ou Google Ads no site.
  Site não analisado aparece como "não verificado".
- Campo ausente aparece como pendente (telefone, categoria, endereço,
  anúncios não verificados). Nada é completado ou deduzido.
- Duplicados: antes de gravar, o servidor consulta `commercial_leads`
  (só leitura) pela mesma chave da ingestão (telefone em dígitos, depois
  e-mail). A tela mostra "Já no CRM · etapa" e não deixa selecionar.
- Marcação "para revisão" fica no navegador de quem marcou (localStorage).
- Inclusão: só as empresas marcadas, com confirmação explícita
  (`confirmar: true`), no máximo 100 por vez, pelo mesmo núcleo da rota de
  ingestão (`src/lib/commercial-leads/ingest-prospect.ts`). Lead nasce em
  `novo_lead`. Resultado por empresa: criada, já estava no CRM, falhou ou
  recusada (sem contato). Quem incluiu o quê fica em `inclusoes` do pedido.
- Nada envia mensagem, abre WhatsApp sozinho, cria site ou proposta.

### 10.6 Testes automatizados

- `src/lib/prospeccao/__tests__/prospeccao.behavioral.test.ts` (11):
  sessão/papel, área e limites, fila, limite diário, ponte (assinatura,
  relógio, entrega, progresso, resultado, falha, vencimento, importação),
  duplicados, inclusão seletiva com confirmação, reinclusão sem duplicar,
  links perigosos descartados, envelope do site aceito pelo `validarPedido`
  real do adaptador.
- `scripts/prospeccao/__tests__/adaptador.test.mjs` (23, 4 novos de ponte).
- Rota de ingestão (10) e proxy (3, 1 novo para a ponte) seguem passando
  depois da extração do núcleo.

### 10.7 Validação local de 2026-12-16 (ambiente isolado)

Cópia limpa do repositório (HEAD + só esta mudança), `next dev` sem
Supabase, armazenamento em pasta local, segredos de teste, pasta do
adaptador separada de `~/.lokat-prospeccao`.

| Teste | Resultado observado |
|---|---|
| Chamada à ponte sem assinatura | 401 |
| `publicar-resultado floriano-pi-sites-20261216-01` (arquivo real) | Aceito; resumo do site = do adaptador: 99 empresas, 80 com telefone, 61 com WhatsApp, 8 com e-mail, 58 sem site, 4 com sinal de anúncio; 0 enviadas ao CRM. Repetir: 409. |
| Duplicados no CRM real (SELECT só leitura pelos 80 telefones e 8 e-mails) | 0 das 99 já estavam em `commercial_leads`. |
| Tela real no Chromium (Playwright) com as respostas das rotas reais | 34 de 34 checagens: 7 cartões com os números acima; filtros telefone 80/19, WhatsApp 61, e-mail 8, sem site 58, com site 41, anúncios 4, não verificado 78, categoria; duplicado simulado com selo e caixa bloqueada; 19 "telefone pendente"; 61 "WhatsApp não confirmado"; revisão; seleção de 2 → confirmação → POST com `confirmar: true` e 2 chaves (interceptado, nada gravado); área só "Floriano, PI"; celular 390 px sem rolagem horizontal; sem erro de JavaScript. |
| Pedido criado pela rota real → `ponte --uma-vez` → kit real (`padaria`, Floriano, profundidade 1) | na fila → executando (preparando, coletando) → concluído em 14 s; 20 empresas, todas com endereço em Floriano; 13 com telefone; `envio: enviado false`; 0 inclusões. |

Build de produção, TypeScript e lint dos arquivos alterados: sem erro.

### 10.8 Produção (2026-12-16, commit `3ee24ce`)

| Verificação em https://www.lokat.com.br | Resultado observado |
|---|---|
| Deploy | `3ee24ce` Ready, alias www.lokat.com.br. `LOKAT_PROSPECCAO_PEDIDO_SECRET` e `LOKAT_PROSPECCAO_PONTE_SECRET` no Vercel (Production, sensíveis) antes do build. |
| `/operacional/comercial/prospeccao`, `/api/prospeccao/pedidos`, `/api/prospeccao/pedidos/x/crm` sem login | 307 para `/login`. |
| Ponte sem assinatura / com segredo errado / assinada pelo Mac | 401 / 401 / `{ok: true, pedido: null}`. |
| `publicar-resultado floriano-pi-sites-20261216-01` | Aceito, resumo 99 / 80 / 61 / 8 / 58 / 4. Bucket `lkt-prospeccao` criado **privado**, 0 políticas, 2 objetos; leitura pela URL pública recusada. `commercial_leads` com origem do scraper: 0. |

**Não confirmado ainda**: a tela aberta por usuário autenticado no site
oficial (não havia navegador com sessão disponível nesta sessão de
trabalho), e uma busca criada pela tela de produção e executada pelo Mac.
Para a fila andar, o Mac precisa estar com `adaptador.mjs ponte` rodando;
nenhum agendamento (launchd) foi instalado.

## 11. Tela simplificada e ligação com o CRM/OpenBot (2026-12-16, 2ª rodada)

Continuação do que a seção 10 descreveu, depois de encontrar 5 commits
novos (`3fab936`…`b79df84`) já publicados por outra sessão/máquina desde a
última vez que este documento foi lido nesta conversa. Nada foi refeito:
auditado de novo, confirmado e só então alterado.

### 11.1 Tela: simplificação

A lista de empresas virou cartões (um por empresa, texto em tamanho normal,
bom contraste), no lugar da tabela densa. Três controles grandes e
explícitos substituem os filtros soltos: **Todas**, **Para revisar**,
**Já no CRM** — cada um com a contagem ao lado. Os filtros detalhados
(categoria, telefone, WhatsApp, e-mail, site, anúncios) ficam recolhidos em
"Mais filtros", com um contador de quantos estão ativos. "Limpar filtros"
aparece sempre que algum filtro (aba, busca por texto ou "Mais filtros")
está ativo. A contagem "X de Y empresas aparecendo" fica sempre visível.
Texto fixo explica as duas ações possíveis: "Para revisar" marca interesse
(só no navegador de quem marcou, não é lista compartilhada com o time) e
"Adicionar ao CRM" cadastra o lead — nenhuma das duas envia mensagem.
"Site não encontrado" substitui "sem site" na tela (o coletor não achar um
site não é o mesmo que a empresa não ter um). Mesmos dados e mesmas rotas
da seção 10; só a camada de apresentação mudou.

### 11.2 OpenBot e n8n: confirmação fresca (não reaproveitada de auditoria antiga)

Lido de novo nesta rodada, em `~/lokat-openbot-deploy` (HEAD `00d8a9b`, sem
mudança desde a última auditoria):

| Item do diagnóstico recebido | Confirmação nesta rodada |
|---|---|
| Servidor n8n-lokat disponibiliza `execute_workflow` | ✅ Confirmado por código: o Orchestrator (`agents/agent-26a60bb6.../AGENTS.md`) documenta o protocolo completo (`search_workflows` → `get_workflow_details` → `execute_workflow` → `get_workflow_execution`) e o workflow de envio (`0Y4tc5FCvcHJj80j`). |
| Coordenação Geral e Orchestrator encontram essa ferramenta | 🟡 Parcial: confirmado para o Orchestrator (uso explícito e detalhado). O `chief` (Coordenação Geral) só menciona n8n de forma genérica ("responsável pela execução de automações"), sem citar `execute_workflow` por nome — não dá para confirmar pelo texto que ele usa a ferramenta na prática, só que o n8n existe no ecossistema dele. |
| Gateway de WhatsApp está ativo | 🔴 Não verificável desta sessão: é um estado de processo rodando, não algo que aparece no código estático. Confirmar exige perguntar ou checar ao vivo (ex.: `openbot.messaging_list_places` numa sessão do OpenBot). |
| Teste que listava só 50 ferramentas foi corrigido | 🔴 Não encontrado neste repositório (nem "50", nem paginação de lista de ferramentas MCP). Provavelmente vive na configuração do servidor MCP `n8n-lokat` ou no cliente MCP, fora deste repo e fora do alcance desta sessão (credenciais no Keychain, não acessadas). |
| Aprovação de mensagens ainda depende das instruções do agente | ✅ Confirmado por código: não existe nenhum portão técnico incondicional antes de todo envio — `LOKAT_OPEN_OUTBOUND` libera contato direto 1:1 por padrão: a aprovação só entra quando o próprio agente decide pedi-la. |
| Existe `whatsapp-send-approvals`, não comprovado que esteja ligado ao gateway | ✅ Confirmado, com mais detalhe do que o diagnóstico recebido: o módulo é real (`whatsapp-send-approvals.ts`, tabela própria, estados `prepared → authorized → ...`, idempotência) e **tem** um dispatcher real (`whatsapp-approved-send-dispatcher.ts`, chamado por `MessagingService` quando alguém aprova). Mas `sendApprovalPolicy.gatewayUrl`/`jwtSecret` — exigidos antes de qualquer envio real — **só aparecem com valor em testes** (`https://gateway.invalid/send`, `"segredo-de-teste"`); em nenhum ponto do código de inicialização real esses valores são passados. Ou seja: hoje, mesmo que alguém aprove pelo WhatsApp, o código cai no ramo "sem gateway configurado" e não envia nada — não é só "não comprovado", é **não configurado** no que este repositório mostra. |

Conclusão prática, sem mudança em relação à seção 10: o bloqueio do item
5.4 (consentimento/opt-out) continua de pé, e agora há um segundo motivo
técnico (gateway de aprovação sem configuração real) para não construir
envio automático de abordagem pelo OpenBot nesta rodada.

### 11.3 O que foi ligado de verdade ao CRM nesta rodada

Em vez de inventar uma fila de tarefas nova para "mandar para o OpenBot"
(que hoje não tem como ler nem confirmar o recebimento de nada que não
seja uma mensagem de WhatsApp), reaproveitou-se o que o CRM já tem: as
colunas reais `commercial_leads.next_action` e `next_action_at` (as mesmas
que `/operacional/comercial/leads` já lê). Ao confirmar a inclusão de
empresas selecionadas no CRM, a tela oferece uma caixa "Já pedir
diagnóstico ao time" — se marcada, cada lead **novo** (nunca um duplicado
já existente) nasce com `next_action: "Diagnóstico e abordagem (pedido
pela Prospecção)"` e `next_action_at` preenchido. Isso aparece onde a
equipe já olha a próxima ação de qualquer lead; não é uma automação, é uma
marcação visível para alguém do time decidir. Nenhuma mensagem é
preparada, aprovada ou enviada por isso. Implementado em
`src/lib/commercial-leads/ingest-prospect.ts` (parâmetro
`requestDiagnosis`) e na rota `/api/prospeccao/pedidos/[id]/crm`
(`pedir_diagnostico: boolean` no corpo). Testado: 2 casos novos em
`prospeccao.behavioral.test.ts` (marca só o lead novo, nunca o duplicado;
sem a opção marcada, nenhum `next_action` é setado).

### 11.4 O que continua não ligado (e por quê)

- **Delegação de tarefa ao OpenBot a partir do CRM**: ainda não existe
  nenhum mecanismo pelo qual o OpenBot busque ou receba uma tarefa
  estruturada do LOKAT OS. A única via real hoje é uma pessoa lendo o CRM
  (ou o WhatsApp) e agindo — ou, no caso do scraper, o adaptador no Mac lendo
  a ponte (seção 10.4), que é sobre busca de empresas, não sobre
  diagnóstico/abordagem de quem já está no CRM.
- **Aprovação de mensagem conectada ao gateway real**: não é seguro nem seria
  verdadeiro construir essa ligação agora. Faltam, ao mesmo tempo: (a) a
  configuração real de `gatewayUrl`/`jwtSecret` no bootstrap do OpenBot
  (fora do alcance desta sessão — é outro repositório, outra máquina), e
  (b) a política de consentimento do item 5.4, que seria violada por
  qualquer abordagem automática a quem nunca falou com a Lokat.
- **Teste de envio**: nenhuma mensagem foi enviada a empresa nenhuma nesta
  rodada, real ou simulada — não havia nada de novo para testar no envio em
  si, já que esta rodada não abriu nenhum canal de envio novo.

## 12. Diagnóstico do lead pelo OpenBot (2026-12-16, 3ª rodada)

Fecha o que a §11.4 deixou aberto: o pedido de diagnóstico feito na tela
agora chega ao OpenBot, e o resultado volta para o mesmo lead no CRM.
Reaproveita a ponte da §10 (mesmo segredo, mesmo bucket privado, o Mac só
faz chamadas de saída). Nenhum endpoint público novo, nenhuma tabela nova,
nenhum CRM novo.

### 12.1 Fluxo

```
Tela (sessão + papel)                 Site                                      Mac                           OpenBot (local)
"Adicionar ao CRM" + "Já pedir    →  diagnosticos/diag-<lead_id>.json
 diagnóstico", ou "Pedir             (aguardando)
 diagnóstico" num lead já no CRM
                                      /api/prospeccao/ponte  ◀── diagnostico_proximo ── adaptador diagnosticos
                                      (em_analise)                                     grava tarefa.json ──▶ rotina "Diagnóstico de lead"
                                                                                       (API local 127.0.0.1)   do agente Comercial
                                                                                                               lê tarefa.json, escreve
                                                                                       ◀── resultado.json ───  resultado.json (ou falha.json)
                                      ◀── diagnostico_resultado ──
                                      valida → commercial_activities (nota no lead)
                                      → concluido
```

- **Identificador**: `diag-<lead_id>`. Um registro por lead: pedir de novo
  devolve o registro atual; repetir a inclusão no CRM não cria lead nem
  tarefa.
- **Estados**: `aguardando` → `em_analise` → `concluido` | `falhou`.
  `concluido` só depois de o resultado ser validado **e** gravado no CRM.
- **Prazos**: aguardando mais de 24 h (Mac desligado) ou em análise 60 min
  sem sinal de vida viram `falhou` com motivo. O Mac manda sinal de vida a
  cada rodada (30 s) e desiste do agente em 20 min.
- **Nova tentativa** (botão "Tentar de novo", só em `falhou`, até 5): volta
  para `aguardando` com `tentativa + 1`. Retorno atrasado da tentativa
  anterior é recusado (409). Se a análise ficou pronta e só a gravação no
  CRM falhou, a nova tentativa grava no CRM sem chamar o OpenBot de novo.

### 12.2 O que vai e o que volta

Ida (`diagnostico_proximo`): `diagnostico_id`, `tentativa`, `lead_id` e os
dados disponíveis do lead (empresa, telefone, e-mail, origem, interesse,
notas; quando vem da busca: categoria, endereço, site, Instagram, Facebook,
Google Maps, nota e avaliações, Pixel Meta / Google Ads). Fotografia do
momento do pedido, guardada no registro.

Volta (`diagnostico_resultado`), validada no site
(`sanearResultadoDiagnostico`):

| Campo | Regra |
|---|---|
| `encontrado[]` | `{fato, fonte}`. Fonte = link http/https ou `dados do CRM` / `dados da busca`. Fato sem fonte verificável é movido para `a_confirmar` com o aviso "(sem fonte verificável)". |
| `a_confirmar[]` | O que não deu para verificar. |
| `sugestao.diagnostico`, `sugestao.abordagem` | Obrigatórios. Rotulados como sugestão do agente, nunca como fato. |

Resultado inválido → `falhou` com motivo; nada vai ao CRM.

### 12.3 Gravação no CRM

- Uma atividade `nota` em `commercial_activities` do mesmo `lead_id`, com
  três blocos (ENCONTRADO / PRECISA CONFIRMAR / SUGESTÃO DO AGENTE (não é
  fato)) e a frase "nenhuma mensagem foi enviada".
- Se a próxima ação do lead ainda for "Diagnóstico e abordagem (pedido pela
  Prospecção)", troca por "Revisar diagnóstico do OpenBot (Prospecção)".
  Próxima ação definida por alguém do time nunca é sobrescrita.
- A tela de Prospecção mostra a seção **Diagnósticos do OpenBot**
  (andamento, motivo da falha, "Tentar de novo", resultado em três colunas)
  e o selo do diagnóstico no cartão de cada empresa já no CRM.

### 12.4 Lado do Mac e do OpenBot

```
node scripts/prospeccao/adaptador.mjs diagnosticos            # fica consultando (30 s)
node scripts/prospeccao/adaptador.mjs diagnosticos --uma-vez  # uma rodada
node scripts/prospeccao/adaptador.mjs diagnostico             # mostra se o OpenBot está configurado
```

`~/.lokat-prospeccao/.env` (só ids e caminho, nenhum segredo novo):
`LOKAT_OPENBOT_AUTOMACAO_DIR` (pasta `automation` do OpenBot, onde ele
mesmo escreve url e token 0600 da API local), `LOKAT_OPENBOT_AGENT_ID`
(agente Comercial) e `LOKAT_OPENBOT_ROUTINE_ID`. Troca de arquivos em
`~/OpenBot/Shared/Data/lokat-diagnosticos/<id>-t<tentativa>/`.

No OpenBot: rotina **inativa** "Diagnóstico de lead (Prospecção LOKAT OS)"
no agente Comercial, rodando em conversa própria (não no WhatsApp), sem
destino de entrega, disparada só pelo script; automação local ligada só
nesse agente. A instrução da rotina proíbe enviar mensagem, usar
`messaging_post`, executar workflow do n8n (incluindo o gateway),
alterar Trello, CRM ou Drive. O agente nunca recebe o segredo da ponte.

### 12.5 Testes

- `src/lib/prospeccao/__tests__/diagnostico.behavioral.test.ts` (10):
  permissões, fluxo completo, próxima ação preservada, falha + nova
  tentativa + retorno atrasado, resultado inválido, CRM fora do ar, prazos,
  assinatura, inclusão enfileirando só leads novos sem duplicar, links
  perigosos.
- `scripts/prospeccao/__tests__/diagnostico.test.mjs` (7): fila vazia, ida
  e volta uma vez só, falha do agente, prazo do agente, OpenBot fechado,
  disparador só em 127.0.0.1, recusa do site sem reenvio.
- Execução real em 2026-12-16 com o **OpenBot real** (agente Comercial,
  rodando no modelo de reserva claude-haiku-5-5) e **site simulado** em
  memória, lead fictício: disparo → resultado em 15 s, 5 fatos com fonte,
  4 itens a confirmar, sugestão separada; passou no validador do site. No
  banco do OpenBot, o turno usou só dois comandos de arquivo; nenhuma
  mensagem enviada, nenhuma chamada a `messaging_post` ou ao gateway.

### 12.6 Aprovação assinada de mensagens (`whatsapp-send-approvals`)

Estado real, conferido no código do OpenBot local (arquivos ainda não
versionados de outra sessão, não alterados aqui):

- O módulo e o dispatcher existem e os testes deles passam (12/12): rascunho
  preparado duas vezes não vira dois envios; "sim" sem envio pendente segue
  como mensagem normal; aceito não é marcado como entregue.
- **Não está ligado ao gateway real.** `sendApprovalPolicy` não é passado
  em nenhum ponto de `src/main`: sem `gatewayUrl`/`jwtSecret`, uma
  aprovação termina sem envio.
- **O gateway n8n `0Y4tc5FCvcHJj80j` não fala o protocolo do dispatcher**:
  o dispatcher manda `Authorization: Bearer <JWT assinado>` com corpo `{}`
  e exige resposta `{approvalId, claimId, correlationId, status,
  providerMessageId}`; o gateway recebe Basic Auth com
  `{event_id, acao, destino, texto}`. Ligar os dois exige um nó novo no n8n
  que valide o JWT e devolva esse formato: mudança de workflow, fora deste
  repositório e sem acesso ao n8n nesta sessão. Por isso nada foi ligado e
  nenhum envio foi testado.

## 13. Coleta parada na fila e tela reorganizada (2026-12-16, 4ª rodada)

**Busca de alimentação parada em "Na fila".** Causa: no Mac só rodava o
serviço `com.lokat.prospeccao-diagnosticos` (`adaptador.mjs diagnosticos`).
Ninguém rodava `adaptador.mjs ponte`, que é o processo que busca as coletas.
A fila e o pedido estavam corretos. Rodando `ponte --uma-vez`, o pedido
`lokat-floriano-pi-20261216-2d5a22` (hamburgueria, pizzaria, padaria,
lanchonete, sorveteria) terminou em 76 s com 192 empresas (127 com telefone),
e o resultado foi gravado no bucket às 20:55 UTC. Nada foi gravado no CRM.

- Para a coleta funcionar sozinha, o Mac precisa de um serviço igual ao de
  diagnósticos rodando `adaptador.mjs ponte` (`com.lokat.prospeccao-ponte`,
  KeepAlive, log em `~/Library/Logs/lokat/`). Ele ainda não está instalado:
  sem ele, cada busca nova fica na fila até alguém rodar `ponte`.
- `ponte` agora encerra limpo com SIGTERM (launchd), como `diagnosticos`.

**CRM de produção vazio.** Em 16/12, `commercial_leads` e
`commercial_activities` tinham 0 linhas. O teste real de diagnóstico precisa
de um lead no CRM: incluir uma empresa pela tela, com "Já pedir diagnóstico".

**Tela.** Tem os números do momento no topo (buscas em andamento, empresas na
última busca, diagnósticos em andamento, para revisar, falharam). Embaixo, uma
coluna lateral com as buscas e os diagnósticos, e a busca aberta ao lado. Os
diagnósticos são separados em abas (Para revisar, Em andamento, Falharam), e a
tela abre na aba que mais precisa de atenção. "Nova busca" fica recolhida
(abre sozinha só quando ainda não há nenhuma busca) e as opções avançadas
(profundidade, leitura de sites, sinais de anúncio) também. A aba de
empresas marcadas com a bandeira passou a se chamar "Marcadas", para não
confundir com "Para revisar" dos diagnósticos. Em `globals.css`, o divisor
de lista do tema escuro agora vale para a borda de baixo do Tailwind v4 (antes
aparecia uma linha quase branca entre itens).
