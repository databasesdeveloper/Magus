const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');

globalThis.PDFLib = require('pdf-lib');
globalThis.fontkit = require('@pdf-lib/fontkit');

const archivo = ruta => readFileSync(join(__dirname, '..', ruta));

test('genera evaluaciones e informes legibles con acentos y varias páginas', async () => {
  const { crearDocumento } = await import('../js/utils/documentos.mjs');
  const logo = archivo('assets/logo-magus.png');
  const regular = archivo('assets/vendor/noto-sans-regular.woff');
  const bold = archivo('assets/vendor/noto-sans-bold.woff');
  const alumno = {
    nombre: 'Niña de Ejemplo', rut: '12345678-9', fecha_nacimiento: '2021-03-10',
    nivel: 'Kínder (NT2)', apoderado_nombre: 'Apoderada de Prueba',
    apoderado_contacto: 'Contacto de prueba'
  };
  const evaluacion = await crearDocumento(alumno, {
    periodo: 'Primer Semestre', actualizado_en: '2026-06-18T12:00:00Z',
    comunicacion: 'Logrado', desarrollo: 'En Proceso', entorno: 'Logrado',
    observaciones: 'Interacción y comprensión del entorno.'
  }, 'evaluaciones', logo, null, regular, bold, '2026-06-18');
  const informe = await crearDocumento(alumno, {
    fecha: '2026-06-18', tipo: 'Estado de Avance', diagnostico: 'Evaluación de comunicación.',
    fonologico: 'Conciencia fonológica y articulación.',
    morfosintactico: 'Comprensión y construcción de oraciones.',
    lexico_semantico: 'Vocabulario y relación entre conceptos.',
    pragmatico: 'Participación y habilidades comunicativas.',
    sugerencias: 'Leer cuentos y conversar juntos.'
  }, 'informes', logo, null, regular, bold, '2026-06-18');

  const pdfEvaluacion = await globalThis.PDFLib.PDFDocument.load(evaluacion);
  const pdfInforme = await globalThis.PDFLib.PDFDocument.load(informe);
  assert.equal(pdfEvaluacion.getPageCount(), 1);
  assert.equal(pdfInforme.getPageCount(), 1);

  const informeLargo = await crearDocumento(alumno, {
    fecha: '2026-06-18', tipo: 'Ingreso', diagnostico: 'Diagnóstico de prueba.',
    fonologico: ('Evaluación de articulación y conciencia fonológica. ').repeat(130),
    morfosintactico: 'Área revisada.', lexico_semantico: 'Área revisada.',
    pragmatico: 'Área revisada.', sugerencias: 'Continuar acompañamiento.'
  }, 'informes', logo, null, regular, bold, '2026-06-18');
  assert.ok((await globalThis.PDFLib.PDFDocument.load(informeLargo)).getPageCount() > 1);
});
