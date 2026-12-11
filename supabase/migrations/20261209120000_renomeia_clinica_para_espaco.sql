-- Rebrand: "clínica" vira "espaço" (espaço de coworking) e o papel
-- "clinica_admin" vira "anfitriao".
--
-- ATENÇÃO: o site em produção (Vercel, branch master) ainda usa os nomes
-- antigos. Aplique esta migration SOMENTE junto com o deploy desta branch,
-- senão o site atual quebra. O Supabase é o mesmo para localhost e Vercel.
--
-- O que acompanha o RENAME sozinho: policies de RLS, foreign keys, índices e
-- triggers (o Postgres guarda referências por OID, não por nome).
-- O que NÃO acompanha: corpo de funções (texto). Por isso as funções
-- handle_new_user, protege_campos_perfil e horarios_ocupados são recriadas
-- abaixo com os nomes novos.

begin;

-- 1. Tabela e colunas -------------------------------------------------------
alter table clinicas rename to espacos;

do $$
declare
  r record;
begin
  for r in
    select table_name
    from information_schema.columns
    where table_schema = 'public' and column_name = 'clinica_id'
  loop
    execute format('alter table public.%I rename column clinica_id to espaco_id', r.table_name);
  end loop;
end $$;

alter index if exists reservas_clinica_sala_dia_idx rename to reservas_espaco_sala_dia_idx;

-- 2. Papel de perfil --------------------------------------------------------
alter type tipo_perfil rename value 'clinica_admin' to 'anfitriao';

-- 3. Função auxiliar de RLS (policies e storage a referenciam por OID) -------
alter function minha_clinica() rename to meu_espaco;

-- O corpo de uma função SQL é guardado como texto: o rename da coluna não o
-- acompanha. Sem isto, toda policy que chama meu_espaco() falha com
-- 'column "clinica_id" does not exist'.
create or replace function meu_espaco()
returns uuid
language sql stable security definer set search_path = public as $$
  select espaco_id from perfis where id = auth.uid();
$$;

-- 4. Funções com corpo em texto, recriadas com os nomes novos ---------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  tipo_resolvido tipo_perfil;
  espaco_resolvido uuid;
begin
  -- Tipo e espaço só vêm do app_metadata (escrito apenas com a service role).
  tipo_resolvido := coalesce((new.raw_app_meta_data->>'tipo')::tipo_perfil, 'cliente');

  espaco_resolvido := nullif(new.raw_app_meta_data->>'espaco_id', '')::uuid;

  -- Cliente pode escolher o espaço no cadastro (link específico do espaço).
  if espaco_resolvido is null and tipo_resolvido = 'cliente' then
    espaco_resolvido := nullif(new.raw_user_meta_data->>'espaco_id', '')::uuid;
  end if;

  -- Se só existe um espaço no sistema, o cliente é vinculado a ele.
  if espaco_resolvido is null and tipo_resolvido = 'cliente' then
    select id into espaco_resolvido
    from espacos
    where (select count(*) from espacos) = 1
    limit 1;
  end if;

  insert into public.perfis (
    id, tipo, espaco_id, nome, email, celular, especialidade, cpf, registro_profissional
  )
  values (
    new.id,
    tipo_resolvido,
    espaco_resolvido,
    coalesce(new.raw_user_meta_data->>'nome', new.email),
    new.email,
    new.raw_user_meta_data->>'celular',
    new.raw_user_meta_data->>'especialidade',
    new.raw_user_meta_data->>'cpf',
    new.raw_user_meta_data->>'registro_profissional'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create or replace function protege_campos_perfil()
returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or meu_tipo() = 'super_admin' then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.tipo := 'cliente';
    new.asaas_customer_id := null;
    return new;
  end if;

  if new.tipo is distinct from old.tipo
     or new.espaco_id is distinct from old.espaco_id
     or new.asaas_customer_id is distinct from old.asaas_customer_id
     or (old.cpf is not null and new.cpf is distinct from old.cpf) then
    raise exception 'Alteração não permitida neste campo do perfil.';
  end if;
  return new;
end;
$$;

create or replace function horarios_ocupados(
  p_sala_id uuid,
  p_dia date,
  p_ignorar_reserva uuid default null
)
returns table (hora_inicio time, hora_fim time)
language sql stable security definer set search_path = public as $$
  select r.hora_inicio, r.hora_fim
  from reservas r
  join salas s on s.id = r.sala_id
  where r.sala_id = p_sala_id
    and r.dia = p_dia
    and r.status <> 'cancelada'
    and (r.status = 'confirmada' or r.expira_em is null or r.expira_em > now())
    and (p_ignorar_reserva is null or r.id <> p_ignorar_reserva)
    and (s.espaco_id = meu_espaco() or meu_tipo() = 'super_admin')
  order by r.hora_inicio;
$$;

revoke execute on function horarios_ocupados(uuid, date, uuid) from public, anon;
grant execute on function horarios_ocupados(uuid, date, uuid) to authenticated;

commit;
