-- Ejecutar después de datos_apoderados y consentimientos_apoderados, antes de publicar esta versión.
begin;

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

commit;
