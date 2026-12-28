-- Ejecutar después de 20261228_datos_apoderados.sql, antes de publicar el portal nuevo.
begin;

do $$
begin
  if exists (select 1 from public.apoderados_alumnos group by alumno_id having count(*) > 1) then
    raise exception 'Hay alumnos con más de un apoderado. Revisa los vínculos antes de ejecutar esta migración.';
  end if;
end;
$$;
alter table public.apoderados_alumnos add constraint un_apoderado_por_alumno unique (alumno_id);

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

commit;
