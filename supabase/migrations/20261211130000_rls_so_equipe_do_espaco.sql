-- Segurança: as policies "do espaço" comparavam só espaco_id = meu_espaco().
-- Como o cliente também tem espaco_id no perfil, ele passava nelas e podia,
-- direto pela API, ver e alterar reservas de outros clientes, editar salas,
-- itens, planos, política, contratos, ler notificações do espaço e ler
-- assinaturas e aceites de outros clientes.
--
-- Agora essas policies exigem que o usuário seja da equipe do espaço
-- (anfitrião ou recepção). O cliente continua com as policies próprias:
-- leitura pública de salas/itens/planos/política/contratos, as próprias
-- reservas, assinaturas e aceites, e criar notificações.
--
-- Pode rodar mais de uma vez.

begin;

-- Equipe do espaço: anfitrião ou recepção do espaço informado.
create or replace function sou_equipe_do_espaco(p_espaco uuid)
returns boolean
language sql stable security definer set search_path = public as $$
  select p_espaco is not null
     and p_espaco = meu_espaco()
     and meu_tipo() in ('anfitriao', 'recepcao');
$$;

revoke execute on function sou_equipe_do_espaco(uuid) from public, anon;
grant execute on function sou_equipe_do_espaco(uuid) to authenticated;

-- Salas ----------------------------------------------------------------------
drop policy if exists "salas por clinica" on salas;
drop policy if exists "equipe gerencia salas do espaco" on salas;
create policy "equipe gerencia salas do espaco" on salas for all
  using (sou_equipe_do_espaco(espaco_id) or meu_tipo() = 'super_admin')
  with check (sou_equipe_do_espaco(espaco_id) or meu_tipo() = 'super_admin');

-- Itens ----------------------------------------------------------------------
drop policy if exists "itens por clinica" on itens;
drop policy if exists "equipe gerencia itens do espaco" on itens;
create policy "equipe gerencia itens do espaco" on itens for all
  using (sou_equipe_do_espaco(espaco_id) or meu_tipo() = 'super_admin')
  with check (sou_equipe_do_espaco(espaco_id) or meu_tipo() = 'super_admin');

-- Reservas -------------------------------------------------------------------
drop policy if exists "reservas da clinica" on reservas;
drop policy if exists "equipe gerencia reservas do espaco" on reservas;
create policy "equipe gerencia reservas do espaco" on reservas for all
  using (sou_equipe_do_espaco(espaco_id) or meu_tipo() = 'super_admin')
  with check (sou_equipe_do_espaco(espaco_id) or meu_tipo() = 'super_admin');

-- Itens da reserva: segue a reserva (dono, equipe do espaço ou super admin).
drop policy if exists "reserva_itens segue a reserva" on reserva_itens;
create policy "reserva_itens segue a reserva" on reserva_itens for all
  using (exists (
    select 1 from reservas r
    where r.id = reserva_itens.reserva_id
      and (r.cliente_id = auth.uid()
           or sou_equipe_do_espaco(r.espaco_id)
           or meu_tipo() = 'super_admin')
  ));

-- Política de cancelamento ---------------------------------------------------
drop policy if exists "politica por clinica" on politicas_cancelamento;
drop policy if exists "equipe gerencia politica do espaco" on politicas_cancelamento;
create policy "equipe gerencia politica do espaco" on politicas_cancelamento for all
  using (sou_equipe_do_espaco(espaco_id) or meu_tipo() = 'super_admin')
  with check (sou_equipe_do_espaco(espaco_id) or meu_tipo() = 'super_admin');

-- Notificações (cliente segue podendo criar pela policy de insert própria) ----
drop policy if exists "notificacoes da clinica" on notificacoes;
drop policy if exists "equipe gerencia notificacoes do espaco" on notificacoes;
create policy "equipe gerencia notificacoes do espaco" on notificacoes for all
  using (sou_equipe_do_espaco(espaco_id) or meu_tipo() = 'super_admin')
  with check (sou_equipe_do_espaco(espaco_id) or meu_tipo() = 'super_admin');

-- Planos ---------------------------------------------------------------------
drop policy if exists "planos por clinica" on planos;
drop policy if exists "equipe gerencia planos do espaco" on planos;
create policy "equipe gerencia planos do espaco" on planos for all
  using (sou_equipe_do_espaco(espaco_id) or meu_tipo() = 'super_admin')
  with check (sou_equipe_do_espaco(espaco_id) or meu_tipo() = 'super_admin');

-- Contratos ------------------------------------------------------------------
drop policy if exists "contratos por clinica" on contratos;
drop policy if exists "equipe gerencia contratos do espaco" on contratos;
create policy "equipe gerencia contratos do espaco" on contratos for all
  using (sou_equipe_do_espaco(espaco_id) or meu_tipo() = 'super_admin')
  with check (sou_equipe_do_espaco(espaco_id) or meu_tipo() = 'super_admin');

-- Assinaturas e aceites: a equipe lê os dos clientes do espaço ----------------
drop policy if exists "clinica le assinaturas de seus clientes" on assinaturas;
drop policy if exists "equipe le assinaturas dos clientes do espaco" on assinaturas;
create policy "equipe le assinaturas dos clientes do espaco" on assinaturas for select
  using (exists (
    select 1 from perfis p
    where p.id = assinaturas.cliente_id and sou_equipe_do_espaco(p.espaco_id)
  ) or meu_tipo() = 'super_admin');

drop policy if exists "clinica le aceites de seus clientes" on aceites_contrato;
drop policy if exists "equipe le aceites dos clientes do espaco" on aceites_contrato;
create policy "equipe le aceites dos clientes do espaco" on aceites_contrato for select
  using (exists (
    select 1 from perfis p
    where p.id = aceites_contrato.usuario_id and sou_equipe_do_espaco(p.espaco_id)
  ) or meu_tipo() = 'super_admin');

-- Fotos dos itens (storage) --------------------------------------------------
drop policy if exists "clinica gerencia fotos dos proprios itens" on storage.objects;
drop policy if exists "equipe do espaco gerencia fotos dos itens" on storage.objects;
create policy "equipe do espaco gerencia fotos dos itens"
on storage.objects for all
using (
  bucket_id = 'itens'
  and (storage.foldername(name))[1] = meu_espaco()::text
  and meu_tipo() in ('anfitriao', 'recepcao')
)
with check (
  bucket_id = 'itens'
  and (storage.foldername(name))[1] = meu_espaco()::text
  and meu_tipo() in ('anfitriao', 'recepcao')
);

commit;
