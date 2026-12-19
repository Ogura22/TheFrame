-- Virada do Asaas: sandbox → produção.
--
-- NÃO é migração: roda UMA vez, à mão, no SQL Editor do Supabase de
-- PRODUÇÃO, logo depois de trocar ASAAS_API_KEY e ASAAS_WEBHOOK_TOKEN na
-- Vercel (ambiente Production). Nunca rodar no Supabase de testes.
--
-- Tudo o que aponta para o sandbox deixa de valer em produção:
--   - clientes, carteiras e assinaturas do sandbox não existem lá;
--   - cobranças de teste ainda abertas não podem segurar horário.
-- Nada é apagado: reservas pagas e o histórico continuam como estão.

begin;

-- 1. Reservas aguardando pagamento de teste: cancelam e liberam o horário.
--    Cancelamento automático: cancelada_em fica nulo, como na falta de
--    pagamento. A reserva original de um reagendamento pendente continua
--    valendo.
update reservas
set status = 'cancelada',
    pagamento_url = null,
    expira_em = null
where status = 'pendente'
  and pago = false;

-- 2. Assinaturas de plano feitas no sandbox: encerram. Em produção não há
--    cobrança recorrente para elas; o cliente assina de novo, já pagando de
--    verdade.
update assinaturas
set status = 'cancelada',
    encerra_em = current_date,
    proximo_plano_id = null,
    pagamento_url = null
where asaas_subscription_id is not null
  and status <> 'cancelada';

update assinaturas
set asaas_subscription_id = null
where asaas_subscription_id is not null;

-- 3. Clientes do Asaas: são recriados em produção no próximo pagamento.
update perfis
set asaas_customer_id = null
where asaas_customer_id is not null;

-- 4. Carteiras dos espaços: o admin cadastra o Wallet ID de PRODUÇÃO de
--    cada espaço em Admin → Espaços. Até lá o espaço não recebe online
--    (o app avisa o cliente em vez de cobrar).
update espacos
set asaas_wallet_id = null
where asaas_wallet_id is not null;

-- Conferência: tudo deve dar zero.
select
  (select count(*) from reservas where status = 'pendente' and pago = false) as reservas_pendentes,
  (select count(*) from assinaturas where asaas_subscription_id is not null) as assinaturas_sandbox,
  (select count(*) from perfis where asaas_customer_id is not null) as clientes_sandbox,
  (select count(*) from espacos where asaas_wallet_id is not null) as carteiras_sandbox;

commit;
