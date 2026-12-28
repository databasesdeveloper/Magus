import { supabase, exigirConfiguracion } from './supabaseClient.js';
import { comprimirImagen } from './utils/imageCompressor.js';
import { $, datos, comprobar, escapeHTML as e, formatoFecha, formatoRut, actualizarCampoRut, inicializarCamposRut, hoy, mensaje, errorMensaje } from './utils/common.js';

let modo = 'ingresar';
let reenvioDisponible = false;
let usuarioActual = null;
let datosActuales = null;
const camposPerfil = ['nombre', 'apellido', 'telefono', 'fecha_nacimiento', 'rut', 'direccion'];
inicializarCamposRut();
document.querySelectorAll('input[name="fecha_nacimiento"]').forEach(input => { input.max = hoy(); });
const urlRedireccionApoderados = () => /^https?:$/.test(location.protocol) ? `${location.origin}/apoderados` : '';
document.querySelectorAll('[data-auth-tab]').forEach(button => button.addEventListener('click', () => {
  modo = button.dataset.authTab;
  document.querySelectorAll('[data-auth-tab]').forEach(tab => tab.classList.toggle('active', tab === button));
  $('#auth-submit').textContent = modo === 'ingresar' ? 'Ingresar' : 'Crear cuenta';
  $('#registro-info').classList.toggle('hidden', modo !== 'registro');
  $('#registro-datos').classList.toggle('hidden', modo !== 'registro');
  $('#registro-datos').disabled = modo !== 'registro';
  $('#resend-confirmation').classList.toggle('hidden', modo !== 'registro' && !reenvioDisponible);
  $('#auth-form').elements.password.autocomplete = modo === 'registro' ? 'new-password' : 'current-password';
}));
$('#auth-form').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = $('#auth-submit');
  button.disabled = true;
  try {
    const client = exigirConfiguracion();
    const valores = datos(form);
    const { email, password } = valores;
    if (modo === 'registro') {
      const redirectTo = urlRedireccionApoderados();
      const datosApoderado = Object.fromEntries(camposPerfil.map(campo => [campo, valores[campo].trim()]));
      if (Object.values(datosApoderado).some(valor => !valor)) throw new Error('Completa todos los datos del apoderado.');
      datosApoderado.rut = formatoRut(datosApoderado.rut);
      const options = { data: { datos_apoderado: datosApoderado } };
      if (redirectTo) options.emailRedirectTo = redirectTo;
      const { data, error } = await client.auth.signUp({ email, password, options });
      if (error) throw error;
      if (data.session) {
        await mostrarSesion(data.session);
        reenvioDisponible = false;
        $('#resend-confirmation').classList.add('hidden');
        form.reset();
      } else {
        reenvioDisponible = true;
        $('#resend-confirmation').classList.remove('hidden');
        form.elements.password.value = '';
        mensaje('Revisa tu correo para confirmar la cuenta. Si no llega, puedes solicitar otro enlace aquí.');
      }
    } else {
      const { data, error } = await client.auth.signInWithPassword({ email, password });
      if (error) {
        if (error.code === 'email_not_confirmed' || error.message === 'Email not confirmed') {
          reenvioDisponible = true;
          $('#resend-confirmation').classList.remove('hidden');
        }
        throw error;
      }
      await mostrarSesion(data.session);
      form.reset();
    }
  } catch (error) { errorMensaje(error); }
  finally { button.disabled = false; }
});
$('#resend-confirmation').addEventListener('click', async event => {
  const button = event.currentTarget;
  const email = $('#auth-form').elements.email;
  if (!email.reportValidity()) return;
  button.disabled = true;
  try {
    const request = { type: 'signup', email: email.value.trim() };
    const redirectTo = urlRedireccionApoderados();
    if (redirectTo) request.options = { emailRedirectTo: redirectTo };
    const { error } = await exigirConfiguracion().auth.resend(request);
    if (error) throw error;
    mensaje('Si la cuenta necesita confirmación, enviaremos un nuevo enlace. Revisa también la carpeta de spam.');
  } catch (error) { errorMensaje(error); }
  finally { button.disabled = false; }
});
$('#logout').addEventListener('click', async () => {
  try {
    comprobar(await exigirConfiguracion().auth.signOut());
    $('#portal').classList.add('hidden');
    $('#auth').classList.remove('hidden');
    $('#contenido').replaceChildren();
    usuarioActual = null;
    datosActuales = null;
    $('#perfil-form').reset();
    mensaje('Sesión cerrada.');
  } catch (error) { errorMensaje(error); }
});
async function mostrarSesion(session) {
  if (!session) return;
  const perfil = comprobar(await supabase.from('perfiles_usuarios').select('rol').eq('id', session.user.id).single());
  if (perfil.rol !== 'apoderado') throw new Error('Esta cuenta no es de apoderado. Usa el acceso de funcionarios.');
  usuarioActual = session.user;
  datosActuales = comprobar(await supabase.from('datos_apoderados').select('*').eq('apoderado_id', usuarioActual.id).maybeSingle());
  mostrarFormularioPerfil();
  $('#usuario').textContent = session.user.email;
  $('#auth').classList.add('hidden');
  $('#portal').classList.remove('hidden');
  if (!perfilCompleto()) {
    cambiarVistaPerfil(true);
    $('#contenido').replaceChildren();
    mensaje('Completa tus datos y agrega tu foto para continuar.', true);
    return;
  }
  await mostrarResumenPerfil();
  await mostrarAlumnos();
}
function perfilCompleto() {
  return datosActuales && camposPerfil.every(campo => String(datosActuales[campo] || '').trim()) && datosActuales.foto_ruta;
}
function mostrarFormularioPerfil() {
  const form = $('#perfil-form');
  form.reset();
  [...camposPerfil, 'responsable_1_nombre', 'responsable_2_nombre'].forEach(campo => {
    form.elements[campo].value = datosActuales?.[campo] || '';
  });
  actualizarCampoRut(form.elements.rut);
  form.elements.foto.required = !datosActuales?.foto_ruta;
  $('#foto-estado').textContent = datosActuales?.foto_ruta ? ' Foto guardada.' : ' Foto obligatoria.';
  [1, 2].forEach(numero => {
    $(`#responsable-${numero}-estado`).textContent = datosActuales?.[`responsable_${numero}_foto_ruta`] ? ' Foto guardada.' : '';
  });
  document.querySelectorAll('[data-foto-perfil]').forEach(button => {
    button.classList.toggle('hidden', !datosActuales?.[button.dataset.fotoPerfil]);
  });
}
function cambiarVistaPerfil(editando) {
  $('#perfil-form').classList.toggle('hidden', !editando);
  $('#perfil-resumen').classList.toggle('hidden', editando);
  $('#perfil-cancelar').classList.toggle('hidden', !perfilCompleto());
}
async function mostrarResumenPerfil() {
  const perfil = datosActuales;
  const usuario = usuarioActual;
  const fotos = [perfil.foto_ruta, perfil.responsable_1_foto_ruta, perfil.responsable_2_foto_ruta];
  const resultados = await Promise.all(fotos.map(ruta => ruta
    ? supabase.storage.from('fotos_apoderados').createSignedUrl(ruta, 60)
    : Promise.resolve(null)));
  if (perfil !== datosActuales || usuario !== usuarioActual) return;
  const imagen = (indice, nombre) => {
    const resultado = resultados[indice];
    if (!resultado) return '';
    if (resultado.error) {
      console.error('No se pudo cargar la foto del perfil:', resultado.error);
      return '<span class="guardian-photo-error">No se pudo cargar la foto.</span>';
    }
    return `<img class="guardian-photo" src="${e(resultado.data.signedUrl)}" alt="Foto de ${e(nombre)}">`;
  };
  const nombre = `${perfil.nombre} ${perfil.apellido}`;
  const responsables = [1, 2].filter(numero => perfil[`responsable_${numero}_nombre`]).map(numero => {
    const nombreResponsable = perfil[`responsable_${numero}_nombre`];
    return `<div class="guardian-person">${imagen(numero, nombreResponsable)}<div><p class="muted text-sm">Responsable ${numero}</p><p class="font-bold">${e(nombreResponsable)}</p></div></div>`;
  }).join('') || '<p class="muted">No hay responsables registrados.</p>';
  $('#perfil-resumen-contenido').innerHTML = `<div class="guardian-summary"><section><h3>Apoderado</h3><div class="guardian-person">${imagen(0, nombre)}<p class="font-bold">${e(nombre)}</p></div><dl class="guardian-details"><div><dt>Correo electrónico</dt><dd>${e(usuario.email)}</dd></div><div><dt>Teléfono WhatsApp</dt><dd>${e(perfil.telefono)}</dd></div><div><dt>Fecha de nacimiento</dt><dd>${e(formatoFecha(perfil.fecha_nacimiento))}</dd></div><div><dt>RUT</dt><dd>${e(formatoRut(perfil.rut))}</dd></div><div><dt>Dirección particular</dt><dd>${e(perfil.direccion)}</dd></div></dl></section><section><h3>Responsables</h3><div class="guardian-responsibles">${responsables}</div></section></div>`;
  cambiarVistaPerfil(false);
}
$('#perfil-editar').addEventListener('click', () => {
  mostrarFormularioPerfil();
  cambiarVistaPerfil(true);
});
$('#perfil-cancelar').addEventListener('click', () => {
  mostrarFormularioPerfil();
  cambiarVistaPerfil(false);
});
$('#perfil-form').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('button[type="submit"]');
  button.disabled = true;
  const subidas = [];
  let guardado = false;
  try {
    if (!usuarioActual) throw new Error('Inicia sesión para guardar tus datos.');
    const values = { apoderado_id: usuarioActual.id };
    camposPerfil.forEach(campo => { values[campo] = form.elements[campo].value.trim(); });
    if (camposPerfil.some(campo => !values[campo])) throw new Error('Completa todos tus datos.');
    values.rut = formatoRut(values.rut);
    const fotos = [{ campo: 'foto_ruta', input: 'foto' }];
    for (const numero of [1, 2]) {
      const nombre = form.elements[`responsable_${numero}_nombre`].value.trim();
      const file = form.elements[`responsable_${numero}_foto`].files[0];
      const anterior = datosActuales?.[`responsable_${numero}_foto_ruta`];
      if (!nombre && file) throw new Error(`Escribe el nombre del responsable ${numero}.`);
      if (nombre && !file && !anterior) throw new Error(`Agrega la foto del responsable ${numero}.`);
      values[`responsable_${numero}_nombre`] = nombre || null;
      fotos.push({ campo: `responsable_${numero}_foto_ruta`, input: `responsable_${numero}_foto`, quitar: !nombre });
    }
    for (const foto of fotos) {
      const file = form.elements[foto.input].files[0];
      values[foto.campo] = foto.quitar ? null : datosActuales?.[foto.campo] || null;
      if (file) {
        const blob = await comprimirImagen(file);
        const path = `${usuarioActual.id}/${crypto.randomUUID()}.webp`;
        comprobar(await supabase.storage.from('fotos_apoderados').upload(path, blob, { contentType: 'image/webp', upsert: false }));
        subidas.push(path);
        values[foto.campo] = path;
      }
    }
    if (!values.foto_ruta) throw new Error('Agrega tu foto para continuar.');
    comprobar(await supabase.from('datos_apoderados').upsert(values));
    guardado = true;
    const anteriores = fotos.map(foto => datosActuales?.[foto.campo]).filter(path => path && !Object.values(values).includes(path));
    datosActuales = values;
    mostrarFormularioPerfil();
    await mostrarResumenPerfil();
    let advertencia = '';
    if (anteriores.length) {
      const result = await supabase.storage.from('fotos_apoderados').remove(anteriores);
      if (result.error) {
        console.error(result.error);
        advertencia = 'Los datos se guardaron, pero no se pudieron eliminar fotos anteriores. Contacta a la administración.';
      }
    }
    await mostrarAlumnos();
    mensaje(advertencia || 'Tus datos se guardaron correctamente.', Boolean(advertencia));
  } catch (error) {
    if (subidas.length && !guardado) {
      try {
        comprobar(await supabase.storage.from('fotos_apoderados').remove(subidas));
      } catch (errorLimpieza) {
        console.error(errorLimpieza);
        error = new Error(`${error.message} No se pudieron eliminar las fotos recién subidas; contacta a la administración.`);
      }
    }
    if (guardado) error = new Error(`Tus datos se guardaron, pero ocurrió un error al actualizar el portal: ${error.message}`);
    errorMensaje(error);
  } finally { button.disabled = false; }
});
$('#perfil-form').addEventListener('click', async event => {
  const button = event.target.closest('[data-foto-perfil]');
  if (!button) return;
  try {
    const ventana = window.open('', '_blank');
    if (!ventana) throw new Error('Permite ventanas emergentes para ver la foto.');
    ventana.opener = null;
    try {
      const foto = comprobar(await supabase.storage.from('fotos_apoderados').createSignedUrl(datosActuales[button.dataset.fotoPerfil], 60));
      ventana.location.href = foto.signedUrl;
    } catch (error) { ventana.close(); throw error; }
  } catch (error) { errorMensaje(error); }
});
async function mostrarAlumnos() {
  const alumnos = comprobar(await supabase.from('alumnos').select('id,nombre,nivel,foto_ruta').order('nombre'));
  if (!alumnos.length) {
    $('#contenido').innerHTML = '<div class="card panel"><h2 class="font-black text-xl">Tu cuenta aún no está vinculada</h2><p class="muted mt-3">Comunícate con la escuela para verificar tu identidad y solicitar la vinculación de tus niños.</p><a class="btn btn-primary mt-5" href="https://wa.me/56936574047" target="_blank" rel="noopener noreferrer">Contactar a la escuela</a></div>';
    return;
  }
  const [evaluaciones, informes] = await Promise.all([
    supabase.from('evaluaciones').select('*').order('actualizado_en', { ascending: false }),
    supabase.from('informes_fonoaudiologia').select('*').order('fecha', { ascending: false })
  ]);
  const evals = comprobar(evaluaciones);
  const reports = comprobar(informes);
  const alumnosConFotos = await Promise.all(alumnos.map(async alumno => {
    if (!alumno.foto_ruta) return { ...alumno, foto_url: '' };
    const foto = comprobar(await supabase.storage.from('fotos_alumnos').createSignedUrl(alumno.foto_ruta, 60));
    return { ...alumno, foto_url: foto.signedUrl };
  }));
  $('#contenido').innerHTML = alumnosConFotos.map(alumno => {
    const ev = evals.filter(item => item.alumno_id === alumno.id);
    const inf = reports.filter(item => item.alumno_id === alumno.id);
    const foto = alumno.foto_url ? `<img class="student-profile-photo" src="${e(alumno.foto_url)}" alt="Foto de ${e(alumno.nombre)}">` : '';
    return `<section class="card panel mb-5"><div class="student-profile-heading">${foto}<div><h2 class="text-2xl font-black">${e(alumno.nombre)}</h2><p class="muted">${e(alumno.nivel)}</p></div></div><h3 class="font-black text-lg mt-6">Evaluaciones</h3>${ev.length ? ev.map(item => `<article class="record"><h4 class="font-bold">${e(item.periodo)}</h4><p>Comunicación Integral: ${e(item.comunicacion)}\nDesarrollo Personal y Social: ${e(item.desarrollo)}\nInteracción y Comprensión del Entorno: ${e(item.entorno)}\nObservaciones: ${e(item.observaciones || 'Sin observaciones.')}</p></article>`).join('') : '<p class="muted mt-2">No hay evaluaciones registradas.</p>'}<h3 class="font-black text-lg mt-6">Informes fonoaudiológicos</h3>${inf.length ? inf.map(item => `<article class="record"><h4 class="font-bold">${e(item.tipo)} · ${e(formatoFecha(item.fecha))}</h4><p><strong>Diagnóstico / Observación:</strong> ${e(item.diagnostico)}\n<strong>Fonológico:</strong> ${e(item.fonologico)}\n<strong>Morfosintáctico:</strong> ${e(item.morfosintactico)}\n<strong>Léxico-semántico:</strong> ${e(item.lexico_semantico)}\n<strong>Pragmático:</strong> ${e(item.pragmatico)}\n<strong>Sugerencias para la casa:</strong> ${e(item.sugerencias)}</p>${item.archivo_ruta ? `<button class="btn btn-light btn-small mt-3" data-archivo="${e(item.archivo_ruta)}">Abrir archivo adjunto</button>` : ''}</article>`).join('') : '<p class="muted mt-2">No hay informes registrados.</p>'}</section>`;
  }).join('');
}
$('#contenido').addEventListener('click', async event => {
  const button = event.target.closest('[data-archivo]');
  if (!button) return;
  try {
    // Abrir inmediatamente conserva la interacción necesaria para evitar bloqueos de ventanas.
    const ventana = window.open('', '_blank');
    if (!ventana) throw new Error('Permite ventanas emergentes para abrir el documento.');
    ventana.opener = null;
    try {
      const result = comprobar(await supabase.storage.from('documentos_privados').createSignedUrl(button.dataset.archivo, 60));
      ventana.location.href = result.signedUrl;
    } catch (error) { ventana.close(); throw error; }
  } catch (error) { errorMensaje(error); }
});
if (supabase) supabase.auth.getSession().then(({ data, error }) => {
  if (error) throw error;
  if (data.session) return mostrarSesion(data.session);
}).catch(errorMensaje);
else mensaje('El portal aún no está configurado. Contacta a la escuela.', true);
