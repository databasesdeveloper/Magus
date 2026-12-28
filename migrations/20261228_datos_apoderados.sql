-- Ejecutar una vez en proyectos que ya tienen el esquema inicial.
begin;
create table public.datos_apoderados (
  apoderado_id uuid primary key references public.perfiles_usuarios(id) on delete cascade,
  nombre text,
  apellido text,
  telefono text,
  fecha_nacimiento date,
  rut text,
  direccion text,
  foto_ruta text,
  responsable_1_nombre text,
  responsable_1_foto_ruta text,
  responsable_2_nombre text,
  responsable_2_foto_ruta text,
  constraint foto_propia check (foto_ruta is null or foto_ruta like apoderado_id::text || '/%'),
  constraint responsable_1_valido check (
    (responsable_1_nombre is null and responsable_1_foto_ruta is null) or
    (nullif(trim(responsable_1_nombre), '') is not null and responsable_1_foto_ruta is not null and responsable_1_foto_ruta like apoderado_id::text || '/%')
  ),
  constraint responsable_2_valido check (
    (responsable_2_nombre is null and responsable_2_foto_ruta is null) or
    (nullif(trim(responsable_2_nombre), '') is not null and responsable_2_foto_ruta is not null and responsable_2_foto_ruta like apoderado_id::text || '/%')
  )
);

alter table public.datos_apoderados enable row level security;
grant select, insert, update on public.datos_apoderados to authenticated;
create policy "datos propios o administración" on public.datos_apoderados for select to authenticated
  using (apoderado_id = (select auth.uid()) or (select public.mi_rol()) = 'admin');
create policy "apoderado crea sus datos" on public.datos_apoderados for insert to authenticated
  with check (apoderado_id = (select auth.uid()) and (select public.mi_rol()) = 'apoderado');
create policy "apoderado modifica sus datos" on public.datos_apoderados for update to authenticated
  using (apoderado_id = (select auth.uid()) and (select public.mi_rol()) = 'apoderado')
  with check (apoderado_id = (select auth.uid()) and (select public.mi_rol()) = 'apoderado');

create or replace function public.es_apoderado_de(p_alumno uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.apoderados_alumnos v
    join public.datos_apoderados d on d.apoderado_id = v.apoderado_id
    join storage.objects foto on foto.bucket_id = 'fotos_apoderados' and foto.name = d.foto_ruta
    where v.apoderado_id = (select auth.uid()) and v.alumno_id = p_alumno
      and nullif(trim(d.nombre), '') is not null
      and nullif(trim(d.apellido), '') is not null
      and nullif(trim(d.telefono), '') is not null
      and d.fecha_nacimiento <= current_date
      and nullif(trim(d.rut), '') is not null
      and nullif(trim(d.direccion), '') is not null
  )
$$;

create or replace function public.crear_perfil_usuario() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.perfiles_usuarios (id, correo, rol)
  values (new.id, coalesce(new.email, ''), 'apoderado');
  if new.raw_user_meta_data ? 'datos_apoderado' then
    insert into public.datos_apoderados (apoderado_id, nombre, apellido, telefono, fecha_nacimiento, rut, direccion)
    values (
      new.id, new.raw_user_meta_data -> 'datos_apoderado' ->> 'nombre',
      new.raw_user_meta_data -> 'datos_apoderado' ->> 'apellido',
      new.raw_user_meta_data -> 'datos_apoderado' ->> 'telefono',
      nullif(new.raw_user_meta_data -> 'datos_apoderado' ->> 'fecha_nacimiento', '')::date,
      new.raw_user_meta_data -> 'datos_apoderado' ->> 'rut',
      new.raw_user_meta_data -> 'datos_apoderado' ->> 'direccion'
    );
  end if;
  return new;
end;
$$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos_apoderados', 'fotos_apoderados', false, 5242880, array['image/webp']);

create policy "fotos apoderados propias o administración" on storage.objects for select to authenticated
  using (bucket_id = 'fotos_apoderados' and (
    (storage.foldername(name))[1] = (select auth.uid())::text or (select public.mi_rol()) = 'admin'
  ));
create policy "apoderado sube fotos propias" on storage.objects for insert to authenticated
  with check (bucket_id = 'fotos_apoderados' and (select public.mi_rol()) = 'apoderado'
    and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "apoderado elimina fotos propias" on storage.objects for delete to authenticated
  using (bucket_id = 'fotos_apoderados' and (select public.mi_rol()) = 'apoderado'
    and (storage.foldername(name))[1] = (select auth.uid())::text);
commit;
