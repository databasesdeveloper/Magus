import { supabase, exigirConfiguracion } from './supabaseClient.js';
import { comprimirImagen } from './utils/imageCompressor.js';
import { $, datos, comprobar, escapeHTML as e, formatoFecha, formatoRut, actualizarCampoRut, inicializarCamposRut, hoy, mensaje, errorMensaje } from './utils/common.js';
import { descargarDocumento } from './utils/documentos.mjs';
import { cargarFotosApoderado, resumenApoderado } from './utils/perfilApoderado.js';
import { permisos, estadoPermiso, resumenConsentimientos } from './utils/consentimientos.js';

let rol = '';
inicializarCamposRut();
const estado = { publicaciones: [], alumnos: [], evaluaciones: [], informes: [], perfiles: [], vinculos: [], datosApoderados: [], consentimientos: [], notificaciones: [], solicitudes: [], eventos: [] };
const puede = (...roles) => roles.includes(rol);
const nombreAlumno = id => estado.alumnos.find(item => item.id === id)?.nombre || 'Alumno no disponible';
const nombreApoderado = id => estado.perfiles.find(item => item.id === id)?.correo || 'Cuenta no disponible';
const botones = (tipo, id, extra = '') => `<div class="record-actions"><button class="btn btn-light btn-small" data-accion="editar" data-tipo="${tipo}" data-id="${e(id)}">Editar</button>${extra}<button class="btn btn-danger btn-small" data-accion="eliminar" data-tipo="${tipo}" data-id="${e(id)}">Eliminar</button></div>`;

