-- Duas funções do anfitrião:
-- 1. Cancelar qualquer reserva do espaço. O cliente vê a reserva como
--    "cancelada pelo anfitrião" e combina o estorno com ele.
-- 2. Reservar horário na própria agenda, sem custo (uso interno).
--
-- Pode rodar mais de uma vez.

begin;

alter table reservas
  add column if not exists cancelada_por text,
  add column if not exists uso_interno boolean not null default false,
  add column if not exists titulo text;

alter table reservas drop constraint if exists reservas_cancelada_por_check;
alter table reservas
  add constraint reservas_cancelada_por_check
  check (cancelada_por is null or cancelada_por in ('cliente', 'anfitriao'));

comment on column reservas.cancelada_por is
  'Quem cancelou pelo app: cliente ou anfitriao. Nulo em cancelamentos automáticos.';
comment on column reservas.uso_interno is
  'Horário reservado pelo próprio anfitrião, sem cobrança.';
comment on column reservas.titulo is
  'Descrição opcional de uma reserva de uso interno (ex.: manutenção).';

-- Cancelamentos feitos antes desta coluna foram todos pelo cliente.
update reservas
   set cancelada_por = 'cliente'
 where cancelada_em is not null and cancelada_por is null;

-- O cliente continua sem gravar nenhum campo de cancelamento/estorno, e
-- também não pode marcar uma reserva como uso interno (sem custo).
create or replace function trava_cancelamento_reserva()
returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if meu_tipo() is distinct from 'cliente' then
    return new;
  end if;
  if (tg_op = 'INSERT' and (new.cancelada_em is not null
                            or new.valor_estorno is not null
                            or new.estorno_realizado_em is not null
                            or new.cancelada_por is not null
                            or new.uso_interno))
     or (tg_op = 'UPDATE' and (new.cancelada_em is distinct from old.cancelada_em
                               or new.valor_estorno is distinct from old.valor_estorno
                               or new.estorno_realizado_em is distinct from old.estorno_realizado_em
                               or new.cancelada_por is distinct from old.cancelada_por
                               or new.uso_interno is distinct from old.uso_interno)) then
    raise exception 'Alteração de cancelamento não permitida.';
  end if;
  return new;
end;
$$;

commit;
