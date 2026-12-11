-- Cadastro público de anfitriões: o espaço nasce "pendente" e só aparece como
-- ativo depois que um super admin aprova. Espaços já existentes ficam
-- "aprovado". Também troca cnpj por documento (anfitrião pode ser pessoa
-- física, com CPF).
--
-- Rode DEPOIS de 20261209120000_renomeia_clinica_para_espaco.sql.

begin;

create type aprovacao_espaco as enum ('pendente', 'aprovado', 'rejeitado');

alter table espacos
  add column aprovacao aprovacao_espaco not null default 'aprovado';

alter table espacos rename column cnpj to documento;

-- O anfitrião não pode se auto-aprovar: só service role e super admin mudam
-- a aprovação, mesmo que alguma policy futura libere update no espaço.
create or replace function protege_aprovacao_espaco()
returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or meu_tipo() = 'super_admin' then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.aprovacao := 'pendente';
    return new;
  end if;

  if new.aprovacao is distinct from old.aprovacao then
    raise exception 'Somente o super admin altera a aprovação do espaço.';
  end if;
  return new;
end;
$$;

create trigger protege_aprovacao_espaco
  before insert or update on espacos
  for each row execute function protege_aprovacao_espaco();

commit;
