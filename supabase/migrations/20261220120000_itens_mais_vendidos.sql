-- Itens mais vendidos do espaço, para destacar no checkout ("Mais vendido").
--
-- O cliente não lê as reservas dos outros (RLS); esta função devolve só o
-- total vendido por item do PRÓPRIO espaço de quem chama, sem nenhum dado de
-- reserva ou de cliente. Considera reservas pagas dos últimos 90 dias.
-- Pode rodar mais de uma vez.

create or replace function itens_mais_vendidos()
returns table (item_id uuid, vendidos bigint)
language sql stable security definer set search_path = public as $$
  select ri.item_id, sum(ri.quantidade)::bigint as vendidos
  from reserva_itens ri
  join reservas r on r.id = ri.reserva_id
  join itens i on i.id = ri.item_id
  where r.pago
    and r.status <> 'cancelada'
    and r.created_at > now() - interval '90 days'
    and i.espaco_id = meu_espaco()
  group by ri.item_id
  order by vendidos desc;
$$;

revoke execute on function itens_mais_vendidos() from public, anon;
grant execute on function itens_mais_vendidos() to authenticated;
