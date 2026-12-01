insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('capas-de-eventos', 'capas-de-eventos', false, 3145728, array['image/webp'])
on conflict (id) do update set public = false, file_size_limit = 3145728, allowed_mime_types = array['image/webp'];

create policy "quem pode ver o Evento pode ler sua capa"
on storage.objects for select to authenticated
using (
  bucket_id = 'capas-de-eventos'
  and exists (
    select 1 from public.eventos e
    where e.capa_drive_id = name
      and e.capa_drive_id ~ '^[0-9a-f-]{36}\.webp$'
  )
);
