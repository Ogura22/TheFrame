-- Pagamento de reservas via Asaas (Pix e cartão), com split direto para a clínica.

-- Carteira Asaas da clínica: recebe a parte dela de cada pagamento (split).
alter table clinicas add column asaas_wallet_id text;

-- Cliente correspondente no Asaas, criado no primeiro pagamento.
alter table perfis add column asaas_customer_id text;

alter table reservas
  add column asaas_payment_id text unique,
  add column pagamento_url text,
  add column pagamento_metodo text check (pagamento_metodo in ('pix', 'cartao')),
  add column valor_total numeric,
  add column expira_em timestamptz;

comment on column reservas.valor_total is
  'Total cobrado do cliente (sala + comissão + taxa + itens). reservas.valor continua sendo só a sala.';
comment on column reservas.expira_em is
  'Até quando uma reserva pendente segura o horário aguardando pagamento. Nulo = não expira.';

-- ---------- Cliente não pode se marcar como pago ----------
-- A policy "cliente ve e cria suas reservas" libera insert/update de todas as
-- colunas. Sem esta trava, um cliente conseguiria gravar pago = true direto
-- pelo navegador. Quem confirma pagamento é o servidor (service role, em que
-- meu_tipo() é nulo) ou a própria clínica.

create or replace function trava_pagamento_reserva()
returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if meu_tipo() is distinct from 'cliente' then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.pago or new.status = 'confirmada'
       or new.asaas_payment_id is not null or new.valor_total is not null then
      raise exception 'Reserva só é confirmada após o pagamento.';
    end if;
    return new;
  end if;

  if (new.pago and not old.pago)
     or (new.status = 'confirmada' and old.status <> 'confirmada')
     or new.asaas_payment_id is distinct from old.asaas_payment_id
     or new.pagamento_url is distinct from old.pagamento_url
     or new.valor_total is distinct from old.valor_total
     or new.expira_em is distinct from old.expira_em then
    raise exception 'Alteração de pagamento não permitida.';
  end if;
  return new;
end;
$$;

create trigger trava_pagamento_reserva
  before insert or update on reservas
  for each row execute function trava_pagamento_reserva();
