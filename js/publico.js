import { supabase } from './supabaseClient.js';
import { $, escapeHTML as e, formatoFecha, comprobar } from './utils/common.js';

const lista = $('#novedades-lista');
const eventosLista = $('#eventos-publicos');
const escapar = value => String(value ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[c]);
async function cargarEventos() {
  if (!supabase) {
    eventosLista.innerHTML = '<p class="muted">Los eventos estarán disponibles próximamente.</p>';
    return;
  }
  const fechaChile = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(new Date());
  const result = await supabase.from('eventos').select('id,titulo,descripcion,fecha,hora,imagen_ruta')
    .gte('fecha', fechaChile).order('fecha').order('hora');
  if (result.error) {
    console.error('No se pudieron cargar los eventos:', result.error);
    eventosLista.innerHTML = '<p class="muted">No pudimos cargar el calendario por ahora.</p>';
    return;
  }
  const eventos = comprobar(result);
  if (!eventos.length) {
    eventosLista.innerHTML = '<p class="muted">Pronto anunciaremos nuevas actividades.</p>';
    return;
  }
  const cards = eventos.map(evento => {
    const imagen = evento.imagen_ruta ? supabase.storage.from('galeria').getPublicUrl(evento.imagen_ruta).data.publicUrl : '';
    return `<article class="event-card">${imagen ? `<img class="event-card-image" src="${escapar(imagen)}" alt="" loading="lazy">` : '<div class="event-card-art" aria-hidden="true">✦</div>'}<div class="event-card-content"><p class="event-card-date">${escapar(formatoFecha(evento.fecha))} · ${escapar(evento.hora.slice(0, 5))}</p><h3>${escapar(evento.titulo)}</h3>${evento.descripcion ? `<p>${escapar(evento.descripcion)}</p>` : ''}</div></article>`;
  }).join('');
  const grupos = eventos.length > 1 ? `<div class="event-group">${cards}</div><div class="event-group" aria-hidden="true">${cards}</div>` : `<div class="event-group">${cards}</div>`;
  eventosLista.innerHTML = `<div class="events-viewport" role="region" aria-roledescription="carrusel" tabindex="0" aria-label="Eventos próximos"><div class="events-track${eventos.length > 1 ? ' events-track-moving' : ''}" style="--event-duration:${Math.max(28, eventos.length * 12)}s">${grupos}</div></div>`;
}
async function cargar() {
  if (!supabase) {
    lista.innerHTML = '<p class="muted">Las novedades estarán disponibles próximamente.</p>';
    return;
  }
  const [avisos, publicaciones] = await Promise.all([
    supabase.from('avisos').select('texto,urgencia,imagen_ruta').eq('id', 1).eq('activo', true).maybeSingle(),
    supabase.from('publicaciones').select('*').order('fecha', { ascending: false }).order('creado_en', { ascending: false })
  ]);
  if (avisos.error) console.error('No se pudo cargar el aviso:', avisos.error);
  else if (avisos.data?.texto || avisos.data?.imagen_ruta) {
    const aviso = $('#aviso');
    const imagen = avisos.data.imagen_ruta ? supabase.storage.from('galeria').getPublicUrl(avisos.data.imagen_ruta).data.publicUrl : '';
    const clase = avisos.data.urgencia === 'importante' ? 'quick-notice-important' : 'quick-notice-info';
    aviso.className = `quick-notice card overflow-hidden ${clase}`;
    aviso.innerHTML = `${imagen ? `<img class="quick-notice-image" src="${e(imagen)}" alt="">` : ''}<div class="quick-notice-copy"><span class="tag">${avisos.data.urgencia === 'importante' ? 'Aviso importante' : 'Aviso de la escuela'}</span>${avisos.data.texto ? `<p class="quick-notice-text">${e(avisos.data.texto)}</p>` : ''}</div>`;
  }
  if (publicaciones.error) {
    console.error('No se pudieron cargar las novedades:', publicaciones.error);
    lista.innerHTML = '<p class="muted">No pudimos cargar las novedades. Inténtalo más tarde.</p>';
    return;
  }
  const posts = comprobar(publicaciones);
  lista.innerHTML = posts.length ? posts.map(post => {
    const rutas = post.imagenes_rutas?.length ? post.imagenes_rutas : post.imagen_ruta ? [post.imagen_ruta] : [];
    const fotos = rutas.map((ruta, index) => {
      const url = supabase.storage.from('galeria').getPublicUrl(ruta).data.publicUrl;
      return `<button type="button" class="gallery-photo" data-foto="${e(url)}" data-titulo="${e(post.titulo)}" aria-label="Ampliar foto ${index + 1} de ${rutas.length}: ${e(post.titulo)}"><img src="${e(url)}" alt="${e(post.titulo)}" loading="lazy"></button>`;
    }).join('');
    return `<article class="card overflow-hidden">${rutas.length ? `<div class="gallery-photos ${rutas.length === 1 ? 'single' : ''}">${fotos}</div>` : '<div class="h-52 bg-[#e7f1e2] grid place-items-center text-6xl" aria-hidden="true">🌼</div>'}<div class="p-6"><span class="tag">${e(post.categoria)}</span><p class="text-sm muted mt-3">${e(formatoFecha(post.fecha))}</p><h3 class="text-xl font-black mt-2">${e(post.titulo)}</h3><p class="muted mt-3 whitespace-pre-wrap">${e(post.descripcion)}</p></div></article>`;
  }).join('') : '<p class="muted">Pronto compartiremos novedades de nuestra escuela.</p>';
}
cargarEventos().catch(error => {
  console.error('No se pudieron cargar los eventos:', error);
  eventosLista.textContent = 'No pudimos cargar el calendario por ahora.';
});
lista.addEventListener('click', event => {
  const button = event.target.closest('[data-foto]');
  if (!button) return;
  $('#foto-titulo').textContent = button.dataset.titulo;
  $('#foto-grande').src = button.dataset.foto;
  $('#foto-grande').alt = button.dataset.titulo;
  $('#foto-dialogo').showModal();
});
$('#cerrar-foto').addEventListener('click', () => $('#foto-dialogo').close());
cargar().catch(error => {
  console.error(error);
  lista.textContent = 'No pudimos cargar las novedades. Inténtalo más tarde.';
});
