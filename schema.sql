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
  primary key (apoderado_id, alumno_id),
  constraint un_apoderado_por_alumno unique (alumno_id)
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

-- Datos privados de apoderados y responsables.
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

create table public.consentimientos_alumnos (
  alumno_id uuid not null,
  apoderado_id uuid not null,
  galeria boolean not null,
  logros boolean not null,
  redes_sociales boolean not null,
  actualizado_en timestamptz not null default now(),
  primary key (alumno_id, apoderado_id),
  foreign key (apoderado_id, alumno_id)
    references public.apoderados_alumnos (apoderado_id, alumno_id) on delete cascade
);
alter table public.consentimientos_alumnos enable row level security;
revoke all on public.consentimientos_alumnos from anon, authenticated;
grant select, insert, update on public.consentimientos_alumnos to authenticated;
create policy "consentimientos visibles al personal y apoderado" on public.consentimientos_alumnos for select to authenticated
  using ((select public.mi_rol()) in ('admin', 'educadora', 'fonoaudiologa')
    or (apoderado_id = (select auth.uid()) and public.es_apoderado_de(alumno_id)));
create policy "apoderado registra consentimiento" on public.consentimientos_alumnos for insert to authenticated
  with check ((select public.mi_rol()) = 'apoderado'
    and apoderado_id = (select auth.uid()) and public.es_apoderado_de(alumno_id));
create policy "apoderado modifica consentimiento" on public.consentimientos_alumnos for update to authenticated
  using ((select public.mi_rol()) = 'apoderado'
    and apoderado_id = (select auth.uid()) and public.es_apoderado_de(alumno_id))
  with check ((select public.mi_rol()) = 'apoderado'
    and apoderado_id = (select auth.uid()) and public.es_apoderado_de(alumno_id));

create table public.notificaciones_apoderados (
  id uuid primary key default gen_random_uuid(),
  apoderado_id uuid references public.perfiles_usuarios(id) on delete set null,
  alumno_id uuid references public.alumnos(id) on delete set null,
  tipo text not null check (tipo in ('perfil', 'consentimiento')),
  detalles jsonb not null,
  creado_en timestamptz not null default now(),
  leida_en timestamptz
);
alter table public.notificaciones_apoderados enable row level security;
revoke all on public.notificaciones_apoderados from anon, authenticated;
grant select on public.notificaciones_apoderados to authenticated;
grant update (leida_en) on public.notificaciones_apoderados to authenticated;
create policy "administración consulta notificaciones" on public.notificaciones_apoderados for select to authenticated
  using ((select public.mi_rol()) = 'admin');
create policy "administración marca notificaciones" on public.notificaciones_apoderados for update to authenticated
  using ((select public.mi_rol()) = 'admin')
  with check ((select public.mi_rol()) = 'admin');

create function public.preparar_consentimiento() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if new.alumno_id is distinct from old.alumno_id or new.apoderado_id is distinct from old.apoderado_id then
      raise exception 'No se puede trasladar un consentimiento a otra cuenta o alumno';
    end if;
    if (new.galeria, new.logros, new.redes_sociales) is not distinct from
       (old.galeria, old.logros, old.redes_sociales) then
      new.actualizado_en := old.actualizado_en;
      return new;
    end if;
  end if;
  new.actualizado_en := now();
  return new;
end;
$$;
create trigger preparar_consentimiento before insert or update on public.consentimientos_alumnos
for each row execute function public.preparar_consentimiento();

create function public.registrar_cambio_consentimiento() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  anteriores jsonb;
  nuevos jsonb;
begin
  if tg_op = 'UPDATE' then
    anteriores := jsonb_build_object('galeria', old.galeria, 'logros', old.logros, 'redes_sociales', old.redes_sociales);
  end if;
  nuevos := jsonb_build_object('galeria', new.galeria, 'logros', new.logros, 'redes_sociales', new.redes_sociales);
  if anteriores is distinct from nuevos then
    insert into public.notificaciones_apoderados (apoderado_id, alumno_id, tipo, detalles)
    values (new.apoderado_id, new.alumno_id, 'consentimiento',
      jsonb_build_object('antes', anteriores, 'despues', nuevos));
  end if;
  return new;
end;
$$;
create trigger al_cambiar_consentimiento after insert or update on public.consentimientos_alumnos
for each row execute function public.registrar_cambio_consentimiento();

create function public.registrar_cambio_datos_apoderado() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  campo text;
  campos text[] := '{}';
begin
  if (select auth.uid()) is distinct from new.apoderado_id then return new; end if;
  foreach campo in array array['nombre', 'apellido', 'telefono', 'fecha_nacimiento', 'rut', 'direccion',
    'foto_ruta', 'responsable_1_nombre', 'responsable_1_foto_ruta', 'responsable_2_nombre', 'responsable_2_foto_ruta']
  loop
    if tg_op = 'INSERT' then
      campos := array_append(campos, campo);
    elsif (to_jsonb(new) -> campo) is distinct from (to_jsonb(old) -> campo) then
      campos := array_append(campos, campo);
    end if;
  end loop;
  if cardinality(campos) > 0 then
    insert into public.notificaciones_apoderados (apoderado_id, tipo, detalles)
    values (new.apoderado_id, 'perfil', jsonb_build_object('campos', campos));
  end if;
  return new;
