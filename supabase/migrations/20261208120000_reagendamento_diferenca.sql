-- Reagendamento com duração maior: o cliente paga só a diferença.
-- Enquanto ele paga, uma reserva nova (pendente, expira em 30 min) segura o
-- horário novo e aponta para a original em reagenda_de. Quando o pagamento
-- entra, a original é cancelada e a nova passa a valer. Se não pagar, a nova
-- expira e a original continua como estava.

alter table reservas
  add column reagenda_de uuid references reservas(id) on delete set null;

comment on column reservas.reagenda_de is
  'Reserva original substituída por esta quando o pagamento da diferença do reagendamento for confirmado.';

create index reservas_reagenda_de_idx on reservas (reagenda_de) where reagenda_de is not null;

-- Só o servidor (service role) cria esse vínculo.
create or replace function trava_reagenda_de()
returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if meu_tipo() is distinct from 'cliente' then
    return new;
  end if;
  if (tg_op = 'INSERT' and new.reagenda_de is not null)
     or (tg_op = 'UPDATE' and new.reagenda_de is distinct from old.reagenda_de) then
    raise exception 'Alteração de reagendamento não permitida.';
  end if;
  return new;
end;
$$;

create trigger trava_reagenda_de
  before insert or update on reservas
  for each row execute function trava_reagenda_de();