$('#login-form').addEventListener('submit', async event => {
  event.preventDefault();
  const button = event.currentTarget.querySelector('button');
  button.disabled = true;
  try {
    const result = await exigirConfiguracion().auth.signInWithPassword(datos(event.currentTarget));
    if (result.error) throw result.error;
    await iniciar(result.data.session);
    event.target.reset();
  } catch (error) { errorMensaje(error); }
  finally { button.disabled = false; }
});
$('#logout').addEventListener('click', async () => {
  try {
    comprobar(await supabase.auth.signOut());
    location.href = '/admin';
  } catch (error) { errorMensaje(error); }
});
document.querySelectorAll('[data-tab]').forEach(button => button.addEventListener('click', () => {
  document.querySelectorAll('[data-tab]').forEach(item => item.classList.toggle('active', item === button));
  document.querySelectorAll('[data-panel]').forEach(panel => panel.classList.toggle('hidden', panel.dataset.panel !== button.dataset.tab));
}));
document.querySelectorAll('[data-reset]').forEach(button => button.addEventListener('click', () => resetFormulario(button.dataset.reset)));
function resetFormulario(id) {
  const form = $(`#${id}`);
  form.reset();
  if (form.elements.id) form.elements.id.value = '';
  if (form.elements.fecha) form.elements.fecha.value = hoy();
  if (form.elements.rut) actualizarCampoRut(form.elements.rut);
  const estadoImagen = form.querySelector('[data-imagen-estado]');
  if (estadoImagen) estadoImagen.textContent = '';
}
async function iniciar(session) {
  if (!session) return;
  const perfil = comprobar(await supabase.from('perfiles_usuarios').select('rol').eq('id', session.user.id).single());
  if (!['admin', 'educadora', 'fonoaudiologa'].includes(perfil.rol)) throw new Error('Esta cuenta no tiene acceso de funcionario. Usa el portal de apoderados.');
  rol = perfil.rol;
  $('#usuario').textContent = `${session.user.email} · ${rol}`;
  document.querySelectorAll('[data-roles]').forEach(item => item.classList.toggle('hidden', !item.dataset.roles.split(',').includes(rol)));
  $('#auth').classList.add('hidden');
  $('#app').classList.remove('hidden');
  resetFormulario('publicacion-form');
  resetFormulario('informe-form');
  resetFormulario('evento-form');
  await cargar();
}
async function cargar() {
  const trabajos = [
    supabase.from('publicaciones').select('*').order('fecha', { ascending: false }),
    supabase.from('avisos').select('*').eq('id', 1).single(),
    supabase.from('alumnos').select('*').order('nombre'),
    supabase.from('consentimientos_alumnos').select('*'),
    supabase.from('eventos').select('*').order('fecha').order('hora')
  ];
  if (puede('admin', 'educadora')) trabajos.push(supabase.from('evaluaciones').select('*').order('actualizado_en', { ascending: false }));
  if (puede('admin', 'fonoaudiologa')) trabajos.push(supabase.from('informes_fonoaudiologia').select('*').order('fecha', { ascending: false }));
  if (rol === 'admin') {
    trabajos.push(supabase.from('perfiles_usuarios').select('id,correo').eq('rol', 'apoderado').order('correo'));
    trabajos.push(supabase.from('apoderados_alumnos').select('*'));
    trabajos.push(supabase.from('datos_apoderados').select('*'));
    trabajos.push(supabase.from('notificaciones_apoderados').select('*').order('creado_en', { ascending: false }));
    trabajos.push(supabase.from('solicitudes_vinculacion').select('*').order('creado_en', { ascending: false }));
  }
  const resultados = await Promise.all(trabajos);
  let i = 0;
  estado.publicaciones = comprobar(resultados[i++]);
  const aviso = comprobar(resultados[i++]);
  estado.alumnos = await Promise.all(comprobar(resultados[i++]).map(async alumno => {
    if (!alumno.foto_ruta) return { ...alumno, foto_url: '' };
    const foto = comprobar(await supabase.storage.from('fotos_alumnos').createSignedUrl(alumno.foto_ruta, 60));
    return { ...alumno, foto_url: foto.signedUrl };
  }));
  estado.consentimientos = comprobar(resultados[i++]);
  estado.eventos = comprobar(resultados[i++]);
  if (puede('admin', 'educadora')) estado.evaluaciones = comprobar(resultados[i++]);
  if (puede('admin', 'fonoaudiologa')) estado.informes = comprobar(resultados[i++]);
  if (rol === 'admin') {
    estado.perfiles = comprobar(resultados[i++]);
    estado.vinculos = comprobar(resultados[i++]);
    estado.datosApoderados = await Promise.all(comprobar(resultados[i++]).map(async perfil => ({
      ...perfil, fotos: await cargarFotosApoderado(supabase, perfil)
    })));
    estado.notificaciones = comprobar(resultados[i++]);
    estado.solicitudes = comprobar(resultados[i++]);
  }
  const form = $('#aviso-form');
  form.elements.activo.checked = aviso.activo;
  form.elements.texto.value = aviso.texto;
  form.elements.urgencia.value = aviso.urgencia;
  form.dataset.imagenRuta = aviso.imagen_ruta || '';
  renderizar();
}
function opciones(select, items, label) {
  const anterior = select.value;
  select.innerHTML = `<option value="">Selecciona ${label}</option>` + items.map(item => `<option value="${e(item.id)}">${e(item.nombre || item.correo)}</option>`).join('');
  if (items.some(item => item.id === anterior)) select.value = anterior;
}
function renderizar() {
  document.querySelectorAll('.alumno-select').forEach(select => opciones(select, estado.alumnos, 'un alumno'));
  if (rol === 'admin') opciones($('#apoderado-select'), estado.perfiles, 'un apoderado');
  $('#publicaciones-lista').innerHTML = estado.publicaciones.length ? estado.publicaciones.map(p => {
    const imagenes = p.imagenes_rutas?.length || (p.imagen_ruta ? 1 : 0);
    return `<article class="record"><h4 class="font-bold">${e(p.titulo)}</h4><p class="muted text-sm">${e(formatoFecha(p.fecha))} · ${e(p.categoria)} · ${imagenes} ${imagenes === 1 ? 'foto' : 'fotos'}</p>${botones('publicaciones', p.id)}</article>`;
  }).join('') : '<p class="muted mt-3">No hay publicaciones.</p>';
  if (puede('admin', 'educadora', 'fonoaudiologa')) {
    $('#alumnos-lista').innerHTML = estado.alumnos.length ? estado.alumnos.map(a => `<details class="record-disclosure"><summary><div class="student-row">${a.foto_url ? `<img class="student-photo" src="${e(a.foto_url)}" alt="Foto de ${e(a.nombre)}">` : '<div class="student-photo student-photo-empty" aria-hidden="true">👤</div>'}<div><h4 class="font-bold">${e(a.nombre)}</h4><p class="muted text-sm">${e(formatoRut(a.rut))} · ${e(a.nivel)}</p></div></div></summary><div class="record-disclosure-content"><dl class="student-data-grid"><div><dt>Fecha de nacimiento</dt><dd>${e(formatoFecha(a.fecha_nacimiento))}</dd></div><div><dt>RUT</dt><dd>${e(formatoRut(a.rut))}</dd></div><div><dt>Nivel</dt><dd>${e(a.nivel)}</dd></div><div><dt>Apoderado</dt><dd>${e(a.apoderado_nombre)}</dd></div><div><dt>Contacto</dt><dd>${e(a.apoderado_contacto)}</dd></div></dl><h5 class="font-bold mt-3">Consentimiento de privacidad</h5>${resumenConsentimientos(estado.consentimientos.find(item => item.alumno_id === a.id))}${puede('admin', 'educadora') ? botones('alumnos', a.id) : ''}</div></details>`).join('') : '<p class="muted mt-3">No hay alumnos.</p>';
  }
  if (puede('admin', 'educadora')) {
    $('#evaluaciones-lista').innerHTML = estado.evaluaciones.length ? estado.evaluaciones.map(v => `<article class="record"><h4 class="font-bold">${e(nombreAlumno(v.alumno_id))} · ${e(v.periodo)}</h4><p class="muted text-sm">Comunicación: ${e(v.comunicacion)} · Desarrollo: ${e(v.desarrollo)} · Entorno: ${e(v.entorno)}</p>${botones('evaluaciones', v.id, `<button class="btn btn-light btn-small" data-accion="pdf" data-tipo="evaluaciones" data-id="${e(v.id)}">Descargar PDF</button>`)}</article>`).join('') : '<p class="muted mt-3">No hay evaluaciones.</p>';
  }
  if (puede('admin', 'fonoaudiologa')) {
    $('#informes-lista').innerHTML = estado.informes.length ? estado.informes.map(v => `<article class="record"><h4 class="font-bold">${e(nombreAlumno(v.alumno_id))} · ${e(v.tipo)}</h4><p class="muted text-sm">${e(formatoFecha(v.fecha))}</p>${botones('informes', v.id, `<button class="btn btn-light btn-small" data-accion="pdf" data-tipo="informes" data-id="${e(v.id)}">Descargar PDF</button>${v.archivo_ruta ? `<button class="btn btn-light btn-small" data-accion="archivo" data-id="${e(v.id)}">Abrir adjunto</button>` : ''}`)}</article>`).join('') : '<p class="muted mt-3">No hay informes.</p>';
  }
  $('#eventos-lista').innerHTML = estado.eventos.length ? estado.eventos.map(evento => `<article class="record"><h4 class="font-bold">${e(evento.titulo)}</h4><p class="muted text-sm">${e(formatoFecha(evento.fecha))} · ${e(evento.hora.slice(0, 5))}</p>${evento.imagen_ruta ? `<p class="muted text-sm">Portada cargada.</p>` : ''}${evento.descripcion ? `<p>${e(evento.descripcion)}</p>` : ''}${botones('eventos', evento.id)}</article>`).join('') : '<p class="muted mt-3">No hay eventos agendados.</p>';
  if (rol === 'admin') {
    $('#solicitudes-vinculacion-lista').innerHTML = estado.solicitudes.length ? estado.solicitudes.map(solicitud => {
      const rutNormalizado = formatoRut(solicitud.alumno_rut);
      const coincidencias = estado.alumnos.filter(alumno => formatoRut(alumno.rut) === rutNormalizado);
      const estadoLabel = { pendiente: 'Pendiente', aprobada: 'Aprobada', rechazada: 'Rechazada' }[solicitud.estado] || solicitud.estado;
      return `<article class="record"><h3 class="font-bold">${e(solicitud.alumno_nombre)} · ${e(solicitud.alumno_rut)}</h3><p class="muted text-sm">${e(nombreApoderado(solicitud.apoderado_id))} · ${e(formatoFecha(solicitud.creado_en.slice(0, 10)))} · ${e(estadoLabel)}</p>${solicitud.estado === 'pendiente' ? `<label class="form-label mt-3">Alumno registrado para comparar por RUT<select class="field mt-1" data-solicitud-alumno="${e(solicitud.id)}"><option value="">Selecciona el registro que verificaste</option>${coincidencias.map(alumno => `<option value="${e(alumno.id)}">${e(alumno.nombre)} · ${e(formatoRut(alumno.rut))}</option>`).join('')}</select></label><div class="record-actions"><button class="btn btn-primary btn-small" data-accion="resolver-solicitud" data-id="${e(solicitud.id)}" data-resultado="aprobar">Aprobar vinculación</button><button class="btn btn-danger btn-small" data-accion="resolver-solicitud" data-id="${e(solicitud.id)}" data-resultado="rechazar">Rechazar</button></div>` : ''}</article>`;
    }).join('') : '<p class="muted mt-3">No hay solicitudes.</p>';
    $('#vinculos-lista').innerHTML = estado.vinculos.length ? estado.vinculos.map(v => `<article class="record"><p>${e(nombreApoderado(v.apoderado_id))} · ${e(nombreAlumno(v.alumno_id))}</p><button class="btn btn-danger btn-small mt-2" data-accion="desvincular" data-apoderado="${e(v.apoderado_id)}" data-alumno="${e(v.alumno_id)}">Desvincular</button></article>`).join('') : '<p class="muted mt-3">No hay vínculos.</p>';
    $('#notificaciones-apoderados').innerHTML = estado.notificaciones.length ? estado.notificaciones.map(n => {
      const detalles = n.detalles || {};
      let cambios;
      if (n.tipo === 'consentimiento') {
        cambios = permisos.filter(({ campo }) => !detalles.antes || detalles.antes[campo] !== detalles.despues?.[campo])
          .map(({ campo, titulo }) => `${e(titulo)}: ${e(estadoPermiso(detalles.antes?.[campo]))} → ${e(estadoPermiso(detalles.despues?.[campo]))}`).join('<br>');
      } else {
        const nombres = { nombre: 'nombre', apellido: 'apellido', telefono: 'teléfono', fecha_nacimiento: 'fecha de nacimiento', rut: 'RUT', direccion: 'dirección', foto_ruta: 'foto', responsable_1_nombre: 'nombre del responsable 1', responsable_1_foto_ruta: 'foto del responsable 1', responsable_2_nombre: 'nombre del responsable 2', responsable_2_foto_ruta: 'foto del responsable 2' };
        cambios = `Datos modificados: ${e((detalles.campos || []).map(campo => nombres[campo] || campo).join(', '))}`;
      }
      return `<article class="record"><p class="font-bold">${e(nombreApoderado(n.apoderado_id))}${n.alumno_id ? ` · ${e(nombreAlumno(n.alumno_id))}` : ''}</p><p class="muted text-sm">${e(new Date(n.creado_en).toLocaleString('es-CL'))} · ${n.leida_en ? 'Leída' : 'Nueva'}</p><p>${cambios}</p>${n.leida_en ? '' : `<button class="btn btn-light btn-small mt-2" data-accion="leer-notificacion" data-id="${e(n.id)}">Marcar como leída</button>`}</article>`;
    }).join('') : '<p class="muted mt-3">No hay notificaciones.</p>';
    $('#datos-apoderados-lista').innerHTML = estado.perfiles.length ? estado.perfiles.map(perfil => {
      const datos = estado.datosApoderados.find(item => item.apoderado_id === perfil.id);
      if (!datos) return `<details class="record-disclosure"><summary><div><h4 class="font-bold">${e(perfil.correo)}</h4><p class="muted text-sm">Datos pendientes.</p></div></summary></details>`;
      return `<details class="record-disclosure"><summary><div><h4 class="font-bold">${e([datos.nombre, datos.apellido].filter(Boolean).join(' ') || perfil.correo)}</h4><p class="muted text-sm">${e(perfil.correo)} · ${e(datos.telefono || 'Sin teléfono')}</p></div></summary><div class="record-disclosure-content">${resumenApoderado(datos, perfil.correo, datos.fotos, true)}</div></details>`;
    }).join('') : '<p class="muted mt-3">No hay apoderados registrados.</p>';
  }
}
function formulario(id, campos) {
  const form = $(`#${id}`);
  Object.entries(campos).forEach(([key, value]) => {
    const element = form.elements[key];
    if (!element || element.type === 'file') return;
    if (element.type === 'checkbox') element.checked = Boolean(value);
    else element.value = value ?? '';
  });
  if (form.elements.rut) actualizarCampoRut(form.elements.rut);
  form.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
async function guardar(tabla, values, id) {
  const query = id ? supabase.from(tabla).update(values).eq('id', id) : supabase.from(tabla).insert(values);
  comprobar(await query.select().single());
}
async function subir(bucket, blob, extension, contentType, folder = '') {
  const path = `${folder ? `${folder}/` : ''}${crypto.randomUUID()}.${extension}`;
  comprobar(await supabase.storage.from(bucket).upload(path, blob, { contentType, upsert: false }));
  return path;
}
async function limpiarSubidas(bucket, paths, original) {
  if (paths.length) {
    const result = await supabase.storage.from(bucket).remove(paths);
    if (result.error) {
      console.error('No se pudo limpiar el archivo subido:', result.error);
      throw new Error(`${original.message || 'No se pudo guardar.'} Además, quedó un archivo sin asociar en Storage; avisa al administrador.`);
    }
  }
  throw original;
}
async function limpiarSubida(bucket, path, original) {
  return limpiarSubidas(bucket, path ? [path] : [], original);
}
function manejarFormulario(selector, accion) {
  $(selector).addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector('button[type="submit"], button:not([type])');
    button.disabled = true;
    try {
      const advertencia = await accion(form);
      await cargar();
      mensaje(advertencia || 'Cambios guardados correctamente.', Boolean(advertencia));
    }
    catch (error) { errorMensaje(error); }
    finally { button.disabled = false; }
  });
}
manejarFormulario('#publicacion-form', async form => {
  const { id, titulo, descripcion, categoria, fecha } = datos(form);
  const files = Array.from(form.elements.imagenes.files);
  const existente = estado.publicaciones.find(item => item.id === id);
  const imagenesActuales = existente?.imagenes_rutas?.length ? existente.imagenes_rutas : existente?.imagen_ruta ? [existente.imagen_ruta] : [];
  const values = { titulo, descripcion, categoria, fecha };
  const paths = [];
  try {
    for (const file of files) paths.push(await subir('galeria', await comprimirImagen(file), 'webp', 'image/webp'));
    values.imagenes_rutas = [...imagenesActuales, ...paths];
    await guardar('publicaciones', values, id);
  } catch (error) {
    await limpiarSubidas('galeria', paths, error);
  }
  resetFormulario('publicacion-form');
});
manejarFormulario('#aviso-form', async form => {
  const values = { texto: form.elements.texto.value.trim(), urgencia: form.elements.urgencia.value, activo: form.elements.activo.checked };
  if (values.activo && !values.texto) throw new Error('Escribe un texto antes de activar el aviso.');
  const file = form.elements.imagen.files[0];
  let path;
  if (file) {
    path = await subir('galeria', await comprimirImagen(file), 'webp', 'image/webp');
    values.imagen_ruta = path;
  }
  try { await guardar('avisos', values, 1); }
  catch (error) { await limpiarSubida('galeria', path, error); }
  form.elements.imagen.value = '';
});
manejarFormulario('#evento-form', async form => {
  const { id, titulo, descripcion, fecha, hora } = datos(form);
  const existente = estado.eventos.find(evento => evento.id === id);
  const values = {
    titulo: titulo.trim(), descripcion: descripcion.trim(),
    fecha, hora, imagen_ruta: existente?.imagen_ruta || null
  };
  const file = form.elements.imagen.files[0];
  let path;
  if (file) {
    path = await subir('galeria', await comprimirImagen(file), 'webp', 'image/webp');
    values.imagen_ruta = path;
  }
  try { await guardar('eventos', values, id); }
  catch (error) { await limpiarSubida('galeria', path, error); }
  if (path && existente?.imagen_ruta) {
    const result = await supabase.storage.from('galeria').remove([existente.imagen_ruta]);
    if (result.error) {
      console.error('No se pudo borrar la portada anterior del evento:', result.error);
      resetFormulario('evento-form');
      return 'El evento se guardó, pero no se pudo borrar la portada anterior de Storage.';
    }
  }
  resetFormulario('evento-form');
});
manejarFormulario('#alumno-form', async form => {
  const { id, nombre, rut, fecha_nacimiento, nivel, apoderado_nombre, apoderado_contacto } = datos(form);
  const actual = estado.alumnos.find(alumno => alumno.id === id);
  const file = form.elements.foto.files[0];
  const rutFormateado = formatoRut(rut);
  if (estado.alumnos.some(alumno => alumno.id !== id && formatoRut(alumno.rut) === rutFormateado)) {
    throw new Error('Ya existe un alumno con este RUT.');
  }
  const values = { nombre, rut: rutFormateado, fecha_nacimiento, nivel, apoderado_nombre, apoderado_contacto };
  if (!id && file) values.id = crypto.randomUUID();
  let path;
  if (file) {
    const alumnoId = id || values.id;
    path = await subir('fotos_alumnos', await comprimirImagen(file), 'webp', 'image/webp', alumnoId);
    values.foto_ruta = path;
  }
  try { await guardar('alumnos', values, id); }
  catch (error) { await limpiarSubida('fotos_alumnos', path, error); }
  let advertencia = '';
  if (file && actual?.foto_ruta) {
    const result = await supabase.storage.from('fotos_alumnos').remove([actual.foto_ruta]);
    if (result.error) {
      console.error('No se pudo reemplazar la foto anterior del alumno:', result.error);
      advertencia = 'La nueva foto se guardó, pero no se pudo borrar la anterior de Storage.';
    }
  }
  resetFormulario('alumno-form');
  return advertencia;
});
manejarFormulario('#evaluacion-form', async form => {
  const values = datos(form);
  values.actualizado_en = new Date().toISOString();
  comprobar(await supabase.from('evaluaciones').upsert(values, { onConflict: 'alumno_id,periodo' }).select().single());
});
manejarFormulario('#informe-form', async form => {
  const { id, alumno_id, fecha, tipo, diagnostico, fonologico, morfosintactico, lexico_semantico, pragmatico, sugerencias } = datos(form);
  if (id && estado.informes.find(item => item.id === id)?.alumno_id !== alumno_id) {
    throw new Error('No se puede cambiar el alumno de un informe existente. Crea un informe nuevo.');
  }
  const values = { alumno_id, fecha, tipo, diagnostico, fonologico, morfosintactico, lexico_semantico, pragmatico, sugerencias };
  const file = form.elements.archivo.files[0];
  let path;
  if (file) {
    const extensiones = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
    if (!extensiones[file.type] || file.size > 10 * 1024 * 1024) throw new Error('Adjunta un PDF o imagen JPEG, PNG o WebP de hasta 10 MB.');
    path = await subir('documentos_privados', file, extensiones[file.type], file.type);
    values.archivo_ruta = path;
  }
  try { await guardar('informes_fonoaudiologia', values, id); }
  catch (error) { await limpiarSubida('documentos_privados', path, error); }
  resetFormulario('informe-form');
});
manejarFormulario('#vinculo-form', async form => {
  const vinculo = datos(form);
  if (estado.vinculos.some(item => item.alumno_id === vinculo.alumno_id)) {
    throw new Error('Este alumno ya tiene apoderado. Desvincula la cuenta actual antes de asignar otra.');
  }
  const result = await supabase.from('apoderados_alumnos').insert(vinculo);
  if (result.error?.code === '23505') throw new Error('Este alumno ya tiene apoderado. Actualiza la página y revisa sus vínculos.');
  comprobar(result);
  form.reset();
});
function cargarEvaluacionExistente() {
  const form = $('#evaluacion-form');
  const item = estado.evaluaciones.find(v => v.alumno_id === form.elements.alumno_id.value && v.periodo === form.elements.periodo.value);
  for (const key of ['comunicacion', 'desarrollo', 'entorno']) form.elements[key].value = item?.[key] || '';
  form.elements.observaciones.value = item?.observaciones || '';
}
$('#evaluacion-form').elements.alumno_id.addEventListener('change', cargarEvaluacionExistente);
$('#evaluacion-form').elements.periodo.addEventListener('change', cargarEvaluacionExistente);

