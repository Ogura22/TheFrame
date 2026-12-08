-- 1) Fecha dois caminhos para um usuário comum virar super_admin.
-- 2) Deixa o cliente enxergar os horários ocupados por outros clientes.

-- ---------- 1a. Cadastro: tipo vem só do app_metadata ----------
-- O handle_new_user lia o tipo de raw_user_meta_data, que o próprio navegador
-- envia no signUp público — qualquer um podia se cadastrar como super_admin.
-- raw_app_meta_data só pode ser escrito com a service role (Admin API).

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  tipo_resolvido tipo_perfil;
  clinica_resolvida uuid;
begin
  tipo_resolvido := coalesce((new.raw_app_meta_data->>'tipo')::tipo_perfil, 'cliente');

  clinica_resolvida := nullif(new.raw_app_meta_data->>'clinica_id', '')::uuid;

  -- Cliente pode escolher a clínica no cadastro (link específico da clínica).
  if clinica_resolvida is null and tipo_resolvido = 'cliente' then
    clinica_resolvida := nullif(new.raw_user_meta_data->>'clinica_id', '')::uuid;
  end if;

  if clinica_resolvida is null and tipo_resolvido = 'cliente' then
    select id into clinica_resolvida
    from clinicas
    where (select count(*) from clinicas) = 1
    limit 1;
  end if;

  insert into public.perfis (
    id, tipo, clinica_id, nome, email, celular, especialidade, cpf, registro_profissional
  )
  values (
    new.id,
    tipo_resolvido,
    clinica_resolvida,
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

-- ---------- 1b. Perfil: usuário não muda o próprio papel ----------
-- As policies "usuario edita o proprio perfil" e "usuario cria o proprio
-- perfil" liberam todas as colunas, inclusive tipo e clinica_id.
-- Servidor (service role / triggers do Auth: auth.uid() nulo) e super admin
-- continuam podendo tudo.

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
     or new.clinica_id is distinct from old.clinica_id
     or new.asaas_customer_id is distinct from old.asaas_customer_id
     or (old.cpf is not null and new.cpf is distinct from old.cpf) then
    raise exception 'Alteração não permitida neste campo do perfil.';
  end if;
  return new;
end;
$$;

create trigger protege_campos_perfil
  before insert or update on perfis
  for each row execute function protege_campos_perfil();

-- ---------- 2. Horários ocupados ----------
-- O RLS só mostra ao cliente as reservas dele, então a grade de horários não
-- marcava as dos outros. Esta função devolve apenas início/fim (sem quem
-- reservou) das reservas que ocupam a sala no dia, para usuários da mesma
-- clínica.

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
    and (s.clinica_id = minha_clinica() or meu_tipo() = 'super_admin')
  order by r.hora_inicio;
$$;

revoke execute on function horarios_ocupados(uuid, date, uuid) from public, anon;
grant execute on function horarios_ocupados(uuid, date, uuid) to authenticated;
