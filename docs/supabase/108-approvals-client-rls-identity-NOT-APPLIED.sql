-- ============================================================
-- LOKAT OS — SQL 108 · Corrige a RLS de cliente em `approvals`
-- (current_client_id() -> get_my_client_id()) e remove INSERT/UPDATE
-- diretos do cliente
-- STATUS: DB MIGRATION PENDING -- NÃO APLICADA. Tentativa de aplicação
-- via apply_migration recusada pelo controle automático de permissão
-- na missão PROMPT LKT 24 (2026-11-29) -- a recusa foi respeitada, sem
-- nenhuma tentativa de contorná-la por outra ferramenta/credencial.
--
-- ACHADO (PROMPT LKT 24, seção 9) — confirmado por `pg_policies` em
-- Production: as policies de CLIENTE em `approvals` (SELECT/INSERT/
-- UPDATE) ainda usam `current_client_id()`, que resolve
-- `clients.owner_id = auth.uid()`. Já confirmado em rodadas anteriores
-- (LKT22) que NENHUM profile `cliente` real tem esse vínculo -- o
-- modelo real é `profiles.client_id`. Na prática essas 3 policies são
-- hoje CÓDIGO MORTO: nunca casam para nenhum cliente real.
--
-- Isto não é uma vulnerabilidade ativa hoje (confirmado por grep em todo
-- o código ativo desta frente -- nenhuma escrita cliente->approvals
-- passa pelo navegador fora da rota de servidor com service role,
-- `POST /api/client/approvals/[id]/decision`). MAS é segurança por
-- acidente, não por desenho: se `current_client_id()` for um dia
-- alinhada por outro motivo (ex.: alguém populando `clients.owner_id`
-- pra outra finalidade), a policy de UPDATE abaixo voltaria a valer
-- SEM nenhuma das regras de negócio que `recordClientApprovalDecision`
-- aplica (sem checar status='aguardando' -> reabre a corrida já
-- fechada na aplicação; sem exigir comentário em alteracao_solicitada;
-- sem checar `sharedWithClient` -> reabre o gap "not_shared" já
-- fechado). Nenhum caminho legítimo do app precisa dessas duas policies
-- de escrita -- todas as decisões já passam por service role.
--
-- A função correta já existe e já é usada por outras tabelas reais
-- (client_projects/client_project_tasks usam o mesmo modelo inline):
--   get_my_client_id() -- prioridade profiles.client_id, depois
--   client_invites.accepted_by (confirmado por leitura direta do código
--   da função via pg_proc).
--
-- NUNCA aplicado em Production/banco compartilhado nesta missão.
-- ============================================================

begin;

drop policy if exists "approvals: cliente insere o próprio" on public.approvals;
drop policy if exists "approvals: cliente atualiza (feedback)" on public.approvals;

drop policy if exists "approvals: cliente vê o próprio" on public.approvals;
create policy "approvals: cliente vê o próprio"
  on public.approvals
  for select
  using (client_id = public.get_my_client_id());

commit;

-- ROLLBACK (caso precise desfazer depois de aplicar):
--
-- begin;
-- drop policy if exists "approvals: cliente vê o próprio" on public.approvals;
-- create policy "approvals: cliente vê o próprio"
--   on public.approvals for select using (client_id = current_client_id());
-- create policy "approvals: cliente insere o próprio"
--   on public.approvals for insert with check (client_id = current_client_id());
-- create policy "approvals: cliente atualiza (feedback)"
--   on public.approvals for update using (client_id = current_client_id());
-- commit;

-- ESCOPO EXPLICITAMENTE FORA DESTE ARQUIVO: o mesmo padrão
-- `current_client_id()` também aparece em `content_items` e
-- `onboarding_profiles` (confirmado na mesma consulta a pg_policies).
-- Não tocado aqui -- o PROMPT LKT 24 pede preservar o fluxo de conteúdo
-- existente, e uma correção nessas duas tabelas exigiria validar
-- separadamente o fluxo de aprovação por token público em
-- /aprovar/[token] (que não depende de current_client_id -- usa
-- public_token -- mas merece seu próprio teste antes de qualquer
-- mudança de RLS na mesma tabela). Fica documentado como frente futura,
-- nunca corrigido por suposição.
