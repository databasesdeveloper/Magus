export const $ = (selector, root = document) => root.querySelector(selector);
export const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[c]);
export const formatoFecha = fecha => {
  if (!fecha) return '';
  const [y, m, d] = fecha.split('-');
  return `${d}/${m}/${y}`;
};
export const hoy = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export function mensaje(texto, error = false) {
  const box = $('#mensaje');
  if (!box) return;
  box.textContent = texto;
  box.className = `feedback ${error ? 'feedback-error' : 'feedback-ok'}`;
  box.hidden = false;
  box.focus();
}
export function errorMensaje(error) {
  console.error(error);
  mensaje(error?.message || 'Ocurrió un error inesperado. Inténtalo nuevamente.', true);
}
export function comprobar(result) {
  if (result.error) throw result.error;
  return result.data;
}
export function datos(form) {
  return Object.fromEntries(new FormData(form).entries());
}
export function imprimir(titulo, contenido) {
  const area = $('#impresion');
  area.innerHTML = `<h1>Escuela de Lenguaje Magus</h1><p>Domingo Tocornal 482, Puente Alto · (2) 2851 7429</p><hr><h2>${escapeHTML(titulo)}</h2>${contenido}`;
  window.print();
}
