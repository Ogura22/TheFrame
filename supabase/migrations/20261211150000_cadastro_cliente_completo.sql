-- Cadastro de cliente completo: além de nome e celular, o cadastro envia
-- profissão, CPF, registro profissional e endereço. O trigger passa a gravar
-- também o endereço de cobrança e guarda o CPF só com dígitos.
-- Pode rodar mais de uma vez.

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
    id, tipo, espaco_id, nome, email, celular, especialidade, cpf,
    registro_profissional, endereco_cobranca
  )
  values (
    new.id,
    tipo_resolvido,
    espaco_resolvido,
    coalesce(new.raw_user_meta_data->>'nome', new.email),
    new.email,
    new.raw_user_meta_data->>'celular',
    new.raw_user_meta_data->>'especialidade',
    nullif(regexp_replace(coalesce(new.raw_user_meta_data->>'cpf', ''), '\D', '', 'g'), ''),
    new.raw_user_meta_data->>'registro_profissional',
    new.raw_user_meta_data->>'endereco_cobranca'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;
