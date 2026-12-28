const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');
const comunes = vm.runInNewContext(
  readFileSync(join(__dirname, '..', 'js', 'utils', 'common.js'), 'utf8').replace(/\bexport /g, '') +
  '\n({ formatoRut, actualizarCampoRut, escapeHTML, formatoFecha })'
);
const helpers = archivo => readFileSync(join(__dirname, '..', 'js', 'utils', archivo), 'utf8')
  .replace(/^import .*;\r?\n/gm, '').replace(/\bexport /g, '');
const perfilHelpers = vm.runInNewContext(helpers('perfilApoderado.js') + '\n({ cargarFotosApoderado, resumenApoderado })', {
  e: comunes.escapeHTML, formatoFecha: comunes.formatoFecha, formatoRut: comunes.formatoRut, console
});
const consentimientoHelpers = vm.runInNewContext(helpers('consentimientos.js') + '\n({ permisos, resumenConsentimientos })', {
  e: comunes.escapeHTML
});

function crearEntorno() {
  const handlers = {};
  const mensajes = [];
  const subidas = [];
  const eliminadas = [];
  let guardado = null;
  let signup = null;
  let consultaAlumnos = 0;
  let fallarGuardado = false;
  let fallarFoto = false;
  let solicitudGuardada = null;
  let fallarSolicitud = false;
  let solicitudes = [];
  let alumnos = [];
  let decisiones = [];
  const elemento = id => ({
    id, dataset: {}, disabled: false, textContent: '', innerHTML: '',
    classList: {
      valores: new Set(),
      add(clase) { this.valores.add(clase); },
      remove(clase) { this.valores.delete(clase); },
      toggle(clase, forzar) {
        if (forzar ?? !this.valores.has(clase)) this.valores.add(clase);
        else this.valores.delete(clase);
      },
      contains(clase) { return this.valores.has(clase); }
    },
    addEventListener(tipo, fn) { handlers[`${id}:${tipo}`] = fn; },
    replaceChildren() {}
  });
  const nombres = ['email', 'password', 'nombre', 'apellido', 'telefono', 'fecha_nacimiento', 'rut', 'direccion',
    'foto', 'responsable_1_nombre', 'responsable_1_foto', 'responsable_2_nombre', 'responsable_2_foto'];
  const campos = () => Object.fromEntries(nombres.map(nombre => [nombre, {
    value: '', files: [], selectionStart: null, setCustomValidity() {}
  }]));
  const auth = { ...elemento('auth-form'), elements: campos(), reset() {} };
  const submit = { disabled: false };
  const perfil = { ...elemento('perfil-form'), elements: campos(), reset() {}, querySelector: () => submit };
  const solicitudForm = { ...elemento('solicitud-form'), elements: {
    alumno_nombre: { value: '' }, alumno_rut: { value: '' }
  }, reset() {}, querySelector: () => submit };
  const ids = ['auth-submit', 'registro-info', 'registro-datos', 'resend-confirmation', 'logout', 'portal', 'auth',
    'contenido', 'usuario', 'foto-estado', 'responsable-1-estado', 'responsable-2-estado',
    'perfil-resumen', 'perfil-resumen-contenido', 'perfil-editar', 'perfil-cancelar',
    'solicitudes-lista'];
  const elementos = Object.fromEntries(ids.map(id => [id, elemento(id)]));
  elementos['auth-form'] = auth;
  elementos['perfil-form'] = perfil;
  elementos['solicitud-form'] = solicitudForm;
  const tabs = ['ingresar', 'registro'].map(tab => ({ ...elemento(tab), dataset: { authTab: tab } }));
  const session = { user: { id: 'user-1', email: 'test@example.org' } };
  const supabase = {
    auth: {
      getSession: async () => ({ data: { session: null }, error: null }),
      signUp: async payload => { signup = payload; return { data: { session: null }, error: null }; },
      signInWithPassword: async () => ({ data: { session }, error: null })
    },
    from(tabla) {
      const query = {
        select() { return this; },
        eq() { return this; },
        single: async () => ({ data: { rol: 'apoderado' } }),
        maybeSingle: async () => ({ data: guardado }),
        order: async () => {
          if (tabla === 'alumnos') { consultaAlumnos++; return { data: alumnos }; }
          if (tabla === 'solicitudes_vinculacion') return { data: solicitudes };
          return { data: [] };
        },
        then: (resolve, reject) => Promise.resolve({ data: tabla === 'consentimientos_alumnos' ? decisiones : [] }).then(resolve, reject),
        upsert: async values => {
          if (tabla === 'consentimientos_alumnos') { decisiones = [{ ...values }]; return { data: null }; }
          if (fallarGuardado) return { error: new Error('Error de prueba') };
          guardado = { ...values };
          return { data: null };
        },
        insert: async values => {
          if (fallarSolicitud) return { error: { code: '23505', message: 'duplicate' } };
          solicitudGuardada = { ...values };
          solicitudes = [{ ...solicitudGuardada, id: 'solicitud-1', estado: 'pendiente', creado_en: '2026-12-28T12:00:00Z' }];
          return { data: null };
        }
      };
      return query;
    },
    storage: { from: () => ({
      upload: async path => { subidas.push(path); return { data: {} }; },
      remove: async paths => { eliminadas.push(...paths); return { data: {} }; },
      createSignedUrl: async path => fallarFoto
        ? { error: new Error('Foto no disponible') }
        : { data: { signedUrl: `https://imagenes.example/${path}` } }
    }) }
  };
  const sandbox = {
    document: {
      querySelectorAll: selector => selector === '[data-auth-tab]' ? tabs : []
    },
    location: { protocol: 'https:', origin: 'https://escuela.example' },
    crypto: { randomUUID: () => `foto-${subidas.length + 1}` },
    supabase,
    exigirConfiguracion: () => supabase,
    comprimirImagen: async () => ({}),
    $: selector => elementos[selector.slice(1)],
    datos: form => Object.fromEntries(Object.entries(form.elements).map(([key, value]) => [key, value.value])),
    comprobar: result => { if (result.error) throw result.error; return result.data; },
    e: value => String(value ?? '').replace(/[&<>"']/g, c => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[c]),
    formatoFecha: value => value,
    formatoRut: comunes.formatoRut,
    actualizarCampoRut: comunes.actualizarCampoRut,
    inicializarCamposRut: () => {},
    ...perfilHelpers,
    ...consentimientoHelpers,
    hoy: () => '2026-12-28',
    mensaje: (texto, error) => mensajes.push({ texto, error }),
    errorMensaje: error => mensajes.push({ texto: error.message, error: true }),
    console
  };
  const codigo = readFileSync(join(__dirname, '..', 'js', 'apoderados.js'), 'utf8')
    .replace(/^import .*;\r?\n/gm, '');
  vm.runInNewContext(codigo, sandbox);
  return {
    handlers, tabs, auth, perfil, solicitudForm, mensajes, subidas, eliminadas, submit, elementos,
    get guardado() { return guardado; },
    set guardado(value) { guardado = value; },
    get signup() { return signup; },
    get consultaAlumnos() { return consultaAlumnos; },
    get decisiones() { return decisiones; },
    get solicitudGuardada() { return solicitudGuardada; },
    set fallarSolicitud(value) { fallarSolicitud = value; },
    set alumnos(value) { alumnos = value; },
    set fallarGuardado(value) { fallarGuardado = value; },
    set fallarFoto(value) { fallarFoto = value; }
  };
}

const llenarDatos = form => {
  Object.entries({ nombre: 'Ana', apellido: 'Prueba', telefono: '12345678', fecha_nacimiento: '1990-01-01',
    rut: '12345678-9', direccion: 'Dirección de prueba' }).forEach(([campo, valor]) => { form.elements[campo].value = valor; });
};
const evento = form => ({ preventDefault() {}, currentTarget: form });

test('registro conserva los datos y espera confirmación antes de pedir la foto', async () => {
  const env = crearEntorno();
  env.handlers['registro:click']();
  llenarDatos(env.auth);
  env.auth.elements.email.value = 'test@example.org';
  env.auth.elements.password.value = 'password123';
  await env.handlers['auth-form:submit'](evento(env.auth));
  assert.equal(env.signup.options.data.datos_apoderado.nombre, 'Ana');
  assert.equal(env.signup.options.data.datos_apoderado.rut, '12.345.678-9');
  assert.equal(env.signup.options.emailRedirectTo, 'https://escuela.example/apoderados');
  assert.match(env.mensajes.at(-1).texto, /confirmar la cuenta/);
  assert.equal(env.auth.elements.email.value, 'test@example.org');
  assert.equal(env.auth.elements.password.value, '');
});

test('cuenta existente debe completar su perfil antes de mostrar alumnos', async () => {
  const env = crearEntorno();
  await env.handlers['auth-form:submit'](evento(env.auth));
  assert.equal(env.consultaAlumnos, 0);
  assert.equal(env.perfil.elements.foto.required, true);
  assert.match(env.mensajes.at(-1).texto, /Completa tus datos/);
});

test('responsables requieren nombre y foto; guarda fotos privadas y limpia ante errores', async () => {
  const env = crearEntorno();
  await env.handlers['auth-form:submit'](evento(env.auth));
  llenarDatos(env.perfil);
  env.perfil.elements.foto.files = [{}];
  env.perfil.elements.responsable_1_nombre.value = 'Responsable';
  await env.handlers['perfil-form:submit'](evento(env.perfil));
  assert.match(env.mensajes.at(-1).texto, /foto del responsable 1/);
  assert.equal(env.subidas.length, 0);
  env.perfil.elements.responsable_1_foto.files = [{}];
  env.fallarGuardado = true;
  await env.handlers['perfil-form:submit'](evento(env.perfil));
  assert.deepEqual(env.eliminadas, env.subidas);
  env.fallarGuardado = false;
  await env.handlers['perfil-form:submit'](evento(env.perfil));
  assert.match(env.guardado.foto_ruta, /^user-1\//);
  assert.equal(env.guardado.rut, '12.345.678-9');
  assert.match(env.guardado.responsable_1_foto_ruta, /^user-1\//);
  assert.equal(env.guardado.responsable_2_nombre, null);
  assert.equal(env.consultaAlumnos, 1);
  assert.equal(env.perfil.classList.contains('hidden'), true);
  assert.equal(env.elementos['perfil-resumen'].classList.contains('hidden'), false);
  assert.match(env.elementos['perfil-resumen-contenido'].innerHTML, /Responsable/);
  const anterior = env.guardado.responsable_1_foto_ruta;
  env.perfil.elements.foto.files = [];
  env.perfil.elements.responsable_1_foto.files = [];
  env.perfil.elements.responsable_1_nombre.value = '';
  await env.handlers['perfil-form:submit'](evento(env.perfil));
  assert.equal(env.guardado.responsable_1_nombre, null);
  assert.equal(env.guardado.responsable_1_foto_ruta, null);
  assert.ok(env.eliminadas.includes(anterior));
});

test('perfil completo se muestra en lectura y permite editar y cancelar', async () => {
  const env = crearEntorno();
  env.guardado = { nombre: 'Ana <Prueba>', apellido: 'Pérez', telefono: '123', fecha_nacimiento: '1990-01-01',
    rut: '170066839', direccion: 'Calle 1', foto_ruta: 'user-1/a.webp',
    responsable_1_nombre: 'Carlos', responsable_1_foto_ruta: 'user-1/b.webp',
    responsable_2_nombre: 'Rosa', responsable_2_foto_ruta: 'user-1/c.webp' };
  await env.handlers['auth-form:submit'](evento(env.auth));
  const resumen = env.elementos['perfil-resumen-contenido'].innerHTML;
  assert.match(resumen, /Ana &lt;Prueba&gt;/);
  assert.match(resumen, /17\.006\.683-9/);
  assert.match(resumen, /user-1\/a\.webp/);
  assert.match(resumen, /Carlos/);
  assert.match(resumen, /user-1\/b\.webp/);
  assert.match(resumen, /Rosa/);
  assert.match(resumen, /user-1\/c\.webp/);
  assert.equal(env.perfil.classList.contains('hidden'), true);
  env.handlers['perfil-editar:click']();
  assert.equal(env.perfil.classList.contains('hidden'), false);
  env.perfil.elements.nombre.value = 'Cambio sin guardar';
  env.handlers['perfil-cancelar:click']();
  assert.equal(env.perfil.classList.contains('hidden'), true);
  assert.equal(env.perfil.elements.nombre.value, 'Ana <Prueba>');
});

test('indica si no puede cargar las fotos sin ocultar el perfil', async () => {
  const env = crearEntorno();
  env.guardado = { nombre: 'Ana', apellido: 'Pérez', telefono: '123', fecha_nacimiento: '1990-01-01',
    rut: '123-4', direccion: 'Calle 1', foto_ruta: 'user-1/a.webp' };
  env.fallarFoto = true;
  await env.handlers['auth-form:submit'](evento(env.auth));
  assert.match(env.elementos['perfil-resumen-contenido'].innerHTML, /No se pudo cargar la foto/);
  assert.equal(env.elementos['perfil-resumen'].classList.contains('hidden'), false);
});

test('consentimientos pendientes se guardan por alumno con las tres decisiones', async () => {
  const env = crearEntorno();
  env.guardado = { nombre: 'Ana', apellido: 'Pérez', telefono: '123', fecha_nacimiento: '1990-01-01',
    rut: '123-4', direccion: 'Calle 1', foto_ruta: 'user-1/a.webp' };
  env.alumnos = [{ id: 'alumno-1', nombre: 'Alumno', nivel: 'Kínder', foto_ruta: null }];
  await env.handlers['auth-form:submit'](evento(env.auth));
  assert.match(env.elementos.contenido.innerHTML, /Pendiente/);
  const form = {
    matches: () => true,
    dataset: { alumnoId: 'alumno-1' },
    elements: { galeria: { checked: true }, logros: { checked: false }, redes_sociales: { checked: true } },
    querySelector: () => ({ disabled: false })
  };
  await env.handlers['contenido:submit']({ target: form, preventDefault() {} });
  assert.equal(env.decisiones[0].alumno_id, 'alumno-1');
  assert.equal(env.decisiones[0].apoderado_id, 'user-1');
  assert.equal(env.decisiones[0].galeria, true);
  assert.equal(env.decisiones[0].logros, false);
  assert.match(env.elementos.contenido.innerHTML, /No autorizado/);
  assert.doesNotMatch(env.elementos.contenido.innerHTML, />Pendiente</);
});

test('solicitud de vinculación envía nombre y RUT normalizado sin dar acceso directo', async () => {
  const env = crearEntorno();
  env.guardado = { nombre: 'Ana', apellido: 'Pérez', telefono: '123', fecha_nacimiento: '1990-01-01',
    rut: '123-4', direccion: 'Calle 1', foto_ruta: 'user-1/a.webp' };
  await env.handlers['auth-form:submit'](evento(env.auth));
  env.solicitudForm.elements.alumno_nombre.value = 'Nombre del alumno';
  env.solicitudForm.elements.alumno_rut.value = '12345678-9';
  await env.handlers['solicitud-form:submit'](evento(env.solicitudForm));
  assert.deepEqual(env.solicitudGuardada, {
    apoderado_id: 'user-1', alumno_nombre: 'Nombre del alumno', alumno_rut: '12.345.678-9'
  });
  assert.match(env.elementos['solicitudes-lista'].innerHTML, /Pendiente de revisión/);
  assert.equal(env.consultaAlumnos, 1);
});

test('solicitud rechaza el RUT incorrecto y reporta duplicados', async () => {
  const env = crearEntorno();
  env.guardado = { nombre: 'Ana', apellido: 'Pérez', telefono: '123', fecha_nacimiento: '1990-01-01',
    rut: '123-4', direccion: 'Calle 1', foto_ruta: 'user-1/a.webp' };
  await env.handlers['auth-form:submit'](evento(env.auth));
  env.solicitudForm.elements.alumno_nombre.value = 'Nombre del alumno';
  env.solicitudForm.elements.alumno_rut.value = 'no-es-rut';
  await env.handlers['solicitud-form:submit'](evento(env.solicitudForm));
  assert.match(env.mensajes.at(-1).texto, /RUT válido/);
  assert.equal(env.solicitudGuardada, null);
  env.solicitudForm.elements.alumno_rut.value = '12345678-9';
  env.fallarSolicitud = true;
  await env.handlers['solicitud-form:submit'](evento(env.solicitudForm));
  assert.match(env.mensajes.at(-1).texto, /solicitud pendiente/);
});
