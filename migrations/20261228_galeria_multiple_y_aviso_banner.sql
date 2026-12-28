-- Ejecutar una vez en proyectos que ya tienen el esquema anterior.
alter table public.publicaciones
  add column if not exists imagenes_rutas text[] not null default '{}'::text[];

do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'publicaciones'
      and column_name = 'imagen_ruta'
  ) then
    execute 'update public.publicaciones
      set imagenes_rutas = array[imagen_ruta]
      where imagen_ruta is not null and cardinality(imagenes_rutas) = 0';
  end if;
end
$$;

alter table public.avisos
  add column if not exists imagen_ruta text;
