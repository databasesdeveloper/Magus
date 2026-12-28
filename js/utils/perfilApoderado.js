import { escapeHTML as e, formatoFecha, formatoRut } from './common.js';

export async function cargarFotosApoderado(supabase, perfil) {
  const rutas = [perfil.foto_ruta, perfil.responsable_1_foto_ruta, perfil.responsable_2_foto_ruta];
  return Promise.all(rutas.map(ruta => ruta
    ? supabase.storage.from('fotos_apoderados').createSignedUrl(ruta, 60)
    : Promise.resolve(null)));
}

function numeroWhatsApp(telefono) {
  const texto = String(telefono || '').trim();
  if (!/^\+?[\d\s()-]+$/.test(texto)) return '';
  let numero = texto.replace(/\D/g, '');
  if (/^9\d{8}$/.test(numero)) numero = `56${numero}`;
  if (numero.startsWith('00')) numero = numero.slice(2);
  if (!texto.startsWith('+') && !numero.startsWith('56')) return '';
  return /^\d{8,15}$/.test(numero) ? numero : '';
}

export function resumenApoderado(perfil, correo, fotos, enlaces = false) {
  const imagen = (indice, nombre) => {
    const resultado = fotos[indice];
    if (!resultado) return '';
    if (resultado.error) {
      console.error('No se pudo cargar la foto del perfil:', resultado.error);
      return '<span class="guardian-photo-error">No se pudo cargar la foto.</span>';
    }
    return `<img class="guardian-photo" src="${e(resultado.data.signedUrl)}" alt="Foto de ${e(nombre)}">`;
  };
  const nombre = `${perfil.nombre || ''} ${perfil.apellido || ''}`.trim() || correo;
  const responsables = [1, 2].filter(numero => perfil[`responsable_${numero}_nombre`]).map(numero => {
    const nombreResponsable = perfil[`responsable_${numero}_nombre`];
    return `<div class="guardian-person">${imagen(numero, nombreResponsable)}<div><p class="muted text-sm">Responsable ${numero}</p><p class="font-bold">${e(nombreResponsable)}</p></div></div>`;
  }).join('') || '<p class="muted">No hay responsables registrados.</p>';
  const numero = numeroWhatsApp(perfil.telefono);
  const correoHTML = enlaces ? `<a href="mailto:${e(encodeURIComponent(correo))}">${e(correo)}</a>` : e(correo);
  const telefonoHTML = enlaces && numero
    ? `<a href="https://wa.me/${numero}" target="_blank" rel="noopener noreferrer">${e(perfil.telefono)}</a>`
    : `${e(perfil.telefono || 'Pendiente')}${enlaces && perfil.telefono && !numero ? ' (indica el código de país para WhatsApp)' : ''}`;
  return `<div class="guardian-summary"><section><h3>Apoderado</h3><div class="guardian-person">${imagen(0, nombre)}<p class="font-bold">${e(nombre)}</p></div><dl class="guardian-details"><div><dt>Correo electrónico</dt><dd>${correoHTML}</dd></div><div><dt>Teléfono WhatsApp</dt><dd>${telefonoHTML}</dd></div><div><dt>Fecha de nacimiento</dt><dd>${e(formatoFecha(perfil.fecha_nacimiento) || 'Pendiente')}</dd></div><div><dt>RUT</dt><dd>${e(formatoRut(perfil.rut) || 'Pendiente')}</dd></div><div><dt>Dirección particular</dt><dd>${e(perfil.direccion || 'Pendiente')}</dd></div></dl></section><section><h3>Responsables</h3><div class="guardian-responsibles">${responsables}</div></section></div>`;
}
