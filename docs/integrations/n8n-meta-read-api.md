# API interna de leitura Meta para n8n

Status: implementada no código; exige configuração de credencial e deploy para ficar disponível.

## Decisão técnica

O n8n usa um endpoint novo, aditivo e somente `GET`, em vez de reutilizar
`/api/meta/campaigns` ou `/api/meta/insights`. As rotas existentes continuam
dependendo da sessão Supabase do navegador e não foram alteradas.

A nova fronteira usa uma credencial dedicada entre serviços, independente de
cookie e de `supabase.auth.getUser()`. O cliente Supabase com service role é
usado somente depois da autenticação e somente para duas leituras:

1. confirmar que `ad_account_id` está vinculado ao `client_id` em
   `client_meta_assets`;
2. obter a conexão Meta exata desse vínculo em `meta_connections`.

O token da Meta permanece no servidor e não aparece na resposta, em mensagens
de erro ou em logs. O endpoint não possui `POST`, `PUT`, `PATCH` ou `DELETE` e
não chama nenhuma operação de mutação da Marketing API.

## Contrato HTTP

### Inventário de contas autorizadas

`GET /api/internal/meta/ad-accounts`

Usa o mesmo header `Authorization`. Retorna somente contas explicitamente
vinculadas a clientes, com conexão ativa, não expirada e escopo `ads_read` ou
`ads_management`. O parâmetro opcional `client_id` limita o inventário a um
cliente. A resposta contém `client_id`, `client_name`, `ad_account_id` e
`ad_account_label`; nunca contém token ou identificador interno da conexão.

### Campanhas e métricas

`GET /api/internal/meta/campaigns`

Header obrigatório:

```text
Authorization: Bearer <LOKAT_META_READ_API_KEY>
```

Query obrigatória:

| Campo | Formato | Regra |
| --- | --- | --- |
| `client_id` | texto | empresa autorizada para a automação |
| `ad_account_id` | dígitos ou `act_` + dígitos | deve estar vinculada ao mesmo `client_id` |
| `since` | `YYYY-MM-DD` | início inclusivo |
| `until` | `YYYY-MM-DD` | fim inclusivo; janela máxima de 93 dias |

Resposta `200`:

```json
{
  "ok": true,
  "client_id": "<client-id>",
  "ad_account_id": "123456789",
  "account": {
    "name": "Conta",
    "currency": "BRL",
    "timezoneName": "America/Fortaleza"
  },
  "period": { "since": "2026-11-01", "until": "2026-11-07" },
  "queriedAt": "2026-12-02T18:00:00.000Z",
  "campaigns": [],
  "total": 0
}
```

Erros estáveis para o workflow: `400` (`missing_params`, `invalid_scope` ou
`invalid_period`), `401` (`unauthorized`), `403` (`read_scope_not_granted`),
`404` (`scope_not_found`), `409` (`connection_unavailable` ou
`connection_expired`), `429` (`limite`) e `5xx` para indisponibilidade de
configuração, banco ou provedor. A resposta sempre usa `Cache-Control:
no-store`.

## Configuração da credencial

1. Gere uma credencial aleatória de pelo menos 32 caracteres em um gerenciador
   de segredos; por exemplo, localmente: `openssl rand -base64 48`.
2. Cadastre o valor como `LOKAT_META_READ_API_KEY` no ambiente de servidor do
   LOKAT OS. Não use prefixo `NEXT_PUBLIC_`.
3. Cadastre o mesmo valor no n8n como credencial **Header Auth**, header
   `Authorization`, valor `Bearer <credencial>`. Não grave o valor no workflow.
4. Faça o deploy/redeploy do LOKAT OS e teste primeiro com uma conta vinculada
   de homologação.

O endpoint também requer as variáveis de servidor já usadas pela integração:
`NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` e a configuração Meta
existente. Nenhum valor secreto deve ser enviado em chat, commit, parâmetro de
URL ou saída do n8n.

## Exemplo do nó HTTP Request

- Method: `GET`
- URL: `https://www.lokat.com.br/api/internal/meta/campaigns`
- Authentication: credencial Header Auth descrita acima
- Query Parameters: `client_id`, `ad_account_id`, `since`, `until`
- Response Format: JSON
- Never Error: desativado, para o fluxo tratar os status HTTP explicitamente

O workflow deve manter `client_id` e `ad_account_id` juntos na configuração do
cliente. Nunca deve aceitar um `ad_account_id` solto vindo de webhook público.
