import { calcularEdad, fechaChile } from './edad.mjs';
import { comprobar, formatoFecha, formatoRut } from './common.js';

const ancho = 595.28;
const alto = 841.89;
const margen = 48;

export async function crearDocumento(alumno, registro, tipo, logo, foto, regularFont, boldFont, fecha = fechaChile()) {
  const { PDFDocument, rgb } = globalThis.PDFLib;
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(globalThis.fontkit);
  const regular = await pdf.embedFont(regularFont, { subset: true });
  const negrita = await pdf.embedFont(boldFont, { subset: true });
  const imagenLogo = await pdf.embedPng(logo);
  const imagenFoto = foto ? await pdf.embedPng(foto) : null;
  const verde = rgb(0.10, 0.28, 0.20);
  const texto = rgb(0.16, 0.25, 0.20);
  const gris = rgb(0.42, 0.49, 0.44);
  const claro = rgb(0.96, 0.98, 0.96);
  const borde = rgb(0.86, 0.92, 0.87);
  const dorado = rgb(0.76, 0.58, 0.25);
  let pagina;
  let y;

  function nuevaPagina() {
    pagina = pdf.addPage([ancho, alto]);
    y = alto - margen;
  }
  function espacio(altura) {
    if (y - altura < 55) nuevaPagina();
  }
  function escribir(valor, x, posicion, size = 10, font = regular, color = texto) {
    pagina.drawText(String(valor), { x, y: posicion, size, font, color });
  }
  function lineas(valor, font, size, maximo) {
    const resultado = [];
    for (const parrafo of String(valor || 'Sin información.').split(/\r?\n/)) {
      let actual = '';
      for (const palabra of parrafo.split(/\s+/)) {
        const posible = actual ? `${actual} ${palabra}` : palabra;
        if (font.widthOfTextAtSize(posible, size) <= maximo) { actual = posible; continue; }
        if (actual) resultado.push(actual);
        actual = '';
        for (const letra of palabra) {
          if (font.widthOfTextAtSize(actual + letra, size) > maximo && actual) {
            resultado.push(actual);
            actual = '';
          }
          actual += letra;
        }
      }
      resultado.push(actual);
    }
    return resultado;
  }
  function parrafo(valor, x = margen, maximo = ancho - 2 * margen) {
    for (const linea of lineas(valor, regular, 10, maximo)) {
      espacio(15);
      escribir(linea, x, y, 10, regular, gris);
      y -= 15;
    }
  }
  function titulo(valor) {
    espacio(32);
    pagina.drawRectangle({ x: margen, y: y - 2, width: 3, height: 13, color: dorado });
    escribir(valor, margen + 10, y, 12, negrita, verde);
    y -= 23;
  }
  function dibujarImagen(imagen, x, base, w, h) {
    const escala = Math.min(w / imagen.width, h / imagen.height);
    const iw = imagen.width * escala;
    const ih = imagen.height * escala;
    pagina.drawImage(imagen, { x: x + (w - iw) / 2, y: base + (h - ih) / 2, width: iw, height: ih });
  }
  nuevaPagina();
  dibujarImagen(imagenLogo, margen, y - 48, 52, 48);
  escribir('Escuela de Lenguaje Magus', margen + 64, y - 19, 15, negrita, verde);
  escribir('CRECER CON CARIÑO', margen + 64, y - 35, 8, regular, gris);
  y -= 58;
  pagina.drawLine({ start: { x: margen, y }, end: { x: ancho - margen, y }, thickness: 1, color: borde });
  y -= 29;
  escribir(tipo === 'evaluaciones' ? 'ACOMPAÑANDO SU CRECIMIENTO' : 'ACOMPAÑANDO SU COMUNICACIÓN', margen, y, 8, negrita, dorado);
  y -= 28;
  escribir(tipo === 'evaluaciones' ? 'Evaluación de aprendizaje' : 'Informe fonoaudiológico', margen, y, 21, negrita, verde);
  y -= 20;
  const subtitulo = tipo === 'evaluaciones'
    ? `${registro.periodo} · Actualizada el ${formatoFecha(String(registro.actualizado_en).slice(0, 10))}`
    : `${registro.tipo} · ${formatoFecha(registro.fecha)}`;
  parrafo(subtitulo);
  y -= 8;

  const edad = calcularEdad(alumno.fecha_nacimiento, fecha);
  const campos = [
    ['Nombre completo', alumno.nombre], ['RUT', formatoRut(alumno.rut)],
    ['Fecha de nacimiento', formatoFecha(alumno.fecha_nacimiento)],
    ['Edad al generar el documento', `${edad.anos} años, ${edad.meses} meses y ${edad.dias} días`],
    ['Nivel', alumno.nivel], ['Apoderado', alumno.apoderado_nombre],
    ['Contacto del apoderado', alumno.apoderado_contacto]
  ];
  const xContenido = margen + 104;
  const anchoColumna = (ancho - margen - xContenido - 28) / 2;
  const filas = [];
  for (let i = 0; i < campos.length; i += 2) {
    const grupo = campos.slice(i, i + 2).map(([etiqueta, valor]) => ({
      etiqueta, lineas: lineas(valor, regular, 9, anchoColumna - 12)
    }));
    filas.push({ grupo, altura: 15 + Math.max(...grupo.map(c => c.lineas.length)) * 12 });
  }
  const alturaDatos = 44 + filas.reduce((total, fila) => total + fila.altura, 0);
  if (alturaDatos <= 480) {
    espacio(alturaDatos);
    pagina.drawRectangle({ x: margen, y: y - alturaDatos, width: ancho - margen * 2, height: alturaDatos, color: claro, borderColor: borde, borderWidth: 0.7 });
    pagina.drawRectangle({ x: margen + 14, y: y - 109, width: 72, height: 91, color: borde });
    if (imagenFoto) dibujarImagen(imagenFoto, margen + 14, y - 109, 72, 91);
    else escribir('Sin foto', margen + 29, y - 67, 9, regular, gris);
    escribir('Datos del estudiante', xContenido, y - 22, 11, negrita, verde);
    let filaY = y - 40;
    for (const fila of filas) {
      fila.grupo.forEach((campo, i) => {
        const x = xContenido + i * anchoColumna;
        escribir(campo.etiqueta.toUpperCase(), x, filaY, 7, regular, gris);
        campo.lineas.forEach((linea, n) => escribir(linea, x, filaY - 12 - n * 12, 9));
      });
      filaY -= fila.altura;
    }
    y -= alturaDatos + 22;
  } else {
    titulo('Datos del estudiante');
    if (imagenFoto) { espacio(90); dibujarImagen(imagenFoto, margen, y - 75, 70, 75); y -= 85; }
    for (const [etiqueta, valor] of campos) {
      espacio(30); escribir(etiqueta, margen, y, 9, negrita, verde); y -= 15;
      parrafo(valor); y -= 4;
    }
  }
  if (tipo === 'evaluaciones') {
    titulo('Resultados por ámbito');
    pagina.drawRectangle({ x: margen, y: y - 7, width: ancho - margen * 2, height: 23, color: claro });
    escribir('ÁMBITO DE APRENDIZAJE', margen + 8, y, 8, negrita, gris);
    escribir('RESULTADO', ancho - margen - 105, y, 8, negrita, gris);
    y -= 28;
    for (const [etiqueta, valor] of [
      ['Comunicación Integral', registro.comunicacion],
      ['Desarrollo Personal y Social', registro.desarrollo],
      ['Interacción y Comprensión del Entorno', registro.entorno]
    ]) {
      espacio(35);
      escribir(etiqueta, margen + 8, y, 10);
      pagina.drawRectangle({ x: ancho - margen - 110, y: y - 5, width: 105, height: 18, color: claro });
      escribir(valor, ancho - margen - 105, y, 10, negrita, verde);
      y -= 12;
      pagina.drawLine({ start: { x: margen, y }, end: { x: ancho - margen, y }, thickness: 0.5, color: borde });
      y -= 18;
    }
    titulo('Observaciones generales');
    parrafo(registro.observaciones);
  } else {
    titulo('Diagnóstico / Observación');
    parrafo(registro.diagnostico); y -= 12;
    titulo('Áreas evaluadas');
    const areas = [
      ['Fonológica', registro.fonologico], ['Morfosintáctica', registro.morfosintactico],
      ['Léxico-semántica', registro.lexico_semantico], ['Pragmática', registro.pragmatico]
    ];
    const anchoArea = (ancho - margen * 2 - 12) / 2;
    for (let i = 0; i < areas.length; i += 2) {
      const par = areas.slice(i, i + 2).map(([etiqueta, valor]) => ({
        etiqueta, lineas: lineas(valor, regular, 9, anchoArea - 22)
      }));
      const altura = 34 + Math.max(...par.map(area => area.lineas.length)) * 13;
      if (altura > 480) {
        for (const area of par) {
          espacio(30); escribir(area.etiqueta, margen, y, 10, negrita, verde); y -= 16;
          parrafo(area.lineas.join('\n')); y -= 9;
        }
      } else {
        espacio(altura + 10);
        par.forEach((area, columna) => {
          const x = margen + columna * (anchoArea + 12);
          pagina.drawRectangle({ x, y: y - altura, width: anchoArea, height: altura, borderColor: borde, borderWidth: 0.7 });
          escribir(area.etiqueta, x + 10, y - 17, 10, negrita, verde);
          area.lineas.forEach((linea, n) => escribir(linea, x + 10, y - 33 - n * 13, 9, regular, gris));
        });
        y -= altura + 10;
      }
    }
    titulo('Sugerencias para la casa');
    parrafo(registro.sugerencias);
  }
  for (const [i, hoja] of pdf.getPages().entries()) {
    hoja.drawLine({ start: { x: margen, y: 38 }, end: { x: ancho - margen, y: 38 }, thickness: 0.5, color: borde });
    hoja.drawText('Escuela de Lenguaje Magus · Información privada', { x: margen, y: 25, size: 8, font: regular, color: gris });
    hoja.drawText(`Página ${i + 1}`, { x: ancho - margen - 42, y: 25, size: 8, font: regular, color: gris });
  }
  return pdf.save();
}

