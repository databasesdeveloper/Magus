-- Ejecutar una sola vez en el SQL Editor de un proyecto Supabase nuevo.
-- Los roles se asignan desde SQL; el registro público siempre crea apoderados.
create extension if not exists pgcrypto;

create table public.perfiles_usuarios (
  id uuid primary key references auth.users(id) on delete cascade,
  correo text not null,
  rol text not null default 'apoderado'
    check (rol in ('admin', 'educadora', 'fonoaudiologa', 'apoderado')),
  creado_en timestamptz not null default now()
);

create function public.crear_perfil_usuario() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.perfiles_usuarios (id, correo, rol)
  values (new.id, coalesce(new.email, ''), 'apoderado');
  return new;
end;
$$;
create trigger al_crear_usuario after insert on auth.users
for each row execute function public.crear_perfil_usuario();

-- Incorporar cuentas que existían antes de instalar el esquema.
insert into public.perfiles_usuarios (id, correo)
select id, coalesce(email, '') from auth.users on conflict (id) do nothing;

create table public.publicaciones (
  id uuid primary key default gen_random_uuid(),
  titulo text not null,
  descripcion text not null default '',
  categoria text not null,
  fecha date not null,
  imagenes_rutas text[] not null default '{}'::text[],
  creado_en timestamptz not null default now()
);
create table public.avisos (
  id integer primary key default 1 check (id = 1),
  activo boolean not null default false,
  texto text not null default '',
  imagen_ruta text,
  urgencia text not null default 'informativo' check (urgencia in ('informativo', 'importante'))
);
insert into public.avisos (id) values (1);

create table public.alumnos (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  rut text not null unique,
  fecha_nacimiento date not null,
  nivel text not null check (nivel in ('Medio Mayor', 'Prekínder (NT1)', 'Kínder (NT2)')),
  apoderado_nombre text not null,
  apoderado_contacto text not null,
  foto_ruta text,
  autorizacion_imagen boolean not null default false,
  creado_en timestamptz not null default now()
);
create table public.apoderados_alumnos (
  apoderado_id uuid not null references public.perfiles_usuarios(id) on delete cascade,
  alumno_id uuid not null references public.alumnos(id) on delete cascade,
  primary key (apoderado_id, alumno_id)
);
create table public.evaluaciones (
  id uuid primary key default gen_random_uuid(),
  alumno_id uuid not null references public.alumnos(id) on delete cascade,
  periodo text not null,
  comunicacion text not null,
  desarrollo text not null,
  entorno text not null,
  observaciones text not null default '',
  actualizado_en timestamptz not null default now(),
  unique (alumno_id, periodo)
);
create table public.informes_fonoaudiologia (
  id uuid primary key default gen_random_uuid(),
  alumno_id uuid not null references public.alumnos(id) on delete cascade,
  fecha date not null,
  tipo text not null check (tipo in ('Ingreso', 'Estado de Avance', 'Alta')),
  diagnostico text not null,
  fonologico text not null default '',
  morfosintactico text not null default '',
  lexico_semantico text not null default '',
  pragmatico text not null default '',
  sugerencias text not null default '',
  archivo_ruta text,
  creado_en timestamptz not null default now()
);
create index on public.evaluaciones (alumno_id);
create index on public.informes_fonoaudiologia (alumno_id);
create index on public.apoderados_alumnos (alumno_id);

-- Un informe ya creado no debe pasar accidentalmente a otra familia.
create function public.proteger_alumno_informe() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.alumno_id is distinct from old.alumno_id then
    raise exception 'No se puede cambiar el alumno de un informe existente';
  end if;
  return new;
end;
$$;
create trigger impedir_cambio_alumno_informe before update on public.informes_fonoaudiologia
for each row execute function public.proteger_alumno_informe();

revoke all on public.perfiles_usuarios from anon, authenticated;
grant select on public.perfiles_usuarios to authenticated;
grant select on public.publicaciones, public.avisos to anon, authenticated;
grant insert, update, delete on public.publicaciones, public.avisos to authenticated;
grant select, insert, update, delete on public.alumnos, public.apoderados_alumnos,
  public.evaluaciones, public.informes_fonoaudiologia to authenticated;

-- SECURITY DEFINER evita recursión en RLS. El esquema está fijado explícitamente.
create function public.mi_rol() returns text
language sql stable security definer set search_path = ''
as $$ select rol from public.perfiles_usuarios where id = (select auth.uid()) $$;
create function public.es_apoderado_de(p_alumno uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.apoderados_alumnos
    where apoderado_id = (select auth.uid()) and alumno_id = p_alumno
  )
$$;
revoke all on function public.mi_rol() from public;
revoke all on function public.es_apoderado_de(uuid) from public;
grant execute on function public.mi_rol() to authenticated;
grant execute on function public.es_apoderado_de(uuid) to authenticated;

alter table public.perfiles_usuarios enable row level security;
alter table public.publicaciones enable row level security;
alter table public.avisos enable row level security;
alter table public.alumnos enable row level security;
alter table public.apoderados_alumnos enable row level security;
alter table public.evaluaciones enable row level security;
alter table public.informes_fonoaudiologia enable row level security;

