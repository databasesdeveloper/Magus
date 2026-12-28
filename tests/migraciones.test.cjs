const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');

const migration = readFileSync(join(__dirname, '..', 'migrations', '20261228_solicitudes_y_eventos.sql'), 'utf8');
const schema = readFileSync(join(__dirname, '..', 'schema.sql'), 'utf8');

test('solicitudes limitan lectura, creación y resolución por rol', () => {
  assert.match(migration, /alter table public\.solicitudes_vinculacion enable row level security/i);
  assert.match(migration, /grant insert \(apoderado_id, alumno_nombre, alumno_rut\) on public\.solicitudes_vinculacion to authenticated/i);
  assert.match(migration, /apoderado_id = \(select auth\.uid\(\)\) or \(select public\.mi_rol\(\)\) = 'admin'/i);
  assert.match(migration, /with check \(\(select public\.mi_rol\(\)\) = 'apoderado' and apoderado_id = \(select auth\.uid\(\)\)\)/i);
  assert.match(migration, /if \(select public\.mi_rol\(\)\) is distinct from 'admin' then/i);
  assert.match(migration, /regexp_replace\(rut_alumno[\s\S]*regexp_replace\(solicitud\.alumno_rut/i);
  assert.ok(migration.indexOf('insert into public.apoderados_alumnos') < migration.indexOf('update public.solicitudes_vinculacion'));
  assert.match(schema, /constraint un_apoderado_por_alumno unique \(alumno_id\)/i);
  assert.match(schema, /create function public\.resolver_solicitud/i);
});

test('eventos permiten lectura pública solo desde el día vigente en Chile', () => {
  assert.match(migration, /using \(fecha >= \(now\(\) at time zone 'America\/Santiago'\)::date\)/i);
  assert.match(migration, /personal gestiona eventos[\s\S]*public\.mi_rol\(\)\) in \('admin', 'educadora', 'fonoaudiologa'\)/i);
  assert.match(schema, /create table public\.eventos/i);
});