document.addEventListener('click', async event => {
  const button = event.target.closest('[data-accion]');
  if (!button) return;
  const { accion, tipo, id } = button.dataset;
  try {
    if (accion === 'resolver-solicitud') {
      const solicitud = estado.solicitudes.find(item => item.id === id && item.estado === 'pendiente');
      if (!solicitud) throw new Error('La solicitud ya fue resuelta o no está disponible. Actualiza el panel.');
      const accionSolicitud = button.dataset.resultado;
      if (!['aprobar', 'rechazar'].includes(accionSolicitud)) throw new Error('La decisión seleccionada no es válida.');
      const argumentos = { p_id: id, p_accion: accionSolicitud, p_alumno: null };
      if (accionSolicitud === 'aprobar') {
        const select = Array.from(document.querySelectorAll('[data-solicitud-alumno]')).find(item => item.dataset.solicitudAlumno === id);
        if (!select?.value) throw new Error('Selecciona el alumno cuyo nombre y RUT verificaste.');
        argumentos.p_alumno = select.value;
      } else if (!confirm('¿Rechazar esta solicitud? No dará acceso a información del alumno.')) return;
      button.disabled = true;
      try {
        comprobar(await supabase.rpc('resolver_solicitud', argumentos));
        await cargar();
        mensaje(accionSolicitud === 'aprobar' ? 'Solicitud aprobada y vínculo creado.' : 'Solicitud rechazada.');
      } finally { button.disabled = false; }
      return;
    }
    if (accion === 'leer-notificacion') {
      comprobar(await supabase.from('notificaciones_apoderados').update({ leida_en: new Date().toISOString() }).eq('id', id).select('id').single());
      await cargar(); mensaje('Notificación marcada como leída.'); return;
    }
    if (accion === 'desvincular') {
      if (!confirm('¿Desvincular esta cuenta del alumno? Los permisos vigentes deberán volver a registrarse con el nuevo apoderado.')) return;
      comprobar(await supabase.from('apoderados_alumnos').delete().eq('apoderado_id', button.dataset.apoderado).eq('alumno_id', button.dataset.alumno));
      await cargar(); mensaje('Cuenta desvinculada.'); return;
    }
    const item = estado[tipo || 'informes']?.find(v => v.id === id);
    if (!item) throw new Error('El registro ya no está disponible. Actualiza la página.');
    if (accion === 'editar') {
      const forms = { publicaciones: 'publicacion-form', alumnos: 'alumno-form', evaluaciones: 'evaluacion-form', informes: 'informe-form' };
      if (tipo === 'eventos') {
        formulario('evento-form', item);
        $('#evento-form [data-imagen-estado]').textContent = item.imagen_ruta ? 'Se conservará la portada actual si no eliges otra.' : 'Sin portada guardada.';
      } else formulario(forms[tipo], item);
    } else if (accion === 'eliminar') {
      const advertencia = tipo === 'alumnos' ? ' Se eliminarán también sus evaluaciones, informes y vínculos; los adjuntos de informes deben revisarse por separado.' : tipo === 'eventos' ? ' Se eliminará también su portada de la galería.' : ' Los archivos asociados no se eliminan automáticamente de Storage.';
      if (!confirm(`¿Eliminar este registro?${advertencia}`)) return;
      const tablas = { publicaciones: 'publicaciones', alumnos: 'alumnos', evaluaciones: 'evaluaciones', informes: 'informes_fonoaudiologia', eventos: 'eventos' };
      comprobar(await supabase.from(tablas[tipo]).delete().eq('id', id).select().single());
      let avisoFoto = '';
      if (tipo === 'alumnos' && item.foto_ruta) {
        const result = await supabase.storage.from('fotos_alumnos').remove([item.foto_ruta]);
        if (result.error) {
          console.error('No se pudo borrar la foto del alumno:', result.error);
          avisoFoto = 'El alumno se eliminó, pero no se pudo borrar su foto de Storage.';
        }
      }
      if (tipo === 'eventos' && item.imagen_ruta) {
        const result = await supabase.storage.from('galeria').remove([item.imagen_ruta]);
        if (result.error) {
          console.error('No se pudo borrar la portada del evento:', result.error);
          avisoFoto = 'El evento se eliminó, pero no se pudo borrar su portada de Storage.';
        }
      }
      await cargar(); mensaje(avisoFoto || 'Registro eliminado.', Boolean(avisoFoto));
    } else if (accion === 'pdf') {
      button.disabled = true;
      try { await descargarDocumento(supabase, tipo, id); }
      finally { button.disabled = false; }
    } else if (accion === 'archivo') {
      const ventana = window.open('', '_blank');
      if (!ventana) throw new Error('Permite ventanas emergentes para abrir el documento.');
      ventana.opener = null;
      try {
        const data = comprobar(await supabase.storage.from('documentos_privados').createSignedUrl(item.archivo_ruta, 60));
        ventana.location.href = data.signedUrl;
      } catch (error) { ventana.close(); throw error; }
    }
  } catch (error) { errorMensaje(error); }
});
if (supabase) supabase.auth.getSession().then(({ data, error }) => {
  if (error) throw error;
  if (data.session) return iniciar(data.session);
}).catch(errorMensaje);
else mensaje('Configura Supabase en js/config.js antes de ingresar.', true);