create policy "perfil propio o administración" on public.perfiles_usuarios for select to authenticated
  using (id = (select auth.uid()) or (select public.mi_rol()) = 'admin');
-- No hay escritura de perfiles desde el cliente: los roles se gestionan por SQL.
create policy "publicaciones visibles" on public.publicaciones for select to anon, authenticated using (true);
create policy "personal gestiona publicaciones" on public.publicaciones for all to authenticated
  using ((select public.mi_rol()) in ('admin', 'educadora', 'fonoaudiologa'))
  with check ((select public.mi_rol()) in ('admin', 'educadora', 'fonoaudiologa'));
create policy "avisos activos visibles" on public.avisos for select to anon, authenticated using (activo);
create policy "personal gestiona aviso" on public.avisos for all to authenticated
  using ((select public.mi_rol()) in ('admin', 'educadora', 'fonoaudiologa'))
  with check ((select public.mi_rol()) in ('admin', 'educadora', 'fonoaudiologa'));
create policy "alumnos autorizados" on public.alumnos for select to authenticated
  using ((select public.mi_rol()) in ('admin', 'educadora', 'fonoaudiologa') or public.es_apoderado_de(id));
create policy "admin y educadora gestionan alumnos" on public.alumnos for all to authenticated
  using ((select public.mi_rol()) in ('admin', 'educadora'))
  with check ((select public.mi_rol()) in ('admin', 'educadora'));
create policy "vínculos propios o administración" on public.apoderados_alumnos for select to authenticated
  using (apoderado_id = (select auth.uid()) or (select public.mi_rol()) = 'admin');
create policy "administración gestiona vínculos" on public.apoderados_alumnos for all to authenticated
  using ((select public.mi_rol()) = 'admin')
  with check ((select public.mi_rol()) = 'admin' and exists (
    select 1 from public.perfiles_usuarios p where p.id = apoderado_id and p.rol = 'apoderado'
  ));
create policy "evaluaciones autorizadas" on public.evaluaciones for select to authenticated
  using ((select public.mi_rol()) in ('admin', 'educadora') or public.es_apoderado_de(alumno_id));
create policy "admin y educadora gestionan evaluaciones" on public.evaluaciones for all to authenticated
  using ((select public.mi_rol()) in ('admin', 'educadora'))
  with check ((select public.mi_rol()) in ('admin', 'educadora'));
create policy "informes autorizados" on public.informes_fonoaudiologia for select to authenticated
  using ((select public.mi_rol()) in ('admin', 'fonoaudiologa') or public.es_apoderado_de(alumno_id));
create policy "admin y fono gestionan informes" on public.informes_fonoaudiologia for all to authenticated
  using ((select public.mi_rol()) in ('admin', 'fonoaudiologa'))
  with check ((select public.mi_rol()) in ('admin', 'fonoaudiologa'));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('galeria', 'galeria', true, 5242880, array['image/webp']),
  ('fotos_alumnos', 'fotos_alumnos', false, 5242880, array['image/webp']),
  ('documentos_privados', 'documentos_privados', false, 10485760,
    array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);

create policy "galería pública" on storage.objects for select to anon, authenticated
  using (bucket_id = 'galeria');
create policy "personal sube galería" on storage.objects for insert to authenticated
  with check (bucket_id = 'galeria' and (select public.mi_rol()) in ('admin', 'educadora', 'fonoaudiologa'));
create policy "personal elimina galería" on storage.objects for delete to authenticated
  using (bucket_id = 'galeria' and (select public.mi_rol()) in ('admin', 'educadora', 'fonoaudiologa'));
create policy "documentos autorizados" on storage.objects for select to authenticated
  using (bucket_id = 'documentos_privados' and (
    (select public.mi_rol()) in ('admin', 'fonoaudiologa')
    or exists (
      select 1 from public.informes_fonoaudiologia i
      where i.archivo_ruta = name and public.es_apoderado_de(i.alumno_id)
    )
  ));
create policy "fono sube documentos" on storage.objects for insert to authenticated
  with check (bucket_id = 'documentos_privados' and (select public.mi_rol()) in ('admin', 'fonoaudiologa'));
create policy "fono elimina documentos" on storage.objects for delete to authenticated
  using (bucket_id = 'documentos_privados' and (select public.mi_rol()) in ('admin', 'fonoaudiologa'));
create policy "fotos alumnos visibles al personal o apoderado vinculado" on storage.objects for select to authenticated
  using (bucket_id = 'fotos_alumnos' and (
    (select public.mi_rol()) in ('admin', 'educadora', 'fonoaudiologa')
    or exists (
      select 1 from public.alumnos a
      where a.foto_ruta = name and public.es_apoderado_de(a.id)
    )
  ));
create policy "admin y educadora suben fotos alumnos" on storage.objects for insert to authenticated
  with check (bucket_id = 'fotos_alumnos' and (select public.mi_rol()) in ('admin', 'educadora'));
create policy "admin y educadora eliminan fotos alumnos" on storage.objects for delete to authenticated
  using (bucket_id = 'fotos_alumnos' and (select public.mi_rol()) in ('admin', 'educadora'));
