const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');

const leer = nombre => readFileSync(join(__dirname, '..', 'js', 'utils', nombre), 'utf8')
  .replace(/^import .*;\r?\n/gm, '').replace(/\bexport /g, '');
const comunes = vm.runInNewContext(leer('common.js') + '\n({ escapeHTML, formatoFecha, formatoRut })');
const contexto = { e: comunes.escapeHTML, formatoFecha: comunes.formatoFecha, formatoRut: comunes.formatoRut, console };
const { resumenConsentimientos } = vm.runInNewContext(leer('consentimientos.js') + '\n({ resumenConsentimientos })', contexto);
const { resumenApoderado } = vm.runInNewContext(leer('perfilApoderado.js') + '\n({ resumenApoderado })', contexto);

test('distingue consentimiento pendiente de decisiones autorizadas y rechazadas', () => {
  assert.match(resumenConsentimientos(null), /Pendiente/);
  const resumen = resumenConsentimientos({ galeria: true, logros: false, redes_sociales: false });
  assert.match(resumen, /Autorizado/);
  assert.match(resumen, /No autorizado/);
  assert.doesNotMatch(resumen, /Pendiente/);
});

test('muestra datos escapados y enlaces de contacto solo para administración', () => {
  const perfil = { nombre: '<Ana>', apellido: 'Pérez', telefono: '9 1234 5678', direccion: '<calle>', rut: '170066839' };
  const vista = resumenApoderado(perfil, 'ana@example.org', [null, null, null], true);
  assert.match(vista, /&lt;Ana&gt;/);
  assert.match(vista, /&lt;calle&gt;/);
  assert.match(vista, /https:\/\/wa\.me\/56912345678/);
  assert.match(vista, /mailto:ana%40example\.org/);
  assert.doesNotMatch(resumenApoderado(perfil, 'ana@example.org', [null, null, null]), /https:\/\/wa\.me/);
  assert.doesNotMatch(resumenApoderado({ ...perfil, telefono: 'invalido' }, 'ana@example.org', [null, null, null], true), /https:\/\/wa\.me/);
});
