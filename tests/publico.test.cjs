const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');

function cargarPublico(eventos) {
  const elementos = new Map(['novedades-lista', 'eventos-publicos', 'aviso', 'foto-titulo', 'foto-grande', 'foto-dialogo', 'cerrar-foto']
    .map(id => [id, { innerHTML: '', textContent: '', className: '', addEventListener() {}, showModal() {}, close() {} }]));
  const query = tabla => {
    const builder = {
      select() { return this; },
      eq() { return this; },
      gte() { return this; },
      order() { return this; },
      maybeSingle: async () => ({ data: null, error: null }),
      then(resolve, reject) {
        return Promise.resolve({ data: tabla === 'eventos' ? eventos : [], error: null }).then(resolve, reject);
      }
    };
    return builder;
  };
  const supabase = { from: query, storage: { from: () => ({ getPublicUrl: ruta => ({ data: { publicUrl: `https://img.example/${ruta}` } }) }) } };
  const codigo = readFileSync(join(__dirname, '..', 'js', 'publico.js'), 'utf8').replace(/^import .*;\r?\n/gm, '');
  vm.runInNewContext(codigo, {
    supabase,
    $: selector => elementos.get(selector.slice(1)),
    e: value => String(value ?? '').replace(/[&<>"']/g, c => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[c]),
    formatoFecha: value => value,
    comprobar: result => { if (result.error) throw result.error; return result.data; },
    Intl, Date, console
  });
  return new Promise(resolve => setImmediate(() => resolve(elementos.get('eventos-publicos').innerHTML)));
}

test('carrusel publica tarjetas duplicadas para el desplazamiento continuo y escapa texto', async () => {
  const html = await cargarPublico([
    { id: '1', titulo: '<Evento>', descripcion: 'Descripción', fecha: '2026-12-30', hora: '10:30:00', imagen_ruta: null },
    { id: '2', titulo: 'Segundo evento', descripcion: '', fecha: '2026-12-31', hora: '12:00:00', imagen_ruta: null }
  ]);
  assert.match(html, /events-track-moving/);
  assert.match(html, /aria-roledescription="carrusel"/);
  assert.match(html, /&lt;Evento&gt;/);
  assert.equal((html.match(/class="event-card"/g) || []).length, 4);
  assert.match(html, /aria-hidden="true"/);
});

test('un evento no inicia desplazamiento infinito', async () => {
  const html = await cargarPublico([
    { id: '1', titulo: 'Evento único', descripcion: '', fecha: '2026-12-30', hora: '10:30:00', imagen_ruta: null }
  ]);
  assert.doesNotMatch(html, /events-track-moving/);
  assert.equal((html.match(/class="event-card"/g) || []).length, 1);
});
