-- Desativação temporária de salas: a sala some da escolha do cliente e não
-- aceita reservas novas até ser reativada. Reservas já feitas continuam
-- valendo (o anfitrião cancela as que precisar).
--
-- Pode rodar mais de uma vez.

alter table salas add column if not exists ativa boolean not null default true;

comment on column salas.ativa is
  'Falso = sala desativada temporariamente: fora da escolha do cliente e sem reservas novas.';
