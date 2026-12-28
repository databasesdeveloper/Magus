import { supabase } from './supabaseClient.js';
import { $, escapeHTML as e, formatoFecha, comprobar } from './utils/common.js';

const lista = $('#novedades-lista');
async function cargar() {
  if (!supabase) {
    lista.innerHTML = '<p class="muted">Las novedades estarán disponibles próximamente.</p>';
    return;
  }
  const [avisos, publicaciones] = await Promise.all([
    supabase.from('avisos').select('texto,urgencia').eq('id', 1).eq('activo', true).maybeSingle(),
    supabase.from('publicaciones').select('*').order('fecha', { ascending: false }).order('creado_en', { ascending: false })
  ]);
  if (avisos.error) console.error('No se pudo cargar el aviso:', avisos.error);
  else if (avisos.data?.texto) {
    const aviso = $('#aviso');
    aviso.textContent = avisos.data.texto;
    aviso.className = `text-center px-4 py-3 text-sm font-bold ${avisos.data.urgencia === 'importante' ? 'bg-[#fbe1d8] text-[#913c26]' : 'bg-[#d9eedc] text-[#255945]'}`;
  }
  if (publicaciones.error) {
    console.error('No se pudieron cargar las novedades:', publicaciones.error);
    lista.innerHTML = '<p class="muted">No pudimos cargar las novedades. Inténtalo más tarde.</p>';
    return;
  }
  const posts = comprobar(publicaciones);
  lista.innerHTML = posts.length ? posts.map(post => {
    const imagen = post.imagen_ruta ? supabase.storage.from('galeria').getPublicUrl(post.imagen_ruta).data.publicUrl : '';
    return `<article class="card overflow-hidden">${imagen ? `<button type="button" class="w-full block" data-foto="${e(imagen)}" data-titulo="${e(post.titulo)}" aria-label="Ampliar foto: ${e(post.titulo)}"><img class="w-full h-52 object-cover" src="${e(imagen)}" alt="${e(post.titulo)}" loading="lazy"></button>` : '<div class="h-52 bg-[#e7f1e2] grid place-items-center text-6xl" aria-hidden="true">🌼</div>'}<div class="p-6"><span class="tag">${e(post.categoria)}</span><p class="text-sm muted mt-3">${e(formatoFecha(post.fecha))}</p><h3 class="text-xl font-black mt-2">${e(post.titulo)}</h3><p class="muted mt-3 whitespace-pre-wrap">${e(post.descripcion)}</p></div></article>`;
  }).join('') : '<p class="muted">Pronto compartiremos novedades de nuestra escuela.</p>';
}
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
