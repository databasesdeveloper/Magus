const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');

const { formatoRut, actualizarCampoRut } = vm.runInNewContext(
  readFileSync(join(__dirname, '..', 'js', 'utils', 'common.js'), 'utf8').replace(/\bexport /g, '') +
  '\n({ formatoRut, actualizarCampoRut })'
);

test('formatea RUT ingresados o guardados con y sin separadores', () => {
  assert.equal(formatoRut('170066839'), '17.006.683-9');
  assert.equal(formatoRut('17.006.683-9'), '17.006.683-9');
  assert.equal(formatoRut('12345678k'), '12.345.678-K');
  assert.equal(formatoRut('10000009'), '1.000.000-9');
});

test('conserva identificadores antiguos y entradas no válidas sin truncarlas', () => {
  assert.equal(formatoRut('PASAPORTE-123'), 'PASAPORTE-123');
  assert.equal(formatoRut('1234567890'), '1234567890');
});

test('formatea al escribir, conserva la posición del cursor e informa entradas inválidas', () => {
  const input = {
    value: '170066839', selectionStart: 4, error: '',
    setSelectionRange(inicio) { this.selectionStart = inicio; },
    setCustomValidity(error) { this.error = error; }
  };
  actualizarCampoRut(input);
  assert.equal(input.value, '17.006.683-9');
  assert.equal(input.selectionStart, 5);
  assert.equal(input.error, '');
  input.value = 'abc123';
  input.selectionStart = 6;
  actualizarCampoRut(input);
  assert.equal(input.value, 'abc123');
  assert.match(input.error, /Ingresa un RUT/);
});