async function obtenerArchivo(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error('No fue posible obtener una imagen necesaria para el documento.');
  return response.blob();
}

async function convertirFoto(blob) {
  const imagen = await createImageBitmap(blob);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = imagen.width;
    canvas.height = imagen.height;
    canvas.getContext('2d').drawImage(imagen, 0, 0);
    return await new Promise((resolve, reject) => canvas.toBlob(
      resultado => resultado ? resolve(resultado.arrayBuffer()) : reject(new Error('No se pudo procesar la foto del alumno.')),
      'image/png'
    ));
  } finally { imagen.close(); }
}

export async function descargarDocumento(supabase, tipo, id) {
  if (!globalThis.PDFLib) throw new Error('No se pudo cargar el generador de PDF.');
  if (!['evaluaciones', 'informes'].includes(tipo)) throw new Error('Tipo de documento no válido.');
  const tabla = tipo === 'evaluaciones' ? 'evaluaciones' : 'informes_fonoaudiologia';
  const registro = comprobar(await supabase.from(tabla).select('*').eq('id', id).single());
  const alumno = comprobar(await supabase.from('alumnos').select('*').eq('id', registro.alumno_id).single());
  const logo = await obtenerArchivo(new URL('../../assets/logo-magus.png', import.meta.url));
  const [regularFont, boldFont] = await Promise.all([
    obtenerArchivo(new URL('../../assets/vendor/noto-sans-regular.woff', import.meta.url)).then(file => file.arrayBuffer()),
    obtenerArchivo(new URL('../../assets/vendor/noto-sans-bold.woff', import.meta.url)).then(file => file.arrayBuffer())
  ]);
  let foto = null;
  if (alumno.foto_ruta) {
    const firmado = comprobar(await supabase.storage.from('fotos_alumnos').createSignedUrl(alumno.foto_ruta, 60));
    foto = await convertirFoto(await obtenerArchivo(firmado.signedUrl));
  }
  const bytes = await crearDocumento(alumno, registro, tipo, await logo.arrayBuffer(), foto, regularFont, boldFont);
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = `${tipo === 'evaluaciones' ? 'evaluacion' : 'informe-fonoaudiologico'}-${id}.pdf`;
  document.body.append(enlace);
  enlace.click();
  enlace.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
