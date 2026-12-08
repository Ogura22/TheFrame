-- Controle de estornos: a clínica marca quando devolveu o valor ao cliente,
-- e o cliente vê o estorno como realizado.

alter table reservas add column estorno_realizado_em timestamptz;

comment on column reservas.estorno_realizado_em is
  'Quando a clínica confirmou que devolveu valor_estorno ao cliente. Nulo = estorno pendente.';

-- O cliente não grava nenhum campo de cancelamento/estorno; a clínica marca
-- o estorno pela RLS "reservas da clinica".
create or replace function trava_cancelamento_reserva()
returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if meu_tipo() is distinct from 'cliente' then
    return new;
  end if;
  if (tg_op = 'INSERT' and (new.cancelada_em is not null
                            or new.valor_estorno is not null
                            or new.estorno_realizado_em is not null))
     or (tg_op = 'UPDATE' and (new.cancelada_em is distinct from old.cancelada_em
                               or new.valor_estorno is distinct from old.valor_estorno
                               or new.estorno_realizado_em is distinct from old.estorno_realizado_em)) then
    raise exception 'Alteração de cancelamento não permitida.';
  end if;
  return new;
end;
$$;
