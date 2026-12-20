-- Contrato de locação de verdade: modelo por espaço com versões, dados do
-- cliente preenchidos automaticamente e aceite eletrônico registrado pelo
-- servidor (contrato geral uma vez por versão + Anexo de Uso Eventual por
-- reserva).
-- Pode rodar mais de uma vez.

-- 1. Dados do cliente que o contrato exige -----------------------------------
alter table perfis add column if not exists nacionalidade text;
alter table perfis add column if not exists estado_civil text;
alter table perfis add column if not exists rg text;
alter table perfis add column if not exists rg_orgao text;
alter table perfis add column if not exists cep text;

-- O cadastro passa a enviar esses campos também.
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
    registro_profissional, endereco_cobranca,
    nacionalidade, estado_civil, rg, rg_orgao, cep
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
    new.raw_user_meta_data->>'endereco_cobranca',
    new.raw_user_meta_data->>'nacionalidade',
    new.raw_user_meta_data->>'estado_civil',
    new.raw_user_meta_data->>'rg',
    new.raw_user_meta_data->>'rg_orgao',
    nullif(regexp_replace(coalesce(new.raw_user_meta_data->>'cep', ''), '\D', '', 'g'), '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

-- 2. Modelo de contrato com versões -------------------------------------------
-- Cada publicação é uma linha nova; a de maior versão é a vigente.
alter table contratos add column if not exists versao int not null default 1;
alter table contratos add column if not exists publicado_por uuid references perfis(id) on delete set null;
create unique index if not exists contratos_espaco_versao_idx on contratos (espaco_id, versao);

-- O modelo traz dados pessoais da locadora: só a equipe do espaço, o super
-- admin e os clientes DO PRÓPRIO espaço podem ler (antes: qualquer um).
drop policy if exists "clientes leem contrato da clinica" on contratos;
drop policy if exists "clientes leem contrato do espaco" on contratos;
create policy "clientes leem contrato do espaco" on contratos for select
  to authenticated
  using (espaco_id = meu_espaco());

-- 3. Aceites -------------------------------------------------------------------
-- tipo: 'contrato' (aceite do contrato geral, uma vez por versão) ou 'anexo'
-- (Anexo de Uso Eventual de uma reserva). texto: o documento exato aceito.
alter table aceites_contrato add column if not exists tipo text not null default 'contrato';
alter table aceites_contrato add column if not exists texto text;
alter table aceites_contrato add column if not exists versao int;
alter table aceites_contrato drop constraint if exists aceites_contrato_tipo_check;
alter table aceites_contrato add constraint aceites_contrato_tipo_check
  check (tipo in ('contrato', 'anexo'));
create index if not exists aceites_contrato_usuario_idx on aceites_contrato (usuario_id, contrato_id);
create index if not exists aceites_contrato_reserva_idx on aceites_contrato (reserva_id);

-- O aceite vale como prova: só o servidor grava (com IP real e o texto
-- exato). O cliente só lê os seus.
drop policy if exists "aceite e so do proprio usuario" on aceites_contrato;
drop policy if exists "cliente le seus aceites" on aceites_contrato;
create policy "cliente le seus aceites" on aceites_contrato for select
  to authenticated
  using (usuario_id = auth.uid());
