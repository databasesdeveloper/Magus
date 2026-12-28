import { escapeHTML as e } from './common.js';

export const permisos = [
  { campo: 'galeria', titulo: 'Galería pública', pregunta: '¿Permite que su pupilo muestre su carita en las fotos de la galería pública? (Solo fotos de eventos como graduaciones u otras actividades)' },
  { campo: 'logros', titulo: 'Logros', pregunta: '¿Permite subir los logros de su pupilo a la página? (Logros conseguidos solo en esta institución)' },
  { campo: 'redes_sociales', titulo: 'Redes sociales', pregunta: '¿Permite que su pupilo aparezca en videos o imágenes de nuestras redes sociales? (Redes sociales fuera de esta página como Instagram o Facebook)' }
];

export const estadoPermiso = valor => valor === true ? 'Autorizado' : valor === false ? 'No autorizado' : 'Pendiente';

export function resumenConsentimientos(consentimiento) {
  return `<dl class="guardian-details">${permisos.map(({ campo, titulo }) =>
    `<div><dt>${e(titulo)}</dt><dd>${estadoPermiso(consentimiento?.[campo])}</dd></div>`
  ).join('')}</dl>`;
}
