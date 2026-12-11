-- Fotos das salas: até 3 por sala, mostradas em carrossel na escolha da sala.
-- A ordem do array é a ordem do carrossel; a primeira é a capa.

alter table salas add column if not exists fotos text[] not null default '{}';

alter table salas drop constraint if exists salas_fotos_max_3;
alter table salas add constraint salas_fotos_max_3 check (cardinality(fotos) <= 3);

-- Bucket público (leitura pela URL), só imagens de até 5 MB.
-- Caminho dos objetos: <espaco_id>/<sala_id>/<arquivo>.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('salas', 'salas', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Só a equipe do próprio espaço envia, troca ou apaga fotos (cliente não).
drop policy if exists "equipe do espaco gerencia fotos das salas" on storage.objects;
create policy "equipe do espaco gerencia fotos das salas"
on storage.objects for all
using (
  bucket_id = 'salas'
  and (storage.foldername(name))[1] = meu_espaco()::text
  and meu_tipo() in ('anfitriao', 'recepcao')
)
with check (
  bucket_id = 'salas'
  and (storage.foldername(name))[1] = meu_espaco()::text
  and meu_tipo() in ('anfitriao', 'recepcao')
);