end;
$$;
create trigger al_cambiar_datos_apoderado after insert or update on public.datos_apoderados
for each row execute function public.registrar_cambio_datos_apoderado();

-- Solicitudes verificadas por administración y calendario público.
create table public.solicitudes_vinculacion (
  id uuid primary key default gen_random_uuid(),
  apoderado_id uuid not null references public.perfiles_usuarios(id) on delete cascade,
  alumno_nombre text not null check (length(trim(alumno_nombre)) between 1 and 200),
  alumno_rut text not null check (
    alumno_rut ~ '^[0-9.[:space:]-]+[kK]?$'
    and regexp_replace(alumno_rut, '[.[:space:]-]', '', 'g') ~ '^[0-9]{1,8}[0-9kK]$'
  ),
  estado text not null default 'pendiente' check (estado in ('pendiente', 'aprobada', 'rechazada')),
  alumno_id uuid references public.alumnos(id) on delete set null,
  creado_en timestamptz not null default now(),
  resuelto_en timestamptz,
  resuelto_por uuid references public.perfiles_usuarios(id) on delete set null
);
create unique index una_solicitud_pendiente_por_rut on public.solicitudes_vinculacion
  (apoderado_id, upper(regexp_replace(alumno_rut, '[^0-9kK]', '', 'g'))) where estado = 'pendiente';
alter table public.solicitudes_vinculacion enable row level security;
revoke all on public.solicitudes_vinculacion from anon, authenticated;
grant select on public.solicitudes_vinculacion to authenticated;
grant insert (apoderado_id, alumno_nombre, alumno_rut) on public.solicitudes_vinculacion to authenticated;
create policy "solicitudes propias o administración" on public.solicitudes_vinculacion for select to authenticated
  using (apoderado_id = (select auth.uid()) or (select public.mi_rol()) = 'admin');
create policy "apoderado solicita vínculo" on public.solicitudes_vinculacion for insert to authenticated
  with check ((select public.mi_rol()) = 'apoderado' and apoderado_id = (select auth.uid()));

create function public.resolver_solicitud(p_id uuid, p_accion text, p_alumno uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  solicitud public.solicitudes_vinculacion%rowtype;
  rut_alumno text;
begin
  if (select public.mi_rol()) is distinct from 'admin' then
    raise exception 'Solo administración puede resolver solicitudes';
  end if;
  if p_accion is null or p_accion not in ('aprobar', 'rechazar') then
    raise exception 'Acción no válida';
  end if;
  select * into solicitud from public.solicitudes_vinculacion where id = p_id for update;
  if not found or solicitud.estado <> 'pendiente' then
    raise exception 'La solicitud no existe o ya fue resuelta';
  end if;
  if p_accion = 'aprobar' then
    select rut into rut_alumno from public.alumnos where id = p_alumno;
    if not found then raise exception 'Selecciona un alumno registrado'; end if;
    if upper(regexp_replace(rut_alumno, '[^0-9kK]', '', 'g')) <>
       upper(regexp_replace(solicitud.alumno_rut, '[^0-9kK]', '', 'g')) then
      raise exception 'El RUT del alumno no coincide con la solicitud';
    end if;
    begin
      insert into public.apoderados_alumnos (apoderado_id, alumno_id) values (solicitud.apoderado_id, p_alumno);
    exception when unique_violation then
      raise exception 'El alumno ya tiene un apoderado vinculado';
    end;
  end if;
  update public.solicitudes_vinculacion
  set estado = case when p_accion = 'aprobar' then 'aprobada' else 'rechazada' end,
      alumno_id = case when p_accion = 'aprobar' then p_alumno else null end,
      resuelto_en = now(), resuelto_por = (select auth.uid())
  where id = p_id;
end;
$$;
revoke all on function public.resolver_solicitud(uuid, text, uuid) from public;
grant execute on function public.resolver_solicitud(uuid, text, uuid) to authenticated;

create table public.eventos (
  id uuid primary key default gen_random_uuid(),
  titulo text not null check (length(trim(titulo)) between 1 and 150),
  descripcion text not null default '',
  fecha date not null,
  hora time not null,
  imagen_ruta text,
  creado_en timestamptz not null default now()
);
alter table public.eventos enable row level security;
revoke all on public.eventos from anon, authenticated;
grant select on public.eventos to anon, authenticated;
grant insert, update, delete on public.eventos to authenticated;
create policy "eventos próximos visibles" on public.eventos for select to anon, authenticated
  using (fecha >= (now() at time zone 'America/Santiago')::date);
create policy "personal consulta todos los eventos" on public.eventos for select to authenticated
  using ((select public.mi_rol()) in ('admin', 'educadora', 'fonoaudiologa'));
create policy "personal gestiona eventos" on public.eventos for all to authenticated
  using ((select public.mi_rol()) in ('admin', 'educadora', 'fonoaudiologa'))
  with check ((select public.mi_rol()) in ('admin', 'educadora', 'fonoaudiologa'));
