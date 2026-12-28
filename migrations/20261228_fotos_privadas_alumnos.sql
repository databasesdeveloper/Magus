begin;

alter table public.alumnos
  add column if not exists foto_ruta text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos_alumnos', 'fotos_alumnos', false, 5242880, array['image/webp'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "fotos alumnos visibles al personal o apoderado vinculado" on storage.objects;
create policy "fotos alumnos visibles al personal o apoderado vinculado" on storage.objects for select to authenticated
  using (bucket_id = 'fotos_alumnos' and (
    (select public.mi_rol()) in ('admin', 'educadora', 'fonoaudiologa')
    or exists (
      select 1 from public.alumnos a
      where a.foto_ruta = name and public.es_apoderado_de(a.id)
    )
  ));

drop policy if exists "admin y educadora suben fotos alumnos" on storage.objects;
create policy "admin y educadora suben fotos alumnos" on storage.objects for insert to authenticated
  with check (bucket_id = 'fotos_alumnos' and (select public.mi_rol()) in ('admin', 'educadora'));

drop policy if exists "admin y educadora eliminan fotos alumnos" on storage.objects;
create policy "admin y educadora eliminan fotos alumnos" on storage.objects for delete to authenticated
  using (bucket_id = 'fotos_alumnos' and (select public.mi_rol()) in ('admin', 'educadora'));

commit;
