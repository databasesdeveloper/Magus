import { supabase, exigirConfiguracion } from './supabaseClient.js';
import { $, datos, comprobar, escapeHTML as e, formatoFecha, mensaje, errorMensaje } from './utils/common.js';

let modo = 'ingresar';
let reenvioDisponible = false;
const urlRedireccionApoderados = () => /^https?:$/.test(location.protocol) ? `${location.origin}/apoderados` : '';
document.querySelectorAll('[data-auth-tab]').forEach(button => button.addEventListener('click', () => {
  modo = button.dataset.authTab;
  document.querySelectorAll('[data-auth-tab]').forEach(tab => tab.classList.toggle('active', tab === button));
  $('#auth-submit').textContent = modo === 'ingresar' ? 'Ingresar' : 'Crear cuenta';
  $('#registro-info').classList.toggle('hidden', modo !== 'registro');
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
    const { email, password } = datos(form);
    if (modo === 'registro') {
      const redirectTo = urlRedireccionApoderados();
      const { data, error } = await client.auth.signUp({ email, password, options: redirectTo ? { emailRedirectTo: redirectTo } : {} });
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
    mensaje('Sesión cerrada.');
  } catch (error) { errorMensaje(error); }
});
async function mostrarSesion(session) {
  if (!session) return;
  const perfil = comprobar(await supabase.from('perfiles_usuarios').select('rol').eq('id', session.user.id).single());
  if (perfil.rol !== 'apoderado') throw new Error('Esta cuenta no es de apoderado. Usa el acceso de funcionarios.');
  const alumnos = comprobar(await supabase.from('alumnos').select('id,nombre,nivel,foto_ruta').order('nombre'));
  $('#usuario').textContent = session.user.email;
  $('#auth').classList.add('hidden');
  $('#portal').classList.remove('hidden');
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
