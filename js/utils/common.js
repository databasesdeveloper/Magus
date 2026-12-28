export const $ = (selector, root = document) => root.querySelector(selector);
export const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[c]);
export const formatoFecha = fecha => {
  if (!fecha) return '';
  const [y, m, d] = fecha.split('-');
  return `${d}/${m}/${y}`;
};
export function formatoRut(valor) {
  const texto = String(valor ?? '').trim();
  if (!/^[\d.\s-]+[kK]?$/.test(texto)) return texto;
  const rut = texto.replace(/[.\s-]/g, '').toUpperCase();
  if (!/^\d{1,8}[\dK]$/.test(rut)) return texto;
  const cuerpo = rut.slice(0, -1).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${cuerpo}-${rut.slice(-1)}`;
}
export function actualizarCampoRut(input) {
  const original = input.value;
  const cursor = input.selectionStart;
  const cantidad = cursor === null ? null : (original.slice(0, cursor).match(/[\dKk]/g) || []).length;
  const formateado = formatoRut(original);
  if (formateado !== original) {
    input.value = formateado;
    if (cantidad !== null) {
      let posicion = 0;
      let contados = 0;
      while (posicion < formateado.length && contados < cantidad) {
        if (/[\dKk]/.test(formateado[posicion])) contados++;
        posicion++;
      }
      input.setSelectionRange(posicion, posicion);
    }
  }
  const valido = /^\d{1,8}[\dK]$/.test(input.value.replace(/[.\s-]/g, ''));
  input.setCustomValidity(input.value && !valido ? 'Ingresa un RUT con números y dígito verificador (0-9 o K).' : '');
}
export function inicializarCamposRut() {
  document.querySelectorAll('input[name="rut"], input[name="alumno_rut"]').forEach(input => {
    input.addEventListener('input', () => actualizarCampoRut(input));
    actualizarCampoRut(input);
  });
}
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
