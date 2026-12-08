-- Cancelamento pelo cliente segundo a política da clínica. O app calcula o
-- estorno devido e guarda aqui; o estorno em si é combinado com a clínica.

alter table reservas
  add column cancelada_em timestamptz,
  add column valor_estorno numeric;

comment on column reservas.cancelada_em is
  'Quando o cliente cancelou a reserva pelo app (nulo em cancelamentos automáticos, como falta de pagamento ou reagendamento).';
comment on column reservas.valor_estorno is
  'Estorno devido ao cliente segundo a política de cancelamento, a ser combinado com a clínica.';

-- Só o servidor (service role) grava esses campos.
create or replace function trava_cancelamento_reserva()
returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if meu_tipo() is distinct from 'cliente' then
    return new;
  end if;
  if (tg_op = 'INSERT' and (new.cancelada_em is not null or new.valor_estorno is not null))
     or (tg_op = 'UPDATE' and (new.cancelada_em is distinct from old.cancelada_em
                               or new.valor_estorno is distinct from old.valor_estorno)) then
    raise exception 'Alteração de cancelamento não permitida.';
  end if;
  return new;
end;
$$;

create trigger trava_cancelamento_reserva
  before insert or update on reservas
  for each row execute function trava_cancelamento_reserva();
