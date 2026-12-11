-- White label: cada espaço pode ter a própria logomarca, mostrada ao cliente
-- no topo da tela (com "powered by The Frame").
-- Pode rodar mais de uma vez.

begin;

alter table espacos add column if not exists logo_url text;

-- Bucket público (leitura pela URL): PNG, WebP ou JPG de até 1 MB.
-- Caminho: <espaco_id>/<arquivo>. SVG fica de fora (pode conter script).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('marcas', 'marcas', true, 1048576, array['image/png', 'image/webp', 'image/jpeg'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Só o anfitrião do espaço envia ou apaga a logo.
drop policy if exists "anfitriao gerencia a logo do espaco" on storage.objects;
create policy "anfitriao gerencia a logo do espaco"
on storage.objects for all
using (
  bucket_id = 'marcas'
  and (storage.foldername(name))[1] = meu_espaco()::text
  and meu_tipo() = 'anfitriao'
)
with check (
  bucket_id = 'marcas'
  and (storage.foldername(name))[1] = meu_espaco()::text
  and meu_tipo() = 'anfitriao'
);

-- O anfitrião não tem update na tabela espacos (e não deve ter: nome,
-- documento, wallet e aprovação são do admin). A logo é gravada por esta
-- função, que só aceita uma URL do bucket "marcas" na pasta do próprio espaço.
create or replace function definir_logo_espaco(p_url text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_espaco uuid := meu_espaco();
begin
  if meu_tipo() is distinct from 'anfitriao' or v_espaco is null then
    raise exception 'Somente o anfitrião do espaço altera a logomarca.';
  end if;

  if p_url is not null
     and position('/storage/v1/object/public/marcas/' || v_espaco::text || '/' in p_url) = 0 then
    raise exception 'Logomarca inválida.';
  end if;

  update espacos set logo_url = p_url where id = v_espaco;
end;
$$;

revoke execute on function definir_logo_espaco(text) from public, anon;
grant execute on function definir_logo_espaco(text) to authenticated;

commit;
