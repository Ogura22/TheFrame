-- Assinaturas de planos cobradas pelo Asaas (cartão, recorrência mensal).
--
-- Ciclo de vida da assinatura:
--   pendente      criada no Asaas, aguardando o 1º pagamento (ainda não vale)
--   ativa         paga; vale até proxima_cobranca (ou até encerra_em, se o
--                 cliente cancelou: mantém o plano até o fim do ciclo pago)
--   inadimplente  a mensalidade venceu sem pagamento; volta às regras do avulso
--                 até o Asaas conseguir cobrar
--   cancelada     encerrada
--
-- Só o servidor (service role) cria e altera assinaturas: antes o cliente
-- podia inserir uma assinatura direto pelo navegador, sem pagar.

alter type status_assinatura add value if not exists 'pendente';
alter type status_assinatura add value if not exists 'inadimplente';

alter table assinaturas
  add column if not exists asaas_subscription_id text,
  -- Fatura do 1º pagamento (cartão no checkout do Asaas).
  add column if not exists pagamento_url text,
  -- Cancelamento agendado: o plano vale até esta data (fim do ciclo pago).
  add column if not exists encerra_em date,
  -- Troca agendada: passa a valer no próximo ciclo pago.
  add column if not exists proximo_plano_id uuid references planos(id) on delete set null,
  -- Último pagamento do Asaas já processado (o webhook pode repetir eventos).
  add column if not exists ultimo_pagamento_id text;

create index if not exists assinaturas_asaas_subscription_idx
  on assinaturas (asaas_subscription_id);

-- Horas da reserva cobertas pelo pacote do plano (Flex), sem cobrança.
alter table reservas
  add column if not exists horas_plano numeric not null default 0;

-- Assinaturas criadas antes desta mudança nunca foram pagas: encerra.
update assinaturas set status = 'cancelada'
  where asaas_subscription_id is null and status = 'ativa';

-- Cliente só lê as próprias assinaturas.
drop policy if exists "assinaturas do cliente" on assinaturas;
drop policy if exists "cliente le suas assinaturas" on assinaturas;
create policy "cliente le suas assinaturas" on assinaturas for select
  using (cliente_id = auth.uid());
